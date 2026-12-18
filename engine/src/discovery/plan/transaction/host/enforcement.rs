//! Test-only host enforcement. No edit or delete capability.
use super::*;
#[cfg(test)]
mod tests;
#[cfg(all(feature = "owner-drill", not(test)))]
pub(crate) use transport::drill;
mod transport;

const JOURNAL: &str = "host.receipt";
const ATTEMPT: &str = "host.attempt";
const RESPONSE: &str = "host.response";
const AUDIT: &str = "host.audit";
const WORKFLOW_BYTES: &str = include_str!("../../../../../../scripts/portable/workflow.yml");
const CHECK_BYTES: &str = include_str!("../../../../../../scripts/portable/check.py");

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Evidence {
    repository_id: u64,
    repo: String,
    branch: String,
    sha: String,
    profile: String,
    date: String,
    owner: String,
    eligible_reviewer: bool,
    workflow_protection: String,
    docs_pr: String,
    ready_pr: String,
    code_owners_verified: Option<bool>,
}
#[derive(Serialize, Clone)]
struct Producer {
    run: (u64, u64),
    scope: Scope,
    record: String,
    workflow: String,
    checker: String,
    owners: Option<String>,
    event: String,
    conclusion: String,
    jobs: Vec<(String, String)>,
}
trait Host {
    fn get(&mut self, path: &str) -> Result<Value>;
    fn producer(&mut self, scope: &Scope, tier: usize) -> Result<Producer>;
    fn latest(&mut self, scope: &Scope) -> Result<(u64, u64)>;
    fn list(&mut self, repo: &str) -> Result<Vec<Value>>;
    fn create(&mut self, receipt: &Receipt) -> Result<u64>;
}

struct Input<'a> {
    repo: &'a str,
    supplier: &'a Proof,
    evidence: &'a Proof,
    proof_digest: String,
}
impl Input<'_> {
    fn request(&self, tier: usize) -> Request<'_> {
        Request {
            repo: self.repo,
            tier,
            supplier: self.supplier,
            operation: Operation::Inspect,
            approve: None,
        }
    }
}
#[derive(Debug, PartialEq)]
enum Outcome {
    Confirmed(u64),
    Observed(u64),
    Unconfirmed,
}

fn blank(s: &str) -> bool {
    s.chars()
        .all(|c| c.is_whitespace() || matches!(c, '\u{1c}'..='\u{1f}'))
}
fn local(l: &Locked) -> Result<(usize, String, String)> {
    if metadata(&l.root, ".git")?.is_some() {
        return Err(DENIED);
    }
    let mut snapshot = Snapshot::default();
    snapshot.walk(&l.root, "", 0)?;
    let content = |path: &str| current(&l.root, path)?.map(|i| i.data).ok_or(DENIED);
    let record = content(RECORD)?;
    let doc: Value = serde_json::from_str(&record).map_err(|_| DENIED)?;
    let tier = ["lightweight", "standard", "advanced"]
        .iter()
        .position(|v| doc["profile"] == *v)
        .ok_or(DENIED)?;
    if doc["adapters"]["ci"] != "github-actions"
        || content(WORKFLOW)? != WORKFLOW_BYTES
        || content(CHECK)? != CHECK_BYTES
    {
        return Err(DENIED);
    }
    Ok((tier, record, digest(&encode(&snapshot.files)?)))
}

impl Runner {
    fn local_evidence(&self, l: &Locked, q: &Input) -> Result<(usize, String, String, Evidence)> {
        let (tier, record, snapshot) = local(l)?;
        if self.inspect("check", REQUEST)?["installation"] != "complete" {
            return Err(DENIED);
        }
        if digest(q.evidence.raw.as_bytes()) != q.proof_digest {
            return Err(DENIED);
        }
        let proof: Evidence = q.evidence.verify(&self.key, "jpao-host")?;
        if proof.repo != q.repo
            || proof.repository_id == 0
            || blank(&proof.branch)
            || !matches!(proof.sha.len(), 40 | 64)
            || !proof
                .sha
                .bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
            || (tier == 2 && proof.code_owners_verified != Some(true))
            || proof.date != OffsetDateTime::now_utc().date().to_string()
            || proof.profile != crate::TIERS[tier]
            || !proof.eligible_reviewer
            || [
                &proof.owner,
                &proof.workflow_protection,
                &proof.docs_pr,
                &proof.ready_pr,
            ]
            .iter()
            .any(|s| blank(s))
        {
            return Err(DENIED);
        }
        Ok((tier, record, snapshot, proof))
    }
    fn host_plan(&self, l: &Locked, q: &Input, host: &mut impl Host) -> Result<Prior> {
        let (tier, record, snapshot, proof) = self.local_evidence(l, q)?;
        let report = self.inspect_locked(l, q.request(tier), |path| host.get(path))?;
        let scope = report.scope;
        if report.effective
            || proof.repo != scope.repo
            || proof.repository_id != scope.id
            || proof.sha != scope.sha
            || proof.branch != scope.branch
        {
            return Err(DENIED);
        }
        let source = host.producer(&scope, tier)?;
        if source.scope != scope
            || source.record != record
            || source.workflow != WORKFLOW_BYTES
            || source.checker != CHECK_BYTES
            || source.event != "push"
            || source.conclusion != "success"
            || source.jobs != [(CONTEXT.to_owned(), "success".to_owned())]
            || (tier == 2
                && (proof.code_owners_verified != Some(true)
                    || source.owners.as_deref().is_none_or(blank)))
        {
            return Err(DENIED);
        }
        let settings = settings(&scope.branch, tier);
        let existing = host.list(q.repo)?;
        if existing.len() >= 100
            || existing
                .iter()
                .any(|p| !p["name"].is_string() || p["name"] == settings["name"])
        {
            return Err(DENIED);
        }
        let evidence = digest(&encode(&(&q.evidence.raw, &source, &existing))?);
        Ok(Prior {
            scope,
            target: l.scope.clone(),
            tier,
            settings,
            rules_hash: report.rules_hash,
            run: source.run,
            inventory: digest(&encode(&existing)?),
            snapshot,
            evidence,
        })
    }

