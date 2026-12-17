"""Run from the engine directory inside the isolated Rust recovery drill."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path.cwd().parent / 'scripts'))
from test_portable import Portable

case = Portable()
case.tmp = Path(sys.argv[2])
case.target = case.tmp / 'repo'
case.receipt = case.tmp / 'receipt'
output = case.target / 'SECURITY.md'
if sys.argv[1] == 'install':
    case.install()
    output.unlink()
else:
    opts = ['--receipt', case.receipt]
    for action in ('resume', 'rollback'):
        plan = case.run_cli(action, *opts)
        case.run_cli(action, *opts, '--approve', plan['approval'])
        case.assertEqual(output.is_file(), action == 'resume')
    case.assertFalse((case.target / '.playbook.json').exists())
