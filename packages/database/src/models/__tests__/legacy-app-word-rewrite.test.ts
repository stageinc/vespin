import { randomUUID } from "node:crypto";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import {
  getTestDB,
  migrationStatements,
  openAccount,
  openAgentOnOwnTask,
  openRunningTurn,
  openWorkspace,
} from "../../testing/index.js";

const MIGRATION = "20270102153722_legacy_app_word_rewrite";

const runMigration = Effect.gen(function* () {
  const client = yield* SqlClient.SqlClient;

  yield* Effect.forEach(yield* migrationStatements(MIGRATION), (statement) =>
    client.unsafe(statement),
  );
});

const SHARE = {
  model: "m",
  inputTokens: 1,
  outputTokens: 1,
  cachedInputTokens: 0,
  cacheWriteTokens: 0,
};

const PICTURE = { type: "file", mediaType: "image/png", url: "" };

it.layer(getTestDB())("the rewrite of the legacy app word", (it) => {
  it.effect(
    "names the app `app` in every column that stored `luke`, and a second run changes nothing",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const owner = yield* openAccount;
        const workspace = yield* openWorkspace(owner);
        const agentId = yield* openAgentOnOwnTask(owner, workspace);

        const [agent] = yield* sql<{ conversationId: string }>`
        update agent set payer = 'luke', archived_by = ${JSON.stringify({ by: "luke", userId: owner })}::jsonb
        where id = ${agentId} returning conversation_id as "conversationId"`;

        const conversationId = agent?.conversationId ?? "";
        const target = { userId: owner, conversationId };

        const turnId = yield* openRunningTurn(target, []);
        yield* sql`update turns set payer = 'luke' where id = ${turnId}`;

        const shares = [
          { ...SHARE, payer: "luke" },
          { ...SHARE, payer: "workspace" },
        ];

        yield* sql`insert into conversation_usage (conversation_id, user_id, turns, input_tokens, output_tokens, cached_input_tokens, shares)
        values (${conversationId}, ${owner}, 2, 2, 2, 0, ${JSON.stringify(shares)}::jsonb)`;

        const automationId = randomUUID();

        const trigger = {
          kind: "integration",
          provider: "github",
          senders: ["people", "luke-agents"],
        };

        yield* sql`insert into automation (id, user_id, organization_id, name, enabled, trigger_kind, trigger, action, guards)
        values (${automationId}, ${owner}, ${workspace}, 'Review', true, 'integration', ${JSON.stringify(trigger)}::jsonb, '{}'::jsonb, '{}'::jsonb)`;

        const parts = [
          { type: "text", text: "Here" },
          {
            ...PICTURE,
            providerMetadata: { luke: { attachmentId: "picture-1" }, other: { kept: 1 } },
          },
        ];

        const messageId = randomUUID();
        yield* sql`insert into messages (id, user_id, conversation_id, seq, client_id, role, parts, metadata, placed_at, sender)
        values (${messageId}, ${owner}, ${conversationId}, 100, ${randomUUID()}, 'user', ${JSON.stringify(parts)}::jsonb,
          '{"channel":"luke"}'::jsonb, now(), 'luke')`;

        const read = Effect.gen(function* () {
          const [agentRow] =
            yield* sql`select payer, archived_by as "archivedBy" from agent where id = ${agentId}`;

          const [turnRow] = yield* sql`select payer from turns where id = ${turnId}`;

          const [usageRow] =
            yield* sql`select shares from conversation_usage where conversation_id = ${conversationId}`;

          const [automationRow] =
            yield* sql`select trigger from automation where id = ${automationId}`;

          const [messageRow] =
            yield* sql`select sender, metadata, parts from messages where id = ${messageId}`;

          const mirrored =
            yield* sql`select part from message_part where message_id = ${messageId} order by place`;

          return { agentRow, turnRow, usageRow, automationRow, messageRow, mirrored };
        });

        yield* runMigration;
        const once = yield* read;

        const rewrittenParts = [
          parts[0],
          {
            ...PICTURE,
            providerMetadata: { app: { attachmentId: "picture-1" }, other: { kept: 1 } },
          },
        ];

        expect(once).toEqual({
          agentRow: { payer: "app", archivedBy: { by: "app", userId: owner } },
          turnRow: { payer: "app" },
          usageRow: {
            shares: [
              { ...SHARE, payer: "app" },
              { ...SHARE, payer: "workspace" },
            ],
          },
          automationRow: { trigger: { ...trigger, senders: ["people", "app-agents"] } },
          messageRow: { sender: "app", metadata: { channel: "app" }, parts: rewrittenParts },
          mirrored: rewrittenParts.map((part) => ({ part })),
        });

        yield* runMigration;
        expect(yield* read).toEqual(once);
      }),
  );
});
