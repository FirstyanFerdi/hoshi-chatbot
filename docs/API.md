# API
Error: `{ "error": { "code", "message" } }`. Semua input divalidasi Zod.

| Route | Metode |
|---|---|
| /api/providers, /api/providers/:id | GET POST PATCH DELETE |
| /api/providers/:id/test, /models | POST, GET |
| /api/projects, /:id | CRUD |
| /api/conversations, /:id | CRUD, GET dengan ?q= |
| /api/conversations/:id/export | GET |
| /api/chat | POST -> SSE |
| /api/chat/compare | POST -> SSE (ditandai slot a/b) |
| /api/documents, /:id | POST multipart, GET, DELETE |
| /api/attachments | POST |
| /api/skills, /:id | CRUD |
| /api/tools, /api/settings | GET PATCH |
| /api/analytics, /api/health | GET |

Body /api/chat: `{ conversationId, content, providerId, model, mode, attachmentIds[] }`.
GET provider hanya mengembalikan `hasKey` dan 4 karakter terakhir.
