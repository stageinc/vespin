import { type Agent, readAgentRouting } from "@repo/database/models/agent-store";
import { holdsSession, markSessionBroken } from "@repo/database/models/claude-session-segments";
import { Effect, Option } from "effect";

export const diskSessionLost = (agent: Pick<Agent, "id" | "userId" | "conversationId">) =>
  Effect.gen(function* () {
    const target = { userId: agent.userId, conversationId: agent.conversationId };
    const routing = yield* readAgentRouting(agent.userId, agent.id);

    const own = Option.getOrUndefined(
      Option.flatMapNullishOr(routing, (read) => read.nativeSession),
    );

    if (own === undefined || (yield* holdsSession(target, own))) return;
    yield* markSessionBroken(target, own);
  });
