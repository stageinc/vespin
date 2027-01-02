-- Last of four: see 20270102204640_old_section_entry_user_keys_drop. Only the foreign keys to "task_section" are left.
-- They go with the tables, as do the triggers that call "section_entry_mirror".
SET LOCAL statement_timeout = '150s';
--> statement-breakpoint
DO $$
DECLARE
	attempt int := 0;
	deadline timestamptz := clock_timestamp() + interval '2 minutes';
BEGIN
	IF to_regclass('task_section_entry') IS NULL THEN
		RETURN;
	END IF;
	LOOP
		attempt := attempt + 1;
		BEGIN
			PERFORM set_config('lock_timeout', least(100 * attempt, 500) || 'ms', true);
			LOCK TABLE "task_section", "task_section_entry", "agent_section_entry" IN ACCESS EXCLUSIVE MODE;
			RETURN;
		EXCEPTION WHEN lock_not_available OR deadlock_detected THEN
			IF clock_timestamp() > deadline THEN
				RAISE;
			END IF;
		END;
		PERFORM pg_sleep(least(0.2 * attempt, 3) * (0.5 + random()));
	END LOOP;
END
$$;
--> statement-breakpoint
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
SET LOCAL statement_timeout = '30s';
--> statement-breakpoint
DROP TABLE IF EXISTS "task_section_entry";
--> statement-breakpoint
DROP TABLE IF EXISTS "agent_section_entry";
--> statement-breakpoint
DROP FUNCTION IF EXISTS "section_entry_mirror"();
--> statement-breakpoint
SET LOCAL statement_timeout TO DEFAULT;
