"""Reviewable changes, including first-install recovery without Git."""
import ctypes
import sys
import json
import os
from pathlib import Path
import secrets
import stat

import time
from contextlib import contextmanager

from authority import authorize, signed
from check import directory, digest, encode, read, Refusal, MAX_FILE, POLICY

RECORD = '.playbook.json'
WORKFLOW = '.github/workflows/playbook.yml'
SOURCES = {RECORD, WORKFLOW, 'AGENTS.md', 'SECURITY.md', '.github/pull_request_template.md',
           '.playbook/check.py', '.playbook/assessment.json', '.playbook/requirements.md',
           '.playbook/ownership.md', '.playbook/risk.md', '.playbook/operations.md',
           '.playbook/reviews.md', '.playbook/controls.md'}
DESTINATIONS = SOURCES | {'.playbook/base/' + k for k in SOURCES}


def fingerprint(data):
    return None if data is None else digest(data)


def current(root, path):
    result = read(root, path, metadata=True)
    if result is None:
        return None, None
    data, info = result
    if info.st_uid != os.getuid() or info.st_nlink != 1 or info.st_mode & 0o7022:
        raise Refusal('Resolve unsafe ownership, links or permissions before replacing a control')
    return data, stat.S_IMODE(info.st_mode)


def changes(root, files):
    result = []
    for path, new in files.items():
        if path not in DESTINATIONS:
            raise Refusal('Unexpected destination')
        old = read(root, path)
        if old != new:
            old, mode = current(root, path)
            after_mode = None if new is None else (0o600 if mode is None else mode)
            result.append(dict(path=path, before=fingerprint(old), after=fingerprint(new),
                               beforeMode=mode, afterMode=after_mode))
    return result


def bind(plan):
    plan['approval'] = digest(encode(plan))
    return plan


def outside(path, target):
    if not path:
        raise Refusal('Specify --receipt with a new private path outside the target')
    p = Path(os.path.abspath(path))
    if Path(path).resolve() != p or p.resolve().is_relative_to(target) or p != p.resolve() or not p.parent.is_dir():
        raise Refusal('Use a private, non-linked path outside the target')
    parent = p.parent.stat()
    if parent.st_uid != os.getuid() or parent.st_mode & 0o077:
        raise Refusal('Use an owned 0700 directory for private inputs and receipts')
    for ancestor in p.parent.parents[:-1]:
        st = ancestor.stat()
        if not st.st_mode & stat.S_ISVTX and (st.st_uid not in (0, os.getuid()) or st.st_mode & 0o022):
            raise Refusal('Unsafe private path ancestor')
    return p


