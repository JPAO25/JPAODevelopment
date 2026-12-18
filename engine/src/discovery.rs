//! Traverse relative to open directory handles. Never construct a path to reopen.
mod plan;
use super::{Policy, Request, TIERS, assess, python_words};
#[cfg(all(feature = "owner-drill", not(test)))]
pub(crate) use plan::drill;
use regex::{Regex, bytes};
use rustix::fs::{self, AtFlags, Dir, FileType, Mode, OFlags, Stat};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::File,
    io::Read,
    os::fd::OwnedFd,
    path::{Component, Path},
    time::{Duration, Instant},
};
type Result<T> = std::result::Result<T, &'static str>;
const FILE_MAX: u64 = 2 * 1024 * 1024;
const ERROR: &str = "unsafe or changing repository";
const BAD_RECORD: &str = "unsupported or incomplete installation";
const RECORD: &str = ".playbook.json";
const ASSESSMENT: &str = ".playbook/assessment.json";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Input {
    schema: u8,
    policy: u8,
    #[serde(default)]
    description: String,
    #[serde(default)]
    declared: BTreeSet<String>,
    requested: Option<String>,
    github: Option<bool>,
}
#[derive(Deserialize)]
struct Config {
    manifests: BTreeMap<String, String>,
    skip: BTreeSet<String>,
    private: String,
    protected: String,
}
#[derive(Default, Serialize)]
struct ComponentInfo {
    stacks: BTreeSet<String>,
    observed: BTreeMap<String, String>,
}
#[derive(Default, Serialize)]
struct Inventory {
    components: BTreeMap<String, ComponentInfo>,
    sensitive: Vec<&'static str>,
    limits: BTreeSet<&'static str>,
    entries: usize,
    #[serde(rename = "bytesRead")]
    bytes: u64,
    current: Option<&'static str>,
    #[serde(skip)]
    files: Option<plan::Files>,
    #[serde(skip)]
    roots: BTreeSet<String>,
}
struct Scanner<'a> {
    policy: &'a Policy,
    config: Config,
    secret: bytes::Regex,
    protected: Regex,
    inv: Inventory,
    signals: BTreeMap<String, BTreeSet<String>>,
    record: Option<Vec<u8>>,
    stored: Option<Vec<u8>>,
    start: Instant,
}

fn open_root(path: &Path) -> Result<OwnedFd> {
    let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let mut parts = path.components();
    if parts.next() != Some(Component::RootDir) {
        return Err("absolute directory required");
    }
    let mut dir = fs::open("/", flags, Mode::empty()).map_err(|_| ERROR)?;
    for part in parts {
        let Component::Normal(name) = part else {
            return Err(ERROR);
        };
        dir = fs::openat(&dir, name, flags, Mode::empty()).map_err(|_| ERROR)?;
    }
    Ok(dir)
}

fn check_identity(fd: &OwnedFd, before: &Stat) -> Result<()> {
    let now = fs::fstat(fd).map_err(|_| ERROR)?;
    if (before.st_dev, before.st_ino, before.st_mode, before.st_size)
        != (now.st_dev, now.st_ino, now.st_mode, now.st_size)
    {
        return Err(ERROR);
    }
    Ok(())
}

fn read_file(dir: &OwnedFd, name: &str, info: &Stat) -> Result<Vec<u8>> {
    let fd = fs::openat(
        dir,
        name,
        OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::NOCTTY,
        Mode::empty(),
    )
    .map_err(|_| ERROR)?;
    check_identity(&fd, info)?;
    let mut bytes = Vec::new();
    File::from(fd)
        .take(FILE_MAX + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| ERROR)?;
    if bytes.len() as i64 != info.st_size || bytes.len() as u64 > FILE_MAX {
        return Err(ERROR);
    }
    Ok(bytes)
}

fn child_dir(dir: &OwnedFd, name: &str, info: &Stat) -> Result<OwnedFd> {
    if name.is_empty() || matches!(name, "." | "..") || name.contains(['/', '\\']) {
        return Err(ERROR);
    }
    let child = fs::openat(
        dir,
        name,
        OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
        Mode::empty(),
    )
    .map_err(|_| ERROR)?;
    check_identity(&child, info)?;
    Ok(child)
}

fn metadata(dir: &OwnedFd, name: &str) -> Result<Option<Stat>> {
    match fs::statat(dir, name, AtFlags::SYMLINK_NOFOLLOW) {
        Ok(info) => Ok(Some(info)),
        Err(rustix::io::Errno::NOENT) => Ok(None),
        Err(_) => Err(ERROR),
    }
}

