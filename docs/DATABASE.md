# Database (PostgreSQL + pgvector, Drizzle)
Semua tabel: id uuid, created_at; updated_at bila dapat diubah.

| Tabel | Kolom penting |
|---|---|
| providers | name, type (openai_compatible, anthropic, gemini), base_url, api_key_encrypted, default_model, supports_tools, supports_vision |
| projects | name, description, status |
| conversations | project_id?, title, provider_id?, model, mode |
| messages | conversation_id, role, content, status, compare_group_id?, sources jsonb |
| attachments | message_id, filename, mime, size, path |
| documents | project_id?, conversation_id?, filename, mime, status, error, path |
| chunks | document_id, ordinal, page?, content, embedding vector(384) |
| traces | message_id, step, kind, name, input jsonb, output jsonb, duration_ms |
| usage_logs | message_id, provider_id, model, input_tokens, output_tokens, latency_ms |
| skills | name, description, instructions, enabled, built_in |
| settings | key, value jsonb |

Cascade delete dari conversation dan document. Provider dihapus: relasi jadi null.
Index: messages(conversation_id, created_at), HNSW cosine pada chunks.embedding, GIN full-text pada messages.content.
Migrasi dihasilkan drizzle-kit dan disimpan di drizzle/. Seed: skill bawaan.

## Tabel Aditif Track B: Data Agent Harness (total 17 tabel)
Skema ditambahkan melalui migrasi aditif `drizzle/0001_cuddly_snowbird.sql` tanpa mengubah 12 tabel lama.

| Tabel | Kolom penting |
|---|---|
| harness_runs | project_id, conversation_id?, provider_id?, model, goal, status, current_operation, current_step, max_steps, steps_used, test_evaluated_once, config jsonb, error?, started_at?, finished_at? |
| harness_steps | run_id, operation, step_number, step_key, title, status, retry_count, expected_outputs jsonb, verified_outputs jsonb, summary? |
| harness_events | run_id, step_id?, seq, kind, payload jsonb |
| harness_approvals | run_id, step_id?, tool_name, title, summary, payload jsonb, status, decision_note?, decided_at? |
| deployed_models | run_id, project_id, name, problem_type, target_column, algorithm, primary_metric_name, validation_metrics jsonb, test_metrics jsonb, feature_schema jsonb, artifact_path, dataset_source?, dataset_license?, active |

Enum baru: `harness_run_status`, `harness_step_status`, `harness_event_kind`, `harness_approval_status`, `model_problem_type`.
Index tambahan: `harness_runs(project_id|status|created_at)`, `harness_steps(run_id, operation, step_number)`, `harness_events(run_id, seq)`, `harness_approvals(run_id, status)`, `deployed_models(project_id|run_id)`.
