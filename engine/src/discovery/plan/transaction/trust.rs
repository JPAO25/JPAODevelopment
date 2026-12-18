//! The fixture supplies a simulated filesystem root and administrator.
//! A deployed runner must pin these to / and uid 0, outside the request.
use super::*;

#[cfg(target_os = "macos")]
pub(super) const DIRECTORY: &str = "private/etc/jpao";
#[cfg(not(target_os = "macos"))]
pub(super) const DIRECTORY: &str = "etc/jpao";

fn protected(s: &Stat, admin: u32) -> Result<()> {
    if s.st_uid != admin || s.st_mode & 0o7022 != 0 {
        return Err(DENIED);
    }
    Ok(())
}
fn anchor(dir: &OwnedFd, name: &str, admin: u32) -> Result<String> {
    let s = metadata(dir, name)?.ok_or(DENIED)?;
    protected(&s, admin)?;
    if FileType::from_raw_mode(s.st_mode) != FileType::RegularFile
        || s.st_nlink != 1
        || s.st_size as u64 > 4096
    {
        return Err(DENIED);
    }
    let data = String::from_utf8(read_file(dir, name, &s)?).map_err(|_| DENIED)?;
    let line = data.strip_suffix('\n').unwrap_or(&data);
    if line.contains(['\r', '\n', '\0']) {
        return Err(DENIED);
    }
    Ok(line.into())
}
#[cfg(test)]
pub(super) fn verify(
    root: &OwnedFd,
    admin: u32,
    expected: &PublicKey,
    measured: &str,
) -> Result<()> {
    let mut dir = rustix::io::fcntl_dupfd_cloexec(root, 3).map_err(|_| ERROR)?;
    protected(&fs::fstat(&dir).map_err(|_| ERROR)?, admin)?;
    for name in DIRECTORY.split('/') {
        let info = metadata(&dir, name)?.ok_or(DENIED)?;
        protected(&info, admin)?;
        dir = child_dir(&dir, name, &info)?;
    }
    let key = PublicKey::from_openssh(&anchor(&dir, "owner.pub", admin)?).map_err(|_| DENIED)?;
    if key.algorithm() != Algorithm::Ed25519
        || key.key_data() != expected.key_data()
        || measured.len() != 64
        || !measured.bytes().all(|c| c.is_ascii_hexdigit())
        || anchor(&dir, "engine.sha256", admin)? != measured
    {
        return Err(DENIED);
    }
    Ok(())
}

#[cfg(not(test))]
#[derive(Deserialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct Binding {
    pub(crate) repo: String,
    pub(crate) repository_id: u64,
    uid: u32,
    sha256: String,
}

#[cfg(not(test))]
fn system() -> Result<(OwnedFd, Binding, PublicKey)> {
    let mut dir = open_root(Path::new("/"))?;
    protected(&fs::fstat(&dir).map_err(|_| DENIED)?, 0)?;
    for name in DIRECTORY.split('/') {
        let info = metadata(&dir, name)?.ok_or(DENIED)?;
        protected(&info, 0)?;
        dir = child_dir(&dir, name, &info)?;
    }
    let raw = anchor(&dir, "drill.json", 0)?;
    if !raw.trim_start().starts_with('{') {
        return Err(DENIED);
    }
    let binding: Binding = serde_json::from_str(&raw).map_err(|_| DENIED)?;
    let uid = rustix::process::getuid();
    if uid.is_root()
        || uid != rustix::process::geteuid()
        || uid.as_raw() != binding.uid
        || binding.repository_id == 0
    {
        return Err(DENIED);
    }
    let key = PublicKey::from_openssh(&anchor(&dir, "owner.pub", 0)?).map_err(|_| DENIED)?;
    if key.algorithm() != Algorithm::Ed25519 {
        return Err(DENIED);
    }
    Ok((dir, binding, key))
}

#[cfg(not(test))]
pub(crate) fn runner() -> Result<Runner> {
    use sha2::{Digest, Sha256};
    let (dir, binding, key) = system()?;
    let base = Path::new("/").join(DIRECTORY);
    let exe = std::env::current_exe().map_err(|_| DENIED)?;
    if exe != base.join("jpao-drill") {
        return Err(DENIED);
    }
    let info = metadata(&dir, "jpao-drill")?.ok_or(DENIED)?;
    protected(&info, 0)?;
    if info.st_nlink != 1
        || FileType::from_raw_mode(info.st_mode) != FileType::RegularFile
        || info.st_size as u64 > 256 * 1024 * 1024
    {
        return Err(DENIED);
    }
    #[cfg(target_os = "linux")]
    let exe = Path::new("/proc/self/exe");
    let mut file = File::open(exe).map_err(|_| DENIED)?;
    let mut hash = Sha256::new();
    std::io::copy(&mut file, &mut hash).map_err(|_| DENIED)?;
    let bundle = format!("{:x}", hash.finalize());
    if bundle != binding.sha256 {
        return Err(DENIED);
    }
    Ok(Runner {
        home: base.join("drill"),
        binding,
        key,
        bundle,
    })
}

#[cfg(not(test))]
pub(crate) fn recheck(r: &Runner, v: &Stat) -> Result<()> {
    let (dir, binding, key) = system()?;
    let vault = metadata(&dir, "drill")?.ok_or(DENIED)?;
    if binding != r.binding
        || key.key_data() != r.key.key_data()
        || (vault.st_dev, vault.st_ino) != (v.st_dev, v.st_ino)
    {
        return Err(DENIED);
    }
    Ok(())
}
