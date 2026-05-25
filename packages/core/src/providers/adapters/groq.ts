/**
 * Groq — fastest free inference
 * Model: llama-4-scout-17b-16e-instruct (131k ctx, tool use)
 * Free: 14,400 req/day | Reliability: 90
 * Env: GROQ_API_KEY  →  https://console.groq.com
 */

import type { ProviderAdapter, ProviderCapabilities, Message, ToolDefinition, ChatResponse } from '../types.js';
import { openAIChat, openAIStream } from './openrouter.js';

const BASE  = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';

export class GroqAdapter implements ProviderAdapter {
  readonly id        = 'groq';
  readonly name      = 'Groq (llama-4-scout)';
  readonly baseScore = 85;
  readonly capabilities: ProviderCapabilities = {
    supportsTools:     true,
    contextWindow:     131_072,
    freeTier:          true,
    streamingSupport:  true,
    reliabilityScore:  90,
    notes: 'Fastest inference. 131k ctx, tool use, 14,400 req/day free.',
  };

  isConfigured(): boolean { return !!process.env.GROQ_API_KEY; }
  async isAvailable(): Promise<boolean> { return this.isConfigured(); }

  async chat(messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal): Promise<ChatResponse> {
    const r = await openAIChat(BASE, `Bearer ${process.env.GROQ_API_KEY}`, MODEL, messages, tools, signal);
    return { ...r, provider: this.id };
  }

  async *chatStream(messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal): AsyncGenerator<string> {
    yield* openAIStream(BASE, `Bearer ${process.env.GROQ_API_KEY}`, MODEL, messages, tools, signal);
  }
}
