CREATE TABLE `assistant_days` (
	`day` text NOT NULL,
	`owner` text NOT NULL,
	`used` integer NOT NULL,
	PRIMARY KEY(`day`, `owner`)
);
--> statement-breakpoint
CREATE TABLE `memories` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`updated` integer NOT NULL,
	`text` text NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `memory_owner` ON `memories` (`owner`,`updated`);