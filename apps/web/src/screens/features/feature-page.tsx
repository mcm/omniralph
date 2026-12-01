"use client";

import { Button, EmptyState, MetaBadge, StatusText, TabPanel, Tabs } from "@omniralph/ui";
import { IconArchive, IconArchiveOff, IconPencil } from "@tabler/icons-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ApiError } from "@/lib/api/client";
import type { FeatureRow } from "@/lib/api/features";
import { AttachmentsPanel } from "./attachments-panel";
import { DocumentEditor } from "./document-editor";
import { FeatureEpicsPanel } from "./epic-progress";
import { epicCount, FEATURE_DOCUMENTS, FEATURE_STATUS, FEATURES_PATH } from "./feature-status";
import { useArchiveFeature } from "./mutations";
import { useFeature, useFeatureShard } from "./queries";
import { RENAME_FEATURE, RenameFeatureSheet } from "./rename-feature-sheet";
import { ShardPanel } from "./shard-review";

export const FEATURE_NOT_FOUND = "That feature doesn't exist";
export const FEATURE_LOAD_FAILED = "Couldn't load the feature";
export const LOADING_FEATURE = "Loading the feature…";
export const ARCHIVED_NOTE = "This feature is archived. Restore it to change it.";

/** The feature page's tabs, in order. */
export const FEATURE_TABS = [
  { value: "progress", label: "Progress" },
  { value: "planning", label: "Planning" },
  { value: "epics", label: "Epics" },
] as const;
export type FeatureTab = (typeof FEATURE_TABS)[number]["value"];

const isFeatureTab = (value: string | null): value is FeatureTab =>
  FEATURE_TABS.some((tab) => tab.value === value);

/**
 * The tab shown: the URL's `?tab=`, else Planning if the feature had no epics when the page
 * opened and Progress if it had (decided once: epics filed meanwhile don't move the page). A
 * tab chosen here sets `?tab=` on the current URL, so a reload keeps it; the URL changing
 * (back, a link) wins over the tab last chosen.
 */
function useFeatureTab(feature: FeatureRow): [FeatureTab, (tab: FeatureTab) => void] {
  const param = useSearchParams().get("tab");
  const [opening] = useState<FeatureTab>(() => (feature.epicCount > 0 ? "progress" : "planning"));
  const fromUrl: FeatureTab = isFeatureTab(param) ? param : opening;
  const [selected, setSelected] = useState(fromUrl);
  const [seenUrl, setSeenUrl] = useState(fromUrl);
  if (seenUrl !== fromUrl) {
    setSeenUrl(fromUrl);
    setSelected(fromUrl);
  }
  const select = (tab: FeatureTab) => {
    setSelected(tab);
    // Not a navigation: `/features` (the first feature beside the list) and `/features/{id}`
    // are separate routes, and moving between them would remount the page and drop unsaved
    // edits. Next keeps `useSearchParams` in step with `replaceState`, but only for state it
    // doesn't take for its own (`__NA`, which the current entry's state carries): pass null
    // and Next copies its state onto the entry itself.
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState(null, "", url);
  };
  return [selected, select];
}

function FeatureSkeleton() {
  return (
    <div className="or-feature" role="status" data-testid="feature-skeleton">
      <span className="or-sr-only">{LOADING_FEATURE}</span>
      <div aria-hidden="true">
        <div className="or-feature-skeleton__line or-feature-skeleton__line--title" />
        <div className="or-feature-skeleton__line or-feature-skeleton__line--short" />
        {[0, 1, 2].map((index) => (
          <div key={index} className="or-feature-skeleton__row" />
        ))}
      </div>
    </div>
  );
}

export interface FeatureDetailViewProps {
  featureId: string;
  /** Overrides the documents' autosave delay (tests). */
  autosaveDelay?: number;
}

/**
 * One feature beside the Features list: a skeleton while it loads, "That feature doesn't
 * exist" for an unknown ID, a retry when it can't load, else the feature. A live query.
 */
