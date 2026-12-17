use super::super::tests::fixture;
use super::*;
use std::process::Command;
const REPO: &str = "owner/demo";
const BRANCH: &str = "stable/v1";

pub(super) fn grant(r: &Runner) -> Proof {
    r.sign("jpao-supplier",json!({"origin":"https://api.github.com","repo":REPO,"date":OffsetDateTime::now_utc().date().to_string()}))
}
fn request(s: &Proof) -> Request<'_> {
    Request {
        repo: REPO,
        tier: 2,
        supplier: s,
        operation: Operation::Inspect,
        approve: None,
    }
}
pub(super) fn response(path: &str) -> Result<Value> {
    Ok(match path {
        "/repos/owner/demo" => {
            json!({"full_name":REPO,"id":17,"default_branch":BRANCH,"archived":false})
        }
        "/repos/owner/demo/branches/stable%2Fv1" => {
            json!({"name":BRANCH,"commit":{"sha":"a".repeat(64)}})
        }
        "/repos/owner/demo/rules/branches/stable%2Fv1" => {
            let mut rules = settings(BRANCH, 2)["rules"].take();
            for r in rules.as_array_mut().unwrap() {
                r["ruleset_id"] = json!(5)
            }
            rules
        }
        "/repos/owner/demo/rulesets/5" => {
            let mut p = settings(BRANCH, 2);
            p["id"] = json!(5);
            p
        }
        _ => panic!("unexpected host path"),
    })
}

#[test]
fn supplier_checked_before_reads() {
    let r = fixture();
    let date = OffsetDateTime::now_utc().date().to_string();
    let valid = json!({"origin":"https://api.github.com","repo":REPO,"date":date});
    let mut invalid = vec![r.sign("jpao-host", valid.clone()), grant(&fixture())];
    for (key, value) in [
        ("date", "2000-01-01"),
        ("origin", "https://example.org"),
        ("repo", "owner/other"),
    ] {
        let mut doc = valid.clone();
        doc[key] = json!(value);
        invalid.push(r.sign("jpao-supplier", doc))
    }
    for s in invalid {
        assert!(
            r.inspect_host(request(&s), |_| panic!("unexpected read"))
                .is_err()
        );
    }
}

#[test]
fn protections_require_one_verified_source() {
    let r = fixture();
    let s = grant(&r);
    let report = r.inspect_host(request(&s), response).unwrap();
    assert!(report.effective);
    assert_eq!(report.release, "blocked");
    assert!(report.owner_review.is_none());
    for (key, value) in [
        ("bypass_actors", json!([1])),
        ("id", json!(6)),
        ("enforcement", json!("evaluate")),
        ("rules", settings(BRANCH, 1)["rules"].take()),
    ] {
        assert!(
            r.inspect_host(request(&s), |path| {
                let mut data = response(path)?;
                if path.ends_with("/rulesets/5") {
                    data[key] = value.clone()
                }
                Ok(data)
            })
            .is_err()
        );
    }
    assert!(
        r.inspect_host(request(&s), |path| {
            let mut data = response(path)?;
            if path.contains("/rules/branches/") {
                data[0]["ruleset_id"] = json!(6)
            }
            Ok(data)
        })
        .is_err()
    );
    let weaker = r
        .inspect_host(request(&s), |path| {
            let mut data = response(path)?;
            if path.contains("/rules/branches/") {
                data[3]["parameters"]["required_status_checks"][0]["integration_id"] = json!(1)
            }
            Ok(data)
        })
        .unwrap();
    assert!(!weaker.effective);
}

