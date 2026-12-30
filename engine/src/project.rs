//! One plan for the terminal installer, agents and people at a shell.
use crate::check::{
    Error, IDS, MAX_BYTES, MAX_FILE, MAX_FILES, NAMES, POLICY, R, assess, described, digest,
    encode, level_of, read, refuse, strings, truthy, validate,
};
use crate::policy::{CATALOG, catalog, status};
use crate::transaction::{
    Files, RECORD, WORKFLOW, apply, bind, changes, load_evidence, receipt_path,
};
use serde_json::{Map, Value, json};
use std::collections::BTreeSet;
use std::os::fd::OwnedFd;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

pub const BASE: &str = ".playbook/base/";
pub const ASSESSMENT: &str = ".playbook/assessment.json";
pub const CHECK: &str = ".playbook/check.py";
/// The project-side checker and its CI workflow. Projects keep running these with Python.
pub const CHECK_PY: &[u8] = include_bytes!("../templates/check.py");
pub const WORKFLOW_YML: &[u8] = include_bytes!("../templates/workflow.yml");
pub static VERSION: LazyLock<String> = LazyLock::new(|| {
    include_str!("../../skills/project-playbook/VERSION")
        .trim()
        .to_owned()
});
/// This engine's identity, recorded in every plan. Resume requires the same one.
pub static BUNDLE: LazyLock<String> = LazyLock::new(|| {
    let parts = json!({
        "engine": format!("rust-{}", env!("CARGO_PKG_VERSION")),
        "VERSION": digest(VERSION.as_bytes()),
        "check.py": digest(CHECK_PY),
        "workflow.yml": digest(WORKFLOW_YML),
        "templates.json": digest(include_bytes!("../templates.json")),
        "rules.json": digest(include_bytes!("../rules.json")),
        "languages.json": digest(include_bytes!("../languages.json")),
        "discovery.json": digest(include_bytes!("../discovery.json")),
    });
    digest(&encode(&parts))
});

pub struct Args {
    pub command: String,
    pub description: String,
    pub fact: Vec<String>,
    pub tier: Option<String>,
    pub show_files: bool,
    pub stack: String,
    pub github: bool,
    pub receipt: Option<PathBuf>,
    pub environment: String,
    pub evidence: Option<PathBuf>,
    pub approve: Option<String>,
}

