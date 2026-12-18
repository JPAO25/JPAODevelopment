"""Trust anchors belong to the execution host, never to a target, flag or environment."""
import json
import os
import re
import stat
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path

from check import MAX_FILE, Refusal, digest, encode


ANCHOR = Path('/private/etc/jpao' if sys.platform == 'darwin' else '/etc/jpao')


def managed():
    """Managed mode (ADR-0007) is on when an administrator provisioned an owner key.

    An absent key means Individual: the user's own confirmation of the exact plan
    ID is the approval. A provisioned key can't be bypassed by omitting a flag.
    """
    return os.path.lexists(ANCHOR / 'owner.pub')


def trusted_key(role):
    key = ANCHOR / (role + '.pub')
    for node in reversed(key.parents):
        st = node.lstat()
        if st.st_uid or st.st_mode & 0o022 or not stat.S_ISDIR(st.st_mode):
            raise Refusal('Unsafe trust directory')
    return private_bytes(key, owner=0, public=True)


def private_bytes(path, owner=None, public=False):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(fd)
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                or info.st_uid != (os.getuid() if owner is None else owner)
                or info.st_mode & (0o022 if public else 0o077)):
            raise Refusal('Expected an owned, protected regular file')
        data = stream.read(MAX_FILE + 1)
        if len(data) > MAX_FILE:
            raise Refusal('Signed input too large')
        return data


def distinct_keys(role):
    def material(name):
        fields = trusted_key(name).split()
        if len(fields) < 2 or fields[0] != b'ssh-ed25519' or not re.fullmatch(rb'[A-Za-z0-9+/]{68}', fields[1]):
            raise Refusal('Provision an Ed25519 public key for ' + name)
        return fields[1]
    key = material(role)
    if role == 'scanner' and material('owner') == key:
        raise Refusal('Scanner and owner must be independent')
    return key


def unique(pairs):
    obj = dict(pairs)
    if len(pairs) != len(obj):
        raise Refusal('Ambiguous signed document')
    return obj


@contextmanager
def verification_pipe(data):
    """Expose one small OpenSSH input through an anonymous, read-only descriptor."""
    reader, writer = os.pipe()
    try:
        try:
            # The verifier starts after this write. Never wait for a reader or
            # pass partial inputs if the pipe cannot hold the whole document.
            os.set_blocking(writer, False)
            if not data or len(data) > os.fpathconf(writer, 'PC_PIPE_BUF'):
                raise Refusal('Empty or oversized OpenSSH verification input')
            if os.write(writer, data) != len(data):
                raise Refusal('Incomplete OpenSSH verification input')
        finally:
            os.close(writer)
        yield reader
    finally:
        os.close(reader)


def signed(path, purpose, expected=None):
    role = 'scanner' if purpose == 'scan' else 'owner'
    raw = private_bytes(path)
    signature = private_bytes(Path(str(path) + '.sig'))
    try:
        signer = role.encode() + b' ssh-ed25519 ' + distinct_keys(role) + b'\n'
        with verification_pipe(signer) as signers, verification_pipe(signature) as sig:
            result = subprocess.run(
                ['/usr/bin/ssh-keygen', '-Y', 'verify', '-f', f'/dev/fd/{signers}',
                 '-I', role, '-n', 'jpao-' + purpose, '-s', f'/dev/fd/{sig}'],
                pass_fds=(signers, sig), input=raw, env={}, cwd='/', timeout=5,
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise Refusal('Check the protected signing keys and OpenSSH verifier') from exc
    if result.returncode:
        raise Refusal('Signature verification failed')
    obj = json.loads(raw.decode('utf-8'), object_pairs_hook=unique)
    if not isinstance(obj, dict) or (expected is not None and digest(encode(obj)) != expected):
        raise Refusal('Invalid signed document or digest mismatch')
    return obj


def authorize(path, plan, purpose='approve'):
    if path is None:
        if purpose == 'approve' and not managed():
            # Individual: --approve already carries the exact reviewed plan ID.
            return digest(encode(dict(mode='individual', plan=plan)))
        raise Refusal('Managed mode: supply a separate, signed authorization')
    doc = signed(path, purpose)
    start, end, now = doc['issued'], doc['expires'], time.time()
    if (set(doc) != {'plan', 'issued', 'expires'} or doc['plan'] != plan
            or type(start) is not int or type(end) is not int or not start <= now < end <= start + 900):
        raise Refusal('Authorization expired or outside the reviewed scope')
    return digest(encode(doc))
