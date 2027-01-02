import { AGENT_KIND } from "@repo/features/agent-wire";
import { and, eq, isNotNull, type SQL, sql } from "drizzle-orm";
import { Schema } from "effect";
import { SqlSchema } from "effect/sql";
import { Database } from "../core/query.js";
import { agentTable } from "../schemas/agent.js";

const OwnManagerSchema = Schema.Struct({ userId: Schema.String, agentId: Schema.String });

function ownManager({ userId, agentId }: typeof OwnManagerSchema.Type): SQL | undefined {
  return and(
    eq(agentTable.id, agentId),
    eq(agentTable.userId, userId),
    eq(agentTable.kind, AGENT_KIND.MANAGER),
  );
}

export const readWorkingBoard = SqlSchema.findOneOption({
  Request: OwnManagerSchema,
  Result: Schema.Struct({ body: Schema.String, updatedAt: Schema.Date }),
  execute: (manager) =>
    Database.use((db) =>
      db
        .select({ body: agentTable.workingBoard, updatedAt: agentTable.workingBoardUpdatedAt })
        .from(agentTable)
        .where(and(ownManager(manager), isNotNull(agentTable.workingBoard))),
    ),
});

export const writeWorkingBoard = SqlSchema.findOneOption({
  Request: Schema.Struct({ ...OwnManagerSchema.fields, body: Schema.String }),
  Result: Schema.Struct({ updatedAt: Schema.Date }),
  execute: ({ body, ...manager }) =>
    Database.use((db) =>
      db
        .update(agentTable)
        .set({ workingBoard: body, workingBoardUpdatedAt: sql`now()` })
        .where(ownManager(manager))
        .returning({ updatedAt: agentTable.workingBoardUpdatedAt }),
    ),
});
