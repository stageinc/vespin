import { Duration, Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { SqlError } from "effect/sql/SqlError";

const LEGACY_WORD = "luke";

const BATCH_MESSAGES = 500;

const BATCH_PAUSE = Duration.millis(150);

const BEFORE_EVERY_ID = "00000000-0000-0000-0000-000000000000";

type RewriteEffect<A> = Effect.Effect<A, SqlError, SqlClient.SqlClient>;

const nextIds = (sql: SqlClient.SqlClient, after: string) =>
  sql<{ readonly id: string }>`
    select id from messages where id > ${after}::uuid order by id limit ${BATCH_MESSAGES}
  `;

const legacyPicture = `$[*].providerMetadata.${LEGACY_WORD}`;

const rewrittenBatch = (after: string): RewriteEffect<string | undefined> =>
  Effect.flatMap(SqlClient.SqlClient, (sql) =>
    sql.withTransaction(
      Effect.gen(function* () {
        const ids = yield* nextIds(sql, after);

        if (ids.length === 0) return undefined;

        yield* sql`
          update messages set
            sender = case when sender = ${LEGACY_WORD} then 'app' else sender end,
            metadata = case when metadata ->> 'channel' = ${LEGACY_WORD}
              then jsonb_set(metadata, '{channel}', '"app"') else metadata end,
            parts = case when parts @? ${legacyPicture}::jsonpath then (
              select jsonb_agg(
                case when (held.part -> 'providerMetadata') ? ${LEGACY_WORD}
                  then jsonb_set(held.part, '{providerMetadata}',
                    jsonb_build_object('app', held.part -> 'providerMetadata' -> ${LEGACY_WORD})
                      || ((held.part -> 'providerMetadata') - ${LEGACY_WORD}))
                  else held.part end
                order by held.place)
              from jsonb_array_elements(messages.parts) with ordinality as held(part, place)
            ) else parts end
          where ${sql.in(
            "id",
            ids.map((row) => row.id),
          )}
            and (sender = ${LEGACY_WORD} or metadata ->> 'channel' = ${LEGACY_WORD}
              or parts @? ${legacyPicture}::jsonpath)
        `;

        return ids.at(-1)?.id;
      }),
    ),
  );

export const rewriteLegacyAppWordInMessages: RewriteEffect<void> = Effect.gen(function* () {
  let after = yield* rewrittenBatch(BEFORE_EVERY_ID);

  while (after !== undefined) {
    yield* Effect.sleep(BATCH_PAUSE);
    after = yield* rewrittenBatch(after);
  }
});

const countedBatch = (after: string) =>
  Effect.flatMap(
    SqlClient.SqlClient,
    (sql) => sql<{ readonly left: number; readonly last: string | null }>`
      with batch as (
        select id, sender, metadata, parts from messages where id > ${after}::uuid order by id limit ${BATCH_MESSAGES}
      )
      select count(*) filter (
          where sender = ${LEGACY_WORD} or metadata ->> 'channel' = ${LEGACY_WORD}
            or parts @? ${legacyPicture}::jsonpath
        )::int as left,
        max(id::text) as last
      from batch
    `,
  );

export const countLegacyAppWordMessages: RewriteEffect<number> = Effect.gen(function* () {
  let left = 0;
  let after: string | null = BEFORE_EVERY_ID;

  while (after !== null) {
    const [batch]: readonly { readonly left: number; readonly last: string | null }[] =
      yield* countedBatch(after);

    if (batch === undefined) break;
    left += batch.left;
    after = batch.last;
  }

  return left;
});
