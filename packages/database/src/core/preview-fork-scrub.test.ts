import { randomUUID } from "node:crypto";
import { it } from "@effect/vitest";
import { QUEUE_PAUSE } from "@repo/features/agent-queue-wire";
import {
  AUTOMATION_ACTION,
  AUTOMATION_DEFAULT_GUARDS,
  AUTOMATION_FIRING,
  AUTOMATION_RUN_STATUS,
  AUTOMATION_TRIGGER,
} from "@repo/features/automation-wire";
import { CUSTOM_MCP_AUTH, CUSTOM_MCP_STATUS } from "@repo/features/custom-mcp-wire";
import {
  DEVICE_AGENT_LINE_KIND,
  DEVICE_AGENT_REQUEST_KIND,
} from "@repo/features/device-agent-wire";
import { GITHUB_TOKEN_STATUS } from "@repo/features/github-token-wire";
import { INTEGRATION_ROW_STATUS } from "@repo/features/integration-row-wire";
import { INTEGRATION_PROVIDER } from "@repo/features/integration-wire";
import { PROVIDER_KEY_PROVIDER, PROVIDER_KEY_STATUS } from "@repo/features/provider-key-wire";
import { PUSH_ENVIRONMENT } from "@repo/features/push-device-wire";
import { SANDBOX_REQUEST_KIND } from "@repo/features/sandbox-request-wire";
import { TURN_STATUS, TURN_UNFINISHED } from "@repo/wire";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { Effect, Option, Result } from "effect";
import * as SqlClient from "effect/sql/SqlClient";
import { expect } from "vitest";
import { bookAgentWakeup } from "../models/agent-wakeups.js";
import { createAutomation, recordAutomationRun } from "../models/automation-store.js";
import { appendSessionSegment } from "../models/claude-session-segments.js";
import { accountChatGptDeviceLogin, accountProviderKey } from "../schemas/account-provider-key.js";
import { agentTable } from "../schemas/agent.js";
import { queuedMessage } from "../schemas/agent-queue.js";
import { attachmentBlobTombstone } from "../schemas/attachment-blob-tombstone.js";
import {
  account,
  jwks,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  organization,
  session,
  user,
  verification,
} from "../schemas/auth.js";
import { automation, automationRun } from "../schemas/automation.js";
import { claudeSessionBlob, claudeSessionSegment } from "../schemas/claude-session-segment.js";
import { customMcpServer } from "../schemas/custom-mcp-server.js";
import { device } from "../schemas/device.js";
import { deviceAgentLine, deviceAgentRequest, sandboxRequest } from "../schemas/device-agent.js";
import { githubPersonalToken } from "../schemas/github-personal-token.js";
import { integrationConnection } from "../schemas/integration.js";
import { pushDevice } from "../schemas/push-device.js";
import { slackConfigToken } from "../schemas/slack-config-token.js";
import { slackInstallation, slackMember } from "../schemas/slack-installation.js";
import { slackManagerApp } from "../schemas/slack-manager-app.js";
import { turns } from "../schemas/storage.js";
import { workspaceEnvironmentVariable } from "../schemas/workspace-environment-variable.js";
import { SLACK_MANAGER_APP_STATE } from "../storage-vocabulary.js";
import {
  getTestDB,
  openAccount,
  openAgentOnOwnTask,
  openHost,
  openRunningTurn,
  openWorkspace,
} from "../testing/index.js";
import {
  confirmDeploymentBranch,
  PREVIEW_FORK_SCRUB_OUTCOME,
  PREVIEW_FORK_SCRUB_REFUSAL,
  PRODUCTION_NEON_BRANCH,
  previewForkBranch,
  scrubForkedPreviewDatabase,
} from "./preview-fork-scrub.js";
import { Database } from "./query.js";
import { memberDb } from "./scoped-db.js";

const FORK_BRANCH = "br-fixture-fork-123";

const connectedTo = (branch: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* sql`select set_config('neon.branch_id', ${branch}, false)`;
  });

