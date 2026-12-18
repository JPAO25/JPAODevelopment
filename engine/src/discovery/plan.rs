//! Compare trusted templates with a bounded in-memory view of the target.
//! Only compiled-in paths are captured. A project record cannot request a read.
use super::{ASSESSMENT, BAD_RECORD, ERROR, FILE_MAX, Inventory, RECORD, Result, metadata};
use crate::{Assessment, level};
use rustix::fs::{FileType, Stat};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    fmt::Write,
    os::fd::OwnedFd,
    path::Path,
};

mod diagnostics;
#[cfg(any(test, feature = "owner-drill"))]
mod transaction;
#[cfg(all(feature = "owner-drill", not(test)))]
pub(crate) use transaction::drill;
const VERSION: &str = include_str!("../../../skills/project-playbook/VERSION");
const CHECK: &str = ".playbook/check.py";
const CONTROLS: &str = ".playbook/controls.md";
const WORKFLOW: &str = ".github/workflows/playbook.yml";
const BASE: &str = ".playbook/base/";
const RISK: &str = ".playbook/risk.md";
const INVALID: &str = "invalid template catalog";
const LIMIT: &str = "planned installation exceeds discovery limits";

#[derive(Deserialize)]
struct Catalog {
    gates: Vec<(String, usize, String, String)>,
    seeds: Vec<(String, String)>,
}
struct Existing {
    digest: String,
    mode: rustix::fs::RawMode,
    size: i64,
    safe: bool,
}
pub(super) struct Files {
    catalog: Catalog,
    paths: BTreeSet<String>,
    dirs: BTreeSet<String>,
    existing: BTreeMap<String, Existing>,
    record: Option<Vec<u8>>,
    risk: Option<Vec<u8>>,
}

fn digest(data: &[u8]) -> String {
    format!("{:x}", Sha256::digest(data))
}

// Stream Python-compatible pretty JSON into a bounded sink. The serializer
// supplies whole UTF-8 fragments. Reserve space for the final newline.
#[derive(Default)]
struct BoundedJson(String);

