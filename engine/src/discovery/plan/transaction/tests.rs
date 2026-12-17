use super::*;
use std::{
    fs as disk,
    os::unix::fs::{DirBuilderExt, PermissionsExt, symlink},
    process::Command,
    sync::{
        LazyLock,
        atomic::{AtomicUsize, Ordering},
    },
};
static BUNDLE: LazyLock<String> =
    LazyLock::new(|| digest(&disk::read(std::env::current_exe().unwrap()).unwrap()));
static COUNT: AtomicUsize = AtomicUsize::new(0);
pub(super) fn fixture() -> Runner {
    let home = std::env::temp_dir().canonicalize().unwrap().join(format!(
        "jpao-{}-{}-{}",
        std::process::id(),
        now().unwrap(),
        COUNT.fetch_add(1, Ordering::Relaxed)
    ));
    disk::DirBuilder::new().mode(0o700).create(&home).unwrap();
    disk::DirBuilder::new()
        .mode(0o700)
        .create(home.join("repo"))
        .unwrap();
    assert!(
        Command::new("/usr/bin/ssh-keygen")
            .current_dir(&home)
            .args(["-q", "-t", "ed25519", "-N", "", "-f", "owner"])
            .status()
            .unwrap()
            .success()
    );
    let key =
        PublicKey::from_openssh(&disk::read_to_string(home.join("owner.pub")).unwrap()).unwrap();
    let trust = home.join(trust::DIRECTORY);
    disk::create_dir_all(&trust).unwrap();
    disk::copy(home.join("owner.pub"), trust.join("owner.pub")).unwrap();
    disk::write(trust.join("engine.sha256"), BUNDLE.as_bytes()).unwrap();
    Runner {
        home,
        key,
        bundle: BUNDLE.clone(),
    }
}
impl Drop for Runner {
    fn drop(&mut self) {
        disk::remove_dir_all(&self.home).unwrap()
    }
}
impl Runner {
    pub(super) fn sign(&self, ns: &str, doc: Value) -> Proof {
        let raw = doc.to_string();
        let name = format!(
            "decision-{}-{}",
            std::process::id(),
            COUNT.fetch_add(1, Ordering::Relaxed)
        );
        disk::write(self.home.join(&name), &raw).unwrap();
        assert!(
            Command::new("/usr/bin/ssh-keygen")
                .current_dir(&self.home)
                .args(["-q", "-Y", "sign", "-n", ns, "-f", "owner", &name])
                .status()
                .unwrap()
                .success()
        );
        Proof {
            raw,
            signature: disk::read_to_string(self.home.join(format!("{name}.sig"))).unwrap(),
        }
    }
    fn approval(&self, p: &Plan) -> Proof {
        let t = now().unwrap();
        self.sign(
            "jpao-approve",
            json!({"plan":p.id().unwrap(),"issued":t,"expires":t+600}),
        )
    }
    pub(super) fn install(&self, task: Task) {
        let proof = self.approval(&self.preview(task).unwrap());
        self.execute(task, proof, None, None).unwrap();
    }
}
const INIT: Task = Task::Install("init", REQUEST);
#[test]
fn interrupted_restart_replay_and_rollback() {
    let r = fixture();
    let p = r.preview(INIT).unwrap();
    let a = r.approval(&p);
    let lock = r.lock().unwrap();
    assert!(r.execute(INIT, a.clone(), None, None).is_err());
    drop(lock);
    assert_eq!(r.execute(INIT, a.clone(), None, Some(2)), Err(INTERRUPTED));
    assert!(!r.home.join("receipt.audit").exists());
    assert!(r.execute(INIT, a, None, None).is_err());
    let secret = r.home.join("repo/.env");
    disk::write(&secret, "synthetic").unwrap();
    assert!(r.preview(Task::Resume).is_err());
    assert!(!r.home.join(".used-0").exists());
    disk::remove_file(secret).unwrap();
    let next = r.preview(Task::Resume).unwrap();
    assert_eq!(next.changes.len() + 2, p.changes.len());
    let b = r.approval(&next);
    assert_eq!(
        r.execute(Task::Resume, b.clone(), None, Some(0)),
        Err(INTERRUPTED)
    );
    assert_eq!(r.execute(Task::Resume, b, None, None), Err(DENIED));
    r.install(Task::Resume);
    assert!(r.home.join(".used-1.audit").exists());
    r.install(Task::Rollback);
    for c in p.changes {
        assert!(!r.home.join("repo").join(c.path).exists())
    }
    assert!(r.home.join(".used-2.audit").exists());
}
#[test]
fn reject_changed_snapshot_wrong_key_and_unsafe_paths() {
    let r = fixture();
    let p = r.preview(INIT).unwrap();
    let a = r.approval(&p);
    assert_eq!(
        r.execute(INIT, fixture().approval(&p), None, None),
        Err(DENIED)
    );
    let link = r.home.join("repo/example");
    disk::write(&link, "changed").unwrap();
    assert_eq!(r.execute(INIT, a.clone(), None, None), Err(DENIED));
    disk::remove_file(&link).unwrap();
    symlink(&r.home, &link).unwrap();
    assert!(r.execute(INIT, a.clone(), None, None).is_err());
    disk::remove_file(link).unwrap();
    let receipt = r.home.join(RECEIPT);
    symlink(r.home.join("owner"), &receipt).unwrap();
    assert!(r.execute(INIT, a.clone(), None, None).is_err());
    disk::remove_file(&receipt).unwrap();
    disk::set_permissions(&r.home, disk::Permissions::from_mode(0o755)).unwrap();
    assert!(r.execute(INIT, a, None, None).is_err());
    assert!(!receipt.exists());
    assert_eq!(disk::read_dir(r.home.join("repo")).unwrap().count(), 0);
}
#[test]
fn strict_decisions() {
    let r = fixture();
    let t = now().unwrap();
    for (start, end) in [(t - 1, t), (t, t + 901), (t + 1, t + 2)] {
        let a = r.sign(
            "jpao-approve",
            json!({"plan":"id","issued":start,"expires":end}),
        );
        assert!(a.approve(&r.key, "id", t).is_err());
    }
    let positional = r.sign("jpao-approve", json!(["id", t, t + 900]));
    assert!(positional.approve(&r.key, "id", t).is_err());
    let mut valid = r.sign(
        "jpao-approve",
        json!({"plan":"id","issued":t,"expires":t+900}),
    );
    valid.approve(&r.key, "id", t).unwrap();
    valid.raw.push(' ');
    assert!(valid.approve(&r.key, "id", t).is_err());
}
#[test]
fn hosted_clearance_before_consumption() {
    for status in ["removed", "never-enforced"] {
        let r = fixture();
        r.install(Task::Install(
            "init",
            br#"{"schema":1,"policy":1,"github":true}"#,
        ));
        let p = r.preview(Task::Rollback).unwrap();
        assert!(p.clearance);
        let proof = r.approval(&p);
        let id = p.id().unwrap();
        let t = now().unwrap();
        let doc = json!({"plan":id,"issued":t,"requirements":status,"reference":"owner review"});
        let mut invalid = vec![
            None,
            Some(r.sign("jpao-retire", json!([id, t, status, "review"]))),
            Some(r.sign("jpao-approve", doc.clone())),
        ];
        for (key, v) in [
            ("plan", json!("other")),
            ("issued", json!(t + 600)),
            ("issued", json!(t - 900)),
            ("requirements", json!("active")),
            ("reference", json!("\u{1f}")),
            ("reference", json!(" ")),
        ] {
            let mut bad = doc.clone();
            bad[key] = v;
            invalid.push(Some(r.sign("jpao-retire", bad)));
        }
        for bad in invalid {
            assert_eq!(
                r.execute(Task::Rollback, proof.clone(), bad, None),
                Err(DENIED)
            );
            assert!(!r.home.join(".used-0").exists());
            assert!(r.home.join("repo").join(WORKFLOW).exists());
        }
        r.execute(
            Task::Rollback,
            proof,
            Some(r.sign("jpao-retire", doc)),
            None,
        )
        .unwrap();
    }
}
#[test]
fn modified_files_receipts_and_exhaustion() {
    let r = fixture();
    r.install(INIT);
    let file = r.home.join("repo").join(CHECK);
    let original = disk::read(&file).unwrap();
    disk::write(&file, "edited").unwrap();
    assert!(r.preview(Task::Rollback).is_err());
    disk::write(&file, original).unwrap();
    let receipt = r.home.join(RECEIPT);
    let raw = disk::read(&receipt).unwrap();
    let mut j: Journal = serde_json::from_slice(&raw).unwrap();
    j.plan.hosted = true;
    disk::write(&receipt, encode(&j).unwrap()).unwrap();
    assert!(r.preview(Task::Rollback).is_err());
    disk::write(&receipt, &raw).unwrap();
    for n in 0..LIMIT {
        disk::write(r.home.join(format!(".used-{n}")), "").unwrap()
    }
    assert_eq!(r.preview(Task::Rollback).err(), Some("generation limit"));
}

