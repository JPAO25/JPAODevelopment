"""Optional GitHub adapter. No redirects, repository discovery or unrestricted token use."""
import base64
import datetime
import http.client
import json
import os
import re
from urllib.parse import quote

from check import Refusal, digest, encode, read, NAMES, IDS
from transaction import bind, load, outside, save, WORKFLOW
from policy import reviewed_producer
from project import BUNDLE, CHECK, resource, parse_record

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


def desired(branch):
    return {'name': NAME, 'target': 'branch', 'enforcement': 'active',
            'conditions': {'ref_name': {'include': ['refs/heads/' + branch], 'exclude': []}},
            'rules': [
                {'type': 'pull_request', 'parameters': {
                    'required_approving_review_count': 0, 'dismiss_stale_reviews_on_push': False,
                    'require_code_owner_review': False, 'require_last_push_approval': False,
                    'required_review_thread_resolution': False}},
                {'type': 'required_status_checks', 'parameters': {
                    'required_status_checks': [{'context': CONTEXT, 'integration_id': ACTIONS}],
                    'strict_required_status_checks_policy': True}}]}


def effective(rules):
    pr = any(rule['type'] == 'pull_request' for rule in rules)
    checks = [item for rule in rules if rule['type'] == 'required_status_checks'
              for item in rule['parameters']['required_status_checks']]
    return pr and any(c['context'] == CONTEXT and c.get('integration_id') == ACTIONS for c in checks)


def inspect(api, repo):
    info = api()
    if info['full_name'].lower() != repo.lower() or info['archived']:
        raise Refusal('Host identity changed or repository archived')
    branch = info['default_branch']
    if not re.fullmatch(r'[a-zA-Z0-9_./-]+', branch) or '..' in branch:
        raise Refusal('Check this default branch manually')
    encoded = quote(branch, safe='')
    sha = api('/branches/' + encoded)['commit']['sha']
    if not re.fullmatch(r'[a-f0-9]{40,64}', sha):
        raise Refusal('Missing initial commit. Owner must establish the default branch.')
    rules = api('/rules/branches/' + encoded)
    return dict(id=info['id'], branch=branch, sha=sha, effective=effective(rules),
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
    api = GitHub(args.repo or '')
    state = inspect(api, args.repo)
    plan = dict(target=str(target), identity=identity, repo=args.repo, branch=state['branch'],
                selected=NAMES[IDS.index(record['profile'])] if record else None,
                revision=state['sha'], snapshot=inv['snapshot'], bundle=BUNDLE, state=state,
                authority='T3 separate host action', release='blocked',
                rollback='Use host-rollback to inspect the receipt. Restore rules before removing CI.')
    if args.command == 'host-rollback':
        previous = load(outside(args.receipt, target))
        if previous['repo'] != args.repo or previous['state']['id'] != state['id'] or previous['branch'] != state['branch']:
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
                'Provide owner evidence with --proof and --proof-sha256.')
    if not args.proof:
        if args.approve:
            raise Refusal('Host enforcement requires separate trusted producer evidence')
        return plan
    attestation = load(outside(args.proof, target))
    if (digest(encode(attestation)) != args.proof_sha256
            or attestation.get('repo') != args.repo or attestation.get('branch') != state['branch']
            or attestation.get('sha') != state['sha'] or not attestation.get('owner')
            or attestation.get('date') != datetime.datetime.now(datetime.timezone.utc).date().isoformat()
            or not reviewed_producer(attestation)):
        raise Refusal('Unverified workflow protection or stale pull request evidence')
    plan.update(producer='owner attested', proofDigest=args.proof_sha256)
    if state['effective']:
        verify_producer(api, state)
        plan.update(changes=[], next='Required checks observed. Confirm owner-only merge policy separately.')
        return plan
    if not record or read(root, WORKFLOW) != resource('workflow.yml') or read(root, CHECK) != resource('check.py'):
        raise Refusal('Install and merge the baseline first. Preserve existing CI.')
    verify_producer(api, state)
    existing = api('/rulesets?per_page=100')
    if len(existing) >= 100 or any(r['name'] == NAME for r in existing):
        raise Refusal('Possible existing or partial ruleset. Inspect rules manually before retrying.')
    plan.update(settings=desired(state['branch']), receipt=str(outside(args.receipt, target)),
                next='Confirm eligible PR runs and permissions. Approve this additive ruleset separately.')
    bind(plan)
    if not args.approve:
        return plan
    if args.approve != plan['approval'] or inspect(api, args.repo) != state:
        raise Refusal('Changed host plan. Preview again.')
    save(outside(args.receipt, target), plan)
    created = api('/rulesets', plan['settings'])
    after = inspect(api, args.repo)
    if not after['effective'] or after['branch'] != state['branch'] or after['sha'] != state['sha']:
        raise Refusal('Host write not confirmed. Inspect the receipt and effective settings.')
    plan.update(applied=True, state=after, next=f"Review ruleset {int(created['id'])} and test a failing PR.")
    return plan
