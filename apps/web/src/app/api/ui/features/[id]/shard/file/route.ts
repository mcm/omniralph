import { apiHandler } from "@/lib/api/handler";
import { fileShardBodySchema, type FeatureShardView } from "@/lib/api/feature-shards";
import { getDb } from "@/lib/db";
import { fileShard } from "@/lib/features/file-shard";

type Params = { id: string };

/**
 * Files the approved drafts as epics (members), each in the team, project and labels of its own
 * repo's work item match: `{ drafts: [{ key, repositoryId }] }`. 409 until every draft is
 * approved or removed.
 */
export const POST = apiHandler<"member", typeof fileShardBodySchema, undefined, Params>(
  { body: fileShardBodySchema },
  async ({ user, params, body }): Promise<FeatureShardView> =>
    fileShard({ db: getDb() }, user, params.id, body),
);
