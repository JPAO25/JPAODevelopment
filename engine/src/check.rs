//! Discovery and the local baseline. Never import or run the target.
//! A line-for-line port of the reference `check.py`, which stays the project-side checker.
use regex::{Regex, RegexSet, RegexSetBuilder, bytes};
use rustix::fs::{AtFlags, Dir, FileType, Mode, OFlags, Stat};
use rustix::io::Errno;
use serde::Deserialize;
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::io::Read;
use std::os::fd::OwnedFd;
use std::sync::LazyLock;
use std::time::{Duration, Instant};
use time::{Date, OffsetDateTime};

pub const IDS: [&str; 3] = ["lightweight", "standard", "advanced"];
pub const NAMES: [&str; 3] = ["Foundation", "Moderate", "Advanced"];
pub const POLICY: i64 = 1;
pub const MAX_FILE: u64 = 2 * 1024 * 1024;
pub const MAX_BYTES: u64 = 64 * 1024 * 1024;
pub const MAX_FILES: usize = 12000;
pub const DIR_FLAGS: OFlags = OFlags::RDONLY
    .union(OFlags::DIRECTORY)
    .union(OFlags::NOFOLLOW)
    .union(OFlags::CLOEXEC);
pub const RISK_HEADER: &str = "# Risk register\n\n| Risk | Severity | Status | Owner | Due | Mitigation | Proof |\n|---|---|---|---|---|---|---|\n";

/// A refusal carries a message for the user. Anything else is reported generically.
#[derive(Debug)]
pub enum Error {
    Refusal(String),
    Os(Errno),
    Invalid,
}
pub type R<T> = Result<T, Error>;

pub fn refuse<T>(message: &str) -> R<T> {
    Err(Error::Refusal(message.into()))
}
impl From<Errno> for Error {
    fn from(e: Errno) -> Self {
        Error::Os(e)
    }
}
impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        e.raw_os_error()
            .map(|n| Error::Os(Errno::from_raw_os_error(n)))
            .unwrap_or(Error::Invalid)
    }
}
impl From<serde_json::Error> for Error {
    fn from(_: serde_json::Error) -> Self {
        Error::Invalid
    }
}

#[derive(Deserialize)]
struct Config {
    manifests: BTreeMap<String, String>,
    skip: BTreeSet<String>,
    private: String,
    protected: String,
}
struct Patterns {
    config: Config,
    private: bytes::Regex,
    protected: Regex,
    rules: BTreeMap<String, (usize, String)>,
    facts: RegexSet,
    languages: Vec<(String, Regex)>,
}
static PATTERNS: LazyLock<Patterns> = LazyLock::new(|| {
    let config: Config = serde_json::from_str(include_str!("../discovery.json")).unwrap();
    let rules: BTreeMap<String, (usize, String)> =
        serde_json::from_str(include_str!("../rules.json")).unwrap();
    // The same facts in other languages (REQ-005 AC-4), written without accents: `plain` drops them.
    let languages: BTreeMap<String, BTreeMap<String, String>> =
        serde_json::from_str(include_str!("../languages.json")).unwrap();
    Patterns {
        languages: languages
            .into_iter()
            .map(|(fact, by)| {
                let all = by.into_values().collect::<Vec<_>>().join("|");
                let pattern = format!(r"(?i-u)\b(?:{all})\b");
                (fact, Regex::new(&pattern).unwrap())
            })
            .collect(),
        private: bytes::RegexBuilder::new(&config.private)
            .unicode(false)
            .build()
            .unwrap(),
        protected: Regex::new(&config.protected).unwrap(),
        facts: RegexSetBuilder::new(rules.values().map(|(_, p)| p))
            .case_insensitive(true)
            .build()
            .unwrap(),
        rules,
        config,
    }
});

pub fn rules() -> &'static BTreeMap<String, (usize, String)> {
    &PATTERNS.rules
}

