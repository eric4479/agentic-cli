/**
 * OpenRouter — free model meta-router
 * Default model: deepseek/deepseek-r1:free (65k ctx, top reasoning)
 * Context: 65k+ | Tools: yes (OpenAI-compat) | Free: 28+ models | Reliability: 88
 * Env: OPENROUTER_API_KEY  →  https://openrouter.ai
 */

import type {
  ProviderAdapter, ProviderCapabilities,
  Message, ToolDefinition, ChatResponse, ToolCall,
} from '../types.js';

const API_BASE      = 'https://openrouter.ai/api/v1';
const DEFAULT_MODEL = 'deepseek/deepseek-r1:free';
const FAST_MODEL    = 'meta-llama/llama-4-scout:free'; // 131k ctx, fast fallback

export class OpenRouterAdapter implements ProviderAdapter {
  readonly id        = 'openrouter';
  readonly name      = 'OpenRouter (free)';
  readonly baseScore = 90;
  readonly capabilities: ProviderCapabilities = {
    supportsTools:     true,
    contextWindow:     65_536,
    freeTier:          true,
    streamingSupport:  true,
    reliabilityScore:  88,
    notes: '28+ free models. Uses deepseek-r1:free by default. Switches to llama-4-scout:free for speed.',
  };

  private model = DEFAULT_MODEL;

  isConfigured(): boolean { return !!process.env.OPENROUTER_API_KEY; }
  async isAvailable(): Promise<boolean> { return this.isConfigured(); }

  async chat(
    messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal
  ): Promise<ChatResponse> {
    const body: Record<string, unknown> = {
      model: this.model,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
    };
    if (tools?.length) { body.tools = tools.map(t => ({ type: 'function', function: t })); body.tool_choice = 'auto'; }

    const res = await fetch(`${API_BASE}/chat/completions`, {
      method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal,
    });
    if (!res.ok) throw Object.assign(new Error(`OpenRouter ${res.status}: ${await res.text()}`), { status: res.status });

    const data  = await res.json() as OAIResponse;
    const msg   = data.choices[0]?.message;
    const toolCalls: ToolCall[] = (msg?.tool_calls ?? []).map(tc => ({
      id: tc.id, name: tc.function.name, arguments: JSON.parse(tc.function.arguments),
    }));
    return {
      content: msg?.content ?? '', toolCalls: toolCalls.length ? toolCalls : undefined,
      model: data.model ?? this.model, provider: this.id,
      inputTokens: data.usage?.prompt_tokens, outputTokens: data.usage?.completion_tokens,
    };
  }

  async *chatStream(
    messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal
  ): AsyncGenerator<string> {
    const body: Record<string, unknown> = {
      model: this.model, messages: messages.map(m => ({ role: m.role, content: m.content })), stream: true,
    };
    if (tools?.length) body.tools = tools.map(t => ({ type: 'function', function: t }));
    const res = await fetch(`${API_BASE}/chat/completions`, {
      method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal,
    });
    if (!res.ok || !res.body) throw Object.assign(new Error(`OpenRouter stream ${res.status}`), { status: res.status });
    yield* parseOpenAIStream(res.body);
  }

  useFastModel(): void { this.model = FAST_MODEL; }

  private headers() {
    return {
      'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://github.com/eric4479/agentic-cli',
      'X-Title': 'agentic-cli',
    };
  }
}

// ─── Shared OpenAI-compatible stream parser (reused by groq/cerebras/together/fireworks) ───
export async function* parseOpenAIStream(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<string> {
  const reader = body.getReader(), dec = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const raw = line.slice(6).trim();
      if (raw === '[DONE]') return;
      try { const d = JSON.parse(raw)?.choices?.[0]?.delta?.content; if (d) yield d; } catch {}
    }
  }
}

// ─── Shared OpenAI-compat chat helper ───────────────────────────────────────
export async function openAIChat(
  url: string,
  authHeader: string,
  model: string,
  messages: Message[],
  tools?: ToolDefinition[],
  signal?: AbortSignal
): Promise<ChatResponse> {
  const body: Record<string, unknown> = {
    model, messages: messages.map(m => ({ role: m.role, content: m.content })),
  };
  if (tools?.length) { body.tools = tools.map(t => ({ type: 'function', function: t })); body.tool_choice = 'auto'; }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Authorization': authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal,
  });
  if (!res.ok) throw Object.assign(new Error(`${res.status}: ${await res.text()}`), { status: res.status });

  const data  = await res.json() as OAIResponse;
  const msg   = data.choices[0]?.message;
  const toolCalls: ToolCall[] = (msg?.tool_calls ?? []).map(tc => ({
    id: tc.id, name: tc.function.name, arguments: JSON.parse(tc.function.arguments),
  }));
  return {
    content: msg?.content ?? '', toolCalls: toolCalls.length ? toolCalls : undefined,
    model: data.model ?? model, provider: '',
    inputTokens: data.usage?.prompt_tokens, outputTokens: data.usage?.completion_tokens,
  };
}

export async function* openAIStream(
  url: string, authHeader: string, model: string,
  messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal
): AsyncGenerator<string> {
  const body: Record<string, unknown> = {
    model, messages: messages.map(m => ({ role: m.role, content: m.content })), stream: true,
  };
  if (tools?.length) body.tools = tools.map(t => ({ type: 'function', function: t }));
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Authorization': authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal,
  });
  if (!res.ok || !res.body) throw Object.assign(new Error(`stream ${res.status}`), { status: res.status });
  yield* parseOpenAIStream(res.body);
}

interface OAIResponse {
  choices: Array<{ message: { content?: string; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }>;
  model?: string;
  usage?: { prompt_tokens: number; completion_tokens: number };
}