def save(path, journal):
    data = encode(journal)
    if len(data) > 8 * MAX_FILE:
        raise Refusal('Receipt exceeds size limit')
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), 'wb') as out:
        out.write(data)
        out.flush()
        os.fsync(out.fileno())
    fd = os.open(path.parent, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def load(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_size > 8 * MAX_FILE or info.st_uid != os.getuid() or info.st_nlink != 1 or info.st_mode & 0o077:
            raise Refusal('Use a bounded, owner-controlled regular file')
        return json.load(f)


def publish_new(parent, temp, name):
    """Atomic exclusive rename. No second hard link for recovery to reconcile."""
    libc = ctypes.CDLL(None, use_errno=True)
    if sys.platform == 'darwin':
        rename, exclusive = libc.renameatx_np, 4  # RENAME_EXCL
    else:
        rename, exclusive = libc.renameat2, 1  # RENAME_NOREPLACE
    if rename(parent, os.fsencode(temp), parent, os.fsencode(name), exclusive):
        raise Refusal('Exclusive publication unavailable or destination occupied. Inspect the receipt.')


def write_one(root, path, expected, data, mode=None, output_mode=0o600):
    def unchanged(parent, name):
        actual, actual_mode = current(parent, name)
        return (fingerprint(actual), actual_mode) == (expected, mode)

    folder, _, name = path.rpartition('/')
    with directory(root, folder, create=True) as parent:
        if not unchanged(parent, name):
            raise Refusal('Destination changed. Inspect the receipt.')
        if data is None:
            os.unlink(name, dir_fd=parent)
        else:
            temp = '.install-' + secrets.token_hex(12)
            flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW
            fd = os.open(temp, flags, 0o600, dir_fd=parent)
            try:
                with os.fdopen(fd, 'wb') as f:
                    f.write(data)
                    f.flush()
                    os.fchmod(f.fileno(), output_mode)
                    os.fsync(f.fileno())
                if expected is None:
                    publish_new(parent, temp, name)
                else:
                    if not unchanged(parent, name):
                        raise Refusal('Concurrent edit. Inspect the receipt.')
                    os.replace(temp, name, src_dir_fd=parent, dst_dir_fd=parent)
            finally:
                try:
                    os.unlink(temp, dir_fd=parent)
                except FileNotFoundError:
                    pass
        os.fsync(parent)


def audit(plan, outcome, reference=None):
    return dict(rulesetId=plan.get('rulesetId'), operation=plan['approval'], action=plan['action'], version=plan['version'],
                policy=plan['policy'], targetHash=digest(encode([plan['target'], plan['identity'], plan.get('repo')])),
                approvalHash=reference, count=len(plan.get('changes', [])) or int('settings' in plan),
                outcome=outcome, time=int(time.time()), outstanding=len(plan.get('errors', [])),
                recovery=plan.get('original', 'inspect private receipt'))


@contextmanager
def authorized(plan, path, authorization, payload):
    reference = authorize(outside(authorization, Path(plan['target'])), plan['approval'])
    # A unique owner-side receipt (or recovery generation) consumes this plan before any write.
    save(path, dict(**payload, audit=audit(plan, 'pending', reference)))
    try:
        yield
    except BaseException:
        save(path.with_name(path.name + '.audit'), audit(plan, 'interrupted', reference))
        raise
    else:
        plan['audit'] = audit(plan, 'incomplete' if plan.get('errors') else 'applied', reference)
        save(path.with_name(path.name + '.audit'), plan['audit'])


def apply(root, plan, files, receipt, authorization, verify):
    # Only trusted generated outputs are eligible for replacement. Preserve old
    # bytes in a private owner receipt, never in a tracked report.
    if changes(root, files) != plan['changes']:
        raise Refusal('Local files changed after preview')
    contents = {}
    for change in plan['changes']:
        path = change['path']
        old, mode = current(root, path)
        if (fingerprint(old), mode) != (change['before'], change['beforeMode']):
            raise Refusal('Local files changed after preview')
        contents[path] = [old.decode() if old is not None else None, files[path].decode()]
    if changes(root, files) != plan['changes']:
        raise Refusal('Local files changed while preparing recovery')
    with authorized(plan, receipt, authorization, dict(plan=plan, contents=contents)):
        for item in plan['changes']:
            write_one(root, item['path'], item['before'], files[item['path']], item['beforeMode'], item['afterMode'])
        plan['errors'] = verify()


def recovery(root, target, receipt, action, token, identity, authorization=None, proof=None):
    from project import VERSION, BUNDLE, parse_record
    from check import inventory, validate
    journal = load(receipt)
    original = journal['plan']
    bound = original.pop('approval')
    if (original['target'] != str(target) or original['identity'] != identity
            or digest(encode(original)) != bound or original['receipt'] != str(receipt)):
        raise Refusal('Receipt belongs to another plan or target')
    undo = action == 'rollback'
    snapshot = 'receipt-only'
    if not undo:
        inv = inventory(root)
        if (inv['limits'] or inv['sensitive'] or original['revision'] != inv['revision']
                or original['bundle'] != BUNDLE):
            raise Refusal('Incomplete or changed recovery inputs. Inspect the original installation.')
        snapshot = inv['snapshot']
    steps = original['changes'][::-1] if undo else original['changes']
    files, conflicts, completed = {}, [], []
    for step in steps:
        path = step['path']
        if path not in DESTINATIONS:
            raise Refusal('Unexpected recovery path')
        old, new = [s.encode() if s is not None else None for s in journal['contents'][path]]
        if (fingerprint(old), fingerprint(new)) != (step['before'], step['after']):
            raise Refusal('Receipt contents changed')
        actual = current(root, path)
        before, after = (old, step['beforeMode']), (new, step['afterMode'])
        start, end = (after, before) if undo else (before, after)
        if actual == end:
            completed.append(path)
        elif actual != start:
            conflicts.append(path)
        else:
            files[path] = end[0]
    # Consume an owner-side generation before writing. O_EXCL also serializes
    # simultaneous attempts to use the same approval after a crash.
    for generation in range(1024):
        marker = receipt.with_name(receipt.name + '.used-' + str(generation))
        if not marker.exists():
            break
    else:
        raise Refusal('Receipt recovery limit reached')
    pending = changes(root, files)
    modes = {step['path']: step['beforeMode' if undo else 'afterMode'] for step in steps}
    for change in pending:
        change['afterMode'] = modes[change['path']]
    hosted = (original.get('ci') == 'github-actions' or WORKFLOW in journal['contents']
              or (undo and read(root, WORKFLOW) is not None))
    clearance = undo and (WORKFLOW in files or (hosted and '.playbook/check.py' in files))
    plan = bind(dict(action=action, version=VERSION, bundle=BUNDLE, policy=POLICY,
                     target=str(target), identity=identity, snapshot=snapshot, generation=generation,
                     requiresClearance=clearance, revision=original['revision'] if not undo else None,
                     original=bound, completed=completed, conflicts=conflicts,
                     changes=pending, authority='T3' if undo else 'T1',
                     next='Review paths. Approve this exact recovery plan. Resolve conflicts first.'))
    if token:
        if token != plan['approval'] or conflicts:
            raise Refusal('Changed plan or conflicting files. Preview recovery again.')
        if clearance:
            decision = signed(outside(proof, target), 'retire')
            if (decision.get('plan') != token or decision.get('requirements') not in ('removed', 'never-enforced')
                    or not isinstance(decision.get('reference'), str) or not decision['reference'].strip()
                    or type(decision.get('issued')) is not int or not decision['issued'] <= time.time() < decision['issued'] + 900):
                raise Refusal('Verify host requirements are cleared before removing CI')
        with authorized(plan, marker, authorization, {'approval': token}):
            for change in plan['changes']:
                write_one(root, change['path'], change['before'], files[change['path']],
                          change['beforeMode'], change['afterMode'])
            if not undo:
                plan['errors'] = validate(parse_record(root), root, inventory(root))
                plan['installation'] = 'incomplete' if plan['errors'] else 'complete'
                plan['release'] = 'blocked'
        plan['applied'] = True
    return plan
