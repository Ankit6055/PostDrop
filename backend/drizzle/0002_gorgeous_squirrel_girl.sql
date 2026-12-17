CREATE TABLE `connected_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`updated` integer NOT NULL,
	`provider` text NOT NULL,
	`mode` text NOT NULL,
	`external` text NOT NULL,
	`label` text NOT NULL,
	`secret` text NOT NULL,
	`expires` integer NOT NULL,
	`problem` text,
	FOREIGN KEY (`owner`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `single_account` ON `connected_accounts` (`owner`,`mode`,`provider`);--> statement-breakpoint
CREATE TABLE `oauth_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`updated` integer NOT NULL,
	`provider` text NOT NULL,
	`mode` text NOT NULL,
	`external` text NOT NULL,
	`label` text NOT NULL,
	`secret` text NOT NULL,
	`expires` integer NOT NULL,
	`session` text NOT NULL,
	`stage` text NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
