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
