# Provider LLM
    interface LLMAdapter {
      listModels(cfg): Promise<string[]>
      test(cfg): Promise<{ ok: boolean; message: string }>
      stream(cfg, req, signal): AsyncIterable<LLMEvent>  // delta | tool_call | usage | done | error
    }

| Tipe | Cakupan |
|---|---|
| openai_compatible | OpenAI, OpenRouter, Groq, DeepSeek, Ollama, LM Studio, dan server kompatibel lain |
| anthropic | API Messages Anthropic |
| gemini | API Google Gemini |

Preset mengisi base URL; user selalu bisa mengubahnya. Verifikasi URL dan format di dokumentasi resmi.
Daftar model gagal diambil: user mengetik nama model manual.
Ollama saat app di Docker: http://host.docker.internal:11434/v1 (di Linux, Ollama harus listen di luar 127.0.0.1).
API berformat lain memerlukan adapter baru.
Error dipetakan ke pesan jelas: key salah, kuota/rate limit, model tak ada, timeout, jaringan.
