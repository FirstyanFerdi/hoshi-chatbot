CREATE TABLE "harness_comparisons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid,
	"label" text NOT NULL,
	"dataset_filename" text NOT NULL,
	"dataset_sha256" text NOT NULL,
	"goal" text NOT NULL,
	"approved_plan_json" jsonb,
	"random_seed" integer DEFAULT 42 NOT NULL,
	"max_steps" integer DEFAULT 40 NOT NULL,
	"project_a_id" uuid NOT NULL,
	"project_b_id" uuid NOT NULL,
	"run_a_id" uuid,
	"run_b_id" uuid,
	"provider_a_id" uuid,
	"provider_b_id" uuid,
	"model_a" text NOT NULL,
	"model_b" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"summary_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "harness_runs" ADD COLUMN "comparison_id" uuid;--> statement-breakpoint
ALTER TABLE "harness_comparisons" ADD CONSTRAINT "harness_comparisons_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_comparisons" ADD CONSTRAINT "harness_comparisons_project_a_id_projects_id_fk" FOREIGN KEY ("project_a_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_comparisons" ADD CONSTRAINT "harness_comparisons_project_b_id_projects_id_fk" FOREIGN KEY ("project_b_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_comparisons" ADD CONSTRAINT "harness_comparisons_provider_a_id_providers_id_fk" FOREIGN KEY ("provider_a_id") REFERENCES "public"."providers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_comparisons" ADD CONSTRAINT "harness_comparisons_provider_b_id_providers_id_fk" FOREIGN KEY ("provider_b_id") REFERENCES "public"."providers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "harness_comparisons_created_idx" ON "harness_comparisons" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "harness_comparisons_status_idx" ON "harness_comparisons" USING btree ("status");--> statement-breakpoint
ALTER TABLE "harness_runs" ADD CONSTRAINT "harness_runs_comparison_id_harness_comparisons_id_fk" FOREIGN KEY ("comparison_id") REFERENCES "public"."harness_comparisons"("id") ON DELETE set null ON UPDATE no action;