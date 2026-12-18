use super::super::super::tests::response;
use super::super::tests::{input, setup};
use super::*;
use std::io::Cursor;
const REPO: &str = "owner/demo";

fn reply(status: u16, data: Vec<u8>) -> Reply {
    Reply {
        status,
        body: Box::new(Cursor::new(data)),
    }
}
struct Simulation {
    source: Producer,
    posts: usize,
    runs: usize,
    fault: &'static str,
}
impl Wire for Simulation {
    fn check_owner(&self, _: &PublicKey) -> Result<()> {
        Ok(())
    }
    fn scope(&self) -> Option<(&str, u64)> {
        Some((REPO, if self.fault == "replacement" { 18 } else { 17 }))
    }
    fn send(&mut self, url: &str, body: Option<Vec<u8>>) -> Result<Reply> {
        let path = url.strip_prefix(ORIGIN).unwrap();
        let suffix = path.strip_prefix("/repos/owner/demo").unwrap();
        let sha = &self.source.scope.sha;
        if let Some(bytes) = body {
            assert_eq!(suffix, "/rulesets");
            assert_eq!(strict::decode(&bytes)?, settings("stable/v1", 2));
            self.posts += 1;
            assert_eq!(self.posts, 1);
            return Ok(reply(
                if self.fault == "redirect" { 307 } else { 201 },
                br#"{"id":5}"#.to_vec(),
            ));
        }
        let mut data = if let Some(file) = suffix.strip_prefix("/contents/") {
            let name = file.strip_suffix(&format!("?ref={sha}")).unwrap();
            let content = match name {
                RECORD => &self.source.record,
                WORKFLOW => &self.source.workflow,
                CHECK => &self.source.checker,
                ".github/CODEOWNERS" => self.source.owners.as_ref().unwrap(),
                _ => panic!(),
            };
            json!({"path":name,"type":"file","encoding":"base64","size":content.len(),"content":STANDARD.encode(content)})
        } else if suffix.starts_with("/actions/workflows/") {
            assert_eq!(
                suffix,
                format!(
                    "/actions/workflows/playbook.yml/runs?event=push&head_sha={sha}&per_page=100"
                )
            );
            json!({"workflow_runs":[{"id":7,"run_attempt":1,"head_sha":sha,"head_branch":"stable/v1","repository":{"id":17},"event":"push","status":"completed","conclusion":"success","path":WORKFLOW}]})
        } else if suffix == "/actions/runs/7/jobs" {
            json!({"total_count":1,"jobs":[{"run_id":7,"run_attempt":1,"head_sha":sha,"status":"completed","name":CONTEXT,"conclusion":"success"}]})
        } else if suffix == "/rulesets?per_page=100"
            || (self.posts == 0 && suffix.contains("/rules/branches/"))
        {
            json!([])
        } else {
            response(path)?
        };
        if suffix.starts_with("/actions/workflows/") {
            self.runs += 1;
        }
        match self.fault {
            "rerun" if self.runs == 2 && suffix.starts_with("/actions/workflows/") => {
                data["workflow_runs"][0]["run_attempt"] = json!(2)
            }
            "path" if suffix.starts_with("/contents/") => data["path"] = json!("../unexpected"),
            "encoding" if suffix.starts_with("/contents/") => data["content"] = json!("?"),
            "size" if suffix.starts_with("/contents/") => data["size"] = json!(0),
            "run" if suffix.starts_with("/actions/workflows/") => {
                data["workflow_runs"][0]["repository"]["id"] = json!(99)
            }
            "attempt" if suffix.ends_with("/jobs") => data["jobs"][0]["run_attempt"] = json!(2),
            "job" if suffix.ends_with("/jobs") => data["jobs"][0]["run_id"] = json!(6),
            "count" if suffix.ends_with("/jobs") => data["total_count"] = json!(2),
            _ => (),
        }
        Ok(reply(200, encode(&data)?))
    }
}
#[test]
fn signed_transport_round_trip() {
    for fault in ["", "redirect", "rerun"] {
        let (r, m, s, e) = setup();
        let q = input(&s, &e);
        let session = || {
            Github::authorized(
                &r,
                REPO,
                &s,
                Simulation {
                    source: m.source.clone(),
                    posts: 0,
                    runs: 0,
                    fault,
                },
            )
            .unwrap()
        };
        let mut preview = session();
        let plan = r.host_plan(&r.lock().unwrap(), &q, &mut preview).unwrap();
        assert_eq!(preview.wire.posts, 0);
        let t = now().unwrap();
        let approval = r.sign(
            "jpao-approve",
            json!({"plan":plan.id().unwrap(),"issued":t,"expires":t+300}),
        );
        let mut apply = session();
        let result = r.enforce(&q, &mut apply, approval);
        if fault == "rerun" {
            assert_eq!(result, Err(DENIED));
            assert_eq!(apply.wire.posts, 0);
            assert!(!r.home.join(JOURNAL).exists());
            continue;
        }
        let result = result.unwrap();
        assert_eq!(apply.wire.posts, 1);
        let mut reopened = session();
        let receipt: Receipt =
            serde_json::from_str(&read(&reopened.vault, JOURNAL).unwrap().unwrap().data).unwrap();
        assert_eq!(
            read(&reopened.vault, ATTEMPT).unwrap().unwrap().data,
            receipt.prior.id().unwrap()
        );
        assert!(reopened.create(&receipt).is_err());
        assert_eq!(reopened.wire.posts, 0);
        if fault == "redirect" {
            assert_eq!(result, Outcome::Unconfirmed);
            assert!(!r.home.join(AUDIT).exists())
        } else {
            assert_eq!(result, Outcome::Confirmed(5));
            assert_eq!(apply.remaining, 0)
        }
    }
}

