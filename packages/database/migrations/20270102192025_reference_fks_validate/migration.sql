UPDATE "memory" SET "message_id" = NULL WHERE "message_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "messages" WHERE "messages"."id" = "memory"."message_id");
--> statement-breakpoint
UPDATE "automation" SET "runs_on_device_id" = NULL WHERE "runs_on_device_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "device" WHERE "device"."id" = "automation"."runs_on_device_id");
--> statement-breakpoint
DELETE FROM "inbox_message_alias" WHERE NOT EXISTS (SELECT 1 FROM "inbox_message" WHERE "inbox_message"."id" = "inbox_message_alias"."message_id");
--> statement-breakpoint
DELETE FROM "github_pull_request_move" WHERE NOT EXISTS (SELECT 1 FROM "github_repository" WHERE "github_repository"."id" = "github_pull_request_move"."repository_id");
--> statement-breakpoint
ALTER TABLE "automation" VALIDATE CONSTRAINT "automation_runs_on_device_id_device_id_fkey";
--> statement-breakpoint
ALTER TABLE "github_pull_request_move" VALIDATE CONSTRAINT "github_pull_request_move_WGyFC1mkVSZZ_fkey";
--> statement-breakpoint
ALTER TABLE "inbox_message_alias" VALIDATE CONSTRAINT "inbox_message_alias_message_id_inbox_message_id_fkey";
--> statement-breakpoint
ALTER TABLE "memory" VALIDATE CONSTRAINT "memory_message_id_messages_id_fkey";
