"""Gate catalog and verification. A generated file alone is never a release proof."""
import datetime
import re
from check import IDS, NAMES, POLICY, Refusal, digest, encode

# Each row supplies applicability and required proof. 'always' is repository-wide.
GATES = {
    'one-check': (0, 'always', 'Run the trusted portable baseline'),
    'security-review': (0, 'always', 'Review security findings and confirm no open Critical or High risks'),
    'secret-scan': (1, 'always', 'Independent history, source and release artifact scan'),
    'draft-pr': (0, 'always', 'Owner-reviewed PR or approved local review equivalent'),
    'adr-hard-to-undo': (0, 'always', 'Owner decision on hard-to-reverse work'),
    'owner-release': (0, 'always', 'Owner approves the exact release candidate'),
    'migration-proof': (0, 'database', 'Compare migration ledger with source, verify grants and behavior'),
    'staging-smoke': (1, 'deploy', 'Smoke-test this revision in staging'),
    'diff-only-review': (1, 'always', 'Independent review of consequential diffs'),
    'design-review': (1, 'always', 'Record design review before significant work'),
    'close-out': (1, 'always', 'Verify decisions against external systems'),
    'hourly-health': (1, 'deploy', 'Confirm live monitoring and failure alert'),
    'traceability': (1, 'always', 'Prove each acceptance criterion'),
    'evidence-for-figures': (2, 'consequential', 'Re-derive consequential figures independently'),
    'raci-codeowners': (2, 'always', 'Verify ownership and review by path'),
    'independent-every-merge': (2, 'always', 'Verify independent review of every merge'),
    'cost-per-task': (2, 'always', 'Measure cost per accepted task'),
    'host-protection': (0, 'host', 'Read effective rules or prove local-only scope'),
    'dependencies': (0, 'component', 'Check dependency safety and updates'),
    'tests': (1, 'component', 'Run approved application or consumer tests in isolation'),
    'security': (1, 'component', 'Check baseline and risk register'),
    'api-contract': (1, 'api', 'Check documented interfaces against implementation'),
    'recovery': (1, 'database', 'Demonstrate recovery and rollback'),
    'operations': (1, 'deploy', 'Verify release rollback and incident procedure'),
    'threat-model': (2, 'component', 'Review threats and mitigations'),
    'sbom': (2, 'component', 'Verify inventory against dependencies'),
    'resilience': (2, 'component', 'Test recovery and performance budgets'),
    'agent-governance': (2, 'agent', 'Verify authority, budget and stop controls'),
}


def catalog(level):
    rows = ['# Release evidence', '', 'Record dated proof for each applicable control in the owner review.',
            'A template alone supplies no evidence.', '', '| Control | Scope | Proof |', '|---|---|---|']
    for key, (minimum, scope, proof) in GATES.items():
        if level >= minimum:
            rows.append(f'| {key} | {scope} | {proof} |')
    return ('\n'.join(rows) + '\n').encode()


def reviewed_producer(item):
    return all(isinstance(item.get(key), str) and item[key].strip()
               for key in ('workflowProtection', 'docsPr', 'readyPr'))


def scan_passed(scan, candidate, today):
    if not scan:
        return False
    return (scan.get('candidate') == candidate and scan.get('date') == today.isoformat()
            and all(scan.get(scope) == 'passed' for scope in ('source', 'history', 'artifacts'))
            and scan.get('complete') is True and type(scan.get('findings')) is int and scan['findings'] == 0
            and bool(re.fullmatch('[a-f0-9]{64}', scan.get('manifestSha256', '')))
            and isinstance(scan.get('scanner'), str) and bool(scan['scanner'].strip()))


