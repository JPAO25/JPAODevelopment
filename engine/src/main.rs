//! Isolated assessment slice. No filesystem discovery, credentials or mutation APIs.
#![forbid(unsafe_code)]

use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Read};

const TIERS: [&str; 3] = ["Foundation", "Moderate", "Advanced"];
const MAX_REQUEST: u64 = 65536;
type Rules = BTreeMap<String, (usize, String)>;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    schema: u8,
    policy: u8,
    description: String,
    declared: BTreeSet<String>,
    observed: BTreeSet<String>,
    incomplete: bool,
    current: Option<String>,
    requested: Option<String>,
}

#[derive(Debug, Serialize)]
struct Assessment {
    schema: u8,
    policy: u8,
    preview_only: bool,
    declared: BTreeSet<String>,
    recommended: &'static str,
    selected: &'static str,
    reasons: Vec<String>,
    questions: Vec<&'static str>,
    confidence: &'static str,
}

fn level(tier: &str) -> Result<usize, &'static str> {
    TIERS.iter().position(|t| *t == tier).ok_or("unknown tier")
}

fn assess(mut req: Request, rules: &Rules) -> Result<Assessment, &'static str> {
    if (req.schema, req.policy) != (1, 1) {
        return Err("unsupported version");
    }
    // Python re.I and Rust disagree about some Unicode boundaries and folds.
    // Never issue a potentially lower tier while that parity gate is open.
    if !req.description.is_ascii() {
        return Err("unicode description requires reference engine");
    }
    for (name, (_, pattern)) in rules {
        if RegexBuilder::new(pattern)
            .case_insensitive(true)
            .build()
            .map_err(|_| "invalid policy")?
            .is_match(&req.description)
        {
            req.declared.insert(name.clone());
        }
    }
    let mut risk = 0;
    let mut reasons = Vec::new();
    for fact in req.declared.union(&req.observed) {
        let (n, _) = rules.get(fact).ok_or("unknown capability")?;
        if *n > risk {
            risk = *n;
            reasons.clear();
        }
        if *n == risk {
            reasons.push(fact.clone());
        }
    }
    if reasons.is_empty() {
        reasons.push("purpose unknown".into());
    }
    let mut questions = vec![];
    let low_risk = req.declared.contains("low-risk") || req.observed.contains("low-risk");
    if risk == 0 && !low_risk {
        questions.push("Who uses this, and what could a failure expose or change?");
    } else if risk > 0 && low_risk && !reasons.iter().any(|r| req.declared.contains(r)) {
        questions.push("Is the higher-risk capability live, planned, or only an example?");
    }
    let minimum = risk.max(req.current.as_deref().map(level).transpose()?.unwrap_or(0));
    let selected = req
        .requested
        .as_deref()
        .map(level)
        .transpose()?
        .unwrap_or(minimum);
    if selected < minimum {
        return Err("below minimum");
    }
    let confidence = if req.incomplete || !questions.is_empty() {
        "low"
    } else if req.declared.is_empty() {
        "medium"
    } else {
        "high"
    };
    Ok(Assessment {
        schema: 1,
        policy: 1,
        preview_only: true,
        declared: req.declared,
        recommended: TIERS[risk],
        selected: TIERS[selected],
        reasons,
        questions,
        confidence,
    })
}

fn run() -> Result<Assessment, &'static str> {
    if std::env::args_os().len() != 1 {
        return Err("no arguments supported");
    }
    let mut input = vec![];
    io::stdin()
        .lock()
        .take(MAX_REQUEST + 1)
        .read_to_end(&mut input)
        .map_err(|_| "read failed")?;
    if input.len() as u64 > MAX_REQUEST {
        return Err("request too large");
    }
    if input.iter().find(|b| !b.is_ascii_whitespace()) != Some(&b'{') {
        return Err("expected object");
    }
    let request = serde_json::from_slice(&input).map_err(|_| "invalid request")?;
    let rules: Rules =
        serde_json::from_str(include_str!("../rules.json")).map_err(|_| "invalid policy")?;
    if rules.values().any(|(n, _)| *n >= TIERS.len()) {
        return Err("invalid policy");
    }
    assess(request, &rules)
}

fn main() -> std::process::ExitCode {
    let (output, code) = match run() {
        Ok(result) => (serde_json::json!(result), 0),
        Err(error) => (
            serde_json::json!({"schema":1,"error":error,"preview_only":true}),
            2,
        ),
    };
    if serde_json::to_writer(io::stdout().lock(), &output).is_err() {
        return 1.into();
    }
    code.into()
}
