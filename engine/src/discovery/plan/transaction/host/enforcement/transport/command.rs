//! The drill has no arbitrary URL, path, token, trust or policy arguments.
use super::*;
#[derive(Clone, Copy, PartialEq)]
enum Mode<'a> {
    Preflight,
    Preview,
    Apply(&'a str),
    ReadBack,
    Rollback,
}
fn parse(args: &[String]) -> Result<Mode<'_>> {
    match args {
        [s] if s == "preflight" => Ok(Mode::Preflight),
        [s] if s == "preview" => Ok(Mode::Preview),
        [s] if s == "read-back" => Ok(Mode::ReadBack),
        [s] if s == "host-rollback" => Ok(Mode::Rollback),
        [s, id]
            if s == "apply"
                && id.len() == 64
                && id
                    .bytes()
                    .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()) =>
        {
            Ok(Mode::Apply(id))
        }
        _ => Err(DENIED),
    }
}
fn secret(dir: &OwnedFd, name: &str) -> Result<String> {
    let f = read(dir, name)?.ok_or(DENIED)?;
    if f.mode != 0o600 || f.data.is_empty() || f.data.len() > 65536 {
        return Err(DENIED);
    }
    Ok(f.data)
}
fn proof(dir: &OwnedFd, name: &str) -> Result<Proof> {
    Ok(Proof {
        raw: secret(dir, &format!("{name}.json"))?,
        signature: secret(dir, &format!("{name}.json.sig"))?,
    })
}
struct Session<'a> {
    runner: &'a Runner,
    repo: &'a str,
    supplier: Proof,
    wire: Https,
}
impl<'a> Session<'a> {
    fn load(r: &'a Runner, repo: &'a str, id: u64) -> Result<Self> {
        let lock = r.lock()?;
        let dir = &lock.vault;
        if metadata(dir, "STOP")?.is_some() {
            return Err(DENIED);
        }
        let permit = proof(dir, "permit")?;
        let token = secret(dir, "token")?;
        let supplier = proof(dir, "supplier")?;
        drop(lock);
        let wire = Https::new(
            r,
            token.strip_suffix('\n').unwrap_or(&token).to_owned(),
            &permit,
        )?;
        if wire.scope() != Some((repo, id)) {
            return Err(DENIED);
        }
        Ok(Self {
            runner: r,
            repo,
            supplier,
            wire,
        })
    }
    fn run(self, mode: Mode) -> Result<Value> {
        let mut host = Github::authorized(self.runner, self.repo, &self.supplier, self.wire)?;
        execute(self.runner, self.repo, &self.supplier, &mut host, mode)
    }
}