#[test]
fn missing_audit() {
    let r = fixture();
    let p = r.preview(INIT).unwrap();
    assert_eq!(
        r.execute(INIT, r.approval(&p), None, Some(p.changes.len())),
        Err(INTERRUPTED)
    );
    assert!(!r.home.join("receipt.audit").exists());
    assert!(r.preview(Task::Resume).is_err());
    assert!(r.preview(INIT).is_err());
    r.install(Task::Rollback);
}

#[test]
fn original_python_engine_recovers_its_receipt() {
    let r = fixture();
    let python = |step: &str| {
        assert!(
            Command::new("python3")
                .args([
                    "-IB",
                    "-c",
                    include_str!("../../../../tests/legacy.py"),
                    step
                ])
                .arg(&r.home)
                .status()
                .unwrap()
                .success()
        );
    };
    python("install");
    let receipt = r.home.join(RECEIPT);
    let original = disk::read(&receipt).unwrap();
    assert!(r.preview(Task::Resume).is_err());
    assert!(r.preview(Task::Rollback).is_err());
    assert_eq!(disk::read(receipt).unwrap(), original);
    assert!(!r.home.join(".used-0").exists());
    python("recover");
}

fn installed_fixture() -> Runner {
    let r = fixture();
    r.install(INIT);
    // Archive the first fixture journal to model a separate owner receipt.
    for entry in disk::read_dir(&r.home).unwrap() {
        let entry = entry.unwrap();
        let name = entry.file_name().into_string().unwrap();
        if name.starts_with("receipt") {
            disk::rename(entry.path(), r.home.join(format!("init-{name}"))).unwrap()
        }
    }
    r
}

