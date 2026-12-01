"use client";

import {
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Markdown,
  MetaBadge,
  SegmentedControl,
  Select,
  Sheet,
  StatusDot,
  StatusText,
  TextInput,
  Textarea,
  type StatusTone,
} from "@omniralph/ui";
import { IconCheck, IconPencil, IconRestore, IconSitemap, IconTrash } from "@tabler/icons-react";
import { useId, useState } from "react";
import { useCurrentUser } from "@/components/current-user";
import { useWorkItemTargets } from "@/components/work-items/use-create-work-item";
import {
  SHARD_DESCRIPTION_MAX_LENGTH,
  SHARD_TITLE_MAX_LENGTH,
  type FeatureShardDraftRow,
  type FeatureShardRow,
  type FeatureShardStatusValue,
  type FeatureShardView,
} from "@/lib/api/feature-shards";
import type { FeatureRow } from "@/lib/api/features";
import { useDiscardShard, useFileShard, useStartShard, useUpdateShardDraft } from "./mutations";
import { useFeatureShard } from "./queries";

export const EPICS_TITLE = "Epics";
export const SHARD_ACTION = "Shard into epics";
export const SHARD_AGAIN = "Shard again";
export const DISCARD_ACTION = "Discard drafts";
export const SHARD_HINT =
  "Om drafts the epics from the Plan, a verifier checks that every section is covered and that no epic adds scope the Plan lacks, and you review each draft before anything is filed.";
export const NO_SHARD = "No epics drafted yet";
export const SHARD_LOAD_FAILED = "Couldn't load the epic drafts";
export const DISCARDED_NOTE = "The last drafts were discarded.";
export const LEFTOVERS_TITLE = "Still open after the last round";
const epics = (count: number) => `${count} ${count === 1 ? "epic" : "epics"}`;
export const REVIEW_ACTION = (count: number) => `Review and file ${epics(count)}`;
export const FILE_ACTION = (count: number) => `File ${epics(count)}`;
export const UNDECIDED_HINT = (count: number) =>
  `Approve or remove every draft first (${count} left).`;
export const NOTHING_APPROVED_HINT = "Approve at least one draft to file.";
export const FINISH_ACTION = "Finish filing";
export const FINISH_NOTE =
  "Every approved epic is filed. Finishing links them and starts Om's triage.";
export const NO_TARGETS =
  "No repo picks up work items yet. Set a work item match on a repo with Coding on to file the epics.";
export const MAPPING_PARENT_ISSUE =
  "Each epic is filed under the feature's parent issue in the tracker and linked to this feature.";
export const MAPPING_OMNIRALPH =
  "Each epic is linked to this feature in Omniralph; the tracker shows them as separate epics.";
export const TRIAGE_NOTE = "Om then triages each filed epic into its tasks.";
export const TARGETS_LOADING = "Loading the repos to file in.";
export const TARGETS_FAILED = "Couldn't load the repos to file in. Reload the page to try again.";
export const FILE_IN_LABEL = "File in";
export const DEFAULT_REPO_LABEL = "Default repo";
export const NOT_DEFAULT_NOTE = "Not the default repo";
export const APPROVE = "Approve";
export const APPROVE_AND_NEXT = "Approve and next";

const STATUS: Record<FeatureShardStatusValue, { label: string; tone: StatusTone }> = {
  drafting: { label: "Drafting", tone: "run" },
  review: { label: "Waiting for review", tone: "need" },
  filing: { label: "Filing", tone: "run" },
  filed: { label: "Filed", tone: "good" },
  failed: { label: "Failed", tone: "fail" },
  canceled: { label: "Discarded", tone: "neutral" },
};

const DECISION: Record<FeatureShardDraftRow["decision"], { label: string; tone: StatusTone }> = {
  pending: { label: "Pending review", tone: "need" },
  approved: { label: "Approved", tone: "good" },
  removed: { label: "Removed", tone: "neutral" },
};

type Filter = "all" | FeatureShardDraftRow["decision"];

type WorkItemTarget = NonNullable<ReturnType<typeof useWorkItemTargets>["data"]>["targets"][number];

