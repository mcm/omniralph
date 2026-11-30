/**
 * An in-memory `LinearGateway` for tests (ported from cyralph's `FakeLinear`):
 * issues, blocks relations, comments, activities, plans and session URLs are
 * plain fields to arrange and assert on. It has every optional capability.
 */
import {
  toIssuePriority,
  TrackerInvalidInputError,
  TrackerNotFoundError,
  type ActivityContent,
  type ActivityOptions,
  type Blocker,
  type IssueComment,
  type IssueLabel,
  type IssueStateTarget,
  type IssueSummary,
  type PlanStep,
  type Project,
  type Team,
  type TrackerDelegation,
  type TrackerDocument,
  type TrackerDocuments,
  type TrackerParentIssues,
  type TrackerSessions,
  type TrackerUploads,
  type UpdateIssueInput,
  type Viewer,
  type WorkflowState,
} from "../types.js";
import {
  type Cycle,
  type LinearCreateIssueInput,
  type LinearGateway,
  type LinearIssuePage,
  type LinearIssueWithBlockers,
  type LinearListIssuesFilter,
  type ProjectMilestone,
  type RoutingIssue,
  type RoutingIssueFields,
  type User,
} from "./gateway.js";
import { findLinearUploads, isLinearUploadUrl } from "./uploads.js";

export interface FakeActivity {
  sessionId: string;
  content: ActivityContent;
  options?: ActivityOptions;
}

export class FakeLinearGateway implements LinearGateway {
  readonly provider = "linear" as const;
  private seq = 0;
  /**
   * The fake's clock for issues' `updatedAt`: each change moves it on a second, so every
   * change gives the issue a later `updatedAt`.
   */
  private clock = Date.parse("2026-01-01T00:00:00.000Z");
  issues = new Map<string, IssueSummary>();
  /** Blocked issue ID -> blocker issue IDs. */
  blocks = new Map<string, string[]>();
  comments: Array<{ issueId: string; body: string }> = [];
  activities: FakeActivity[] = [];
  /** Agent session ID -> every plan posted, in order. */
  plans = new Map<string, PlanStep[][]>();
  urls: Array<{ sessionId: string; label: string; url: string }> = [];
  labels: IssueLabel[] = [];
  /** What `listProjects` returns. */
  projects: Project[] = [];
  /** What `listProjectMilestones` returns. */
  projectMilestones: ProjectMilestone[] = [];
  /** What `listCycles` returns. */
  cycles: Cycle[] = [];
  /** What `listUsers` returns. */
  users: User[] = [];
  /**
   * Page size of the workspace lists (`listIssueLabels`, `listProjects`, ...): they read every page,
   * one `pageRequests` entry per page, like the SDK gateway.
   */
  pageSize = 50;
  /** Every page those lists read, by method name, in order. */
  pageRequests: Array<{ method: string; after: number }> = [];
  /** What `listTeams` returns. */
  teams: Team[] = [{ id: "team-1", key: "ENG", name: "Engineering" }];
  /** What `getViewer` returns: the app user. */
  viewer: Viewer = { id: "app-user", name: "Omniralph" };
  /**
   * Every delegation, by `delegation.delegateIssue` or `createIssue` with `delegateId`, in order; a null
   * `delegateId` removed the issue's delegate.
   */
  delegations: Array<{ issueId: string; delegateId: string | null }> = [];
  /** Workflow states of particular teams, in position order (others have `workflowStates`). */
  workflowStatesByTeam = new Map<string, WorkflowState[]>();
  /** Every `listIssues` filter, in order. */
  issueLists: LinearListIssuesFilter[] = [];
  /** Every team's workflow states, in position order. */
  workflowStates: WorkflowState[] = (
    ["backlog", "unstarted", "started", "completed", "canceled"] as const
  ).map((type, position) => ({ id: `state-${type}`, name: type, type, position }));
  /** Every `linkUrl` call, in order. */
  links: Array<{ issueId: string; url: string; title?: string }> = [];
  /** Every `setIssueState` call, in order. */
  stateChanges: Array<{ issueId: string; target: IssueStateTarget }> = [];
  /** Every `updateIssue` call, in order. */
  issueUpdates: Array<{ issueId: string; input: UpdateIssueInput }> = [];
  /** Every `addIssueLabels` / `removeIssueLabel` call, in order. */
  labelChanges: Array<{ issueId: string; added?: string[]; removed?: string[] }> = [];
  /** Every agent session `sessions.createSessionOnIssue` opened, in order. */
  sessionsCreated: Array<{ issueId: string; sessionId: string }> = [];
  /** Issue ID -> the sessions `sessions.listOpenSessions` finds on it (none by default). */
  openSessions = new Map<string, string[]>();
  /** Issue ID -> its comments, oldest first. */
  commentsByIssue = new Map<string, IssueComment[]>();
  /** Upload URL -> the file `uploads.downloadUpload` returns (any other URL: 404). */
  uploadedFiles = new Map<
    string,
    { contentType: string; body: string | Uint8Array<ArrayBuffer>; status?: number }
  >();
  /** Every file `uploadFile` uploaded, in order (its asset URL is `assetUrl`). */
  uploaded: Array<{ filename: string; contentType: string; size: number; assetUrl: string }> = [];
  /** Every `downloadUpload` URL, in order. */
  downloads: string[] = [];
  /** Documents `documents.getDocument` finds, by ID. */
  documentsById = new Map<string, TrackerDocument>();
  /** Every `searchIssues` call, in order. */
  searches: Array<{ query: string; first?: number }> = [];
  /**
   * Issue ID -> its routing fields `IssueSummary` doesn't carry (milestone, cycle, estimate,
   * due date) or overrides of those it does, for `getRoutingFields`.
   */
  routingFields = new Map<string, Partial<RoutingIssueFields>>();
  /** Every `createIssue` input, in order. */
  created: LinearCreateIssueInput[] = [];
  /** Cycle IDs `createIssue` refuses, as Linear may a completed cycle. */
  closedCycles = new Set<string>();
  /** Every `getRoutingFields` call, in order. */
  routingLoads: string[] = [];
  /**
   * Calls by method name, e.g. to fail one: `failures.set("getIssue", new Error())`
   * (a capability's methods by their own name, e.g. `createSessionOnIssue`).
   */
  failures = new Map<string, Error>();

