ALTER TABLE `connected_accounts` ADD `attempted` integer;--> statement-breakpoint
ALTER TABLE `publish_jobs` ADD `fix` text;--> statement-breakpoint
CREATE INDEX `job_owner` ON `publish_jobs` (`owner`,`mode`,`updated`);--> statement-breakpoint
CREATE INDEX `job_post` ON `publish_jobs` (`post`);--> statement-breakpoint
CREATE INDEX `job_asset` ON `publish_jobs` (`asset`);--> statement-breakpoint
CREATE INDEX `stored_assets` ON `media_assets` (`updated`) WHERE status!='removed';--> statement-breakpoint
CREATE INDEX `post_original` ON `posts` (`original`);--> statement-breakpoint
CREATE INDEX `post_alternate` ON `posts` (`alternate`);--> statement-breakpoint
UPDATE `publish_jobs` SET `fix`='reconnect' WHERE `status`='attention' AND `reason` LIKE 'Reconnect%';--> statement-breakpoint
UPDATE `publish_jobs` SET `fix`='resume' WHERE `status`='attention' AND `fix` IS NULL AND `checkpoint` NOT IN ('{}','{"erased":true}');--> statement-breakpoint
UPDATE `publish_jobs` SET `status`='failed' WHERE `status`='attention' AND `fix` IS NULL AND `checkpoint`='{}' AND `external`!='';--> statement-breakpoint
UPDATE `connected_accounts` SET `expires`=4102444800000 WHERE `mode`='demo';
