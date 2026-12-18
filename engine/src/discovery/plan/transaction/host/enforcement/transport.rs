//! GitHub REST adapter. Compiled only for tests. No ambient credentials.
use super::*;
use base64::{Engine as _, engine::general_purpose::STANDARD};
use std::time::Duration;
#[cfg(feature = "owner-drill")]
mod command;
mod strict;
#[cfg(test)]
mod tests;
#[cfg(all(feature = "owner-drill", not(test)))]
pub(crate) use command::drill;

const ORIGIN: &str = "https://api.github.com";
const INVALID: &str = "unverified GitHub response";
const MAX: u64 = 2_000_000;

struct Reply {
    status: u16,
    body: Box<dyn Read>,
}
// The operator must independently verify token issuance. A signature
// binds that evidence to this drill but cannot narrow a GitHub token.
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Permit {
    repo: String,
    repository_id: u64,
    token_sha256: String,
    single_repository: bool,
    change_freeze: bool,
    disposable: bool,
    issued: u64,
    expires: u64,
}
impl Permit {
    fn check(&self, at: u64) -> Result<()> {
        if !self.disposable
            || !self.change_freeze
            || !self.single_repository
            || self.repository_id == 0
            || self.issued > at
            || at >= self.expires
            || self.expires - self.issued > 900
        {
            return Err(DENIED);
        }
        Ok(())
    }
}
trait Wire {
    fn check_owner(&self, key: &PublicKey) -> Result<()>;
    fn scope(&self) -> Option<(&str, u64)>;
    fn send(&mut self, url: &str, payload: Option<Vec<u8>>) -> Result<Reply>;
}
struct Https {
    agent: ureq::Agent,
    token: String,
    permit: Permit,
    signer: PublicKey,
}
impl Https {
    fn new(r: &Runner, token: String, proof: &Proof) -> Result<Self> {
        let _lock = r.lock()?;
        let permit: Permit = proof.verify(&r.key, "jpao-drill")?;
        permit.check(now()?)?;
        if permit.token_sha256 != digest(token.as_bytes()) {
            return Err(DENIED);
        }
        if token.is_empty()
            || token.len() > 1024
            || !token
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_')
        {
            return Err(DENIED);
        }
        let agent = ureq::Agent::config_builder()
            .https_only(true)
            .proxy(None)
            .max_redirects(0)
            .http_status_as_error(false)
            .max_idle_connections(0)
            .max_response_header_size(32768)
            .timeout_global(Some(Duration::from_secs(5)))
            .build()
            .into();
        Ok(Self {
            agent,
            token,
            permit,
            signer: r.key.clone(),
        })
    }
}
impl Wire for Https {
    fn check_owner(&self, key: &PublicKey) -> Result<()> {
        if key.key_data() != self.signer.key_data() {
            return Err(DENIED);
        }
        self.permit.check(now()?)
    }
    fn scope(&self) -> Option<(&str, u64)> {
        Some((&self.permit.repo, self.permit.repository_id))
    }
    fn send(&mut self, url: &str, payload: Option<Vec<u8>>) -> Result<Reply> {
        self.permit.check(now()?)?;
        let base = format!("{ORIGIN}/repos/{}", self.permit.repo);
        if !url.starts_with("https://api.github.com/repos/")
            || !(url == base || url.starts_with(&format!("{base}/")))
        {
            return Err(DENIED);
        }
        let mut builder = ureq::http::Request::builder()
            .uri(url)
            .header("User-Agent", "JPAO-Playbook-verifier")
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28");
        let mut auth = ureq::http::HeaderValue::from_str(&format!("Bearer {}", self.token))
            .map_err(|_| DENIED)?;
        auth.set_sensitive(true);
        builder = builder.header("Authorization", auth);
        let req = match payload {
            Some(data) => builder
                .method("POST")
                .header("Content-Type", "application/json")
                .body(data),
            None => builder.method("GET").body(Vec::new()),
        }
        .map_err(|_| DENIED)?;
        if cfg!(test) {
            return Err(DENIED);
        }
        let response = self.agent.run(req).map_err(|_| INVALID)?;
        let headers = response.headers();
        let media = headers
            .get("content-type")
            .and_then(|h| h.to_str().ok())
            .unwrap_or("")
            .split(';')
            .next()
            .unwrap_or("");
        if !media.eq_ignore_ascii_case("application/json")
            || headers.contains_key("content-encoding")
            || headers.contains_key("link")
            || headers.get_all("content-type").iter().count() != 1
        {
            return Err(INVALID);
        }
        Ok(Reply {
            status: response.status().as_u16(),
            body: Box::new(response.into_body().into_reader()),
        })
    }
}

