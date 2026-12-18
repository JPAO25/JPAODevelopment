//! Offline GitHub policy port. Inspection is read-only. Enforcement uses test doubles.
use super::*;
use time::OffsetDateTime;
mod enforcement;
#[cfg(test)]
mod tests;
#[cfg(all(feature = "owner-drill", not(test)))]
pub(crate) use enforcement::drill;

const CONTEXT: &str = "Playbook baseline";
const ACTIONS: u64 = 15368;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Supplier {
    origin: String,
    repo: String,
    date: String,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
struct Scope {
    repo: String,
    id: u64,
    branch: String,
    sha: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Prior {
    scope: Scope,
    target: Value,
    tier: usize,
    settings: Value,
    rules_hash: String,
    run: (u64, u64),
    inventory: String,
    snapshot: String,
    evidence: String,
}
impl Prior {
    fn id(&self) -> Result<String> {
        Ok(digest(&encode(&("jpao-rust-host-v3", self))?))
    }
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Receipt {
    prior: Prior,
    approval: Proof,
    accepted: u64,
}
#[derive(Clone, Copy)]
enum Operation<'a> {
    Inspect,
    Rollback(&'a Receipt),
}
struct Report {
    scope: Scope,
    effective: bool,
    rules_hash: String,
    owner_review: Option<Value>,
    release: &'static str,
}

fn settings(branch: &str, tier: usize) -> Value {
    json!({
        "name": "Playbook baseline (owner managed)",
        "target": "branch",
        "enforcement": "active",
        "conditions": {"ref_name": {"include": [format!("refs/heads/{branch}")], "exclude": []}},
        "bypass_actors": [],
        "rules": [
            {"type": "deletion"},
            {"type": "non_fast_forward"},
            {"type": "pull_request", "parameters": {
                "required_approving_review_count": 1,
                "dismiss_stale_reviews_on_push": true,
                "require_code_owner_review": tier == 2,
                "require_last_push_approval": true,
                "required_review_thread_resolution": true
            }},
            {"type": "required_status_checks", "parameters": {
                "required_status_checks": [{"context": CONTEXT, "integration_id": ACTIONS}],
                "strict_required_status_checks_policy": true
            }}
        ]
    })
}

fn effective(rules: &[Value], tier: usize) -> bool {
    let has = |kind: &str| rules.iter().any(|r| r["type"] == kind);
    has("deletion")
        && has("non_fast_forward")
        && rules.iter().any(|r| {
            let p = &r["parameters"];
            r["type"] == "pull_request"
                && p["required_approving_review_count"]
                    .as_u64()
                    .is_some_and(|n| n >= 1)
                && p["dismiss_stale_reviews_on_push"] == true
                && p["require_last_push_approval"] == true
                && p["required_review_thread_resolution"] == true
                && (tier != 2 || p["require_code_owner_review"] == true)
        })
        && rules.iter().any(|r| {
            let p = &r["parameters"];
            r["type"] == "required_status_checks"
                && p["strict_required_status_checks_policy"] == true
                && p.get("do_not_enforce_on_create").is_none_or(|v| v == false)
                && p["required_status_checks"]
                    .as_array()
                    .is_some_and(|checks| {
                        checks.iter().any(|c| {
                            c["context"] == CONTEXT && c["integration_id"].as_u64() == Some(ACTIONS)
                        })
                    })
        })
}

struct Request<'a> {
    repo: &'a str,
    tier: usize,
    supplier: &'a Proof,
    operation: Operation<'a>,
    approve: Option<&'a str>,
}

impl Runner {
    fn inspect_host(&self, q: Request, read: impl FnMut(&str) -> Result<Value>) -> Result<Report> {
        self.inspect_locked(&self.lock()?, q, read)
    }
    fn inspect_locked(
        &self,
        locked: &Locked,
        q: Request,
        mut read: impl FnMut(&str) -> Result<Value>,
    ) -> Result<Report> {
        // This slice cannot accept an approval, even for an ordinary inspection.
        if q.approve.is_some()
            || q.tier >= crate::TIERS.len()
            || !regex::Regex::new(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,38}/[A-Za-z0-9_.-]{1,100}$")
                .unwrap()
                .is_match(q.repo)
            || matches!(q.repo.split_once('/').map(|x| x.1), Some("." | ".."))
        {
            return Err(DENIED);
        }

        let grant: Supplier = q.supplier.verify(&self.key, "jpao-supplier")?;
        if grant.origin != "https://api.github.com"
            || grant.repo != q.repo
            || grant.date != OffsetDateTime::now_utc().date().to_string()
        {
            return Err(DENIED);
        }
        let prior = match q.operation {
            Operation::Inspect => None,
            Operation::Rollback(receipt) => {
                let p = &receipt.prior;
                let id = p.id()?;
                receipt.approval.approve(&self.key, &id, receipt.accepted)?;
                if p.scope.repo != q.repo
                    || p.target != locked.scope
                    || p.tier != q.tier
                    || p.settings != settings(&p.scope.branch, p.tier)
                {
                    return Err(DENIED);
                }
                Some(p)
            }
        };
        let mut calls = 0;
        let mut get = |suffix: &str| {
            calls += 1;
            if calls > 20 {
                return Err("host request limit");
            }
            read(&format!("/repos/{}{suffix}", q.repo))
        };
        let info = get("")?;
        let id = info["id"].as_u64().filter(|n| *n > 0).ok_or(DENIED)?;
        let branch = info["default_branch"].as_str().ok_or(DENIED)?;
        if !info["full_name"]
            .as_str()
            .is_some_and(|s| s.eq_ignore_ascii_case(q.repo))
            || info["archived"] != false
            || branch.len() > 255
            || !regex::Regex::new(r"^[A-Za-z0-9_./-]+$")
                .unwrap()
                .is_match(branch)
            || branch.contains("..")
            || branch
                .split('/')
                .any(|s| s.is_empty() || s.starts_with('.') || s.ends_with(".lock"))
            || prior.is_some_and(|p| p.scope.id != id || p.scope.branch != branch)
        {
            return Err(DENIED);
        }
        let encoded = branch.replace('/', "%2F");
        let head = get(&format!("/branches/{encoded}"))?;
        let sha = head["commit"]["sha"].as_str().ok_or(DENIED)?;
        if head["name"] != branch
            || !matches!(sha.len(), 40 | 64)
            || !sha
                .bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
        {
            return Err(DENIED);
        }
        let rules = get(&format!("/rules/branches/{encoded}"))?;
        let list = rules.as_array().ok_or(DENIED)?;
        if list.iter().any(|r| !r["type"].is_string()) {
            return Err(DENIED);
        }
        let mut protected = false;
        let mut candidate = None;
        if effective(list, q.tier) {
            // Combined branch rules hide bypass actors. Require a complete set from
            // one source and read back that exact policy before reporting protection.
            let mut groups: BTreeMap<u64, Vec<Value>> = BTreeMap::new();
            for r in list {
                if let Some(i) = r["ruleset_id"].as_u64().filter(|n| *n > 0) {
                    groups.entry(i).or_default().push(r.clone())
                }
            }
            for (i, group) in groups {
                if !effective(&group, q.tier) {
                    continue;
                }
                let policy = get(&format!("/rulesets/{i}"))?;
                if policy["id"].as_u64() == Some(i)
                    && policy["target"] == "branch"
                    && policy["enforcement"] == "active"
                    && policy["bypass_actors"] == json!([])
                    && policy["rules"]
                        .as_array()
                        .is_some_and(|rules| effective(rules, q.tier))
                {
                    if let Operation::Rollback(receipt) = q.operation {
                        let p = &receipt.prior;
                        if p.settings
                            .as_object()
                            .ok_or(DENIED)?
                            .iter()
                            .all(|(k, v)| policy.get(k) == Some(v))
                            && enforcement::confirmed_addition(locked, receipt, i)?
                        {
                            candidate = Some(i);
                        }
                    }
                    protected = true;
                    break;
                }
            }
            if !protected && prior.is_none() {
                return Err("cannot verify non-bypassable policy");
            }
        }
        let owner_review = prior.map(|p| json!({
            "settings": p.settings,
            "before": p.rules_hash,
            "candidate":candidate,
            "next": if candidate.is_some(){
                "Owner must compare prior settings, remove only the verified unchanged addition in GitHub and verify remaining protections before reverting CI."
            }else{
                "Ownership or current policy unverified. Do not remove any ruleset or revert CI."
            }
        }));
        Ok(Report {
            scope: Scope {
                repo: q.repo.into(),
                id,
                branch: branch.into(),
                sha: sha.into(),
            },
            effective: protected,
            rules_hash: digest(&encode(&rules)?),
            owner_review,
            release: "blocked",
        })
    }
}
