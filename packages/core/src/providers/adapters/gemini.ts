/**
 * Google AI Studio — Gemini 2.5 Flash
 * Context: 1,000,000 | Tools: native | Free: yes (no CC) | Reliability: 95
 * Env: GEMINI_API_KEY  →  https://aistudio.google.com
 */

import type {
  ProviderAdapter, ProviderCapabilities,
  Message, ToolDefinition, ChatResponse, ToolCall,
} from '../types.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL    = 'gemini-2.5-flash-preview-05-20';

export class GeminiAdapter implements ProviderAdapter {
  readonly id         = 'gemini';
  readonly name       = 'Gemini 2.5 Flash';
  readonly baseScore  = 95;
  readonly capabilities: ProviderCapabilities = {
    supportsTools:     true,
    contextWindow:     1_000_000,
    freeTier:          true,
    streamingSupport:  true,
    reliabilityScore:  95,
    notes: 'Best free option. 1M ctx, native function calling, no CC required.',
  };

  isConfigured(): boolean { return !!process.env.GEMINI_API_KEY; }
  async isAvailable(): Promise<boolean> { return this.isConfigured(); }

  async chat(
    messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal
  ): Promise<ChatResponse> {
    const key  = process.env.GEMINI_API_KEY!;
    const url  = `${API_BASE}/models/${MODEL}:generateContent?key=${key}`;
    const body = this.buildBody(messages, tools);

    const res  = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal,
    });
    if (!res.ok) throw Object.assign(new Error(`Gemini ${res.status}: ${await res.text()}`), { status: res.status });

    const data  = await res.json() as GeminiResponse;
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const text  = parts.filter(p => p.text).map(p => p.text!).join('');
    const toolCalls: ToolCall[] = parts
      .filter(p => p.functionCall)
      .map((p, i) => ({ id: `gtc-${i}`, name: p.functionCall!.name, arguments: p.functionCall!.args }));

    return {
      content: text, toolCalls: toolCalls.length ? toolCalls : undefined,
      model: MODEL, provider: this.id,
      inputTokens: data.usageMetadata?.promptTokenCount,
      outputTokens: data.usageMetadata?.candidatesTokenCount,
    };
  }

  async *chatStream(
    messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal
  ): AsyncGenerator<string> {
    const key = process.env.GEMINI_API_KEY!;
    const url = `${API_BASE}/models/${MODEL}:streamGenerateContent?alt=sse&key=${key}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.buildBody(messages, tools)), signal,
    });
    if (!res.ok || !res.body) throw Object.assign(new Error(`Gemini stream ${res.status}`), { status: res.status });
    yield* parseSSE(res.body, d => d?.candidates?.[0]?.content?.parts?.[0]?.text ?? '');
  }

  private buildBody(messages: Message[], tools?: ToolDefinition[]): Record<string, unknown> {
    const system   = messages.find(m => m.role === 'system')?.content;
    const contents = messages
      .filter(m => m.role !== 'system')
      .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const body: Record<string, unknown> = { contents };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (tools?.length) body.tools = [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parameters: t.parameters })) }];
    return body;
  }
}

interface GeminiResponse {
  candidates?: Array<{ content: { parts: Array<{ text?: string; functionCall?: { name: string; args: Record<string, unknown> } }> } }>;
  usageMetadata?: { promptTokenCount: number; candidatesTokenCount: number };
}

export async function* parseSSE(
  body: ReadableStream<Uint8Array>,
  extract: (data: unknown) => string
): AsyncGenerator<string> {
  const reader = body.getReader(), dec = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop() ?? '';
    for (const line of lines) {
      if (line.startsWith('data: ')) {
        try { const t = extract(JSON.parse(line.slice(6))); if (t) yield t; } catch {}
      }
    }
  }
}