    fn enforce(&self, q: &Input, host: &mut impl Host, approval: Proof) -> Result<Outcome> {
        let l = self.lock()?;
        if metadata(&l.vault, ATTEMPT)?.is_some()
            || metadata(&l.vault, RESPONSE)?.is_some()
            || metadata(&l.vault, JOURNAL)?.is_some()
            || metadata(&l.vault, AUDIT)?.is_some()
        {
            return Err("inspect prior host receipt");
        }
        let prior = self.host_plan(&l, q, host)?;
        let id = prior.id()?;
        let accepted = now()?;
        approval.approve(&self.key, &id, accepted)?;
        // Repeat inspection after collecting evidence and before reserving the receipt.
        // File contents are pinned to the commit. Re-read mutable host state
        // without downloading the same producer files a second time.
        let fresh = self.inspect_locked(&l, q.request(prior.tier), |path| host.get(path))?;
        if fresh.effective
            || fresh.scope != prior.scope
            || fresh.rules_hash != prior.rules_hash
            || digest(&encode(&host.list(q.repo)?)?) != prior.inventory
            || host.latest(&prior.scope)? != prior.run
            || local(&l)?.2 != prior.snapshot
        {
            return Err(DENIED);
        }
        approval.approve(&self.key, &id, now()?)?;
        let receipt = Receipt {
            prior,
            approval,
            accepted,
        };
        if metadata(&l.vault, "STOP")?.is_some() {
            return Err(DENIED);
        }
        publish(&l.vault, JOURNAL, &encode(&receipt)?, false)?;
        let Ok(created) = host.create(&receipt) else {
            return Ok(Outcome::Unconfirmed);
        };
        if publish(&l.vault, RESPONSE, &encode(&(id, created))?, false).is_err() {
            return Ok(Outcome::Unconfirmed);
        }
        Ok(self
            .read_back(&l, q.repo, q.supplier, |path| host.get(path))
            .unwrap_or(Outcome::Unconfirmed))
    }

    // Deliberately no create call on this path, including after a lost response.
    fn read_back(
        &self,
        l: &Locked,
        repo: &str,
        supplier: &Proof,
        mut get: impl FnMut(&str) -> Result<Value>,
    ) -> Result<Outcome> {
        let raw = read(&l.vault, JOURNAL)?.ok_or(DENIED)?;
        if raw.mode != 0o600 {
            return Err(DENIED);
        }
        let receipt: Receipt = serde_json::from_str(&raw.data).map_err(|_| DENIED)?;
        let p = &receipt.prior;
        let id = p.id()?;
        receipt.approval.approve(&self.key, &id, receipt.accepted)?;
        if p.target != l.scope || p.scope.repo != repo || local(l)?.2 != p.snapshot {
            return Err(DENIED);
        }
        let mut verified = None;
        let report = self.inspect_locked(
            l,
            Request {
                repo,
                supplier,
                tier: p.tier,
                operation: Operation::Inspect,
                approve: None,
            },
            |path| {
                let value = get(path)?;
                if let Some(number) = path.strip_prefix(&format!("/repos/{}/rulesets/", repo)) {
                    let n = number.parse::<u64>().map_err(|_| DENIED)?;
                    if value["id"] == n
                        && p.settings
                            .as_object()
                            .ok_or(DENIED)?
                            .iter()
                            .all(|(k, v)| value.get(k) == Some(v))
                    {
                        verified = Some(n);
                    }
                }
                Ok(value)
            },
        )?;
        let Some(n) = verified else {
            return Ok(Outcome::Unconfirmed);
        };
        if !report.effective || report.scope != p.scope {
            return Ok(Outcome::Unconfirmed);
        }
        let audit = encode(&(id, n))?;
        // Without the POST response, an identical rule could belong to someone else.
        let Some(response) = read(&l.vault, RESPONSE)? else {
            return Ok(Outcome::Observed(n));
        };
        if response.mode != 0o600 || response.data.as_bytes() != audit {
            return Ok(Outcome::Unconfirmed);
        }
        match read(&l.vault, AUDIT)? {
            Some(a) if a.mode == 0o600 && a.data.as_bytes() == audit => (),
            Some(_) => return Err(DENIED),
            None => publish(&l.vault, AUDIT, &audit, false)?,
        }
        Ok(Outcome::Confirmed(n))
    }
}

// A signed plan establishes intent only. Require the same private journal,
// creation response and completed read-back audit before naming a candidate.
pub(super) fn confirmed_addition(l: &Locked, receipt: &Receipt, n: u64) -> Result<bool> {
    let expected = encode(&(receipt.prior.id()?, n))?;
    for (name, bytes) in [
        (JOURNAL, encode(receipt)?),
        (RESPONSE, expected.clone()),
        (AUDIT, expected),
    ] {
        if !read(&l.vault, name)?
            .is_some_and(|file| file.mode == 0o600 && file.data.as_bytes() == bytes)
        {
            return Ok(false);
        }
    }
    Ok(true)
}
