# Cloud Free Hopper

Drop-in multi-provider backend for `agentic-cli`.  
Replaces the hardcoded Gemini client with a **quality-first rotating pool** of free cloud AI providers.

## Provider Table

| ⭐ | Provider | Model | Context | Tools | Free | Reliability |
|----|----------|-------|---------|-------|------|-------------|
| ⭐ | Gemini 2.5 Flash | gemini-2.5-flash | 1M | ✅ native | ✅ no CC | 95 |
| ⭐ | OpenRouter (free) | deepseek-r1:free | 65k+ | ✅ OAI-compat | ✅ 28+ models | 88 |
| ⭐ | Groq (llama-4-scout) | llama-4-scout | 131k | ✅ OAI-compat | ✅ 14.4k/day | 90 |
| ⭐ | Cerebras | llama3.3-70b | 128k | ✅ OAI-compat | ✅ free tier | 85 |
| ⭐ | Together AI | llama-4-scout | 131k | ✅ OAI-compat | ✅ $100 credit | 82 |
| ⭐ | Fireworks AI | llama4-scout | 131k | ✅ OAI-compat | ✅ free tier | 80 |
|   | HuggingFace | Mistral-7B | 32k | ⚠️ limited | ✅ throttled | 60 |
|   | Cloudflare Workers AI | llama-3-8b | 32k | ⚠️ no | ✅ 10k/day | 70 |

⭐ = Top tier (tool use ✅ AND context ≥ 65k) — ranked first automatically.

## Setup — Add API Keys to `.env`

```bash
# Top tier (recommended — get all 6 for max redundancy)
GEMINI_API_KEY=          # https://aistudio.google.com  — free, no CC
OPENROUTER_API_KEY=      # https://openrouter.ai        — free account
GROQ_API_KEY=            # https://console.groq.com     — free, no CC
CEREBRAS_API_KEY=        # https://cloud.cerebras.ai    — free tier
TOGETHER_API_KEY=        # https://api.together.ai      — $100 free credit
FIREWORKS_API_KEY=       # https://fireworks.ai         — free tier

# Tier 2 fallbacks (optional)
HUGGINGFACE_API_KEY=     # https://huggingface.co/settings/tokens
CLOUDFLARE_API_KEY=      # https://dash.cloudflare.com
CLOUDFLARE_ACCOUNT_ID=   # Cloudflare dashboard → account ID
```

## Hopper Behavior

- **Quality-first**: `liveScore = baseScore + tierBonus(+20) - latencyPenalty - errorPenalty`
- **Top-tier bonus**: providers with tool use + ≥65k context get +20 points automatically
- **Auto-fallback on 429**: 5-minute cooldown → try next provider
- **Auto-fallback on error**: 1-minute cooldown → try next provider
- **Never halts**: always falls through to the next available provider
- **Live status log**: prints active provider to stderr on each request
- **State persisted**: `~/.config/agentic-cli/hopper.json`

## CLI Usage

```bash
# Check all provider status
agentic --hopper-status

# Force a specific provider
agentic --provider=groq
agentic --provider=gemini
agentic --provider=openrouter

# Normal use — hopper picks best available automatically
agentic
```

## Example `--hopper-status` Output

```
🔀 Cloud Hopper — Provider Status
──────────────────────────────────────────────────────────────────────────────────────────
   Provider                  Status            Score  Ctx     Tools  Free  Avg Lat   Hits / Err
──────────────────────────────────────────────────────────────────────────────────────────
⭐ Gemini 2.5 Flash          ready             115    1000k   yes    yes   820ms     42 / 0
⭐ OpenRouter (free)         ready             110    65k     yes    yes   1240ms    18 / 1
⭐ Groq (llama-4-scout)      cooling 287s       85    131k    yes    yes   --        5 / 2
⭐ Cerebras (llama3.3-70b)   ready             100    128k    yes    yes   --        0 / 0
⭐ Together AI               ready              95    131k    yes    yes   --        0 / 0
⭐ Fireworks AI              ready              90    131k    yes    yes   --        0 / 0
   HuggingFace Inference     no key             40    32k     no     yes   --        0 / 0
   Cloudflare Workers AI     no key             35    32k     no     yes   --        0 / 0
──────────────────────────────────────────────────────────────────────────────────────────
⭐ = top tier (tool use + 65k+ ctx)  🚫 = no API key  ❌ = cooling down
```

## Architecture

`HopperContentGenerator` implements the same interface as the existing `ContentGenerator`  
used by `client.ts` and `turn.ts` — **zero changes** to the agentic tool loop, MCP,  
memory, or context systems required.

## Local Gemma CPU Branch

See `feature/local-gemma-cpu` for the CPU-only local model backend  
targeting the i7-11700K with Ollama + Gemma 3 (4B/12B Q4).