#[test]
fn upgrade_rechecks_revision_before_resume() {
    let r = installed_fixture();
    let record = r.home.join("repo/.playbook.json");
    let mut manifest: Value = serde_json::from_slice(&disk::read(&record).unwrap()).unwrap();
    manifest["playbook"] = json!("2.0.0");
    disk::write(&record, encode(&manifest).unwrap()).unwrap();
    let action = Task::Install("upgrade", REQUEST);
    let plan = r.preview(action).unwrap();
    assert_eq!(
        r.execute(action, r.approval(&plan), None, Some(0)),
        Err(INTERRUPTED)
    );
    let git = r.home.join("repo/.git");
    disk::create_dir(&git).unwrap();
    disk::write(git.join("HEAD"), "1".repeat(40)).unwrap();
    assert!(r.preview(Task::Resume).is_err());
    assert!(!r.home.join(".used-0").exists());
    disk::remove_file(git.join("HEAD")).unwrap();
    disk::remove_dir(git).unwrap();
    r.install(Task::Resume);
    let upgraded: Value = serde_json::from_slice(&disk::read(record).unwrap()).unwrap();
    assert_eq!(upgraded["playbook"], super::super::VERSION.trim());
}

#[test]
fn promotion_preserves_old_bytes_and_modes() {
    let r = installed_fixture();
    let record = r.home.join("repo/.playbook.json");
    let old = disk::read(&record).unwrap();
    disk::set_permissions(&record, disk::Permissions::from_mode(0o640)).unwrap();
    r.install(Task::Install(
        "promote",
        br#"{"schema":1,"policy":1,"requested":"Advanced"}"#,
    ));
    assert_ne!(disk::read(&record).unwrap(), old);
    r.install(Task::Rollback);
    assert_eq!(disk::read(&record).unwrap(), old);
    assert_eq!(
        disk::metadata(record).unwrap().permissions().mode() & 0o777,
        0o640
    );
}

