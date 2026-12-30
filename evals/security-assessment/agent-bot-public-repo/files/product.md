# Notices bot

- Every hour it fetches 40 public web pages, asks a language model to summarise what changed, and posts the summary to a customer chat channel.
- The model can call two tools: `fetch(url)` and `post(channel, text)`. No approval step.
- No web interface, no user accounts, no database. State is a JSON file.
- The repository is public. Security notes live in `docs/security/`.
