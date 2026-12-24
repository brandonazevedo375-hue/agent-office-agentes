/**
 * Ferramentas reais dos agentes. Nada aqui e simulado: busca na web de verdade, leitura de paginas
 * de verdade, e um "quadro" (arquivos JSON no disco) onde os agentes registram leads, propostas e
 * relatorios. NENHUMA ferramenta envia mensagem para terceiros: tudo o que sai para clientes vira
 * RASCUNHO que voce aprova antes de enviar (veja "outbox").
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { LlmToolSpec } from './llm.ts';

export interface BoardItem {
  id: string;
  kind: 'lead' | 'proposal' | 'draft' | 'report' | 'task' | 'note';
  agentId: string;
  title: string;
  body: string;
  /** lead: nome/contato. draft: canal (whatsapp, instagram, email...). */
  meta?: Record<string, string>;
  status: 'new' | 'approved' | 'rejected' | 'sent' | 'done';
  createdAt: number;
}

/** Normaliza nome/cidade para comparacao: minusculas, sem acento, sem pontuacao, espacos simples. */
export function normalizePlace(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export class Board {
  private items: BoardItem[] = [];
  constructor(private readonly file: string) {
    try {
      this.items = JSON.parse(fs.readFileSync(file, 'utf8')) as BoardItem[];
    } catch {
      this.items = [];
    }
  }
  private save(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.items.slice(-2000), null, 2), { mode: 0o600 });
  }
  list(filter?: { kind?: string; agentId?: string }): BoardItem[] {
    return this.items.filter((i) => (!filter?.kind || i.kind === filter.kind) && (!filter?.agentId || i.agentId === filter.agentId));
  }
  add(item: Omit<BoardItem, 'id' | 'createdAt' | 'status'> & { status?: BoardItem['status'] }): BoardItem {
    const full: BoardItem = {
      status: 'new',
      ...item,
      title: item.title.slice(0, 200),
      body: item.body.slice(0, 8000),
      id: crypto.randomBytes(5).toString('hex'),
      createdAt: Date.now(),
    };
    this.items.push(full);
    this.save();
    return full;
  }
  /** Acha um lead ja salvo com o mesmo nome + cidade (comparacao normalizada). */
  findLead(name: string, city?: string): BoardItem | undefined {
    const key = `${normalizePlace(name)}|${normalizePlace(city ?? '')}`;
    return this.items.find((i) => i.kind === 'lead' && `${normalizePlace(i.title)}|${normalizePlace(i.meta?.city ?? '')}` === key);
  }
  setStatus(id: string, status: BoardItem['status']): BoardItem | undefined {
    const it = this.items.find((i) => i.id === id);
    if (it) {
      it.status = status;
      this.save();
    }
    return it;
  }
}

/* ------------------------------ web: busca e leitura ------------------------------ */

const UA = 'Mozilla/5.0 (compatible; AgentOffice/1.0)';

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Bloqueia enderecos internos (SSRF): o agente so le a internet publica. */
export function isPublicUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '[::1]' || h === '0.0.0.0') return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
  return true;
}

export async function webSearch(query: string, max = 8): Promise<string> {
  const q = query.slice(0, 200);
  const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
    headers: { 'user-agent': UA },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return `Busca falhou (HTTP ${res.status}).`;
  const html = await res.text();
  const out: string[] = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    let href = m[1];
    const uddg = /[?&]uddg=([^&]+)/.exec(href);
    if (uddg) href = decodeURIComponent(uddg[1]);
    out.push(`- ${stripHtml(m[2])}\n  ${href}\n  ${stripHtml(m[3])}`);
  }
  return out.length ? out.join('\n') : 'Nenhum resultado.';
}

export async function readPage(url: string, maxChars = 6000): Promise<string> {
  if (!isPublicUrl(url)) return 'Endereco bloqueado: so e permitido ler sites publicos da internet.';
  const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return `Nao consegui abrir (HTTP ${res.status}).`;
  if (!isPublicUrl(res.url)) return 'Redirecionamento bloqueado.';
  const type = res.headers.get('content-type') ?? '';
  if (!/text|json|xml/.test(type)) return 'Conteudo nao e texto.';
  return stripHtml(await res.text()).slice(0, maxChars);
}

/* ------------------------------ catalogo de ferramentas ------------------------------ */

