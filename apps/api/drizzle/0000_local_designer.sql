CREATE TABLE "local_designer_drawings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"drawing" jsonb NOT NULL
);