impl std::io::Write for BoundedJson {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        let text = std::str::from_utf8(bytes).map_err(std::io::Error::other)?;
        for unit in text.encode_utf16() {
            let needed = if unit < 127 { 1 } else { 6 };
            if self.0.len() + needed >= FILE_MAX as usize {
                return Err(std::io::Error::other(LIMIT));
            }
            if unit < 127 {
                self.0.push(unit as u8 as char)
            } else {
                write!(self.0, r"\u{unit:04x}").unwrap()
            }
        }
        Ok(bytes.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}
fn encode(value: &Value) -> Result<Vec<u8>> {
    let mut sink = BoundedJson::default();
    serde_json::to_writer_pretty(&mut sink, value).map_err(|_| LIMIT)?;
    sink.0.push('\n');
    Ok(sink.0.into_bytes())
}

// Numbers outside the lossless integer subset can hash differently in Python.
fn portable_numbers(value: &Value) -> bool {
    match value {
        Value::Number(n) => n.is_u64() || n.is_i64(),
        Value::Object(map) => map.values().all(portable_numbers),
        Value::Array(list) => list.iter().all(portable_numbers),
        _ => true,
    }
}

impl Catalog {
    fn templates(
        &self,
        tier: usize,
        github: bool,
        assessment: &Assessment,
    ) -> Result<Vec<(&str, Vec<u8>, &str)>> {
        let mut controls = String::from(
            "# Release evidence\n\nRecord dated proof for each applicable control in the owner review.\nA template alone supplies no evidence.\n\n| Control | Scope | Proof |\n|---|---|---|\n",
        );
        for (id, min, scope, proof) in &self.gates {
            if *min <= tier {
                writeln!(controls, "| {id} | {scope} | {proof} |").unwrap();
            }
        }
        let mut files = vec![
            (
                CHECK,
                include_bytes!("../../../scripts/portable/check.py").to_vec(),
                "sync",
            ),
            (
                ASSESSMENT,
                encode(&json!({"policy":assessment.policy,"declared":assessment.declared}))?,
                "sync",
            ),
            (CONTROLS, controls.into_bytes(), "sync"),
        ];
        for (path, data) in &self.seeds {
            match path.as_str() {
                ".github/pull_request_template.md" => {
                    if !github {
                        continue;
                    }
                    files.push((
                        WORKFLOW,
                        include_bytes!("../../../scripts/portable/workflow.yml").to_vec(),
                        "sync",
                    ));
                }
                ".playbook/ownership.md" | ".playbook/reviews.md" if tier < 2 => continue,
                _ if path.starts_with(".playbook/") && tier == 0 => continue,
                _ => (),
            }
            files.push((path, data.as_bytes().to_vec(), "seed"));
        }
        Ok(files)
    }
}

impl Files {
    pub(super) fn new() -> Result<Self> {
        let catalog: Catalog =
            serde_json::from_str(include_str!("../../templates.json")).map_err(|_| INVALID)?;
        let mut paths = BTreeSet::from([RECORD.to_owned()]);
        for path in [CHECK, ASSESSMENT, CONTROLS, WORKFLOW] {
            paths.insert(path.to_owned());
            paths.insert(format!("{BASE}{path}"));
        }
        paths.extend(catalog.seeds.iter().map(|(path, _)| path.clone()));
        let dirs = paths
            .iter()
            .flat_map(|p| Path::new(p).ancestors().skip(1))
            .filter_map(Path::to_str)
            .filter(|p| !p.is_empty())
            .map(str::to_owned)
            .collect();
        Ok(Self {
            catalog,
            paths,
            dirs,
            existing: BTreeMap::new(),
            record: None,
            risk: None,
        })
    }
    pub(super) fn check_names(
        &self,
        dir: &OwnedFd,
        folder: &str,
        names: &BTreeSet<String>,
    ) -> Result<()> {
        for path in self.paths.iter().chain(&self.dirs) {
            let (parent, name) = path.rsplit_once('/').unwrap_or(("", path));
            if parent == folder && metadata(dir, name)?.is_some() != names.contains(name) {
                return Err(ERROR);
            }
        }
        Ok(())
    }
    pub(super) fn check_kind(&self, path: &str, kind: FileType, size: u64) -> Result<()> {
        if (self.paths.contains(path) && (kind != FileType::RegularFile || size > FILE_MAX))
            || (self.dirs.contains(path) && kind != FileType::Directory)
        {
            return Err(ERROR);
        }
        Ok(())
    }
    pub(super) fn capture(&mut self, path: &str, info: &Stat, data: &[u8]) {
        if !self.paths.contains(path) {
            return;
        }
        let mode = info.st_mode & 0o7777;
        let safe = info.st_uid == rustix::process::getuid().as_raw()
            && info.st_nlink == 1
            && mode & 0o7022 == 0;
        self.existing.insert(
            path.into(),
            Existing {
                digest: digest(data),
                size: info.st_size,
                mode,
                safe,
            },
        );
        match path {
            RECORD => self.record = Some(data.to_vec()),
            RISK => self.risk = Some(data.to_vec()),
            _ => (),
        }
    }

    fn hash(&self, path: &str) -> Option<&str> {
        self.existing.get(path).map(|f| f.digest.as_str())
    }

    fn changes(&self, inv: &Inventory, desired: Vec<(String, Vec<u8>)>) -> Result<Vec<Value>> {
        let mut changes = vec![];
        let mut additions = 0;
        let mut parents = BTreeSet::new();
        let mut size = inv.bytes as i64;
        for (path, bytes) in &desired {
            let after = digest(bytes);
            let old = self.existing.get(path);
            if let Some(file) = old {
                if file.digest == after {
                    continue;
                }
                if !file.safe {
                    return Err(ERROR);
                }
                size -= file.size;
            } else {
                additions += 1;
                parents.extend(
                    Path::new(path)
                        .ancestors()
                        .skip(1)
                        .filter(|p| !p.as_os_str().is_empty()),
                );
            }
            size += bytes.len() as i64;
            let mode = old.map(|file| file.mode);
            changes.push(json!({"path":path,"before":self.hash(path),"beforeMode":mode,"after":after,"afterMode":mode.unwrap_or(0o600)}));
        }
        if size > 64 * 1024 * 1024 || inv.entries + additions + parents.len() > 12000 {
            return Err(LIMIT);
        }
        Ok(changes)
    }

