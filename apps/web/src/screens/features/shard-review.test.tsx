// @vitest-environment jsdom
import "@/components/pickers/test-dom";
import type * as OmniralphUi from "@omniralph/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CurrentUserProvider, type SessionUser } from "@/components/current-user";
import {
  createTestQueryClient,
  jsonResponse,
  mockFetch,
  TEST_ORGANIZATION_ID,
  testUser,
  type SeenRequest,
} from "@/components/query-test-utils";
import type {
  FeatureShardDraftRow,
  FeatureShardRow,
  FeatureShardView,
} from "@/lib/api/feature-shards";
import type { FeatureRow } from "@/lib/api/features";
import {
  APPROVE,
  APPROVE_AND_NEXT,
  DEFAULT_REPO_LABEL,
  DISCARD_ACTION,
  FILE_ACTION,
  FILE_IN_LABEL,
  LEFTOVERS_TITLE,
  MAPPING_OMNIRALPH,
  MAPPING_PARENT_ISSUE,
  NO_SHARD,
  NOT_DEFAULT_NOTE,
  REVIEW_ACTION,
  FINISH_ACTION,
  SHARD_ACTION,
  TARGETS_FAILED,
  ShardPanel,
} from "./shard-review";

const ui = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@omniralph/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof OmniralphUi>()),
  toast: ui.toast,
}));

const FEATURE_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const REPO_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
const OTHER_REPO_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";
const SHARD_PATH = `/api/ui/features/${FEATURE_ID}/shard`;

const member: SessionUser = {
  ...testUser,
  role: "member",
  organizations: [{ id: TEST_ORGANIZATION_ID, name: "Acme", role: "member" }],
};

const feature: FeatureRow = {
  id: FEATURE_ID,
  name: "Invoicing",
  status: "planning",
  repository: { id: REPO_ID, provider: "github", fullPath: "acme/portal" },
  epicCount: 0,
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
};

function draftRow(
  key: string,
  overrides: Partial<FeatureShardDraftRow> = {},
): FeatureShardDraftRow {
  return {
    key,
    title: `Epic ${key}`,
    description: `## Problem\n\nPeople need epic ${key}.`,
    covers: [],
    dependsOn: [],
    notes: [],
    decision: "pending",
    edited: false,
    filed: null,
    repositoryId: null,
    ...overrides,
  };
}

function shardRow(overrides: Partial<FeatureShardRow> = {}): FeatureShardRow {
  return {
    id: "ffffffff-ffff-4fff-8fff-fffffffffff1",
    status: "review",
    planVersion: 2,
    sections: [
      { name: "Storage", body: "Store invoices in Postgres." },
      { name: "Export", body: "Export invoices as CSV." },
    ],
    drafts: [
      draftRow("E1", { covers: ["Storage"], notes: ["Builds the storage."] }),
      draftRow("E2", { covers: ["Export"], dependsOn: ["E1"] }),
    ],
    exempt: [],
    summary: "Two epics, storage first.",
    leftovers: [],
    error: null,
    rounds: [
      { number: 1, status: "done", passed: false, summary: "The export is missing." },
      { number: 2, status: "done", passed: true, summary: "Every section is covered." },
    ],
    maxRounds: 3,
    repositoryId: null,
    createdAt: "2026-11-04T10:00:00.000Z",
    filedAt: null,
    ...overrides,
  };
}

/** The server's sharding view; PATCH, POST and DELETE change it. */
let current: FeatureShardView;
let seen: SeenRequest[];
/** Whether the work item targets fail to load. */
let targetsFail: boolean;

