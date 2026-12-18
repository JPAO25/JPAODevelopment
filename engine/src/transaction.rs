//! Reviewable changes, private receipts and recovery without Git.
use crate::check::{
    Error, MAX_FILE, POLICY, R, digest, directory, encode, inventory, kind, mode, read, read_meta,
    refuse, truthy, validate,
};
use rustix::fs::{AtFlags, FileType, Mode, OFlags, RenameFlags};
use rustix::io::Errno;
use serde_json::{Map, Value, json};
use std::collections::BTreeSet;
use std::io::{Read, Write};
use std::os::fd::OwnedFd;
use std::path::{Component, Path, PathBuf};
use std::sync::LazyLock;
use std::time::{SystemTime, UNIX_EPOCH};

pub const RECORD: &str = ".playbook.json";
pub const WORKFLOW: &str = ".github/workflows/playbook.yml";
const SOURCES: [&str; 13] = [
    RECORD,
    WORKFLOW,
    "AGENTS.md",
    "SECURITY.md",
    ".github/pull_request_template.md",
    ".playbook/check.py",
    ".playbook/assessment.json",
    ".playbook/requirements.md",
    ".playbook/ownership.md",
    ".playbook/risk.md",
    ".playbook/operations.md",
    ".playbook/reviews.md",
    ".playbook/controls.md",
];
pub static DESTINATIONS: LazyLock<BTreeSet<String>> = LazyLock::new(|| {
    SOURCES
        .iter()
        .flat_map(|s| [s.to_string(), format!(".playbook/base/{s}")])
        .collect()
});

fn uid() -> u32 {
    rustix::process::getuid().as_raw()
}

pub fn fingerprint(data: Option<&[u8]>) -> Value {
    data.map_or(Value::Null, |d| json!(digest(d)))
}

/// Current bytes and permission bits. Refuses files we shouldn't replace.
pub fn current(root: &OwnedFd, path: &str) -> R<(Option<Vec<u8>>, Option<u32>)> {
    let Some((data, info)) = read_meta(root, path, MAX_FILE)? else {
        return Ok((None, None));
    };
    if info.st_uid != uid() || info.st_nlink != 1 || mode(&info) & 0o7022 != 0 {
        return refuse("Resolve unsafe ownership, links or permissions before replacing a control");
    }
    Ok((Some(data), Some(mode(&info) & 0o7777)))
}

/// Files in planning order. `None` content means delete.
pub type Files = Vec<(String, Option<Vec<u8>>)>;

pub fn changes(root: &OwnedFd, files: &Files) -> R<Vec<Value>> {
    let mut result = vec![];
    for (path, new) in files {
        if !DESTINATIONS.contains(path) {
            return refuse("Unexpected destination");
        }
        let old = read(root, path)?;
        if old.as_deref() != new.as_deref() {
            let (old, mode) = current(root, path)?;
            let after_mode = new.as_ref().map(|_| mode.unwrap_or(0o600));
            result.push(json!({"path": path, "before": fingerprint(old.as_deref()),
                               "after": fingerprint(new.as_deref()),
                               "beforeMode": mode, "afterMode": after_mode}));
        }
    }
    Ok(result)
}

pub fn bind(plan: &mut Value) {
    let id = digest(&encode(plan));
    plan["approval"] = json!(id);
}

/// `os.path.abspath`: absolute and lexically normalized, links untouched.
pub fn absolute(path: &Path) -> R<PathBuf> {
    let joined = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir()?.join(path)
    };
    let mut out = PathBuf::from("/");
    for part in joined.components() {
        match part {
            Component::ParentDir => {
                out.pop();
            }
            Component::Normal(p) => out.push(p),
            _ => (),
        }
    }
    Ok(out)
}

/// `Path.resolve()`: follow links for the part that exists, keep the rest.
pub fn resolve(path: &Path) -> R<PathBuf> {
    let path = absolute(path)?;
    let mut existing = path.clone();
    let mut rest = vec![];
    loop {
        match std::fs::canonicalize(&existing) {
            Ok(real) => {
                let mut out = real;
                for part in rest.iter().rev() {
                    out.push(part);
                }
                return absolute(&out);
            }
            Err(_) => match (existing.file_name(), existing.parent()) {
                (Some(name), Some(parent)) => {
                    rest.push(name.to_owned());
                    existing = parent.to_path_buf();
                }
                _ => return Ok(path),
            },
        }
    }
}

