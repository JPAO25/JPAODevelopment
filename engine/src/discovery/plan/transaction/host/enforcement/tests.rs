use super::super::super::tests::fixture;
use super::super::tests::{grant, response};
use super::*;

const REPO: &str = "owner/demo";
#[derive(Default, PartialEq)]
enum Fault {
    #[default]
    None,
    Lost,
    Rejected,
    Bypass,
    WrongId,
    DuringApproval,
    BranchDrift,
    StaleRead,
}
pub(super) struct Mock {
    pub(super) source: Producer,
    existing: Vec<Value>,
    posted: Option<Value>,
    fault: Fault,
    reads: usize,
    writes: usize,
}
impl Host for Mock {
    fn get(&mut self, path: &str) -> Result<Value> {
        self.reads += 1;
        if path.contains("/rules/branches/")
            && (self.posted.is_none() || self.fault == Fault::StaleRead)
        {
            return Ok(json!([]));
        }
        if path.ends_with("/rulesets/5") {
            let mut policy = self.posted.clone().unwrap();
            policy["id"] = json!(5);
            if self.fault == Fault::Bypass {
                policy["bypass_actors"] = json!([1])
            }
            return Ok(policy);
        }
        let mut data = response(path)?;
        if self.posted.is_some()
            && self.fault == Fault::BranchDrift
            && path.starts_with("/repos/owner/demo/branches/")
        {
            data["commit"]["sha"] = json!("f".repeat(64))
        }
        Ok(data)
    }
    fn producer(&mut self, scope: &Scope, _tier: usize) -> Result<Producer> {
        assert_eq!(scope.repo, REPO);
        Ok(self.source.clone())
    }
    fn latest(&mut self, _: &Scope) -> Result<(u64, u64)> {
        Ok(self.source.run)
    }
    fn list(&mut self, repo: &str) -> Result<Vec<Value>> {
        assert_eq!(repo, REPO);
        let result = self.existing.clone();
        if self.fault == Fault::DuringApproval {
            self.existing.push(json!({"name":"later change"}))
        }
        Ok(result)
    }
    fn create(&mut self, receipt: &Receipt) -> Result<u64> {
        let scope = &receipt.prior.scope;
        let policy = &receipt.prior.settings;
        assert_eq!(*scope, self.source.scope);
        assert_eq!(policy, &settings("stable/v1", 2));
        self.writes += 1;
        assert_eq!(self.writes, 1);
        if self.fault == Fault::Rejected {
            return Err("rejected");
        }
        self.posted = Some(policy.clone());
        match self.fault {
            Fault::Lost => Err("response lost"),
            Fault::WrongId => Ok(9),
            _ => Ok(5),
        }
    }
}

pub(super) fn setup() -> (Runner, Mock, Proof, Proof) {
    let r = fixture();
    r.install(Task::Install(
        "init",
        br#"{"schema":1,"policy":1,"github":true,"requested":"Advanced"}"#,
    ));
    let scope = Scope {
        repo: REPO.into(),
        id: 17,
        branch: "stable/v1".into(),
        sha: "a".repeat(64),
    };
    let proof=r.sign("jpao-host",json!({"repo":REPO,"repositoryId":17,"branch":scope.branch,"sha":scope.sha,
 "profile":"Advanced","date":OffsetDateTime::now_utc().date().to_string(),"owner":"owner","eligibleReviewer":true,
 "workflowProtection":"independent review","docsPr":"run-1","readyPr":"run-2","codeOwnersVerified":true}));
    let supplier = grant(&r);
    let source = Producer {
        run: (7, 1),
        scope,
        record: std::fs::read_to_string(r.home.join("repo/.playbook.json")).unwrap(),
        workflow: WORKFLOW_BYTES.into(),
        checker: CHECK_BYTES.into(),
        owners: Some("* @team".into()),
        event: "push".into(),
        conclusion: "success".into(),
        jobs: vec![(CONTEXT.into(), "success".into())],
    };
    (
        r,
        Mock {
            source,
            existing: vec![],
            posted: None,
            fault: Fault::None,
            reads: 0,
            writes: 0,
        },
        supplier,
        proof,
    )
}
pub(super) fn input<'a>(supplier: &'a Proof, evidence: &'a Proof) -> Input<'a> {
    Input {
        repo: REPO,
        supplier,
        evidence,
        proof_digest: digest(evidence.raw.as_bytes()),
    }
}
fn approve(r: &Runner, q: &Input, m: &mut Mock) -> Proof {
    let p = r.host_plan(&r.lock().unwrap(), q, m).unwrap();
    let t = now().unwrap();
    r.sign(
        "jpao-approve",
        json!({"plan":p.id().unwrap(),"issued":t,"expires":t+300}),
    )
}

