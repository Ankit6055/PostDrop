CREATE TABLE `post_readings` (
	`account` text NOT NULL,
	`post` text NOT NULL,
	`at` integer NOT NULL,
	`views` integer,
	`likes` integer,
	`comments` integer,
	PRIMARY KEY(`account`, `post`, `at`),
	FOREIGN KEY (`account`) REFERENCES `connected_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `old_readings` ON `post_readings` (`at`);