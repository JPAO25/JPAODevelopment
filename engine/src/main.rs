//! Offline by default. Only the explicit owner-drill build has a host command.
#![forbid(unsafe_code)]

mod discovery;
use regex::{Regex, RegexSet, RegexSetBuilder};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Read};
use std::sync::LazyLock;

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

struct Policy {
    rules: Rules,
    patterns: RegexSet,
}
impl Policy {
    fn load() -> Result<Self, &'static str> {
        let rules: Rules =
            serde_json::from_str(include_str!("../rules.json")).map_err(|_| "invalid policy")?;
        if rules.values().any(|(n, _)| *n >= TIERS.len()) {
            return Err("invalid policy");
        }
        let patterns = RegexSetBuilder::new(rules.values().map(|(_, p)| p))
            .case_insensitive(true)
            .build()
            .map_err(|_| "invalid policy")?;
        Ok(Self { rules, patterns })
    }

    fn facts(&self, text: &str) -> BTreeSet<String> {
        let matches = self.patterns.matches(&python_words(text));
        self.rules
            .keys()
            .enumerate()
            .filter(|(i, _)| matches.matched(*i))
            .map(|(_, k)| k.clone())
            .collect()
    }
}

// Policy keywords are ASCII. Python re.I adds four case equivalents and
// pins the oldest supported Python word table (3.11, Unicode 14).
// This treats newly assigned letters as boundaries conservatively. Python
// defines word characters as letters, numbers and underscore, excluding marks.
fn python_words(text: &str) -> String {
    static WORD: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"[[\p{L}\p{N}]&&\p{Age:14.0}]").unwrap());
    text.chars()
        .map(|c| match c {
            'İ' | 'ı' => 'i',
            'ſ' => 's',
            'K' => 'k',
            c if c.is_ascii() => c,
            c if WORD.is_match(c.encode_utf8(&mut [0; 4])) => '0',
            _ => '!',
        })
        .collect()
}

fn assess(mut req: Request, policy: &Policy) -> Result<Assessment, &'static str> {
    if (req.schema, req.policy) != (1, 1) {
        return Err("unsupported version");
    }
    req.declared.extend(policy.facts(&req.description));
    let rules = &policy.rules;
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

fn run() -> Result<serde_json::Value, &'static str> {
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    let target = match args.as_slice() {
        [] => None,
        [command, path] => Some((
            command.to_str().ok_or("invalid command")?,
            std::path::Path::new(path),
        )),
        _ => return Err("expected command and absolute directory"),
    };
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
    let policy = Policy::load()?;
    if let Some((action, root)) = target {
        return discovery::discover(action, root, &input, &policy);
    }
    let request = serde_json::from_slice(&input).map_err(|_| "invalid request")?;
    Ok(serde_json::json!(assess(request, &policy)?))
}

fn main() -> std::process::ExitCode {
    #[cfg(all(feature = "owner-drill", not(test)))]
    if std::env::args_os().nth(1).is_some_and(|v| v == "drill") {
        return discovery::drill();
    }
    let (output, code) = match run() {
        Ok(result) => {
            let failed = result["action"] == "check"
                && result["errors"].as_array().is_some_and(|e| !e.is_empty());
            (result, u8::from(failed))
        }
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
