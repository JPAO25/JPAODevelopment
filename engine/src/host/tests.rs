//! No real requests. The same checks as the command, against a fake GitHub.
use super::*;
use crate::check::{DIR_FLAGS, inventory};
use crate::project::plan_files;
use crate::transaction::write_one;
use std::collections::BTreeSet;

struct Fixture {
    dir: PathBuf,
    target: PathBuf,
    root: OwnedFd,
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn fixture() -> Fixture {
    let mut bytes = [0u8; 8];
    std::io::Read::read_exact(
        &mut std::fs::File::open("/dev/urandom").unwrap(),
        &mut bytes,
    )
    .unwrap();
    let name: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    let dir = crate::transaction::resolve(&std::env::temp_dir().join(format!("jpao-host-{name}")))
        .unwrap();
    std::fs::create_dir(&dir).unwrap();
    rustix::fs::chmod(&dir, rustix::fs::Mode::from_raw_mode(0o700)).unwrap();
    let target = dir.join("target");
    std::fs::create_dir(&target).unwrap();
    let root = rustix::fs::open(&target, DIR_FLAGS, rustix::fs::Mode::empty()).unwrap();
    let plan = plan_files(&root, &json!({}), 0, true, &BTreeSet::new()).unwrap();
    for (path, data) in &plan.files {
        write_one(
            &root,
            path,
            &Value::Null,
            data.as_deref(),
            &Value::Null,
            0o600,
        )
        .unwrap();
    }
    Fixture { dir, target, root }
}

type Tweak = Box<dyn FnMut(&str, &mut Value)>;

struct Fake {
    record: Vec<u8>,
    rules: Vec<Value>,
    writes: Vec<Value>,
    workflow: Vec<u8>,
    result: &'static str,
    tweak: Option<Tweak>,
    lose_post: bool,
}

fn b64(data: &[u8]) -> Value {
    json!(base64::engine::general_purpose::STANDARD.encode(data))
}

impl Fake {
    fn new(f: &Fixture) -> Self {
        Fake {
            record: std::fs::read(f.target.join(RECORD)).unwrap(),
            rules: vec![],
            writes: vec![],
            workflow: WORKFLOW_YML.to_vec(),
            result: "success",
            tweak: None,
            lose_post: false,
        }
    }
}

impl Api for Fake {
    fn call(&mut self, path: &str, payload: Option<&Value>) -> R<Value> {
        let sha = "a".repeat(40);
        let mut data = match path {
            "" => {
                json!({"id": 1, "full_name": "owner/demo", "default_branch": "trunk", "archived": false})
            }
            "/branches/trunk" => json!({"name": "trunk", "commit": {"sha": sha}}),
            "/rules/branches/trunk" => json!(self.rules),
            "/rulesets?per_page=100" => json!([]),
            "/rulesets/99" => {
                let mut last = self.writes.last().cloned().unwrap();
                last["id"] = json!(99);
                last
            }
            "/rulesets" => {
                let payload = payload.unwrap().clone();
                for rule in payload["rules"].as_array().unwrap() {
                    let mut rule = rule.clone();
                    rule["ruleset_id"] = json!(99);
                    self.rules.push(rule);
                }
                self.writes.push(payload);
                if self.lose_post {
                    return refuse("lost acknowledgement");
                }
                json!({"id": 99})
            }
            "/actions/runs/10/jobs" => {
                json!({"jobs": [{"name": CONTEXT, "conclusion": "success"}]})
            }
            p if p.starts_with("/contents/.playbook.json") => {
                json!({"type": "file", "content": b64(&self.record)})
            }
            p if p.starts_with("/contents/.github/workflows") => {
                json!({"type": "file", "content": b64(&self.workflow)})
            }
            p if p.starts_with("/contents/") => json!({"type": "file", "content": b64(CHECK_PY)}),
            p if p.starts_with("/actions/workflows/") => json!({"workflow_runs": [
                {"id": 10, "head_branch": "trunk", "head_sha": sha, "conclusion": self.result}]}),
            other => panic!("unexpected request {other}"),
        };
        if let Some(tweak) = &mut self.tweak {
            tweak(path, &mut data);
        }
        Ok(data)
    }
}

fn run(f: &Fixture, fake: &mut Fake, approve: Option<&str>, command: &str) -> R<Value> {
    let args = HostArgs {
        command,
        repo: Some("owner/demo"),
        receipt: Some(f.dir.join("settings")),
        approve,
    };
    let inv = inventory(&f.root)?;
    manage(&args, &f.root, &f.target, "inode", &inv, Some(fake))
}

#[test]
fn additive_and_repeated() {
    let f = fixture();
    let mut fake = Fake::new(&f);
    fake.rules = vec![json!({"type": "deletion"})];
    let preview = run(&f, &mut fake, None, "host").unwrap();
    assert_eq!(preview["branch"], "trunk");
    assert!(fake.writes.is_empty());
    let id = preview["approval"].as_str().unwrap().to_owned();
    assert_eq!(
        run(&f, &mut fake, Some(&id), "host").unwrap()["state"]["effective"],
        true
    );
    assert_eq!(
        run(&f, &mut fake, None, "host").unwrap()["changes"],
        json!([])
    );
    assert_eq!(fake.rules[0]["type"], "deletion");
    assert_eq!(fake.writes.len(), 1);
    assert_eq!(
        run(&f, &mut fake, None, "host-rollback").unwrap()["settings"],
        preview["settings"]
    );
}

#[test]
fn github_sign_in_is_enough() {
    let f = fixture();
    let mut fake = Fake::new(&f);
    let text = String::from_utf8(WORKFLOW_YML.to_vec()).unwrap();
    assert!(text.contains("github.event.repository.default_branch"));
    assert!(!text.contains("github.sha"));
    let preview = run(&f, &mut fake, None, "host").unwrap();
    assert_eq!(preview["producer"], "checked from GitHub");
    assert!(
        preview["next"]
            .as_str()
            .unwrap()
            .contains("Never give an AI agent")
    );
    assert!(fake.writes.is_empty());
    let args = HostArgs {
        command: "host",
        repo: None,
        receipt: None,
        approve: None,
    };
    let inv = inventory(&f.root).unwrap();
    assert!(
        matches!(manage(&args, &f.root, &f.target, "inode", &inv, Some(&mut fake)),
                     Err(Error::Refusal(m)) if m.contains("--repo"))
    );
}

#[test]
fn no_rule_without_success() {
    let f = fixture();
    let mut fake = Fake::new(&f);
    fake.result = "failure";
    assert!(run(&f, &mut fake, None, "host").is_err());
    fake.result = "success";
    fake.workflow.extend(b"  paths: [docs/**]");
    assert!(run(&f, &mut fake, None, "host").is_err());
    assert!(fake.writes.is_empty());
}

#[test]
fn strict_protection() {
    let rules = desired("trunk", 2)["rules"].clone();
    assert!(effective(&rules, 2));
    for (i, rule) in rules.as_array().unwrap().iter().enumerate() {
        for key in rule["parameters"]
            .as_object()
            .into_iter()
            .flatten()
            .map(|(k, _)| k)
        {
            let mut weaker = rules.clone();
            weaker[i]["parameters"][key] = if key == "required_status_checks" {
                json!([])
            } else {
                json!(false)
            };
            assert!(!effective(&weaker, 2), "{key}");
        }
    }
    assert!(!effective(&desired("trunk", 0)["rules"], 2));
    assert!(!effective(&json!(rules.as_array().unwrap()[1..]), 2));
}

#[test]
fn readback_mismatch() {
    let f = fixture();
    let mut fake = Fake::new(&f);
    let id = run(&f, &mut fake, None, "host").unwrap()["approval"]
        .as_str()
        .unwrap()
        .to_owned();
    fake.tweak = Some(Box::new(|path, data| {
        if path == "/rulesets/99" {
            data["bypass_actors"] = json!([{"actor_type": "RepositoryRole"}]);
        }
    }));
    assert!(run(&f, &mut fake, Some(&id), "host").is_err());
    assert_eq!(fake.writes.len(), 1);
    let audit: Value =
        serde_json::from_slice(&std::fs::read(f.dir.join("settings.audit")).unwrap()).unwrap();
    assert_eq!(audit["outcome"], "interrupted");
    assert!(run(&f, &mut fake, None, "host").is_err());
}

#[test]
fn remote_profile_mismatch() {
    let f = fixture();
    let mut fake = Fake::new(&f);
    let mut remote: Value = serde_json::from_slice(&fake.record).unwrap();
    remote["profile"] = json!("advanced");
    fake.record = encode(&remote);
    assert!(
        matches!(run(&f, &mut fake, None, "host"), Err(Error::Refusal(m)) if m.contains("record"))
    );
    assert!(fake.writes.is_empty());
}

#[test]
fn wrong_branch() {
    let f = fixture();
    let mut fake = Fake::new(&f);
    fake.tweak = Some(Box::new(|path, data| {
        if path == "/branches/trunk" {
            data["name"] = json!("other");
        }
    }));
    assert!(run(&f, &mut fake, None, "host").is_err());
    assert!(fake.writes.is_empty());
}

#[test]
fn system_changed() {
    let f = fixture();
    let mut fake = Fake::new(&f);
    let id = run(&f, &mut fake, None, "host").unwrap()["approval"]
        .as_str()
        .unwrap()
        .to_owned();
    fake.rules.push(json!({"type": "deletion"}));
    assert!(run(&f, &mut fake, Some(&id), "host").is_err());
    assert!(fake.writes.is_empty());
}

#[test]
fn interrupted_host() {
    let f = fixture();
    let mut fake = Fake::new(&f);
    let id = run(&f, &mut fake, None, "host").unwrap()["approval"]
        .as_str()
        .unwrap()
        .to_owned();
    fake.lose_post = true;
    assert!(run(&f, &mut fake, Some(&id), "host").is_err());
    assert!(f.dir.join("settings").exists());
    fake.lose_post = false;
    assert_eq!(
        run(&f, &mut fake, None, "host").unwrap()["changes"],
        json!([])
    );
    assert_eq!(fake.writes.len(), 1);
}

#[test]
fn repository_names() {
    for bad in ["owner/..", "owner", "-owner/x", "owner/a b", ""] {
        assert!(GitHub::new(bad).is_err(), "{bad}");
    }
    assert!(GitHub::new("JPAO25/JPAODevelopment").is_ok());
}

#[test]
fn workflow_coverage() {
    let text = String::from_utf8(WORKFLOW_YML.to_vec()).unwrap();
    for key in [
        "pull_request:",
        "ready_for_review",
        "merge_group:",
        "contents: read",
        "persist-credentials: false",
        "pull_request.base.sha",
        "trusted/.playbook/check.py --candidate candidate",
    ] {
        assert!(text.contains(key), "{key}");
    }
    for key in [
        "paths:",
        "paths-ignore:",
        "pull_request_target",
        "secrets.",
        "write-all",
    ] {
        assert!(!text.contains(key), "{key}");
    }
}

#[test]
fn exclusive_publish() {
    let f = fixture();
    std::fs::write(f.target.join("new"), "unrelated").unwrap();
    assert!(
        write_one(
            &f.root,
            "new",
            &Value::Null,
            Some(b"replacement"),
            &Value::Null,
            0o600
        )
        .is_err()
    );
    assert_eq!(
        std::fs::read_to_string(f.target.join("new")).unwrap(),
        "unrelated"
    );
    write_one(
        &f.root,
        "published",
        &Value::Null,
        Some(b"new"),
        &Value::Null,
        0o600,
    )
    .unwrap();
    let names: Vec<_> = std::fs::read_dir(&f.target)
        .unwrap()
        .map(|e| e.unwrap().file_name())
        .collect();
    assert!(
        names
            .iter()
            .all(|n| !n.to_string_lossy().starts_with(".install-"))
    );
}
