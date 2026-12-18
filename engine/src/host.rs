//! GitHub protections. Your GitHub sign-in (GH_TOKEN) authorizes contact and
//! --approve authorizes the change. No redirects, repository discovery or retries.
use crate::check::{Error, NAMES, POLICY, R, digest, encode, read, refuse};
use crate::project::{BUNDLE, CHECK, CHECK_PY, VERSION, WORKFLOW_YML, parse_record};
use crate::transaction::{RECORD, WORKFLOW, authorized, bind, load, outside, receipt_path};
use base64::Engine;
use serde_json::{Map, Value, json};
use std::os::fd::OwnedFd;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub const CONTEXT: &str = "Playbook baseline";
const NAME: &str = "Playbook baseline (owner managed)";
const ACTIONS: u64 = 15368;

/// One GitHub REST call for the named repository: GET without a payload, POST with one.
pub trait Api {
    fn call(&mut self, suffix: &str, payload: Option<&Value>) -> R<Value>;
}

pub struct GitHub {
    prefix: String,
    calls: usize,
    agent: ureq::Agent,
    token: Option<String>,
}

fn valid_repo(repo: &str) -> bool {
    let Some((owner, name)) = repo.split_once('/') else {
        return false;
    };
    let ok_owner = !owner.is_empty()
        && owner.len() <= 39
        && owner.as_bytes()[0].is_ascii_alphanumeric()
        && owner
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let ok_name = (1..=100).contains(&name.len())
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-'))
        && name != "."
        && name != "..";
    ok_owner && ok_name
}

impl GitHub {
    pub fn new(repo: &str) -> R<Self> {
        if !valid_repo(repo) {
            return refuse("Supply --repo owner/repository");
        }
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .max_redirects(0)
            .http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(5)))
            .build()
            .into();
        Ok(Self {
            prefix: format!("https://api.github.com/repos/{repo}"),
            calls: 0,
            agent,
            token: std::env::var("GH_TOKEN").ok().filter(|t| !t.is_empty()),
        })
    }
}

impl Api for GitHub {
    fn call(&mut self, suffix: &str, payload: Option<&Value>) -> R<Value> {
        self.calls += 1;
        if self.calls > 20 {
            return refuse("Host request limit reached. Read back before resuming.");
        }
        let url = format!("{}{suffix}", self.prefix);
        let auth = self.token.as_ref().map(|t| format!("Bearer {t}"));
        let unknown =
            || Error::Refusal("Host state unknown. Read back settings before retrying.".into());
        let response = match payload {
            None => {
                let mut request = self.agent.get(&url);
                request = request
                    .header("Accept", "application/vnd.github+json")
                    .header("User-Agent", "Playbook-verifier")
                    .header("X-GitHub-Api-Version", "2022-11-28");
                if let Some(a) = &auth {
                    request = request.header("Authorization", a);
                }
                request.call()
            }
            Some(body) => {
                let mut request = self.agent.post(&url);
                request = request
                    .header("Accept", "application/vnd.github+json")
                    .header("User-Agent", "Playbook-verifier")
                    .header("X-GitHub-Api-Version", "2022-11-28")
                    .header("Content-Type", "application/json");
                if let Some(a) = &auth {
                    request = request.header("Authorization", a);
                }
                request.send(encode(body))
            }
        };
        let mut response = response.map_err(|_| unknown())?;
        let status = response.status().as_u16();
        if status != 200 && status != 201 {
            return refuse(&format!(
                "Host unverified (HTTP {status}). Check access and effective rules before retrying."
            ));
        }
        let data = response
            .body_mut()
            .with_config()
            .limit(2_000_001)
            .read_to_vec()
            .map_err(|_| unknown())?;
        if data.len() > 2_000_000 {
            return refuse("Host response exceeded the read limit");
        }
        Ok(serde_json::from_slice(&data)?)
    }
}

