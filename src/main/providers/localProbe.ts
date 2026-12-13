export interface LocalProbeResult {
  ok: boolean
  models?: string[]
  /** Context window the server reports for the chosen model (vLLM and SGLang
   *  expose max_model_len on /v1/models). Absent when the server doesn't say;
   *  Ollama's window is set per request instead. */
  contextLength?: number
  error?: string
}

/**
 * Probe a local model server: Ollama's /api/tags first, then the
 * OpenAI-compatible /v1/models (vLLM, SGLang, LM Studio, llama.cpp server).
 * `apiKey` is sent as a bearer token for secured endpoints.
 */
export async function probeLocalServer(
  endpoint: string | null,
  apiKey: string | null,
  model: string | null,
  fetchFn: typeof fetch = fetch
): Promise<LocalProbeResult> {
  const base = (endpoint || 'http://localhost:11434').replace(/\/+$/, '')
  const headers: Record<string, string> = apiKey ? { Authorization: `Bearer ${apiKey}` } : {}
  try {
    const res = await fetchFn(`${base}/api/tags`, { headers, signal: AbortSignal.timeout(3000) })
    if (res.ok) {
      const data = (await res.json()) as { models?: Array<{ name: string }> }
      if (Array.isArray(data.models)) return { ok: true, models: data.models.map((m) => m.name) }
    }
  } catch {
    // not Ollama — try the OpenAI-compatible listing below
  }
  try {
    const res = await fetchFn(`${base}/v1/models`, { headers, signal: AbortSignal.timeout(3000) })
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        error: apiKey
          ? `Local server rejected the API key (${res.status})`
          : `Local server needs an API key (${res.status})`
      }
    }
    if (!res.ok) return { ok: false, error: `Local server responded ${res.status}` }
    const data = (await res.json()) as { data?: Array<{ id: string; max_model_len?: unknown }> }
    const list = data.data ?? []
    const chosen = list.find((m) => m.id === model) ?? list[0]
    const len = chosen?.max_model_len
    return {
      ok: true,
      models: list.map((m) => m.id),
      ...(typeof len === 'number' && len > 0 ? { contextLength: len } : {})
    }
  } catch {
    return {
      ok: false,
      error:
        'No local model server found. Install Ollama from ollama.com, then run: ollama pull qwen3:8b'
    }
  }
}
