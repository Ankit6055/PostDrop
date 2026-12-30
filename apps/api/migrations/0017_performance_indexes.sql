DROP INDEX `reach_by_day`;--> statement-breakpoint
CREATE INDEX `reach_by_day` ON `reach_days` (`day`,`account`);--> statement-breakpoint
CREATE INDEX `asset_owner_active` ON `media_assets` (`owner`,`size`) WHERE status!='removed';--> statement-breakpoint
CREATE INDEX `attempt_status_at` ON `publish_attempts` (`status`,`at`,`job`);--> statement-breakpoint
CREATE INDEX `attempt_job_id` ON `publish_attempts` (`job`,`id`);--> statement-breakpoint
CREATE INDEX `connected_provider` ON `connected_accounts` (`mode`,`provider`,`external`);--> statement-breakpoint
CREATE INDEX `connected_insights` ON `connected_accounts` (`mode`,`provider`,`insights`) WHERE problem IS NULL;--> statement-breakpoint
CREATE INDEX `grant_owner` ON `oauth_grants` (`owner`,`mode`,`session`,`stage`,`updated`);--> statement-breakpoint
CREATE INDEX `grant_updated` ON `oauth_grants` (`updated`);--> statement-breakpoint
CREATE INDEX `insights_kind_at` ON `account_insights` (`kind`,`at`,`account`);--> statement-breakpoint
CREATE INDEX `job_owner_due` ON `publish_jobs` (`owner`,`mode`,`due`);--> statement-breakpoint
CREATE INDEX `job_owner_daily` ON `publish_jobs` (`owner`,`mode`,`provider`,`due`) WHERE status!='canceled';--> statement-breakpoint
CREATE INDEX `job_external_daily` ON `publish_jobs` (`mode`,`provider`,`external`,`due`) WHERE status!='canceled';--> statement-breakpoint
CREATE INDEX `job_due_active` ON `publish_jobs` (`mode`,`due`) WHERE status IN ('scheduled','uploading','processing');--> statement-breakpoint
CREATE INDEX `job_active` ON `publish_jobs` (`owner`,`status`) WHERE status NOT IN ('published','canceled');--> statement-breakpoint
CREATE INDEX `job_detached` ON `publish_jobs` (`detached`) WHERE detached IS NOT NULL;--> statement-breakpoint
CREATE INDEX `job_account_published` ON `publish_jobs` (`owner`,`mode`,`provider`,`external`,`due`) WHERE status='published' AND remote IS NOT NULL;--> statement-breakpoint
CREATE INDEX `post_owner_active` ON `posts` (`owner`,`updated`) WHERE deleted IS NULL;--> statement-breakpoint
CREATE INDEX `revocation_owner` ON `revocations` (`owner`);--> statement-breakpoint
CREATE INDEX `revocation_external` ON `revocations` (`external`);--> statement-breakpoint
CREATE INDEX `revocation_created` ON `revocations` (`created`);--> statement-breakpoint
CREATE INDEX `verification_expires_idx` ON `verification` (`expires_at`);