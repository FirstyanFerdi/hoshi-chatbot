CREATE TYPE "public"."harness_approval_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."harness_event_kind" AS ENUM('status', 'thought', 'tool_call', 'tool_result', 'python_run', 'approval_request', 'approval_decision', 'gate_check', 'error', 'usage');--> statement-breakpoint
CREATE TYPE "public"."harness_run_status" AS ENUM('running', 'waiting_approval', 'paused', 'completed', 'failed', 'stopped');--> statement-breakpoint
CREATE TYPE "public"."harness_step_status" AS ENUM('pending', 'running', 'waiting_approval', 'passed', 'failed', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."model_problem_type" AS ENUM('classification', 'regression');--> statement-breakpoint
CREATE TABLE "deployed_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"problem_type" "model_problem_type" NOT NULL,
	"target_column" text NOT NULL,
	"algorithm" text NOT NULL,
	"primary_metric_name" text NOT NULL,
	"validation_metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"test_metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"feature_schema" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"artifact_path" text NOT NULL,
	"dataset_source" text,
	"dataset_license" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "harness_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"step_id" uuid,
	"tool_name" text NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "harness_approval_status" DEFAULT 'pending' NOT NULL,
	"decision_note" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "harness_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"step_id" uuid,
	"seq" integer NOT NULL,
	"kind" "harness_event_kind" NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "harness_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"conversation_id" uuid,
	"provider_id" uuid,
	"model" text NOT NULL,
	"goal" text NOT NULL,
	"status" "harness_run_status" DEFAULT 'paused' NOT NULL,
	"current_operation" integer DEFAULT 1 NOT NULL,
	"current_step" integer DEFAULT 1 NOT NULL,
	"max_steps" integer DEFAULT 30 NOT NULL,
	"steps_used" integer DEFAULT 0 NOT NULL,
	"test_evaluated_once" boolean DEFAULT false NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "harness_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"operation" integer NOT NULL,
	"step_number" integer NOT NULL,
	"step_key" text NOT NULL,
	"title" text NOT NULL,
	"status" "harness_step_status" DEFAULT 'pending' NOT NULL,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"expected_outputs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"verified_outputs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deployed_models" ADD CONSTRAINT "deployed_models_run_id_harness_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."harness_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deployed_models" ADD CONSTRAINT "deployed_models_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_approvals" ADD CONSTRAINT "harness_approvals_run_id_harness_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."harness_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_approvals" ADD CONSTRAINT "harness_approvals_step_id_harness_steps_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."harness_steps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_events" ADD CONSTRAINT "harness_events_run_id_harness_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."harness_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_events" ADD CONSTRAINT "harness_events_step_id_harness_steps_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."harness_steps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_runs" ADD CONSTRAINT "harness_runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_runs" ADD CONSTRAINT "harness_runs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_runs" ADD CONSTRAINT "harness_runs_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_steps" ADD CONSTRAINT "harness_steps_run_id_harness_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."harness_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deployed_models_project_idx" ON "deployed_models" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "deployed_models_run_idx" ON "deployed_models" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "harness_approvals_run_status_idx" ON "harness_approvals" USING btree ("run_id","status");--> statement-breakpoint
CREATE INDEX "harness_events_run_seq_idx" ON "harness_events" USING btree ("run_id","seq");--> statement-breakpoint
CREATE INDEX "harness_runs_project_idx" ON "harness_runs" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "harness_runs_status_idx" ON "harness_runs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "harness_runs_created_idx" ON "harness_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "harness_steps_run_op_step_idx" ON "harness_steps" USING btree ("run_id","operation","step_number");