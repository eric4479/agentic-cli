/**
 * Cerebras — very fast inference, free tier
 * Model: llama-3.3-70b (128k ctx, tool use)
 * Env: CEREBRAS_API_KEY  →  https://cloud.cerebras.ai
 */

import type { ProviderAdapter, ProviderCapabilities, Message, ToolDefinition, ChatResponse } from '../types.js';
import { openAIChat, openAIStream } from './openrouter.js';

const BASE  = 'https://api.cerebras.ai/v1/chat/completions';
const MODEL = 'llama-3.3-70b';

export class CerebrasAdapter implements ProviderAdapter {
  readonly id        = 'cerebras';
  readonly name      = 'Cerebras (llama3.3-70b)';
  readonly baseScore = 80;
  readonly capabilities: ProviderCapabilities = {
    supportsTools:     true,
    contextWindow:     128_000,
    freeTier:          true,
    streamingSupport:  true,
    reliabilityScore:  85,
    notes: 'Very fast chip inference. 128k ctx, tool use, free tier.',
  };

  isConfigured(): boolean { return !!process.env.CEREBRAS_API_KEY; }
  async isAvailable(): Promise<boolean> { return this.isConfigured(); }

  async chat(messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal): Promise<ChatResponse> {
    const r = await openAIChat(BASE, `Bearer ${process.env.CEREBRAS_API_KEY}`, MODEL, messages, tools, signal);
    return { ...r, provider: this.id };
  }

  async *chatStream(messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal): AsyncGenerator<string> {
    yield* openAIStream(BASE, `Bearer ${process.env.CEREBRAS_API_KEY}`, MODEL, messages, tools, signal);
  }
}
