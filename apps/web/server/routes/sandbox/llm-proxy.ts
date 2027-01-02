import { llmProxyApp } from "@repo/service/agents/sandbox-llm-proxy-app";
import { routeFromHttpRouter } from "../../route-effect.js";

export default routeFromHttpRouter(llmProxyApp());