pub fn digest(data: &[u8]) -> String {
    Sha256::digest(data)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// Python's `json.dumps(obj, sort_keys=True, indent=2)` plus a newline, byte for byte.
pub fn encode(value: &Value) -> Vec<u8> {
    let mut out = String::new();
    pyjson(value, Some(2), 0, &mut out);
    out.push('\n');
    out.into_bytes()
}

/// Python's `json.dumps(obj, sort_keys=True)`: compact with ", " and ": ".
pub fn compact(value: &Value) -> String {
    let mut out = String::new();
    pyjson(value, None, 0, &mut out);
    out
}

fn pystr(s: &str, out: &mut String) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            ' '..='~' => out.push(c),
            _ => {
                let mut units = [0u16; 2];
                for unit in c.encode_utf16(&mut units) {
                    out.push_str(&format!("\\u{unit:04x}"));
                }
            }
        }
    }
    out.push('"');
}

fn pyjson(value: &Value, indent: Option<usize>, depth: usize, out: &mut String) {
    let newline = |out: &mut String, depth: usize| {
        if let Some(n) = indent {
            out.push('\n');
            out.push_str(&" ".repeat(n * depth));
        }
    };
    let separator = if indent.is_some() { "," } else { ", " };
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&n.to_string()),
        Value::String(s) => pystr(s, out),
        Value::Array(items) if items.is_empty() => out.push_str("[]"),
        Value::Array(items) => {
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push_str(separator);
                }
                newline(out, depth + 1);
                pyjson(item, indent, depth + 1, out);
            }
            newline(out, depth);
            out.push(']');
        }
        Value::Object(map) if map.is_empty() => out.push_str("{}"),
        Value::Object(map) => {
            out.push('{');
            let mut keys: Vec<_> = map.keys().collect();
            keys.sort();
            for (i, key) in keys.into_iter().enumerate() {
                if i > 0 {
                    out.push_str(separator);
                }
                newline(out, depth + 1);
                pystr(key, out);
                out.push_str(": ");
                pyjson(&map[key], indent, depth + 1, out);
            }
            newline(out, depth);
            out.push('}');
        }
    }
}

/// Python `re.I` word matching over ASCII patterns, with the Python 3.11
/// (Unicode 14) word table. Newly assigned letters count as boundaries.
fn python_words(text: &str) -> String {
    static WORD: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"[[\p{L}\p{N}]&&\p{Age:14.0}]").unwrap());
    text.chars()
        .map(|c| match c {
            'İ' | 'ı' => 'i',
            'ſ' => 's',
            'K' => 'k',
            c if c.is_ascii() => c,
            c if WORD.is_match(c.encode_utf8(&mut [0; 4])) => '0',
            _ => '!',
        })
        .collect()
}

/// Text without accents, precomposed or combining, so "médicos" reads the same however it was typed.
fn plain(text: &str) -> String {
    static MARK: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\p{M}").unwrap());
    // "ae" keeps the German for counting (Zählung) apart from the one for payment (Zahlung).
    let text = text
        .replace(['ä', 'Ä'], "ae")
        .replace("a\u{308}", "ae")
        .replace("A\u{308}", "ae");
    let bare: String = text
        .chars()
        .map(|c| match c {
            'à'..='ã' | 'å' | 'À'..='Ã' | 'Å' => 'a',
            'ç' | 'Ç' => 'c',
            'è'..='ë' | 'È'..='Ë' => 'e',
            'ì'..='ï' | 'Ì'..='Ï' => 'i',
            'ñ' | 'Ñ' => 'n',
            'ò'..='ö' | 'Ò'..='Ö' => 'o',
            'ù'..='ü' | 'Ù'..='Ü' => 'u',
            '\u{2019}' => '\'',
            c => c,
        })
        .collect();
    python_words(&MARK.replace_all(&bare, ""))
}