const PREVIEW = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "fix/flaky-tests" };

const HELD_UNTIL = new Date("2100-01-01T00:00:00Z");

const openClonedState = Effect.gen(function* () {
  const db = yield* Database;
  const userId = yield* openAccount;
  const organizationId = yield* openWorkspace(userId);
  const agentId = yield* openAgentOnOwnTask(userId, organizationId);

  const [agent] = yield* db
    .select({ conversationId: agentTable.conversationId })
    .from(agentTable)
    .where(eq(agentTable.id, agentId));

  if (agent === undefined) return yield* Effect.die("the agent just written is gone");

  const turnId = yield* openRunningTurn({ userId, conversationId: agent.conversationId }, []);
  const sessionId = `session_${randomUUID()}`;
  const queuedMessageId = randomUUID();

  yield* db
    .insert(queuedMessage)
    .values({ id: queuedMessageId, agentId, userId, position: 0, text: "Next step" });
  yield* db
    .update(agentTable)
    .set({ queueRevision: 1, queuePausedBecause: QUEUE_PAUSE.TURN_FAILED })
    .where(eq(agentTable.id, agentId));
  yield* appendSessionSegment(
    { userId, conversationId: agent.conversationId },
    { projectKey: "-workspace-repository", sessionId },
    {
      blobKey: `session-segments/${randomUUID()}`,
      byteCount: 1,
      asideByteCount: 0,
      mcpPrefixes: [],
      entries: [],
    },
  );
  yield* db.insert(attachmentBlobTombstone).values({ key: `attachments/${agentId}` });
  yield* bookAgentWakeup(agentId, { at: HELD_UNTIL, prompt: "Check CI" });

  const made = Option.getOrThrow(
    yield* createAutomation(yield* memberDb(userId), {
      organizationId,
      name: "Nightly check",
      trigger: { kind: AUTOMATION_TRIGGER.SCHEDULE, cron: "0 9 * * *", timezone: "UTC" },
      action: { kind: AUTOMATION_ACTION.AGENT, prompt: "Check status." },
      guards: AUTOMATION_DEFAULT_GUARDS,
      nextRunAt: null,
      webhookSecretHash: null,
    }),
  );

  const run = Option.getOrThrow(
    yield* recordAutomationRun(made, {
      dedupeKey: randomUUID(),
      firing: { kind: AUTOMATION_FIRING.SCHEDULE, dueAt: 1_000 },
      firedAt: new Date(1_000),
    }),
  );

  return {
    userId,
    agentId,
    conversationId: agent.conversationId,
    turnId,
    queuedMessageId,
    automationId: made.id,
    automationRunId: run.id,
  };
});

type ClonedState = Effect.Success<typeof openClonedState>;

const standingOf = (state: ClonedState) =>
  Effect.gen(function* () {
    const db = yield* Database;

    const [turn] = yield* db
      .select({ status: turns.status })
      .from(turns)
      .where(eq(turns.id, state.turnId));

    const queued = yield* db
      .select()
      .from(queuedMessage)
      .where(eq(queuedMessage.id, state.queuedMessageId));

    const wakeups = yield* db
      .select({ id: agentTable.id })
      .from(agentTable)
      .where(and(eq(agentTable.id, state.agentId), isNotNull(agentTable.wakeupState)));

    const segments = yield* db
      .select({ blobKey: claudeSessionSegment.blobKey })
      .from(claudeSessionSegment)
      .innerJoin(claudeSessionBlob, eq(claudeSessionBlob.key, claudeSessionSegment.blobKey))
      .where(eq(claudeSessionSegment.conversationId, state.conversationId));

    const tombstones = yield* db
      .select()
      .from(attachmentBlobTombstone)
      .where(eq(attachmentBlobTombstone.key, `attachments/${state.agentId}`));

    const [queue] = yield* db
      .select({ pausedBecause: agentTable.queuePausedBecause })
      .from(agentTable)
      .where(eq(agentTable.id, state.agentId));

    const [made] = yield* db
      .select({ enabled: automation.enabled })
      .from(automation)
      .where(eq(automation.id, state.automationId));

    const [run] = yield* db
      .select({ status: automationRun.status })
      .from(automationRun)
      .where(eq(automationRun.id, state.automationRunId));

    return {
      turn: turn?.status,
      queued: queued.length,
      wakeups: wakeups.length,
      segments: segments.length,
      tombstones: tombstones.length,
      paused: queue?.pausedBecause ?? null,
      enabled: made?.enabled,
      run: run?.status,
    };
  });

