/**
 * CloudHopper — quality-first, never-halt provider selector.
 *
 * Ranking algorithm:
 *   liveScore = baseScore
 *             + (isTopTier ? 20 : 0)        <- capability bonus
 *             - latencyPenalty              <- 0/3/8/15 based on avg ms
 *             - errorPenalty                <- up to -25, 3pts per error
 *
 * Fallback behavior:
 *   - 429 / quota error  → 5 min cooldown, try next
 *   - Any other error    → 1 min cooldown, try next
 *   - All exhausted      → throw with helpful message (never silent hang)
 *
 * Force override: new CloudHopper('groq') bypasses scoring entirely.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';
import { buildRegistry, isTopTier } from './registry.js';
import type {
  ProviderAdapter,
  Message,
  ToolDefinition,
  ChatResponse,
  HopperState,
} from './types.js';

const STATE_DIR          = join(homedir(), '.config', 'agentic-cli');
const STATE_FILE         = join(STATE_DIR, 'hopper.json');
const RATE_COOLDOWN_MS   = 5 * 60 * 1000;  // 5 min on 429
const ERROR_COOLDOWN_MS  = 60 * 1000;       // 1 min on generic error
const LATENCY_WINDOW     = 5;

export class CloudHopper {
  private providers: ProviderAdapter[];
  private state: HopperState;

  constructor(private forceProvider?: string) {
    this.providers = buildRegistry();
    this.state     = this.loadState();
  }

  // ─── Public API ──────────────────────────────────────────────────────────

  async chat(
    messages: Message[],
    tools?: ToolDefinition[],
    signal?: AbortSignal
  ): Promise<ChatResponse> {
    const queue = this.rankedAvailable();
    if (queue.length === 0) this.throwNoProviders();

    for (const provider of queue) {
      try {
        const start    = Date.now();
        const response = await provider.chat(messages, tools, signal);
        this.recordSuccess(provider.id, Date.now() - start);
        this.logActive(provider, false);
        return response;
      } catch (err: unknown) {
        this.logError(provider, err);
        this.recordError(provider.id, err);
        // continue to next provider — never halt
      }
    }
    this.throwNoProviders();
  }

  async *chatStream(
    messages: Message[],
    tools?: ToolDefinition[],
    signal?: AbortSignal
  ): AsyncGenerator<string> {
    const queue = this.rankedAvailable();
    if (queue.length === 0) this.throwNoProviders();

    for (const provider of queue) {
      try {
        const start = Date.now();
        this.logActive(provider, true);
        for await (const chunk of provider.chatStream(messages, tools, signal)) {
          yield chunk;
        }
        this.recordSuccess(provider.id, Date.now() - start);
        return;
      } catch (err: unknown) {
        this.logError(provider, err);
        this.recordError(provider.id, err);
        // continue to next provider
      }
    }
    this.throwNoProviders();
  }

  peek(): string {
    const top = this.rankedAvailable()[0];
    if (!top) return 'No providers available';
    const tier = isTopTier(top) ? '⭐' : '  ';
    return `${tier} ${top.name}  [score: ${this.liveScore(top).toFixed(0)}  ctx: ${(top.capabilities.contextWindow / 1000).toFixed(0)}k  tools: ${top.capabilities.supportsTools ? 'yes' : 'no'}]`;
  }

  printStatus(): void {
    const now   = Date.now();
    const lines = [
      '',
      '🔀 Cloud Hopper — Provider Status',
      '─'.repeat(90),
      ' '.padEnd(3) + 'Provider'.padEnd(26) + 'Status'.padEnd(18) +
      'Score'.padEnd(7) + 'Ctx'.padEnd(8) + 'Tools'.padEnd(7) +
      'Free'.padEnd(6) + 'Avg Lat'.padEnd(10) + 'Hits / Err',
      '─'.repeat(90),
    ];

    const sorted = [...this.providers].sort(
      (a, b) => this.liveScore(b) - this.liveScore(a)
    );

    for (const p of sorted) {
      const cd        = this.state.cooldowns[p.id] ?? 0;
      const cooling   = cd > now;
      const noKey     = !p.isConfigured();
      const topTier   = isTopTier(p);
      const icon      = noKey ? '🚫' : cooling ? '❌' : topTier ? '⭐' : '✅';
      const stateStr  = noKey
        ? 'no key'
        : cooling
          ? `cooling ${Math.ceil((cd - now) / 1000)}s`
          : 'ready';
      const avg       = this.avgLatency(p.id);
      const hits      = this.state.hits[p.id]   ?? 0;
      const errs      = this.state.errors[p.id] ?? 0;
      const score     = this.liveScore(p).toFixed(0);
      const ctx       = (p.capabilities.contextWindow / 1000).toFixed(0) + 'k';
      const tools     = p.capabilities.supportsTools ? 'yes' : 'no';
      const free      = p.capabilities.freeTier ? 'yes' : 'no';
      const latStr    = avg ? avg + 'ms' : '--';

      lines.push(
        `${icon} ${p.name.padEnd(26)}` +
        `${stateStr.padEnd(18)}` +
        `${score.padStart(4).padEnd(7)}` +
        `${ctx.padEnd(8)}` +
        `${tools.padEnd(7)}` +
        `${free.padEnd(6)}` +
        `${latStr.padEnd(10)}` +
        `${hits} / ${errs}`
      );
    }

    lines.push('─'.repeat(90));
    lines.push('⭐ = top tier (tool use + 65k+ ctx)  🚫 = no API key  ❌ = cooling down');
    lines.push('');
    console.log(lines.join('\n'));
  }

  // ─── Private ─────────────────────────────────────────────────────────────

  private rankedAvailable(): ProviderAdapter[] {
    const now = Date.now();

    if (this.forceProvider) {
      const p = this.providers.find(x => x.id === this.forceProvider);
      if (!p) throw new Error(`[CloudHopper] Unknown provider id: "${this.forceProvider}". Valid: ${this.providers.map(x => x.id).join(', ')}`);
      if (!p.isConfigured()) throw new Error(`[CloudHopper] Provider "${this.forceProvider}" has no API key set.`);
      return [p];
    }

    return this.providers
      .filter(p => p.isConfigured())
      .filter(p => (this.state.cooldowns[p.id] ?? 0) < now)
      .sort((a, b) => this.liveScore(b) - this.liveScore(a));
  }

  private liveScore(p: ProviderAdapter): number {
    const base      = p.baseScore;
    const tierBonus = isTopTier(p) ? 20 : 0;
    const lat       = this.avgLatency(p.id);
    const errs      = this.state.errors[p.id] ?? 0;
    const latPen    = lat > 4000 ? 15 : lat > 2000 ? 8 : lat > 1000 ? 3 : 0;
    const errPen    = Math.min(25, errs * 3);
    return base + tierBonus - latPen - errPen;
  }

  private avgLatency(id: string): number {
    const lats = this.state.latencies[id] ?? [];
    return lats.length
      ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length)
      : 0;
  }

  private recordSuccess(id: string, ms: number): void {
    const lats = this.state.latencies[id] ?? [];
    this.state.latencies[id] = [...lats.slice(-(LATENCY_WINDOW - 1)), ms];
    this.state.hits[id] = (this.state.hits[id] ?? 0) + 1;
    this.saveState();
  }

  private recordError(id: string, err: unknown): void {
    this.state.errors[id] = (this.state.errors[id] ?? 0) + 1;
    const isRate = /429|rate.?limit|quota|too.many/i.test(
      String((err as { status?: number; message?: string })?.status ?? '') +
      String((err as { message?: string })?.message ?? '')
    );
    this.state.cooldowns[id] = Date.now() + (isRate ? RATE_COOLDOWN_MS : ERROR_COOLDOWN_MS);
    this.saveState();
  }

  private logActive(p: ProviderAdapter, streaming: boolean): void {
    const mode = streaming ? 'stream' : 'chat';
    const tier = isTopTier(p) ? '⭐' : '  ';
    process.stderr.write(`\r[hopper] ${tier} ${p.name} (${mode})\n`);
  }

  private logError(p: ProviderAdapter, err: unknown): void {
    const msg = (err as { message?: string })?.message ?? String(err);
    process.stderr.write(`[hopper] ⚠️  ${p.name} failed: ${msg.slice(0, 120)} — trying next...\n`);
  }

  private throwNoProviders(): never {
    const configured = this.providers.filter(p => p.isConfigured()).map(p => p.id);
    throw new Error(
      `[CloudHopper] No providers available.\n` +
      `Configured: ${configured.join(', ') || 'none'}\n` +
      `Add API keys to .env and run --hopper-status for details.`
    );
  }

  private loadState(): HopperState {
    try {
      if (existsSync(STATE_FILE))
        return JSON.parse(readFileSync(STATE_FILE, 'utf8')) as HopperState;
    } catch { /* ignore corrupt */ }
    return { cooldowns: {}, latencies: {}, hits: {}, errors: {}, lastUpdated: 0 };
  }

  private saveState(): void {
    mkdirSync(STATE_DIR, { recursive: true });
    this.state.lastUpdated = Date.now();
    writeFileSync(STATE_FILE, JSON.stringify(this.state, null, 2));
  }
}
