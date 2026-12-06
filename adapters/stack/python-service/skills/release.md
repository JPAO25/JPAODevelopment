# Python service: the release steps

The project's `docs/runbooks/release.md` holds the steps: the check passes on the commit, staging answers `/health` on it, the owner tags `vX.Y.Z`, and the host deploys the tag. **Rolling back** is deploying the previous tag, then finding the cause on staging.
