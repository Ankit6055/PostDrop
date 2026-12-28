CREATE TABLE `youtube_quota` (
	`day` text NOT NULL,
	`owner` text NOT NULL,
	`used` integer NOT NULL,
	PRIMARY KEY(`day`, `owner`)
);
--> statement-breakpoint
CREATE TABLE `reach_days` (
	`account` text NOT NULL,
	`day` text NOT NULL,
	`video` text NOT NULL,
	`impressions` integer NOT NULL,
	`rate` real,
	PRIMARY KEY(`account`, `video`, `day`),
	FOREIGN KEY (`account`) REFERENCES `connected_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `reach_by_day` ON `reach_days` (`day`);--> statement-breakpoint
CREATE TABLE `reach_orders` (
	`account` text PRIMARY KEY NOT NULL,
	`job` text,
	`seen` text,
	`attempted` integer NOT NULL,
	FOREIGN KEY (`account`) REFERENCES `connected_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `connected_accounts` ADD `extras` text;--> statement-breakpoint
ALTER TABLE `oauth_grants` ADD `extras` text;