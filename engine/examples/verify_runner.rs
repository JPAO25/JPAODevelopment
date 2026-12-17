//! Standalone owner preflight. Never execute the candidate or modify trust.
#![forbid(unsafe_code)]
use sha2::{Digest, Sha256};
use ssh_key::{Algorithm, PublicKey};
use std::{
    env, fs,
    io::{self, Read},
    os::unix::fs::MetadataExt,
    path::Path,
    process::{Command, ExitCode, Stdio},
};
const REPO: &str = "JPAO25/JPAODevelopment";
#[cfg(target_os = "macos")]
const ROOT: &str = "/private/etc/jpao";
#[cfg(not(target_os = "macos"))]
const ROOT: &str = "/etc/jpao";
type Result<T> = std::result::Result<T, &'static str>;
const UNSAFE: &str = "unsafe or missing runner input";
const INVALID: &str = "invalid runner trust material";
const FAILED: &str = "release attestation failed";

fn protected(path: &Path, uid: u32, dir: bool) -> Result<()> {
    let m = fs::symlink_metadata(path).map_err(|_| UNSAFE)?;
    if m.uid() != uid
        || m.mode() & 0o7022 != 0
        || if dir {
            !m.is_dir()
        } else {
            !m.is_file() || m.nlink() != 1
        }
    {
        return Err(UNSAFE);
    }
    Ok(())
}
fn line(dir: &Path, name: &str, uid: u32) -> Result<String> {
    let p = dir.join(name);
    protected(&p, uid, false)?;
    let mut text = String::new();
    fs::File::open(p)
        .map_err(|_| UNSAFE)?
        .take(4097)
        .read_to_string(&mut text)
        .map_err(|_| INVALID)?;
    if text.len() > 4096 {
        return Err(INVALID);
    }
    let s = text.strip_suffix('\n').unwrap_or(&text);
    if s.contains(['\n', '\r', '\0']) {
        return Err(INVALID);
    }
    Ok(s.into())
}

fn measure(dir: &Path, uid: u32) -> Result<String> {
    protected(dir, uid, true)?;
    let owner = PublicKey::from_openssh(&line(dir, "owner.pub", uid)?).map_err(|_| INVALID)?;
    if owner.algorithm() != Algorithm::Ed25519 {
        return Err(INVALID);
    }
    let pin = line(dir, "engine.sha256", uid)?;
    let path = dir.join("jpao-assess");
    protected(&path, uid, false)?;
    let mut f = fs::File::open(path).map_err(|_| UNSAFE)?;
    let meta = f.metadata().map_err(|_| UNSAFE)?;
    if meta.len() == 0 || meta.len() > 256 * 1024 * 1024 || meta.mode() & 0o111 == 0 {
        return Err(INVALID);
    }
    let mut hash = Sha256::new();
    io::copy(&mut f, &mut hash).map_err(|_| INVALID)?;
    let digest = format!("{:x}", hash.finalize());
    if pin != digest {
        return Err("candidate digest mismatch");
    }
    Ok(digest)
}
fn args(commit: &str) -> Result<Vec<String>> {
    if !matches!(commit.len(), 40 | 64) || !commit.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("supply the independently reviewed full commit");
    }
    Ok(vec![
        "attestation".into(),
        "verify".into(),
        format!("{ROOT}/jpao-assess"),
        "--repo".into(),
        REPO.into(),
        "--signer-workflow".into(),
        format!("{REPO}/.github/workflows/release.yml"),
        "--source-ref".into(),
        "refs/heads/main".into(),
        "--source-digest".into(),
        commit.into(),
        "--predicate-type".into(),
        "https://slsa.dev/provenance/v1".into(),
        "--deny-self-hosted-runners".into(),
    ])
}
fn attest(dir: &Path, uid: u32, run: impl FnOnce() -> Result<bool>) -> Result<String> {
    let pin = measure(dir, uid)?;
    if !run()? || measure(dir, uid)? != pin {
        return Err(FAILED);
    }
    Ok(pin)
}

