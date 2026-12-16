CREATE TABLE "local_sld_revisions" (
	"drawing_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "local_sld_revisions_drawing_id_version_pk" PRIMARY KEY("drawing_id","version")
);
--> statement-breakpoint
ALTER TABLE "local_sld_revisions" ADD CONSTRAINT "local_sld_revisions_drawing_id_local_designer_drawings_id_fk" FOREIGN KEY ("drawing_id") REFERENCES "public"."local_designer_drawings"("id") ON DELETE no action ON UPDATE no action;