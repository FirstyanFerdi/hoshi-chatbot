ALTER TABLE "harness_runs" ADD COLUMN "random_seed" integer DEFAULT 42 NOT NULL;--> statement-breakpoint
ALTER TABLE "harness_runs" ADD COLUMN "plan_status" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "harness_runs" ADD COLUMN "plan_json" jsonb;--> statement-breakpoint
ALTER TABLE "harness_runs" ADD COLUMN "leakage_audit_json" jsonb;--> statement-breakpoint
ALTER TABLE "harness_runs" ADD COLUMN "explainability_json" jsonb;