#[test]
fn trust_rechecked_at_apply() {
    let r = fixture();
    let auth = r.approval(&r.preview(INIT).unwrap());
    let dir = r.home.join(trust::DIRECTORY);
    let key = dir.join("owner.pub");
    let pin = dir.join("engine.sha256");
    let denied = || {
        assert!(r.execute(INIT, auth.clone(), None, None).is_err());
        assert!(!r.home.join(RECEIPT).exists());
    };
    disk::write(&pin, "0".repeat(64)).unwrap();
    denied();
    disk::write(&pin, BUNDLE.as_bytes()).unwrap();
    disk::set_permissions(&dir, disk::Permissions::from_mode(0o777)).unwrap();
    denied();
    disk::set_permissions(&dir, disk::Permissions::from_mode(0o755)).unwrap();
    let other = fixture();
    disk::copy(other.home.join("owner.pub"), &key).unwrap();
    denied();
    disk::remove_file(&key).unwrap();
    symlink(r.home.join("owner.pub"), &key).unwrap();
    denied();
    disk::remove_file(&key).unwrap();
    disk::hard_link(r.home.join("owner.pub"), &key).unwrap();
    denied();
    disk::remove_file(&key).unwrap();
    disk::copy(r.home.join("owner.pub"), &key).unwrap();
    r.execute(INIT, auth, None, None).unwrap();
}

#[test]
fn interrupted_publication_is_invisible_and_exclusive() {
    let r = fixture();
    let l = r.lock().unwrap();
    for name in [RECEIPT, ".used-0", "receipt.audit"] {
        assert_eq!(publish(&l.vault, name, b"first", true), Err(INTERRUPTED));
        assert!(metadata(&l.vault, name).unwrap().is_none());
        publish(&l.vault, name, b"second", false).unwrap();
        assert!(publish(&l.vault, name, b"third", false).is_err());
        assert_eq!(read(&l.vault, name).unwrap().unwrap().data, "second");
    }
}

#[test]
fn late_edit_is_preserved_and_blocks_recovery() {
    let r = fixture();
    r.install(INIT);
    let l = r.lock().unwrap();
    let p = r.plan(&l, Task::Rollback).unwrap();
    let c = &p.changes[0];
    let marker = ".used-0";
    let j = Journal {
        proof: r.approval(&p),
        accepted: now().unwrap(),
        retirement: None,
        plan: r.plan(&l, Task::Rollback).unwrap(),
    };
    publish(&l.vault, marker, &encode(&j).unwrap(), false).unwrap();
    let path = r.home.join("repo").join(&c.path);
    let tmp = ".used-0.stage-0";
    assert!(
        write_one(&l, c, tmp, false, || disk::write(path, "concurrent edit")
            .unwrap())
        .is_err()
    );
    assert_eq!(
        disk::read_to_string(r.home.join(tmp)).unwrap(),
        "concurrent edit"
    );
    assert!(r.plan(&l, Task::Rollback).is_err());
    assert!(r.plan(&l, Task::Resume).is_err());
}

#[test]
fn forged_audit_or_generation_gap_refuses_recovery() {
    let r = fixture();
    r.install(INIT);
    let marker = r.home.join(".used-1");
    disk::write(&marker, "untrusted").unwrap();
    assert!(r.preview(Task::Rollback).is_err());
    disk::remove_file(marker).unwrap();
    let p = r.preview(Task::Rollback).unwrap();
    let audit = r.home.join("receipt.audit");
    disk::write(&audit, "wrong").unwrap();
    assert!(r.preview(Task::Rollback).is_err());
    disk::remove_file(audit).unwrap();
    assert_eq!(
        r.execute(Task::Rollback, r.approval(&p), None, None),
        Err(DENIED)
    );
    assert!(!r.home.join(".used-0").exists());
}

