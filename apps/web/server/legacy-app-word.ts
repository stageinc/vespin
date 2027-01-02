import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  countLegacyAppWordMessages,
  rewriteLegacyAppWordInMessages,
} from "@repo/database/models/legacy-app-word";
import { Console, Effect } from "effect";
import { disposeWebRuntime, runWeb } from "./runtime.js";

const WRITE_FLAG = "write";

const executedPath = process.argv[1];

if (executedPath && import.meta.url === pathToFileURL(executedPath).href) {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: { [WRITE_FLAG]: { type: "boolean", default: false } },
  });

  await runWeb(
    Effect.andThen(
      values[WRITE_FLAG] ? rewriteLegacyAppWordInMessages : Effect.void,
      Effect.flatMap(countLegacyAppWordMessages, (left) => Console.log(JSON.stringify({ left }))),
    ),
  );
  await disposeWebRuntime();
}
