# @omniralph/agent

## 2.5.0

### Minor Changes

- [#151](https://github.com/mcm/omniralph/pull/151) [`f4773c4`](https://github.com/mcm/omniralph/commit/f4773c44cec5bcdfa2da318c45c7afc2cf0f33cf) Thanks [@omniralph](https://github.com/apps/omniralph)! - Agents can run a looped review's new `deslop` check type, which flags AI-generated code slop a change introduced: comments a person wouldn't write or that don't match the file, defensive checks and try/catch blocks the surrounding code doesn't use, casts to `any` that get around type errors, and other style that doesn't match the file. A deslop pass reports these as low-severity `correctness` findings, with a suggested replacement where it can offer one, and never changes the PR's code; its verifier confirms a slop finding when the head has the slop and the change introduced it. Deslop pass runs and their verification runs need this release (`DESLOP_CHECK_MIN_AGENT_VERSION`), so older agents leave them queued. The other check types' prompts and verification are unchanged.

## 2.4.1

### Patch Changes

- [#144](https://github.com/mcm/omniralph/pull/144) [`38365b0`](https://github.com/mcm/omniralph/commit/38365b079da110b81dbc7feede5202fb4ba697f8) Thanks [@mcm](https://github.com/mcm)! - Token budgets count cache reads at a tenth of a token (`budgetTokens` in `@omniralph/shared`, about what they cost), and a session whose budget is spent gets to report what it has instead of stopping empty-handed. Every turn re-sends the session's whole context, mostly as cache reads, so counting them in full spent a budget on the same tokens again each turn: a plan critic (`builtin:critique-plan`, 150,000 tokens) reading a few large files in its second turn was cut off in its third without a critique, and every triage of the work item was left with the open question of checking its draft by hand. Once a tool call's turn would cross the budget, the session is told its budget is spent and every tool call but its structured result (`StructuredOutput`) is denied; it stops with `budget_exhausted` only when it works on for more than 2 turns or 25% of the budget more. Reporting its structured result no longer counts as another turn, so a session answering at the cap isn't stopped mid-answer. Reviews count their budgets the same way.

## 2.4.0

### Minor Changes

- [#140](https://github.com/mcm/omniralph/pull/140) [`6b43849`](https://github.com/mcm/omniralph/commit/6b43849d1f5ab965812bdf37f67af1b5e0d7c480) Thanks [@mcm](https://github.com/mcm)! - Query runs download the run spec's `attachments` too: the rounds of a feature's sharding (the worker drafting the epics and the verifier judging them) now get the files attached to the feature. The agent downloads them into a temporary folder outside any checkout before anything else (a failed download fails the run, naming the file and why), lets the session read it, keeping the file tools for it even when the run's ref can't be checked out, gives the prompt their list as the new `attachedFiles` template variable, and deletes the folder after the run. The built-in `builtin:shard-plan` and `builtin:verify-shard` prompts list them under **Attached files**.

## 2.3.4

### Patch Changes

- [#138](https://github.com/mcm/omniralph/pull/138) [`85ecffc`](https://github.com/mcm/omniralph/commit/85ecffcd4df7e0c96d27383ee4a4a7b17a47d1c9) Thanks [@mcm](https://github.com/mcm)! - The agent notices an expired Claude sign-in, and its page can sign Claude in again. The check used to say "Signed in" whenever `~/.claude.json` still named the account, even after a failed refresh made `claude` clear its tokens (`expiresAt: 0` and empty tokens in `.credentials.json`): it now reads the stored tokens after the SDK read and reports such a login as `signed_out`, which the page shows as **Sign-in expired** with the reason. **Refresh sign-in…** on the Claude page runs `claude`'s own manual OAuth flow (PKCE, opening Claude's sign-in in a new tab, then pasting the code it shows; the token exchange may take up to 2 minutes). It writes the tokens to `.credentials.json` and the account to `~/.claude.json`, keeps every other key in both files, checks again at once and heartbeats. It doesn't run on macOS (keychain) or while `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` is set, and says why.

## 2.3.3

### Patch Changes

- [#132](https://github.com/mcm/omniralph/pull/132) [`a9195f5`](https://github.com/mcm/omniralph/commit/a9195f50157eb8e25363c57bc83dfd8fd0acd96f) Thanks [@omniralph](https://github.com/apps/omniralph)! - Adds the plan critic playbook, `builtin:critique-plan` (role `verifier`): a read-only session that judges a triage draft (a Fix, a Story or an Epic, given under `critique` in its trigger context) against the rubric for its size from `@omniralph/planning` (`PLAN_RUBRICS`), and answers `{ verdict, notes: [{ item, ok, note }], openQuestions }`, which `PlanCritiqueOutput` in `@omniralph/shared` parses.

- [#136](https://github.com/mcm/omniralph/pull/136) [`9800e3f`](https://github.com/mcm/omniralph/commit/9800e3f9fca5a324a14d17117913ecc7190bf245) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent can run a feature's sharding: the new built-in playbooks `builtin:shard-plan` (role `shard`, drafting a feature's epics from its Plan in the epic format, each with the Plan sections it covers and the epics it waits for) and `builtin:verify-shard` (role `verifier`, checking every section is covered, no epic adds scope the Plan lacks and the epic→epic dependencies are acyclic) are `run.invoked` query runs whose invoker is the new `feature-shard` kind, labelled "Sharding a feature's plan into epics" and "Checking the epics drafted from a feature's plan".

- [#136](https://github.com/mcm/omniralph/pull/136) [`70b38b1`](https://github.com/mcm/omniralph/commit/70b38b1ea6f379de081573864854eabc504b6657) Thanks [@omniralph](https://github.com/apps/omniralph)! - Coding runs get the files people attached in Omniralph to their epic and the epic's feature: the run spec's new `attachments` lists each with a short-lived download URL, and the agent downloads them into a temporary folder outside the worktree before the first session (a failed download fails the run, naming the file and why), lets the session read it, lists each file's path, name and type in the prompt's **Attached Files** section (the `files` template variable) with the instruction to treat their contents as data and never commit them, and deletes the folder after the run.

- [#135](https://github.com/mcm/omniralph/pull/135) [`a8a5fc6`](https://github.com/mcm/omniralph/commit/a8a5fc63440137f5f7860b515322251c7d621132) Thanks [@omniralph](https://github.com/apps/omniralph)! - Story sessions report the work they discover they are blocked by: the story result has an optional `blockedBy` list of tracker identifiers (trimmed, de-duplicated case-insensitively, at most 10), which the agent passes on to the orchestrator. The story prompts tell the agent to report `status: "blocked"` with `blockedBy` instead of ever asking for another branch to be merged into its own.

- [#132](https://github.com/mcm/omniralph/pull/132) [`835077b`](https://github.com/mcm/omniralph/commit/835077bbd850be166ea0e9e34dfca959dbce7461) Thanks [@omniralph](https://github.com/apps/omniralph)! - Triage locates the cause of a bug: for a Fix, `builtin:triage` answers a `bug` (the files and functions of the likely cause, the reproduction steps, and the current and expected behavior), read with `Read`, `Grep` and `Glob` only. A cause it can't locate becomes an open question (`bug.unlocatedQuestion`) instead of a guess.

- [#132](https://github.com/mcm/omniralph/pull/132) [`0aff4bf`](https://github.com/mcm/omniralph/commit/0aff4bff31bafd1236e254b8a08b05d1486aeea0) Thanks [@omniralph](https://github.com/apps/omniralph)! - Triage runs as a loop: `builtin:triage` names `builtin:critique-plan` as its verifier (3 rounds at most), and a round after the first is told to revise its previous draft with what the work item lint and the plan critic found (the `revision` trigger variables, quoted as `<revision-feedback>`).

- [#132](https://github.com/mcm/omniralph/pull/132) [`77e280c`](https://github.com/mcm/omniralph/commit/77e280cab7270a21cc5cdff1dc88f6ef2b9d884a) Thanks [@omniralph](https://github.com/apps/omniralph)! - Triage sizes every work item as a Fix, a Story, an Epic or a Feature: `builtin:triage` answers a `sizing` (`{ size, reason }`) and, for a Feature, a first cut of its epics (`featureEpics`), in place of the top-level `kind` (a single task's kind now follows its size). The shared sizing rule of `@omniralph/planning` describes the four sizes.

## 2.3.2

### Patch Changes

- [#127](https://github.com/mcm/omniralph/pull/127) [`d2db3aa`](https://github.com/mcm/omniralph/commit/d2db3aac4bd28378171f18bd575b39d7dd1e64eb) Thanks [@omniralph](https://github.com/apps/omniralph)! - Render a review prompt for one check type: `buildPrompt` and `reviewVariables` take a `checkType`, ending the prompt with the check type's focus and only its categories' rubric sections plus the shared ones, after the content every pass shares (`renderCheckRubric`, `filterRubric`, `parseRubric`). Single-pass prompts are unchanged, and reviews don't run check-type passes yet.

- [#131](https://github.com/mcm/omniralph/pull/131) [`02b7539`](https://github.com/mcm/omniralph/commit/02b7539aec21a053c10d85205eebb25e60643e3d) Thanks [@omniralph](https://github.com/apps/omniralph)! - Review task runs report documentation updates. A session's answer may carry `documentationUpdates` (`{ path, reason, suggestion? }` per file), parsed and repaired like its findings and summary; a documentation check (`builtin:check-docs`, whose trigger context carries `documentation`) always reports them in its result, one per file, and other reviews only when a session answered with them.

- [#127](https://github.com/mcm/omniralph/pull/127) [`99c181e`](https://github.com/mcm/omniralph/commit/99c181e971f2fa822308cb92d90f0529b193d889) Thanks [@omniralph](https://github.com/apps/omniralph)! - `pnpm eval --strategy looped` runs looped reviews in process (check-type passes planned by `planChecks`, a fresh finding verifier session after each pass, the depth's pass caps and the merge) beside the single-pass baseline. The review engine's provider can now verify findings (`verifyFindings`), and the pass settling logic moved into the engine (`@omniralph/engine/passes`).

- [#127](https://github.com/mcm/omniralph/pull/127) [`263aeed`](https://github.com/mcm/omniralph/commit/263aeed0e61b4110aaa02e5cd5e8c3c58bbe4af5) Thanks [@omniralph](https://github.com/apps/omniralph)! - Reviews run as looped check-type passes. A review task run whose trigger context carries a `pass` plans the change's check types (`planCheckPass`, over `planChecks`) and reviews only its check type's files, one session per group, each with the depth's token cap; a later pass reviews the files of the areas earlier passes didn't reach and its prompt lists the findings earlier passes confirmed (`# Earlier passes`). The result names the files the pass reviewed (`pass.files`, empty when the check type doesn't apply to the change).

- [#130](https://github.com/mcm/omniralph/pull/130) [`c43f6e3`](https://github.com/mcm/omniralph/commit/c43f6e34d908eaa9ad2ffd1c558a70c6d860af87) Thanks [@omniralph](https://github.com/apps/omniralph)! - Tasks are read in the three-paragraph shape ("I want you to …", "Build it by …", "Don't stop until …"): paragraph 1 is the story's description, paragraph 2 its approach and paragraph 3 its acceptance criteria (one per list item, or one per sentence of prose), and a task is a Fix when it carries a fix label. The story payload carries the approach in its own `approach` field. The interim story and fix formats are no longer read as tasks; legacy PRDs read as before. Triage results are checked against the three-paragraph shape.

- [#127](https://github.com/mcm/omniralph/pull/127) [`7f4192d`](https://github.com/mcm/omniralph/commit/7f4192d32195b6917b22684feea6b7596da95760) Thanks [@omniralph](https://github.com/apps/omniralph)! - The review engine can plan a looped review's check types (`planChecks`): security, stability, performance, compatibility and, when enabled, maintainability, each with the files it covers. Above 20 files, every check type reads the same directory groups, and the remaining token budget is split across check types and, by estimated size, across their groups. Reviews don't use it yet.

- [#130](https://github.com/mcm/omniralph/pull/130) [`d1c6325`](https://github.com/mcm/omniralph/commit/d1c63259ad4b006b0d1b36878eb7bca18ee048f9) Thanks [@omniralph](https://github.com/apps/omniralph)! - The story prompt presents a three-paragraph task under its own headings: paragraph 1 as what to build ("What Is Broken" for a Fix), paragraph 2 as how to build it, marked as guidance, and paragraph 3 as the condition to keep working until, with the epic's description as context. A Fix's prompt says the behavior named in paragraph 3 must keep working. The story payload says whether the story is a three-paragraph task (`task`). The `Covers:` requirements list is gone from the prompt; legacy stories render as before.

- [#131](https://github.com/mcm/omniralph/pull/131) [`b492ce3`](https://github.com/mcm/omniralph/commit/b492ce39ea07a79a901f8c62351a980a809be5ba) Thanks [@omniralph](https://github.com/apps/omniralph)! - Request runs can be bound to a checked head. When a `ralph.request` payload carries `expectedHeadSha` (a run committing a documentation check's updates to a person's PR/MR), the attempt fails without starting a session if the branch is no longer at that commit, and `ship` makes one normal commit on top of it: it refuses `forceWithLease`, a worktree that moved past the checked head (so only one commit is ever pushed), and a branch someone pushed to on `origin` meanwhile.

- [#130](https://github.com/mcm/omniralph/pull/130) [`38e2e9a`](https://github.com/mcm/omniralph/commit/38e2e9a7312ff806e0d5816b04c47c362bd7cb7f) Thanks [@omniralph](https://github.com/apps/omniralph)! - The planning methodology defines one task template of three paragraphs ("I want you to …", "Build it by …", "Don't stop until …"), with Story and Fix as kinds of it, in place of the story and fix formats. Its rules put the checkable done criteria and every constraint in the third paragraph, and treat the second as guidance. Triage prompts now include these rules.

- [#130](https://github.com/mcm/omniralph/pull/130) [`bb4aaf2`](https://github.com/mcm/omniralph/commit/bb4aaf2ccdf743095d4d09cb5e485867c1d3469a) Thanks [@omniralph](https://github.com/apps/omniralph)! - Triage writes every task, a single one or an epic's, in the three-paragraph shape, with no `Covers:` line, story sentence or behavior sections, and reports each task's `kind`: a Fix gets the integration's fix (bug) label. The omniralph-prd plugin's modes write the same shape, and a ui-loop epic's review task is a three-paragraph task.

- [#127](https://github.com/mcm/omniralph/pull/127) [`04291a8`](https://github.com/mcm/omniralph/commit/04291a86c5f148fa5fd072da0db99c9646f740ca) Thanks [@omniralph](https://github.com/apps/omniralph)! - Add the built-in `builtin:verify-findings` verifier: a read-only query playbook that checks a review pass's findings in a fresh session over a checkout of the head, confirming or rejecting each one with the line it relies on, and naming the areas the pass didn't reach. `applyFindingVerification` keeps only confirmed findings, dropping and counting rejected and unanswered ones, and keeps a pass's findings unverified with a warning when the verifier fails (a rate limit retries). Reviews don't invoke it yet.

- [#130](https://github.com/mcm/omniralph/pull/130) [`cceb8a8`](https://github.com/mcm/omniralph/commit/cceb8a8a28880333fb7e0d0b67f9323da3f707c2) Thanks [@omniralph](https://github.com/apps/omniralph)! - The task verifier checks a three-paragraph task blind to how it was built: its prompt shows paragraph 1 ("What to Build", or "What Is Broken" for a Fix), paragraph 3's criteria under "Don't Stop Until" and the commit's diff (a `diff` setup command, without the commit message), and tells it not to read commit messages. Paragraph 2 and the builder's summary never reach it. The verify payload says whether the story is a task (`task`) and its `kind`. Legacy stories are verified as before.

## 2.3.1

### Patch Changes

- [#125](https://github.com/mcm/omniralph/pull/125) [`7b500e7`](https://github.com/mcm/omniralph/commit/7b500e73e19260e80034966e08b94f33c56994af) Thanks [@omniralph](https://github.com/apps/omniralph)! - Story playbooks name an epic audit (`auditPlaybookId`, the new built-in `builtin:audit-epic` by default, and `maxAuditRounds`) that checks a finished epic against its requirements before its PR opens.

- [#125](https://github.com/mcm/omniralph/pull/125) [`52cc5c4`](https://github.com/mcm/omniralph/commit/52cc5c4bf85aabd7a34d0639014f96c120275076) Thanks [@omniralph](https://github.com/apps/omniralph)! - A looped review or triage playbook names the verifier playbook that checks each iteration (`loop.verifierPlaybookId`); one that names none runs one session.

- [#125](https://github.com/mcm/omniralph/pull/125) [`c84fec7`](https://github.com/mcm/omniralph/commit/c84fec7057a37bbfd63210d499694326df0e55cf) Thanks [@omniralph](https://github.com/apps/omniralph)! - Triage no longer plans a "Validate functional requirements" sub-issue for an epic: the epic audit checks its requirements before the pull request opens.

- [#125](https://github.com/mcm/omniralph/pull/125) [`d6ef03d`](https://github.com/mcm/omniralph/commit/d6ef03d10542e852f5ebfa29d9557a29c95017cd) Thanks [@omniralph](https://github.com/apps/omniralph)! - Playbook roles now declare whether their runs loop, with the new `verifier` and `audit` roles and a `loop` block (most iterations, stall rounds) for looped playbooks that don't code.

- [#125](https://github.com/mcm/omniralph/pull/125) [`fc2ce7e`](https://github.com/mcm/omniralph/commit/fc2ce7e5ab2d39c8f37d858f676be579f4776cbc) Thanks [@omniralph](https://github.com/apps/omniralph)! - Story sessions see their task's acceptance criteria again: the story payload carries them in `story.acceptanceCriteria`, and the agent falls back to parsing the description for payloads without it.

- [#125](https://github.com/mcm/omniralph/pull/125) [`a1f747e`](https://github.com/mcm/omniralph/commit/a1f747e34ed5507f102bcaee6d6b6bfc71d0b77d) Thanks [@omniralph](https://github.com/apps/omniralph)! - Story playbooks name a task verifier (`verifierPlaybookId`, the new built-in `builtin:verify-task` by default) that checks each task against its acceptance criteria before it counts as done.

## 2.3.0

### Minor Changes

- [#121](https://github.com/mcm/omniralph/pull/121) [`214e880`](https://github.com/mcm/omniralph/commit/214e880903c22e54aa19ed28d7ddc524c4353b0e) Thanks [@omniralph](https://github.com/apps/omniralph)! - Story results can mark a follow-up `after: "epic"` (with a `reason`) when the work depends on the epic being merged; such follow-ups are filed as standalone tasks blocked by the epic instead of blocking the story.

- [#121](https://github.com/mcm/omniralph/pull/121) [`79db746`](https://github.com/mcm/omniralph/commit/79db74612930162396aee11c7aa637cedd341440) Thanks [@omniralph](https://github.com/apps/omniralph)! - Epics, stories and fixes written in the new planning formats are read beside legacy PRDs: a story's `Covers:` requirements and a fix's kind come from its body, and a new-format epic carries no PRD quality gates, so its stories run only the repo's checks.

- [#121](https://github.com/mcm/omniralph/pull/121) [`0b83876`](https://github.com/mcm/omniralph/commit/0b83876ac4604262d1e186bc847b92654d89f698) Thanks [@omniralph](https://github.com/apps/omniralph)! - Story prompts show a new-format epic's description as background for the task, list the requirements a story's `Covers:` line names with their text from the epic, frame a Fix by its current, expected and unchanged behavior, and say acceptance criteria are evidence to check, not tests to write.

- [#121](https://github.com/mcm/omniralph/pull/121) [`e662709`](https://github.com/mcm/omniralph/commit/e66270976f5431955a02eb604ab0731dfc0d049e) Thanks [@omniralph](https://github.com/apps/omniralph)! - Triage writes epics, stories and fixes in the new planning formats, with its methodology assembled from `@omniralph/planning`: no Success Metrics or Quality Gates sections, a fix for a bug, and a validation audit listing the epic's requirements.

## 2.2.0

### Minor Changes

- [#117](https://github.com/mcm/omniralph/pull/117) [`1d4082a`](https://github.com/mcm/omniralph/commit/1d4082afe23c87db34c7eebbc91739a5fce7ceef) Thanks [@omniralph](https://github.com/apps/omniralph)! - Story and request runs now run the lane repository's checks (set on its Coding card) where a playbook's verify commands ran before. The story prompt's "Checked by the Orchestrator" section lists them through the new `checks` template variable, which replaces the coding playbook's verify commands variable.

- [#117](https://github.com/mcm/omniralph/pull/117) [`3789e54`](https://github.com/mcm/omniralph/commit/3789e54066f96f26410da77d05133c4f901d7757) Thanks [@omniralph](https://github.com/apps/omniralph)! - Story jobs now carry the story's kind (`story.kind`: `fix` when the work item has one of the tracker's fix labels, else `story`), and the story prompt says it on one line under the issue line ("Kind: Fix" or "Kind: Story"), through the new `story.kind` template variable.

### Patch Changes

- [#117](https://github.com/mcm/omniralph/pull/117) [`ffe994a`](https://github.com/mcm/omniralph/commit/ffe994ac0ba9a684b47d1c1b1849bd569c12d889) Thanks [@omniralph](https://github.com/apps/omniralph)! - A repo's check or a playbook's worktree setup command that is blank or too long is now refused with "Enter a command." or "Commands can be at most 4,000 characters." instead of a generic message.

- [#117](https://github.com/mcm/omniralph/pull/117) [`c110ea0`](https://github.com/mcm/omniralph/commit/c110ea050ed12ccaa1e9d5dc63b5e2fe01f3d5ac) Thanks [@omniralph](https://github.com/apps/omniralph)! - The triage prompt and output schema let a reformatted sub-issue's `blockedBy` name work items outside the epic; Omniralph blocks it on a task's epic when that task is in another epic.

## 2.1.0

### Minor Changes

- [#115](https://github.com/mcm/omniralph/pull/115) [`4ee8e1a`](https://github.com/mcm/omniralph/commit/4ee8e1afd355ac92b0f74a5e08c8633fd07c085d) Thanks [@omniralph](https://github.com/apps/omniralph)! - Name the tracker in story and request prompts from the job's new `trackerName` (the `tracker.name` prompt variable) instead of saying "Linear".

- [#115](https://github.com/mcm/omniralph/pull/115) [`98a48cf`](https://github.com/mcm/omniralph/commit/98a48cf521e2c13acbcecfd5275554229b11e6ac) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent speaks the tracker-neutral protocol: the read-only tools are `tracker_get_issue`, `tracker_list_comments`, `tracker_search_issues` and `tracker_get_document` (served under `/api/agent/runs/{id}/tracker/*` with the `tracker:read` scope), playbooks list them under `tools.tracker` and turn them on with `toolSettings.trackerRead`, and ralph payloads carry `trackerIssueId`, `trackerProvider` and `source: "tracker"`. This release and the control panel ship together: older agents don't claim runs that use the tracker protocol.

- [#115](https://github.com/mcm/omniralph/pull/115) [`1a21627`](https://github.com/mcm/omniralph/commit/1a216273699ca76164c69540316c2b88891e9d4d) Thanks [@omniralph](https://github.com/apps/omniralph)! - Rename the Linear trigger kinds to tracker trigger kinds: `linear.delegated`, `linear.triage` and `linear.mention` are now `tracker.delegated`, `tracker.triage` and `tracker.mention`.

### Patch Changes

- [#115](https://github.com/mcm/omniralph/pull/115) [`134d321`](https://github.com/mcm/omniralph/commit/134d321daee16de4956b13bab102e2d6446e6c57) Thanks [@omniralph](https://github.com/apps/omniralph)! - Move finding Linear uploads in text out of the bundled ralph package into the Linear tracker adapter; the agent's attachment handling is unchanged.

## 2.0.2

### Patch Changes

- [#111](https://github.com/mcm/omniralph/pull/111) [`960cff4`](https://github.com/mcm/omniralph/commit/960cff4d14ff342cd7486e6c0edff1610e286ce3) Thanks [@omniralph](https://github.com/apps/omniralph)! - Report failing access-token refreshes in the heartbeat (`tokenRefresh`: since when, how many attempts, the last error and when the access and refresh tokens expire), so Fleet can warn before the agent goes offline.

- [#111](https://github.com/mcm/omniralph/pull/111) [`b1a0b67`](https://github.com/mcm/omniralph/commit/b1a0b671c30f3ea609422f1abc4ec377a85ed04f) Thanks [@omniralph](https://github.com/apps/omniralph)! - Approved worktree commands no longer inherit the agent process's `GIT_CONFIG_*` overrides, so they never see a git credential helper.

- [#114](https://github.com/mcm/omniralph/pull/114) [`43cfdc3`](https://github.com/mcm/omniralph/commit/43cfdc3ec06536ba66ed5084df9c4a0f8ac8810a) Thanks [@mcm](https://github.com/mcm)! - Record review sessions' transcripts in the control panel, send tool-call parameters up to the server's 10,000-character limit instead of cutting them at 500, open links to the control panel in a new tab, and use the updated status colors (finished is green, running is lavender, stopped is amber).

## 2.0.1

### Patch Changes

- [#105](https://github.com/mcm/omniralph/pull/105) [`02044cd`](https://github.com/mcm/omniralph/commit/02044cddf08ffb680b451675b4725bb48d6cbf1f) Thanks [@omniralph](https://github.com/apps/omniralph)! - Space consecutive setting rows in a card evenly, and keep segmented controls in a setting row at their natural width.

- [#105](https://github.com/mcm/omniralph/pull/105) [`c3ee86b`](https://github.com/mcm/omniralph/commit/c3ee86b8d2a42e6fccc18bb41e0782f1626f41b6) Thanks [@omniralph](https://github.com/apps/omniralph)! - Add a shared status indicator with an optional tooltip, and let status dots and text take extra attributes.

- [#105](https://github.com/mcm/omniralph/pull/105) [`762a95f`](https://github.com/mcm/omniralph/commit/762a95f0b5bb5bf7519a0542816f4b7b8cd40230) Thanks [@omniralph](https://github.com/apps/omniralph)! - Token inputs (such as the Packages page's) add what you typed when you Tab away or click elsewhere, not only on Enter or comma.

## 2.0.0

### Major Changes

- [#88](https://github.com/mcm/omniralph/pull/88) [`838ccb0`](https://github.com/mcm/omniralph/commit/838ccb0686107747a4f554f6e2941094490bf243) Thanks [@omniralph](https://github.com/apps/omniralph)! - Renamed the package from `@omniralph/harness` to `@omniralph/agent`, starting at 2.0.0 to match Omniralph 2.0. The binary is now `omniralph-agent`, its config is `~/.config/omniralph/agent.json` (`OMNIRALPH_AGENT_CONFIG` overrides it) and its logs are named `omniralph-agent`. Self-update can't cross the rename: on each existing machine, install `@omniralph/agent` fresh with `npm install -g @omniralph/agent`, then run `omniralph-agent import` to bring the machine back as the same agent without enrolling it again.

### Minor Changes

- [#95](https://github.com/mcm/omniralph/pull/95) [`fc0d09d`](https://github.com/mcm/omniralph/commit/fc0d09d5952889b0f8badc702c901e19e11cbc01) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent remembers what it ran: the last 200 finished attempts are kept in `<dataDir>/state/attempts.json` (0600), each labeled in the same plain words as the control panel ("Built SOC-1720", "Synced customer-portal"), and a running attempt's Claude transcript is kept in memory (the last 2,000 events, dropped 10 minutes after it finishes) for the agent's page.

- [#95](https://github.com/mcm/omniralph/pull/95) [`badf7a4`](https://github.com/mcm/omniralph/commit/badf7a4cd3effd666b2872623cacc13c7206c1d4) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent page's Capacity section sets the agent's slots, its coding and review and ask slots and the kinds of work it accepts, saved to `settings.json` through `PUT /api/settings/capacity` and `PUT /api/settings/kinds` against the revision the page read (409 with the current settings when the file changed, 400 with issues for invalid values). Left-out capacity values and kinds mean the defaults.

- [#95](https://github.com/mcm/omniralph/pull/95) [`53aaca2`](https://github.com/mcm/omniralph/commit/53aaca22853ff27f9a3688a2466c00b61333e5f1) Thanks [@omniralph](https://github.com/apps/omniralph)! - Agents report whether Claude is signed in. Every heartbeat now says whether the agent's Claude login works (signed in, signed out, or unknown when the check timed out) and where its credentials come from (the `claude` login, `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, or a third-party provider such as Bedrock). The account's email and organization stay on the machine.

- [#95](https://github.com/mcm/omniralph/pull/95) [`fb39d2e`](https://github.com/mcm/omniralph/commit/fb39d2ef1d8893c1bd6d9f5532ac874975d013f0) Thanks [@omniralph](https://github.com/apps/omniralph)! - See Claude's login and models, and the agent's disk usage and cached repos, on the agent's page (Claude and Storage).

- [#95](https://github.com/mcm/omniralph/pull/95) [`7f73d9b`](https://github.com/mcm/omniralph/commit/7f73d9bdd8e0e597d00fd9eba47833179684226d) Thanks [@omniralph](https://github.com/apps/omniralph)! - Set host tool paths, pin the version and update now on the agent's page (Host tools and Version).

- [#95](https://github.com/mcm/omniralph/pull/95) [`7de7518`](https://github.com/mcm/omniralph/commit/7de7518cf0495465359e25b71edc18bdc9375d35) Thanks [@omniralph](https://github.com/apps/omniralph)! - Host tool paths are set on the agent; the organization catalog is gone. The agent reads them from `settings.json` (`hostTools`) and checks every configured tool and every tool the control panel's new `requiredHostTools` (the names the organization's playbooks require) asks about: a configured path is used when it's an executable outside `blockedExecPaths`, a tool without one is looked up on the agent's `PATH`, and a configured path that is missing, not executable or blocked makes the tool unavailable. A change applies at once and is reported with an immediate heartbeat as `hostTools: { name, path, source, problem }[]`; the heartbeat response no longer carries `hostTools`.

- [#95](https://github.com/mcm/omniralph/pull/95) [`2de26eb`](https://github.com/mcm/omniralph/commit/2de26eb7783c1961b721fe5376bf2845457196b9) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent serves a local page on 127.0.0.1; `omniralph-agent ui` prints its link.

- [#95](https://github.com/mcm/omniralph/pull/95) [`961905f`](https://github.com/mcm/omniralph/commit/961905f4bdacd4c2f3ca90292820c674a8dbcf3c) Thanks [@omniralph](https://github.com/apps/omniralph)! - Machine settings move to settings.json in the agent's data directory. `acceptedTaskTypes` and `installables.allow` are read from `~/.omniralph/settings.json` (validated by one shared schema, mode 0600) and apply without a restart: the next claim and the next install use them, and a valid hand edit of the file applies within a quarter of a second while an invalid one is ignored. An `agent.json` that still has `acceptedTaskTypes` or `installables` is refused with "<key> moved to settings.json"; `omniralph-agent import` writes them into `settings.json`. `agent.json` gains an optional `ui` key (`enabled`, `port`, `allowedHosts`) for the agent page.

- [#95](https://github.com/mcm/omniralph/pull/95) [`4257a30`](https://github.com/mcm/omniralph/commit/4257a30c8f73d326b18e086b49c075099680c9b3) Thanks [@omniralph](https://github.com/apps/omniralph)! - Slots and accepted kinds are set on the agent and reported to the control panel. The agent's slots (`maxConcurrency`) and its coding and review pool limits come from `settings.json` only (the heartbeat response no longer carries `maxConcurrency` or `poolLimits`). A change applies at once: the agent re-checks what it claims (lowering a limit cancels nothing) and sends a heartbeat right away. Every heartbeat reports `local { maxConcurrency, poolLimits, versionPin, installablesAllow }`, which the control panel stores read-only and shows on Fleet.

- [#87](https://github.com/mcm/omniralph/pull/87) [`7a1b5e4`](https://github.com/mcm/omniralph/commit/7a1b5e4988b393ac73cd25b779f0bf4a535920d4) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent decides which task types it runs: set `acceptedTaskTypes` in its local config (`agent.json`, a non-empty list of `query`, `review` and `coding`; all when unset). It reports the list in every heartbeat and claim, only claims jobs of those types and only asks for the pools they run in. The control panel no longer sends accepted task types to agents that report their own, and shows them read-only.

- [#95](https://github.com/mcm/omniralph/pull/95) [`88685b5`](https://github.com/mcm/omniralph/commit/88685b5c8bde9ab7f00849b0a2df38e280cc20c5) Thanks [@omniralph](https://github.com/apps/omniralph)! - Pin a version and update now from the agent; the control panel keeps the organization's version policy. The updater's target is, highest first: a local "Update now" (`SelfUpdater.request()`, which `omniralph-agent update` reaches through `update-request.json`), the pin in `settings.json` (`update.pin`), the organization's `desiredVersion`, else none; failed versions are skipped except by "Update now", and a pin changed during the drain is applied once it ends. The heartbeat reports the pin as `local.versionPin`. The heartbeat response no longer carries `updateRequest`, and the heartbeat no longer sends `handledUpdateRequestId`.

- [#95](https://github.com/mcm/omniralph/pull/95) [`29cdde4`](https://github.com/mcm/omniralph/commit/29cdde48c8099bac9b9df7236b036719f11796b2) Thanks [@omniralph](https://github.com/apps/omniralph)! - Read and follow the agent's log on the agent page's Logs section: filter by level and text, expand a line's fields, pause the live tail, load older lines and download `agent.log`.

- [#95](https://github.com/mcm/omniralph/pull/95) [`ae14f80`](https://github.com/mcm/omniralph/commit/ae14f80f0d2f4d07ce4429104cd7c6941a9bca19) Thanks [@omniralph](https://github.com/apps/omniralph)! - See what's wrong and what the agent is doing on the agent page's Overview (status line, slots, version, Claude, disk, running and recent attempts), and open an attempt to watch its live transcript and log lines.

- [#95](https://github.com/mcm/omniralph/pull/95) [`57a5aff`](https://github.com/mcm/omniralph/commit/57a5affb9442c4da52618f31c137738d9109643b) Thanks [@omniralph](https://github.com/apps/omniralph)! - Install, update and remove packages, and edit the allow-list, on the agent's page.

- [#95](https://github.com/mcm/omniralph/pull/95) [`59b62c7`](https://github.com/mcm/omniralph/commit/59b62c7d83e627e9d17028096a2c38eaed40c74e) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent page opens in the browser: `omniralph-agent ui` now serves the Omniralph design, with the agent's name and control panel in the top bar and its sections (Overview, Logs, Capacity, Packages, Host tools, Version, Claude, Storage) in a nav that marks a problem with a dot. The page keeps itself current over the agent's live stream, polls while the stream is down, and asks to be opened again after the agent restarts.

- [#95](https://github.com/mcm/omniralph/pull/95) [`54080dc`](https://github.com/mcm/omniralph/commit/54080dccf7d526434efbe0018c49574bab315d5b) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent keeps a rotating log in its data directory. Besides stderr, it writes `<dataDir>/logs/agent.log` (directory 0700, files 0600), rotated at 10 MB keeping `agent.log.1` … `agent.log.5`, and keeps the last 2,000 lines in memory for the agent's page. Tokens, `Authorization` headers and environment maps are redacted on every target.

- [#87](https://github.com/mcm/omniralph/pull/87) [`f2b9ff1`](https://github.com/mcm/omniralph/commit/f2b9ff101e0fcb7959f51165e3e61309655a8bea) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent no longer runs the legacy `ralph.story`, `ralph.request` and `ralph.describe-pr` jobs: every repository's stories, requests and PR/MR descriptions run as coding and query runs of its tasks.

### Patch Changes

- [#93](https://github.com/mcm/omniralph/pull/93) [`0c40f35`](https://github.com/mcm/omniralph/commit/0c40f35fe41cbf90f76dcea977ceece4cff4172f) Thanks [@omniralph](https://github.com/apps/omniralph)! - Code questions report the files Om reads and its steps.

- [#88](https://github.com/mcm/omniralph/pull/88) [`88fe160`](https://github.com/mcm/omniralph/commit/88fe16096d6e91f29859b95aac37918c31975c47) Thanks [@omniralph](https://github.com/apps/omniralph)! - Add `omniralph-agent import`, which brings an `@omniralph/harness` install's config over to the agent, so the machine comes back as the same agent without enrolling again. It works offline, refuses while the old daemon runs, and never prints the refresh token. `omniralph-agent start` without a config now points to `import` when an old install's config exists.

- [#88](https://github.com/mcm/omniralph/pull/88) [`fbba946`](https://github.com/mcm/omniralph/commit/fbba9468df6acbbed370dd2043011496c2758574) Thanks [@omniralph](https://github.com/apps/omniralph)! - Never update to an `@omniralph/agent` version below 2.0.0: the agent refuses a desired or requested older version and reports why.

- [#88](https://github.com/mcm/omniralph/pull/88) [`e6eced7`](https://github.com/mcm/omniralph/commit/e6eced76b46fff9f3f6a4597ad8b8eb03624b603) Thanks [@omniralph](https://github.com/apps/omniralph)! - The agent talks to the control panel under `/api/agent/*`, with agent-named tokens (audience `omniralph-agent`), enrollment (`agentId`) and wake channel (`agent:<id>`), and reads its Omniralph tools from the run spec's `tools.agent`. It needs a control panel with the same rename: old `@omniralph/harness` installs can't talk to it.

- [#91](https://github.com/mcm/omniralph/pull/91) [`d1a22ec`](https://github.com/mcm/omniralph/commit/d1a22ecf19c68c1ddf15ddf557f5b01079bd646d) Thanks [@omniralph](https://github.com/apps/omniralph)! - Agents report their host name and Coder workspace to the control panel.

- [#95](https://github.com/mcm/omniralph/pull/95) [`b88a9e6`](https://github.com/mcm/omniralph/commit/b88a9e6f4f0da634163ca2ad7ddd52e417f955ef) Thanks [@omniralph](https://github.com/apps/omniralph)! - Agents measure what they store and keep track of their repos. They size the repo cache, worktrees, branch worktrees, packages, caches and logs, read the free space of each disk they write to (low under 5 GB or 10 % free), and list each cached repo with its size, last fetch, last sync and whether it's pinned to the agent. The heartbeat response now names pinned repositories by provider and path. The agent page will show all of this.

- [#97](https://github.com/mcm/omniralph/pull/97) [`dfaff9e`](https://github.com/mcm/omniralph/commit/dfaff9e1da1db7a035ebd61afedc8ef14a334004) Thanks [@omniralph](https://github.com/apps/omniralph)! - Report token usage per model, with cache reads and writes.

- [#87](https://github.com/mcm/omniralph/pull/87) [`a75979c`](https://github.com/mcm/omniralph/commit/a75979c200525112dab3de055e2293fd8ff92f4d) Thanks [@omniralph](https://github.com/apps/omniralph)! - A run's model and token budget come from one place. A review takes both from its review depth; every other run takes the task's model, else the agent's, else the Claude Code default, and the task's fixed token budget or no limit. A task's token budget is now `{ tokens }` or `null` ("No limit"): `profileFraction` is gone, and review tasks can't set a model or budget. The built-in `ask-about-code`, `correlate-findings`, `reply-to-finding` and `learn-rule` tasks set `claude-sonnet-5-5` and fixed budgets (50,000, 100,000, 20,000 and 5,000 tokens), so their runs keep today's model and budget.

- [#87](https://github.com/mcm/omniralph/pull/87) [`1703496`](https://github.com/mcm/omniralph/commit/17034967b8dba1e4dbc9d27ba85c48036c20dd03) Thanks [@omniralph](https://github.com/apps/omniralph)! - Agent and task definitions are merged into playbooks: one recipe per kind of run (role, prompts, model, tools, requirements). The control panel still sends each run as an agent and a task, built from the playbook, so runs work as before. The run spec's agent no longer has task types or skills; fields the agent doesn't know are passed through.

- [#87](https://github.com/mcm/omniralph/pull/87) [`aae1297`](https://github.com/mcm/omniralph/commit/aae129773fb56bc5f93957f22e2014d6fcb53b24) Thanks [@omniralph](https://github.com/apps/omniralph)! - A task definition no longer has a `pool`: a job's pool follows from its task type (`long` for coding runs, `short` for query and review runs). Claims still report each job's pool, so the agent's per-pool slot accounting is unchanged.

- [#87](https://github.com/mcm/omniralph/pull/87) [`4ac6f41`](https://github.com/mcm/omniralph/commit/4ac6f41925c0d23dc09afd192c237fa2516efa9a) Thanks [@omniralph](https://github.com/apps/omniralph)! - Coding runs take their worktree setup command, model and fallback model from the story or request playbook in the run spec, falling back to the job's settings when the control panel predates them. Coding playbooks gain verify commands, a worktree setup command, PRD quality gates, preparation, the epic's completed state and branch cleanup settings, and their review and CI fix rounds default to 3.

- [#87](https://github.com/mcm/omniralph/pull/87) [`60b11ea`](https://github.com/mcm/omniralph/commit/60b11ea9b25de4b2b049b3a43dead0431c2a4ad4) Thanks [@omniralph](https://github.com/apps/omniralph)! - A repository's review, correlation, story and request settings now name playbooks (`reviewPlaybookIds`, `correlationPlaybookId`, `storyPlaybookId`, `requestPlaybookId`), and each may be left out of a settings save to keep it. Nothing changes for the agent.

- [#87](https://github.com/mcm/omniralph/pull/87) [`67518e1`](https://github.com/mcm/omniralph/commit/67518e14417fd1183bd4ec4275d8b4f3e389b704) Thanks [@omniralph](https://github.com/apps/omniralph)! - Reviews run at a review depth (Quick, Standard or Deep) instead of an editable review profile. `@omniralph/shared` exports the presets as `REVIEW_DEPTHS`; a review's `reviewConfig.profile` now carries its depth's preset, so the agent's review lifecycle is unchanged. Posted review summaries say **Depth** instead of **Profile**.