/** Where a repo files: "Team ENG, project Portal." */
function targetDescription(target: WorkItemTarget | undefined): string | undefined {
  return target
    ? `Team ${target.team}${target.project ? `, project ${target.project}` : ""}.`
    : undefined;
}

/** The repos the drafts can be filed in, the default and the one each draft is filed in. */
interface DraftRepos {
  options: WorkItemTarget[];
  /** The targets are loaded. */
  ready: boolean;
  /** The targets failed to load. */
  failed: boolean;
  /** The repo every draft is filed in unless it chose another. */
  fallback: string;
  setFallback: (repositoryId: string) => void;
  /** The repo a draft is filed in: its choice, else its recorded repo, else `fallback`. */
  of: (draft: FeatureShardDraftRow) => string;
  choose: (key: string, repositoryId: string) => void;
  target: (repositoryId: string) => WorkItemTarget | undefined;
}

/** "Round 2 of 3", or "Round 2" without a cap. */
function roundLabel(number: number, max: number | null): string {
  return max ? `Round ${number} of ${max}` : `Round ${number}`;
}

/** A draft that filing would send: approved and not filed yet. */
const toFile = (draft: FeatureShardDraftRow) => draft.decision === "approved" && !draft.filed;

export interface ShardPanelProps {
  feature: FeatureRow;
  /** Starting, reviewing and filing allowed: on a feature that isn't archived. */
  editable: boolean;
}

/**
 * A feature's epics from its Plan: Shard into epics starts Om's loop (drafts, checked each
 * round until they pass or the cap); its rounds show while it drafts; then the drafts are
 * reviewed as a queue: a list of every draft beside the selected one, which an editor edits,
 * removes or approves and points at a repo, and a bar that counts what's left and files the
 * approved drafts, each in its repo's team. Members read. A live query.
 */