def status(plan, record, errors, proof, environment, scan=None):
    """Proof is an explicit owner attestation from outside the target, never inferred from its files."""
    level = NAMES.index(plan['selected'])
    assessment = {k: plan[k] for k in ('identity', 'snapshot', 'revision', 'bundle', 'selected', 'declared')}
    candidate = digest(encode(dict(**assessment, policy=POLICY, environment=environment)))
    today = datetime.datetime.now(datetime.timezone.utc).date()
    evidence = {}
    if proof is not None:
        if (proof['candidate'] != candidate or not proof['owner'] or proof['environment'] != environment
                or proof['date'] != today.isoformat()):
            raise Refusal('Stale or mismatched owner evidence')
        for item in proof['controls']:
            key = (item['scope'], item['id'])
            if key in evidence or not isinstance(item.get('reference'), str) or not item['reference'].strip():
                raise Refusal('Duplicate or incomplete proof')
            evidence[key] = item
    rows = []
    for key, (minimum, capability, instruction) in GATES.items():
        if level < minimum:
            continue
        scopes = ['@repo'] if capability in ('always', 'host') else plan['components']
        for scope in scopes:
            component = plan['components'].get(scope, {})
            known = set(component.get('observed', {})) | set(plan['declared'])
            if 'production-db' in known:
                known.add('database')
            item = evidence.pop((scope, key), {})
            state = 'unverified'
            note = instruction
            source = 'owner-attested' if item else 'missing'
            if key in ('one-check', 'owner-release', 'secret-scan') and item:
                raise Refusal('Computed controls cannot be supplied by owner evidence')
            if key == 'owner-release':
                source = 'separate-decision'
            elif key == 'secret-scan':
                source = 'independent-scanner'
                state = 'verified' if scan_passed(scan, candidate, today) else ('failed' if scan else 'unverified')
            elif key == 'one-check':
                source = 'computed'
                state = 'failed' if errors else 'verified'
            elif item.get('state') == 'verified':
                state = 'verified'
                if key == 'security-review' and not all(item.get(k) is True for k in ('registerReviewed', 'noOpenHighOrCritical')):
                    state = 'failed'
                if key == 'host-protection' and (not reviewed_producer(item) or item.get('rulesVerified') is not True):
                    state = 'unverified'
                if key == 'migration-proof' and not all(item.get(x) is True for x in
                        ('matchesSource', 'grantsVerified', 'behaviorVerified')):
                    state = 'failed'
            elif item.get('state') == 'absent' and capability not in ('always', 'component') and capability not in known:
                if key != 'host-protection' or record['adapters']['ci'] == 'local':
                    state = 'inapplicable'
            elif item.get('state') == 'failed':
                state = 'failed'
            elif item.get('state') == 'exception':
                expiry = datetime.date.fromisoformat(item['expires'])
                if item.get('reason') and item.get('owner') and expiry >= today:
                    state = 'exception'
                    note = f'Owner exception expires {expiry}. Review before release.'
                else:
                    state = 'failed'
            elif capability not in ('always', 'host') and (capability not in known and
                    (capability != 'component' or not component.get('stacks'))):
                state = 'deferred'
                note = 'Confirm applicability. ' + instruction
            rows.append(dict(id=key, scope=scope, state=state, next=note,
                             source=source, evidence=(digest(encode(item)) if item else
                             digest(encode(scan)) if key == 'secret-scan' and scan else
                             candidate if state == 'verified' else None)))
    if evidence:
        raise Refusal('Evidence names an unknown control or component')
    required = [r for r in rows if r['id'] != 'owner-release']
    blocked = (errors or plan['questions'] or plan['changes'] or plan['conflicts'] or record.get('exceptions')
               or any(r['state'] in ('failed', 'exception') for r in required))
    verified = all(row['state'] in ('verified', 'inapplicable') for row in required)
    state = 'blocked' if blocked else 'verified' if verified else 'pending_review'
    decision = digest(encode(dict(candidate=candidate, proof=proof, scan=scan))) if state == 'verified' else None
    return dict(candidate=candidate, environment=environment, installation='incomplete' if errors else 'complete',
                release=state, releasePlan=decision, controls=rows, errors=errors)
