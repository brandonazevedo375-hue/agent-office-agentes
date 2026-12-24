/**
 * Rotas /api/office/*: tudo protegido pelo mesmo token de chat (entregue a propria
 * pagina, mesma origem, no GET /api/office).
 *
 *   GET  /api/office                    estado: provedor configurado? agentes, contagem do quadro
 *   POST /api/office/config             salva provedor/chave/modelo  {provider, apiKey, model?, baseUrl?}
 *   POST /api/office/agents/:id/run     dispara o ciclo do agente agora
 *   POST /api/office/agents/:id/task    {task} pede algo ao agente
 *   POST /api/office/agents/:id/chat    {message, history?} conversa (NDJSON: um evento por linha)
 *   GET  /api/office/board?kind=        itens do quadro
 *   POST /api/office/board/:id          {status} aprova/rejeita/marca como enviado
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readBody } from '../core/body.ts';
import { publicInfo, readStored, resolveLlm, writeStored } from './config.ts';
import { PROVIDER_PRESETS } from './llm.ts';
import type { AgentRuntime } from './runtime.ts';
import type { BoardItem } from './tools.ts';

export interface OfficeRouteDeps {
  runtime: AgentRuntime;
  dataDir: string;
  /** Token da sessao: vai no GET /api/office para a pagina (mesma origem) usar nas chamadas seguintes. */
  token?: string;
  json: (res: ServerResponse, status: number, body: unknown) => void;
}

const MAX_BODY = 16 * 1024;
const STATUSES = new Set(['new', 'approved', 'rejected', 'sent', 'done']);

async function readJson(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  const b = await readBody(req, MAX_BODY);
  if (!b.ok) return null;
  try {
    const v = JSON.parse(b.body.toString('utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isJson(req: IncomingMessage): boolean {
  return String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() === 'application/json';
}

/** Retorna true se a rota era /api/office/* (ja respondida). */
export async function handleOffice(req: IncomingMessage, res: ServerResponse, pathname: string, deps: OfficeRouteDeps): Promise<boolean> {
  if (pathname !== '/api/office' && !pathname.startsWith('/api/office/')) return false;
  const { runtime, dataDir, json } = deps;
  const method = req.method ?? 'GET';

  if (pathname === '/api/office' && method === 'GET') {
    const board = runtime.board.list();
    json(res, 200, {
      ...(deps.token ? { token: deps.token } : {}),
      ai: publicInfo(dataDir),
      budget: runtime.budgetStatus(),
      agents: runtime.status(),
      board: {
        total: board.length,
        leads: board.filter((i) => i.kind === 'lead').length,
        drafts: board.filter((i) => i.kind === 'draft' && i.status === 'new').length,
        reports: board.filter((i) => i.kind === 'report').length,
      },
    });
    return true;
  }

  if (pathname === '/api/office/config' && method === 'POST') {
    if (!isJson(req)) return json(res, 415, { error: 'unsupported_media_type' }), true;
    const b = await readJson(req);
    if (!b) return json(res, 400, { error: 'invalid_payload' }), true;
    const provider = typeof b.provider === 'string' ? b.provider.toLowerCase() : '';
    if (!(provider in PROVIDER_PRESETS)) return json(res, 400, { error: 'invalid_provider' }), true;
    const prev = readStored(dataDir);
    const apiKey = typeof b.apiKey === 'string' && b.apiKey.trim() ? b.apiKey.trim().slice(0, 300) : prev?.apiKey ?? '';
    const baseUrl = typeof b.baseUrl === 'string' && b.baseUrl.trim() ? b.baseUrl.trim().slice(0, 300) : undefined;
    if (baseUrl && !/^https?:\/\//i.test(baseUrl)) return json(res, 400, { error: 'invalid_base_url' }), true;
    const model = typeof b.model === 'string' && b.model.trim() ? b.model.trim().slice(0, 120) : undefined;
    writeStored(dataDir, { provider, apiKey, model, baseUrl });
    json(res, 200, { ok: true, ai: publicInfo(dataDir), usable: resolveLlm(dataDir) !== null });
    return true;
  }

  const agentMatch = /^\/api\/office\/agents\/([a-z0-9_-]{1,24})\/(run|task|chat)$/.exec(pathname);
  if (agentMatch) {
    const [, id, action] = agentMatch;
    if (method !== 'POST') return json(res, 405, { error: 'method_not_allowed' }), true;
    if (!runtime.has(id)) return json(res, 404, { error: 'unknown_agent' }), true;
    if (action === 'run') {
      if (!resolveLlm(dataDir)) return json(res, 409, { error: 'provider_not_configured' }), true;
      runtime.runNow(id);
      return json(res, 202, { ok: true }), true;
    }
    if (!isJson(req)) return json(res, 415, { error: 'unsupported_media_type' }), true;
    const b = await readJson(req);
    if (!b) return json(res, 400, { error: 'invalid_payload' }), true;
    if (action === 'task') {
      const task = typeof b.task === 'string' ? b.task.trim().slice(0, 1500) : '';
      if (!task) return json(res, 400, { error: 'invalid_payload' }), true;
      if (!resolveLlm(dataDir)) return json(res, 409, { error: 'provider_not_configured' }), true;
      runtime.command(id, task);
      return json(res, 202, { ok: true }), true;
    }
    // chat
    const message = typeof b.message === 'string' ? b.message.trim().slice(0, 2000) : '';
    if (!message) return json(res, 400, { error: 'invalid_payload' }), true;
    const history: { role: 'user' | 'agent'; text: string }[] = [];
    if (Array.isArray(b.history)) {
      for (const h of b.history.slice(-8)) {
        const t = h as { role?: unknown; text?: unknown };
        if ((t.role === 'user' || t.role === 'agent') && typeof t.text === 'string') history.push({ role: t.role, text: t.text.slice(0, 2000) });
      }
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.flushHeaders();
    const ac = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) ac.abort();
    });
    const emit = (e: unknown) => {
      if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(e)}\n`);
    };
    emit({ type: 'start' });
    try {
      const text = await runtime.chat(id, message, history, ac.signal);
      emit({ type: 'done', text });
    } catch (err) {
      const msg = (err as Error).message;
      emit({ type: 'error', code: msg === 'provider_not_configured' ? 'provider_not_configured' : msg === 'bad_key' ? 'bad_key' : msg === 'timeout' ? 'timeout' : 'agent_failed' });
    } finally {
      if (!res.writableEnded) res.end();
    }
    return true;
  }

  if (pathname === '/api/office/board' && method === 'GET') {
    const kind = new URL(req.url ?? '/', 'http://x').searchParams.get('kind') || undefined;
    json(res, 200, { items: runtime.board.list({ kind }).slice(-200).reverse() });
    return true;
  }

  const boardMatch = /^\/api\/office\/board\/([a-f0-9]{4,16})$/.exec(pathname);
  if (boardMatch && method === 'POST') {
    if (!isJson(req)) return json(res, 415, { error: 'unsupported_media_type' }), true;
    const b = await readJson(req);
    const status = b && typeof b.status === 'string' ? b.status : '';
    if (!STATUSES.has(status)) return json(res, 400, { error: 'invalid_payload' }), true;
    const it = runtime.board.setStatus(boardMatch[1], status as BoardItem['status']);
    if (!it) return json(res, 404, { error: 'not_found' }), true;
    json(res, 200, { ok: true, item: it });
    return true;
  }

  json(res, 404, { error: 'not_found' });
  return true;
}
