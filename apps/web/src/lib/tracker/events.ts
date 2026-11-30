import "server-only";
import {
  ACTIVE_TRIAGE_RUN_STATUSES,
  getActiveTriageRun,
  getRunByIssue,
  getRunBySession,
  getTriageRunBySession,
  type Database,
  type TriageRun,
} from "@omniralph/db";
import { parseInstruction } from "@omniralph/ralph";
import { getDispatcher } from "@/lib/dispatch";
import { cleanupAfterIssueCompleted } from "@/lib/ralph/cleanup";
import { wakeRunsForIssue } from "@/lib/ralph/reconcile";
import { handleReply } from "@/lib/ralph/reply";
import type { RalphDeps } from "@/lib/ralph/run";
import { ACKNOWLEDGEMENT, isMention, startRun, type SessionCreatedEvent } from "@/lib/ralph/start";
import { scmAdapterFor } from "@/lib/scm/adapters";
import { NEEDS_REFINING_WHY, sprintEpicStartRefused, startRefusal } from "@/lib/sprints/run";
import { isOwnTriageSession, startLabelTriage } from "@/lib/triage/label";
import { handleTriageReply } from "@/lib/triage/reply";
import { postActivity } from "@/lib/ralph/notify";
import { trackerConversation } from "@/lib/ralph/conversation";
import { startTriage } from "@/lib/triage/start";
import { workItemTrackerFor } from "@/lib/work-items/get-tracker";
import type { WorkItem } from "@/lib/work-items/tracker";
import { getTrackerGateway } from "./client";
import { hasCapability, type HandledTrackerEvent, type TrackerGateway } from "@omniralph/tracker";

export type { HandledTrackerEvent } from "@omniralph/tracker";

/** What handling an event did that the event itself doesn't say. */
export interface TrackerEventOutcome {
  /** The agent session a delegate change started the work in (Om's open triage session). */
  sessionId?: string;
}

export interface TrackerEventContext {
  db: Database;
  /** The organization that connected the workspace: the event only touches its runs and repositories. */
  organizationId: string;
  /** The tracker workspace the event came from. */
  workspaceId: string;
}

/**
 * How long the acknowledgement waits for a token refresh before using the
 * current (still valid) token; the webhook also caps the whole
 * acknowledgement (`ACKNOWLEDGE_TIMEOUT_MS` in `ingest.ts`).
 */
export const ACKNOWLEDGE_REFRESH_TIMEOUT_MS = 2_000;

/**
 * Posts what the tracker needs before the webhook responds: a new agent session
 * must get an activity within the tracker's deadline (10 seconds for some; a tracker without
 * sessions needs none), so it is acknowledged
 * with a thought right away (without waiting long for a token refresh). Failures
 * are logged; the event is still handled.
 */
export async function acknowledgeTrackerEvent(
  event: HandledTrackerEvent,
  context: TrackerEventContext,
  tracker?: TrackerGateway,
): Promise<void> {
  if (event.kind !== "issue_delegated" && event.kind !== "issue_mentioned") return;
  try {
    const gateway =
      tracker ??
      (await getTrackerGateway({
        db: context.db,
        organizationId: context.organizationId,
        refreshTimeoutMs: ACKNOWLEDGE_REFRESH_TIMEOUT_MS,
      }));
    // Only a session waits for an acknowledgement; a comment thread doesn't.
    if (!hasCapability(gateway, "sessions")) return;
    await gateway.sessions.createActivity(
      event.sessionId,
      { type: "thought", body: ACKNOWLEDGEMENT },
      { ephemeral: true },
    );
  } catch (error) {
    console.error(`Acknowledging agent session ${event.sessionId} failed`, error);
  }
}

const isActiveTriage = (run: TriageRun) =>
  (ACTIVE_TRIAGE_RUN_STATUSES as readonly string[]).includes(run.status);

/** What a delegation into a finished triage session says when the item still needs refining. */
export function stillNeedsRefiningMessage(identifier: string): string {
  return `${identifier} still has open questions, so Om didn't start building it. Answer them here to triage it again, then delegate it to Om again.`;
}

/** Starts a delegation's run; one refused stalls the work item's sprint epic (if any). */
async function startDelegatedRun(event: SessionCreatedEvent, ralph: RalphDeps): Promise<void> {
  const why = startRefusal(await startRun(event, ralph));
  if (why) await sprintEpicStartRefused(ralph, event.issueId, why);
}

/**
 * A new agent session: `/triage` always starts triage; a mention runs what it asks for
 * (`startRun`); a session that already has its run (a redelivery) goes to that run; a
 * delegation reads the work item's readiness first and triages an item that needs
 * refining (in the delegation's own session) instead of building it. When the work item
 * can't be read, the delegation starts a run as before. Triage's own sessions are left
 * alone while triage runs; a delegation into a finished triage session (the tracker reusing
 * Om's open session on the issue, see `delegationIntoOpenTriageSession`) builds a ready item
 * there and says what is still open otherwise.
 */
