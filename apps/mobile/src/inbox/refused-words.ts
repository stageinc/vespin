import { NOT_HEARD_BACK } from "@repo/features/agent-refusal-words";
import { AGENT_CALL_FAILURE, type AgentCallFailure } from "@repo/features/agent-view";

export function refusedWords(failure: AgentCallFailure): string {
  if (failure === AGENT_CALL_FAILURE.NOT_FOUND) return "This agent no longer exists.";

  if (failure === AGENT_CALL_FAILURE.UNANSWERED) return NOT_HEARD_BACK;

  return "The message could not be sent. Try again.";
}