fn stat_path(path: &Path) -> R<rustix::fs::Stat> {
    Ok(rustix::fs::stat(path)?)
}

/// A private path outside the target, in a folder only you can open.
pub fn outside(path: Option<&Path>, target: &Path) -> R<PathBuf> {
    let Some(path) = path.filter(|p| !p.as_os_str().is_empty()) else {
        return refuse("Specify --receipt with a new private path outside the target");
    };
    let p = absolute(path)?;
    let parent = p.parent().ok_or(Error::Invalid)?;
    if resolve(path)? != p
        || resolve(&p)?.starts_with(target)
        || p != resolve(&p)?
        || !std::fs::metadata(parent).is_ok_and(|m| m.is_dir())
    {
        return refuse("Use a private, non-linked path outside the target");
    }
    let st = stat_path(parent)?;
    if st.st_uid != uid() || mode(&st) & 0o077 != 0 {
        return refuse("Use an owned 0700 directory for private inputs and receipts");
    }
    for ancestor in parent.ancestors().skip(1) {
        if ancestor == Path::new("/") {
            break;
        }
        let st = stat_path(ancestor)?;
        let sticky = mode(&st) & 0o1000 != 0;
        if !sticky && (![0, uid()].contains(&st.st_uid) || mode(&st) & 0o022 != 0) {
            return refuse("Unsafe private path ancestor");
        }
    }
    Ok(p)
}

fn home() -> R<PathBuf> {
    let home = std::env::var_os("HOME").ok_or(Error::Refusal(
        "Set HOME, or pass --receipt with a private path".into(),
    ))?;
    resolve(Path::new(&home))
}

/// An explicit --receipt, or an automatic private one under ~/.jpao/receipts.
/// The automatic path is the same at preview and apply, so the plan ID binds it
/// without the preview creating anything.
pub fn receipt_path(
    given: Option<&Path>,
    target: &Path,
    identity: &str,
    create: bool,
) -> R<PathBuf> {
    if given.is_some() {
        return outside(given, target);
    }
    let home = home()?;
    let folder = home.join(".jpao").join("receipts");
    if create {
        for d in [home.join(".jpao"), folder.clone()] {
            match rustix::fs::mkdir(&d, Mode::from_raw_mode(0o700)) {
                Ok(()) | Err(Errno::EXIST) => (),
                Err(e) => return Err(e.into()),
            }
            let st = rustix::fs::lstat(&d)?;
            if kind(&st) != FileType::Directory || st.st_uid != uid() || mode(&st) & 0o077 != 0 {
                return refuse("~/.jpao must be a private directory you own. Or pass --receipt.");
            }
        }
    }
    let stem = &digest(&encode(&json!([target.to_string_lossy(), identity])))[..16];
    let mut chosen = None;
    for n in 0..1024 {
        let p = folder.join(format!("{stem}-{n}.json"));
        let audit = PathBuf::from(format!("{}.audit", p.display()));
        if std::fs::symlink_metadata(&p).is_err() && std::fs::symlink_metadata(&audit).is_err() {
            chosen = Some(p);
            break;
        }
    }
    let Some(p) = chosen else {
        return refuse("Too many receipts for this target. Pass --receipt.");
    };
    if create || folder.is_dir() {
        return outside(Some(&p), target);
    }
    Ok(p)
}

fn open_private(path: &Path, limit: u64, owner: bool) -> R<Vec<u8>> {
    let fd = rustix::fs::open(
        path,
        OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC,
        Mode::empty(),
    )?;
    let info = rustix::fs::fstat(&fd)?;
    if kind(&info) != FileType::RegularFile
        || info.st_size as u64 > limit
        || (owner && (info.st_uid != uid() || info.st_nlink != 1 || mode(&info) & 0o077 != 0))
    {
        return refuse(if owner {
            "Use a bounded, owner-controlled regular file"
        } else {
            "Evidence must be a bounded regular file"
        });
    }
    let mut data = vec![];
    std::fs::File::from(fd)
        .take(limit + 1)
        .read_to_end(&mut data)?;
    if data.len() as u64 > limit {
        return refuse("File changed while reading");
    }
    Ok(data)
}

/// The owner's evidence record. Size-bounded, a regular file, never a link.
pub fn load_evidence(path: &Path) -> R<Value> {
    if absolute(path)? != resolve(path)? {
        return refuse("Use an evidence file path without links");
    }
    Ok(serde_json::from_slice(&open_private(
        path, MAX_FILE, false,
    )?)?)
}