// Inspect only bounded Git metadata. Never follow a worktree pointer, run Git
// or pass a repository-provided multi-component path to the operating system.
fn git_file(dir: &OwnedFd, path: &str, max: u64) -> Result<Option<Vec<u8>>> {
    let mut parent = None;
    let mut parts = path.split('/').peekable();
    while let Some(name) = parts.next() {
        if name.is_empty() || matches!(name, "." | "..") || name.contains('\\') {
            return Err(ERROR);
        }
        let here = parent.as_ref().unwrap_or(dir);
        let Some(info) = metadata(here, name)? else {
            return Ok(None);
        };
        if parts.peek().is_none() {
            if FileType::from_raw_mode(info.st_mode) != FileType::RegularFile
                || info.st_size as u64 > max
            {
                return Err(ERROR);
            }
            return read_file(here, name, &info).map(Some);
        }
        parent = Some(child_dir(here, name, &info)?);
    }
    Err(ERROR)
}

fn check_git(dir: &OwnedFd, info: &Stat) -> Result<()> {
    let git = child_dir(dir, ".git", info)?;
    let Some(head) = git_file(&git, "HEAD", 1024)? else {
        return Ok(());
    };
    if head.starts_with(b"ref: refs/") {
        if !head.is_ascii() {
            return Err(ERROR);
        }
        let reference = std::str::from_utf8(&head[5..]).map_err(|_| ERROR)?.trim();
        if git_file(&git, reference, FILE_MAX)?.is_none_or(|data| data.is_empty()) {
            git_file(&git, "packed-refs", FILE_MAX)?;
        }
    }
    Ok(())
}