/// The facts in the owner's own description, in any of the languages the engine knows. Project files are read with
/// `facts` alone: there a foreign word is often a name, a link or a translation, and the project's own checker reads
/// only English. No entry says "low risk", so another language can raise the tier but never lowers it or drops a question.
pub fn described(text: &str) -> BTreeSet<String> {
    let other = plain(text);
    let mut out = facts(text);
    out.extend(
        PATTERNS
            .languages
            .iter()
            .filter(|(_, pattern)| pattern.is_match(&other))
            .map(|(fact, _)| fact.clone()),
    );
    out
}

pub fn facts(text: &str) -> BTreeSet<String> {
    let p = &*PATTERNS;
    let matches = p.facts.matches(&python_words(text));
    p.rules
        .keys()
        .enumerate()
        .filter(|(i, _)| matches.matched(*i))
        .map(|(_, k)| k.clone())
        .collect()
}

fn component(part: &str) -> R<()> {
    if part.is_empty() || part == "." || part == ".." || part.contains('\\') {
        return refuse("Unsafe path component");
    }
    Ok(())
}

pub fn open_dir(dir: &OwnedFd, name: &str) -> R<OwnedFd> {
    Ok(rustix::fs::openat(dir, name, DIR_FLAGS, Mode::empty())?)
}

/// Walk each component relative to the pinned target. Never follow project links.
pub fn directory(root: &OwnedFd, path: &str, create: bool) -> R<OwnedFd> {
    let mut fd = rustix::io::dup(root)?;
    if path.is_empty() {
        return Ok(fd);
    }
    for part in path.split('/') {
        component(part)?;
        if create {
            match rustix::fs::mkdirat(&fd, part, Mode::from_raw_mode(0o777)) {
                Ok(()) | Err(Errno::EXIST) => (),
                Err(e) => return Err(e.into()),
            }
        }
        fd = open_dir(&fd, part)?;
    }
    Ok(fd)
}

fn split(path: &str) -> (&str, &str) {
    path.rsplit_once('/').unwrap_or(("", path))
}

/// Read a bounded regular file. `None` when it (or a folder on the way) doesn't exist.
pub fn read_meta(root: &OwnedFd, path: &str, limit: u64) -> R<Option<(Vec<u8>, Stat)>> {
    let (folder, name) = split(path);
    let parent = match directory(root, folder, false) {
        Err(Error::Os(Errno::NOENT)) => return Ok(None),
        other => other?,
    };
    let fd = match rustix::fs::openat(
        &parent,
        name,
        OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC,
        Mode::empty(),
    ) {
        Err(Errno::NOENT) => return Ok(None),
        other => other?,
    };
    let info = rustix::fs::fstat(&fd)?;
    if kind(&info) != FileType::RegularFile || info.st_size as u64 > limit {
        return refuse("Expected a bounded regular file");
    }
    let mut data = vec![];
    std::fs::File::from(fd)
        .take(limit + 1)
        .read_to_end(&mut data)?;
    if data.len() as u64 > limit {
        return refuse("File changed while reading");
    }
    Ok(Some((data, info)))
}

pub fn read(root: &OwnedFd, path: &str) -> R<Option<Vec<u8>>> {
    Ok(read_meta(root, path, MAX_FILE)?.map(|(d, _)| d))
}

fn nonempty(data: Option<Vec<u8>>) -> Option<Vec<u8>> {
    data.filter(|d| !d.is_empty())
}

pub fn revision(root: &OwnedFd) -> R<Option<String>> {
    // Linked worktrees point outside the target. Never follow an untrusted external path.
    let head = match read_meta(root, ".git/HEAD", 1024) {
        Err(Error::Os(Errno::NOTDIR)) => return Ok(None),
        other => other?.map(|(d, _)| d),
    };
    let mut head = head.unwrap_or_default();
    if head.starts_with(b"ref: refs/") {
        let reference = std::str::from_utf8(head[5..].trim_ascii())
            .ok()
            .filter(|s| s.is_ascii())
            .ok_or(Error::Invalid)?
            .to_owned();
        let more = match nonempty(read(root, &format!(".git/{reference}"))?) {
            Some(d) => Some(d),
            None => nonempty(read(root, ".git/packed-refs")?),
        };
        head.extend(more.unwrap_or_default());
    }
    Ok(Some(digest(&head)))
}

