"""Optional GitHub adapter. No redirects, repository discovery or unrestricted token use."""
import base64
import datetime
import http.client
import json
import os
import re
from urllib.parse import quote

from authority import managed, signed
from check import IDS, NAMES, POLICY, Refusal, digest, encode, read
from policy import reviewed_producer
from project import BUNDLE, CHECK, VERSION, parse_record, resource
from transaction import RECORD, WORKFLOW, authorized, bind, load, outside, receipt_path

CONTEXT = 'Playbook baseline'
NAME = 'Playbook baseline (owner managed)'
ACTIONS = 15368


class GitHub:
    def __init__(self, repo):
        if not re.fullmatch(r'[A-Za-z0-9][\w-]{0,38}/[A-Za-z0-9_.-]{1,100}', repo, re.ASCII) or repo.split('/')[1] in ('.', '..'):
            raise Refusal('Supply --repo owner/repository')
        self.prefix = '/repos/' + repo
        self.calls = 0

    def __call__(self, suffix='', payload=None):
        self.calls += 1
        if self.calls > 20:
            raise Refusal('Host request limit reached. Read back before resuming.')
        headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'Playbook-verifier',
                   'X-GitHub-Api-Version': '2022-11-28'}
        token = os.environ.get('GH_TOKEN')
        if token:
            headers['Authorization'] = 'Bearer ' + token
        conn = http.client.HTTPSConnection('api.github.com', timeout=5)
        try:
            if payload is not None:
                headers['Content-Type'] = 'application/json'
            conn.request('GET' if payload is None else 'POST', self.prefix + suffix,
                         body=None if payload is None else encode(payload), headers=headers)
            response = conn.getresponse()
            if response.status not in (200, 201):
                raise Refusal(f'Host unverified (HTTP {response.status}). Check access and effective rules before retrying.')
            data = response.read(2_000_001)
            if len(data) > 2_000_000:
                raise Refusal('Host response exceeded the read limit')
            return json.loads(data)
        except (OSError, http.client.HTTPException) as error:
            raise Refusal('Host state unknown. Read back settings before retrying.') from error
        finally:
            conn.close()


def desired(branch, level):
    return {'name': NAME, 'target': 'branch', 'enforcement': 'active',
            'conditions': {'ref_name': {'include': ['refs/heads/' + branch], 'exclude': []}},
            'bypass_actors': [],
            'rules': [
                {'type': 'deletion'}, {'type': 'non_fast_forward'},
                {'type': 'pull_request', 'parameters': {
                    'required_approving_review_count': 1, 'dismiss_stale_reviews_on_push': True,
                    'require_code_owner_review': level == 2, 'require_last_push_approval': True,
                    'required_review_thread_resolution': True}},
                {'type': 'required_status_checks', 'parameters': {
                    'required_status_checks': [{'context': CONTEXT, 'integration_id': ACTIONS}],
                    'strict_required_status_checks_policy': True}}]}


def effective(rules, level):
    kinds = {rule['type'] for rule in rules}
    expected = desired('unused', level)['rules'][2]['parameters']

    def reviews(params):
        count = params.get('required_approving_review_count')
        return (type(count) is int and count >= 1 and all(params.get(k) is True for k, required in
                expected.items() if required is True))

    def strict(params):
        return (params.get('strict_required_status_checks_policy') is True
                and not params.get('do_not_enforce_on_create')
                and any(c.get('context') == CONTEXT and c.get('integration_id') == ACTIONS
                        for c in params.get('required_status_checks', [])))

    return ({'deletion', 'non_fast_forward'} <= kinds
            and any(reviews(r['parameters']) for r in rules if r['type'] == 'pull_request')
            and any(strict(r['parameters']) for r in rules if r['type'] == 'required_status_checks'))


