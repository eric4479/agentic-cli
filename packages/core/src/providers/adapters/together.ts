/**
 * Together AI — $100 free credit, broad model selection
 * Model: meta-llama/Llama-4-Scout-17B-16E-Instruct (131k ctx, tool use)
 * Env: TOGETHER_API_KEY  →  https://api.together.ai
 */

import type { ProviderAdapter, ProviderCapabilities, Message, ToolDefinition, ChatResponse } from '../types.js';
import { openAIChat, openAIStream } from './openrouter.js';

const BASE  = 'https://api.together.xyz/v1/chat/completions';
const MODEL = 'meta-llama/Llama-4-Scout-17B-16E-Instruct';

export class TogetherAdapter implements ProviderAdapter {
  readonly id        = 'together';
  readonly name      = 'Together AI';
  readonly baseScore = 75;
  readonly capabilities: ProviderCapabilities = {
    supportsTools:     true,
    contextWindow:     131_072,
    freeTier:          true,
    streamingSupport:  true,
    reliabilityScore:  82,
    notes: '$100 free credit on signup. 131k ctx, tool use, large model catalog.',
  };

  isConfigured(): boolean { return !!process.env.TOGETHER_API_KEY; }
  async isAvailable(): Promise<boolean> { return this.isConfigured(); }

  async chat(messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal): Promise<ChatResponse> {
    const r = await openAIChat(BASE, `Bearer ${process.env.TOGETHER_API_KEY}`, MODEL, messages, tools, signal);
    return { ...r, provider: this.id };
  }

  async *chatStream(messages: Message[], tools?: ToolDefinition[], signal?: AbortSignal): AsyncGenerator<string> {
    yield* openAIStream(BASE, `Bearer ${process.env.TOGETHER_API_KEY}`, MODEL, messages, tools, signal);
  }
}