/// `st_mode` is 32 bits on Linux and 16 on macOS.
#[allow(clippy::unnecessary_cast)]
pub fn mode(info: &Stat) -> u32 {
    info.st_mode as u32
}
pub fn kind(info: &Stat) -> FileType {
    FileType::from_raw_mode(mode(info) as _)
}

fn decode_ignore(data: &[u8]) -> String {
    data.utf8_chunks().map(|c| c.valid()).collect()
}

/// Scope signals to the nearest enclosing manifest. Never retain file contents.
pub fn inventory(root: &OwnedFd) -> R<Value> {
    let p = &*PATTERNS;
    let mut hashes = Map::new();
    let mut signals: Vec<(String, BTreeSet<String>)> = vec![];
    let mut stacks: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    let mut limits = BTreeSet::new();
    let mut sensitive = vec![];
    let deadline = Instant::now() + Duration::from_secs(10);
    let (mut count, mut total) = (0usize, 0u64);
    let mut todo = vec![String::new()];
    while let Some(folder) = todo.pop() {
        let here = directory(root, &folder, false)?;
        let mut names = vec![];
        for entry in Dir::read_from(&here)? {
            let entry = entry?;
            let raw = entry.file_name().to_bytes();
            if raw == b"." || raw == b".." {
                continue;
            }
            count += 1;
            if count > MAX_FILES || Instant::now() > deadline {
                return refuse(
                    "Discovery incomplete (time or entry limit). Narrow the target and retry.",
                );
            }
            let name = std::str::from_utf8(raw)
                .map_err(|_| Error::Refusal("Unsupported file name encoding".into()))?;
            if !p.config.skip.contains(name) {
                names.push(name.to_owned());
            }
        }
        names.sort();
        for name in names {
            if Instant::now() > deadline {
                return refuse("Discovery incomplete (time limit)");
            }
            let path = if folder.is_empty() {
                name.clone()
            } else {
                format!("{folder}/{name}")
            };
            let info = rustix::fs::statat(&here, name.as_str(), AtFlags::SYMLINK_NOFOLLOW)?;
            if p.private.is_match(name.as_bytes()) {
                sensitive.push("Possible secret in name (path withheld)");
                continue;
            }
            if kind(&info) == FileType::Directory {
                if path.matches('/').count() >= 24 {
                    return refuse("Discovery incomplete (depth limit)");
                }
                todo.push(path);
                continue;
            }
            if kind(&info) != FileType::RegularFile || info.st_size as u64 > MAX_FILE {
                limits.insert("Unscanned links, special files or files over 2 MiB");
                let ns = info.st_mtime as i64 * 1_000_000_000 + info.st_mtime_nsec as i64;
                hashes.insert(path, json!([mode(&info), info.st_size, ns]));
                continue;
            }
            total += info.st_size as u64;
            if total > MAX_BYTES {
                return refuse("Discovery incomplete (64 MiB limit). Narrow the target.");
            }
            let Some(data) = read(root, &path)? else {
                return refuse("Target changed during discovery");
            };
            hashes.insert(path.clone(), json!([mode(&info), digest(&data)]));
            if p.private.is_match(&data)
                || p.private.is_match(path.as_bytes())
                || (p.protected.is_match(&name) && !data.trim_ascii().is_empty())
            {
                sensitive.push("Possible secret (path withheld)");
                continue;
            }
            if path.starts_with(".playbook/")
                || path.starts_with(".github/")
                || matches!(
                    path.as_str(),
                    ".playbook.json" | "AGENTS.md" | "SECURITY.md"
                )
            {
                continue;
            }
            let manifest = p.config.manifests.get(&name);
            if manifest.is_some() || name.ends_with(".csproj") {
                let scope = if folder.is_empty() { "." } else { &folder };
                stacks
                    .entry(scope.into())
                    .or_default()
                    .insert(manifest.cloned().unwrap_or_else(|| "dotnet".into()));
            }
            let lower = name.to_lowercase();
            let readme = matches!(lower.as_str(), "readme.md" | "readme" | "readme.rst");
            if readme && !folder.is_empty() {
                stacks.entry(folder.clone()).or_default();
            }
            let mut flags = BTreeSet::new();
            if manifest.is_some() || readme || lower == "openapi.json" {
                flags.extend(facts(&decode_ignore(&data[..data.len().min(65536)])));
                if data.len() > 65536 {
                    limits.insert("Evidence file truncated at 64 KiB");
                }
            }
            if name.ends_with(".sql") || format!("/{path}").contains("/migrations/") {
                flags.insert("database".into());
            }
            if matches!(
                name.as_str(),
                "Dockerfile" | "wrangler.toml" | "vercel.json"
            ) || name.ends_with(".tf")
            {
                flags.insert("deploy".into());
            }
            if !flags.is_empty() {
                signals.push((path, flags));
            }
        }
    }
    // Python dict order: sorted manifests, then the root, then scopes found by signals.
    let mut components = Map::new();
    for (scope, names) in stacks {
        components.insert(scope, json!({"stacks": names, "observed": {}}));
    }
    let blank = || json!({"stacks": [], "observed": {}});
    if components.is_empty()
        || hashes.keys().any(|p| {
            !p.contains('/') && !p.starts_with('.') && p != "AGENTS.md" && p != "SECURITY.md"
        })
    {
        components.entry(".").or_insert_with(blank);
    }
    signals.sort();
    for (path, flags) in signals {
        let mut parent = split(&path).0.to_owned();
        while !parent.is_empty() && !components.contains_key(&parent) {
            parent = split(&parent).0.to_owned();
        }
        let scope = if parent.is_empty() {
            ".".into()
        } else {
            parent
        };
        let entry = components.entry(scope).or_insert_with(blank);
        let observed = entry["observed"].as_object_mut().ok_or(Error::Invalid)?;
        for flag in flags {
            observed.entry(flag).or_insert_with(|| json!(path));
        }
    }
    let head = revision(root)?;
    if Instant::now() > deadline {
        return refuse("Discovery incomplete (time limit)");
    }
    if head.is_none() {
        limits.insert("Linked worktree revision unknown. Use a standalone checkout.");
    }
    sensitive.sort();
    Ok(json!({
        "snapshot": digest(&encode(&Value::Object(hashes))),
        "revision": head,
        "components": components,
        "entries": count,
        "bytesRead": total,
        "limits": limits,
        "sensitive": sensitive,
    }))
}

