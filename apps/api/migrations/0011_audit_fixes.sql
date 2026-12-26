CREATE TABLE `revocations` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`external` text NOT NULL,
	`secret` text NOT NULL,
	`created` integer NOT NULL,
	`attempted` integer
);
--> statement-breakpoint
CREATE INDEX `job_days` ON `publish_jobs` (`mode`,`provider`,`due`);