fn desired(branch: &str, level: usize) -> Value {
    json!({"name": NAME, "target": "branch", "enforcement": "active",
           "conditions": {"ref_name": {"include": [format!("refs/heads/{branch}")], "exclude": []}},
           "bypass_actors": [],
           "rules": [
               {"type": "deletion"}, {"type": "non_fast_forward"},
               {"type": "pull_request", "parameters": {
                   "required_approving_review_count": 1, "dismiss_stale_reviews_on_push": true,
                   "require_code_owner_review": level == 2, "require_last_push_approval": true,
                   "required_review_thread_resolution": true}},
               {"type": "required_status_checks", "parameters": {
                   "required_status_checks": [{"context": CONTEXT, "integration_id": ACTIONS}],
                   "strict_required_status_checks_policy": true}}]})
}

fn effective(rules: &Value, level: usize) -> bool {
    let rules = rules.as_array().cloned().unwrap_or_default();
    let expected = desired("unused", level)["rules"][2]["parameters"].clone();
    let reviews = |params: &Value| {
        params["required_approving_review_count"]
            .as_i64()
            .is_some_and(|n| n >= 1)
            && expected
                .as_object()
                .unwrap()
                .iter()
                .filter(|(_, v)| **v == true)
                .all(|(k, _)| params[k] == true)
    };
    let strict = |params: &Value| {
        params["strict_required_status_checks_policy"] == true
            && !crate::check::truthy(&params["do_not_enforce_on_create"])
            && params["required_status_checks"]
                .as_array()
                .into_iter()
                .flatten()
                .any(|c| c["context"] == CONTEXT && c["integration_id"] == ACTIONS)
    };
    let kinds: Vec<&Value> = rules.iter().map(|r| &r["type"]).collect();
    kinds.contains(&&json!("deletion"))
        && kinds.contains(&&json!("non_fast_forward"))
        && rules
            .iter()
            .any(|r| r["type"] == "pull_request" && reviews(&r["parameters"]))
        && rules
            .iter()
            .any(|r| r["type"] == "required_status_checks" && strict(&r["parameters"]))
}

fn sha_like(s: &str) -> bool {
    (40..=64).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn inspect(api: &mut dyn Api, repo: &str, level: usize, rollback: bool) -> R<Value> {
    let info = api.call("", None)?;
    let full = info["full_name"].as_str().ok_or(Error::Invalid)?;
    if full.to_lowercase() != repo.to_lowercase() || info["archived"] != false {
        return refuse("Host identity changed or repository archived");
    }
    let branch = info["default_branch"]
        .as_str()
        .ok_or(Error::Invalid)?
        .to_owned();
    if branch.is_empty()
        || !branch
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'/' | b'-'))
        || branch.contains("..")
    {
        return refuse("Check this default branch manually");
    }
    let encoded = branch.replace('/', "%2F");
    let branch_info = api.call(&format!("/branches/{encoded}"), None)?;
    if branch_info["name"] != branch.as_str() {
        return refuse("Host returned a different branch");
    }
    let sha = branch_info["commit"]["sha"]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    if !sha_like(&sha) {
        return refuse("Missing initial commit. Owner must establish the default branch.");
    }
    let rules = api.call(&format!("/rules/branches/{encoded}"), None)?;
    let mut protected = false;
    if effective(&rules, level) {
        // Branch rules omit bypass lists. Confirm an enforcing ruleset that supplies
        // all required controls without bypass, even when recovering a lost POST.
        let mut ids: Vec<i64> = rules
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|r| r["ruleset_id"].as_i64())
            .collect();
        ids.sort();
        ids.dedup();
        for id in ids {
            let group: Vec<Value> = rules
                .as_array()
                .into_iter()
                .flatten()
                .filter(|r| r["ruleset_id"] == id)
                .cloned()
                .collect();
            if !effective(&json!(group), level) {
                continue;
            }
            let policy = api.call(&format!("/rulesets/{id}"), None)?;
            if policy["id"] == id
                && policy["target"] == "branch"
                && policy["bypass_actors"] == json!([])
                && policy["enforcement"] == "active"
                && effective(&policy["rules"], level)
            {
                protected = true;
                break;
            }
        }
        if !protected && !rollback {
            return refuse(
                "Cannot confirm a complete non-bypassable ruleset. Review existing settings manually.",
            );
        }
    }
    Ok(
        json!({"id": info["id"], "branch": branch, "sha": sha, "effective": protected,
              "rulesHash": digest(&encode(&rules))}),
    )
}