pub fn save(path: &Path, journal: &Value) -> R<()> {
    let data = encode(journal);
    if data.len() as u64 > 8 * MAX_FILE {
        return refuse("Receipt exceeds size limit");
    }
    let fd = rustix::fs::open(
        path,
        OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::CLOEXEC,
        Mode::from_raw_mode(0o600),
    )?;
    let mut file = std::fs::File::from(fd);
    file.write_all(&data)?;
    file.flush()?;
    rustix::fs::fsync(&file)?;
    let parent = rustix::fs::open(
        path.parent().ok_or(Error::Invalid)?,
        OFlags::DIRECTORY | OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
        Mode::empty(),
    )?;
    rustix::fs::fsync(&parent)?;
    Ok(())
}

pub fn load(path: &Path) -> R<Value> {
    Ok(serde_json::from_slice(&open_private(
        path,
        8 * MAX_FILE,
        true,
    )?)?)
}

fn token() -> R<String> {
    let mut bytes = [0u8; 12];
    std::fs::File::open("/dev/urandom")?.read_exact(&mut bytes)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Write or delete one file if it still matches what was reviewed.
pub fn write_one(
    root: &OwnedFd,
    path: &str,
    expected: &Value,
    data: Option<&[u8]>,
    mode: &Value,
    output_mode: u32,
) -> R<()> {
    let (folder, name) = path.rsplit_once('/').unwrap_or(("", path));
    let parent = directory(root, folder, true)?;
    let unchanged = || -> R<bool> {
        let (actual, actual_mode) = current(&parent, name)?;
        Ok(fingerprint(actual.as_deref()) == *expected && json!(actual_mode) == *mode)
    };
    if !unchanged()? {
        return refuse("Destination changed. Inspect the receipt.");
    }
    match data {
        None => rustix::fs::unlinkat(&parent, name, AtFlags::empty())?,
        Some(data) => {
            let temp = format!(".install-{}", token()?);
            let fd = rustix::fs::openat(
                &parent,
                temp.as_str(),
                OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::CLOEXEC,
                Mode::from_raw_mode(0o600),
            )?;
            let result = (|| -> R<()> {
                let mut file = std::fs::File::from(fd);
                file.write_all(data)?;
                file.flush()?;
                rustix::fs::fchmod(&file, Mode::from_raw_mode(output_mode as _))?;
                rustix::fs::fsync(&file)?;
                if expected.is_null() {
                    // Atomic exclusive rename. No second hard link for recovery to reconcile.
                    if rustix::fs::renameat_with(
                        &parent,
                        temp.as_str(),
                        &parent,
                        name,
                        RenameFlags::NOREPLACE,
                    )
                    .is_err()
                    {
                        return refuse(
                            "Exclusive publication unavailable or destination occupied. Inspect the receipt.",
                        );
                    }
                } else {
                    if !unchanged()? {
                        return refuse("Concurrent edit. Inspect the receipt.");
                    }
                    rustix::fs::renameat(&parent, temp.as_str(), &parent, name)?;
                }
                Ok(())
            })();
            match rustix::fs::unlinkat(&parent, temp.as_str(), AtFlags::empty()) {
                Ok(()) | Err(Errno::NOENT) => (),
                Err(e) => return Err(e.into()),
            }
            result?
        }
    }
    rustix::fs::fsync(&parent)?;
    Ok(())
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn audit(plan: &Value, outcome: &str, reference: &str) -> Value {
    let count = plan["changes"].as_array().map_or(0, Vec::len);
    let count = if count > 0 {
        count
    } else {
        usize::from(plan.get("settings").is_some())
    };
    json!({
        "rulesetId": plan.get("rulesetId").cloned().unwrap_or(Value::Null),
        "operation": plan["approval"],
        "action": plan["action"],
        "version": plan["version"],
        "policy": plan["policy"],
        "targetHash": digest(&encode(&json!([plan["target"], plan["identity"],
                                                plan.get("repo").cloned().unwrap_or(Value::Null)]))),
        "approvalHash": reference,
        "count": count,
        "outcome": outcome,
        "time": now(),
        "outstanding": plan["errors"].as_array().map_or(0, Vec::len),
        "recovery": plan.get("original").cloned().unwrap_or(json!("inspect private receipt")),
    })
}

fn audit_path(path: &Path) -> PathBuf {
    PathBuf::from(format!("{}.audit", path.display()))
}

/// Your --approve of this exact plan ID is the approval (ADR-0007). A unique private
/// receipt, or recovery generation, consumes the plan before any write.
pub fn authorized(
    plan: &mut Value,
    path: &Path,
    mut payload: Map<String, Value>,
    work: impl FnOnce(&mut Value) -> R<()>,
) -> R<()> {
    let reference = digest(&encode(&json!({"confirmed": plan["approval"]})));
    payload.insert("audit".into(), audit(plan, "pending", &reference));
    save(path, &Value::Object(payload))?;
    match work(plan) {
        Err(e) => {
            let _ = save(&audit_path(path), &audit(plan, "interrupted", &reference));
            Err(e)
        }
        Ok(()) => {
            let outcome = if truthy(&plan["errors"]) {
                "incomplete"
            } else {
                "applied"
            };
            let record = audit(plan, outcome, &reference);
            plan["audit"] = record.clone();
            save(&audit_path(path), &record)
        }
    }
}

fn text(data: &[u8]) -> R<String> {
    String::from_utf8(data.to_vec()).map_err(|_| Error::Invalid)
}

/// Only reviewed generated outputs are written. Old bytes go to the private receipt.
pub fn apply(
    root: &OwnedFd,
    plan: &mut Value,
    files: &Files,
    receipt: &Path,
    verify: impl FnOnce() -> R<Vec<String>>,
) -> R<()> {
    if json!(changes(root, files)?) != plan["changes"] {
        return refuse("Local files changed after preview");
    }
    let lookup = |path: &str| {
        files
            .iter()
            .find(|(p, _)| p == path)
            .map(|(_, d)| d.clone())
    };
    let mut contents = Map::new();
    for change in plan["changes"].as_array().ok_or(Error::Invalid)? {
        let path = change["path"].as_str().ok_or(Error::Invalid)?;
        let (old, mode) = current(root, path)?;
        if fingerprint(old.as_deref()) != change["before"] || json!(mode) != change["beforeMode"] {
            return refuse("Local files changed after preview");
        }
        let new = lookup(path).flatten().ok_or(Error::Invalid)?;
        contents.insert(
            path.into(),
            json!([old.as_deref().map(text).transpose()?, text(&new)?]),
        );
    }
    if json!(changes(root, files)?) != plan["changes"] {
        return refuse("Local files changed while preparing recovery");
    }
    let mut payload = Map::new();
    payload.insert("plan".into(), plan.clone());
    payload.insert("contents".into(), Value::Object(contents));
    authorized(plan, receipt, payload, |plan| {
        for item in plan["changes"].as_array().ok_or(Error::Invalid)?.clone() {
            let path = item["path"].as_str().ok_or(Error::Invalid)?;
            let after = item["afterMode"].as_u64().ok_or(Error::Invalid)? as u32;
            write_one(
                root,
                path,
                &item["before"],
                lookup(path).flatten().as_deref(),
                &item["beforeMode"],
                after,
            )?;
        }
        plan["errors"] = json!(verify()?);
        Ok(())
    })
}

/// Resume an interrupted install, or roll one back, from its private receipt.
pub fn recovery(
    root: &OwnedFd,
    target: &Path,
    receipt: &Path,
    action: &str,
    token: Option<&str>,
    identity: &str,
) -> R<Value> {
    use crate::project::{BUNDLE, VERSION, parse_record};
    let journal = load(receipt)?;
    let mut original = journal["plan"].clone();
    let bound = original
        .as_object_mut()
        .ok_or(Error::Invalid)?
        .remove("approval")
        .ok_or(Error::Invalid)?;
    if original["target"] != target.to_string_lossy().as_ref()
        || original["identity"] != identity
        || json!(digest(&encode(&original))) != bound
        || original["receipt"] != receipt.to_string_lossy().as_ref()
    {
        return refuse("Receipt belongs to another plan or target");
    }
    let undo = action == "rollback";
    let mut snapshot = json!("receipt-only");
    if !undo {
        let inv = inventory(root)?;
        if truthy(&inv["limits"])
            || truthy(&inv["sensitive"])
            || original["revision"] != inv["revision"]
            || original["bundle"] != BUNDLE.as_str()
        {
            return refuse(
                "Incomplete or changed recovery inputs. Inspect the original installation.",
            );
        }
        snapshot = inv["snapshot"].clone();
    }
    let mut steps = original["changes"]
        .as_array()
        .ok_or(Error::Invalid)?
        .clone();
    if undo {
        steps.reverse();
    }
    let contents = journal["contents"].as_object().ok_or(Error::Invalid)?;
    let mut files: Files = vec![];
    let (mut conflicts, mut completed) = (vec![], vec![]);
    for step in &steps {
        let path = step["path"].as_str().ok_or(Error::Invalid)?;
        if !DESTINATIONS.contains(path) {
            return refuse("Unexpected recovery path");
        }
        let pair = contents[path].as_array().ok_or(Error::Invalid)?;
        let bytes = |v: &Value| v.as_str().map(|s| s.as_bytes().to_vec());
        let (old, new) = (bytes(&pair[0]), bytes(&pair[1]));
        if fingerprint(old.as_deref()) != step["before"]
            || fingerprint(new.as_deref()) != step["after"]
        {
            return refuse("Receipt contents changed");
        }
        let (data, mode) = current(root, path)?;
        let actual = (data, json!(mode));
        let before = (old, step["beforeMode"].clone());
        let after = (new, step["afterMode"].clone());
        let (start, end) = if undo {
            (after, before)
        } else {
            (before, after)
        };
        if actual == end {
            completed.push(path.to_owned());
        } else if actual != start {
            conflicts.push(path.to_owned());
        } else {
            files.push((path.to_owned(), end.0));
        }
    }
    let mut generation = None;
    for n in 0..1024 {
        let marker = PathBuf::from(format!("{}.used-{n}", receipt.display()));
        if std::fs::symlink_metadata(&marker).is_err() {
            generation = Some((n, marker));
            break;
        }
    }
    let Some((generation, marker)) = generation else {
        return refuse("Receipt recovery limit reached");
    };
    let mut pending = changes(root, &files)?;
    for change in &mut pending {
        let path = change["path"].clone();
        let step = steps
            .iter()
            .find(|s| s["path"] == path)
            .ok_or(Error::Invalid)?;
        change["afterMode"] = step[if undo { "beforeMode" } else { "afterMode" }].clone();
    }
    let staged = |p: &str| files.iter().any(|(f, _)| f == p);
    let hosted = original["ci"] == "github-actions"
        || contents.contains_key(crate::transaction::WORKFLOW)
        || (undo && read(root, WORKFLOW)?.is_some());
    let clearance = undo && (staged(WORKFLOW) || (hosted && staged(".playbook/check.py")));
    let next = format!(
        "{}Review paths. Approve this exact recovery plan. Resolve conflicts first.",
        if clearance {
            "Remove any GitHub rule that requires the Playbook check before removing CI. "
        } else {
            ""
        }
    );
    let mut plan = json!({
        "action": action, "version": VERSION.as_str(), "bundle": BUNDLE.as_str(), "policy": POLICY,
        "target": target.to_string_lossy(), "identity": identity, "snapshot": snapshot,
        "generation": generation, "requiresClearance": clearance,
        "revision": if undo { Value::Null } else { original["revision"].clone() },
        "original": bound, "completed": completed, "conflicts": conflicts,
        "changes": pending, "authority": if undo { "T3" } else { "T1" }, "next": next,
    });
    bind(&mut plan);
    if let Some(token) = token {
        if plan["approval"] != token || !conflicts.is_empty() {
            return refuse("Changed plan or conflicting files. Preview recovery again.");
        }
        let mut payload = Map::new();
        payload.insert("approval".into(), json!(token));
        authorized(&mut plan, &marker, payload, |plan| {
            for change in plan["changes"].as_array().ok_or(Error::Invalid)?.clone() {
                let path = change["path"].as_str().ok_or(Error::Invalid)?;
                let data = files
                    .iter()
                    .find(|(p, _)| p == path)
                    .and_then(|(_, d)| d.clone());
                write_one(
                    root,
                    path,
                    &change["before"],
                    data.as_deref(),
                    &change["beforeMode"],
                    change["afterMode"].as_u64().unwrap_or(0o600) as u32,
                )?;
            }
            if !undo {
                let errors = validate(&parse_record(root)?, root, &inventory(root)?)?;
                plan["installation"] = json!(if errors.is_empty() {
                    "complete"
                } else {
                    "incomplete"
                });
                plan["errors"] = json!(errors);
                plan["release"] = json!("blocked");
            }
            Ok(())
        })?;
        plan["applied"] = json!(true);
    }
    Ok(plan)
}
