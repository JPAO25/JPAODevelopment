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
