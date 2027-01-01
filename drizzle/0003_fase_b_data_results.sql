CREATE TABLE "harness_experiments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"dataset_filename" text NOT NULL,
	"dataset_sha256" text NOT NULL,
	"problem_type" text NOT NULL,
	"target_column" text DEFAULT 'target' NOT NULL,
	"model_name" text NOT NULL,
	"algorithm" text NOT NULL,
	"is_baseline" boolean DEFAULT false NOT NULL,
	"is_selected" boolean DEFAULT false NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"random_seed" integer DEFAULT 42 NOT NULL,
	"primary_metric_name" text NOT NULL,
	"validation_metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"train_metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"test_metrics" jsonb,
	"overfitting_gap" double precision,
	"train_duration_ms" integer,
	"model_artifact_path" text,
	"parent_experiment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "harness_qa_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"question" text NOT NULL,
	"answer_text" text NOT NULL,
	"code" text DEFAULT '' NOT NULL,
	"stdout" text DEFAULT '' NOT NULL,
	"table_json" jsonb,
	"chart_paths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exit_code" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "harness_runs" ADD COLUMN "data_health_json" jsonb;--> statement-breakpoint
ALTER TABLE "harness_experiments" ADD CONSTRAINT "harness_experiments_run_id_harness_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."harness_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_experiments" ADD CONSTRAINT "harness_experiments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_qa_messages" ADD CONSTRAINT "harness_qa_messages_run_id_harness_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."harness_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_qa_messages" ADD CONSTRAINT "harness_qa_messages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "harness_experiments_project_idx" ON "harness_experiments" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "harness_experiments_run_idx" ON "harness_experiments" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "harness_experiments_sha_idx" ON "harness_experiments" USING btree ("dataset_sha256");--> statement-breakpoint
CREATE INDEX "harness_experiments_algo_idx" ON "harness_experiments" USING btree ("algorithm");--> statement-breakpoint
CREATE INDEX "harness_qa_messages_run_created_idx" ON "harness_qa_messages" USING btree ("run_id","created_at");