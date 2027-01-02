-- Rows stored before the app was named `app` (#6409) still name it `luke`, which `literalsReadingLegacy` and the
-- "luke" picture key read as the app's. Each column is rewritten to today's word, so the next release can stop reading
-- the old one. Only row locks are taken, on rows no release writes any more, and each statement finds nothing left to
-- change on a second run. "messages" is read once, by one statement. Updating "messages"."parts" rewrites
-- "message_part" through its mirror trigger.
-- Links to `/luke` and `luke:` markers inside text are left as written.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
SET LOCAL statement_timeout = '150s';
--> statement-breakpoint
UPDATE "agent" SET "payer" = 'app' WHERE "payer" = 'luke';
--> statement-breakpoint
UPDATE "agent" SET "archived_by" = jsonb_set("archived_by", '{by}', '"app"')
WHERE "archived_by" ->> 'by' = 'luke';
--> statement-breakpoint
UPDATE "turns" SET "payer" = 'app' WHERE "payer" = 'luke';
--> statement-breakpoint
UPDATE "conversation_usage" SET "shares" = (
	SELECT jsonb_agg(
		CASE WHEN "share" ->> 'payer' = 'luke' THEN jsonb_set("share", '{payer}', '"app"') ELSE "share" END
		ORDER BY "place"
	)
	FROM jsonb_array_elements("conversation_usage"."shares") WITH ORDINALITY AS held("share", "place")
)
WHERE "shares" @? '$[*] ? (@.payer == "luke")';
--> statement-breakpoint
UPDATE "automation" SET "trigger" = jsonb_set("trigger", '{senders}', (
	SELECT jsonb_agg(
		CASE WHEN "sender" = '"luke-agents"' THEN '"app-agents"'::jsonb ELSE "sender" END
		ORDER BY "place"
	)
	FROM jsonb_array_elements("automation"."trigger" -> 'senders') WITH ORDINALITY AS held("sender", "place")
))
WHERE "trigger" @? '$.senders[*] ? (@ == "luke-agents")';
--> statement-breakpoint
UPDATE "messages" SET
	"sender" = CASE WHEN "sender" = 'luke' THEN 'app' ELSE "sender" END,
	"metadata" = CASE WHEN "metadata" ->> 'channel' = 'luke'
		THEN jsonb_set("metadata", '{channel}', '"app"')
		ELSE "metadata"
	END,
	"parts" = CASE WHEN "parts" @? '$[*].providerMetadata.luke'
		THEN (
			SELECT jsonb_agg(
				CASE WHEN ("part" -> 'providerMetadata') ? 'luke'
					THEN jsonb_set(
						"part",
						'{providerMetadata}',
						jsonb_build_object('app', "part" -> 'providerMetadata' -> 'luke') || (("part" -> 'providerMetadata') - 'luke')
					)
					ELSE "part"
				END
				ORDER BY "place"
			)
			FROM jsonb_array_elements("messages"."parts") WITH ORDINALITY AS held("part", "place")
		)
		ELSE "parts"
	END
WHERE "sender" = 'luke' OR "metadata" ->> 'channel' = 'luke' OR "parts" @? '$[*].providerMetadata.luke';
--> statement-breakpoint
SET LOCAL statement_timeout TO DEFAULT;