    fn manifest(&self) -> Result<Value> {
        let Some(raw) = &self.record else {
            return Ok(json!({"files":{},"values":{},"exceptions":[]}));
        };
        let mut record: Value = serde_json::from_slice(raw).map_err(|_| BAD_RECORD)?;
        if !portable_numbers(&record) {
            return Err(BAD_RECORD);
        }
        let files = record["files"].as_object().ok_or(BAD_RECORD)?;
        for (path, spec) in files {
            if path == RECORD
                || path.starts_with(BASE)
                || !self.paths.contains(path)
                || !matches!(spec["mode"].as_str(), Some("sync" | "seed"))
                || !spec["base"].is_string()
            {
                return Err(BAD_RECORD);
            }
        }
        if record.get("exceptions").is_none() {
            record["exceptions"] = json!([]);
        }
        if !record["exceptions"].is_array() {
            return Err(BAD_RECORD);
        }
        Ok(record)
    }

    pub(super) fn report(
        &self,
        inv: &Inventory,
        a: &Assessment,
        action: &str,
        github: bool,
        out: &mut Value,
    ) -> Result<()> {
        let record = self.manifest()?;
        let github = github || record["adapters"]["ci"] == "github-actions";
        let ci = if github { "github-actions" } else { "local" };
        let tier = level(a.selected)?;
        if action == "promote" && tier <= level(inv.current.unwrap_or("Foundation"))? {
            return Err("higher profile required");
        }
        if matches!(action, "promote" | "upgrade") && inv.current.is_none() {
            return Err("initialize first");
        }
        let mut manifest = record.clone();
        manifest["playbook"] = json!(VERSION.trim());
        manifest["profile"] = json!(["lightweight", "standard", "advanced"][tier]);
        manifest["values"]["PORTABLE"] = json!("1");
        manifest["adapters"] = json!({"stack":"universal","ci":ci,"ai":"generic"});
        let mut desired = vec![];
        let mut kept = vec![];
        let mut conflicts = vec![];
        for (path, data, mode) in self.catalog.templates(tier, github, a)? {
            let actual = self.hash(path);
            let prior = record["files"].get(path);
            if mode == "seed" && (actual.is_some() || prior.is_some()) {
                kept.push(path);
                continue;
            }
            let hash = digest(&data);
            if mode == "sync" {
                let base = format!("{BASE}{path}");
                let old = self.hash(&base);
                let conflict = match prior {
                    None => actual.is_some() || old.is_some(),
                    Some(spec) => {
                        spec["mode"] != "sync"
                            || old.is_none()
                            || old != spec["base"].as_str()
                            || (actual.is_some() && actual != old && actual != Some(&hash))
                    }
                };
                if conflict {
                    conflicts.push(path);
                    continue;
                }
                desired.push((base, data.clone()));
            }
            desired.push((path.into(), data));
            manifest["files"][path] = json!({"mode":mode,"base":hash,"src":path});
        }
        desired.push((RECORD.into(), encode(&manifest)?));
        #[cfg(test)]
        {
            out["fixture_contents"] = json!(desired.iter().collect::<Vec<_>>());
        }
        let changes = self.changes(inv, desired)?;
        out["action"] = json!(action);
        out["version"] = json!(VERSION.trim());
        out["ci"] = json!(ci);
        out["changes"] = json!(changes);
        out["kept"] = json!(kept);
        out["conflicts"] = json!(conflicts);
        out["plan_blocked"] = json!(
            !inv.limits.is_empty()
                || !inv.sensitive.is_empty()
                || !conflicts.is_empty()
                || (action == "init" && inv.current.is_some())
        );
        self.diagnostics(inv, a, &record, out)
    }
}
