/**
 * Fireworks AI — free tier fallback
 * Model: accounts/fireworks/models/llama4-scout-instruct-basic (131k ctx, tool use)
 * Env: FIREWORKS_API_KEY  →  https://fireworks.ai
 */

import type { ProviderAdapter, ProviderCapabilities, Message, ToolDefinition, ChatResponse } from '../types.js';
import { openAIChat, openAIStream } from './openrouter.js';

const BASE  = 'https://api.fireworks.ai/inference/v1/chat/completions';
const MODEL = 'accounts/fireworks/models/llama4-scout-instruct-basic';

export class FireworksAdapter implements ProviderAdapter {
  readonly id        = 'fireworks';
  readonly name      = 'Fireworks AI';
  readonly baseScore = 70;
  readonly capabilities: ProviderCapabilities = {
    supportsTools:     true,
    contextWindow:     131_072,
    freeTier:          true,
    streamingSupport:  true,
    reliabilityScore:  80,
    notes: 'Free tier. 131k ctx, tool use. Reliable fallback.',
  };

  isConfigured(): boolean { return !!process.env.FIREWORKS_API_KEY; }
  async isAvailable(): Promise<boolean> { return this.isConfigured(); }

  async chat(messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal): Promise<ChatResponse> {
    const r = await openAIChat(BASE, `Bearer ${process.env.FIREWORKS_API_KEY}`, MODEL, messages, tools, signal);
    return { ...r, provider: this.id };
  }

  async *chatStream(messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal): AsyncGenerator<string> {
    yield* openAIStream(BASE, `Bearer ${process.env.FIREWORKS_API_KEY}`, MODEL, messages, tools, signal);
  }
}
