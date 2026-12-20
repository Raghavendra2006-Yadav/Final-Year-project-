CREATE TABLE tl_snapshot (
  slot INTEGER NOT NULL,
  feed TEXT NOT NULL,
  captured INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (slot,feed)
);
--> statement-breakpoint
CREATE TABLE tl_forecast (
  id TEXT NOT NULL,
  version TEXT NOT NULL,
  channel TEXT NOT NULL,
  title TEXT NOT NULL,
  captured INTEGER NOT NULL,
  due INTEGER NOT NULL,
  views INTEGER NOT NULL,
  goal INTEGER NOT NULL,
  base REAL NOT NULL,
  score REAL NOT NULL,
  correction REAL NOT NULL,
  actual INTEGER,
  observed INTEGER,
  PRIMARY KEY (id,version)
);
--> statement-breakpoint
CREATE INDEX tl_due ON tl_forecast (version,due);