const UNTOUCHED = {
  turn: TURN_STATUS.RUNNING,
  queued: 1,
  wakeups: 1,
  segments: 1,
  tombstones: 1,
  paused: QUEUE_PAUSE.TURN_FAILED,
  enabled: true,
  run: AUTOMATION_RUN_STATUS.QUEUED,
};

const SCRUBBED = {
  turn: TURN_STATUS.CANCELED,
  queued: 0,
  wakeups: 0,
  segments: 0,
  tombstones: 0,
  paused: null,
  enabled: false,
  run: AUTOMATION_RUN_STATUS.SKIPPED,
};

const SEALED = "sealed-fixture";

const SEALED_AT = new Date("2026-12-07T12:00:00Z");

const openClonedSecrets = Effect.gen(function* () {
  const db = yield* Database;
  const userId = yield* openAccount;
  const { deviceId, organizationId } = yield* openHost(userId);
  const agentId = yield* openAgentOnOwnTask(userId, organizationId);
  const sessionId = randomUUID();
  const clientId = randomUUID();
  const refreshId = randomUUID();
  const providerKeyId = randomUUID();

  const sealedKey = { keyVersion: 1, sealedDataKey: SEALED };
  const grant = { userId, clientId, scopes: ["vespin:mcp"] };
  const written = { createdAt: SEALED_AT, updatedAt: SEALED_AT };

  yield* db.insert(account).values({
    id: randomUUID(),
    accountId: "4242",
    providerId: "github",
    userId,
    accessToken: SEALED,
    refreshToken: SEALED,
    idToken: SEALED,
    updatedAt: SEALED_AT,
  });
  yield* db.insert(session).values({
    id: sessionId,
    token: sessionId,
    userId,
    expiresAt: HELD_UNTIL,
    updatedAt: SEALED_AT,
  });
  yield* db
    .insert(verification)
    .values({ id: randomUUID(), identifier: "state", value: SEALED, expiresAt: HELD_UNTIL });
  yield* db
    .insert(jwks)
    .values({ id: randomUUID(), publicKey: "public", privateKey: SEALED, createdAt: SEALED_AT });

  yield* db
    .insert(oauthClient)
    .values({ id: clientId, clientId, clientSecret: SEALED, redirectUris: [] });
  yield* db.insert(oauthConsent).values({ id: randomUUID(), ...grant });
  yield* db
    .insert(oauthRefreshToken)
    .values({ id: refreshId, token: refreshId, sessionId, ...grant });
  yield* db
    .insert(oauthAccessToken)
    .values({ id: randomUUID(), token: randomUUID(), sessionId, refreshId, ...grant });

  yield* db.insert(accountProviderKey).values({
    id: providerKeyId,
    organizationId,
    userId,
    provider: PROVIDER_KEY_PROVIDER.ANTHROPIC,
    ...sealedKey,
    sealedKey: SEALED,
    hint: "hint",
    status: PROVIDER_KEY_STATUS.VERIFIED,
    statusAt: SEALED_AT,
    createdAt: SEALED_AT,
  });
  yield* db
    .update(agentTable)
    .set({ subscriptionId: providerKeyId, runnerTokenHash: SEALED })
    .where(eq(agentTable.id, agentId));
  yield* db.insert(accountChatGptDeviceLogin).values({
    loginId: randomUUID(),
    organizationId,
    userId,
    sealedCodes: SEALED,
    expiresAt: HELD_UNTIL,
    createdAt: SEALED_AT,
  });
  yield* db.insert(githubPersonalToken).values({
    userId,
    ...sealedKey,
    sealedToken: SEALED,
    hint: "hint",
    githubUserId: "4242",
    githubLogin: "fixture",
    status: GITHUB_TOKEN_STATUS.VERIFIED,
    statusAt: SEALED_AT,
    createdAt: SEALED_AT,
  });
  yield* db
    .insert(workspaceEnvironmentVariable)
    .values({ organizationId, name: "API_KEY", ...sealedKey, sealedValue: SEALED });
  yield* db.insert(customMcpServer).values({
    userId,
    organizationId,
    name: "Fixture",
    url: "https://mcp.test",
    auth: CUSTOM_MCP_AUTH.OAUTH,
    status: CUSTOM_MCP_STATUS.CONNECTED,
    ...sealedKey,
    sealedCredential: SEALED,
    sealedServerId: randomUUID(),
    tools: [],
    toolsListedAt: SEALED_AT,
  });

  yield* db.insert(integrationConnection).values({
    id: randomUUID(),
    organizationId,
    userId,
    provider: INTEGRATION_PROVIDER.LINEAR,
    connectSubject: randomUUID(),
    connectionName: "linear",
    status: INTEGRATION_ROW_STATUS.CONNECTED,
  });

  yield* db.insert(slackInstallation).values({
    organizationId,
    teamId: "T1",
    teamName: "Fixture",
    botKeyVersion: 1,
    botSealedDataKey: SEALED,
    botSealedToken: SEALED,
    botUserId: "U1",
    botScopes: ["chat:write"],
    botId: "B1",
    appId: "A1",
    ...written,
  });
  yield* db.insert(slackMember).values({
    organizationId,
    userId,
    slackUserId: "U2",
    lookedUpAt: SEALED_AT,
    sealedUserToken: SEALED,
    userScopes: ["chat:write"],
  });
  yield* db.insert(slackConfigToken).values({
    organizationId,
    userId,
    teamId: "T1",
    sealedAccessToken: SEALED,
    sealedRefreshToken: SEALED,
    accessTokenExpiresAt: HELD_UNTIL,
    ...written,
  });
  yield* db.insert(slackManagerApp).values({
    agentId,
    organizationId,
    teamId: "T1",
    appId: "A2",
    clientId: "client",
    sealedClientSecret: SEALED,
    sealedSigningSecret: SEALED,
    state: SLACK_MANAGER_APP_STATE.CREATED,
    ...written,
  });

  yield* db.insert(deviceAgentLine).values({
    agentId,
    userId,
    deviceId,
    kind: DEVICE_AGENT_LINE_KIND.LAUNCH,
    payload: {},
    sealedSecrets: SEALED,
  });
  yield* db.insert(deviceAgentRequest).values({
    id: randomUUID(),
    agentId,
    userId,
    deviceId,
    kind: DEVICE_AGENT_REQUEST_KIND.UPLOAD_FILE,
    args: {},
  });
  yield* db.insert(sandboxRequest).values({
    id: randomUUID(),
    userId,
    deviceId,
    sandboxName: "fixture",
    kind: SANDBOX_REQUEST_KIND.GET,
    sealedArgs: SEALED,
  });
  yield* db.update(device).set({ secretHash: SEALED }).where(eq(device.id, deviceId));
  yield* db.insert(pushDevice).values({
    userId,
    token: SEALED,
    environment: PUSH_ENVIRONMENT.PRODUCTION,
    bundleId: "app.test",
    lastSeenAt: SEALED_AT,
  });

  return { userId, organizationId, agentId, deviceId, clientId };
});

