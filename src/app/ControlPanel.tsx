/**
 * Painel de controle dos agentes: Configuracao da IA, Agentes (ordens) e Quadro (leads/rascunhos).
 * Tudo em portugues. A chave de API e enviada ao servico local uma vez e nunca volta para a tela.
 */
import { useCallback, useEffect, useState } from 'react';
import { errText, officeApi, type AgentRow, type BoardRow, type OfficeInfo } from '../data/office.ts';
import { cx } from './ui.tsx';

type Tab = 'config' | 'agents' | 'board';

const KIND_LABEL: Record<string, string> = { lead: 'Lead', draft: 'Rascunho', report: 'Relatorio', proposal: 'Proposta', task: 'Tarefa', note: 'Nota' };
const STATUS_LABEL: Record<string, string> = { new: 'novo', approved: 'aprovado', rejected: 'rejeitado', sent: 'enviado', done: 'feito' };

function ago(ts?: number): string {
  if (!ts) return 'nunca';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'agora ha pouco';
  if (m < 60) return `ha ${m} min`;
  return `ha ${Math.round(m / 60)} h`;
}

export function ControlPanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('agents');
  const [info, setInfo] = useState<OfficeInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setInfo(await officeApi.info());
      setError(null);
    } catch (e) {
      setError(errText(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 4000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    if (info && !info.ai.configured) setTab((cur) => (cur === 'agents' ? 'config' : cur));
    // so na primeira carga
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.ai.configured]);

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch justify-end bg-black/50" role="dialog" aria-modal="true" aria-label="Painel dos agentes">
      <div className="flex h-full w-full max-w-[560px] flex-col border-l border-ink-700 bg-ink-900 shadow-2xl">
        <header className="flex items-center gap-3 border-b border-ink-700 px-4 py-3">
          <h2 className="flex-1 text-base font-semibold text-ink-100">Painel dos agentes</h2>
          <button type="button" onClick={onClose} className="rounded px-2 py-1 text-sm text-ink-300 hover:text-ink-100">
            Fechar
          </button>
        </header>

        <nav className="flex gap-1 border-b border-ink-700 px-3 pt-2" aria-label="Abas">
          {(
            [
              ['agents', 'Agentes'],
              ['board', `Quadro${info ? ` (${info.board.drafts} p/ aprovar)` : ''}`],
              ['config', 'Configuração'],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cx('rounded-t-md px-3 py-2 text-sm', tab === id ? 'bg-ink-800 text-ink-100' : 'text-ink-300 hover:text-ink-100')}
            >
              {label}
            </button>
          ))}
        </nav>

        {error && <p className="border-b border-state-error/40 bg-ink-950 px-4 py-2 text-xs text-state-error">{error}</p>}
        {info && !info.ai.configured && tab !== 'config' && (
          <p className="border-b border-state-waiting/40 bg-ink-950 px-4 py-2 text-xs text-state-waiting">
            Os agentes estão parados: falta a chave de IA. Abra a aba Configuração.
          </p>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {tab === 'config' && <ConfigTab info={info} onSaved={refresh} />}
          {tab === 'agents' && <AgentsTab info={info} onChanged={refresh} />}
          {tab === 'board' && <BoardTab />}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- configuracao ------------------------------- */

function ConfigTab({ info, onSaved }: { info: OfficeInfo | null; onSaved: () => void }) {
  const [provider, setProvider] = useState('gemini');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (info?.ai.provider) setProvider(info.ai.provider);
  }, [info?.ai.provider]);

  const preset = info?.ai.presets.find((p) => p.id === provider);
  const local = provider === 'ollama' || provider === 'lmstudio';

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await officeApi.saveConfig({ provider, apiKey: apiKey || undefined, model: model || undefined, baseUrl: baseUrl || undefined });
      setApiKey('');
      setMsg(r.usable ? { ok: true, text: 'Salvo. Os agentes já podem trabalhar.' } : { ok: false, text: 'Salvo, mas ainda falta a chave (ou a URL, no modo personalizado).' });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full rounded-md border border-ink-700 bg-ink-950 px-2.5 py-2 text-sm text-ink-100 placeholder:text-ink-400 focus:border-brand/70 focus:outline-none';
  return (
    <div className="space-y-4 text-sm text-ink-200">
      <p>
        Escolha qual IA vai ficar por trás dos agentes. Serve qualquer uma que tenha API compatível com o formato da OpenAI. A chave fica só no seu computador, dentro da pasta
        .agent-office-3d, e nunca aparece de volta nesta tela.
      </p>
      {info?.ai.configured && (
        <p className="rounded-md border border-brand/40 px-3 py-2 text-brand">
          Ativo agora: {info.ai.provider} · modelo {info.ai.model}
        </p>
      )}
      <label className="block">
        <span className="mb-1 block text-xs text-ink-300">Provedor</span>
        <select value={provider} onChange={(e) => setProvider(e.target.value)} className={field}>
          {(info?.ai.presets ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {!local && (
        <label className="block">
          <span className="mb-1 block text-xs text-ink-300">Chave de API</span>
          <input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="cole a chave aqui" className={field} />
          {provider === 'gemini' && <span className="mt-1 block text-xs text-ink-400">No Google AI Studio: botão "Get API key". Tem plano grátis.</span>}
        </label>
      )}
      <label className="block">
        <span className="mb-1 block text-xs text-ink-300">Modelo (opcional)</span>
        <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={preset?.model || 'nome do modelo'} className={field} />
      </label>
      {(provider === 'custom' || provider === 'ollama' || provider === 'lmstudio') && (
        <label className="block">
          <span className="mb-1 block text-xs text-ink-300">URL base {provider === 'custom' ? '(obrigatória)' : '(opcional)'}</span>
          <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://.../v1" className={field} />
        </label>
      )}
      <button type="button" disabled={busy} onClick={() => void save()} className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-ink-950 disabled:opacity-50">
        {busy ? 'Salvando...' : 'Salvar'}
      </button>
      {msg && <p className={msg.ok ? 'text-brand' : 'text-state-error'}>{msg.text}</p>}
    </div>
  );
}

/* --------------------------------- agentes ---------------------------------- */

function AgentsTab({ info, onChanged }: { info: OfficeInfo | null; onChanged: () => void }) {
  if (!info) return <p className="text-sm text-ink-400">Carregando...</p>;
  return (
    <ul className="space-y-3">
      {info.agents.map((a) => (
        <AgentCard key={a.id} a={a} ready={info.ai.configured} onChanged={onChanged} />
      ))}
    </ul>
  );
}

function AgentCard({ a, ready, onChanged }: { a: AgentRow; ready: boolean; onChanged: () => void }) {
  const [task, setTask] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      onChanged();
    } catch (e) {
      setMsg(errText(e));
    }
  };
  return (
    <li className="rounded-lg border border-ink-700 bg-ink-950 p-3">
      <div className="flex items-center gap-2">
        <span className={cx('size-2 rounded-full', a.busy ? 'animate-pulse bg-brand' : 'bg-ink-500')} aria-hidden="true" />
        <strong className="text-sm text-ink-100">{a.name}</strong>
        <span className="text-xs text-ink-300">{a.role}</span>
        <span className="ml-auto text-xs text-ink-400">{a.busy ? 'trabalhando' : `ocioso · ${ago(a.lastRun)}`}</span>
      </div>
      {a.lastSummary && <p className="mt-2 text-xs leading-snug text-ink-300">{a.lastSummary}</p>}
      {a.queued > 0 && <p className="mt-1 text-xs text-ink-400">{a.queued} na fila</p>}
      <div className="mt-2 flex gap-2">
        <input
          value={task}
          onChange={(e) => setTask(e.target.value.slice(0, 1500))}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="Peça algo a este agente..."
          className="min-w-0 flex-1 rounded-md border border-ink-700 bg-ink-900 px-2 py-1.5 text-sm text-ink-100 placeholder:text-ink-400 focus:border-brand/70 focus:outline-none"
        />
        <button
          type="button"
          disabled={!ready || !task.trim()}
          onClick={() =>
            void act(async () => {
              await officeApi.task(a.id, task.trim());
              setTask('');
            }, 'Pedido enviado.')
          }
          className="rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-ink-950 disabled:opacity-40"
        >
          Enviar
        </button>
        <button
          type="button"
          disabled={!ready || a.busy}
          onClick={() => void act(() => officeApi.run(a.id), 'Ciclo iniciado.')}
          className="rounded-md border border-ink-600 px-3 py-1.5 text-sm text-ink-100 hover:border-ink-400 disabled:opacity-40"
          title="Roda a missão padrão do agente agora"
        >
          Rodar agora
        </button>
      </div>
      {msg && <p className="mt-1.5 text-xs text-ink-300">{msg}</p>}
    </li>
  );
}