#[test]
fn invalid_producer_responses() {
    let (r, m, s, _) = setup();
    for fault in ["path", "encoding", "size", "run", "job", "count", "attempt"] {
        let mut host = Github::authorized(
            &r,
            REPO,
            &s,
            Simulation {
                source: m.source.clone(),
                posts: 0,
                runs: 0,
                fault,
            },
        )
        .unwrap();
        assert!(host.producer(&m.source.scope, 2).is_err());
        assert_eq!(host.wire.posts, 0);
    }
}
struct Fixed(u16, Vec<u8>);
impl Wire for Fixed {
    fn check_owner(&self, _: &PublicKey) -> Result<()> {
        Ok(())
    }
    fn scope(&self) -> Option<(&str, u64)> {
        None
    }
    fn send(&mut self, _: &str, _: Option<Vec<u8>>) -> Result<Reply> {
        Ok(reply(self.0, self.1.clone()))
    }
}
#[test]
fn refuse_ambiguous_or_oversize_data() {
    let (r, _, s, _) = setup();
    for wire in [
        Fixed(302, b"{}".to_vec()),
        Fixed(401, b"private detail".to_vec()),
        Fixed(200, br#"{"x":[{"id":1,"\u0069d":2}]}"#.to_vec()),
        Fixed(200, b"{}{}".to_vec()),
        Fixed(200, vec![b' '; MAX as usize + 1]),
    ] {
        let mut host = Github::authorized(&r, REPO, &s, wire).unwrap();
        assert_eq!(host.get("/repos/owner/demo"), Err(INVALID));
    }
}
#[test]
fn scope_budget_and_tls_defaults() {
    let (r, _, s, e) = setup();
    let proof = r.sign("jpao-drill", permit());
    let mut bad = permit();
    bad["tokenSha256"] = json!(digest(b"token\r\n"));
    assert!(Https::new(&r, "token\r\n".into(), &r.sign("jpao-drill", bad)).is_err());
    let mut https = Https::new(&r, "fixture".into(), &proof).unwrap();
    assert!(https.agent.config().https_only());
    assert!(https.agent.config().proxy().is_none());
    assert_eq!(https.agent.config().max_redirects(), 0);
    assert!(
        https
            .send("https://api.github.com.invalid/repos/owner/demo", None)
            .is_err()
    );
    let wire = || Fixed(200, b"{}".to_vec());
    assert!(Github::authorized(&r, REPO, &e, wire()).is_err());
    assert!(Github::authorized(&r, "owner/other", &s, wire()).is_err());
    let mut host = Github::authorized(&r, REPO, &s, wire()).unwrap();
    for path in [
        "/repos/owner/demo2",
        "/repos/owner/demo/../other",
        "/repos/owner/demo/branches/a?x=1",
        "/repos/owner/demo/rulesets/1%2F2",
        "/repos/owner/demo/actions/secrets",
    ] {
        assert_eq!(host.get(path), Err(DENIED));
    }
    assert_eq!(host.remaining, 20);
    for _ in 0..20 {
        host.get("/repos/owner/demo").unwrap();
    }
    assert_eq!(host.get("/repos/owner/demo"), Err(DENIED));
}

fn permit() -> Value {
    let t = now().unwrap();
    json!({"repo":REPO,"repositoryId":17,"tokenSha256":digest(b"fixture"),
 "disposable":true,"singleRepository":true,"changeFreeze":true,"issued":t,"expires":t+600})
}

#[test]
fn drill_requires_a_current_owner_permit_and_exact_credential() {
    let (r, m, s, e) = setup();
    let valid = r.sign("jpao-drill", permit());
    let (other, _, _, _) = setup();
    let foreign = Https::new(
        &other,
        "fixture".into(),
        &other.sign("jpao-drill", permit()),
    )
    .unwrap();
    assert!(Github::authorized(&r, REPO, &s, foreign).is_err());
    assert!(Https::new(&r, "other".into(), &valid).is_err());
    assert!(Https::new(&r, "fixture".into(), &r.sign("jpao-host", permit())).is_err());
    for (k, v) in [
        ("changeFreeze", json!(false)),
        ("singleRepository", json!(false)),
        ("disposable", json!(false)),
        ("repositoryId", json!(0)),
        ("issued", json!(0)),
        ("expires", json!(0)),
        ("expires", json!(now().unwrap() + 1800)),
    ] {
        let mut doc = permit();
        doc[k] = v;
        assert!(Https::new(&r, "fixture".into(), &r.sign("jpao-drill", doc)).is_err());
    }
    let mut doc = permit();
    doc["repo"] = json!("owner/other");
    let wire = Https::new(&r, "fixture".into(), &r.sign("jpao-drill", doc)).unwrap();
    assert!(Github::authorized(&r, REPO, &s, wire).is_err());
    let mut host = Github::authorized(
        &r,
        REPO,
        &s,
        Simulation {
            source: m.source,
            posts: 0,
            runs: 0,
            fault: "replacement",
        },
    )
    .unwrap();
    assert!(
        r.host_plan(&r.lock().unwrap(), &input(&s, &e), &mut host)
            .is_err()
    );
    assert_eq!(host.remaining, 19);
    assert_eq!(host.wire.posts, 0);
}

#[cfg(feature = "owner-drill")]
pub(super) fn simulated(source: Producer, posts: usize) -> impl Wire {
    Simulation {
        source,
        posts,
        runs: 0,
        fault: "",
    }
}
