CREATE TABLE `counter` (
	`key` text NOT NULL,
	`window` integer NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `counter_pk` PRIMARY KEY(`key`, `window`)
);
--> statement-breakpoint
CREATE TABLE `note` (
	`id` text PRIMARY KEY,
	`piece_id` text NOT NULL,
	`name` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_note_piece_id_piece_id_fk` FOREIGN KEY (`piece_id`) REFERENCES `piece`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `photo` (
	`id` text PRIMARY KEY,
	`alt` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`sizes` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `piece` (
	`id` text PRIMARY KEY,
	`slug` text NOT NULL UNIQUE,
	`title` text DEFAULT '' NOT NULL,
	`stop` text DEFAULT '' NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`topic_id` text,
	`photo_id` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`published_at` integer,
	`show_replay` integer DEFAULT false NOT NULL,
	`share_token` text UNIQUE,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_piece_topic_id_topic_id_fk` FOREIGN KEY (`topic_id`) REFERENCES `topic`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_piece_photo_id_photo_id_fk` FOREIGN KEY (`photo_id`) REFERENCES `photo`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `reader` (
	`id` text PRIMARY KEY,
	`email` text NOT NULL UNIQUE,
	`status` text DEFAULT 'waiting' NOT NULL,
	`confirm_hash` text UNIQUE,
	`confirm_expires_at` integer,
	`leave_token` text NOT NULL UNIQUE,
	`created_at` integer NOT NULL,
	`confirmed_at` integer,
	`left_at` integer,
	`exported_at` integer
);
--> statement-breakpoint
CREATE TABLE `reply` (
	`id` text PRIMARY KEY,
	`piece_slug` text NOT NULL,
	`piece_title` text NOT NULL,
	`name` text NOT NULL,
	`email` text,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	`read_at` integer,
	`announced_at` integer
);
--> statement-breakpoint
CREATE TABLE `ticket` (
	`day` text PRIMARY KEY,
	`words` integer DEFAULT 0 NOT NULL,
	`layovers` integer DEFAULT 0 NOT NULL,
	`punched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `topic` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`position` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `version` (
	`id` text PRIMARY KEY,
	`piece_id` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_version_piece_id_piece_id_fk` FOREIGN KEY (`piece_id`) REFERENCES `piece`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `note_piece_idx` ON `note` (`piece_id`);--> statement-breakpoint
CREATE INDEX `piece_live_idx` ON `piece` (`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `reader_status_idx` ON `reader` (`status`);--> statement-breakpoint
CREATE INDEX `reply_created_idx` ON `reply` (`created_at`);--> statement-breakpoint
CREATE INDEX `reply_announced_idx` ON `reply` (`announced_at`);--> statement-breakpoint
CREATE INDEX `version_piece_idx` ON `version` (`piece_id`,`created_at`);