type Templates = Vec<(String, Vec<u8>, &'static str)>;

fn templates(level: usize, github: bool, declared: &BTreeSet<String>) -> R<Templates> {
    let mut files: Templates = vec![
        (CHECK.into(), CHECK_PY.to_vec(), "sync"),
        (
            ASSESSMENT.into(),
            encode(&json!({"policy": POLICY, "declared": declared})),
            "sync",
        ),
        (".playbook/controls.md".into(), catalog(level), "sync"),
    ];
    for (path, data) in &CATALOG.seeds {
        match path.as_str() {
            ".github/pull_request_template.md" => {
                if !github {
                    continue;
                }
                files.push((WORKFLOW.into(), WORKFLOW_YML.to_vec(), "sync"));
            }
            ".playbook/ownership.md" | ".playbook/reviews.md" if level < 2 => continue,
            p if p.starts_with(".playbook/") && level == 0 => continue,
            _ => (),
        }
        files.push((path.clone(), data.as_bytes().to_vec(), "seed"));
    }
    let mut seen = BTreeSet::new();
    if !files.iter().all(|(p, _, _)| seen.insert(p.clone())) {
        return refuse("Multiple providers for one path");
    }
    Ok(files)
}

fn version(v: &str) -> Option<[u64; 3]> {
    let parts: Vec<_> = v.split('.').collect();
    if parts.len() != 3
        || !parts
            .iter()
            .all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
    {
        return None;
    }
    let n: Vec<u64> = parts
        .iter()
        .map(|p| p.parse().ok())
        .collect::<Option<_>>()?;
    Some([n[0], n[1], n[2]])
}

pub fn parse_record(root: &OwnedFd) -> R<Value> {
    let Some(raw) = read(root, RECORD)? else {
        return Ok(json!({}));
    };
    let record: Value = serde_json::from_slice(&raw)?;
    if record["values"]["PORTABLE"] != "1" {
        return refuse(
            "Legacy or unknown record preserved. Use the original adapter drift workflow for upgrades.",
        );
    }
    let playbook = record["playbook"].as_str().and_then(version);
    if !IDS.contains(&record["profile"].as_str().unwrap_or_default())
        || record["adapters"]["stack"] != "universal"
        || !(record["adapters"]["ci"] == "local" || record["adapters"]["ci"] == "github-actions")
        || record.get("pending").is_some_and(truthy)
        || playbook.is_none()
    {
        return refuse("Resolve the unsupported or pending project record before applying changes");
    }
    if playbook > version(&VERSION) {
        return refuse("Refusing version downgrade");
    }
    Ok(record)
}

pub struct Plan {
    pub files: Files,
    pub kept: Vec<String>,
    pub conflicts: Vec<String>,
}

pub fn plan_files(
    root: &OwnedFd,
    record: &Value,
    level: usize,
    github: bool,
    declared: &BTreeSet<String>,
) -> R<Plan> {
    let mut manifest = record.as_object().cloned().unwrap_or_default();
    manifest.insert("playbook".into(), json!(VERSION.as_str()));
    manifest.insert("profile".into(), json!(IDS[level]));
    let mut values = record["values"].as_object().cloned().unwrap_or_default();
    values.insert("PORTABLE".into(), json!("1"));
    manifest.insert("values".into(), Value::Object(values));
    manifest.insert(
        "adapters".into(),
        json!({"stack": "universal", "ci": if github { "github-actions" } else { "local" }, "ai": "generic"}),
    );
    manifest.entry("exceptions").or_insert(json!([]));
    let mut owned = record["files"].as_object().cloned().unwrap_or_default();
    let (mut files, mut kept, mut conflicts): (Files, Vec<String>, Vec<String>) =
        (vec![], vec![], vec![]);
    for (path, content, mode) in templates(level, github, declared)? {
        let actual = read(root, &path)?;
        let prior = owned.get(&path).cloned();
        if mode == "seed" && (prior.as_ref().is_some_and(truthy) || actual.is_some()) {
            kept.push(path);
            continue;
        }
        if mode == "sync" {
            let base = read(root, &format!("{BASE}{path}"))?;
            if let Some(prior) = prior.as_ref().filter(|p| truthy(p)) {
                let base_ok = base
                    .as_ref()
                    .is_some_and(|b| Some(digest(b).as_str()) == prior["base"].as_str());
                let actual_ok = actual.is_none()
                    || actual == base
                    || actual.as_deref() == Some(content.as_slice());
                if prior["mode"] != mode || !base_ok || !actual_ok {
                    conflicts.push(path);
                    continue;
                }
            } else if actual.is_some() || base.is_some() {
                conflicts.push(path);
                continue;
            }
            files.push((format!("{BASE}{path}"), Some(content.clone())));
        }
        owned.insert(
            path.clone(),
            json!({"mode": mode, "base": digest(&content), "src": path}),
        );
        files.push((path, Some(content)));
    }
    manifest.insert("files".into(), Value::Object(owned));
    files.push((RECORD.into(), Some(encode(&Value::Object(manifest)))));
    if files
        .iter()
        .any(|(_, d)| d.as_ref().is_some_and(|d| d.len() as u64 > MAX_FILE))
    {
        return refuse("Generated file exceeds the per-file recovery limit");
    }
    Ok(Plan {
        files,
        kept,
        conflicts,
    })
}

fn insert(report: &mut Value, pairs: Vec<(&str, Value)>) -> R<()> {
    let o = report.as_object_mut().ok_or(Error::Invalid)?;
    for (k, v) in pairs {
        o.insert(k.into(), v);
    }
    Ok(())
}

pub fn local(args: &Args, root: &OwnedFd, target: &Path, identity: &str, inv: &Value) -> R<Value> {
    let record = parse_record(root)?;
    let installed = record.as_object().is_some_and(|o| !o.is_empty());
    let old = if installed {
        level_of(record["profile"].as_str().unwrap_or_default())?
    } else {
        0
    };
    let stored: Value = if installed {
        serde_json::from_slice(&read(root, ASSESSMENT)?.ok_or(Error::Invalid)?)?
    } else {
        json!({"policy": POLICY, "declared": []})
    };
    if stored["policy"] != POLICY {
        return refuse("Unsupported assessment format");
    }
    let mut declared = strings(&stored["declared"])?;
    declared.extend(described(&args.description));
    declared.extend(args.fact.iter().cloned());
    let mut report = assess(inv, &declared)?;
    if args.stack != "auto" {
        let detected: BTreeSet<String> = inv["components"]
            .as_object()
            .ok_or(Error::Invalid)?
            .values()
            .flat_map(|c| c["stacks"].as_array().into_iter().flatten())
            .filter_map(|s| s.as_str().map(str::to_owned))
            .collect();
        if !detected.is_empty() && !detected.contains(&args.stack) {
            return refuse(
                "The requested stack conflicts with detected components. Review discovery first.",
            );
        }
        insert(&mut report, vec![("stackHint", json!(args.stack))])?;
    }
    let suggested = NAMES
        .iter()
        .position(|n| report["recommended"] == *n)
        .ok_or(Error::Invalid)?;
    let mut chosen = old.max(suggested);
    if let Some(tier) = &args.tier {
        let requested = NAMES
            .iter()
            .position(|n| n.to_lowercase() == *tier)
            .ok_or(Error::Invalid)?;
        if requested < chosen {
            return refuse("Cannot reduce the current profile or risk minimum");
        }
        chosen = requested;
    }
    let github = args.github || record["adapters"]["ci"] == "github-actions";
    let plan = plan_files(root, &record, chosen, github, &declared)?;
    let receipt = receipt_path(args.receipt.as_deref(), target, identity, false)?;
    let planned = changes(root, &plan.files)?;
    insert(
        &mut report,
        vec![
            ("action", json!(args.command)),
            ("target", json!(target.to_string_lossy())),
            ("identity", json!(identity)),
            ("bundle", json!(BUNDLE.as_str())),
            ("version", json!(VERSION.as_str())),
            ("ci", json!(if github { "github-actions" } else { "local" })),
            ("policy", json!(POLICY)),
            ("selected", json!(NAMES[chosen])),
            (
                "current",
                if installed {
                    json!(NAMES[old])
                } else {
                    Value::Null
                },
            ),
            ("authority", json!("T1 local files only")),
            (
                "host",
                json!("No external writes. Host settings require separate T3 approval."),
            ),
            ("receipt", json!(receipt.to_string_lossy())),
            ("changes", json!(planned)),
            ("kept", json!(plan.kept)),
            ("conflicts", json!(plan.conflicts)),
            (
                "checks",
                json!([
                    "python3 -I .playbook/check.py",
                    "Run existing project checks separately in isolation"
                ]),
            ),
            (
                "rollback",
                json!(
                    "Restore host rules first. Preview rollback with this private receipt, then approve unchanged paths."
                ),
            ),
            (
                "next",
                json!(
                    "Review the plan, then repeat the same command with --approve ID to install."
                ),
            ),
        ],
    )?;
    let content = |path: &str| {
        plan.files
            .iter()
            .find(|(p, _)| p == path)
            .and_then(|(_, d)| d.clone())
    };
    let mut additions = 0;
    let mut parents = BTreeSet::new();
    let mut growth: i64 = 0;
    for change in &planned {
        let path = change["path"].as_str().ok_or(Error::Invalid)?;
        if change["before"].is_null() {
            additions += 1;
            parents.extend(
                Path::new(path)
                    .ancestors()
                    .skip(1)
                    .filter(|p| !p.as_os_str().is_empty())
                    .map(Path::to_path_buf),
            );
        }
        let new = content(path).map_or(0, |d| d.len()) as i64;
        let existing = read(root, path)?.map_or(0, |d| d.len()) as i64;
        growth += new - existing;
    }
    let entries = inv["entries"].as_u64().ok_or(Error::Invalid)? as usize;
    let bytes = inv["bytesRead"].as_i64().ok_or(Error::Invalid)?;
    if entries + additions + parents.len() > MAX_FILES || bytes + growth > MAX_BYTES as i64 {
        return refuse("Planned installation would exceed discovery limits. Narrow the target.");
    }
    let target_hash = digest(&encode(&json!([target.to_string_lossy(), identity, null])));
    if matches!(args.command.as_str(), "check" | "doctor" | "status") {
        let mut errors = if installed {
            validate(&record, root, inv)?
        } else {
            vec!["Initialize first".into()]
        };
        if !plan.conflicts.is_empty() || !planned.is_empty() {
            errors.push(
                "Review missing, changed or conflicting controls with an upgrade preview".into(),
            );
        }
        let proof = args.evidence.as_deref().map(load_evidence).transpose()?;
        let result = status(&report, &record, errors, proof.as_ref(), &args.environment)?;
        for (k, v) in result.as_object().ok_or(Error::Invalid)? {
            report[k] = v.clone();
        }
        let controls = report["controls"].as_array().ok_or(Error::Invalid)?;
        let outstanding = controls
            .iter()
            .filter(|r| r["state"] != "verified" && r["state"] != "inapplicable")
            .count();
        report["audit"] = json!({
            "operation": report["candidate"], "action": args.command, "version": VERSION.as_str(),
            "policy": POLICY, "targetHash": target_hash, "outcome": report["release"],
            "count": controls.len(), "outstanding": outstanding,
        });
        report["next"] = json!(if report["release"] == "verified" {
            "Ready. Release through the protected production environment, where you approve it."
        } else {
            "Resolve failed or unverified controls before release."
        });
        return Ok(report);
    }
    let proposed = status(
        &report,
        &record,
        vec!["Awaiting verification".into()],
        None,
        &args.environment,
    )?;
    let rows = proposed["controls"].as_array().ok_or(Error::Invalid)?;
    let label = |r: &Value| {
        format!(
            "{}/{}",
            r["scope"].as_str().unwrap_or_default(),
            r["id"].as_str().unwrap_or_default()
        )
    };
    report["deferred"] = json!(
        rows.iter()
            .filter(|r| r["state"] == "deferred")
            .map(label)
            .collect::<Vec<_>>()
    );
    report["obligations"] = json!(
        rows.iter()
            .filter(|r| r["state"] != "deferred")
            .map(label)
            .collect::<Vec<_>>()
    );
    if args.command == "promote" && chosen <= old {
        return refuse("Specify a higher profile with --tier");
    }
    if matches!(args.command.as_str(), "promote" | "upgrade") && !installed {
        return refuse("Initialize this project first");
    }
    if !matches!(args.command.as_str(), "init" | "promote" | "upgrade") {
        report["next"] =
            json!("Read-only assessment. Use init or promote to preview installation.");
        return Ok(report);
    }
    bind(&mut report);
    let Some(approve) = &args.approve else {
        if args.show_files {
            let mut preview = Map::new();
            for change in &planned {
                let path = change["path"].as_str().unwrap_or_default();
                if !path.starts_with(BASE) && path != RECORD {
                    let data = content(path).ok_or(Error::Invalid)?;
                    preview.insert(
                        path.into(),
                        json!(String::from_utf8(data).map_err(|_| Error::Invalid)?),
                    );
                }
            }
            report["preview"] = Value::Object(preview);
        }
        return Ok(report);
    };
    if report["approval"] != approve.as_str()
        || !plan.conflicts.is_empty()
        || truthy(&inv["sensitive"])
        || truthy(&inv["limits"])
    {
        return refuse(
            "Plan changed, conflict, incomplete scan or possible secret. Review a new preview.",
        );
    }
    if planned.is_empty() {
        return Ok(report);
    }
    if args.command == "init" && installed {
        return refuse("Already initialized. Preview promote or upgrade instead.");
    }
    let receipt = receipt_path(args.receipt.as_deref(), target, identity, true)?;
    apply(root, &mut report, &plan.files, &receipt, || {
        validate(&parse_record(root)?, root, &crate::check::inventory(root)?)
    })?;
    let errors = report["errors"].clone();
    report["applied"] = json!(true);
    report["installation"] = json!(if truthy(&errors) {
        "incomplete"
    } else {
        "complete"
    });
    report["release"] = json!("blocked");
    report["next"] = json!(format!(
        "Run status. Review the diff. To undo: jpao rollback {} --receipt {}",
        target.display(),
        report["receipt"].as_str().unwrap_or_default()
    ));
    Ok(report)
}
