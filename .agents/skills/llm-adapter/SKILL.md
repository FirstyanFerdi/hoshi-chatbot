---
name: llm-adapter
description: Menambah atau memperbaiki adapter provider LLM, streaming, dan tool calling.
---

1. Baca docs/LLM_PROVIDERS.md dan dokumentasi resmi provider yang terbaru.
2. Implementasikan interface LLMAdapter; ubah format provider hanya di dalam adapter.
3. Uji dengan server tiruan: streaming, tool call, 401, 429, timeout, abort.
4. Jangan hardcode nama model; ambil dari endpoint daftar model atau input user.