function serve() {
  seen = mockFetch({
    [`GET ${SHARD_PATH}`]: () => jsonResponse(current),
    [`POST ${SHARD_PATH}`]: () => {
      current = {
        ...current,
        shard: shardRow({
          status: "drafting",
          drafts: [],
          rounds: [{ number: 1, status: "working", passed: null, summary: null }],
        }),
      };
      return jsonResponse(current);
    },
    [`DELETE ${SHARD_PATH}`]: () => {
      current = { ...current, shard: { ...current.shard!, status: "canceled" } };
      return jsonResponse(current);
    },
    [`POST ${SHARD_PATH}/file`]: () => {
      const shard = current.shard!;
      current = {
        ...current,
        shard: {
          ...shard,
          status: "filed",
          drafts: shard.drafts.map((draft, index) =>
            draft.decision === "approved"
              ? { ...draft, filed: { identifier: `ENG-${index + 1}`, url: "https://linear.app/x" } }
              : draft,
          ),
        },
      };
      return jsonResponse(current);
    },
    "GET /api/ui/work-items/targets": () =>
      targetsFail
        ? jsonResponse({ error: "internal" }, 500)
        : jsonResponse({
            targets: [REPO_ID, OTHER_REPO_ID].map((id, index) => ({
              repository: {
                id,
                provider: "github",
                fullPath: index === 0 ? "acme/portal" : "acme/api",
                name: index === 0 ? "portal" : "api",
              },
              organization: { id: TEST_ORGANIZATION_ID, name: "Acme", role: "admin" },
              tracker: "linear",
              team: index === 0 ? "ENG" : "API",
              project: index === 0 ? "Portal" : null,
            })),
          }),
    ...Object.fromEntries(
      ["E1", "E2", "E3"].map((key) => [
        `PATCH ${SHARD_PATH}/drafts/${key}`,
        (request: SeenRequest) => {
          const shard = current.shard!;
          const body = request.body as Partial<FeatureShardDraftRow>;
          current = {
            ...current,
            shard: {
              ...shard,
              drafts: shard.drafts.map((draft) =>
                draft.key === key
                  ? {
                      ...draft,
                      ...body,
                      edited:
                        draft.edited || body.title !== undefined || body.description !== undefined,
                    }
                  : draft,
              ),
            },
          };
          return jsonResponse(current);
        },
      ]),
    ),
  });
}

function renderPanel(user: SessionUser = testUser, editable = true) {
  return render(
    <CurrentUserProvider user={user}>
      <QueryClientProvider client={createTestQueryClient()}>
        <ShardPanel feature={feature} editable={editable} />
      </QueryClientProvider>
    </CurrentUserProvider>,
  );
}

/** The selected draft's detail. */
const detail = (key: string) => screen.findByRole("article", { name: new RegExp(`^${key}: `) });
/** The draft's row in the list. */
const row = (key: string) =>
  within(screen.getByRole("list", { name: "Drafted epics" })).getByRole("button", {
    name: new RegExp(`\\b${key}\\b`),
  });
const reviewButton = () => screen.getByRole("button", { name: /^Review and file / });
/** Neither disabled nor disabled with a reason (`aria-disabled`). */
const enabled = (button: HTMLElement) =>
  !(button as HTMLButtonElement).disabled && button.getAttribute("aria-disabled") !== "true";
const repoSelect = async (key: string) =>
  (await within(await detail(key)).findByRole("combobox", {
    name: FILE_IN_LABEL,
  })) as HTMLSelectElement;
const patches = () =>
  seen
    .filter((request) => request.method === "PATCH")
    .map((request) => [request.path, request.body]);
const filed = () => seen.find((request) => request.path === `${SHARD_PATH}/file`)?.body;