def inspect(api, repo, level, rollback=False):
    info = api()
    if info['full_name'].lower() != repo.lower() or info['archived']:
        raise Refusal('Host identity changed or repository archived')
    branch = info['default_branch']
    if not re.fullmatch(r'[a-zA-Z0-9_./-]+', branch) or '..' in branch:
        raise Refusal('Check this default branch manually')
    encoded = quote(branch, safe='')
    branch_info = api('/branches/' + encoded)
    if branch_info['name'] != branch:
        raise Refusal('Host returned a different branch')
    sha = branch_info['commit']['sha']
    if not re.fullmatch(r'[a-f0-9]{40,64}', sha):
        raise Refusal('Missing initial commit. Owner must establish the default branch.')
    rules = api('/rules/branches/' + encoded)
    protected = False
    if effective(rules, level):
        # Branch rules omit bypass lists. Confirm an enforcing ruleset that supplies
        # all required controls without bypass, even when recovering a lost POST.
        ids = {r.get('ruleset_id') for r in rules}
        for rule_id in sorted(i for i in ids if type(i) is int):
            group = [r for r in rules if r.get('ruleset_id') == rule_id]
            if not effective(group, level):
                continue
            policy = api('/rulesets/' + str(rule_id))
            if (policy.get('id') == rule_id and policy.get('target') == 'branch'
                    and policy.get('bypass_actors') == [] and policy.get('enforcement') == 'active'
                    and effective(policy['rules'], level)):
                protected = True
                break
        if not protected and not rollback:
            raise Refusal('Cannot confirm a complete non-bypassable ruleset. Review existing settings manually.')
    return dict(id=info['id'], branch=branch, sha=sha, effective=protected,
                rulesHash=digest(encode(rules)))


def verify_producer(api, state):
    sha = state['sha']
    for file, expected in [(WORKFLOW, resource('workflow.yml')), (CHECK, resource('check.py'))]:
        actual = api('/contents/' + file + '?ref=' + sha)
        if actual['type'] != 'file' or base64.b64decode(actual['content']) != expected:
            raise Refusal('Default branch must have the reviewed unfiltered workflow and trusted checker')
    runs = api('/actions/workflows/playbook.yml/runs?event=push&head_sha=' + sha + '&per_page=1')['workflow_runs']
    if not runs or runs[0]['head_sha'] != sha or runs[0]['head_branch'] != state['branch'] or runs[0]['conclusion'] != 'success':
        raise Refusal('Wait for a successful Playbook push run on the current default branch')
    jobs = api('/actions/runs/' + str(int(runs[0]['id'])) + '/jobs')['jobs']
    if len(jobs) != 1 or jobs[0]['name'] != CONTEXT or jobs[0]['conclusion'] != 'success':
        raise Refusal('Expected baseline check has not passed')