#[test]
fn a_recovery_decision_binds_the_previous_journals() {
    let r = fixture();
    let proof = r.approval(&r.preview(INIT).unwrap());
    assert_eq!(r.execute(INIT, proof, None, Some(1)), Err(INTERRUPTED));
    let recovery = r.approval(&r.preview(Task::Resume).unwrap());
    assert_eq!(
        r.execute(Task::Resume, recovery, None, Some(1)),
        Err(INTERRUPTED)
    );
    let next = r.approval(&r.preview(Task::Resume).unwrap());
    let marker = r.home.join(".used-0");
    let mut j: Journal = serde_json::from_slice(&disk::read(&marker).unwrap()).unwrap();
    j.proof.raw.push(' ');
    disk::write(marker, encode(&j).unwrap()).unwrap();
    assert!(r.execute(Task::Resume, next, None, None).is_err());
    assert!(!r.home.join(".used-1").exists());
}

#[test]
fn releasing_lock_does_not_wait_for_a_duplicate_handle() {
    let r = fixture();
    let lock = r.lock().unwrap();
    let inherited = rustix::io::fcntl_dupfd_cloexec(&lock.root, 3).unwrap();
    assert!(r.lock().is_err());
    drop(lock);
    let next = r.lock().unwrap();
    drop(inherited);
    assert!(r.lock().is_err());
    drop(next);
    assert!(r.lock().is_ok());
}

// Only the isolated subprocess sets a checkpoint. Never take a target,
// receipt or signing key path from the environment.
thread_local! {
    static CRASH: std::cell::Cell<&'static str> = const { std::cell::Cell::new("") };
}

pub(super) fn checkpoint(stage: &str) {
    if CRASH.get() == stage {
        use rustix::process::{Signal, getpid, kill_process};
        kill_process(getpid(), Signal::KILL).unwrap();
        unreachable!()
    }
}

#[test]
fn killed_writer_recovery() {
    use std::os::unix::process::ExitStatusExt;
    const CHILD: &str = "JPAO_FIXTURE_CRASH";
    const STAGES: [&str; 3] = ["reserved", "first-write", "before-audit"];
    if let Ok(stage) = std::env::var(CHILD) {
        let r = fixture();
        let decision = r.approval(&r.preview(INIT).unwrap());
        CRASH.set(STAGES.into_iter().find(|s| *s == stage).unwrap());
        r.execute(INIT, decision, None, None).unwrap();
        panic!("writer passed the selected crash point");
    }
    for stage in STAGES {
        let parent = fixture();
        let temp = parent.home.join("child");
        disk::DirBuilder::new().mode(0o700).create(&temp).unwrap();
        let status = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                concat!(module_path!(), "::killed_writer_recovery")
                    .split_once("::")
                    .unwrap()
                    .1,
            ])
            .env("TMPDIR", &temp)
            .env(CHILD, stage)
            .status()
            .unwrap();
        assert_eq!(status.signal(), Some(9));
        let homes: Vec<_> = disk::read_dir(&temp)
            .unwrap()
            .map(|e| e.unwrap().path())
            .collect();
        assert_eq!(homes.len(), 1);
        let home = homes[0].clone();
        let key = PublicKey::from_openssh(&disk::read_to_string(home.join("owner.pub")).unwrap())
            .unwrap();
        let r = Runner {
            home,
            key,
            bundle: BUNDLE.clone(),
        };
        let l = r.lock().unwrap();
        let (journal, _, complete) = r.history(&l, RECEIPT).unwrap();
        assert!(!complete);
        let count = journal.plan.changes.len();
        drop(l);
        assert!(r.execute(INIT, journal.proof, None, None).is_err());
        if stage == "before-audit" {
            assert!(r.preview(Task::Resume).is_err());
            assert_eq!(
                r.inspect("check", REQUEST).unwrap()["installation"],
                "complete"
            );
        } else {
            let pending = r.preview(Task::Resume).unwrap();
            assert_eq!(
                pending.changes.len(),
                count - usize::from(stage == "first-write")
            );
            r.install(Task::Resume);
        }
        r.install(Task::Rollback);
        for change in journal.plan.changes {
            assert!(!r.home.join("repo").join(change.path).exists());
        }
    }
}