export function ShardPanel({ feature, editable }: ShardPanelProps) {
  const headingId = useId();
  const query = useFeatureShard(feature.id);
  const start = useStartShard(feature.id);
  const discard = useDiscardShard(feature.id);
  const [discarding, setDiscarding] = useState(false);
  const view = query.data;
  const shard = view?.shard ?? null;
  const active = shard !== null && ["drafting", "review", "filing"].includes(shard.status);

  let actions = null;
  if (editable && view) {
    actions = active ? (
      shard.status !== "filing" ? (
        <Button
          variant="outline"
          size="sm"
          icon={IconTrash}
          disabled={discard.isPending}
          onClick={() => setDiscarding(true)}
        >
          {DISCARD_ACTION}
        </Button>
      ) : null
    ) : (
      <Button
        variant={shard ? "outline" : "solid"}
        size="sm"
        icon={IconSitemap}
        disabled={start.isPending}
        onClick={() => start.mutate()}
      >
        {shard ? SHARD_AGAIN : SHARD_ACTION}
      </Button>
    );
  }

  return (
    <section className="or-feature-shard" aria-labelledby={headingId}>
      <div className="or-feature-files__head">
        <div className="or-feature-shard__heading">
          <h3 id={headingId} className="or-feature__section-title">
            {EPICS_TITLE}
          </h3>
          {shard ? (
            <StatusText tone={STATUS[shard.status].tone}>{STATUS[shard.status].label}</StatusText>
          ) : null}
          {shard && shard.drafts.length > 0 ? <ProcessSummary shard={shard} /> : null}
        </div>
        {actions}
      </div>
      {!shard || shard.drafts.length === 0 ? (
        <p className="or-feature__hint">{SHARD_HINT}</p>
      ) : null}

      {query.isError && !view ? (
        <EmptyState
          headingLevel={4}
          title={SHARD_LOAD_FAILED}
          description={query.error.message}
          action={
            <Button variant="outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          }
        />
      ) : !view ? null : !shard ? (
        <p className="or-feature__note">{NO_SHARD}</p>
      ) : (
        <ShardBody key={shard.id} feature={feature} view={view} shard={shard} editable={editable} />
      )}

      <ConfirmDialog
        open={discarding}
        onOpenChange={setDiscarding}
        title="Discard the drafts?"
        description="The drafted epics are thrown away. Epics already filed stay in the tracker."
        confirmLabel={DISCARD_ACTION}
        destructive
        onConfirm={() => {
          setDiscarding(false);
          discard.mutate();
        }}
      />
    </section>
  );
}

/** The loop's rounds, each with its outcome and summary. */
function Rounds({ shard }: { shard: FeatureShardRow }) {
  return (
    <ol className="or-feature-shard__rounds" aria-label="Rounds">
      {shard.rounds.map((round) => (
        <li key={round.number} className="or-feature-shard__round">
          <StatusText
            tone={
              round.passed === true
                ? "good"
                : round.passed === false || round.status === "failed"
                  ? "fail"
                  : "run"
            }
          >
            {roundLabel(round.number, shard.maxRounds)}
            {round.passed === true
              ? ": passed"
              : round.passed === false
                ? ": sent back"
                : round.status === "verifying"
                  ? ": checking"
                  : round.status === "working"
                    ? ": drafting"
                    : ""}
          </StatusText>
          {round.summary ? (
            <span className="or-feature-shard__round-summary">{round.summary}</span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/**
 * How the drafts came about, in one line beside the heading ("Verified in round 2 of 3 · 1
 * section needs no epic") that opens to the rounds, Om's summary and the exempt sections.
 */
function ProcessSummary({ shard }: { shard: FeatureShardRow }) {
  const last = shard.rounds.at(-1);
  const verdict = !last
    ? "How Om drafted these"
    : last.passed
      ? `Verified in ${roundLabel(last.number, shard.maxRounds).toLowerCase()}`
      : `Stopped after ${roundLabel(last.number, shard.maxRounds).toLowerCase()}`;
  const exempt = shard.exempt.length;
  const line =
    exempt > 0
      ? `${verdict} · ${exempt} ${exempt === 1 ? "section needs" : "sections need"} no epic`
      : verdict;
  return (
    <details className="or-feature-shard__process">
      <summary className={last?.passed ? "or-feature-shard__process--good" : undefined}>
        {line}
      </summary>
      <div className="or-feature-shard__process-body">
        {shard.rounds.length > 0 ? <Rounds shard={shard} /> : null}
        {shard.summary ? <p className="or-feature-shard__summary">{shard.summary}</p> : null}
        {exempt > 0 ? (
          <div>
            <strong>Sections no epic needs</strong>
            <ul className="or-feature-shard__leftovers">
              {shard.exempt.map((item) => (
                <li key={item.section}>
                  {item.section}: {item.reason}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </details>
  );
}

function ShardBody({
  feature,
  view,
  shard,
  editable,
}: {
  feature: FeatureRow;
  view: FeatureShardView;
  shard: FeatureShardRow;
  editable: boolean;
}) {
  const reviewing = editable && shard.status === "review";
  const { organization } = useCurrentUser();
  const targets = useWorkItemTargets();
  const options = (targets.data?.targets ?? []).filter(
    (target) => target.organization.id === organization.id,
  );
  const [fallbackChoice, setFallbackChoice] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const known = (id: string | null | undefined): id is string =>
    Boolean(id) && options.some((target) => target.repository.id === id);
  const fallback =
    [fallbackChoice, shard.repositoryId, feature.repository?.id].find(known) ??
    options[0]?.repository.id ??
    "";
  const repos: DraftRepos = {
    options,
    // Loaded options stay usable when a later refetch fails.
    ready: targets.data !== undefined,
    failed: targets.isLoadingError,
    fallback,
    // A new default applies to every draft not filed yet; each can still choose its own after.
    setFallback: (repositoryId) => {
      setFallbackChoice(repositoryId);
      setChosen(
        Object.fromEntries(
          shard.drafts.flatMap((draft) =>
            draft.filed ? [] : [[draft.key, repositoryId] as const],
          ),
        ),
      );
    },
    of: (draft) => [chosen[draft.key], draft.repositoryId].find(known) ?? fallback,
    choose: (key, repositoryId) => setChosen((before) => ({ ...before, [key]: repositoryId })),
    target: (repositoryId) => options.find((option) => option.repository.id === repositoryId),
  };

  return (
    <>
      {shard.status === "canceled" ? <p className="or-feature__note">{DISCARDED_NOTE}</p> : null}
      {shard.status === "failed" && shard.error ? (
        <p className="or-feature__error" role="alert">
          {shard.error}
        </p>
      ) : null}

      {shard.drafts.length === 0 && shard.rounds.length > 0 ? <Rounds shard={shard} /> : null}

      {shard.leftovers.length > 0 ? (
        <div className="or-feature__error" role="note" aria-label={LEFTOVERS_TITLE}>
          <strong>{LEFTOVERS_TITLE}</strong>
          <ul className="or-feature-shard__leftovers">
            {shard.leftovers.map((leftover, index) => (
              <li key={index}>{leftover}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {shard.drafts.length > 0 ? (
        <ReviewQueue
          feature={feature}
          view={view}
          shard={shard}
          reviewing={reviewing}
          repos={repos}
        />
      ) : null}
      {shard.status === "filed" ? <p className="or-feature__hint">{TRIAGE_NOTE}</p> : null}
    </>
  );
}

/**
 * The drafts as a queue: a filter (All, To review, Approved, Removed), the default repo, the
 * list of drafts beside the selected one, and while reviewing the bar that files them. The
 * first draft waiting for review is selected to start; approving one moves to the next.
 */
function ReviewQueue({
  feature,
  view,
  shard,
  reviewing,
  repos,
}: {
  feature: FeatureRow;
  view: FeatureShardView;
  shard: FeatureShardRow;
  reviewing: boolean;
  repos: DraftRepos;
}) {
  const defaultRepoId = useId();
  const [filter, setFilter] = useState<Filter>("all");
  // Pinned from the start (the queue mounts with drafts), so a decision on the shown draft
  // doesn't move the view to another one.
  const [selectedKey, setSelectedKey] = useState<string | null>(
    () =>
      (shard.drafts.find((draft) => draft.decision === "pending") ?? shard.drafts[0])?.key ?? null,
  );
  // Unsaved edits per draft, kept while another draft is shown.
  const [edits, setEdits] = useState<Record<string, DraftEdit>>({});
  const drafts = shard.drafts;
  const count = (decision: Filter) =>
    decision === "all" ? drafts.length : drafts.filter((d) => d.decision === decision).length;
  const shown = drafts.filter((draft) => filter === "all" || draft.decision === filter);
  const selected =
    shown.find((draft) => draft.key === selectedKey) ??
    shown.find((draft) => draft.decision === "pending") ??
    shown[0] ??
    null;
  // The next draft waiting for review after `key`, wrapping; null when none other waits.
  const nextPending = (key: string) => {
    const index = drafts.findIndex((draft) => draft.key === key);
    const order = [...drafts.slice(index + 1), ...drafts.slice(0, index)];
    return order.find((draft) => draft.decision === "pending") ?? null;
  };
  const choosingRepos = reviewing && repos.options.length > 0;
  const differs = (draft: FeatureShardDraftRow) =>
    choosingRepos &&
    !draft.filed &&
    draft.decision !== "removed" &&
    repos.of(draft) !== repos.fallback;

  return (
    <div className="or-shard-review">
      <div className="or-shard-review__bar">
        <SegmentedControl<Filter>
          aria-label="Show drafts"
          size="sm"
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: "all", label: `All ${count("all")}` },
            { value: "pending", label: `To review ${count("pending")}` },
            { value: "approved", label: `Approved ${count("approved")}` },
            { value: "removed", label: `Removed ${count("removed")}` },
          ]}
        />
        {choosingRepos ? (
          <div className="or-shard-review__default">
            <label htmlFor={defaultRepoId}>{DEFAULT_REPO_LABEL}</label>
            <Select
              id={defaultRepoId}
              value={repos.fallback}
              disabled={!repos.ready}
              onChange={(event) => repos.setFallback(event.target.value)}
            >
              {repos.options.map((option) => (
                <option key={option.repository.id} value={option.repository.id}>
                  {option.repository.fullPath}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
      </div>

      <div className="or-shard-review__split">
        <ol className="or-shard-review__list" aria-label="Drafted epics">
          {shown.length === 0 ? (
            <li className="or-feature__hint or-shard-review__empty">No drafts here.</li>
          ) : (
            shown.map((draft) => {
              const decision = DECISION[draft.decision];
              const repo = repos.target(repos.of(draft));
              return (
                <li key={draft.key}>
                  <button
                    type="button"
                    className={[
                      "or-shard-row",
                      draft.decision === "removed" && "or-shard-row--removed",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-current={draft.key === selected?.key ? "true" : undefined}
                    onClick={() => setSelectedKey(draft.key)}
                  >
                    <StatusDot
                      tone={draft.filed ? "good" : decision.tone}
                      label={draft.filed ? "Filed" : decision.label}
                    />{" "}
                    {/* The spaces keep the row's accessible name readable; the grid ignores them. */}
                    <span className="or-shard-row__key">{draft.key}</span>{" "}
                    <span className="or-shard-row__title">{draft.title}</span>{" "}
                    <span
                      className={[
                        "or-shard-row__repo",
                        differs(draft) && "or-shard-row__repo--differs",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {draft.filed
                        ? `Filed as ${draft.filed.identifier}`
                        : choosingRepos && draft.decision !== "removed" && repo
                          ? repo.repository.fullPath
                          : null}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ol>

        {selected ? (
          <DraftDetail
            key={selected.key}
            featureId={feature.id}
            draft={selected}
            drafts={drafts}
            sections={shard.sections}
            reviewing={reviewing}
            repos={repos}
            differs={differs(selected)}
            next={nextPending(selected.key)}
            edit={edits[selected.key] ?? null}
            onEdit={(edit) =>
              setEdits(({ [selected.key]: _, ...rest }) =>
                edit ? { ...rest, [selected.key]: edit } : rest,
              )
            }
            onSelect={(key) => {
              setFilter("all");
              setSelectedKey(key);
            }}
            onAdvance={(key) => {
              // The next draft waits for review, so it stays shown under To review.
              if (filter !== "pending") setFilter("all");
              setSelectedKey(key);
            }}
          />
        ) : null}
      </div>

      {reviewing ? (
        <FileBar
          feature={feature}
          view={view}
          shard={shard}
          repos={repos}
          onNext={(key) => {
            setFilter("all");
            setSelectedKey(key);
          }}
        />
      ) : null}
    </div>
  );
}

/** A draft's title and description as being edited, before Save. */
interface DraftEdit {
  title: string;
  description: string;
}

/** A Plan section's body, or null when the Plan no longer has it. */
function sectionBody(sections: FeatureShardRow["sections"], name: string): string | null {
  const key = name.trim().toLowerCase();
  return sections.find((section) => section.name.trim().toLowerCase() === key)?.body ?? null;
}

/**
 * The selected draft: its decision and actions, its repo (chosen before or after approval,
 * for any draft not removed or filed),
 * the drafts it waits for and the Plan sections it covers (each opens its text in place),
 * the verifier's notes, and its description or the editor.
 */
function DraftDetail({
  featureId,
  draft,
  drafts,
  sections,
  reviewing,
  repos,
  differs,
  next,
  edit,
  onEdit,
  onSelect,
  onAdvance,
}: {
  featureId: string;
  draft: FeatureShardDraftRow;
  drafts: FeatureShardRow["drafts"];
  sections: FeatureShardRow["sections"];
  reviewing: boolean;
  repos: DraftRepos;
  differs: boolean;
  /** The next draft waiting for review, where Approve moves to. */
  next: FeatureShardDraftRow | null;
  /** The unsaved edit of this draft, or null when it isn't being edited. */
  edit: DraftEdit | null;
  /** Starts, changes or (with null) ends the edit. */
  onEdit: (edit: DraftEdit | null) => void;
  /** Shows another draft, whatever the filter shows. */
  onSelect: (key: string) => void;
  /** Moves to the next draft to review. */
  onAdvance: (key: string) => void;
}) {
  const repoSelectId = useId();
  const update = useUpdateShardDraft(featureId);
  const [openSection, setOpenSection] = useState<string | null>(null);
  const editing = edit !== null;
  const title = edit?.title ?? draft.title;
  const description = edit?.description ?? draft.description;
  const decision = DECISION[draft.decision];
  const canChange = reviewing && !draft.filed;
  const repoId = repos.of(draft);
  const titleProblem = !title.trim()
    ? "Give the epic a title."
    : title.trim().length > SHARD_TITLE_MAX_LENGTH
      ? `Keep the title to ${SHARD_TITLE_MAX_LENGTH} characters.`
      : null;
  const descriptionProblem = !description.trim()
    ? "Describe the epic."
    : description.length > SHARD_DESCRIPTION_MAX_LENGTH
      ? "The description is too long."
      : null;

  const save = () => {
    if (titleProblem || descriptionProblem) return;
    // Not mutate's own onSuccess: it doesn't run once another draft is shown, and the edit
    // (kept by the queue) would stay open with the text just saved.
    update
      .mutateAsync({ key: draft.key, title: title.trim(), description: description.trim() })
      .then(
        () => onEdit(null),
        // The mutation already shows the error, and the edit stays open to try again.
        () => undefined,
      );
  };
  const decide = (to: FeatureShardDraftRow["decision"]) =>
    update.mutate({ key: draft.key, decision: to });
  const openBody = openSection === null ? null : sectionBody(sections, openSection);

  return (
    <article className="or-shard-detail" aria-label={`${draft.key}: ${draft.title}`}>
      <header className="or-shard-detail__head">
        <div className="or-shard-detail__title-row">
          <MetaBadge text={draft.key} mono />
          <h4 className="or-shard-detail__title">{draft.title}</h4>
          {draft.filed ? (
            <a
              className="or-shard-detail__filed"
              href={draft.filed.url}
              target="_blank"
              rel="noreferrer"
            >
              Filed as {draft.filed.identifier}
            </a>
          ) : (
            <StatusText tone={decision.tone}>{decision.label}</StatusText>
          )}
          {draft.edited ? <MetaBadge text="Edited" /> : null}
        </div>
        {canChange && !editing ? (
          <div className="or-shard-detail__actions">
            {draft.decision === "approved" ? (
              <Button
                variant="outline"
                size="sm"
                icon={IconRestore}
                disabled={update.isPending}
                onClick={() => decide("pending")}
              >
                Unapprove
              </Button>
            ) : (
              <Button
                variant="solid"
                size="sm"
                icon={IconCheck}
                disabled={update.isPending}
                onClick={() => {
                  decide("approved");
                  if (next) onAdvance(next.key);
                }}
              >
                {next ? APPROVE_AND_NEXT : APPROVE}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              icon={IconPencil}
              onClick={() => {
                onEdit({ title: draft.title, description: draft.description });
              }}
            >
              Edit
            </Button>
            {draft.decision === "removed" ? (
              <Button
                variant="outline"
                size="sm"
                icon={IconRestore}
                disabled={update.isPending}
                onClick={() => decide("pending")}
              >
                Restore
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                icon={IconTrash}
                disabled={update.isPending}
                onClick={() => decide("removed")}
              >
                Remove
              </Button>
            )}
          </div>
        ) : null}
      </header>

      <dl className="or-shard-detail__props">
        {canChange && draft.decision !== "removed" && repos.options.length > 0 ? (
          <>
            <dt>
              <label htmlFor={repoSelectId}>{FILE_IN_LABEL}</label>
            </dt>
            <dd>
              <Select
                id={repoSelectId}
                value={repoId}
                disabled={!repos.ready}
                onChange={(event) => repos.choose(draft.key, event.target.value)}
              >
                {repos.options.map((option) => (
                  <option key={option.repository.id} value={option.repository.id}>
                    {option.repository.fullPath}
                  </option>
                ))}
              </Select>
              <span className="or-shard-detail__muted">
                {targetDescription(repos.target(repoId))}
              </span>
              {differs ? (
                <span className="or-shard-detail__differs">{NOT_DEFAULT_NOTE}</span>
              ) : null}
            </dd>
          </>
        ) : null}
        {draft.dependsOn.length > 0 ? (
          <>
            <dt>After</dt>
            <dd>
              {draft.dependsOn.map((key) => {
                const other = drafts.find((candidate) => candidate.key === key);
                return other ? (
                  <button
                    key={key}
                    type="button"
                    className="or-shard-chip"
                    onClick={() => onSelect(key)}
                  >
                    {other.key} {other.title}
                  </button>
                ) : (
                  <span key={key} className="or-shard-chip">
                    {key}
                  </span>
                );
              })}
            </dd>
          </>
        ) : null}
        <dt>Covers</dt>
        <dd>
          {draft.covers.length === 0 ? (
            <span className="or-shard-detail__muted">No section of the Plan.</span>
          ) : (
            draft.covers.map((name) => (
              <button
                key={name}
                type="button"
                className="or-shard-chip"
                aria-expanded={openSection === name}
                onClick={() => setOpenSection((open) => (open === name ? null : name))}
              >
                {name}
              </button>
            ))
          )}
        </dd>
      </dl>

      {openSection !== null ? (
        <div className="or-shard-detail__section" role="region" aria-label={`Plan: ${openSection}`}>
          {openBody ? (
            <Markdown>{openBody}</Markdown>
          ) : (
            <p className="or-feature__hint">The Plan has no section by this name.</p>
          )}
        </div>
      ) : null}

      {draft.notes.length > 0 ? (
        <div className="or-shard-detail__notes" role="note" aria-label="Verifier's notes">
          <span className="or-shard-detail__notes-label">Verifier</span>
          {draft.notes.length === 1 ? (
            <span>{draft.notes[0]}</span>
          ) : (
            <ul>
              {draft.notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {editing ? (
        <div className="or-shard-detail__editor">
          <Field label="Title" stacked>
            <TextInput
              value={title}
              onChange={(event) => onEdit({ title: event.target.value, description })}
              errorMessage={titleProblem ?? undefined}
            />
          </Field>
          <Field
            label="Description"
            description="The epic in the epic format, in Markdown."
            stacked
          >
            <Textarea
              value={description}
              rows={18}
              mono
              onChange={(event) => onEdit({ title, description: event.target.value })}
              errorMessage={descriptionProblem ?? undefined}
            />
          </Field>
          <div className="or-shard-detail__actions">
            <Button
              size="sm"
              disabled={update.isPending || Boolean(titleProblem || descriptionProblem)}
              onClick={save}
            >
              Save
            </Button>
            <Button variant="outline" size="sm" onClick={() => onEdit(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Markdown className="or-shard-detail__description">{draft.description}</Markdown>
      )}
    </article>
  );
}

/**
 * The bar under the queue while reviewing: how many drafts are decided (a bar of approved
 * and removed) with a jump to the next one to review, how many epics go to each repo, and
 * Review and file, which waits until every draft is decided and opens the filing sheet.
 */
function FileBar({
  feature,
  view,
  shard,
  repos,
  onNext,
}: {
  feature: FeatureRow;
  view: FeatureShardView;
  shard: FeatureShardRow;
  repos: DraftRepos;
  onNext: (key: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const fileShard = useFileShard(feature.id);
  const drafts = shard.drafts;
  const unfiled = drafts.filter(toFile);
  const chosen = unfiled.map((draft) => ({
    key: draft.key,
    repositoryId: repos.of(draft),
  }));
  const pending = drafts.filter((draft) => draft.decision === "pending");
  const approved = drafts.filter((draft) => draft.decision === "approved").length;
  const removed = drafts.filter((draft) => draft.decision === "removed").length;
  const unchosen = chosen.some((draft) => !draft.repositoryId);
  const noTargets = repos.ready && repos.options.length === 0;
  const byRepo = new Map<string, FeatureShardDraftRow[]>();
  for (const draft of unfiled) {
    const id = repos.of(draft);
    byRepo.set(id, [...(byRepo.get(id) ?? []), draft]);
  }
  // Every approved draft is filed but an earlier try stopped before linking or triage: filing
  // again finishes them, and needs no repo.
  const finishing = approved > 0 && unfiled.length === 0;
  const reason =
    pending.length > 0
      ? UNDECIDED_HINT(pending.length)
      : approved === 0
        ? NOTHING_APPROVED_HINT
        : finishing
          ? undefined
          : repos.failed
            ? TARGETS_FAILED
            : noTargets
              ? NO_TARGETS
              : unchosen
                ? TARGETS_LOADING
                : undefined;
  const mapping =
    view.featureMapping === "parent-issue"
      ? `${MAPPING_PARENT_ISSUE}${view.parentIssue ? ` (${view.parentIssue.identifier})` : ""}`
      : MAPPING_OMNIRALPH;
  const percent = (part: number) => `${(part / drafts.length) * 100}%`;

  return (
    <div className="or-shard-review__foot" role="region" aria-label="Filing">
      {shard.error ? (
        <p className="or-feature__error" role="alert">
          {shard.error}
        </p>
      ) : null}
      {noTargets && !finishing ? <p className="or-feature__note">{NO_TARGETS}</p> : null}
      {repos.failed ? <p className="or-feature__error">{TARGETS_FAILED}</p> : null}
      <div className="or-shard-review__foot-row">
        <div className="or-shard-review__progress">
          <span
            className="or-shard-review__track"
            role="progressbar"
            aria-label="Drafts decided"
            aria-valuemin={0}
            aria-valuemax={drafts.length}
            aria-valuenow={approved + removed}
          >
            <span className="or-shard-review__fill--good" style={{ width: percent(approved) }} />
            <span className="or-shard-review__fill--removed" style={{ width: percent(removed) }} />
          </span>
          <span className="or-shard-review__count">
            <strong>
              {approved + removed} of {drafts.length}
            </strong>{" "}
            decided
            {pending.length > 0 ? (
              <>
                {" · "}
                <button
                  type="button"
                  className="or-shard-review__next"
                  onClick={() => onNext(pending[0]!.key)}
                >
                  {pending.length} to review
                </button>
              </>
            ) : null}
          </span>
        </div>
        {!noTargets && byRepo.size > 0 ? (
          <ul className="or-shard-review__repos" aria-label="Epics per repo">
            {[...byRepo].map(([id, list]) => (
              <li key={id}>
                <strong>{list.length}</strong> →{" "}
                {repos.target(id)?.repository.fullPath ?? "No repo"}
              </li>
            ))}
          </ul>
        ) : null}
        <Button
          variant="primary"
          disabled={fileShard.isPending || Boolean(reason)}
          disabledReason={reason}
          onClick={() => setConfirming(true)}
        >
          {finishing ? FINISH_ACTION : REVIEW_ACTION(unfiled.length)}
        </Button>
      </div>

      <Sheet
        open={confirming}
        onOpenChange={setConfirming}
        title={finishing ? FINISH_ACTION : FILE_ACTION(unfiled.length)}
        description={
          finishing
            ? FINISH_NOTE
            : `In ${byRepo.size} ${byRepo.size === 1 ? "repo" : "repos"}.${
                removed > 0
                  ? ` ${removed} removed ${removed === 1 ? "draft isn't" : "drafts aren't"} filed.`
                  : ""
              }`
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Back to review
            </Button>
            <Button
              variant="primary"
              // The drafts are live: another member can undo a decision while this is open.
              disabled={fileShard.isPending || Boolean(reason)}
              disabledReason={reason}
              onClick={() =>
                fileShard.mutate({ drafts: chosen }, { onSuccess: () => setConfirming(false) })
              }
            >
              {finishing ? FINISH_ACTION : FILE_ACTION(unfiled.length)}
            </Button>
          </>
        }
      >
        <div className="or-shard-file">
          {[...byRepo].map(([id, list]) => {
            const target = repos.target(id);
            return (
              <section
                key={id}
                className="or-shard-file__group"
                aria-label={target?.repository.fullPath ?? id}
              >
                <header className="or-shard-file__head">
                  <strong>{target?.repository.fullPath}</strong>
                  <span>{targetDescription(target)}</span>
                </header>
                <ul>
                  {list.map((draft) => (
                    <li key={draft.key}>
                      <span className="or-shard-row__key">{draft.key}</span> {draft.title}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <p className="or-feature__hint">
            {mapping} {TRIAGE_NOTE}
          </p>
        </div>
      </Sheet>
    </div>
  );
}