const CLEARED_TABLES = {
  session,
  verification,
  jwks,
  oauthAccessToken,
  oauthRefreshToken,
  oauthConsent,
  accountProviderKey,
  accountChatGptDeviceLogin,
  githubPersonalToken,
  workspaceEnvironmentVariable,
  customMcpServer,
  integrationConnection,
  slackConfigToken,
  slackManagerApp,
  deviceAgentLine,
  deviceAgentRequest,
  sandboxRequest,
  pushDevice,
};

const clearedTableCounts = Effect.gen(function* () {
  const db = yield* Database;

  return yield* Effect.all(
    Object.fromEntries(
      Object.entries(CLEARED_TABLES).map(([name, table]) => [name, db.$count(table)]),
    ),
  );
});

const everyTableAt = (count: number) =>
  Object.fromEntries(Object.keys(CLEARED_TABLES).map((name) => [name, count]));

it.each([
  { name: "production", environment: { VERCEL_ENV: "production" } },
  { name: "development", environment: { VERCEL_ENV: "development" } },
  { name: "unset", environment: {} },
  { name: "padded preview", environment: { VERCEL_ENV: " preview " } },
  { name: "uppercase preview", environment: { VERCEL_ENV: "Preview" } },
])("refuses to scrub where VERCEL_ENV is $name", ({ environment }) => {
  const branch = previewForkBranch(environment, FORK_BRANCH);

  expect(Result.isFailure(branch) && branch.failure.reason).toBe(
    PREVIEW_FORK_SCRUB_REFUSAL.NOT_PREVIEW,
  );
});

