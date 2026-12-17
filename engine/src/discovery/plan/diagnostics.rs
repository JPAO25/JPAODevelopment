//! Local checks only. No external proof, release decision or owner evidence.
use super::*;
use time::{Date, OffsetDateTime};

fn date(s: &str) -> Option<Date> {
    if !s.is_ascii() || s.len() != 10 || s.as_bytes()[4] != b'-' || s.as_bytes()[7] != b'-' {
        return None;
    }
    let year = s[..4].parse().ok()?;
    if year < 1
        || !s
            .bytes()
            .enumerate()
            .all(|(i, b)| i == 4 || i == 7 || b.is_ascii_digit())
    {
        return None;
    }
    Date::from_calendar_date(
        year,
        s[5..7].parse::<u8>().ok()?.try_into().ok()?,
        s[8..].parse().ok()?,
    )
    .ok()
}

fn risk_error(data: &[u8], header: &str) -> Option<&'static str> {
    let invalid = Some("Missing or malformed risk register. Review every entry.");
    let Ok(text) = std::str::from_utf8(data) else {
        return invalid;
    };
    let Some(rows) = text.strip_prefix(header) else {
        return invalid;
    };
    // Python str.strip also treats the ASCII unit separator as whitespace.
    let space = |c: char| c.is_whitespace() || c == '\x1f';
    for row in rows
        .split([
            '\n', '\r', '\x0b', '\x0c', '\x1c', '\x1d', '\x1e', '\u{85}', '\u{2028}', '\u{2029}',
        ])
        .filter(|s| !s.trim_matches(space).is_empty())
    {
        let parts: Vec<_> = row
            .split('|')
            .take(10)
            .map(|s| s.trim_matches(space))
            .collect();
        if parts.len() != 9
            || !parts[0].is_empty()
            || !parts[8].is_empty()
            || parts[1..8].iter().any(|s| s.is_empty())
            || !matches!(parts[2], "Critical" | "High" | "Medium" | "Low")
            || !matches!(parts[3], "Open" | "Closed")
            || date(parts[5]).is_none()
        {
            return invalid;
        }
        if matches!(parts[2], "Critical" | "High") && parts[3] == "Open" {
            return Some("Resolve open Critical or High findings before release.");
        }
    }
    None
}

impl Files {
    fn validate(&self, inv: &Inventory, a: &Assessment, record: &Value) -> Result<Vec<String>> {
        let Some(current) = inv.current else {
            return Ok(vec!["Initialize first".into()]);
        };
        let mut errors: Vec<String> = inv.limits.iter().map(|s| s.to_string()).collect();
        if !inv.sensitive.is_empty() {
            errors.push("Potential secrets detected. Inspect locally before committing.".into())
        }
        if current != "Foundation" || self.risk.is_some() {
            let (_, header) = self
                .catalog
                .seeds
                .iter()
                .find(|(p, _)| p == RISK)
                .ok_or(INVALID)?;
            if let Some(problem) = risk_error(self.risk.as_deref().unwrap_or_default(), header) {
                errors.push(problem.into())
            }
        }
        let today = OffsetDateTime::now_utc().date();
        for exception in record["exceptions"].as_array().ok_or(BAD_RECORD)? {
            if exception["expires"]
                .as_str()
                .and_then(date)
                .ok_or(BAD_RECORD)?
                < today
            {
                errors.push("Expired exception".into())
            }
        }
        let files = record["files"].as_object().ok_or(BAD_RECORD)?;
        for path in [CHECK, ASSESSMENT, CONTROLS, WORKFLOW] {
            if path == WORKFLOW && record["adapters"]["ci"] != "github-actions" {
                continue;
            }
            if files.get(path).is_none_or(|f| f["mode"] != "sync") {
                errors.push(format!("Missing required control {path}"))
            }
        }
        for (path, spec) in files {
            if spec["mode"] == "sync" {
                for key in [path.as_str(), &format!("{BASE}{path}")] {
                    if self.hash(key) != spec["base"].as_str() {
                        errors.push(
                            "Missing or edited control. Inspect the manifest locally.".into(),
                        );
                    }
                }
            }
        }
        if level(a.recommended)? > level(current)? {
            errors.push("New risk requires a promotion preview".into());
        }
        Ok(errors)
    }

    pub(super) fn diagnostics(
        &self,
        inv: &Inventory,
        a: &Assessment,
        record: &Value,
        out: &mut Value,
    ) -> Result<()> {
        let diagnostic = matches!(out["action"].as_str(), Some("check" | "doctor" | "status"));
        let mut errors = vec![];
        if diagnostic {
            errors = self.validate(inv, a, record)?;
            if out["changes"] != json!([]) || out["conflicts"] != json!([]) {
                errors.push(
                    "Review missing, changed or conflicting controls with an upgrade preview"
                        .into(),
                );
            }
            let blocked =
                !errors.is_empty() || !a.questions.is_empty() || record["exceptions"] != json!([]);
            out["installation"] = json!(if errors.is_empty() {
                "complete"
            } else {
                "incomplete"
            });
            out["release"] = json!(if blocked { "blocked" } else { "pending_review" });
            out["errors"] = json!(errors);
            out["next"] = json!("Resolve failed or unverified controls before release.");
        }
        // Python sorts explicit component roots, then appends the implicit root.
        let mut scopes: Vec<&str> = inv.roots.iter().map(String::as_str).collect();
        if inv.components.contains_key(".") && !inv.roots.contains(".") {
            scopes.push(".")
        }
        let tier = level(a.selected)?;
        let mut controls = vec![];
        let mut obligations = vec![];
        let mut deferred = vec![];
        let mut budget = 8_000_000usize;
        for (id, minimum, capability, instruction) in &self.catalog.gates {
            if tier < *minimum {
                continue;
            }
            let cap = capability.as_str();
            let repo = matches!(cap, "always" | "host");
            let targets: &[&str] = if repo { &["@repo"] } else { &scopes };
            for &scope in targets {
                budget = budget
                    .checked_sub(scope.len() + 512)
                    .ok_or("control report too large")?;
                let mut state = "unverified";
                let mut source = "missing";
                let mut next = instruction.clone();
                if !repo {
                    let component = &inv.components[scope];
                    let known = |fact: &str| {
                        a.declared.contains(fact) || component.observed.contains_key(fact)
                    };
                    let applicable = known(cap)
                        || (cap == "database" && known("production-db"))
                        || (cap == "component" && !component.stacks.is_empty());
                    if !applicable {
                        state = "deferred";
                        next = format!("Confirm applicability. {instruction}");
                    }
                }
                match id.as_str() {
                    "one-check" => {
                        source = "computed";
                        state = if errors.is_empty() {
                            "verified"
                        } else {
                            "failed"
                        };
                    }
                    "owner-release" => source = "separate-decision",
                    "secret-scan" => source = "independent-scanner",
                    _ => (),
                }
                if diagnostic {
                    controls.push(json!({"id":id,"scope":scope,"state":state,"next":next,"source":source,"evidence":null}));
                } else if state == "deferred" {
                    deferred.push(format!("{scope}/{id}"))
                } else {
                    obligations.push(format!("{scope}/{id}"))
                }
            }
        }
        if diagnostic {
            out["controls"] = Value::Array(controls)
        } else {
            out["obligations"] = json!(obligations);
            out["deferred"] = json!(deferred);
        }
        Ok(())
    }
}
