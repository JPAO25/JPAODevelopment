# Tech stack

Every package {{PROJECT}} depends on directly, and why (supply-chain rule 1; security baseline rule 28). Add a row in the pull request that adds the package; remove it in the one that removes it. With `optIns.dependencyGuard`, a direct dependency without a row whose first cell is its name fails `guard:dependencies`.

The tools the workflows install from their own lockfiles (`tools/`) are the playbook's, and need no row here.

| Package | What it's for | Licence | Maintained by | Decided in |
|---|---|---|---|---|
