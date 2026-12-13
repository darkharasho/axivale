import type { SdkMcpToolDefinition } from '@anthropic-ai/claude-agent-sdk'

export interface ChartSeriesSpec {
  key: string
  label: string
  color?: string
}

/**
 * Typed rich-render payload attached to tool results by main-process tool
 * handlers. Provider-agnostic: the model only ever sees the compact JSON
 * text; the renderer receives this alongside it. Shapes are shared with the
 * AxiBridge integration — change them only in lockstep with that plan.
 */
export type DisplayPayload =
  | { kind: 'code'; data: { title?: string; text: string } }
  | { kind: 'build-card'; data: { build: Record<string, unknown> } }
  | {
      kind: 'comp-card'
      data: {
        comp: Record<string, unknown>
        builds: Record<string, Record<string, unknown>>
      }
    }
  | {
      kind: 'chart'
      data: {
        type: 'line' | 'bar' | 'area'
        title: string
        xKey: string
        series: ChartSeriesSpec[]
        rows: Array<Record<string, string | number>>
        stale?: boolean
        staleAge?: string
      }
    }
  | {
      kind: 'table'
      data: {
        title?: string
        columns: Array<{ key: string; label: string }>
        rows: Array<Record<string, string | number>>
        stale?: boolean
        staleAge?: string
      }
    }
  | {
      kind: 'comp-sketch'
      data: {
        title?: string
        subtitle?: string
        subgroups?: Array<Array<{ spec: string; role: string }>>
        builds: Array<{ spec: string; role: string; count?: number; weapons?: string; note?: string }>
      }
    }
  | {
      /** Spatial positioning figure for a WvW fight (all distances in game inches). */
      kind: 'positioning'
      degree: 'full' | 'coarse' | 'none'
      map: { sizes: [number, number]; inchToPixel: number }
      /** Down-sampled tag path ~1 pt/sec */
      tagPath: Array<[number, number]>
      /** Approximate bounding circle of the squad centroid over time */
      squadMass: { x: number; y: number; r: number }
      /** Death locations as raw [x, y] points */
      deaths: Array<[number, number]>
      /** Down positions as raw [x, y] points */
      downs: Array<[number, number]>
      /** [[sec, spreadValue]] spread time-series, ~1 pt/sec */
      spread: Array<[number, number]>
      /** Peak squad spread in game inches */
      peakSpread: number
    }

export type AgentEvent =
  | { kind: 'text-delta'; text: string }
  | { kind: 'tool-start'; id: string; name: string; input: Record<string, unknown> }
  | { kind: 'tool-result'; id: string; isError: boolean; text: string; display?: DisplayPayload }
  | { kind: 'done'; sessionId: string | null; error: string | null }

export const MCP_PREFIX = 'mcp__officer__'

export type ProviderName = 'claude' | 'gemini' | 'openai' | 'codex' | 'antigravity' | 'local'

/**
 * One tool invocation within a turn. Duplicated from
 * src/renderer/src/state.ts by design — main never imports from the renderer
 * (same rule that duplicates DisplayPayload above).
 */
export interface ToolCall {
  id: string
  name: string
  input: Record<string, unknown>
  resultText?: string
  isError?: boolean
  display?: DisplayPayload
}

/**
 * One user/agent exchange, persisted by the ConversationStore. Duplicated
 * from src/renderer/src/state.ts by design (see ToolCall).
 */
export interface Turn {
  id: number
  userText: string
  agentText: string
  tools: ToolCall[]
  done: boolean
  error: string | null
  filedAt: string
  /** Skill explicitly applied to this turn (persisted with the transcript). */
  skill?: string
}

/** Serialized per-conversation session, persisted by the ConversationStore. */
export interface SessionState {
  /** Claude resumes via this id. */
  claudeSessionId?: string
  /** Codex resumes via this thread id. */
  codexThreadId?: string
  /** Gemini CLI (Antigravity) resumes via this session UUID + stable workspace. */
  geminiCliSessionId?: string
  /** OpenAI/Gemini replay this message history. */
  history?: unknown[]
}

/** Snapshot of everything an adapter needs from settings — read fresh each turn. */
export interface ProviderConfig {
  provider: ProviderName
  /** Model id/alias from settings; null/'' = provider default. */
  model: string | null
  /** Claude Code OAuth token (claude provider only). */
  oauthToken: string | null
  /** Active API key (gemini/openai providers only). */
  apiKey: string | null
  /** Local server base url, e.g. http://localhost:11434 (local provider only). */
  endpoint: string | null
  /** Local only: give the model every tool, the full reference context and a
   *  larger context window (for big models on capable hardware). */
  localFull?: boolean
}

export interface TurnInput {
  prompt: string
  systemPrompt: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tools: Array<SdkMcpToolDefinition<any>>
  confirm: (toolName: string, input: Record<string, unknown>) => Promise<boolean>
  signal: AbortSignal
}

export interface ProviderAdapter {
  /** Streams renderer events for one user turn. Throws on provider errors;
   *  AgentService catches and emits the final done event. */
  runTurn(input: TurnInput): AsyncGenerator<AgentEvent>
  /** Clears conversation state (new conversation). */
  reset(): void
  /** Snapshot of this adapter's session for persistence. */
  serializeSession(): SessionState
  /** Restore a previously-serialized session (best-effort resume). */
  restoreSession(state: SessionState): void
}