/// Python truthiness for JSON values.
pub fn truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64() != Some(0.0),
        Value::String(s) => !s.is_empty(),
        Value::Array(a) => !a.is_empty(),
        Value::Object(o) => !o.is_empty(),
    }
}

pub fn strings(value: &Value) -> R<BTreeSet<String>> {
    value
        .as_array()
        .ok_or(Error::Invalid)?
        .iter()
        .map(|v| v.as_str().map(str::to_owned).ok_or(Error::Invalid))
        .collect()
}

pub fn assess(inv: &Value, declared: &BTreeSet<String>) -> R<Value> {
    let rules = rules();
    let observed: BTreeSet<String> = inv["components"]
        .as_object()
        .ok_or(Error::Invalid)?
        .values()
        .flat_map(|c| c["observed"].as_object().into_iter().flatten())
        .map(|(k, _)| k.clone())
        .collect();
    let flags: BTreeSet<String> = declared.union(&observed).cloned().collect();
    if !flags.iter().all(|f| rules.contains_key(f)) {
        return refuse("Unknown fact. Use a supported capability.");
    }
    let level = flags.iter().map(|f| rules[f].0).max().unwrap_or(0);
    let mut questions = vec![];
    if level == 0 && !flags.contains("low-risk") {
        questions.push("Who uses this, and what could a failure expose or change?");
    }
    if flags.contains("low-risk")
        && level > 0
        && !declared
            .iter()
            .any(|f| f != "low-risk" && rules[f].0 == level)
    {
        questions.push("Is the higher-risk capability live, planned, or only an example?");
    }
    let mut reasons: Vec<&String> = flags.iter().filter(|f| rules[*f].0 == level).collect();
    let unknown = "purpose unknown".to_owned();
    if reasons.is_empty() {
        reasons.push(&unknown);
    }
    let confidence = if !questions.is_empty() || !inv["limits"].as_array().is_none_or(Vec::is_empty)
    {
        "low"
    } else if !declared.is_empty() {
        "high"
    } else {
        "medium"
    };
    let mut out = inv.clone();
    let o = out.as_object_mut().ok_or(Error::Invalid)?;
    o.insert("recommended".into(), json!(NAMES[level]));
    o.insert("reasons".into(), json!(reasons));
    o.insert("confidence".into(), json!(confidence));
    o.insert("questions".into(), json!(questions));
    o.insert("declared".into(), json!(declared));
    Ok(out)
}