fn bounded_status(cmd: &mut Command) -> Result<bool> {
    let mut child = cmd.spawn().map_err(|_| FAILED)?;
    let start = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status.success()),
            Ok(None) if start.elapsed().as_secs() < 60 => {
                std::thread::sleep(std::time::Duration::from_millis(100))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(FAILED);
            }
        }
    }
}

fn verify() -> Result<String> {
    let mut input = env::args_os().skip(1);
    let commit = input
        .next()
        .ok_or(INVALID)?
        .into_string()
        .map_err(|_| INVALID)?;
    if input.next().is_some() {
        return Err(INVALID);
    }
    let flags = args(&commit)?;
    let dir = Path::new(ROOT);
    // Walk top down. Only the administrator can replace a checked component.
    for parent in dir.ancestors().collect::<Vec<_>>().into_iter().rev() {
        protected(parent, 0, true)?
    }

    let gh = dir.join("gh");
    protected(&gh, 0, false)?;
    let mut cmd = Command::new(gh);
    cmd.args(flags)
        .current_dir("/")
        .env_clear()
        .env("HOME", ROOT)
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env("GH_CONFIG_DIR", ROOT)
        .stdin(Stdio::null());
    if let Some(token) = env::var_os("GH_TOKEN") {
        cmd.env("GH_TOKEN", token);
    }
    attest(dir, 0, || bounded_status(&mut cmd))
}
fn main() -> ExitCode {
    match verify() {
        Ok(hash) => {
            println!("Verified candidate SHA-256 {hash}");
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("{e}");
            ExitCode::from(2)
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::{PermissionsExt, symlink};
    #[test]
    fn exact_provenance() {
        let commit = "a".repeat(40);
        let sha256 = "b".repeat(64);
        assert_eq!(args(&sha256).unwrap()[10], sha256);
        assert!(args(&sha256[..63]).is_err());
        for bad in ["main", "--help", &"g".repeat(40), &commit[..39]] {
            assert!(args(bad).is_err());
        }
        let flags = args(&commit).unwrap();
        assert_eq!(flags[2], format!("{ROOT}/jpao-assess"));
        assert_eq!(
            &flags[3..],
            [
                "--repo",
                REPO,
                "--signer-workflow",
                "JPAO25/JPAODevelopment/.github/workflows/release.yml",
                "--source-ref",
                "refs/heads/main",
                "--source-digest",
                &commit,
                "--predicate-type",
                "https://slsa.dev/provenance/v1",
                "--deny-self-hosted-runners"
            ]
        );
    }
    #[test]
    fn staged_candidate() {
        let dir = env::temp_dir().join(format!("jpao-verify-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
        let uid = rustix::process::getuid().as_raw();
        assert!(
            Command::new("/usr/bin/ssh-keygen")
                .current_dir(&dir)
                .args(["-q", "-t", "ed25519", "-N", "", "-f", "owner"])
                .status()
                .unwrap()
                .success()
        );
        let file = dir.join("jpao-assess");
        fs::write(&file, b"fixture").unwrap();
        fs::set_permissions(&file, fs::Permissions::from_mode(0o755)).unwrap();
        let pin = format!("{:x}", Sha256::digest(b"fixture"));
        fs::write(dir.join("engine.sha256"), &pin).unwrap();
        assert_eq!(measure(&dir, uid).unwrap(), pin);
        assert!(measure(&dir, uid.wrapping_add(1)).is_err());
        assert_eq!(attest(&dir, uid, || Ok(false)), Err(FAILED));
        assert_eq!(attest(&dir, uid, || Err(FAILED)), Err(FAILED));
        assert_eq!(attest(&dir, uid, || Ok(true)).unwrap(), pin);
        assert!(
            attest(&dir, uid, || {
                fs::write(&file, b"different").unwrap();
                Ok(true)
            })
            .is_err()
        );
        assert!(measure(&dir, uid).is_err());
        fs::rename(&file, dir.join("other")).unwrap();
        symlink("other", &file).unwrap();
        assert_eq!(measure(&dir, uid), Err(UNSAFE));
        fs::remove_dir_all(dir).unwrap();
    }
}
