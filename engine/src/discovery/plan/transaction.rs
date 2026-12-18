//! Shared secure file operations. Local target mutation stays test-only.
#[cfg(test)]
use super::Files;
use super::{CHECK, WORKFLOW, digest};
use crate::discovery::{self, *};
use rustix::fs::{self, FlockOperation, RawMode};
use serde::de::DeserializeOwned;
use ssh_key::{Algorithm, PublicKey, SshSig};
use std::{
    io::Write,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};
mod host;
#[cfg(test)]
mod tests;
#[cfg(all(feature = "owner-drill", not(test)))]
pub(crate) use host::drill;
mod trust;

const DENIED: &str = "decision refused";
const INTERRUPTED: &str = "interrupted";
#[cfg(test)]
const LIMIT: usize = 1024;
const RECEIPT: &str = if cfg!(test) {
    "receipt"
} else {
    "host.receipt"
};
const REQUEST: &[u8] = br#"{"schema":1,"policy":1}"#;

fn encode<T: Serialize>(v: &T) -> Result<Vec<u8>> {
    serde_json::to_vec(v).map_err(|_| ERROR)
}
fn now() -> Result<u64> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| ERROR)?
        .as_secs())
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
struct Proof {
    raw: String,
    signature: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Approval {
    plan: String,
    issued: u64,
    expires: u64,
}
#[cfg(test)]
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Clearance {
    plan: String,
    issued: u64,
    requirements: String,
    reference: String,
}

impl Proof {
    fn verify<T: DeserializeOwned>(&self, key: &PublicKey, ns: &str) -> Result<T> {
        if key.algorithm() != Algorithm::Ed25519
            || self.raw.len() > 65536
            || self.signature.len() > 4096
        {
            return Err(DENIED);
        }
        let sig = SshSig::from_pem(&self.signature).map_err(|_| DENIED)?;
        key.verify(ns, self.raw.as_bytes(), &sig)
            .map_err(|_| DENIED)?;
        if !self.raw.trim_start().starts_with('{') {
            return Err(DENIED);
        }
        serde_json::from_str(&self.raw).map_err(|_| DENIED)
    }
    fn approve(&self, key: &PublicKey, id: &str, at: u64) -> Result<()> {
        let a: Approval = self.verify(key, "jpao-approve")?;
        if a.plan != id || a.issued > at || at >= a.expires || a.expires - a.issued > 900 {
            return Err(DENIED);
        }
        Ok(())
    }
    #[cfg(test)]
    fn retire(&self, key: &PublicKey, id: &str, at: u64) -> Result<()> {
        let c: Clearance = self.verify(key, "jpao-retire")?;
        if c.plan != id
            || c.issued > at
            || at - c.issued >= 900
            || !matches!(c.requirements.as_str(), "removed" | "never-enforced")
            || c.reference
                .chars()
                .all(|c| c.is_whitespace() || matches!(c, '\u{1c}'..='\u{1f}'))
        {
            return Err(DENIED);
        }
        Ok(())
    }
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
#[serde(deny_unknown_fields)]
struct Image {
    data: String,
    mode: RawMode,
}
#[cfg(test)]
#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
struct Change {
    path: String,
    before: Option<Image>,
    after: Option<Image>,
}
#[cfg(test)]
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Plan {
    scope: Value,
    action: String,
    request: Value,
    snapshot: String,
    revision: String,
    original: Option<String>,
    generation: usize,
    hosted: bool,
    clearance: bool,
    changes: Vec<Change>,
}
#[cfg(test)]
impl Plan {
    fn id(&self) -> Result<String> {
        Ok(digest(&encode(self)?))
    }
}
#[cfg(test)]
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Journal {
    plan: Plan,
    proof: Proof,
    accepted: u64,
    retirement: Option<Proof>,
}

fn owned(s: &Stat) -> bool {
    s.st_uid == rustix::process::getuid().as_raw() && s.st_mode & 0o7022 == 0
}
fn read(dir: &OwnedFd, name: &str) -> Result<Option<Image>> {
    let Some(s) = metadata(dir, name)? else {
        return Ok(None);
    };
    if !owned(&s)
        || s.st_nlink != 1
        || FileType::from_raw_mode(s.st_mode) != FileType::RegularFile
        || s.st_size as u64 > FILE_MAX
    {
        return Err(ERROR);
    }
    Ok(Some(Image {
        data: String::from_utf8(read_file(dir, name, &s)?).map_err(|_| ERROR)?,
        mode: s.st_mode & 0o777,
    }))
}
fn sync(dir: &OwnedFd) -> Result<()> {
    fs::fsync(dir).map_err(|_| ERROR)
}
fn create(dir: &OwnedFd, name: &str, data: &[u8], mode: RawMode) -> Result<()> {
    if data.len() as u64 > FILE_MAX {
        return Err(ERROR);
    }
    let fd = fs::openat(
        dir,
        name,
        OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::CLOEXEC,
        Mode::RUSR | Mode::WUSR,
    )
    .map_err(|_| ERROR)?;
    let mut f = File::from(fd);
    f.write_all(data).map_err(|_| ERROR)?;
    fs::fchmod(&f, Mode::from_raw_mode(mode)).map_err(|_| ERROR)?;
    f.sync_all().map_err(|_| ERROR)?;
    sync(dir)
}
// The final name is the reservation. An interrupted preparation can
// leave a private scratch file but never a partially decoded reservation.
fn publish(dir: &OwnedFd, name: &str, data: &[u8], interrupt: bool) -> Result<()> {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| ERROR)?
        .as_nanos();
    let pending = format!(".pending-{}-{nonce}-{name}", std::process::id());
    create(dir, &pending, data, 0o600)?;
    if interrupt {
        return Err(INTERRUPTED);
    }
    if let Err(e) = fs::renameat_with(dir, &*pending, dir, name, fs::RenameFlags::NOREPLACE) {
        fs::unlinkat(dir, &*pending, AtFlags::empty()).map_err(|_| ERROR)?;
        return Err(if e == rustix::io::Errno::EXIST {
            "already reserved"
        } else {
            ERROR
        });
    }
    sync(dir)
}

fn parent(root: &OwnedFd, path: &str, make: bool) -> Result<Option<OwnedFd>> {
    let mut dir = rustix::io::fcntl_dupfd_cloexec(root, 3).map_err(|_| ERROR)?;
    for name in path
        .rsplit_once('/')
        .map(|(dirs, _)| dirs)
        .into_iter()
        .flat_map(|dirs| dirs.split('/'))
    {
        if metadata(&dir, name)?.is_none() {
            if !make {
                return Ok(None);
            }
            fs::mkdirat(&dir, name, Mode::RWXU).map_err(|_| ERROR)?;
            sync(&dir)?;
        }
        let s = metadata(&dir, name)?.ok_or(ERROR)?;
        if !owned(&s) {
            return Err(ERROR);
        }
        dir = child_dir(&dir, name, &s)?;
    }
    Ok(Some(dir))
}
fn leaf(path: &str) -> &str {
    path.rsplit('/').next().unwrap()
}
fn current(root: &OwnedFd, path: &str) -> Result<Option<Image>> {
    match parent(root, path, false)? {
        Some(dir) => read(&dir, leaf(path)),
        None => Ok(None),
    }
}
// Keep staging and displaced bytes in the private vault. A crashed
// generation never shares its scratch name with a recovery attempt.
#[cfg(test)]
fn write_one(
    l: &Locked,
    c: &Change,
    tmp: &str,
    interrupt: bool,
    before_publish: impl FnOnce(),
) -> Result<()> {
    let dir = parent(&l.root, &c.path, true)?.ok_or(ERROR)?;
    let name = leaf(&c.path);
    if let Some(image) = &c.after {
        create(&l.vault, tmp, image.data.as_bytes(), image.mode)?;
    }
    if interrupt {
        return Err(INTERRUPTED);
    }
    if read(&dir, name)? != c.before {
        return Err(ERROR);
    }
    before_publish();
    let exclusive = fs::RenameFlags::NOREPLACE;
    match (&c.before, &c.after) {
        (None, Some(_)) => fs::renameat_with(&l.vault, tmp, &dir, name, exclusive),
        (Some(_), None) => fs::renameat_with(&dir, name, &l.vault, tmp, exclusive),
        (Some(_), Some(_)) => {
            fs::renameat_with(&l.vault, tmp, &dir, name, fs::RenameFlags::EXCHANGE)
        }
        _ => return Err(ERROR),
    }
    .map_err(|_| ERROR)?;
    sync(&dir)?;
    sync(&l.vault)?;
    if !matches!(read(&l.vault,tmp),Ok(ref old) if old==&c.before) {
        return Err("displaced file changed; inspect private vault");
    }
    if current(&l.root, &c.path)? != c.after {
        return Err(ERROR);
    }
    Ok(())
}

// Hash the entire small fixture, including skipped paths and Git metadata.
#[derive(Default)]
struct Snapshot {
    files: BTreeMap<String, (RawMode, String)>,
    bytes: usize,
}
impl Snapshot {
    fn walk(&mut self, dir: &OwnedFd, prefix: &str, depth: usize) -> Result<()> {
        if depth > 32 {
            return Err(ERROR);
        }
        for e in fs::Dir::read_from(dir).map_err(|_| ERROR)? {
            let e = e.map_err(|_| ERROR)?;
            let n = e.file_name().to_str().map_err(|_| ERROR)?;
            if matches!(n, "." | "..") {
                continue;
            }
            if self.files.len() >= 12000 {
                return Err(ERROR);
            }
            let path = format!("{prefix}{n}");
            let s = metadata(dir, n)?.ok_or(ERROR)?;
            if !owned(&s) {
                return Err(ERROR);
            }
            if FileType::from_raw_mode(s.st_mode) == FileType::Directory {
                self.files.insert(path.clone(), (s.st_mode, String::new()));
                self.walk(&child_dir(dir, n, &s)?, &format!("{path}/"), depth + 1)?;
            } else {
                let image = read(dir, n)?.ok_or(ERROR)?;
                self.bytes += image.data.len();
                if self.bytes > 64 * 1024 * 1024 {
                    return Err(ERROR);
                }
                self.files
                    .insert(path, (s.st_mode, digest(image.data.as_bytes())));
            }
        }
        Ok(())
    }
}
#[cfg(test)]
#[derive(Clone, Copy)]
enum Task<'a> {
    Install(&'a str, &'a [u8]),
    Resume,
    Rollback,
}
struct Runner {
    home: PathBuf,
    key: PublicKey,
    bundle: String,
    #[cfg(not(test))]
    binding: trust::Binding,
}
struct Locked {
    root: OwnedFd,
    vault: OwnedFd,
    scope: Value,
}
impl Drop for Locked {
    fn drop(&mut self) {
        // A concurrent fork can briefly retain the open file description
        // even with CLOEXEC. Release the lock before closing our handle.
        let _ = fs::flock(&self.root, FlockOperation::Unlock);
    }
}
impl Runner {
    fn lock(&self) -> Result<Locked> {
        let vault = open_root(&self.home)?;
        let v = fs::fstat(&vault).map_err(|_| ERROR)?;
        let s = metadata(&vault, "repo")?.ok_or(ERROR)?;
        if !owned(&v) || v.st_mode & 0o777 != 0o700 || !owned(&s) {
            return Err(ERROR);
        }
        #[cfg(test)]
        trust::verify(
            &vault,
            rustix::process::getuid().as_raw(),
            &self.key,
            &self.bundle,
        )?;
        #[cfg(not(test))]
        trust::recheck(self, &v)?;
        let root = child_dir(&vault, "repo", &s)?;
        fs::flock(&root, FlockOperation::NonBlockingLockExclusive)
            .map_err(|_| "target lock unavailable")?;
        let scope = json!([
            if cfg!(test) {
                "jpao-rust-fixture-v1"
            } else {
                "jpao-owner-drill-v1"
            },
            self.bundle,
            self.home.join(RECEIPT),
            v.st_dev,
            v.st_ino,
            self.home.join("repo"),
            s.st_dev,
            s.st_ino,
            s.st_mode,
            1
        ]);
        Ok(Locked { root, vault, scope })
    }
    fn inspect(&self, action: &str, input: &[u8]) -> Result<Value> {
        discovery::discover(action, &self.home.join("repo"), input, &Policy::load()?)
    }
    #[cfg(test)]
    fn preview(&self, task: Task) -> Result<Plan> {
        self.plan(&self.lock()?, task)
    }
    // Check the signed history before allowing another recovery. A missing
    // audit denotes interruption. A mismatched audit or displaced edit
    // requires manual inspection, even if the target now looks complete.
    #[cfg(test)]
    fn history(&self, l: &Locked, name: &str) -> Result<(Journal, String, bool)> {
        let raw = read(&l.vault, name)?.ok_or(ERROR)?;
        if raw.mode != 0o600 {
            return Err(ERROR);
        }
        let j: Journal = serde_json::from_str(&raw.data).map_err(|_| ERROR)?;
        let id = j.plan.id()?;
        j.proof.approve(&self.key, &id, j.accepted)?;
        if j.plan.scope != l.scope {
            return Err(ERROR);
        }
        if j.plan.clearance {
            j.retirement
                .as_ref()
                .ok_or(DENIED)?
                .retire(&self.key, &id, j.accepted)?;
        }
        let audit = read(&l.vault, &format!("{name}.audit"))?;
        if audit
            .as_ref()
            .is_some_and(|a| a.mode != 0o600 || a.data != id)
        {
            return Err(ERROR);
        }
        for (i, c) in j.plan.changes.iter().enumerate() {
            let staged = read(&l.vault, &format!("{name}.stage-{i}"))?;
            if staged != c.before && (audit.is_some() || (staged.is_some() && staged != c.after)) {
                return Err("unexpected displaced image");
            }
        }
        Ok((j, id, audit.is_some()))
    }
    #[cfg(test)]
    fn plan(&self, l: &Locked, task: Task) -> Result<Plan> {
        let mut snap = Snapshot::default();
        snap.walk(&l.root, "", 0)?;
        let git: BTreeMap<_, _> = snap
            .files
            .iter()
            .filter(|(p, _)| p.starts_with(".git/"))
            .collect();
        let mut p = Plan {
            scope: l.scope.clone(),
            snapshot: digest(&encode(&snap.files)?),
            revision: digest(&encode(&git)?),
            action: String::new(),
            request: Value::Null,
            original: None,
            generation: 0,
            hosted: false,
            clearance: false,
            changes: vec![],
        };
        let allowed = Files::new()?.paths;
        if let Task::Install(action, input) = task {
            if !matches!(action, "init" | "promote" | "upgrade")
                || metadata(&l.vault, RECEIPT)?.is_some()
            {
                return Err(ERROR);
            }
            let mut report = self.inspect(action, input)?;
            if report["plan_blocked"] != false {
                return Err(ERROR);
            }
            p.action = action.into();
            p.request = serde_json::from_slice(input).map_err(|_| ERROR)?;
            p.hosted = report["ci"] == "github-actions";
            let desired: Vec<(String, Vec<u8>)> =
                serde_json::from_value(report["fixture_contents"].take()).map_err(|_| ERROR)?;
            for (path, data) in desired {
                if !allowed.contains(&path) {
                    return Err(ERROR);
                }
                let before = current(&l.root, &path)?;
                let after = Some(Image {
                    data: String::from_utf8(data).map_err(|_| ERROR)?,
                    mode: before.as_ref().map_or(0o600, |i| i.mode),
                });
                if before != after {
                    p.changes.push(Change {
                        path,
                        before,
                        after,
                    })
                }
            }
        } else {
            let (j, id, complete) = self.history(l, RECEIPT)?;
            let mut history = digest(&encode(&(&id, complete))?);
            let undo = matches!(task, Task::Rollback);
            if j.plan.scope != p.scope
                || j.plan.original.is_some()
                || (!undo && p.revision != j.plan.revision)
            {
                return Err(ERROR);
            }
            if !undo && self.inspect("discover", REQUEST)?["discovery_blocked"] != false {
                return Err(ERROR);
            }
            // Check the bounded namespace before decoding any old journal.
            for n in 0..LIMIT {
                if metadata(&l.vault, &format!(".used-{n}"))?.is_some() {
                    if p.generation != n {
                        return Err("missing generation");
                    }
                    p.generation += 1;
                }
            }
            if p.generation == LIMIT {
                return Err("generation limit");
            }
            for n in 0..p.generation {
                let name = format!(".used-{n}");
                let (prior, hash, complete) = self.history(l, &name)?;
                if prior.plan.original.as_ref() != Some(&id)
                    || prior.plan.generation != n
                    || prior.plan.request != json!(history)
                {
                    return Err(ERROR);
                }
                history = digest(&encode(&(history, hash, complete))?);
            }
            p.request = json!(history);
            p.original = Some(id);
            p.action = if undo { "rollback" } else { "resume" }.into();
            p.hosted = j.plan.hosted || current(&l.root, WORKFLOW)?.is_some();
            let mut changes = j.plan.changes;
            if undo {
                changes.reverse()
            }
            for mut c in changes {
                if !allowed.contains(&c.path) {
                    return Err(ERROR);
                }
                if undo {
                    std::mem::swap(&mut c.before, &mut c.after)
                }
                let state = current(&l.root, &c.path)?;
                if state == c.after {
                    continue;
                }
                if state != c.before {
                    return Err(ERROR);
                }
                p.clearance |= undo && (c.path == WORKFLOW || (p.hosted && c.path == CHECK));
                p.changes.push(c)
            }
        }
        if p.changes.is_empty() {
            return Err("no pending changes");
        }
        Ok(p)
    }
    #[cfg(test)]
    fn execute(
        &self,
        task: Task,
        proof: Proof,
        retire: Option<Proof>,
        stop: Option<usize>,
    ) -> Result<()> {
        let l = self.lock()?;
        let p = self.plan(&l, task)?;
        let id = p.id()?;
        let accepted = now()?;
        proof.approve(&self.key, &id, accepted)?;
        if p.clearance {
            retire
                .as_ref()
                .ok_or(DENIED)?
                .retire(&self.key, &id, accepted)?
        }
        let marker = if p.original.is_none() {
            RECEIPT.into()
        } else {
            format!(".used-{}", p.generation)
        };
        let j = Journal {
            plan: p,
            proof,
            accepted,
            retirement: retire,
        };
        publish(&l.vault, &marker, &encode(&j)?, false)?;
        tests::checkpoint("reserved");
        for (i, c) in j.plan.changes.iter().enumerate() {
            write_one(
                &l,
                c,
                &format!("{marker}.stage-{i}"),
                stop == Some(i),
                || {},
            )?;
            if i == 0 {
                tests::checkpoint("first-write");
            }
        }
        for c in &j.plan.changes {
            if current(&l.root, &c.path)? != c.after {
                return Err(ERROR);
            }
        }
        if j.plan.action != "rollback"
            && self.inspect("check", REQUEST)?["installation"] != "complete"
        {
            return Err("incomplete installation");
        }
        tests::checkpoint("before-audit");
        if stop == Some(j.plan.changes.len()) {
            return Err(INTERRUPTED);
        }
        publish(&l.vault, &format!("{marker}.audit"), id.as_bytes(), false)
    }
}
