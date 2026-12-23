/**
 * Configuracao do provedor de IA. A chave NUNCA vai para o navegador.
 * Ordem de prioridade: variaveis de ambiente > ~/.agent-office-3d/ai.json
 *
 *   AI_PROVIDER = gemini | openai | groq | openrouter | deepseek | ollama | lmstudio | custom
 *   AI_API_KEY  = sua chave
 *   AI_MODEL    = (opcional) nome do modelo
 *   AI_BASE_URL = (opcional / obrigatorio no "custom") URL base compativel com OpenAI
 */
import fs from 'node:fs';
import path from 'node:path';
import { PROVIDER_PRESETS, type LlmConfig } from './llm.ts';

export interface StoredAiConfig {
  provider: string;
  apiKey: string;
  model?: string;
  baseUrl?: string;
}

const FILE = 'ai.json';

export function readStored(dataDir: string): StoredAiConfig | null {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dataDir, FILE), 'utf8')) as Partial<StoredAiConfig>;
    if (typeof j.provider !== 'string') return null;
    return { provider: j.provider, apiKey: typeof j.apiKey === 'string' ? j.apiKey : '', model: j.model, baseUrl: j.baseUrl };
  } catch {
    return null;
  }
}

export function writeStored(dataDir: string, c: StoredAiConfig): void {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, FILE), JSON.stringify(c, null, 2) + '\n', { mode: 0o600 });
}

export function resolveLlm(dataDir: string, env: NodeJS.ProcessEnv = process.env): LlmConfig | null {
  const stored = readStored(dataDir);
  const provider = (env.AI_PROVIDER || stored?.provider || '').toLowerCase();
  if (!provider) return null;
  const preset = PROVIDER_PRESETS[provider] ?? PROVIDER_PRESETS.custom;
  const baseUrl = env.AI_BASE_URL || stored?.baseUrl || preset.baseUrl;
  const model = env.AI_MODEL || stored?.model || preset.model;
  const apiKey = env.AI_API_KEY || stored?.apiKey || '';
  const local = provider === 'ollama' || provider === 'lmstudio';
  if (!baseUrl || !model) return null;
  if (!apiKey && !local && !/^http:\/\/(127\.0\.0\.1|localhost)/.test(baseUrl)) return null;
  return { baseUrl, model, apiKey };
}

/** Versao segura para mostrar na tela: nunca devolve a chave. */
export function publicInfo(dataDir: string, env: NodeJS.ProcessEnv = process.env) {
  const cfg = resolveLlm(dataDir, env);
  const stored = readStored(dataDir);
  return {
    configured: cfg !== null,
    provider: (env.AI_PROVIDER || stored?.provider || '').toLowerCase() || null,
    model: cfg?.model ?? null,
    baseUrl: cfg?.baseUrl ?? null,
    presets: Object.entries(PROVIDER_PRESETS).map(([id, p]) => ({ id, label: p.label, model: p.model })),
  };
}