/* ---------------------------------- quadro ---------------------------------- */

function BoardTab() {
  const [items, setItems] = useState<BoardRow[] | null>(null);
  const [kind, setKind] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await officeApi.board(kind || undefined)).items);
    } catch {
      setItems([]);
    }
  }, [kind]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [load]);

  const setStatus = async (id: string, s: BoardRow['status']) => {
    await officeApi.setStatus(id, s).catch(() => undefined);
    void load();
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {[
          ['', 'Tudo'],
          ['lead', 'Leads'],
          ['draft', 'Rascunhos'],
          ['report', 'Relatórios'],
        ].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={cx('rounded-full border px-3 py-1 text-xs', kind === k ? 'border-brand text-brand' : 'border-ink-600 text-ink-300')}>
            {l}
          </button>
        ))}
      </div>
      {items === null && <p className="text-sm text-ink-400">Carregando...</p>}
      {items?.length === 0 && <p className="text-sm text-ink-400">Nada por aqui ainda. Quando os agentes trabalharem, os resultados aparecem neste quadro.</p>}
      <ul className="space-y-2">
        {items?.map((i) => (
          <li key={i.id} className="rounded-lg border border-ink-700 bg-ink-950 p-3">
            <button type="button" onClick={() => setOpen(open === i.id ? null : i.id)} className="flex w-full items-center gap-2 text-left">
              <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] tracking-wide text-ink-300 uppercase">{KIND_LABEL[i.kind] ?? i.kind}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-ink-100">{i.title}</span>
              <span className="text-[11px] text-ink-400">{STATUS_LABEL[i.status]}</span>
            </button>
            {open === i.id && (
              <div className="mt-2 text-sm text-ink-200">
                {i.meta && Object.entries(i.meta).some(([, v]) => v) && (
                  <p className="mb-1 text-xs text-ink-400">
                    {Object.entries(i.meta)
                      .filter(([, v]) => v)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(' · ')}
                  </p>
                )}
                <p className="whitespace-pre-wrap break-words">{i.body}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {i.kind === 'draft' && i.status === 'new' && (
                    <>
                      <button type="button" onClick={() => void setStatus(i.id, 'approved')} className="rounded-md bg-brand px-3 py-1 text-xs font-medium text-ink-950">
                        Aprovar
                      </button>
                      <button type="button" onClick={() => void setStatus(i.id, 'rejected')} className="rounded-md border border-ink-600 px-3 py-1 text-xs text-ink-100">
                        Rejeitar
                      </button>
                    </>
                  )}
                  {i.kind === 'draft' && i.status === 'approved' && (
                    <>
                      <button type="button" onClick={() => void navigator.clipboard?.writeText(i.body)} className="rounded-md border border-ink-600 px-3 py-1 text-xs text-ink-100">
                        Copiar texto
                      </button>
                      <button type="button" onClick={() => void setStatus(i.id, 'sent')} className="rounded-md border border-ink-600 px-3 py-1 text-xs text-ink-100">
                        Marcar como enviado
                      </button>
                    </>
                  )}
                  {i.kind === 'lead' && i.status === 'new' && (
                    <button type="button" onClick={() => void setStatus(i.id, 'done')} className="rounded-md border border-ink-600 px-3 py-1 text-xs text-ink-100">
                      Já trabalhei este lead
                    </button>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
