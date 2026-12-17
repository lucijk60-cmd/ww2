import { GoogleGenAI } from '@google/genai';
import type { ProviderStatus } from '../../src/types/openmanus.ts';
import { sanitizeErrorMessage } from '../security.ts';

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  if (!cachedGeminiClient || cachedKey !== apiKey) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }
  return cachedGeminiClient;
}

export function isGeminiConfigured(): boolean {
  const k = process.env.GEMINI_API_KEY?.trim();
  return Boolean(k && k !== 'MY_GEMINI_API_KEY');
}

export function getProviderRegistry(): ProviderStatus[] {
  const geminiReady = isGeminiConfigured();
  const groqReady = Boolean(process.env.GROQ_API_KEY?.trim());
  const openaiReady = Boolean(process.env.OPENAI_API_KEY?.trim());
  const ollamaReady = Boolean(process.env.OLLAMA_BASE_URL?.trim());

  return [
    {
      id: 'gemini',
      name: 'Google Gemini (Interactions API)',
      configured: geminiReady,
      envHint: 'GEMINI_API_KEY',
      status: geminiReady ? 'ready' : 'unconfigured',
      message: geminiReady
        ? 'Configured via server environment secret.'
        : 'Set GEMINI_API_KEY in server environment secrets.',
      models: [
        {
          id: 'gemini-4-hydrogen',
          label: 'Gemini 4 Hydrogen (Default)',
          tier: 'standard',
          supportsTools: true,
          supportsGrounding: true,
        },
        {
          id: 'gemini-3.5-flash-lite',
          label: 'Gemini 3.5 Flash Lite',
          tier: 'lite',
          supportsTools: true,
          supportsGrounding: true,
        },
        {
          id: 'gemini-4-neon',
          label: 'Gemini 4 Neon (Paid Tier)',
          tier: 'pro',
          supportsTools: true,
          supportsGrounding: true,
        },
        {
          id: 'gemini-4-carbon',
          label: 'Gemini 4 Carbon (Paid Tier)',
          tier: 'pro',
          supportsTools: true,
          supportsGrounding: true,
        },
      ],
    },
    {
      id: 'groq',
      name: 'Groq (OpenAI-Compatible)',
      configured: groqReady,
      envHint: 'GROQ_API_KEY',
      status: groqReady ? 'ready' : 'unconfigured',
      message: groqReady
        ? 'Configured via server GROQ_API_KEY.'
        : 'Optional adapter. Set GROQ_API_KEY in environment variables to enable.',
      models: [
        {
          id: 'llama-3.3-70b-versatile',
          label: 'Llama 3.3 70B Versatile',
          tier: 'standard',
          supportsTools: true,
          supportsGrounding: false,
        },
        {
          id: 'mixtral-8x7b-32768',
          label: 'Mixtral 8x7B',
          tier: 'lite',
          supportsTools: true,
          supportsGrounding: false,
        },
      ],
    },
    {
      id: 'openai',
      name: 'OpenAI-Compatible Endpoint',
      configured: openaiReady,
      envHint: 'OPENAI_API_KEY / OPENAI_BASE_URL',
      status: openaiReady ? 'ready' : 'unconfigured',
      message: openaiReady
        ? 'Configured via server OPENAI_API_KEY.'
        : 'Optional adapter. Set OPENAI_API_KEY (and optional OPENAI_BASE_URL) in environment variables.',
      models: [
        {
          id: 'gpt-4o-mini',
          label: 'GPT-4o Mini',
          tier: 'standard',
          supportsTools: true,
          supportsGrounding: false,
        },
        {
          id: 'gpt-4o',
          label: 'GPT-4o',
          tier: 'pro',
          supportsTools: true,
          supportsGrounding: false,
        },
      ],
    },
    {
      id: 'ollama',
      name: 'Ollama Local / Self-Hosted',
      configured: ollamaReady,
      envHint: 'OLLAMA_BASE_URL',
      status: ollamaReady ? 'ready' : 'unconfigured',
      message: ollamaReady
        ? `Configured endpoint: ${process.env.OLLAMA_BASE_URL}`
        : 'Optional adapter. Set OLLAMA_BASE_URL (e.g. http://localhost:11434) to enable.',
      models: [
        {
          id: 'qwen2.5-coder:14b',
          label: 'Qwen 2.5 Coder 14B',
          tier: 'standard',
          supportsTools: true,
          supportsGrounding: false,
        },
        {
          id: 'llama3.2',
          label: 'Llama 3.2',
          tier: 'lite',
          supportsTools: true,
          supportsGrounding: false,
        },
      ],
    },
  ];
}

export async function testProviderConnection(
  providerId: string,
  modelId: string
): Promise<{ ok: boolean; latencyMs: number; message: string; model: string }> {
  const start = Date.now();
  try {
    if (providerId === 'gemini') {
      const ai = getGeminiClient();
      const validModel = modelId || 'gemini-4-hydrogen';
      const interaction = await ai.interactions.create({
        model: validModel,
        input: 'Reply with exactly: OK',
        store: false,
        generation_config: { thinking_level: 'low' },
      });
      const latencyMs = Date.now() - start;
      const text = interaction.output_text?.trim() || 'OK';
      return {
        ok: true,
        latencyMs,
        model: validModel,
        message: `Connected to ${validModel} (${text.slice(0, 40)})`,
      };
    }

    if (providerId === 'groq') {
      const key = process.env.GROQ_API_KEY?.trim();
      if (!key) {
        return { ok: false, latencyMs: Date.now() - start, model: modelId, message: 'GROQ_API_KEY is not set on server.' };
      }
      const res = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return { ok: false, latencyMs, model: modelId, message: `Groq API returned HTTP ${res.status}` };
      }
      return { ok: true, latencyMs, model: modelId, message: 'Groq API reachable and authenticated.' };
    }

    if (providerId === 'openai') {
      const key = process.env.OPENAI_API_KEY?.trim();
      const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
      if (!key) {
        return { ok: false, latencyMs: Date.now() - start, model: modelId, message: 'OPENAI_API_KEY is not set on server.' };
      }
      const res = await fetch(`${baseUrl}/models`, {
        headers: { Authorization: `Bearer ${key}` },
      });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return { ok: false, latencyMs, model: modelId, message: `OpenAI-compatible endpoint returned HTTP ${res.status}` };
      }
      return { ok: true, latencyMs, model: modelId, message: 'OpenAI-compatible endpoint reachable.' };
    }

    if (providerId === 'ollama') {
      const baseUrl = process.env.OLLAMA_BASE_URL?.trim().replace(/\/+$/, '');
      if (!baseUrl) {
        return { ok: false, latencyMs: Date.now() - start, model: modelId, message: 'OLLAMA_BASE_URL is not set on server.' };
      }
      const res = await fetch(`${baseUrl}/api/tags`);
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return { ok: false, latencyMs, model: modelId, message: `Ollama endpoint returned HTTP ${res.status}` };
      }
      return { ok: true, latencyMs, model: modelId, message: 'Ollama endpoint reachable.' };
    }

    return { ok: false, latencyMs: Date.now() - start, model: modelId, message: `Unsupported provider: ${providerId}` };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      model: modelId,
      message: sanitizeErrorMessage(err),
    };
  }
}