fn decode(content: &Value) -> R<Vec<u8>> {
    let text: String = content
        .as_str()
        .ok_or(Error::Invalid)?
        .chars()
        .filter(|c| !c.is_ascii_whitespace())
        .collect();
    base64::engine::general_purpose::STANDARD
        .decode(text)
        .map_err(|_| Error::Invalid)
}

fn verify_producer(api: &mut dyn Api, state: &Value) -> R<()> {
    let sha = state["sha"].as_str().ok_or(Error::Invalid)?;
    for (file, expected) in [(WORKFLOW, WORKFLOW_YML), (CHECK, CHECK_PY)] {
        let actual = api.call(&format!("/contents/{file}?ref={sha}"), None)?;
        if actual["type"] != "file" || decode(&actual["content"])? != expected {
            return refuse(
                "Default branch must have the reviewed unfiltered workflow and trusted checker",
            );
        }
    }
    let runs = api.call(
        &format!("/actions/workflows/playbook.yml/runs?event=push&head_sha={sha}&per_page=1"),
        None,
    )?;
    let run = &runs["workflow_runs"][0];
    if run.is_null()
        || run["head_sha"] != sha
        || run["head_branch"] != state["branch"]
        || run["conclusion"] != "success"
    {
        return refuse("Wait for a successful Playbook push run on the current default branch");
    }
    let id = run["id"].as_i64().ok_or(Error::Invalid)?;
    let jobs = api.call(&format!("/actions/runs/{id}/jobs"), None)?;
    let jobs = jobs["jobs"].as_array().ok_or(Error::Invalid)?;
    if jobs.len() != 1 || jobs[0]["name"] != CONTEXT || jobs[0]["conclusion"] != "success" {
        return refuse("Expected baseline check has not passed");
    }
    Ok(())
}

pub struct HostArgs<'a> {
    pub command: &'a str,
    pub repo: Option<&'a str>,
    pub receipt: Option<PathBuf>,
    pub approve: Option<&'a str>,
}

