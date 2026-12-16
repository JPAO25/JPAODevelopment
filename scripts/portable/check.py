"""Portable local baseline. Standard library only. Never import or run the target."""
import contextlib
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import stat
import sys
import time

IDS = ('lightweight', 'standard', 'advanced')
NAMES = ('Foundation', 'Moderate', 'Advanced')
POLICY = 1
MAX_FILE = 2 * 1024 * 1024
MAX_BYTES = 64 * 1024 * 1024
MAX_FILES = 12000
SKIP = {'.git', '.hg', '.svn', 'node_modules', '.venv', '__pycache__', '.pytest_cache'}
MANIFESTS = {'package.json': 'javascript', 'pyproject.toml': 'python', 'requirements.txt': 'python',
             'Cargo.toml': 'rust', 'go.mod': 'go', 'pom.xml': 'java', 'Gemfile': 'ruby',
             'composer.json': 'php', 'build.gradle': 'jvm', 'Package.swift': 'swift'}
# A language never sets the floor. Descriptions only add facts, never grant authority.
RULES = {
    'low-risk': (0, r'\b(prototype|offline|manual|static (page|site)|portfolio|brochure|documentation|experiment)\b'),
    'accounts': (1, r'\b(accounts?|log[ -]?in|auth(entication)?|oauth|real users|signed.in|multi.tenant)\b'),
    'personal-data': (1, r'\b(personal (data|information)|pii|user data|email addresses)\b'),
    'service': (1, r'\b(production (service|application|app|deployment)|public (write|service)|live service)\b'),
    'production-db': (1, r'\bproduction database\b'),
    'money': (2, r'\b(payments?|stripe|paypal|money movement|banking|financ(e|ial)|transfers?|moves? (money|funds))\b'),
    'health': (2, r'\b(health(care)? (data|records?|information)|healthcare|patient|medical (records?|data)|phi)\b'),
    'privileged': (2, r'\b(privileged|autonomous|multi[ -]?agent|multiple agents|second agent|agent orchestration)\b'),
    'security-tools': (2, r'\bsecurity (tools?|tooling|scanner|testing)\b'),
    'consequential': (2, r'\b(safety.critical|decision.support|consequential|figures people act on|numbers people act on)\b'),
    'database': (0, r'\b(database|postgres(ql)?|mysql|sqlite3?|prisma|sqlalchemy|mongodb|supabase|migrations?)\b'),
    'api': (0, r'\b(api|openapi|fastapi|graphql|express|endpoint)\b'),
    'agent': (0, r'\b(agents?|bots?)\b'),
    'deploy': (0, r'\b(deploy(ment)?|hosted|staging|production service)\b'),
}
PRIVATE = re.compile(
    rb'-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|gh[pousr]_[a-zA-Z0-9]{36,}|github_pat_[\w]{40,}'
    rb'|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[\w-]{35}|xox[baprs]-[\w-]{16,}|sk[-_](?:live_|prod_|proj-)?[\w-]{20,}'
    rb'|glpat-[\w-]{20,}|(?i:bearer\s+[\w./+=-]{24,}|(?:password|secret|api[_-]?key|access[_-]?token)'
    rb"""["']?\s*[:=]\s*["']?[\w./+=-]{12,}|[a-z]{2,12}://[^/\s:]+:[^/\s@]+@)""")
PROTECTED = re.compile(r'(?i)^(?:\.env(?:\..+)?|id_(?:rsa|dsa|ecdsa|ed25519)|\.netrc|\.npmrc|credentials(?:\.json)?|.+\.(?:p12|pfx|key))$')
DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


class Refusal(Exception):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(obj):
    return (json.dumps(obj, sort_keys=True, indent=2, allow_nan=False) + '\n').encode()


def facts(text):
    return sorted(k for k, (_, pattern) in RULES.items() if re.search(pattern, text, re.I))


