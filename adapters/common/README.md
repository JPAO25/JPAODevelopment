# Shared by every stack adapter

What every stack scaffolds the same way lives here once, so a fix reaches all stacks:

- `scaffold.mjs`: the scaffold itself. Each stack's `scaffold.mjs` calls it with its own folder, so `node adapters/stack/<stack>/scaffold.mjs …` works as before.
- `templates/`: templates two or more stacks scaffold with the same bytes, such as `scripts/playbook-drift.mjs`, the document templates and the shared tests. A stack's `files.json` names each one as `../../../common/templates/<path>`, relative to that stack's own `templates/`, so projects upgrading with an older `playbook-drift.mjs` find it too.

`scripts/validate.py` fails if two stack templates have the same bytes (move the file here), or if nothing uses a file here. A template that differs between stacks stays in each stack's `templates/`.