it("refuses to scrub a Preview deployment of main", () => {
  const branch = previewForkBranch(
    { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "main" },
    FORK_BRANCH,
  );

  expect(Result.isFailure(branch) && branch.failure.reason).toBe(
    PREVIEW_FORK_SCRUB_REFUSAL.PRODUCTION_BRANCH,
  );
});

it.layer(getTestDB())("the scrub outside a Preview", (it) => {
  it.effect("leaves every cloned row as it stood", () =>
    Effect.gen(function* () {
      const state = yield* openClonedState;

      yield* connectedTo(FORK_BRANCH);

      for (const environment of [{ VERCEL_ENV: "production" }, { VERCEL_ENV: "development" }, {}]) {
        const refused = yield* Effect.flip(scrubForkedPreviewDatabase(environment));

        expect(refused.reason).toBe(PREVIEW_FORK_SCRUB_REFUSAL.NOT_PREVIEW);
      }

      expect(yield* standingOf(state)).toEqual(UNTOUCHED);
    }),
  );
});

it.layer(getTestDB())("the scrub of a database that is no known fork", (it) => {
  it.effect("refuses where the database names no Neon branch, and leaves every row", () =>
    Effect.gen(function* () {
      const state = yield* openClonedState;

      const unset = yield* Effect.flip(scrubForkedPreviewDatabase(PREVIEW));

      expect(unset.reason).toBe(PREVIEW_FORK_SCRUB_REFUSAL.NO_NEON_BRANCH);

      yield* connectedTo("");

      const empty = yield* Effect.flip(scrubForkedPreviewDatabase(PREVIEW));

      expect(empty.reason).toBe(PREVIEW_FORK_SCRUB_REFUSAL.NO_NEON_BRANCH);
      expect(yield* standingOf(state)).toEqual(UNTOUCHED);
    }),
  );

  it.effect("refuses on production's Neon branch, and leaves every row", () =>
    Effect.gen(function* () {
      const state = yield* openClonedState;

      yield* connectedTo(PRODUCTION_NEON_BRANCH);

      const refused = yield* Effect.flip(scrubForkedPreviewDatabase(PREVIEW));

      expect(refused.reason).toBe(PREVIEW_FORK_SCRUB_REFUSAL.PRODUCTION_DATABASE);
      expect(yield* standingOf(state)).toEqual(UNTOUCHED);
    }),
  );
});

it.layer(getTestDB())("a production build", (it) => {
  it.effect("fails where production left the Neon branch the scrub refuses", () =>
    Effect.gen(function* () {
      const production = { VERCEL_ENV: "production" };

      expect((yield* Effect.flip(confirmDeploymentBranch(production)))._tag).toBe(
        "ProductionBranchMoved",
      );

      yield* connectedTo(FORK_BRANCH);

      expect((yield* Effect.flip(confirmDeploymentBranch(production)))._tag).toBe(
        "ProductionBranchMoved",
      );

      yield* confirmDeploymentBranch(PREVIEW);
      yield* connectedTo(PRODUCTION_NEON_BRANCH);
      yield* confirmDeploymentBranch(production);
    }),
  );
});

