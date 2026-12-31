# Features that call a model

A feature that sends text to an AI model and uses what comes back. It fails in ways ordinary code doesn't: the same input can give another answer, a supplier can change the model, and text it reads can try to give it orders. This standard is for what a project ships to its users. For a scheduled agent job, see `runbooks/untrusted-data-pipeline.md` too.

## The eight points

A pull request that adds or changes such a feature answers each point in its description, with where the proof is. "Not needed, because …" is an answer; silence isn't.

1. **The model and the prompt are versioned in the repository.** The exact model name and the full prompt are files a pull request changes, never text typed into a dashboard. A name that moves to a newer model by itself isn't a version.
2. **An evaluation set runs before either changes.** It holds real kinds of input, the edges, and hostile ones: text that tells the model to ignore its instructions, asks for the prompt, or hides an order in a document. It names the score needed to pass. Run it on purpose, outside the check, with a spending cap of its own. Run it more than once, and record the date, the model and every score, the poor ones too.
3. **Outside text and the model's output are both untrusted.** Outside text goes in as data, marked as such. Output is checked like any input from a stranger: against a schema, escaped before it's shown, never run, never put in a query or a command, and its links and images limited to known hosts (`security/security-baseline.md`).
4. **A prompt holds no secret and no other user's data.** Anything in a prompt can come out in an answer, so it holds nothing the user who asks may not see. What everyone may read is fine. Code checks that user's rights before stored or fetched text goes in. Send the least personal data that works. The supplier's assessment records what is sent, to whom, and how long they keep it (baseline rules 29, 30 and 34).
5. **Tools get the least access.** Each tool the model can call does one thing, for the user who asked, with that user's rights. Code checks those rights on every call; the prompt never does.
6. **A person says yes before anything that can't be undone**: a payment, a message to someone else, a deletion, a publication. The person sees exactly what will happen, not the model's summary of it.
7. **Each call and each day has a cap**: the size of input and output, the time, the retries, the calls per user, and the money per day. At the cap the feature stops and says so. It never falls back to a dearer model.
8. **A kill switch works without a deploy** (baseline rule 37). With it off, the page still works and says the feature is off. Test both states.

## When it's down or wrong

Decide before building what the user sees when the model is slow, refuses, or answers nonsense. Say on the page that an answer comes from a model, wherever someone could take it for a person's or a checked fact. Give users a way to report a bad answer, and add each real one to the evaluation set.

## Enforced by

`guard:secrets`: a model supplier's key in a known format fails the check. Review: the pull request answers the eight points, and the **code-review** skill treats the feature as High depth.