#[test]
fn only_exact_additive_policy_is_confirmed() {
    let (r, mut m, s, e) = setup();
    let q = input(&s, &e);
    let a = approve(&r, &q, &mut m);
    assert_eq!(r.enforce(&q, &mut m, a.clone()), Ok(Outcome::Confirmed(5)));
    assert!(r.enforce(&q, &mut m, a).is_err());
    let l = r.lock().unwrap();
    assert_eq!(
        r.read_back(&l, q.repo, q.supplier, |path| m.get(path)),
        Ok(Outcome::Confirmed(5))
    );
    let receipt: Receipt =
        serde_json::from_str(&read(&l.vault, JOURNAL).unwrap().unwrap().data).unwrap();
    let inspection = r
        .inspect_locked(
            &l,
            Request {
                operation: Operation::Rollback(&receipt),
                ..q.request(2)
            },
            |path| m.get(path),
        )
        .unwrap();
    assert_eq!(inspection.release, "blocked");
    assert_eq!(inspection.owner_review.unwrap()["candidate"], 5);
    for fault in ["renamed", "missing audit", "missing response"] {
        if fault == "missing audit" {
            std::fs::rename(r.home.join(AUDIT), r.home.join("saved.audit")).unwrap()
        }
        if fault == "missing response" {
            std::fs::rename(r.home.join("saved.audit"), r.home.join(AUDIT)).unwrap();
            std::fs::rename(r.home.join(RESPONSE), r.home.join("saved.response")).unwrap()
        }
        let review = r
            .inspect_locked(
                &l,
                Request {
                    operation: Operation::Rollback(&receipt),
                    ..q.request(2)
                },
                |path| {
                    let mut data = m.get(path)?;
                    if fault == "renamed" && path.ends_with("/rulesets/5") {
                        data["name"] = json!("unrelated")
                    }
                    Ok(data)
                },
            )
            .unwrap()
            .owner_review
            .unwrap();
        assert!(review["candidate"].is_null());
        assert!(review["next"].as_str().unwrap().contains("Do not remove"));
    }
    assert_eq!(m.writes, 1);
}
#[test]
fn lost_response_requires_read_back_without_second_post() {
    let (r, mut m, s, e) = setup();
    let q = input(&s, &e);
    let a = approve(&r, &q, &mut m);
    m.fault = Fault::Lost;
    assert_eq!(r.enforce(&q, &mut m, a.clone()), Ok(Outcome::Unconfirmed));
    assert!(!r.home.join(AUDIT).exists());
    assert!(r.enforce(&q, &mut m, a).is_err());
    let l = r.lock().unwrap();
    let reads = m.reads;
    assert_eq!(
        r.read_back(&l, q.repo, q.supplier, |path| m.get(path)),
        Ok(Outcome::Observed(5))
    );
    assert!(m.reads > reads);
    let receipt: Receipt =
        serde_json::from_str(&read(&l.vault, JOURNAL).unwrap().unwrap().data).unwrap();
    let review = r
        .inspect_locked(
            &l,
            Request {
                operation: Operation::Rollback(&receipt),
                ..q.request(2)
            },
            |path| m.get(path),
        )
        .unwrap()
        .owner_review
        .unwrap();
    assert!(review["candidate"].is_null());
    assert!(review["next"].as_str().unwrap().contains("Do not remove"));
    assert!(!r.home.join(AUDIT).exists());
    assert_eq!(m.writes, 1);
}
#[test]
fn changed_or_incomplete_readback_never_creates_an_audit() {
    for fault in [
        Fault::Bypass,
        Fault::Rejected,
        Fault::WrongId,
        Fault::BranchDrift,
        Fault::StaleRead,
    ] {
        let (r, mut m, s, e) = setup();
        let q = input(&s, &e);
        let a = approve(&r, &q, &mut m);
        m.fault = fault;
        assert_eq!(r.enforce(&q, &mut m, a), Ok(Outcome::Unconfirmed));
        assert!(r.home.join(JOURNAL).exists());
        if m.fault == Fault::WrongId {
            assert_eq!(
                r.read_back(&r.lock().unwrap(), q.repo, q.supplier, |path| m.get(path)),
                Ok(Outcome::Unconfirmed)
            );
        }
        assert!(!r.home.join(AUDIT).exists());
        assert_eq!(m.writes, 1);
    }
}
#[test]
fn producer_integrity_and_duplicate_rules() {
    let (r, mut m, s, e) = setup();
    let q = input(&s, &e);
    let a = approve(&r, &q, &mut m);
    let original = m.source.clone();
    for i in 0..10 {
        m.source = original.clone();
        match i {
            0 => m.source.record.clear(),
            1 => m.source.workflow.push(' '),
            2 => m.source.checker.clear(),
            3 => m.source.owners = None,
            4 => m.source.jobs.clear(),
            5 => m.source.event = "pull_request".into(),
            6 => m.source.conclusion = "failure".into(),
            7 => m.source.scope.sha = "b".repeat(40),
            8 => m.source.jobs.push(("unexpected".into(), "success".into())),
            _ => m.source.owners = Some("* @changed".into()),
        }
        assert!(r.enforce(&q, &mut m, a.clone()).is_err());
    }
    m.source = original;
    for rules in [
        vec![settings("stable/v1", 2)],
        vec![json!({"name":"other"}); 100],
        vec![json!({"name":"new"})],
    ] {
        m.existing = rules;
        assert!(r.enforce(&q, &mut m, a.clone()).is_err());
    }
    assert_eq!(m.writes, 0);
    assert!(!r.home.join(JOURNAL).exists());
}
#[test]
fn producer_and_decision_roles_are_distinct() {
    let (r, mut m, s, e) = setup();
    let q = input(&s, &e);
    let a = approve(&r, &q, &mut m);
    assert!(r.enforce(&q, &mut m, e.clone()).is_err());
    assert!(r.enforce(&input(&s, &a), &mut m, a.clone()).is_err());
    for (field, value) in [
        ("date", json!("2000-01-01")),
        ("repositoryId", json!(18)),
        ("eligibleReviewer", json!(false)),
        ("readyPr", json!(" ")),
        ("codeOwnersVerified", json!(false)),
    ] {
        let mut doc: Value = serde_json::from_str(&e.raw).unwrap();
        doc[field] = value;
        let invalid = r.sign("jpao-host", doc);
        assert!(
            r.host_plan(&r.lock().unwrap(), &input(&s, &invalid), &mut m)
                .is_err()
        );
    }
    assert_eq!(m.writes, 0);
    assert!(!r.home.join(JOURNAL).exists());
}

#[test]
fn revalidate_after_review_before_reserving() {
    let (r, mut m, s, e) = setup();
    let mut q = input(&s, &e);
    let a = approve(&r, &q, &mut m);
    q.proof_digest = "0".repeat(64);
    assert!(r.enforce(&q, &mut m, a.clone()).is_err());
    q = input(&s, &e);
    m.fault = Fault::DuringApproval;
    assert!(r.enforce(&q, &mut m, a.clone()).is_err());
    assert_eq!(m.existing.len(), 2);
    m.fault = Fault::None;
    m.existing.clear();
    std::fs::write(r.home.join("repo/note"), "local edit").unwrap();
    assert!(r.enforce(&q, &mut m, a).is_err());
    assert!(!r.home.join(JOURNAL).exists());
    assert_eq!(m.writes, 0);
}
