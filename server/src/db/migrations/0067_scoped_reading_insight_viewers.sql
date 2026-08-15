CREATE TABLE "reading_insight_viewer_grants" (
	"subject_user_id" integer NOT NULL,
	"viewer_user_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reading_insight_viewer_grants_subject_user_id_viewer_user_id_pk" PRIMARY KEY("subject_user_id","viewer_user_id"),
	CONSTRAINT "reading_insight_viewer_grants_not_self_chk" CHECK ("reading_insight_viewer_grants"."subject_user_id" <> "reading_insight_viewer_grants"."viewer_user_id")
);
--> statement-breakpoint
ALTER TABLE "reading_insight_viewer_grants" ADD CONSTRAINT "reading_insight_viewer_grants_subject_user_id_users_id_fk" FOREIGN KEY ("subject_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_insight_viewer_grants" ADD CONSTRAINT "reading_insight_viewer_grants_viewer_user_id_users_id_fk" FOREIGN KEY ("viewer_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reading_insight_viewer_grants_viewer_subject_idx" ON "reading_insight_viewer_grants" USING btree ("viewer_user_id","subject_user_id");