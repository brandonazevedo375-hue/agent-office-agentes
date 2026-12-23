/** Cliente do painel: fala com /api/office/* no servico local. Nunca guarda a chave no navegador. */
import { CHAT_TOKEN_HEADER } from '../../shared/chat.ts';

export interface AiInfo {
  configured: boolean;
  provider: string | null;
  model: string | null;
  baseUrl: string | null;
  presets: { id: string; label: string; model: string }[];
}
export interface AgentRow {
  id: string;
  key: string;
  name: string;
  role: string;
  busy: boolean;
  queued: number;
  lastRun?: number;
  lastSummary?: string;
}
export interface OfficeInfo {
  ai: AiInfo;
  agents: AgentRow[];
  board: { total: number; leads: number; drafts: number; reports: number };
}
export interface BoardRow {
  id: string;
  kind: string;
  agentId: string;
  title: string;
  body: string;
  meta?: Record<string, string>;
  status: 'new' | 'approved' | 'rejected' | 'sent' | 'done';
  createdAt: number;
}

let tokenPromise: Promise<string | null> | null = null;
async function token(): Promise<string | null> {
  if (!tokenPromise) {
    tokenPromise = fetch('/api/chat', { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ enabled: boolean; token?: string }>)
      .then((i) => (i.enabled && i.token ? i.token : null))
      // Sem chat (ex.: modo remoto hospedado), o token vem no GET /api/office.
      .then((tk) =>
        tk ??
        fetch('/api/office', { cache: 'no-store' })
          .then((r) => r.json() as Promise<{ token?: string }>)
          .then((i) => i.token ?? null)
          .catch(() => null),
      )
      .catch(() => {
        tokenPromise = null;
        return null;
      });
  }
  return tokenPromise;
}

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const tk = await token();
  const res = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(tk ? { [CHAT_TOKEN_HEADER]: tk } : {}) },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) tokenPromise = null;
    throw new Error((data as { error?: string }).error ?? `http_${res.status}`);
  }
  return data;
}

export const officeApi = {
  info: () => call<OfficeInfo>('/api/office'),
  saveConfig: (b: { provider: string; apiKey?: string; model?: string; baseUrl?: string }) =>
    call<{ ok: boolean; usable: boolean; ai: AiInfo }>('/api/office/config', { method: 'POST', body: b }),
  run: (id: string) => call<{ ok: boolean }>(`/api/office/agents/${id}/run`, { method: 'POST', body: {} }),
  task: (id: string, task: string) => call<{ ok: boolean }>(`/api/office/agents/${id}/task`, { method: 'POST', body: { task } }),
  board: (kind?: string) => call<{ items: BoardRow[] }>(`/api/office/board${kind ? `?kind=${kind}` : ''}`),
  setStatus: (id: string, status: BoardRow['status']) => call<{ ok: boolean }>(`/api/office/board/${id}`, { method: 'POST', body: { status } }),
};

export const ERROR_TEXT: Record<string, string> = {
  provider_not_configured: 'Configure a chave de IA primeiro (aba Configuracao).',
  invalid_provider: 'Provedor invalido.',
  invalid_base_url: 'A URL base precisa comecar com http:// ou https://',
  unauthorized: 'Sem permissao. Recarregue a pagina.',
  forbidden: 'Sem permissao. Recarregue a pagina.',
};
export const errText = (e: unknown) => ERROR_TEXT[(e as Error).message] ?? 'Algo deu errado. Confira se o servico esta rodando.';
