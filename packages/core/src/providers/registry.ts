/**
 * Provider registry.
 *
 * ALL providers are registered — nothing is excluded.
 * Providers with supportsTools=true AND contextWindow>=65536 receive a
 * +20 bonus in the hopper's live score so they naturally float to the top.
 * Providers missing those capabilities are still available as fallbacks
 * and are clearly labeled in --hopper-status output.
 *
 * Add new providers here; the hopper picks them up automatically.
 */

import type { ProviderAdapter } from './types.js';
import { GeminiAdapter }      from './adapters/gemini.js';
import { OpenRouterAdapter }  from './adapters/openrouter.js';
import { GroqAdapter }        from './adapters/groq.js';
import { CerebrasAdapter }    from './adapters/cerebras.js';
import { TogetherAdapter }    from './adapters/together.js';
import { FireworksAdapter }   from './adapters/fireworks.js';
import { HuggingFaceAdapter } from './adapters/huggingface.js';
import { CloudflareAdapter }  from './adapters/cloudflare.js';

export function buildRegistry(): ProviderAdapter[] {
  return [
    // ── Tier 1: tool use + 65k+ context ─────────────────────────────────
    new GeminiAdapter(),       // score 95 | 1M ctx  | tools ✅ | free ✅
    new OpenRouterAdapter(),   // score 90 | 65k+ctx | tools ✅ | free ✅
    new GroqAdapter(),         // score 85 | 131k ctx| tools ✅ | free ✅
    new CerebrasAdapter(),     // score 80 | 128k ctx| tools ✅ | free ✅
    new TogetherAdapter(),     // score 75 | 131k ctx| tools ✅ | $100 credit
    new FireworksAdapter(),    // score 70 | 131k ctx| tools ✅ | free ✅
    // ── Tier 2: available but lower context or no tools ─────────────────
    new HuggingFaceAdapter(),  // score 40 | varies  | tools ⚠️ | free ✅
    new CloudflareAdapter(),   // score 35 | 32k ctx | tools ⚠️ | free ✅
  ];
}

/** Tier check — used for display badge and score bonus */
export function isTopTier(p: ProviderAdapter): boolean {
  return p.capabilities.supportsTools && p.capabilities.contextWindow >= 65_536;
}
