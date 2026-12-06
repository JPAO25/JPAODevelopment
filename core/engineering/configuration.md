# Configuration

Configuration is everything that differs between environments, and nothing else. Most production incidents that "worked on staging" were a configuration difference nobody wrote down.

## Rules

1. **One file per kind, in the repository, for what's public.** Addresses, public keys and feature defaults for every environment sit side by side in one file, so a difference is visible in review.
2. **Every environment has the same keys.** A key that exists in one and not another is a bug waiting for that environment.
3. **Secrets are never configuration files.** They live in the secret store of the place that uses them (baseline rule 6), and the code reads them by name. The repository names which secrets exist, never their values.
4. **Feature switches are settings, not code changes.** A switch that turns a feature off works without a deploy and survives one (baseline rule 37).
5. **Defaults are safe.** A missing value fails at start-up with the name of what's missing, rather than falling back to something permissive.
6. **Production is the odd one out on purpose**: indexing on, real addresses, real limits. Staging and development say they're not production (no indexing, a banner, sandbox accounts).
7. **A configuration change is a change**: it goes through a pull request, or, for a dashboard setting, through the owner's go-ahead and a live-site check right after (`process/roles-and-go-aheads.md`).

## Enforced by

The stack adapter's engineering guard checks that every environment in the configuration file has the same keys, and the baseline guard fails on secrets in the repository. Rules 4–7 are checked in review and by the live-site check after any setting changes.
