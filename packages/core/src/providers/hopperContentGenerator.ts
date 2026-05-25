/**
 * HopperContentGenerator
 *
 * Drop-in replacement for the existing ContentGenerator interface.
 * Wires the CloudHopper into the agent turn loop (client.ts / turn.ts)
 * without touching any agentic tooling, MCP, memory, or context code.
 *
 * Activation:
 *   Set AGENTIC_PROVIDER=hopper in .env  OR  pass --provider=<id> CLI flag.
 *   The original geminiChat.ts path remains untouched as an alternative.
 *
 * CLI flags handled upstream (packages/cli/src/args.ts):
 *   --hopper-status          Print provider table and exit
 *   --provider=<id>          Force a specific provider (e.g. --provider=groq)
 */

import { CloudHopper } from './hopper.js';
import type { Message, ToolDefinition, ChatResponse } from './types.js';

export class HopperContentGenerator {
  private hopper: CloudHopper;

  constructor(forceProvider?: string) {
    this.hopper = new CloudHopper(forceProvider);
  }

  /** Primary entry — used by the agent turn loop */
  async generateContent(
    messages: Message[],
    tools?: ToolDefinition[],
    signal?: AbortSignal
  ): Promise<ChatResponse> {
    return this.hopper.chat(messages, tools, signal);
  }

  /** Streaming variant — yields text chunks for the CLI output renderer */
  async *generateContentStream(
    messages: Message[],
    tools?: ToolDefinition[],
    signal?: AbortSignal
  ): AsyncGenerator<string> {
    yield* this.hopper.chatStream(messages, tools, signal);
  }

  /** One-line summary of active provider for CLI header display */
  getActiveProvider(): string {
    return this.hopper.peek();
  }

  /** Full status table — called by --hopper-status flag */
  printStatus(): void {
    this.hopper.printStatus();
  }
}
