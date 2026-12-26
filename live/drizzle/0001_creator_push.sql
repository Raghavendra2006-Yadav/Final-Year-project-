CREATE TABLE tl_device (
  device TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL UNIQUE,
  settings TEXT NOT NULL,
  delivered TEXT NOT NULL,
  inbox TEXT,
  updated INTEGER NOT NULL,
  due INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX tl_device_due ON tl_device(due);