fn outcome(result: Outcome) -> Value {
    match result {
        Outcome::Confirmed(id) => json!({"state":"confirmed","rulesetId":id}),
        Outcome::Observed(id) => {
            json!({"state":"observed","rulesetId":id,"next":"Ownership unverified. Do not remove or retry."})
        }
        Outcome::Unconfirmed => {
            json!({"state":"unconfirmed","next":"Read back and inspect. Do not retry."})
        }
    }
}
fn execute(
    r: &Runner,
    repo: &str,
    supplier: &Proof,
    host: &mut Github<impl Wire>,
    mode: Mode,
) -> Result<Value> {
    let lock = r.lock()?;
    let dir = &lock.vault;
    if metadata(dir, "STOP")?.is_some() {
        return Err(DENIED);
    }
    let mut report = match mode {
        Mode::Preflight | Mode::Preview | Mode::Apply(_) => {
            for file in [JOURNAL, ATTEMPT, RESPONSE, AUDIT] {
                if metadata(dir, file)?.is_some() {
                    return Err(DENIED);
                }
            }
            let evidence = proof(dir, "host")?;
            let pin = secret(dir, "host.sha256")?;
            let q = Input {
                repo,
                supplier,
                evidence: &evidence,
                proof_digest: pin.trim_end().into(),
            };
            let (tier, _, _, doc) = r.local_evidence(&lock, &q)?;
            if host.wire.scope() != Some((repo, doc.repository_id)) {
                return Err(DENIED);
            }
            match mode {
                Mode::Preflight => {
                    json!({"state":"local-inputs-checked","tier":crate::TIERS[tier]})
                }
                Mode::Preview => {
                    let prior = r.host_plan(&lock, &q, host)?;
                    json!({"state":"preview","plan":prior.id()?,"repositoryId":prior.scope.id,"revision":prior.scope.sha,
 "tier":crate::TIERS[prior.tier],"settings":prior.settings,"run":prior.run,"snapshot":prior.snapshot,"inventory":prior.inventory,"evidence":prior.evidence})
                }
                Mode::Apply(id) => {
                    let decision = proof(dir, "approval")?;
                    decision.approve(&r.key, id, now()?)?;
                    drop(lock);
                    outcome(r.enforce(&q, host, decision)?)
                }
                _ => unreachable!(),
            }
        }
        Mode::ReadBack => outcome(r.read_back(&lock, repo, supplier, |path| host.get(path))?),
        Mode::Rollback => {
            let raw = read(dir, JOURNAL)?.ok_or(DENIED)?;
            if raw.mode != 0o600 {
                return Err(DENIED);
            }
            let receipt: Receipt = serde_json::from_str(&raw.data).map_err(|_| DENIED)?;
            drop(lock);
            let inspection = r.inspect_host(
                Request {
                    repo,
                    tier: receipt.prior.tier,
                    supplier,
                    operation: Operation::Rollback(&receipt),
                    approve: None,
                },
                |path| host.get(path),
            )?;
            json!({"state":"inspection","effective":inspection.effective,"review":inspection.owner_review,"release":inspection.release})
        }
    };
    report["requests"] = json!(20 - host.remaining);
    report["attemptReserved"] = json!(host.posted);
    report["release"] = json!("blocked");
    report["schema"] = json!(1);
    Ok(report)
}

#[cfg(not(test))]
pub(crate) fn drill() -> std::process::ExitCode {
    let run = || -> Result<Value> {
        let args = std::env::args_os()
            .skip(2)
            .map(|a| a.into_string().map_err(|_| DENIED))
            .collect::<Result<Vec<_>>>()?;
        let mode = parse(&args)?;
        let r = trust::runner()?;
        Session::load(&r, &r.binding.repo, r.binding.repository_id)?.run(mode)
    };
    let (report, code) = match run() {
        Ok(v) => {
            let code = if matches!(v["state"].as_str(), Some("unconfirmed" | "observed")) {
                3
            } else {
                0
            };
            (v, code)
        }
        Err(_) => (
            json!({"schema":1,"state":"refused","release":"blocked","next":"Check command, trust, STOP and private inputs. If reserved, inspect before proceeding."}),
            2,
        ),
    };
    if serde_json::to_writer(std::io::stdout().lock(), &report).is_err() {
        return 3.into();
    }
    code.into()
}