def manage(args, root, target, identity, inv):
    record = parse_record(root)
    strict = managed() or bool(args.supplier or args.proof)
    if not strict and not args.repo:
        raise Refusal('Name the repository with --repo owner/name')
    # Individual: your GitHub sign-in (GH_TOKEN) is the authorization for contact.
    supplier = signed(outside(args.supplier, target), 'supplier') if strict else dict(
        origin='https://api.github.com', repo=args.repo, date=datetime.datetime.now(datetime.UTC).date().isoformat())
    if (supplier.get('origin') != 'https://api.github.com' or supplier.get('repo') != args.repo
            or supplier.get('date') != datetime.datetime.now(datetime.UTC).date().isoformat()):
        raise Refusal('Approve this supplier and repository before contact')
    api = GitHub(args.repo or '')
    if args.command == 'host' and (not record or record['adapters']['ci'] != 'github-actions'):
        raise Refusal('Install the GitHub baseline first')
    level = IDS.index(record['profile']) if record else 0
    state = inspect(api, args.repo, level, args.command == 'host-rollback')
    plan = dict(action=args.command, version=VERSION, policy=POLICY, target=str(target), identity=identity, repo=args.repo, branch=state['branch'],
                selected=NAMES[IDS.index(record['profile'])] if record else None,
                revision=state['sha'], snapshot=inv['snapshot'], bundle=BUNDLE, state=state,
                authority='T3 separate host action', release='blocked',
                rollback='Use host-rollback to inspect the receipt. Restore rules before removing CI.')
    if args.command == 'host-rollback':
        previous = load(outside(args.receipt, target))
        previous.pop('audit')
        approval = previous.pop('approval')
        if (digest(encode(previous)) != approval or previous['identity'] != identity or previous['target'] != str(target)
                or previous['repo'] != args.repo or previous['state']['id'] != state['id']
                or previous['branch'] != state['branch']):
            raise Refusal('Different host target. Review manually.')
        plan.update(settings=previous['settings'], next='Read-only. Owner must compare the original settings, '
                    'remove only the unchanged added ruleset in GitHub and verify remaining rules before reverting CI.')
        if args.approve:
            raise Refusal('Host rollback is owner-only in the GitHub settings UI.')
        return plan
    # A named status check by itself cannot protect the workflow producing it.
    # Verify independently reviewed ownership and PR-event evidence before
    # accepting an existing rule or proposing a new one.
    plan.update(producer='unverified', next='Confirm independent workflow ownership, docs and ready-for-review runs. '
                'Provide signed owner evidence with --proof.')
    if strict and not args.proof:
        if args.approve:
            raise Refusal('Host enforcement requires separate trusted producer evidence')
        return plan
    attestation = signed(outside(args.proof, target), 'host', args.proof_sha256) if strict else None
    if attestation is not None and (attestation.get('repositoryId') != state['id'] or attestation.get('profile') != plan['selected']
            or attestation.get('eligibleReviewer') is not True
            or attestation.get('repo') != args.repo or attestation.get('branch') != state['branch']
            or attestation.get('sha') != state['sha'] or not attestation.get('owner')
            or attestation.get('date') != datetime.datetime.now(datetime.UTC).date().isoformat()
            or not reviewed_producer(attestation)):
        raise Refusal('Unverified workflow protection or stale pull request evidence')
    remote = api('/contents/' + RECORD + '?ref=' + state['sha'])
    if remote['type'] != 'file' or base64.b64decode(remote['content']) != read(root, RECORD):
        raise Refusal('Local record must match the protected default branch')
    if level == 2:
        owners = api('/contents/.github/CODEOWNERS?ref=' + state['sha'])
        if (owners['type'] != 'file' or not base64.b64decode(owners['content']).strip()
                or (attestation is not None and attestation.get('codeOwnersVerified') is not True)):
            raise Refusal('Verify code owners and access before enforcing Advanced review')
    if attestation is None:
        plan.update(producer='checked from GitHub', proofDigest=None)
    else:
        plan.update(producer='owner attested', proofDigest=digest(encode(attestation)))
    if state['effective']:
        verify_producer(api, state)
        plan.update(changes=[], next='Required checks observed. Confirm owner-only merge policy separately.')
        return plan
    if read(root, WORKFLOW) != resource('workflow.yml') or read(root, CHECK) != resource('check.py'):
        raise Refusal('Install and merge the baseline first. Preserve existing CI.')
    verify_producer(api, state)
    existing = api('/rulesets?per_page=100')
    if len(existing) >= 100 or any(r['name'] == NAME for r in existing):
        raise Refusal('Possible existing or partial ruleset. Inspect rules manually before retrying.')
    plan.update(settings=desired(state['branch'], level), receipt=str(receipt_path(args.receipt, target, identity)),
                next='Confirm eligible PR runs and permissions. Approve this additive ruleset separately.')
    bind(plan)
    if not args.approve:
        return plan
    if args.approve != plan['approval'] or inspect(api, args.repo, level) != state:
        raise Refusal('Changed host plan. Preview again.')
    with authorized(plan, receipt_path(args.receipt, target, identity, create=True), args.authorization, dict(plan)):
        created = api('/rulesets', plan['settings'])
        rule_id = int(created['id'])
        installed = api('/rulesets/' + str(rule_id))
        after = inspect(api, args.repo, level)
        if (installed.get('id') != rule_id or installed.get('bypass_actors') != []
                or any(installed.get(k) != plan['settings'][k] for k in ('name', 'target', 'enforcement', 'conditions'))
                or not effective(installed['rules'], level) or not after['effective']
                or any(after[k] != state[k] for k in ('id', 'branch', 'sha'))):
            raise Refusal('Host write not confirmed. Inspect the receipt and effective settings.')
        plan.update(applied=True, state=after, rulesetId=rule_id, next=f"Review ruleset {rule_id} and test a failing PR.")
    return plan
