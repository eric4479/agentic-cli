/**
 * Cloud Free Hopper — shared types.
 * All providers expose capability metadata so the hopper can rank and
 * display them intelligently. No provider is hard-excluded; lower-capability
 * providers simply receive a lower base score and appear after top-tier ones.
 */

export interface Message {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  tool_call_id?: string;
  name?: string;
}

export interface ToolParameter {
  type: string;
  description?: string;
  enum?: string[];
  properties?: Record<string, ToolParameter>;
  required?: string[];
  items?: ToolParameter;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, ToolParameter>;
    required?: string[];
  };
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ChatResponse {
  content: string;
  toolCalls?: ToolCall[];
  model: string;
  provider: string;
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * Capability metadata — used for display and ranking.
 * supportsTools + contextWindow >= 65536 = "top tier" agentic provider.
 */
export interface ProviderCapabilities {
  supportsTools: boolean;        // native function/tool calling
  contextWindow: number;         // max tokens (input + output)
  freeTier: boolean;             // genuinely free (no CC / credit)
  streamingSupport: boolean;     // server-sent events / streaming
  reliabilityScore: number;      // 0-100 subjective uptime/stability
  notes: string;                 // human-readable capability notes
}

export interface ProviderAdapter {
  readonly id: string;
  readonly name: string;
  readonly baseScore: number;        // 0-100 static quality rank
  readonly capabilities: ProviderCapabilities;

  isConfigured(): boolean;           // has required env var?
  isAvailable(): Promise<boolean>;   // live reachability check
  chat(
    messages: Message[],
    tools?: ToolDefinition[],
    signal?: AbortSignal
  ): Promise<ChatResponse>;
  chatStream(
    messages: Message[],
    tools?: ToolDefinition[],
    signal?: AbortSignal
  ): AsyncGenerator<string>;
}

export interface HopperState {
  cooldowns: Record<string, number>;   // epoch ms expiry per provider id
  latencies: Record<string, number[]>; // rolling last-5 response times ms
  hits: Record<string, number>;        // total successful calls
  errors: Record<string, number>;      // total errors
  lastUpdated: number;
}