async function startSession(event: SessionCreatedEvent, ralph: RalphDeps): Promise<void> {
  const { db, organizationId } = ralph;
  if (parseInstruction(event.commentBody).wantsTriage) {
    await startTriage(event, ralph);
    return;
  }
  const triage = await getTriageRunBySession(db, event.sessionId);
  if (triage ? isActiveTriage(triage) : await isOwnTriageSession(db, organizationId, event)) {
    return;
  }
  if (isMention(event) || (await getRunBySession(db, event.sessionId))) {
    await startRun(event, ralph);
    return;
  }
  let item: WorkItem;
  try {
    const tracker = await workItemTrackerFor({ db, organizationId, gateway: ralph.tracker });
    item = await tracker.get(event.issueId);
  } catch (error) {
    console.error(
      `Reading the readiness of ${event.issueIdentifier ?? event.issueId} failed; starting a run`,
      error,
    );
    await startDelegatedRun(event, ralph);
    return;
  }
  if (item.readiness !== "needs_refining") {
    await startDelegatedRun(event, ralph);
    return;
  }
  if (triage) {
    await postActivity(trackerConversation(ralph.tracker, event.sessionId, event.issueId), {
      type: "response",
      body: stillNeedsRefiningMessage(item.identifier),
    });
  } else {
    await startTriage(event, ralph, { delegation: { identifier: item.identifier } });
  }
  await sprintEpicStartRefused(ralph, event.issueId, NEEDS_REFINING_WHY);
}

/**
 * An issue's new delegate. A delegation to Om normally opens a new agent session, whose
 * `issue_delegated` event starts the work. But when Om's finished triage session on the issue
 * is still open (nobody archived it), the tracker reuses it and sends no session event, so
 * nothing else would start the work: the delegation starts in that session, as `startSession`
 * starts a new one. Nothing starts unless Om is the issue's delegate now (a late or replayed
 * delivery may be out of date), or while triage is working on the issue or a run is building
 * it (in any session), or in a session that already has a run. Returns the session the work
 * started in, if any.
 */
async function delegationIntoOpenTriageSession(
  event: { issueId: string; identifier?: string; delegateId: string },
  ralph: RalphDeps,
): Promise<string | null> {
  const { db, organizationId, tracker } = ralph;
  if (!hasCapability(tracker, "sessions")) return null;
  const [issue, viewer] = await Promise.all([tracker.getIssue(event.issueId), tracker.getViewer()]);
  if (event.delegateId !== viewer.id || issue.delegateId !== viewer.id) return null;
  if (await getActiveTriageRun(db, organizationId, issue.id)) return null;
  // Runs are keyed by the epic: a story's parent, as `startRun` does.
  const root = issue.parentId ?? issue.id;
  if (await getRunByIssue(db, organizationId, root, { activeOnly: true })) return null;
  for (const sessionId of await tracker.sessions.listOpenSessions(issue.id)) {
    const triage = await getTriageRunBySession(db, sessionId);
    if (!triage || triage.organizationId !== organizationId || isActiveTriage(triage)) continue;
    if (await getRunBySession(db, sessionId)) continue;
    await startSession(
      {
        kind: "issue_delegated",
        sessionId,
        issueId: issue.id,
        issueIdentifier: event.identifier ?? issue.identifier,
      },
      ralph,
    );
    return sessionId;
  }
  return null;
}

/**
 * Acts on a verified, deduplicated tracker event after the webhook response:
 * a delegation or a mention (a new agent session) starts a ralph run or triage
 * (`startSession`); a triage request (the `coding:triage` label added to an issue) starts
 * triage; an issue's state change (or
 * removal) advances the runs waiting on it or building it (and, when it is
 * completed, cleans up its runs' merged PRs/MRs), then starts triage when the
 * same update added the label; a new delegate may start the work in Om's open triage
 * session (`delegationIntoOpenTriageSession`); a reply in an agent
 * session is the run's guidance (or, in a triage session, an answer to triage's
 * open questions). Returns the session a delegate change started the work in.
 */
export async function handleTrackerEvent(
  event: HandledTrackerEvent,
  context: TrackerEventContext,
  deps: Partial<Omit<RalphDeps, "db" | "organizationId" | "tracker">> & {
    tracker?: TrackerGateway;
  } = {},
): Promise<TrackerEventOutcome> {
  const { db, organizationId } = context;
  const tracker = deps.tracker ?? (await getTrackerGateway({ db, organizationId }));
  const ralph: RalphDeps = {
    db,
    organizationId,
    tracker,
    dispatcher: deps.dispatcher ?? getDispatcher(),
    adapterFor: deps.adapterFor ?? scmAdapterFor,
    ...(deps.chat && { chat: deps.chat }),
  };
  if (event.kind === "issue_delegated" || event.kind === "issue_mentioned") {
    await startSession(event, ralph);
  } else if (event.kind === "session_prompted") {
    // Triage sessions' replies go to triage; every other session is ralph's.
    if (!(await handleTriageReply(event, ralph))) await handleReply(event, ralph);
  } else if (event.kind === "triage_requested") await startLabelTriage(event, ralph);
  else if (event.kind === "issue_delegate_set") {
    const sessionId = await delegationIntoOpenTriageSession(event, ralph);
    return sessionId ? { sessionId } : {};
  } else {
    // Done: the issue's merged PRs/MRs are cleaned up (logged, never failing the delivery).
    if (event.stateType === "completed" && !event.removed) {
      await cleanupAfterIssueCompleted(ralph, event.issueId);
    }
    await wakeRunsForIssue(event.issueId, ralph);
    let sessionId: string | null = null;
    if (event.delegateId) {
      // Logged, not thrown: the same update's triage label still starts triage.
      try {
        sessionId = await delegationIntoOpenTriageSession(
          { ...event, delegateId: event.delegateId },
          ralph,
        );
      } catch (error) {
        console.error(
          `Starting the delegation of ${event.identifier ?? event.issueId} failed`,
          error,
        );
      }
    }
    if (event.triageLabelId) {
      await startLabelTriage(
        {
          kind: "triage_requested",
          issueId: event.issueId,
          identifier: event.identifier,
          labelId: event.triageLabelId,
        },
        ralph,
      );
    }
    return sessionId ? { sessionId } : {};
  }
  return {};
}