export const TOOL_SPECS: Record<string, LlmToolSpec> = {
  web_search: {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Pesquisa na web (resultados reais). Use para achar empresas, vagas, concorrentes, precos e oportunidades.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
  },
  read_page: {
    type: 'function',
    function: {
      name: 'read_page',
      description: 'Le o texto de uma pagina publica da internet (site de empresa, perfil publico, pagina de vaga).',
      parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    },
  },
  save_lead: {
    type: 'function',
    function: {
      name: 'save_lead',
      description: 'Registra um potencial cliente no quadro. Inclua por que ele precisa do servico e como contatar.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          city: { type: 'string', description: 'cidade do negocio (usada para nao salvar o mesmo lead duas vezes)' },
          contact: { type: 'string', description: 'site, @instagram, telefone publico ou email publico' },
          need: { type: 'string', description: 'qual problema/servico ele precisa' },
          evidence: { type: 'string', description: 'o que voce viu que prova essa necessidade' },
        },
        required: ['name', 'need'],
      },
    },
  },
  save_draft: {
    type: 'function',
    function: {
      name: 'save_draft',
      description: 'Salva um RASCUNHO de mensagem/proposta/roteiro para o dono aprovar. Nunca envia nada sozinho.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          channel: { type: 'string', description: 'whatsapp, instagram, messenger, email, proposta, roteiro...' },
          to: { type: 'string', description: 'para quem (nome do lead)' },
          text: { type: 'string' },
        },
        required: ['title', 'text'],
      },
    },
  },
  save_report: {
    type: 'function',
    function: {
      name: 'save_report',
      description: 'Salva um relatorio curto do que foi feito e descoberto, para o dono ler.',
      parameters: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' } }, required: ['title', 'text'] },
    },
  },
  list_board: {
    type: 'function',
    function: {
      name: 'list_board',
      description: 'Lista itens ja salvos no quadro (leads, rascunhos, relatorios) para nao duplicar e para usar o trabalho dos colegas.',
      parameters: { type: 'object', properties: { kind: { type: 'string', enum: ['lead', 'draft', 'report', 'task', 'note', 'proposal'] } } },
    },
  },
  assign_task: {
    type: 'function',
    function: {
      name: 'assign_task',
      description: 'Pede uma tarefa para OUTRO agente (por id). Use para passar trabalho adiante em vez de fazer a funcao do colega.',
      parameters: { type: 'object', properties: { to: { type: 'string' }, task: { type: 'string' } }, required: ['to', 'task'] },
    },
  },
};

export interface ToolContext {
  agentId: string;
  board: Board;
  assign: (to: string, task: string, from: string) => boolean;
}

export async function runTool(name: string, rawArgs: string, ctx: ToolContext): Promise<string> {
  let a: Record<string, unknown> = {};
  try {
    a = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
  } catch {
    return 'Argumentos invalidos (JSON).';
  }
  const s = (k: string) => (typeof a[k] === 'string' ? (a[k] as string) : '');
  try {
    switch (name) {
      case 'web_search':
        return await webSearch(s('query'));
      case 'read_page':
        return await readPage(s('url'));
      case 'save_lead': {
        const name = s('name');
        const city = s('city');
        const dup = ctx.board.findLead(name, city);
        if (dup) {
          const dupCity = dup.meta?.city || city;
          return `Lead NAO salvo: ja registrado: ${dup.title}${dupCity ? ` (${dupCity})` : ''} — nao pesquise nem salve de novo esse negocio.`;
        }
        const it = ctx.board.add({
          kind: 'lead',
          agentId: ctx.agentId,
          title: name,
          body: `Necessidade: ${s('need')}\nEvidencia: ${s('evidence')}`,
          meta: { contact: s('contact'), ...(city ? { city } : {}) },
        });
        return `Lead salvo (id ${it.id}).`;
      }
      case 'save_draft': {
        const it = ctx.board.add({
          kind: 'draft',
          agentId: ctx.agentId,
          title: s('title'),
          body: s('text'),
          meta: { channel: s('channel'), to: s('to') },
        });
        return `Rascunho salvo para aprovacao do dono (id ${it.id}). Nada foi enviado.`;
      }
      case 'save_report': {
        const it = ctx.board.add({ kind: 'report', agentId: ctx.agentId, title: s('title'), body: s('text') });
        return `Relatorio salvo (id ${it.id}).`;
      }
      case 'list_board': {
        const items = ctx.board.list({ kind: s('kind') || undefined }).slice(-25);
        if (!items.length) return 'Quadro vazio.';
        return items.map((i) => `[${i.kind}/${i.id}/${i.agentId}] ${i.title}: ${i.body.slice(0, 160).replace(/\s+/g, ' ')}`).join('\n');
      }
      case 'assign_task':
        return ctx.assign(s('to'), s('task'), ctx.agentId) ? 'Tarefa entregue ao colega.' : 'Colega nao encontrado.';
      default:
        return 'Ferramenta desconhecida.';
    }
  } catch {
    return 'A ferramenta falhou. Tente de outro jeito.';
  }
}