pub fn manage(
    args: &HostArgs,
    root: &OwnedFd,
    target: &Path,
    identity: &str,
    inv: &Value,
    api: Option<&mut dyn Api>,
) -> R<Value> {
    let record = parse_record(root)?;
    let installed = record.as_object().is_some_and(|o| !o.is_empty());
    let Some(repo) = args.repo else {
        return refuse("Name the repository with --repo owner/name");
    };
    let mut github;
    let api: &mut dyn Api = match api {
        Some(api) => api,
        None => {
            github = GitHub::new(repo)?;
            &mut github
        }
    };
    if args.command == "host" && (!installed || record["adapters"]["ci"] != "github-actions") {
        return refuse("Install the GitHub baseline first");
    }
    let level = if installed {
        crate::check::level_of(record["profile"].as_str().unwrap_or_default())?
    } else {
        0
    };
    let state = inspect(api, repo, level, args.command == "host-rollback")?;
    let mut plan = json!({
        "action": args.command, "version": VERSION.as_str(), "policy": POLICY,
        "target": target.to_string_lossy(), "identity": identity, "repo": repo,
        "branch": state["branch"],
        "selected": if installed { json!(NAMES[level]) } else { Value::Null },
        "revision": state["sha"], "snapshot": inv["snapshot"], "bundle": BUNDLE.as_str(),
        "state": state, "authority": "T3 separate host action", "release": "blocked",
        "rollback": "Use host-rollback to inspect the receipt. Restore rules before removing CI.",
    });
    if args.command == "host-rollback" {
        let mut previous = load(&outside(args.receipt.as_deref(), target)?)?;
        let o = previous.as_object_mut().ok_or(Error::Invalid)?;
        o.remove("audit");
        let approval = o.remove("approval").ok_or(Error::Invalid)?;
        if json!(digest(&encode(&previous))) != approval
            || previous["identity"] != identity
            || previous["target"] != target.to_string_lossy().as_ref()
            || previous["repo"] != repo
            || previous["state"]["id"] != state["id"]
            || previous["branch"] != state["branch"]
        {
            return refuse("Different host target. Review manually.");
        }
        plan["settings"] = previous["settings"].clone();
        plan["next"] = json!(
            "Read-only. Compare the original settings, remove only the unchanged added ruleset in GitHub and verify remaining rules before reverting CI."
        );
        if args.approve.is_some() {
            return refuse("Host rollback is owner-only in the GitHub settings UI.");
        }
        return Ok(plan);
    }
    let sha = state["sha"].as_str().ok_or(Error::Invalid)?.to_owned();
    let remote = api.call(&format!("/contents/{RECORD}?ref={sha}"), None)?;
    if remote["type"] != "file" || Some(decode(&remote["content"])?) != read(root, RECORD)? {
        return refuse("Local record must match the protected default branch");
    }
    if level == 2 {
        let owners = api.call(&format!("/contents/.github/CODEOWNERS?ref={sha}"), None)?;
        if owners["type"] != "file" || decode(&owners["content"])?.trim_ascii().is_empty() {
            return refuse("Add a CODEOWNERS file before enforcing Advanced review");
        }
    }
    plan["producer"] = json!("checked from GitHub");
    if state["effective"] == true {
        verify_producer(api, &state)?;
        plan["changes"] = json!([]);
        plan["next"] =
            json!("Required checks observed. Confirm owner-only merge policy separately.");
        return Ok(plan);
    }
    if read(root, WORKFLOW)?.as_deref() != Some(WORKFLOW_YML)
        || read(root, CHECK)?.as_deref() != Some(CHECK_PY)
    {
        return refuse("Install and merge the baseline first. Preserve existing CI.");
    }
    verify_producer(api, &state)?;
    let existing = api.call("/rulesets?per_page=100", None)?;
    let existing = existing.as_array().ok_or(Error::Invalid)?;
    if existing.len() >= 100 || existing.iter().any(|r| r["name"] == NAME) {
        return refuse(
            "Possible existing or partial ruleset. Inspect rules manually before retrying.",
        );
    }
    let receipt = receipt_path(args.receipt.as_deref(), target, identity, false)?;
    plan["settings"] = desired(state["branch"].as_str().unwrap_or_default(), level);
    plan["receipt"] = json!(receipt.to_string_lossy());
    plan["next"] = json!(
        "Review the ruleset, then repeat with --approve ID. Never give an AI agent a token that can administer this repository."
    );
    bind(&mut plan);
    let Some(approve) = args.approve else {
        return Ok(plan);
    };
    if plan["approval"] != approve || inspect(api, repo, level, false)? != state {
        return refuse("Changed host plan. Preview again.");
    }
    let receipt = receipt_path(args.receipt.as_deref(), target, identity, true)?;
    let payload: Map<String, Value> = plan.as_object().cloned().ok_or(Error::Invalid)?;
    authorized(&mut plan, &receipt, payload, |plan| {
        let created = api.call("/rulesets", Some(&plan["settings"]))?;
        let rule_id = created["id"].as_i64().ok_or(Error::Invalid)?;
        let installed = api.call(&format!("/rulesets/{rule_id}"), None)?;
        let after = inspect(api, repo, level, false)?;
        if installed["id"] != rule_id
            || installed["bypass_actors"] != json!([])
            || ["name", "target", "enforcement", "conditions"]
                .iter()
                .any(|k| installed[*k] != plan["settings"][*k])
            || !effective(&installed["rules"], level)
            || after["effective"] != true
            || ["id", "branch", "sha"]
                .iter()
                .any(|k| after[*k] != state[*k])
        {
            return refuse("Host write not confirmed. Inspect the receipt and effective settings.");
        }
        plan["applied"] = json!(true);
        plan["state"] = after;
        plan["rulesetId"] = json!(rule_id);
        plan["next"] = json!(format!("Review ruleset {rule_id} and test a failing PR."));
        Ok(())
    })?;
    Ok(plan)
}

#[cfg(test)]
mod tests;