/// Python 3.11 `date.fromisoformat` for the YYYY-MM-DD form the templates use.
pub fn date(s: &str) -> Option<Date> {
    let b = s.as_bytes();
    if !s.is_ascii() || s.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    if !b
        .iter()
        .enumerate()
        .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
    {
        return None;
    }
    let year: i32 = s[..4].parse().ok()?;
    if year < 1 {
        return None;
    }
    Date::from_calendar_date(
        year,
        s[5..7].parse::<u8>().ok()?.try_into().ok()?,
        s[8..].parse().ok()?,
    )
    .ok()
}

pub fn today() -> Date {
    OffsetDateTime::now_utc().date()
}

fn risks(root: &OwnedFd, required: bool) -> R<Vec<String>> {
    let raw = read(root, ".playbook/risk.md")?;
    if raw.is_none() && !required {
        return Ok(vec![]);
    }
    let invalid = || {
        Ok(vec![
            "Missing or malformed risk register. Review every entry.".into(),
        ])
    };
    let Some(raw) = raw else { return invalid() };
    let Some(rows) = raw.strip_prefix(RISK_HEADER.as_bytes()) else {
        return invalid();
    };
    let text = std::str::from_utf8(rows).map_err(|_| Error::Invalid)?;
    // Python str.splitlines and str.strip, including the separators below.
    let space = |c: char| c.is_whitespace() || ('\x1c'..='\x1f').contains(&c);
    for line in text.split([
        '\n', '\r', '\x0b', '\x0c', '\x1c', '\x1d', '\x1e', '\u{85}', '\u{2028}', '\u{2029}',
    ]) {
        if line.trim_matches(space).is_empty() {
            continue;
        }
        let parts: Vec<&str> = line.split('|').map(|s| s.trim_matches(space)).collect();
        if parts.len() != 9 || !parts[0].is_empty() || !parts[8].is_empty() {
            return invalid();
        }
        if parts[1..8].iter().any(|s| s.is_empty())
            || !matches!(parts[2], "Critical" | "High" | "Medium" | "Low")
            || !matches!(parts[3], "Open" | "Closed")
            || date(parts[5]).is_none()
        {
            return invalid();
        }
        if matches!(parts[2], "Critical" | "High") && parts[3] != "Closed" {
            return Ok(vec![
                "Resolve open Critical or High findings before release.".into(),
            ]);
        }
    }
    Ok(vec![])
}

pub fn level_of(id: &str) -> R<usize> {
    IDS.iter().position(|i| *i == id).ok_or(Error::Invalid)
}