#[cfg(test)]
mod tests {
    use super::super::super::tests::setup;
    use super::super::tests::simulated;
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    const REPO: &str = "owner/demo";
    fn put(r: &Runner, name: &str, data: &str) {
        let dir = open_root(&r.home).unwrap();
        create(&dir, name, data.as_bytes(), 0o600).unwrap();
    }
    fn sign_files(r: &Runner, name: &str, p: &Proof) {
        put(r, &format!("{name}.json"), &p.raw);
        put(r, &format!("{name}.json.sig"), &p.signature)
    }
    fn prepared() -> (Runner, Proof, Producer) {
        let (r, m, s, e) = setup();
        let t = now().unwrap();
        let permit=r.sign("jpao-drill",json!({"repo":REPO,"repositoryId":17,"tokenSha256":digest(b"secret_fixture_token"),"disposable":true,"singleRepository":true,"changeFreeze":true,"issued":t,"expires":t+600}));
        sign_files(&r, "permit", &permit);
        sign_files(&r, "host", &e);
        sign_files(&r, "supplier", &s);
        put(&r, "token", "secret_fixture_token\n");
        put(&r, "host.sha256", &digest(e.raw.as_bytes()));
        (r, s, m.source)
    }
    #[test]
    fn strict_owner_commands() {
        for args in [
            vec![],
            vec!["apply"],
            vec!["preview", "--approve"],
            vec!["host-rollback", "--approve"],
            vec!["apply", "short"],
            vec!["delete"],
            vec!["preview", "--repo", "other"],
        ] {
            assert!(parse(&args.into_iter().map(str::to_owned).collect::<Vec<_>>()).is_err())
        }
        for name in ["preflight", "preview", "read-back", "host-rollback"] {
            assert!(parse(&[name.into()]).is_ok())
        }
        assert!(parse(&["apply".into(), "a".repeat(64)]).is_ok())
    }
    #[test]
    fn private_inputs_and_emergency_stop() {
        let (r, s, source) = prepared();
        assert!(Session::load(&r, REPO, 18).is_err());
        let report = Session::load(&r, REPO, 17)
            .unwrap()
            .run(Mode::Preflight)
            .unwrap();
        assert_eq!(report["requests"], 0);
        let path = r.home.join("token");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        assert!(Session::load(&r, REPO, 17).is_err());
        std::fs::remove_file(&path).unwrap();
        std::os::unix::fs::symlink("host.json", &path).unwrap();
        assert!(Session::load(&r, REPO, 17).is_err());
        let mut session = Github::authorized(&r, REPO, &s, simulated(source, 0)).unwrap();
        put(&r, "STOP", "halt");
        assert!(session.get("/repos/owner/demo").is_err());
        assert_eq!(session.remaining, 20);
        assert!(Session::load(&r, REPO, 17).is_err());
    }
    #[test]
    fn preflight_rejects_invalid_evidence_before_requests() {
        for field in [
            "eligibleReviewer",
            "owner",
            "codeOwnersVerified",
            "git",
            "missing",
        ] {
            let (r, s, source) = prepared();
            let root = r.home.join("repo");
            match field {
                "git" => std::fs::create_dir(root.join(".git")).unwrap(),
                "missing" => std::fs::remove_file(root.join(CHECK)).unwrap(),
                _ => {
                    let path = r.home.join("host.json");
                    let mut doc: Value =
                        serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
                    doc[field] = if field == "owner" {
                        json!(" ")
                    } else {
                        json!(false)
                    };
                    let signed = r.sign("jpao-host", doc);
                    std::fs::write(path, &signed.raw).unwrap();
                    std::fs::write(r.home.join("host.json.sig"), signed.signature).unwrap();
                    std::fs::write(r.home.join("host.sha256"), digest(signed.raw.as_bytes()))
                        .unwrap();
                }
            }
            let mut session = Github::authorized(&r, REPO, &s, simulated(source, 0)).unwrap();
            assert!(execute(&r, REPO, &s, &mut session, Mode::Preflight).is_err());
            assert_eq!(session.remaining, 20);
        }
    }
    #[test]
    fn signed_command_lifecycle() {
        let (r, s, source) = prepared();
        let run = |mode, posts| {
            let mut session =
                Github::authorized(&r, REPO, &s, simulated(source.clone(), posts)).unwrap();
            execute(&r, REPO, &s, &mut session, mode)
        };
        let preview = run(Mode::Preview, 0).unwrap();
        assert_eq!(preview["attemptReserved"], false);
        let id = preview["plan"].as_str().unwrap();
        let t = now().unwrap();
        let approval = r.sign(
            "jpao-approve",
            json!({"plan":id,"issued":t,"expires":t+300}),
        );
        sign_files(&r, "approval", &approval);
        let wrong = "0".repeat(64);
        assert!(run(Mode::Apply(&wrong), 0).is_err());
        assert!(!r.home.join(JOURNAL).exists());
        let applied = run(Mode::Apply(id), 0).unwrap();
        assert_eq!(applied["state"], "confirmed");
        assert_eq!(applied["attemptReserved"], true);
        assert!(run(Mode::Apply(id), 1).is_err());
        let readback = run(Mode::ReadBack, 1).unwrap();
        assert_eq!(readback["state"], "confirmed");
        let inspection = run(Mode::Rollback, 1).unwrap();
        assert_eq!(inspection["review"]["candidate"], 5);
        assert_eq!(inspection["attemptReserved"], false);
        for report in [preview, applied, readback, inspection] {
            assert_eq!(report["release"], "blocked");
            for private in [
                "secret_fixture_token",
                "SSH SIGNATURE",
                r.home.to_str().unwrap(),
                "independent review",
            ] {
                assert!(!report.to_string().contains(private))
            }
        }
    }
}