impl Scanner<'_> {
    fn budget(&self) -> Result<()> {
        if self.start.elapsed() > Duration::from_secs(10) {
            return Err("discovery timeout");
        }
        Ok(())
    }
    fn walk(&mut self, dir: &OwnedFd, folder: &str, depth: usize) -> Result<()> {
        let mut names = BTreeSet::new();
        for entry in Dir::read_from(dir).map_err(|_| ERROR)? {
            self.budget()?;
            let entry = entry.map_err(|_| ERROR)?;
            let name = entry
                .file_name()
                .to_str()
                .map_err(|_| "unsupported filename")?;
            if matches!(name, "." | "..") {
                continue;
            }
            self.inv.entries += 1;
            if self.inv.entries > 12000 {
                return Err("entry limit");
            }
            let special: &[&str] = match folder {
                "" => &[RECORD, ".playbook", ".git"],
                ".playbook" => &["assessment.json"],
                _ => &[],
            };
            if special
                .iter()
                .any(|key| name != *key && name.eq_ignore_ascii_case(key))
            {
                return Err(ERROR);
            }
            if !self.config.skip.contains(name) {
                names.insert(name.to_owned());
            }
        }
        // Check canonical lookups as well as spelling on case-insensitive volumes.
        let required: &[&str] = match folder {
            "" => &[RECORD, ".playbook"],
            ".playbook" => &["assessment.json"],
            _ => &[],
        };
        for &key in required {
            if metadata(dir, key)?.is_some() != names.contains(key) {
                return Err(ERROR);
            }
        }
        if let Some(files) = &self.inv.files {
            files.check_names(dir, folder, &names)?;
        }
        if folder.is_empty()
            && let Some(meta) = metadata(dir, ".git")?
        {
            match FileType::from_raw_mode(meta.st_mode) {
                FileType::Directory => check_git(dir, &meta)?,
                FileType::RegularFile => {
                    self.inv
                        .limits
                        .insert("Linked worktree revision unknown. Use a standalone checkout.");
                }
                _ => return Err(ERROR),
            }
        }
        for name in names {
            self.budget()?;
            let path = if folder.is_empty() {
                name.clone()
            } else {
                format!("{folder}/{name}")
            };
            let info =
                fs::statat(dir, name.as_str(), AtFlags::SYMLINK_NOFOLLOW).map_err(|_| ERROR)?;
            if self.secret.is_match(name.as_bytes()) {
                self.inv
                    .sensitive
                    .push("Possible secret in name (path withheld)");
                continue;
            }
            let kind = FileType::from_raw_mode(info.st_mode);
            if let Some(files) = &self.inv.files {
                files.check_kind(&path, kind, info.st_size as u64)?;
            }
            if matches!(path.as_str(), RECORD | ASSESSMENT)
                && (kind != FileType::RegularFile || info.st_size as u64 > FILE_MAX)
            {
                return Err(BAD_RECORD);
            }
            if path == ".playbook" && kind != FileType::Directory {
                return Err(BAD_RECORD);
            }
            if kind == FileType::Directory {
                if depth >= 24 {
                    return Err("depth limit");
                }
                let child = child_dir(dir, &name, &info)?;
                self.walk(&child, &path, depth + 1)?;
                continue;
            }
            if folder.is_empty()
                && !name.starts_with('.')
                && !matches!(name.as_str(), "AGENTS.md" | "SECURITY.md")
            {
                self.inv.components.entry(".".into()).or_default();
            }
            if kind != FileType::RegularFile || info.st_size as u64 > FILE_MAX {
                self.inv
                    .limits
                    .insert("Unscanned links, special files or files over 2 MiB");
                continue;
            }
            self.inv.bytes += info.st_size as u64;
            if self.inv.bytes > 64 * 1024 * 1024 {
                return Err("byte limit");
            }
            let data = read_file(dir, &name, &info)?;
            if let Some(files) = &mut self.inv.files {
                files.capture(&path, &info, &data);
            }
            if self.secret.is_match(&data)
                || self.secret.is_match(path.as_bytes())
                || (self.protected.is_match(&python_words(&name))
                    && data.iter().any(|c| !c.is_ascii_whitespace()))
            {
                self.inv.sensitive.push("Possible secret (path withheld)");
            } else if !path.starts_with(".playbook/")
                && !path.starts_with(".github/")
                && !matches!(path.as_str(), RECORD | "AGENTS.md" | "SECURITY.md")
            {
                self.observe(folder, &name, &path, &data);
            }
            match path.as_str() {
                RECORD => self.record = Some(data),
                ASSESSMENT => self.stored = Some(data),
                _ => (),
            }
        }
        Ok(())
    }

    fn observe(&mut self, folder: &str, name: &str, path: &str, data: &[u8]) {
        let scope = if folder.is_empty() { "." } else { folder };
        let lower = name.to_lowercase();
        let readme = matches!(lower.as_str(), "readme" | "readme.md" | "readme.rst");
        let manifest = self.config.manifests.get(name);
        if let Some(stack) = manifest
            .map(String::as_str)
            .or_else(|| name.ends_with(".csproj").then_some("dotnet"))
        {
            self.inv
                .components
                .entry(scope.into())
                .or_default()
                .stacks
                .insert(stack.into());
        } else if readme && !folder.is_empty() {
            self.inv.components.entry(scope.into()).or_default();
        }
        if manifest.is_some() || name.ends_with(".csproj") || (readme && !folder.is_empty()) {
            self.inv.roots.insert(scope.to_owned());
        }
        let mut flags = BTreeSet::new();
        if manifest.is_some() || readme || lower == "openapi.json" {
            if data.len() > 65536 {
                self.inv.limits.insert("Evidence file truncated at 64 KiB");
            }
            let text = data[..data.len().min(65536)]
                .utf8_chunks()
                .map(|s| s.valid())
                .collect::<String>();
            flags = self.policy.facts(&text);
        }
        if name.ends_with(".sql") || folder.split('/').any(|s| s == "migrations") {
            flags.insert("database".into());
        }
        if matches!(name, "Dockerfile" | "wrangler.toml" | "vercel.json") || name.ends_with(".tf") {
            flags.insert("deploy".into());
        }
        if !flags.is_empty() {
            self.signals.insert(path.into(), flags);
        }
    }

    fn finish(mut self, req: &mut Request) -> Result<Inventory> {
        self.budget()?;
        if self.inv.components.is_empty() {
            self.inv.components.entry(".".into()).or_default();
        }
        for (path, flags) in self.signals {
            let mut parent = path.rsplit_once('/').map_or("", |x| x.0);
            while !parent.is_empty() && !self.inv.components.contains_key(parent) {
                parent = parent.rsplit_once('/').map_or("", |x| x.0);
            }
            let scope = if parent.is_empty() { "." } else { parent };
            let component = self.inv.components.entry(scope.into()).or_default();
            for flag in flags {
                req.observed.insert(flag.clone());
                component
                    .observed
                    .entry(flag)
                    .or_insert_with(|| path.clone());
            }
        }
        if let Some(record) = self.record {
            let (tier, facts) = installed(&record, &self.stored.ok_or(BAD_RECORD)?)?;
            self.inv.current = Some(tier);
            req.current = Some(tier.into());
            req.declared.extend(facts);
        }
        self.inv.sensitive.sort();
        req.incomplete = !self.inv.limits.is_empty();
        Ok(self.inv)
    }
}

