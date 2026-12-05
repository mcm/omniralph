---
"@omniralph/agent": minor
---

Agents can run a looped review's new `deslop` check type, which flags AI-generated code slop a change introduced: comments a person wouldn't write or that don't match the file, defensive checks and try/catch blocks the surrounding code doesn't use, casts to `any` that get around type errors, and other style that doesn't match the file. A deslop pass reports these as low-severity `correctness` findings, with a suggested replacement where it can offer one, and never changes the PR's code; its verifier confirms a slop finding when the head has the slop and the change introduced it. Deslop pass runs and their verification runs need this release (`DESLOP_CHECK_MIN_AGENT_VERSION`), so older agents leave them queued. The other check types' prompts and verification are unchanged.
