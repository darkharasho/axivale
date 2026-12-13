import { describe, it, expect, vi } from 'vitest'
import { probeLocalServer } from './localProbe'

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Routes /api/tags and /v1/models to the given responses (404 when omitted). */
function fakeFetch(routes: { tags?: Response; models?: Response }) {
  return vi.fn(async (url: unknown, _init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/api/tags')) return routes.tags ?? new Response('', { status: 404 })
    if (u.endsWith('/v1/models')) return routes.models ?? new Response('', { status: 404 })
    throw new Error(`unexpected ${u}`)
  })
}

describe('probeLocalServer', () => {
  it('lists Ollama models from /api/tags', async () => {
    const f = fakeFetch({ tags: json({ models: [{ name: 'qwen3:8b' }] }) })
    const res = await probeLocalServer(null, null, null, f as unknown as typeof fetch)
    expect(res).toEqual({ ok: true, models: ['qwen3:8b'] })
    expect(String(f.mock.calls[0][0])).toBe('http://localhost:11434/api/tags')
  })

  it('falls back to /v1/models and reports the chosen model context length (vLLM)', async () => {
    const f = fakeFetch({
      models: json({
        data: [
          { id: 'glm-4.6', max_model_len: 131072 },
          { id: 'deepseek', max_model_len: 16384 }
        ]
      })
    })
    const res = await probeLocalServer(
      'http://gpu-box:8000/',
      null,
      'deepseek',
      f as unknown as typeof fetch
    )
    expect(res).toEqual({ ok: true, models: ['glm-4.6', 'deepseek'], contextLength: 16384 })
    expect(String(f.mock.calls[1][0])).toBe('http://gpu-box:8000/v1/models')
  })

  it('omits contextLength when the server does not report one', async () => {
    const f = fakeFetch({ models: json({ data: [{ id: 'local-model' }] }) })
    const res = await probeLocalServer('http://x:1234', null, null, f as unknown as typeof fetch)
    expect(res).toEqual({ ok: true, models: ['local-model'] })
  })

  it('sends the API key as a bearer token', async () => {
    const f = fakeFetch({ models: json({ data: [] }) })
    await probeLocalServer('http://x:8000', 'sk-local', null, f as unknown as typeof fetch)
    for (const call of f.mock.calls) {
      expect((call[1] as RequestInit).headers).toEqual({ Authorization: 'Bearer sk-local' })
    }
  })

  it('explains a 401 as a missing or rejected key', async () => {
    const missing = await probeLocalServer(
      'http://x:8000',
      null,
      null,
      fakeFetch({ models: new Response('', { status: 401 }) }) as unknown as typeof fetch
    )
    expect(missing).toEqual({ ok: false, error: 'Local server needs an API key (401)' })
    const rejected = await probeLocalServer(
      'http://x:8000',
      'bad',
      null,
      fakeFetch({ models: new Response('', { status: 401 }) }) as unknown as typeof fetch
    )
    expect(rejected).toEqual({ ok: false, error: 'Local server rejected the API key (401)' })
  })

  it('reports no server when nothing answers', async () => {
    const f = vi.fn(async () => {
      throw new Error('ECONNREFUSED')
    })
    const res = await probeLocalServer(null, null, null, f as unknown as typeof fetch)
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/No local model server found/)
  })
})
