DROP INDEX `single_account`;--> statement-breakpoint
CREATE UNIQUE INDEX `connected_identity` ON `connected_accounts` (`owner`,`mode`,`provider`,`external`);--> statement-breakpoint
DROP INDEX `destination`;--> statement-breakpoint
CREATE UNIQUE INDEX `destination` ON `publish_jobs` (`post`,`provider`,`mode`,`external`) WHERE external != '';--> statement-breakpoint
ALTER TABLE `oauth_grants` ADD `account` text;