@contextlib.contextmanager
def directory(root, path, create=False):
    """Walk each component relative to the pinned target. Never follow project links."""
    fd = os.dup(root)
    try:
        for part in path.split('/') if path else ():
            if part in ('', '.', '..') or '\\' in part:
                raise Refusal('Unsafe path component')
            if create:
                try:
                    os.mkdir(part, dir_fd=fd)
                except FileExistsError:
                    pass
            child = os.open(part, DIR_FLAGS, dir_fd=fd)
            os.close(fd)
            fd = child
        yield fd
    finally:
        os.close(fd)


def read(root, path, limit=MAX_FILE, metadata=False):
    folder, _, name = path.rpartition('/')
    try:
        with directory(root, folder) as parent:
            fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
            with os.fdopen(fd, 'rb') as file:
                info = os.fstat(fd)
                if not stat.S_ISREG(info.st_mode) or info.st_size > limit:
                    raise Refusal('Expected a bounded regular file')
                data = file.read(limit + 1)
                if len(data) > limit:
                    raise Refusal('File changed while reading')
                if metadata:
                    return data, info
                return data
    except FileNotFoundError:
        return None


def revision(root):
    try:
        head = read(root, '.git/HEAD', 1024)
    except NotADirectoryError:
        # Linked worktrees point outside the target. Never follow an untrusted external path.
        return None
    if head and head.startswith(b'ref: refs/'):
        ref = head[5:].strip().decode('ascii')
        head += read(root, '.git/' + ref) or read(root, '.git/packed-refs') or b''
    return digest(head or b'')


def inventory(root):
    """Scope signals to the nearest enclosing manifest. Never retain file contents."""
    hashes, signals, stacks, limits, sensitive = {}, [], {}, set(), []
    deadline = time.monotonic() + 10
    count = total = 0
    todo = ['']
    while todo:
        folder = todo.pop()
        with directory(root, folder) as here, os.scandir(here) as entries:
            names = []
            for entry in entries:
                count += 1
                if count > MAX_FILES or time.monotonic() > deadline:
                    raise Refusal('Discovery incomplete (time or entry limit). Narrow the target and retry.')
                if entry.name not in SKIP:
                    names.append(entry.name)
            for name in sorted(names):
                if time.monotonic() > deadline:
                    raise Refusal('Discovery incomplete (time limit)')
                path = (folder + '/' if folder else '') + name
                info = os.stat(name, dir_fd=here, follow_symlinks=False)
                if PRIVATE.search(os.fsencode(name)):
                    sensitive.append("Possible secret in name (path withheld)")
                    continue
                if stat.S_ISDIR(info.st_mode):
                    if path.count('/') >= 24:
                        raise Refusal('Discovery incomplete (depth limit)')
                    todo.append(path)
                    continue
                if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_FILE:
                    limits.add('Unscanned links, special files or files over 2 MiB')
                    hashes[path] = [info.st_mode, info.st_size, info.st_mtime_ns]
                    continue
                total += info.st_size
                if total > MAX_BYTES:
                    raise Refusal('Discovery incomplete (64 MiB limit). Narrow the target.')
                data = read(root, path)
                if data is None:
                    raise Refusal('Target changed during discovery')
                hashes[path] = [info.st_mode, digest(data)]
                if PRIVATE.search(data) or PRIVATE.search(os.fsencode(path)) or PROTECTED.fullmatch(name) and data.strip():
                    sensitive.append('Possible secret (path withheld)')
                    continue
                if path.startswith(('.playbook/', '.github/')) or path in ('.playbook.json', 'AGENTS.md', 'SECURITY.md'):
                    continue
                if name in MANIFESTS or name.endswith('.csproj'):
                    stacks.setdefault(folder or '.', set()).add(MANIFESTS.get(name, 'dotnet'))
                if name.lower() in ('readme.md', 'readme', 'readme.rst') and folder:
                    stacks.setdefault(folder, set())
                flags = set()
                if name in MANIFESTS or name.lower() in ('readme.md', 'readme', 'readme.rst', 'openapi.json'):
                    flags.update(facts(data[:65536].decode('utf8', 'ignore')))
                    if len(data) > 65536:
                        limits.add('Evidence file truncated at 64 KiB')
                if name.endswith('.sql') or '/migrations/' in '/' + path:
                    flags.add('database')
                if name in ('Dockerfile', 'wrangler.toml', 'vercel.json') or name.endswith('.tf'):
                    flags.add('deploy')
                if flags:
                    signals.append((path, sorted(flags)))
    components = {scope: {'stacks': sorted(names), 'observed': {}} for scope, names in sorted(stacks.items())}
    if not components or any('/' not in p and not p.startswith('.') and p not in ('AGENTS.md', 'SECURITY.md')
                             for p in hashes):
        components.setdefault('.', {'stacks': [], 'observed': {}})
    for path, flags in sorted(signals):
        parent = path.rpartition('/')[0]
        while parent and parent not in components:
            parent = parent.rpartition('/')[0]
        component = components.setdefault(parent or '.', {'stacks': [], 'observed': {}})
        for flag in flags:
            component['observed'].setdefault(flag, path)
    head = revision(root)
    if time.monotonic() > deadline:
        raise Refusal('Discovery incomplete (time limit)')
    if head is None:
        limits.add('Linked worktree revision unknown. Use a standalone checkout.')
    return dict(snapshot=digest(encode(hashes)), revision=head, components=components,
                entries=count, bytesRead=total,
                limits=sorted(limits), sensitive=sorted(sensitive))