  add(partial: Partial<IssueSummary> & { title: string }): IssueSummary {
    this.seq += 1;
    const id = partial.id ?? `issue-${this.seq}`;
    const issue: IssueSummary = {
      id,
      identifier: partial.identifier ?? `ENG-${this.seq}`,
      description: "",
      url: `https://linear.app/acme/issue/${partial.identifier ?? `ENG-${this.seq}`}`,
      branchName: `eng-${this.seq}-branch`,
      teamId: "team-1",
      teamKey: "ENG",
      stateType: "unstarted",
      stateName: "Todo",
      labels: [],
      priority: 0,
      updatedAt: this.tick(),
      ...partial,
    };
    this.issues.set(id, issue);
    return issue;
  }

  /** The next `updatedAt`. */
  private tick(): string {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  /** Marks the issue changed (a later `updatedAt`), as a change in Linear does. */
  touch(idOrIdentifier: string): void {
    this.find(idOrIdentifier).updatedAt = this.tick();
  }

  private teamKeyOf(teamId: string): { teamKey?: string } {
    const teamKey =
      [...this.issues.values()].find((i) => i.teamId === teamId)?.teamKey ??
      this.teams.find((t) => t.id === teamId)?.key;
    return teamKey ? { teamKey } : {};
  }

  private statesOf(teamId: string): WorkflowState[] {
    return this.workflowStatesByTeam.get(teamId) ?? this.workflowStates;
  }

  /** The issue's workflow state: its `stateId`, else its team's state of its name and type. */
  private stateIdOf(issue: IssueSummary): string | undefined {
    if (issue.stateId) return issue.stateId;
    const states = this.statesOf(issue.teamId);
    return (
      states.find((s) => s.type === issue.stateType && s.name === issue.stateName) ??
      states.find((s) => s.type === issue.stateType)
    )?.id;
  }

  /** The issue's project ID: its `projectId`, else the listed project of its name. */
  private projectIdOf(issue: IssueSummary): string | undefined {
    return (
      issue.projectId ??
      (issue.projectName ? this.projects.find((p) => p.name === issue.projectName)?.id : undefined)
    );
  }

  /** A copy of the issue with what Linear also returns: its state's ID, team name and project ID. */
  private summaryOf(issue: IssueSummary): IssueSummary {
    const stateId = this.stateIdOf(issue);
    const teamName = issue.teamName ?? this.teams.find((t) => t.id === issue.teamId)?.name;
    const projectId = this.projectIdOf(issue);
    const delegated = this.delegations.some((d) => d.issueId === issue.id);
    const delegateId = delegated ? this.delegateOf(issue.id) : issue.delegateId;
    const { hasSubIssues: _stored, ...rest } = issue;
    return {
      ...rest,
      ...(delegateId && { delegateId }),
      ...(stateId && { stateId }),
      ...(teamName && { teamName }),
      ...(projectId && { projectId }),
      ...(this.hasOpenChildren(issue.id) && { hasSubIssues: true }),
    };
  }

  /** Whether the issue has sub-issues that aren't canceled (`hasSubIssues`). */
  private hasOpenChildren(issueId: string): boolean {
    return [...this.issues.values()].some(
      (i) => i.parentId === issueId && i.stateType !== "canceled",
    );
  }

  /** Who the issue is delegated to: its latest delegation. */
  delegateOf(issueId: string): string | undefined {
    return this.delegations.findLast((d) => d.issueId === issueId)?.delegateId ?? undefined;
  }

  private fail(method: string): void {
    const error = this.failures.get(method);
    if (error) throw error;
  }

  private find(idOrIdentifier: string): IssueSummary {
    const issue =
      this.issues.get(idOrIdentifier) ??
      [...this.issues.values()].find((i) => i.identifier === idOrIdentifier);
    if (!issue) throw new TrackerNotFoundError("issue", idOrIdentifier);
    return issue;
  }

  async getWorkspace() {
    return { id: "org-1", name: "Acme" };
  }
  async listTeams(): Promise<Team[]> {
    this.fail("listTeams");
    return this.teams.map((t) => ({ ...t }));
  }
  async getViewer(): Promise<Viewer> {
    this.fail("getViewer");
    return { ...this.viewer };
  }
  async getIssue(idOrIdentifier: string) {
    this.fail("getIssue");
    return this.summaryOf(this.find(idOrIdentifier));
  }
  private routingFieldsOf(issue: IssueSummary): RoutingIssueFields {
    const parent = issue.parentId ? this.issues.get(issue.parentId) : undefined;
    return {
      id: issue.id,
      identifier: issue.identifier,
      title: issue.title,
      description: issue.description,
      team: issue.teamKey || null,
      project: issue.projectName ?? null,
      projectMilestone: null,
      cycle: null,
      state: issue.stateName || null,
      stateType: issue.stateType || null,
      priority: issue.priority,
      assignee: issue.assigneeId ?? null,
      creator: issue.creator?.id ?? null,
      parent: parent?.identifier ?? null,
      parentId: issue.parentId ?? null,
      labels: [...issue.labels],
      estimate: null,
      dueDate: null,
      teamId: issue.teamId || null,
      projectId: null,
      projectMilestoneId: null,
      ...this.routingFields.get(issue.id),
    };
  }
  async getRoutingFields(idOrIdentifier: string): Promise<RoutingIssue> {
    this.fail("getRoutingFields");
    const issue = this.find(idOrIdentifier);
    this.routingLoads.push(issue.id);
    const parent = issue.parentId ? this.issues.get(issue.parentId) : undefined;
    return {
      issue: this.routingFieldsOf(issue),
      parent: parent ? this.routingFieldsOf(parent) : null,
    };
  }
  async getChildren(issueId: string) {
    return [...this.issues.values()].filter((i) => i.parentId === issueId).map((i) => ({ ...i }));
  }
  async getComments(issueId: string): Promise<IssueComment[]> {
    this.fail("getComments");
    return (this.commentsByIssue.get(issueId) ?? []).map((c) => ({ ...c }));
  }
  /** Issues whose identifier, title or description contains the query (ignoring case). */
  async searchIssues(query: string, options: { first?: number } = {}): Promise<IssueSummary[]> {
    this.fail("searchIssues");
    this.searches.push({ query, ...(options.first !== undefined && { first: options.first }) });
    const term = query.toLowerCase();
    return [...this.issues.values()]
      .filter((i) =>
        [i.identifier, i.title, i.description].some((text) => text.toLowerCase().includes(term)),
      )
      .slice(0, options.first ?? 10)
      .map((i) => ({ ...i }));
  }
  readonly documents: TrackerDocuments = {
    getDocument: async (idOrSlugId) => {
      this.fail("getDocument");
      const document =
        this.documentsById.get(idOrSlugId) ??
        [...this.documentsById.values()].find((d) => d.url.endsWith(`-${idOrSlugId}`));
      if (!document) throw new TrackerNotFoundError("document", idOrSlugId);
      return { ...document };
    },
  };
  async getBlockers(issueId: string): Promise<Blocker[]> {
    this.fail("getBlockers");
    return this.blockersOf(issueId);
  }
  private blockersOf(issueId: string): Blocker[] {
    return (this.blocks.get(issueId) ?? []).map((id) => {
      const blocker = this.find(id);
      return {
        id: blocker.id,
        identifier: blocker.identifier,
        title: blocker.title,
        stateType: blocker.stateType,
        ...(blocker.stateName && { stateName: blocker.stateName }),
      };
    });
  }
  /** Like Linear's: issues matching every condition, in creation order, `first` per page. */
  async listIssues(filter: LinearListIssuesFilter): Promise<LinearIssuePage> {
    this.fail("listIssues");
    this.issueLists.push(structuredClone(filter));
    const labelNames = filter.labelIds?.map((id) => this.labelName(id).toLowerCase());
    const same = (a: string | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();
    const matches = [...this.issues.values()].filter((issue) => {
      if (filter.teamId && issue.teamId !== filter.teamId) return false;
      if (filter.teamKey && !same(issue.teamKey, filter.teamKey)) return false;
      if (filter.projectId && this.projectIdOf(issue) !== filter.projectId) return false;
      if (filter.projectName && !same(issue.projectName, filter.projectName)) return false;
      if (filter.labelNames?.length) {
        if (!issue.labels.some((l) => filter.labelNames!.some((name) => same(l, name)))) {
          return false;
        }
      }
      if (filter.withoutProject && (this.projectIdOf(issue) || issue.projectName)) return false;
      if (labelNames && labelNames.length > 0) {
        if (!issue.labels.some((l) => labelNames.includes(l.toLowerCase()))) return false;
      }
      const delegate = this.delegateOf(issue.id);
      if (filter.delegateId && delegate !== filter.delegateId) return false;
      if (filter.notDelegateId && delegate === filter.notDelegateId) return false;
      if (filter.stateTypes && !filter.stateTypes.includes(issue.stateType)) return false;
      if (
        filter.identifiers &&
        !filter.identifiers.some((identifier) => same(identifier.trim(), issue.identifier))
      ) {
        return false;
      }
      if (filter.stateMatch) {
        const { types, typesExceptTeamIds, ids } = filter.stateMatch;
        const stateId = this.stateIdOf(issue);
        const byType =
          types.includes(issue.stateType) && !typesExceptTeamIds.includes(issue.teamId);
        if (!byType && !(stateId && ids.includes(stateId))) return false;
      }
      return true;
    });
    const offset = filter.after ? Number(filter.after) : 0;
    const page = matches.slice(offset, offset + filter.first);
    const next = offset + page.length;
    return {
      issues: page.map((issue): LinearIssueWithBlockers => {
        const parent = issue.parentId ? this.issues.get(issue.parentId) : undefined;
        return {
          ...this.summaryOf(issue),
          blockers: this.blockersOf(issue.id),
          ...(filter.withRoutingFields && {
            routing: {
              issue: this.routingFieldsOf(issue),
              parent: parent ? this.routingFieldsOf(parent) : null,
            },
          }),
        };
      }),
      endCursor: next < matches.length ? String(next) : null,
    };
  }
  async getWorkflowStates(teamId: string): Promise<WorkflowState[]> {
    this.fail("getWorkflowStates");
    return this.statesOf(teamId).map((s) => ({ ...s }));
  }
  /** Like Linear's: the team's label of this name, else the workspace's. */
  async findLabel(teamId: string, name: string) {
    const named = this.labels.filter((l) => l.name.toLowerCase() === name.toLowerCase());
    return named.find((l) => l.teamId === teamId) ?? named.find((l) => !l.teamId) ?? null;
  }
  /** Like Linear's, refuses a name the team or the workspace has a label of already. */
  async createLabel(teamId: string, name: string) {
    const taken = this.labels.some(
      (l) => l.name.toLowerCase() === name.toLowerCase() && (!l.teamId || l.teamId === teamId),
    );
    if (taken) throw new TrackerInvalidInputError(`A label named ${name} already exists`);
    const label = { id: `label-${this.labels.length + 1}`, name, teamId };
    this.labels.push(label);
    return label;
  }
  /** Every item of `items`, read `pageSize` at a time. */
  private allPages<T>(method: string, items: T[]): T[] {
    const nodes: T[] = [];
    let after = 0;
    for (;;) {
      this.pageRequests.push({ method, after });
      const page = items.slice(after, after + this.pageSize);
      nodes.push(...page);
      after += page.length;
      if (page.length === 0 || after >= items.length) return nodes;
    }
  }
  async listLabels(): Promise<IssueLabel[]> {
    this.fail("listLabels");
    return this.allPages("listLabels", this.labels).map((l) => ({ ...l }));
  }
  async listProjects(): Promise<Project[]> {
    this.fail("listProjects");
    return this.allPages("listProjects", this.projects).map((p) => ({ ...p }));
  }
  async listProjectMilestones(): Promise<ProjectMilestone[]> {
    this.fail("listProjectMilestones");
    return this.allPages("listProjectMilestones", this.projectMilestones).map((m) => ({ ...m }));
  }
  async listCycles(): Promise<Cycle[]> {
    this.fail("listCycles");
    return this.allPages("listCycles", this.cycles).map((c) => ({ ...c }));
  }
  async listUsers(): Promise<User[]> {
    this.fail("listUsers");
    return this.allPages("listUsers", this.users).map((u) => ({ ...u }));
  }
  async createIssue(input: LinearCreateIssueInput) {
    this.fail("createIssue");
    if (input.cycleId && this.closedCycles.has(input.cycleId)) {
      throw new TrackerInvalidInputError(`cycle ${input.cycleId} is completed`);
    }
    const issue = this.add({
      title: input.title,
      description: input.description,
      parentId: input.parentId,
      teamId: input.teamId,
      // The team's key, as on its other issues (else its team's, else the default).
      ...this.teamKeyOf(input.teamId),
      priority: toIssuePriority(input.priority),
      subIssueSortOrder: input.subIssueSortOrder,
      labels: input.labels ?? [],
      projectName:
        input.projectName ??
        (input.projectId ? this.projects.find((p) => p.id === input.projectId)?.name : undefined),
      projectId: input.projectId,
    });
    // Like Linear's: a label the team doesn't have yet is created for it.
    for (const name of input.labels ?? []) {
      if (!(await this.findLabel(input.teamId, name))) await this.createLabel(input.teamId, name);
    }
    this.created.push({ ...input });
    if (input.projectId || input.projectMilestoneId || input.cycleId) {
      this.routingFields.set(issue.id, {
        ...(input.projectId && { projectId: input.projectId }),
        ...(input.projectMilestoneId && { projectMilestoneId: input.projectMilestoneId }),
        ...(input.cycleId && { cycle: input.cycleId }),
      });
    }
    if (input.delegateId !== undefined) {
      this.delegations.push({ issueId: issue.id, delegateId: input.delegateId });
    }
    return { ...issue };
  }
  async createBlocksRelation(blockerId: string, blockedId: string) {
    this.blocks.set(blockedId, [...(this.blocks.get(blockedId) ?? []), blockerId]);
  }
  /**
   * Like Linear's: the state of `target.id`, else one with `target.name` (ignoring case), else
   * the first of `target.type`.
   */
  async setIssueState(issueId: string, target: IssueStateTarget) {
    this.fail("setIssueState");
    this.stateChanges.push({ issueId, target });
    const issue = this.find(issueId);
    const states = this.statesOf(issue.teamId);
    const name = target.name?.toLowerCase();
    const state =
      (target.id && states.find((s) => s.id === target.id)) ||
      (name && states.find((s) => s.name.toLowerCase() === name)) ||
      (target.type && states.find((s) => s.type === target.type));
    if (!state) return;
    issue.updatedAt = this.tick();
    issue.stateType = state.type;
    issue.stateName = state.name;
    if (issue.stateId !== undefined || target.id) issue.stateId = state.id;
  }
  async updateIssue(issueId: string, input: UpdateIssueInput) {
    this.fail("updateIssue");
    this.issueUpdates.push({ issueId, input: { ...input } });
    const issue = this.find(issueId);
    if (Object.values(input).some((value) => value !== undefined)) issue.updatedAt = this.tick();
    if (input.title !== undefined) issue.title = input.title;
    if (input.description !== undefined) issue.description = input.description;
    if (input.priority !== undefined) issue.priority = input.priority;
  }
  /** A label's name in `labels`, else its ID (issues hold label names). */
  private labelName(labelId: string): string {
    return this.labels.find((l) => l.id === labelId)?.name ?? labelId;
  }
  async addIssueLabels(issueId: string, labelIds: string[]) {
    this.fail("addIssueLabels");
    this.labelChanges.push({ issueId, added: [...labelIds] });
    const issue = this.find(issueId);
    const have = new Set(issue.labels.map((l) => l.toLowerCase()));
    for (const name of labelIds.map((id) => this.labelName(id))) {
      if (!have.has(name.toLowerCase())) {
        issue.labels = [...issue.labels, name];
        issue.updatedAt = this.tick();
      }
      have.add(name.toLowerCase());
    }
  }
  async removeIssueLabel(issueId: string, labelId: string) {
    this.fail("removeIssueLabel");
    this.labelChanges.push({ issueId, removed: [labelId] });
    const issue = this.find(issueId);
    const name = this.labelName(labelId).toLowerCase();
    const labels = issue.labels.filter((l) => l.toLowerCase() !== name);
    if (labels.length !== issue.labels.length) issue.updatedAt = this.tick();
    issue.labels = labels;
  }
  readonly parentIssues: TrackerParentIssues = {
    createParentIssue: ({ teamId, title, description, projectId }) =>
      this.createIssue({ teamId, title, description, ...(projectId && { projectId }) }),
    fileUnder: async (parentId, issueId) => {
      this.fail("fileUnder");
      const parent = this.find(parentId);
      const issue = this.find(issueId);
      issue.parentId = parent.id;
      issue.updatedAt = this.tick();
    },
  };
  readonly delegation: TrackerDelegation = {
    delegateIssue: async (issueId, delegateId) => {
      this.fail("delegateIssue");
      const issue = this.find(issueId);
      issue.updatedAt = this.tick();
      this.delegations.push({ issueId: issue.id, delegateId });
    },
  };
  readonly sessions: TrackerSessions = {
    createSessionOnIssue: async (issueId) => {
      this.fail("createSessionOnIssue");
      const issue = this.find(issueId);
      const sessionId = `session-${this.sessionsCreated.length + 1}`;
      this.sessionsCreated.push({ issueId: issue.id, sessionId });
      return sessionId;
    },
    createActivity: async (sessionId, content, options) => {
      this.activities.push({ sessionId, content, ...(options && { options }) });
    },
    updatePlan: async (sessionId, plan) => {
      this.plans.set(sessionId, [...(this.plans.get(sessionId) ?? []), plan]);
    },
    addExternalUrl: async (sessionId, label, url) => {
      this.urls.push({ sessionId, label, url });
    },
    listOpenSessions: async (issueId) => {
      this.fail("listOpenSessions");
      return [...(this.openSessions.get(this.find(issueId).id) ?? [])];
    },
  };
  async addComment(issueId: string, body: string) {
    this.fail("addComment");
    this.comments.push({ issueId, body });
  }
  async linkUrl(issueId: string, url: string, title?: string) {
    this.fail("linkUrl");
    this.links.push({ issueId, url, ...(title !== undefined && { title }) });
  }

  readonly uploads: TrackerUploads = {
    isUploadUrl: isLinearUploadUrl,
    findUploads: findLinearUploads,
    downloadUpload: async (url) => {
      this.fail("downloadUpload");
      this.downloads.push(url);
      const upload = this.uploadedFiles.get(url);
      if (!upload)
        return { ok: false, status: 404, contentType: "", contentLength: null, body: null };
      const bytes =
        typeof upload.body === "string" ? new TextEncoder().encode(upload.body) : upload.body;
      const status = upload.status ?? 200;
      const ok = status >= 200 && status < 300;
      return {
        ok,
        status,
        contentType: upload.contentType,
        contentLength: bytes.byteLength,
        body: ok ? new Response(bytes).body : null,
      };
    },
    uploadFile: async (input) => {
      this.fail("uploadFile");
      const assetUrl = `https://uploads.linear.app/fake/${this.uploaded.length + 1}/${encodeURIComponent(input.filename)}`;
      this.uploaded.push({
        filename: input.filename,
        contentType: input.contentType,
        size: input.data.byteLength,
        assetUrl,
      });
      return assetUrl;
    },
  };

  /** Bodies of the session's activities of one type, in order. */
  bodies(sessionId: string, type: ActivityContent["type"]): string[] {
    return this.activities
      .filter((a) => a.sessionId === sessionId && a.content.type === type)
      .map((a) => ("body" in a.content ? a.content.body : ""));
  }

  /** The session's latest plan. */
  plan(sessionId: string): PlanStep[] | undefined {
    return this.plans.get(sessionId)?.at(-1);
  }
}
