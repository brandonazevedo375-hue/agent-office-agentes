/**
 * Cliente de IA universal. Fala com qualquer provedor que exponha a API no formato
 * "chat completions" da OpenAI (Gemini, OpenAI, Groq, OpenRouter, Ollama, LM Studio, Together,
 * DeepSeek, Mistral...). A chave fica SOMENTE no servidor (config.json ou variavel de ambiente)
 * e nunca e enviada ao navegador.
 */

export interface LlmConfig {
  /** URL base, ex.: https://generativelanguage.googleapis.com/v1beta/openai */
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Segundos de espera maxima por resposta. */
  timeoutMs?: number;
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: LlmToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface LlmToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface LlmToolSpec {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface LlmReply {
  content: string;
  toolCalls: LlmToolCall[];
  /** Tokens totais reportados pelo provedor (campo usage), quando a resposta traz. */
  usage?: number;
}

/** Atalhos de provedores conhecidos (baseUrl + modelo padrao). */
export const PROVIDER_PRESETS: Record<string, { baseUrl: string; model: string; label: string }> = {
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'models/gemini-flash-lite-latest', label: 'Google Gemini (AI Studio)' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', label: 'OpenAI' },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', label: 'Groq' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct', label: 'OpenRouter' },
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', label: 'DeepSeek' },
  ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.1', label: 'Ollama (local)' },
  lmstudio: { baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model', label: 'LM Studio (local)' },
  custom: { baseUrl: '', model: '', label: 'Personalizado (qualquer API compativel)' },
};

export class LlmError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}${path}`;
}

/** Uma chamada ao modelo. Nunca registra chave nem conteudo em log. */
export async function chatCompletion(
  cfg: LlmConfig,
  messages: LlmMessage[],
  tools?: LlmToolSpec[],
  signal?: AbortSignal,
): Promise<LlmReply> {
  if (!cfg.baseUrl) throw new LlmError('provider_not_configured');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs ?? 90_000);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
    const body: Record<string, unknown> = { model: cfg.model, messages, temperature: 0.4 };
    if (tools && tools.length) {
      body.tools = tools;
      body.tool_choice = 'auto';
    }
    let res: Response;
    try {
      res = await fetch(joinUrl(cfg.baseUrl, '/chat/completions'), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw new LlmError(signal?.aborted ? 'aborted' : 'timeout');
      throw new LlmError('network');
    }
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) throw new LlmError('bad_key', res.status);
      if (res.status === 429) throw new LlmError('rate_limited', res.status);
      throw new LlmError('provider_error', res.status);
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string | null; tool_calls?: LlmToolCall[] } }[];
      usage?: { total_tokens?: number; prompt_tokens?: number; completion_tokens?: number };
    };
    const msg = json.choices?.[0]?.message;
    // Uso de tokens reportado pelo provedor (formato OpenAI): total, ou entrada+saida.
    // Sem o campo usage, fica undefined e quem chama conta 0.
    let usage: number | undefined;
    if (json.usage && typeof json.usage === 'object') {
      const u = json.usage;
      usage =
        typeof u.total_tokens === 'number'
          ? u.total_tokens
          : (typeof u.prompt_tokens === 'number' ? u.prompt_tokens : 0) + (typeof u.completion_tokens === 'number' ? u.completion_tokens : 0);
    }
    return { content: (msg?.content ?? '').toString(), toolCalls: Array.isArray(msg?.tool_calls) ? msg!.tool_calls! : [], ...(usage !== undefined ? { usage } : {}) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