export function FeatureDetailView({ featureId, autosaveDelay }: FeatureDetailViewProps) {
  const feature = useFeature(featureId);
  if (feature.isPending) return <FeatureSkeleton />;
  if (feature.isError) {
    if (feature.error instanceof ApiError && feature.error.status === 404) {
      return (
        <EmptyState
          className="or-feature__empty"
          title={FEATURE_NOT_FOUND}
          action={
            <Button variant="outline" href={FEATURES_PATH}>
              Back to Features
            </Button>
          }
        />
      );
    }
    return (
      <EmptyState
        className="or-feature__empty"
        title={FEATURE_LOAD_FAILED}
        description={feature.error.message}
        action={
          <Button variant="outline" onClick={() => void feature.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  return <FeaturePage feature={feature.data} autosaveDelay={autosaveDelay} />;
}

/**
 * A feature: its name, status, repo and epic count, then three tabs across the page's width.
 * Progress shows its epics' progress; Planning its PRFAQ and Plan (a tab each) beside its
 * attachments; Epics the drafts sharded from the Plan, reviewed before they are filed
 * (`ShardPanel`), with a count of the drafts waiting for review. Every tab stays mounted, so
 * an edit survives switching. Every member renames it, edits everything and archives or
 * restores it. An archived feature reads only until restored.
 */
function FeaturePage({ feature, autosaveDelay }: { feature: FeatureRow; autosaveDelay?: number }) {
  const archive = useArchiveFeature(feature);
  const [renaming, setRenaming] = useState(false);
  const archived = feature.status === "archived";
  const editable = !archived;
  const status = FEATURE_STATUS[feature.status];
  const [tab, selectTab] = useFeatureTab(feature);
  const shard = useFeatureShard(feature.id).data?.shard;
  const toReview =
    shard?.status === "review"
      ? shard.drafts.filter((draft) => draft.decision === "pending").length
      : 0;

  return (
    <article className="or-feature" aria-label={feature.name}>
      <header className="or-feature__head">
        <div className="or-feature__title-row">
          <h2 className="or-feature__title">{feature.name}</h2>
          <div className="or-feature__actions">
            {editable ? (
              <Button
                variant="outline"
                size="sm"
                icon={IconPencil}
                onClick={() => setRenaming(true)}
              >
                {RENAME_FEATURE}
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              icon={archived ? IconArchiveOff : IconArchive}
              disabled={archive.isPending}
              onClick={() => archive.mutate(!archived)}
            >
              {archived ? "Restore" : "Archive"}
            </Button>
          </div>
        </div>
        <div className="or-feature__badges">
          <StatusText tone={status.tone}>{status.label}</StatusText>
          {feature.repository ? <MetaBadge text={feature.repository.fullPath} mono /> : null}
          <MetaBadge text={epicCount(feature.epicCount)} />
        </div>
      </header>

      {archived ? <p className="or-feature__note">{ARCHIVED_NOTE}</p> : null}

      <Tabs<FeatureTab>
        aria-label="Feature"
        className="or-feature__tabs"
        tabs={FEATURE_TABS.map(({ value, label }) =>
          value === "epics" && toReview > 0
            ? { value, label, count: toReview, countTone: "need" as const }
            : { value, label },
        )}
        value={tab}
        onValueChange={selectTab}
      >
        <TabPanel value="progress" keepMounted>
          <FeatureEpicsPanel feature={feature} />
        </TabPanel>
        <TabPanel value="planning" keepMounted>
          <div className="or-feature__planning">
            <Tabs
              aria-label="Documents"
              tabs={FEATURE_DOCUMENTS.map(({ kind, label }) => ({ value: kind, label }))}
              defaultValue="prfaq"
            >
              {FEATURE_DOCUMENTS.map(({ kind }) => (
                <TabPanel key={kind} value={kind} keepMounted>
                  <DocumentEditor
                    featureId={feature.id}
                    kind={kind}
                    editable={editable}
                    autosaveDelay={autosaveDelay}
                  />
                </TabPanel>
              ))}
            </Tabs>
            <AttachmentsPanel featureId={feature.id} editable={editable} />
          </div>
        </TabPanel>
        <TabPanel value="epics" keepMounted>
          <ShardPanel feature={feature} editable={editable} />
        </TabPanel>
      </Tabs>

      {renaming && editable ? (
        <RenameFeatureSheet feature={feature} onClose={() => setRenaming(false)} />
      ) : null}
    </article>
  );
}