fn installed(raw: &[u8], assessment: &[u8]) -> Result<(&'static str, BTreeSet<String>)> {
    #[derive(Deserialize)]
    struct Record {
        values: Values,
        adapters: Adapters,
        profile: String,
        playbook: String,
        #[serde(default)]
        pending: Vec<Value>,
    }
    #[derive(Deserialize)]
    struct Values {
        #[serde(rename = "PORTABLE")]
        portable: String,
    }
    #[derive(Deserialize)]
    struct Adapters {
        stack: String,
        ci: String,
    }
    #[derive(Deserialize)]
    struct Stored {
        policy: u8,
        declared: BTreeSet<String>,
    }
    fn version(v: &str) -> Result<[u32; 3]> {
        if v.len() > 32 || !v.bytes().all(|c| c == b'.' || c.is_ascii_digit()) {
            return Err(BAD_RECORD);
        }
        v.split('.')
            .map(|n| n.parse::<u32>().map_err(|_| BAD_RECORD))
            .collect::<Result<Vec<_>>>()?
            .try_into()
            .map_err(|_| BAD_RECORD)
    }
    // Serde struct decoding also accepts positional arrays. Require objects
    // for all metadata mappings, including the nested fields.
    let shape: Value = serde_json::from_slice(raw).map_err(|_| BAD_RECORD)?;
    if !shape["values"].is_object()
        || !shape["adapters"].is_object()
        || assessment.iter().find(|b| !b.is_ascii_whitespace()) != Some(&b'{')
    {
        return Err(BAD_RECORD);
    }
    let r: Record = serde_json::from_slice(raw).map_err(|_| BAD_RECORD)?;
    let a: Stored = serde_json::from_slice(assessment).map_err(|_| BAD_RECORD)?;
    if r.values.portable != "1"
        || r.adapters.stack != "universal"
        || !matches!(r.adapters.ci.as_str(), "local" | "github-actions")
        || !r.pending.is_empty()
        || a.policy != 1
        || version(&r.playbook)?
            > version(include_str!("../../skills/project-playbook/VERSION").trim())?
    {
        return Err(BAD_RECORD);
    }
    let i = ["lightweight", "standard", "advanced"]
        .iter()
        .position(|v| *v == r.profile)
        .ok_or(BAD_RECORD)?;
    Ok((TIERS[i], a.declared))
}

pub fn discover(action: &str, path: &Path, input: &[u8], policy: &Policy) -> Result<Value> {
    let args: Input = serde_json::from_slice(input).map_err(|_| "invalid request")?;
    if (args.schema, args.policy) != (1, 1) {
        return Err("unsupported version");
    }
    let diagnostic = matches!(action, "check" | "doctor" | "status");
    if !diagnostic
        && !matches!(
            action,
            "discover" | "recommend" | "init" | "reassess" | "upgrade" | "promote"
        )
    {
        return Err("unsupported read-only command");
    }
    if (diagnostic
        && (!args.description.is_empty()
            || !args.declared.is_empty()
            || args.requested.is_some()
            || args.github.is_some()))
        || (action == "discover" && args.github.is_some())
    {
        return Err("unsupported assessment options");
    }
    let mut req = Request {
        schema: 1,
        policy: 1,
        description: args.description,
        declared: args.declared,
        requested: args.requested,
        observed: BTreeSet::new(),
        current: None,
        incomplete: false,
    };
    let config: Config = serde_json::from_str(include_str!("../discovery.json"))
        .map_err(|_| "invalid discovery policy")?;
    let mut scan = Scanner {
        policy,
        secret: bytes::RegexBuilder::new(&config.private)
            .unicode(false)
            .build()
            .map_err(|_| "invalid secret policy")?,
        protected: Regex::new(&config.protected).map_err(|_| "invalid name policy")?,
        config,
        inv: Inventory::default(),
        signals: BTreeMap::new(),
        record: None,
        stored: None,
        start: Instant::now(),
    };
    if action != "discover" {
        scan.inv.files = Some(plan::Files::new()?);
    }
    scan.walk(&open_root(path)?, "", 0)?;
    let inv = scan.finish(&mut req)?;
    let assessment = assess(req, policy)?;
    let mut out = json!(&assessment);
    if let Some(files) = &inv.files {
        files.report(
            &inv,
            &assessment,
            action,
            args.github.unwrap_or(false),
            &mut out,
        )?;
    }
    out["discovery_blocked"] = json!(!inv.limits.is_empty() || !inv.sensitive.is_empty());
    out.as_object_mut()
        .unwrap()
        .extend(json!(inv).as_object().unwrap().clone());
    Ok(out)
}
