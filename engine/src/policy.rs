//! Release controls and readiness. A generated file alone is never a release proof.
use crate::check::{Error, NAMES, POLICY, R, date, digest, encode, refuse, strings, today, truthy};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use std::collections::BTreeMap;
use std::sync::LazyLock;

#[derive(Deserialize)]
pub struct Catalog {
    pub gates: Vec<(String, usize, String, String)>,
    pub seeds: Vec<(String, String)>,
}
pub static CATALOG: LazyLock<Catalog> =
    LazyLock::new(|| serde_json::from_str(include_str!("../templates.json")).unwrap());

pub fn catalog(level: usize) -> Vec<u8> {
    let mut rows = String::from(
        "# Release evidence\n\nRecord dated proof for each applicable control in the owner review.\nA template alone supplies no evidence.\n\n| Control | Scope | Proof |\n|---|---|---|\n",
    );
    for (key, minimum, scope, proof) in &CATALOG.gates {
        if level >= *minimum {
            rows.push_str(&format!("| {key} | {scope} | {proof} |\n"));
        }
    }
    rows.into_bytes()
}

fn reviewed_producer(item: &Value) -> bool {
    ["workflowProtection", "docsPr", "readyPr"]
        .iter()
        .all(|k| item[*k].as_str().is_some_and(|s| !s.trim().is_empty()))
}

fn all_true(item: &Value, keys: &[&str]) -> bool {
    keys.iter().all(|k| item[*k] == true)
}

/// Evidence is the owner's own reviewed record (`--evidence`), never inferred from
/// generated files. The release decision itself is GitHub-native: the owner approves
/// it in a protected production environment, so the engine can't verify that row.
pub fn status(
    plan: &Value,
    record: &Value,
    errors: Vec<String>,
    proof: Option<&Value>,
    environment: &str,
) -> R<Value> {
    let selected = plan["selected"].as_str().ok_or(Error::Invalid)?;
    let level = NAMES
        .iter()
        .position(|n| *n == selected)
        .ok_or(Error::Invalid)?;
    let mut assessment = Map::new();
    for k in [
        "identity", "snapshot", "revision", "bundle", "selected", "declared",
    ] {
        assessment.insert(k.into(), plan[k].clone());
    }
    assessment.insert("policy".into(), json!(POLICY));
    assessment.insert("environment".into(), json!(environment));
    let candidate = digest(&encode(&Value::Object(assessment)));
    let today = today();
    let mut evidence: BTreeMap<(String, String), Value> = BTreeMap::new();
    if let Some(proof) = proof {
        let fresh = proof["date"].as_str().and_then(date) == Some(today);
        if proof["candidate"] != candidate.as_str()
            || !truthy(&proof["owner"])
            || proof["environment"] != environment
            || !fresh
        {
            return refuse("Stale or mismatched owner evidence");
        }
        for item in proof["controls"].as_array().ok_or(Error::Invalid)? {
            let scope = item["scope"].as_str().ok_or(Error::Invalid)?;
            let id = item["id"].as_str().ok_or(Error::Invalid)?;
            let key = (scope.to_owned(), id.to_owned());
            if evidence.contains_key(&key)
                || !item["reference"]
                    .as_str()
                    .is_some_and(|r| !r.trim().is_empty())
            {
                return refuse("Duplicate or incomplete proof");
            }
            evidence.insert(key, item.clone());
        }
    }
    let components = plan["components"].as_object().ok_or(Error::Invalid)?;
    let declared = strings(&plan["declared"])?;
    let mut rows = vec![];
    for (key, minimum, capability, instruction) in &CATALOG.gates {
        if level < *minimum {
            continue;
        }
        let scopes: Vec<String> = if capability == "always" || capability == "host" {
            vec!["@repo".into()]
        } else {
            components.keys().cloned().collect()
        };
        for scope in scopes {
            let component = components.get(&scope).cloned().unwrap_or(json!({}));
            let mut known: std::collections::BTreeSet<String> = component["observed"]
                .as_object()
                .map(|o| o.keys().cloned().collect())
                .unwrap_or_default();
            known.extend(declared.iter().cloned());
            if known.contains("production-db") {
                known.insert("database".into());
            }
            let item = evidence
                .remove(&(scope.clone(), key.clone()))
                .unwrap_or(json!({}));
            let present = item.as_object().is_some_and(|o| !o.is_empty());
            let mut state = "unverified";
            let mut note = instruction.clone();
            let mut source = if present { "evidence" } else { "missing" };
            if (key == "one-check" || key == "owner-release") && present {
                return refuse("Computed controls cannot be supplied by evidence");
            }
            let item_state = item["state"].as_str().unwrap_or_default();
            if key == "owner-release" {
                source = "github-environment";
            } else if key == "one-check" {
                source = "computed";
                state = if errors.is_empty() {
                    "verified"
                } else {
                    "failed"
                };
            } else if item_state == "verified" {
                state = "verified";
                if key == "security-review"
                    && !all_true(&item, &["registerReviewed", "noOpenHighOrCritical"])
                {
                    state = "failed";
                }
                if key == "host-protection"
                    && (!reviewed_producer(&item) || item["rulesVerified"] != true)
                {
                    state = "unverified";
                }
                if key == "migration-proof"
                    && !all_true(
                        &item,
                        &["matchesSource", "grantsVerified", "behaviorVerified"],
                    )
                {
                    state = "failed";
                }
            } else if item_state == "absent"
                && capability != "always"
                && capability != "component"
                && !known.contains(capability)
            {
                if key != "host-protection" || record["adapters"]["ci"] == "local" {
                    state = "inapplicable";
                }
            } else if item_state == "failed" {
                state = "failed";
            } else if item_state == "exception" {
                let expiry = item["expires"]
                    .as_str()
                    .and_then(date)
                    .ok_or(Error::Invalid)?;
                if truthy(&item["reason"]) && truthy(&item["owner"]) && expiry >= today {
                    state = "exception";
                    note = format!(
                        "Owner exception expires {}. Review before release.",
                        item["expires"].as_str().unwrap_or_default()
                    );
                } else {
                    state = "failed";
                }
            } else if capability != "always"
                && capability != "host"
                && !known.contains(capability)
                && (capability != "component"
                    || component["stacks"].as_array().is_none_or(Vec::is_empty))
            {
                state = "deferred";
                note = format!("Confirm applicability. {instruction}");
            }
            let evidence_ref = if present {
                json!(digest(&encode(&item)))
            } else if state == "verified" {
                json!(candidate)
            } else {
                Value::Null
            };
            rows.push(
                json!({"id": key, "scope": scope, "state": state, "next": note,
                             "source": source, "evidence": evidence_ref}),
            );
        }
    }
    if !evidence.is_empty() {
        return refuse("Evidence names an unknown control or component");
    }
    let required: Vec<&Value> = rows.iter().filter(|r| r["id"] != "owner-release").collect();
    let blocked = !errors.is_empty()
        || truthy(&plan["questions"])
        || truthy(&plan["changes"])
        || truthy(&plan["conflicts"])
        || truthy(&record["exceptions"])
        || required
            .iter()
            .any(|r| r["state"] == "failed" || r["state"] == "exception");
    let verified = required
        .iter()
        .all(|r| r["state"] == "verified" || r["state"] == "inapplicable");
    let state = if blocked {
        "blocked"
    } else if verified {
        "verified"
    } else {
        "pending_review"
    };
    Ok(json!({
        "candidate": candidate,
        "environment": environment,
        "installation": if errors.is_empty() { "complete" } else { "incomplete" },
        "release": state,
        "controls": rows,
        "errors": errors,
    }))
}
