"""Reviewable changes, including first-install recovery without Git."""
import json
import os
from pathlib import Path
import secrets
import stat

from check import directory, digest, encode, read, Refusal, MAX_FILE

RECORD = '.playbook.json'
WORKFLOW = '.github/workflows/playbook.yml'
SOURCES = {RECORD, WORKFLOW, 'AGENTS.md', 'SECURITY.md', '.github/pull_request_template.md',
           '.playbook/check.py', '.playbook/assessment.json', '.playbook/requirements.md',
           '.playbook/ownership.md', '.playbook/risk.md', '.playbook/operations.md',
           '.playbook/reviews.md', '.playbook/controls.md'}
DESTINATIONS = SOURCES | {'.playbook/base/' + k for k in SOURCES}


def fingerprint(data):
    return None if data is None else digest(data)


def changes(root, files):
    result = []
    for path, new in files.items():
        if path not in DESTINATIONS:
            raise Refusal('Unexpected destination')
        old = read(root, path)
        if old != new:
            result.append(dict(path=path, before=fingerprint(old), after=fingerprint(new)))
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
        if not stat.S_ISREG(info.st_mode) or info.st_size > 8 * MAX_FILE or info.st_uid != os.getuid():
            raise Refusal('Use a bounded, owner-controlled regular file')
        return json.load(f)


def write_one(root, path, expected, data):
    folder, _, name = path.rpartition('/')
    with directory(root, folder, create=True) as parent:
        if fingerprint(read(parent, name)) != expected:
            raise Refusal('Destination changed. Inspect the receipt.')
        if data is None:
            os.unlink(name, dir_fd=parent)
        else:
            temp = '.install-' + secrets.token_hex(12)
            flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW
            with os.fdopen(os.open(temp, flags, 0o644, dir_fd=parent), 'wb') as f:
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            try:
                if expected is None:
                    os.link(temp, name, src_dir_fd=parent, dst_dir_fd=parent)
                else:
                    if fingerprint(read(parent, name)) != expected:
                        raise Refusal('Concurrent edit. Inspect the receipt.')
                    os.replace(temp, name, src_dir_fd=parent, dst_dir_fd=parent)
            finally:
                try:
                    os.unlink(temp, dir_fd=parent)
                except FileNotFoundError:
                    pass
        os.fsync(parent)


def apply(root, plan, files, receipt):
    # Only trusted generated outputs are eligible for replacement. Preserve old
    # bytes in a private owner receipt, never in a tracked report.
    if changes(root, files) != plan['changes']:
        raise Refusal('Local files changed after preview')
    contents = {}
    for change in plan['changes']:
        path = change['path']
        old = read(root, path)
        contents[path] = [old.decode() if old is not None else None, files[path].decode()]
    save(receipt, dict(plan=plan, contents=contents))
    for item in plan['changes']:
        write_one(root, item['path'], item['before'], files[item['path']])


def recovery(root, target, receipt, action, token, snapshot, identity):
    journal = load(receipt)
    original = journal['plan']
    bound = original.pop('approval')
    if (original['target'] != str(target) or original['identity'] != identity
            or digest(encode(original)) != bound or original['receipt'] != str(receipt)):
        raise Refusal('Receipt belongs to another plan or target')
    undo = action == 'rollback'
    steps = original['changes'][::-1] if undo else original['changes']
    files, conflicts, completed = {}, [], []
    for step in steps:
        path = step['path']
        if path not in DESTINATIONS:
            raise Refusal('Unexpected recovery path')
        old, new = [s.encode() if s is not None else None for s in journal['contents'][path]]
        if (fingerprint(old), fingerprint(new)) != (step['before'], step['after']):
            raise Refusal('Receipt contents changed')
        actual = read(root, path)
        start, end = (new, old) if undo else (old, new)
        if actual == end:
            completed.append(path)
        elif actual != start:
            conflicts.append(path)
        else:
            files[path] = end
    # Consume an owner-side generation before writing. O_EXCL also serializes
    # simultaneous attempts to use the same approval after a crash.
    for generation in range(1024):
        marker = receipt.with_name(receipt.name + '.used-' + str(generation))
        if not marker.exists():
            break
    else:
        raise Refusal('Receipt recovery limit reached')
    plan = bind(dict(action=action, target=str(target), identity=identity, snapshot=snapshot, generation=generation,
                     original=bound, completed=completed, conflicts=conflicts,
                     changes=changes(root, files), authority='T3' if undo else 'T1',
                     next='Review paths. Approve this exact recovery plan. Resolve conflicts first.'))
    if token:
        if token != plan['approval'] or conflicts:
            raise Refusal('Changed plan or conflicting files. Preview recovery again.')
        save(marker, {'approval': token})
        for change in plan['changes']:
            write_one(root, change['path'], change['before'], files[change['path']])
        plan['applied'] = True
    return plan
