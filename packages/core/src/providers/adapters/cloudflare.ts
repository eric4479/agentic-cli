/**
 * Cloudflare Workers AI — Tier 2 fallback
 * Model: @cf/meta/llama-3-8b-instruct (32k ctx)
 * Tools: limited | Free: yes (10k neurons/day) | Reliability: 70
 * NOTE: ranked lower — 32k ctx, tool use not fully supported on free tier
 * Env: CLOUDFLARE_API_KEY + CLOUDFLARE_ACCOUNT_ID
 *   → https://dash.cloudflare.com (Workers AI)
 */

import type { ProviderAdapter, ProviderCapabilities, Message, ToolDefinition, ChatResponse } from '../types.js';

const MODEL = '@cf/meta/llama-3-8b-instruct';

export class CloudflareAdapter implements ProviderAdapter {
  readonly id        = 'cloudflare';
  readonly name      = 'Cloudflare Workers AI';
  readonly baseScore = 35;
  readonly capabilities: ProviderCapabilities = {
    supportsTools:     false,  // not on free tier
    contextWindow:     32_768,
    freeTier:          true,
    streamingSupport:  true,
    reliabilityScore:  70,
    notes: 'Free 10k neurons/day. 32k ctx. No tool use on free tier. Last-resort fallback.',
  };

  isConfigured(): boolean {
    return !!(process.env.CLOUDFLARE_API_KEY && process.env.CLOUDFLARE_ACCOUNT_ID);
  }
  async isAvailable(): Promise<boolean> { return this.isConfigured(); }

  private get url(): string {
    return `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${MODEL}`;
  }

  async chat(
    messages: Message[], _tools?: ToolDefinition[], signal?: AbortSignal
  ): Promise<ChatResponse> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.CLOUDFLARE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages: messages.map(m => ({ role: m.role, content: m.content })) }),
      signal,
    });
    if (!res.ok) throw Object.assign(new Error(`Cloudflare ${res.status}: ${await res.text()}`), { status: res.status });

    const data = await res.json() as { result?: { response?: string } };
    return { content: data.result?.response ?? '', model: MODEL, provider: this.id };
  }

  async *chatStream(
    messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal
  ): AsyncGenerator<string> {
    const r = await this.chat(messages, tools, signal);
    yield r.content;
  }
}
