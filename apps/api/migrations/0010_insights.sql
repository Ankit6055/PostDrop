CREATE TABLE `account_insights` (
	`account` text NOT NULL,
	`kind` text NOT NULL,
	`at` integer NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`account`, `kind`),
	FOREIGN KEY (`account`) REFERENCES `connected_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `old_insights` ON `account_insights` (`at`);--> statement-breakpoint
ALTER TABLE `connected_accounts` ADD `insights` integer;--> statement-breakpoint
ALTER TABLE `oauth_grants` ADD `insights` integer;