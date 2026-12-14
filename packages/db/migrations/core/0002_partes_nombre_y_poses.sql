ALTER TABLE `parts` ADD `display_name` text;--> statement-breakpoint
ALTER TABLE `parts` ADD `pose_of` text REFERENCES parts(id);--> statement-breakpoint
ALTER TABLE `parts` ADD `pose_label` text;