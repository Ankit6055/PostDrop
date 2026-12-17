CREATE TABLE `media_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`updated` integer NOT NULL,
	`name` text NOT NULL,
	`size` integer NOT NULL,
	`upload` text NOT NULL,
	`fingerprint` text NOT NULL,
	`status` text NOT NULL,
	`parts` text DEFAULT '{}' NOT NULL,
	`info` text,
	FOREIGN KEY (`owner`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `asset_owner` ON `media_assets` (`owner`,`fingerprint`);--> statement-breakpoint
CREATE TABLE `posts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`updated` integer NOT NULL,
	`draft` text NOT NULL,
	`original` text NOT NULL,
	`alternate` text,
	FOREIGN KEY (`owner`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`original`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`alternate`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `post_owner` ON `posts` (`owner`,`updated`);