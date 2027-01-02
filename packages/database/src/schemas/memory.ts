import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamptz, tsvector } from "./_helpers.js";
import { agentTable } from "./agent.js";
import { organization, user } from "./auth.js";
import { messages } from "./storage.js";

type UtcDay = string;

export type MemoryRecallCounts = Readonly<Record<UtcDay, number>>;

export const memory = pgTable(
  "memory",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    text: text("text").notNull(),
    search: tsvector("search").notNull().generatedAlwaysAs(sql`to_tsvector('english', text)`),
    agentId: uuid("agent_id").references(() => agentTable.id, { onDelete: "set null" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    managerId: uuid("manager_id").references(() => agentTable.id, { onDelete: "cascade" }),
    createdAt: timestamptz("created_at").notNull(),
    updatedAt: timestamptz("updated_at").notNull(),
    pinnedAt: timestamptz("pinned_at"),
    lastRecalledAt: timestamptz("last_recalled_at"),
    recallCounts: jsonb("recall_counts").$type<MemoryRecallCounts>(),
  },
  (table) => [
    index("memory_organization_updated").on(table.organizationId, table.updatedAt),
    index("memory_agent").on(table.agentId).where(sql`${table.agentId} is not null`),
    index("memory_manager").on(table.managerId).where(sql`${table.managerId} is not null`),
    index("memory_message").on(table.messageId).where(sql`${table.messageId} is not null`),
    index("memory_search").using("gin", table.search),
  ],
);