it.layer(getTestDB())("the scrub of a forked Preview database", (it) => {
  it.effect("settles cloned work once, and leaves what the Preview made after it", () =>
    Effect.gen(function* () {
      const cloned = yield* openClonedState;

      yield* connectedTo(FORK_BRANCH);

      const first = yield* scrubForkedPreviewDatabase(PREVIEW);

      expect(first).toMatchObject({
        outcome: PREVIEW_FORK_SCRUB_OUTCOME.SCRUBBED,
        neonBranch: FORK_BRANCH,
      });
      expect(yield* standingOf(cloned)).toEqual(SCRUBBED);

      const made = yield* openClonedState;

      const second = yield* scrubForkedPreviewDatabase(PREVIEW);

      expect(second).toEqual({
        outcome: PREVIEW_FORK_SCRUB_OUTCOME.ALREADY_SCRUBBED,
        neonBranch: FORK_BRANCH,
      });
      expect(yield* standingOf(made)).toEqual(UNTOUCHED);
      expect(yield* standingOf(cloned)).toEqual(SCRUBBED);
    }),
  );

  it.effect("still scrubs a fork whose marker names another branch, a paused turn included", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const cloned = yield* openClonedState;

      yield* db
        .update(turns)
        .set({ status: TURN_STATUS.PAUSED, waitsUntil: HELD_UNTIL })
        .where(eq(turns.id, cloned.turnId));

      yield* connectedTo("br-fixture-refork-456");

      const scrubbed = yield* scrubForkedPreviewDatabase(PREVIEW);

      expect(scrubbed.outcome).toBe(PREVIEW_FORK_SCRUB_OUTCOME.SCRUBBED);
      expect(yield* standingOf(cloned)).toEqual(SCRUBBED);

      const open = yield* db
        .select({ id: turns.id })
        .from(turns)
        .where(inArray(turns.status, [...TURN_UNFINISHED]));

      expect(open).toEqual([]);
    }),
  );
});

it.layer(getTestDB())("the secrets a forked Preview database copied", (it) => {
  it.effect("are cleared, and the accounts, workspaces, and agents they belong to stay", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { userId, organizationId, agentId, deviceId, clientId } = yield* openClonedSecrets;

      expect(yield* clearedTableCounts).toEqual(everyTableAt(1));

      yield* connectedTo(FORK_BRANCH);
      yield* scrubForkedPreviewDatabase(PREVIEW);

      expect(yield* clearedTableCounts).toEqual(everyTableAt(0));

      expect(yield* db.select().from(account).where(eq(account.userId, userId))).toMatchObject([
        { accountId: "4242", accessToken: null, refreshToken: null, idToken: null },
      ]);
      expect(
        yield* db.select().from(oauthClient).where(eq(oauthClient.clientId, clientId)),
      ).toMatchObject([{ clientSecret: null }]);
      expect(yield* db.select().from(slackInstallation)).toMatchObject([
        { organizationId, teamId: "T1", botSealedDataKey: null, botSealedToken: null },
      ]);
      expect(yield* db.select().from(slackMember)).toMatchObject([
        { userId, slackUserId: "U2", sealedUserToken: null },
      ]);

      expect(yield* db.$count(user, eq(user.id, userId))).toBe(1);
      expect(yield* db.$count(organization, eq(organization.id, organizationId))).toBe(1);
      expect(yield* db.select().from(agentTable).where(eq(agentTable.id, agentId))).toMatchObject([
        { runnerTokenHash: null },
      ]);
      expect(yield* db.select().from(device).where(eq(device.id, deviceId))).toMatchObject([
        { secretHash: null },
      ]);
    }),
  );
});
