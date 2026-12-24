CREATE TABLE `publish_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`updated` integer NOT NULL,
	`post` text NOT NULL,
	`asset` text NOT NULL,
	`provider` text NOT NULL,
	`mode` text NOT NULL,
	`external` text NOT NULL,
	`label` text NOT NULL,
	`metadata` text NOT NULL,
	`status` text NOT NULL,
	`checkpoint` text DEFAULT '{}' NOT NULL,
	`reason` text,
	`link` text,
	`remote` text,
	`version` integer DEFAULT 1 NOT NULL,
	`due` integer NOT NULL,
	`started` integer,
	`tries` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`post`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`asset`) REFERENCES `media_assets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `destination` ON `publish_jobs` (`post`,`provider`,`mode`);--> statement-breakpoint
CREATE INDEX `due_jobs` ON `publish_jobs` (`status`,`due`);