pub fn validate(record: &Value, root: &OwnedFd, inv: &Value) -> R<Vec<String>> {
    let mut errors: Vec<String> = strings(&inv["limits"])?.into_iter().collect();
    if !inv["sensitive"].as_array().is_none_or(Vec::is_empty) {
        errors.push("Potential secrets detected. Inspect locally before committing.".into());
    }
    if record.get("pending").is_some_and(truthy) {
        errors.push("Resolve pending upgrade".into());
    }
    let profile = record["profile"].as_str().unwrap_or_default();
    if record["values"]["PORTABLE"] != "1" || !IDS.contains(&profile) {
        return refuse("Expected portable format 1. Use the original adapter for legacy records.");
    }
    errors.extend(risks(root, level_of(profile)? >= 1)?);
    let today = today();
    for item in record
        .get("exceptions")
        .map(|e| e.as_array().ok_or(Error::Invalid))
        .transpose()?
        .into_iter()
        .flatten()
    {
        let expires = item["expires"]
            .as_str()
            .and_then(date)
            .ok_or(Error::Invalid)?;
        if expires < today {
            errors.push("Expired exception".into());
        }
    }
    let files = record["files"].as_object().ok_or(Error::Invalid)?;
    let mut required = vec![
        ".playbook/check.py",
        ".playbook/assessment.json",
        ".playbook/controls.md",
    ];
    if record["adapters"]["ci"] == "github-actions" {
        required.push(".github/workflows/playbook.yml");
    }
    for path in required {
        if files.get(path).is_none_or(|f| f["mode"] != "sync") {
            errors.push(format!("Missing required control {path}"));
        }
    }
    for (path, spec) in files {
        if spec["mode"] == "sync" {
            for name in [path.clone(), format!(".playbook/base/{path}")] {
                let data = read(root, &name)?;
                if data.is_none_or(|d| Some(digest(&d).as_str()) != spec["base"].as_str()) {
                    errors.push("Missing or edited control. Inspect the manifest locally.".into());
                }
            }
        }
    }
    let assessment: Value =
        serde_json::from_slice(&read(root, ".playbook/assessment.json")?.ok_or(Error::Invalid)?)?;
    let current = assess(inv, &strings(&assessment["declared"])?)?;
    if assessment["policy"] != POLICY {
        errors.push("Unsupported assessment format".into());
    }
    let recommended = NAMES
        .iter()
        .position(|n| current["recommended"] == *n)
        .ok_or(Error::Invalid)?;
    if recommended > level_of(profile)? {
        errors.push("New risk requires a promotion preview".into());
    }
    Ok(errors)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn python_json() {
        let v = json!({"b": [1, {"x": []}], "a": "é\u{1F600}\n\u{7f}", "c": {}});
        assert_eq!(
            String::from_utf8(encode(&v)).unwrap(),
            "{\n  \"a\": \"\\u00e9\\ud83d\\ude00\\n\\u007f\",\n  \"b\": [\n    1,\n    {\n      \"x\": []\n    }\n  ],\n  \"c\": {}\n}\n"
        );
        assert_eq!(
            compact(&json!({"b": [1, 2], "a": null})),
            r#"{"a": null, "b": [1, 2]}"#
        );
    }

    #[test]
    fn words() {
        assert!(facts("PAYMENTS").contains("money"));
        assert!(facts("signed-in users").contains("accounts"));
        assert!(!facts("accountsé").contains("accounts"));
        assert!(facts("İnternal LOGIN").contains("accounts"));
        // Accents, combining accents, capitals and both apostrophes read the same.
        for text in ["datos médicos", "datos me\u{301}dicos", "DATOS MÉDICOS"] {
            assert!(described(text).contains("health"), "{text}");
        }
        assert!(described("déplace de l’argent").contains("money"));
        assert!(
            facts("datos médicos").is_empty(),
            "project files are read in English only"
        );
        for text in ["impagosable", "Erzählung", "Aufza\u{308}hlung"] {
            assert!(!described(text).contains("money"), "{text}");
        }
        // Every fact named in another language is one the rules know.
        for (fact, _) in &PATTERNS.languages {
            assert!(rules().contains_key(fact) && fact != "low-risk", "{fact}");
        }
    }

    #[test]
    fn dates() {
        assert!(date("2030-02-01").is_some());
        for bad in ["2030-2-01", "2027-02-31", "0000-01-01", "２０３０-02-01"] {
            assert!(date(bad).is_none(), "{bad}");
        }
    }
}