def assess(inv, declared):
    observed = {f for c in inv['components'].values() for f in c['observed']}
    flags = set(declared) | observed
    if not flags <= RULES.keys():
        raise Refusal('Unknown fact. Use a supported capability.')
    level = max((RULES[f][0] for f in flags), default=0)
    questions = []
    if not level and 'low-risk' not in flags:
        questions.append('Who uses this, and what could a failure expose or change?')
    if 'low-risk' in flags and level and not any(RULES[f][0] == level for f in declared if f != 'low-risk'):
        questions.append('Is the higher-risk capability live, planned, or only an example?')
    reasons = sorted(f for f in flags if RULES[f][0] == level)
    return dict(recommended=NAMES[level], reasons=reasons or ['purpose unknown'],
                confidence='low' if questions or inv['limits'] else 'high' if declared else 'medium',
                questions=questions, declared=sorted(declared), **inv)


RISK_HEADER = '# Risk register\n\n| Risk | Severity | Status | Owner | Due | Mitigation | Proof |\n|---|---|---|---|---|---|---|\n'


def risks(root, required):
    raw = read(root, '.playbook/risk.md')
    if raw is None and not required:
        return []
    invalid = ['Missing or malformed risk register. Review every entry.']
    if raw is None or not raw.startswith(RISK_HEADER.encode()):
        return invalid
    for line in raw.decode().splitlines()[4:]:
        if not line.strip():
            continue
        parts = [s.strip() for s in line.split('|')]
        if len(parts) != 9 or parts[0] or parts[-1] or not all(parts[1:-1]):
            return invalid
        severity, state = parts[2:4]
        if severity not in ('Critical', 'High', 'Medium', 'Low') or state not in ('Open', 'Closed'):
            return invalid
        try:
            datetime.date.fromisoformat(parts[5])
        except ValueError:
            return invalid
        if severity in ('Critical', 'High') and state != 'Closed':
            return ['Resolve open Critical or High findings before release.']
    return []