struct Github<'a, W> {
    repo: &'a str,
    owner: &'a PublicKey,
    vault: OwnedFd,
    target: Value,
    day: String,
    wire: W,
    remaining: usize,
    posted: bool,
}
impl<'a, W: Wire> Github<'a, W> {
    fn authorized(r: &'a Runner, repo: &'a str, proof: &Proof, wire: W) -> Result<Self> {
        let lock = r.lock()?;
        wire.check_owner(&r.key)?;
        let grant: Supplier = proof.verify(&r.key, "jpao-supplier")?;
        if wire.scope().is_some_and(|(name, _)| name != repo)
            || grant.origin != ORIGIN
            || grant.repo != repo
            || grant.date != OffsetDateTime::now_utc().date().to_string()
            || !regex::Regex::new(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,38}/[A-Za-z0-9_.-]{1,100}$")
                .unwrap()
                .is_match(repo)
            || matches!(repo.split_once('/').map(|x| x.1), Some("." | ".."))
        {
            return Err(DENIED);
        }
        Ok(Self {
            repo,
            owner: &r.key,
            target: lock.scope.clone(),
            vault: rustix::io::fcntl_dupfd_cloexec(&lock.vault, 3).map_err(|_| DENIED)?,
            day: grant.date,
            wire,
            remaining: 20,
            posted: false,
        })
    }
    fn exchange(&mut self, suffix: &str, payload: Option<Vec<u8>>) -> Result<Value> {
        if self.day != OffsetDateTime::now_utc().date().to_string() || self.remaining == 0 {
            return Err(DENIED);
        }
        if metadata(&self.vault, "STOP")?.is_some() {
            return Err(DENIED);
        }
        self.remaining -= 1;
        let status = if payload.is_some() { 201 } else { 200 };
        let reply = self
            .wire
            .send(&format!("{ORIGIN}/repos/{}{suffix}", self.repo), payload)?;
        if reply.status != status {
            return Err(INVALID);
        }
        let mut data = Vec::new();
        reply
            .body
            .take(MAX + 1)
            .read_to_end(&mut data)
            .map_err(|_| INVALID)?;
        if data.len() as u64 > MAX {
            return Err(INVALID);
        }
        let value = strict::decode(&data)?;
        if suffix.is_empty() && self.wire.scope().is_some_and(|(_, id)| value["id"] != id) {
            return Err(DENIED);
        }
        Ok(value)
    }
    fn file(&mut self, name: &str, sha: &str) -> Result<String> {
        let v = self.exchange(&format!("/contents/{name}?ref={sha}"), None)?;
        if v["type"] != "file" || v["path"] != name || v["encoding"] != "base64" {
            return Err(INVALID);
        }
        let text = v["content"]
            .as_str()
            .ok_or(INVALID)?
            .replace(['\r', '\n'], "");
        let bytes = STANDARD.decode(text).map_err(|_| INVALID)?;
        if v["size"].as_u64() != Some(bytes.len() as u64) {
            return Err(INVALID);
        }
        String::from_utf8(bytes).map_err(|_| INVALID)
    }
}
fn number(value: &Value) -> Result<u64> {
    value.as_u64().filter(|x| *x > 0).ok_or(INVALID)
}
impl<W: Wire> Host for Github<'_, W> {
    fn get(&mut self, path: &str) -> Result<Value> {
        let suffix = path
            .strip_prefix(&format!("/repos/{}", self.repo))
            .ok_or(DENIED)?;
        if !suffix.is_empty()
            && (!regex::Regex::new(
                r"^/(?:rulesets/[1-9][0-9]*|(?:rules/)?branches/(?:[A-Za-z0-9_.-]|%2F)+)$",
            )
            .unwrap()
            .is_match(suffix)
                || suffix.contains("..")
                || suffix.ends_with("/."))
        {
            return Err(DENIED);
        }
        self.exchange(suffix, None)
    }
    fn list(&mut self, repo: &str) -> Result<Vec<Value>> {
        if repo != self.repo {
            return Err(DENIED);
        }
        let Value::Array(items) = self.exchange("/rulesets?per_page=100", None)? else {
            return Err(INVALID);
        };
        Ok(items)
    }
    fn latest(&mut self, scope: &Scope) -> Result<(u64, u64)> {
        let sha = &scope.sha;
        if scope.repo != self.repo
            || !matches!(sha.len(), 40 | 64)
            || !sha.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err(DENIED);
        }
        let runs = self.exchange(
            &format!("/actions/workflows/playbook.yml/runs?event=push&head_sha={sha}&per_page=100"),
            None,
        )?;
        let run = runs["workflow_runs"]
            .as_array()
            .and_then(|a| a.first())
            .ok_or(INVALID)?;
        let id = number(&run["id"])?;
        if run["head_sha"] != *sha
            || run["head_branch"] != scope.branch
            || run["repository"]["id"] != scope.id
            || run["path"] != WORKFLOW
            || run["event"] != "push"
            || run["status"] != "completed"
            || run["conclusion"] != "success"
        {
            return Err(INVALID);
        }
        Ok((id, number(&run["run_attempt"])?))
    }
    fn producer(&mut self, scope: &Scope, tier: usize) -> Result<Producer> {
        let sha = &scope.sha;
        if scope.repo != self.repo
            || !matches!(sha.len(), 40 | 64)
            || !sha.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err(DENIED);
        }
        let record = self.file(RECORD, sha)?;
        let workflow = self.file(WORKFLOW, sha)?;
        let checker = self.file(CHECK, sha)?;
        let owners = if tier == 2 {
            Some(self.file(".github/CODEOWNERS", sha)?)
        } else {
            None
        };
        let (id, attempt) = self.latest(scope)?;
        let jobs = self.exchange(&format!("/actions/runs/{id}/jobs"), None)?;
        let [job] = jobs["jobs"].as_array().ok_or(INVALID)?.as_slice() else {
            return Err(INVALID);
        };
        if jobs["total_count"] != 1
            || job["run_id"] != id
            || job["run_attempt"] != attempt
            || job["head_sha"] != *sha
            || job["status"] != "completed"
            || job["name"] != CONTEXT
            || job["conclusion"] != "success"
        {
            return Err(INVALID);
        }
        Ok(Producer {
            run: (id, attempt),
            scope: scope.clone(),
            record,
            workflow,
            checker,
            owners,
            event: "push".into(),
            conclusion: "success".into(),
            jobs: vec![(CONTEXT.into(), "success".into())],
        })
    }
    fn create(&mut self, receipt: &Receipt) -> Result<u64> {
        let p = &receipt.prior;
        if self.posted
            || self.wire.scope().is_some_and(|(_, id)| p.scope.id != id)
            || p.target != self.target
            || self.remaining < 5
            || p.scope.repo != self.repo
            || p.tier >= crate::TIERS.len()
            || p.settings != settings(&p.scope.branch, p.tier)
        {
            return Err(DENIED);
        }
        receipt.approval.approve(self.owner, &p.id()?, now()?)?;
        let stored = read(&self.vault, JOURNAL)?.ok_or(DENIED)?;
        if stored.mode != 0o600 || stored.data.as_bytes() != encode(receipt)? {
            return Err(DENIED);
        }
        // Reserve the attempt durably before handing bytes to the network.
        // A lost response or a fresh session must never trigger a second POST.
        if metadata(&self.vault, RESPONSE)?.is_some() || metadata(&self.vault, AUDIT)?.is_some() {
            return Err(DENIED);
        }
        publish(&self.vault, ATTEMPT, p.id()?.as_bytes(), false)?;
        self.posted = true;
        let reply = self.exchange("/rulesets", Some(encode(&p.settings)?))?;
        number(&reply["id"])
    }
}