beforeEach(() => {
  ui.toast.mockReset();
  targetsFail = false;
  current = { shard: shardRow(), featureMapping: "omniralph", parentIssue: null };
  serve();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the feature's epics", () => {
  it("starts sharding the Plan and shows the round being drafted", async () => {
    current = { ...current, shard: null };
    renderPanel();
    expect(await screen.findByText(NO_SHARD)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: SHARD_ACTION }));
    expect(await screen.findByText("Round 1 of 3: drafting")).toBeTruthy();
    expect(seen.some((request) => request.method === "POST" && request.path === SHARD_PATH)).toBe(
      true,
    );
    expect(screen.getByRole("button", { name: DISCARD_ACTION })).toBeTruthy();
  });

  it("shows one draft beside the list, with its Plan sections, dependencies and the verifier's notes", async () => {
    current = {
      ...current,
      shard: shardRow({
        leftovers: ["Epic E2 adds scope the Plan lacks: a billing page."],
        exempt: [{ section: "Glossary", reason: "Definitions only." }],
      }),
    };
    renderPanel();
    // The first draft waiting for review opens.
    const first = await detail("E1");
    expect(within(first).getByText("Builds the storage.")).toBeTruthy();
    // A covered section's Plan text opens in place.
    expect(within(first).queryByText("Store invoices in Postgres.")).toBeNull();
    await userEvent.click(within(first).getByRole("button", { name: "Storage" }));
    expect(within(first).getByRole("region", { name: "Plan: Storage" }).textContent).toContain(
      "Store invoices in Postgres.",
    );

    // A dependency opens the draft it waits for.
    await userEvent.click(row("E2"));
    await userEvent.click(within(await detail("E2")).getByRole("button", { name: "E1 Epic E1" }));
    expect(await detail("E1")).toBeTruthy();

    expect(screen.getByText("Verified in round 2 of 3 · 1 section needs no epic")).toBeTruthy();
    expect(screen.getByText("Round 1 of 3: sent back")).toBeTruthy();
    expect(screen.getByText("Glossary: Definitions only.")).toBeTruthy();
    const leftovers = screen.getByRole("note", { name: LEFTOVERS_TITLE });
    expect(within(leftovers).getByText(/adds scope the Plan lacks/)).toBeTruthy();
  });

  it("edits a draft, approves it and moves on to the next one, and files once every draft is decided", async () => {
    renderPanel();
    const first = await detail("E1");
    await userEvent.click(within(first).getByRole("button", { name: "Edit" }));
    const title = within(first).getByRole("textbox", { name: "Title" });
    await userEvent.clear(title);
    await userEvent.type(title, "Store invoices");
    await userEvent.click(within(first).getByRole("button", { name: "Save" }));
    expect(await within(await detail("E1")).findByText("Edited")).toBeTruthy();
    expect(enabled(reviewButton())).toBe(false);

    await userEvent.click(
      within(await detail("E1")).getByRole("button", { name: APPROVE_AND_NEXT }),
    );
    // The last draft to review offers a plain Approve.
    const second = await detail("E2");
    expect(within(second).getByRole("button", { name: APPROVE })).toBeTruthy();
    expect(screen.getByRole("button", { name: "1 to review" })).toBeTruthy();
    expect(enabled(reviewButton())).toBe(false);

    await userEvent.click(within(second).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(enabled(reviewButton())).toBe(true));
    expect(screen.queryByRole("button", { name: /to review$/ })).toBeNull();
    expect(patches()).toEqual([
      [
        `${SHARD_PATH}/drafts/E1`,
        { title: "Store invoices", description: "## Problem\n\nPeople need epic E1." },
      ],
      [`${SHARD_PATH}/drafts/E1`, { decision: "approved" }],
      [`${SHARD_PATH}/drafts/E2`, { decision: "removed" }],
    ]);
  });

  it("chooses each draft's repo before it is approved, and files each in its own repo", async () => {
    current = {
      ...current,
      shard: shardRow({
        drafts: [
          draftRow("E1"),
          draftRow("E2", { repositoryId: OTHER_REPO_ID }),
          draftRow("E3", { decision: "removed" }),
        ],
      }),
    };
    renderPanel();
    const repo = await repoSelect("E1");
    await waitFor(() => expect(repo.value).toBe(REPO_ID));
    expect([...repo.options].map((option) => option.text)).toEqual(["acme/portal", "acme/api"]);
    expect(within(await detail("E1")).getByText("Team ENG, project Portal.")).toBeTruthy();
    expect(within(await detail("E1")).queryByText(NOT_DEFAULT_NOTE)).toBeNull();

    // A draft's recorded repo beats the default, and it says so.
    await userEvent.click(row("E2"));
    expect((await repoSelect("E2")).value).toBe(OTHER_REPO_ID);
    expect(within(await detail("E2")).getByText("Team API.")).toBeTruthy();
    expect(within(await detail("E2")).getByText(NOT_DEFAULT_NOTE)).toBeTruthy();

    // A removed draft has no repo to choose.
    await userEvent.click(row("E3"));
    expect(within(await detail("E3")).queryByRole("combobox", { name: FILE_IN_LABEL })).toBeNull();

    // The default applies to every draft; each can still choose its own after.
    const fallback = screen.getByRole("combobox", {
      name: DEFAULT_REPO_LABEL,
    }) as HTMLSelectElement;
    await userEvent.selectOptions(fallback, OTHER_REPO_ID);
    await userEvent.click(row("E1"));
    expect((await repoSelect("E1")).value).toBe(OTHER_REPO_ID);
    // A new default also replaces a draft's recorded repo (E2's acme/api).
    await userEvent.selectOptions(fallback, REPO_ID);
    await userEvent.click(row("E2"));
    expect((await repoSelect("E2")).value).toBe(REPO_ID);
    await userEvent.selectOptions(fallback, OTHER_REPO_ID);
    expect((await repoSelect("E2")).value).toBe(OTHER_REPO_ID);
    await userEvent.click(row("E1"));
    await userEvent.selectOptions(await repoSelect("E1"), REPO_ID);
    expect(within(await detail("E1")).getByText(NOT_DEFAULT_NOTE)).toBeTruthy();

    await userEvent.click(
      within(await detail("E1")).getByRole("button", { name: APPROVE_AND_NEXT }),
    );
    await userEvent.click(within(await detail("E2")).getByRole("button", { name: APPROVE }));
    await waitFor(() => expect(enabled(reviewButton())).toBe(true));
    expect(
      within(screen.getByRole("list", { name: "Epics per repo" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["1 → acme/portal", "1 → acme/api"]);

    // Filing shows the drafts grouped by repo before anything is filed.
    await userEvent.click(reviewButton());
    const sheet = await screen.findByRole("dialog", { name: FILE_ACTION(2) });
    expect(within(sheet).getByRole("region", { name: "acme/portal" }).textContent).toContain(
      "Epic E1",
    );
    expect(within(sheet).getByRole("region", { name: "acme/api" }).textContent).toContain(
      "Epic E2",
    );
    expect(within(sheet).getByText(/1 removed draft isn't filed/)).toBeTruthy();
    expect(
      within(sheet).getByText(new RegExp(MAPPING_OMNIRALPH.replace(/[.;]/g, "."))),
    ).toBeTruthy();
    expect(filed()).toBeUndefined();
    await userEvent.click(within(sheet).getByRole("button", { name: FILE_ACTION(2) }));

    expect((await screen.findAllByText("Filed as ENG-1")).length).toBeGreaterThan(0);
    expect(filed()).toEqual({
      drafts: [
        { key: "E1", repositoryId: REPO_ID },
        { key: "E2", repositoryId: OTHER_REPO_ID },
      ],
    });
    expect(ui.toast).toHaveBeenCalledWith("Filed 2 epics. Om is triaging them into tasks.");
  });

  it("keeps showing the first draft after it is decided", async () => {
    renderPanel();
    await userEvent.click(within(await detail("E1")).getByRole("button", { name: "Remove" }));
    expect(await within(await detail("E1")).findByRole("button", { name: "Restore" })).toBeTruthy();
  });

  it("finishes a filing that stopped after every approved epic was filed", async () => {
    current = {
      ...current,
      shard: shardRow({
        error: "Linear didn't take every epic (Linear is down).",
        drafts: [
          draftRow("E1", {
            decision: "approved",
            repositoryId: REPO_ID,
            filed: { identifier: "ENG-1", url: "https://linear.app/x" },
          }),
          draftRow("E2", { decision: "removed" }),
        ],
      }),
    };
    renderPanel();
    const finish = await screen.findByRole("button", { name: FINISH_ACTION });
    expect(enabled(finish)).toBe(true);
    await userEvent.click(finish);
    const sheet = await screen.findByRole("dialog", { name: FINISH_ACTION });
    await userEvent.click(within(sheet).getByRole("button", { name: FINISH_ACTION }));
    await waitFor(() => expect(filed()).toEqual({ drafts: [] }));
  });

  it("keeps a draft's unsaved edit while another draft is shown", async () => {
    renderPanel();
    const first = await detail("E1");
    await userEvent.click(within(first).getByRole("button", { name: "Edit" }));
    const title = within(first).getByRole("textbox", { name: "Title" });
    await userEvent.clear(title);
    await userEvent.type(title, "Store invoices");

    await userEvent.click(row("E2"));
    expect(within(await detail("E2")).queryByRole("textbox", { name: "Title" })).toBeNull();
    await userEvent.click(row("E1"));
    const back = await detail("E1");
    expect((within(back).getByRole("textbox", { name: "Title" }) as HTMLInputElement).value).toBe(
      "Store invoices",
    );

    await userEvent.click(within(back).getByRole("button", { name: "Cancel" }));
    await userEvent.click(within(await detail("E1")).getByRole("button", { name: "Edit" }));
    expect(
      (within(await detail("E1")).getByRole("textbox", { name: "Title" }) as HTMLInputElement)
        .value,
    ).toBe("Epic E1");
    expect(patches()).toEqual([]);
  });

  it("moves to the next draft to review on Approve and next, whatever the filter", async () => {
    current = {
      ...current,
      shard: shardRow({
        drafts: [
          draftRow("E1", { decision: "removed" }),
          draftRow("E2"),
          draftRow("E3", { decision: "removed" }),
        ],
      }),
    };
    renderPanel();
    await detail("E2");
    await userEvent.click(screen.getByRole("radio", { name: "Removed 2" }));
    await userEvent.click(
      within(await detail("E1")).getByRole("button", { name: APPROVE_AND_NEXT }),
    );
    // The removed filter would hide E2, so the list shows every draft again.
    expect(await detail("E2")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "All 3" }).getAttribute("aria-checked")).toBe("true");
  });

  it("says why it can't file when the repos to file in don't load", async () => {
    targetsFail = true;
    current = {
      ...current,
      shard: shardRow({ drafts: [draftRow("E1", { decision: "approved" })] }),
    };
    renderPanel();
    expect(await screen.findByText(TARGETS_FAILED)).toBeTruthy();
    expect(enabled(reviewButton())).toBe(false);
  });

  it("filters the list to the drafts to review, and jumps to the next one from the bar", async () => {
    current = {
      ...current,
      shard: shardRow({
        drafts: [
          draftRow("E1", { decision: "approved" }),
          draftRow("E2"),
          draftRow("E3", { decision: "removed" }),
        ],
      }),
    };
    renderPanel();
    expect(await detail("E2")).toBeTruthy();
    await userEvent.click(row("E1"));
    expect(await detail("E1")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "1 to review" }));
    expect(await detail("E2")).toBeTruthy();

    await userEvent.click(screen.getByRole("radio", { name: "To review 1" }));
    const list = screen.getByRole("list", { name: "Drafted epics" });
    expect(within(list).getAllByRole("button")).toEqual([row("E2")]);
  });

  it("shows a filed draft's link without a repo to choose, and files the rest", async () => {
    current = {
      ...current,
      shard: shardRow({
        error: "Linear didn't take every epic (Linear is down).",
        drafts: [
          draftRow("E1", {
            decision: "approved",
            repositoryId: OTHER_REPO_ID,
            filed: { identifier: "ENG-1", url: "https://linear.app/x" },
          }),
          draftRow("E2", { decision: "approved", repositoryId: OTHER_REPO_ID }),
        ],
      }),
    };
    renderPanel();
    const first = await detail("E1");
    expect(within(first).getByRole("link", { name: "Filed as ENG-1" })).toBeTruthy();
    expect(within(first).queryByRole("combobox", { name: FILE_IN_LABEL })).toBeNull();
    await userEvent.click(row("E2"));
    await waitFor(async () => expect((await repoSelect("E2")).value).toBe(OTHER_REPO_ID));
    await waitFor(() => expect(enabled(reviewButton())).toBe(true));
    expect(reviewButton().textContent).toBe(REVIEW_ACTION(1));
    await userEvent.click(reviewButton());
    const sheet = await screen.findByRole("dialog", { name: FILE_ACTION(1) });
    await userEvent.click(within(sheet).getByRole("button", { name: FILE_ACTION(1) }));
    await waitFor(() =>
      expect(filed()).toEqual({ drafts: [{ key: "E2", repositoryId: OTHER_REPO_ID }] }),
    );
  });

  it("says the epics are filed under the feature's parent issue with that mapping", async () => {
    current = {
      ...current,
      featureMapping: "parent-issue",
      parentIssue: { identifier: "ENG-7", url: "https://linear.app/x" },
      shard: shardRow({ drafts: [draftRow("E1", { decision: "approved" })] }),
    };
    renderPanel();
    await waitFor(() => expect(enabled(reviewButton())).toBe(true));
    await userEvent.click(reviewButton());
    const sheet = await screen.findByRole("dialog", { name: FILE_ACTION(1) });
    expect(within(sheet).getByText(/\(ENG-7\)/)).toBeTruthy();
    expect(within(sheet).getByText(new RegExp(MAPPING_PARENT_ISSUE.slice(0, 40)))).toBeTruthy();
  });

  it("gives members the same review and filing actions", async () => {
    renderPanel(member);
    const first = await detail("E1");
    expect(within(first).getByRole("button", { name: APPROVE_AND_NEXT })).toBeTruthy();
    expect(screen.getByRole("button", { name: DISCARD_ACTION })).toBeTruthy();
    expect(reviewButton()).toBeTruthy();
  });

  it("shows an archived feature's drafts without review or filing actions", async () => {
    renderPanel(testUser, false);
    const first = await detail("E1");
    for (const name of [APPROVE_AND_NEXT, APPROVE, "Edit", "Remove"]) {
      expect(within(first).queryByRole("button", { name })).toBeNull();
    }
    expect(within(first).queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("combobox", { name: DEFAULT_REPO_LABEL })).toBeNull();
    expect(screen.queryByRole("button", { name: DISCARD_ACTION })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Review and file / })).toBeNull();
  });
});
