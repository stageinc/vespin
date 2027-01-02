-- First of four migrations that drop "task_section_entry" and "agent_section_entry", which nothing has declared, read or
-- written since 20261231182040_section_entry. Dropping a foreign key locks the table it points at, and one migration
-- locking all four of those at once timed out under live traffic. Each of these is its own transaction, so it locks one of
-- them and lets go before the next. A database that already dropped both tables skips every step.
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
			LOCK TABLE "user", "task_section_entry", "agent_section_entry" IN ACCESS EXCLUSIVE MODE;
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
ALTER TABLE IF EXISTS "task_section_entry" DROP CONSTRAINT IF EXISTS "task_section_entry_user_id_user_id_fkey";
--> statement-breakpoint
ALTER TABLE IF EXISTS "agent_section_entry" DROP CONSTRAINT IF EXISTS "agent_section_entry_user_id_user_id_fkey";
--> statement-breakpoint
SET LOCAL statement_timeout TO DEFAULT;