#[test]
fn rollback_is_inspection_only() {
    let r = fixture();
    let s = grant(&r);
    let report = r.inspect_host(request(&s), response).unwrap();
    let prior = Prior {
        scope: report.scope,
        target: r.lock().unwrap().scope.clone(),
        tier: 2,
        settings: settings(BRANCH, 2),
        rules_hash: report.rules_hash,
        run: (7, 1),
        inventory: "fixture".into(),
        snapshot: "fixture".into(),
        evidence: "fixture".into(),
    };
    let id = prior.id().unwrap();
    let accepted = now().unwrap();
    let approval = r.sign(
        "jpao-approve",
        json!({"plan":id,"issued":accepted,"expires":accepted+300}),
    );
    let mut receipt = Receipt {
        prior,
        approval,
        accepted,
    };
    let rollback = |receipt, approve| Request {
        operation: Operation::Rollback(receipt),
        approve,
        ..request(&s)
    };
    assert!(
        r.inspect_host(rollback(&receipt, Some("forbidden")), |_| panic!(
            "unexpected read"
        ))
        .is_err()
    );
    let after = r.inspect_host(rollback(&receipt, None), response).unwrap();
    assert_eq!(after.release, "blocked");
    assert_eq!(after.owner_review.unwrap()["settings"], settings(BRANCH, 2));
    assert!(
        r.inspect_host(rollback(&receipt, None), |path| {
            assert_eq!(path, "/repos/owner/demo");
            let mut info = response(path)?;
            info["id"] = json!(19);
            Ok(info)
        })
        .is_err()
    );
    receipt.prior.settings["target"] = json!("tag");
    assert!(
        r.inspect_host(
            Request {
                operation: Operation::Rollback(&receipt),
                ..request(&s)
            },
            |_| panic!("unexpected read")
        )
        .is_err()
    );
}

#[test]
fn settings_match_reference_for_every_tier() {
    let output = Command::new("python3")
        .args([
            "-IB",
            "-c",
            r#"import json,sys
sys.path.insert(0,'../scripts/portable')
import host
print(json.dumps([host.desired('stable/v1',i) for i in range(3)]))"#,
        ])
        .output()
        .unwrap();
    assert!(output.status.success());
    let expected: Vec<Value> = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(expected.len(), 3);
    for (tier, policy) in expected.iter().enumerate() {
        assert_eq!(*policy, settings(BRANCH, tier));
        assert!(effective(policy["rules"].as_array().unwrap(), tier));
    }
}

#[test]
fn cap_reads_and_reject_malformed_scope() {
    let r = fixture();
    let s = grant(&r);
    for bad in ["../other", "trunk?ref=x", "feature//branch", ""] {
        assert!(
            r.inspect_host(request(&s), |path| {
                assert_eq!(path, "/repos/owner/demo");
                let mut data = response(path)?;
                data["default_branch"] = json!(bad);
                Ok(data)
            })
            .is_err()
        );
    }
    let mut calls = 0;
    let result = r.inspect_host(request(&s), |path| {
        calls += 1;
        if path.contains("/rules/branches/") {
            let mut all = vec![];
            for i in 1..=18 {
                for rule in settings(BRANCH, 2)["rules"].as_array().unwrap() {
                    let mut rule = rule.clone();
                    rule["ruleset_id"] = json!(i);
                    all.push(rule);
                }
            }
            Ok(Value::Array(all))
        } else if path.contains("/rulesets/") {
            Ok(json!({"enforcement":"disabled"}))
        } else {
            response(path)
        }
    });
    assert_eq!(result.err(), Some("host request limit"));
    assert_eq!(calls, 20);
}

#[test]
fn effective_rules_match_reference_after_each_change() {
    let output=Command::new("python3").args(["-IB","-c",r#"import copy,json,sys
sys.path.insert(0,'../scripts/portable')
import host
cases=[]
for tier in range(3):
    rules=host.desired('stable/v1',tier)['rules']
    variants=[rules[:i]+rules[i+1:] for i in range(len(rules))]
    for key in rules[2]['parameters']:
        changed=copy.deepcopy(rules)
        changed[2]['parameters'][key]=0 if key=='required_approving_review_count' else False
        variants.append(changed)
    for key,value in [('strict_required_status_checks_policy',False),('do_not_enforce_on_create',True),
                      ('required_status_checks',[]),('required_status_checks',[dict(context=host.CONTEXT,integration_id=1)])]:
        changed=copy.deepcopy(rules)
        changed[3]['parameters'][key]=value
        variants.append(changed)
    cases.extend((tier,v,host.effective(v,tier)) for v in variants)
print(json.dumps(cases))"#]).output().unwrap();
    assert!(output.status.success());
    let cases: Vec<(usize, Vec<Value>, bool)> = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(cases.len(), 39);
    for (tier, rules, expected) in cases {
        assert_eq!(
            effective(&rules, tier),
            expected,
            "tier {tier}, rules {rules:?}"
        );
    }
}
