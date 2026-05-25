/**
 * HuggingFace Inference API — Tier 2 fallback
 * Model: mistralai/Mistral-7B-Instruct-v0.3 (32k ctx)
 * Tools: limited / model-dependent | Free: yes (throttled)
 * NOTE: ranked lower — context <65k on most free models, tool use inconsistent
 * Env: HUGGINGFACE_API_KEY  →  https://huggingface.co/settings/tokens
 */

import type { ProviderAdapter, ProviderCapabilities, Message, ToolDefinition, ChatResponse } from '../types.js';

const BASE  = 'https://api-inference.huggingface.co/models';
const MODEL = 'mistralai/Mistral-7B-Instruct-v0.3';

export class HuggingFaceAdapter implements ProviderAdapter {
  readonly id        = 'huggingface';
  readonly name      = 'HuggingFace Inference';
  readonly baseScore = 40;
  readonly capabilities: ProviderCapabilities = {
    supportsTools:     false,  // inconsistent across free models
    contextWindow:     32_768,
    freeTier:          true,
    streamingSupport:  false,
    reliabilityScore:  60,
    notes: 'Free but throttled. 32k ctx, no reliable tool use. Tier-2 fallback only.',
  };

  isConfigured(): boolean { return !!process.env.HUGGINGFACE_API_KEY; }
  async isAvailable(): Promise<boolean> { return this.isConfigured(); }

  async chat(
    messages: Message[], _tools?: ToolDefinition[], signal?: AbortSignal
  ): Promise<ChatResponse> {
    // HF inference API uses a simple prompt format
    const prompt = messages.map(m => `${m.role}: ${m.content}`).join('\n') + '\nassistant:';

    const res = await fetch(`${BASE}/${MODEL}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.HUGGINGFACE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ inputs: prompt, parameters: { max_new_tokens: 2048 } }),
      signal,
    });
    if (!res.ok) throw Object.assign(new Error(`HuggingFace ${res.status}: ${await res.text()}`), { status: res.status });

    const data = await res.json() as Array<{ generated_text: string }>;
    const raw  = data[0]?.generated_text ?? '';
    // Strip the echoed prompt from the response
    const content = raw.startsWith(prompt) ? raw.slice(prompt.length).trim() : raw;

    return { content, model: MODEL, provider: this.id };
  }

  // HF free tier doesn't reliably support streaming — yield full response
  async *chatStream(
    messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal
  ): AsyncGenerator<string> {
    const r = await this.chat(messages, tools, signal);
    yield r.content;
  }
}