def validate(record, root, inv):
    errors = list(inv['limits'])
    if inv['sensitive']:
        errors.append('Potential secrets detected. Inspect locally before committing.')
    if record.get('pending'):
        errors.append('Resolve pending upgrade')
    if record.get('values', {}).get('PORTABLE') != '1' or record.get('profile') not in IDS:
        raise Refusal('Expected portable format 1. Use the original adapter for legacy records.')
    errors.extend(risks(root, IDS.index(record['profile']) >= 1))
    for item in record.get('exceptions', []):
        if datetime.date.fromisoformat(item['expires']) < datetime.datetime.now(datetime.timezone.utc).date():
            errors.append('Expired exception')
    files = record['files']
    required = ['.playbook/check.py', '.playbook/assessment.json', '.playbook/controls.md']
    if record['adapters']['ci'] == 'github-actions':
        required.append('.github/workflows/playbook.yml')
    for path in required:
        if path not in files or files[path]['mode'] != 'sync':
            errors.append('Missing required control ' + path)
    for path, spec in files.items():
        if spec['mode'] == 'sync':
            for name in [path, '.playbook/base/' + path]:
                data = read(root, name)
                if data is None or digest(data) != spec['base']:
                    errors.append('Missing or edited control. Inspect the manifest locally.')
    assessment = json.loads(read(root, '.playbook/assessment.json'))
    current = assess(inv, assessment['declared'])
    if assessment['policy'] != POLICY:
        errors.append('Unsupported assessment format')
    if NAMES.index(current['recommended']) > IDS.index(record['profile']):
        errors.append('New risk requires a promotion preview')
    return errors


def check_candidate(trusted, candidate):
    """Use the base branch checker, never code in a proposed checkout."""
    base = json.loads(read(trusted, '.playbook.json'))
    record = json.loads(read(candidate, '.playbook.json'))
    errors = validate(record, candidate, inventory(candidate))
    if IDS.index(record['profile']) < IDS.index(base['profile']):
        errors.append('Profile downgrade requires independent owner review')
    workflow = '.github/workflows/playbook.yml'
    bootstrap = (base['adapters']['ci'] == 'local' and record['adapters']['ci'] == 'github-actions'
                 and read(trusted, workflow) is None and digest(read(candidate, workflow) or b'') ==
                 'c629000ca8d76ac8a8c527f1f2025231c3c63e63b6c4f44f3768382c9fe642c3')
    if base['adapters']['ci'] != record['adapters']['ci'] and not bootstrap:
        errors.append('CI provider changed')
    for name, spec in base['files'].items():
        if spec['mode'] == 'sync' and record['files'].get(name, {}).get('mode') != 'sync':
            errors.append('Shared control removed')
    for name in ('.playbook/check.py', '.github/workflows/playbook.yml'):
        if name == workflow and bootstrap:
            continue
        if read(trusted, name) != read(candidate, name):
            errors.append('Protected producer changed. Use a separately reviewed owner upgrade.')
    before = json.loads(read(trusted, '.playbook/assessment.json'))['declared']
    after = json.loads(read(candidate, '.playbook/assessment.json'))['declared']
    if not set(before).issubset(after):
        errors.append('Previously declared risk removed')
    return errors


def timeout(*_):
    raise Refusal('Time budget exceeded. Check the receipt before retrying.')


if __name__ == '__main__':
    signal.signal(signal.SIGALRM, timeout)
    signal.alarm(20)
    try:
        root = os.open(Path(__file__).resolve().parents[1], DIR_FLAGS)
        try:
            if len(sys.argv) == 3 and sys.argv[1] == '--candidate':
                candidate = os.open(sys.argv[2], DIR_FLAGS)
                try:
                    errors = check_candidate(root, candidate)
                finally:
                    os.close(candidate)
            elif len(sys.argv) == 1:
                errors = validate(json.loads(read(root, '.playbook.json')), root, inventory(root))
            else:
                raise Refusal('Unknown option')
        finally:
            os.close(root)
        for error in errors:
            print(json.dumps(error))
        if errors:
            sys.exit(1)
        print('Local baseline passed. Check release readiness separately.')
    except Exception:
        sys.exit('Baseline incomplete. Inspect the project record, paths and discovery limits.')
