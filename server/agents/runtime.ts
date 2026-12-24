/**
 * Motor dos agentes: cada agente roda um ciclo "pensa -> usa ferramenta -> pensa" ate terminar.
 * Cada passo vira um evento REAL no OfficeEngine, entao o bonequinho muda de estado de verdade:
 *   ciclo comecou   -> prompt.submit  (trabalhando)
 *   usando ferramenta -> tool.start / tool.end
 *   terminou        -> turn.stop      (comemora e volta a ocioso)
 *   falhou de verdade -> turn.error   (so em falha real)
 */
import fs from 'node:fs';
import path from 'node:path';
import type { OfficeEngine } from '../../shared/engine.ts';
import type { NormalizedEvent, NormalizedEventKind } from '../../shared/protocol.ts';
import { chatCompletion, LlmError, type LlmConfig, type LlmMessage } from './llm.ts';
import { DailyTokenBudget, dailyTokenCapFromEnv, type BudgetStatus } from './budget.ts';
import { DEFAULT_ROSTER, systemPromptFor, type AgentDef } from './roster.ts';
import { Board, runTool, TOOL_SPECS } from './tools.ts';

const MAX_STEPS = 8;

export interface AgentRuntimeOptions {
  engine: OfficeEngine;
  dataDir: string;
  /** Le a config do provedor a cada uso (assim voce troca a chave sem reiniciar). */
  getLlm: () => LlmConfig | null;
  log?: (msg: string) => void;
}

interface AgentState {
  def: AgentDef;
  busy: boolean;
  queue: string[];
  timer?: ReturnType<typeof setInterval>;
  abort?: AbortController;
  lastRun?: number;
  lastSummary?: string;
}

export interface AgentStatus {
  id: string;
  key: string;
  name: string;
  role: string;
  busy: boolean;
  queued: number;
  lastRun?: number;
  lastSummary?: string;
}

/** Resumo honesto exibido quando a trava diaria de tokens esta ativa. */
const BUDGET_SUMMARY = 'Orcamento diario de tokens atingido (orcamento_diario): novos ciclos e tarefas pausados ate amanha.';

export class AgentRuntime {
  readonly board: Board;
  /** Trava diaria de tokens (env AI_DAILY_TOKEN_CAP, padrao 2 milhoes/dia). */
  readonly budget: DailyTokenBudget;
  private agents = new Map<string, AgentState>();
  private stopped = false;
  /**
   * Portao global de execucao: so UM agente trabalha por vez no escritorio
   * inteiro. Tarefa atribuida (assign_task), pedido direto e ciclo automatico
   * entram na mesma fila — assim, quando o Diretor distribui para varios
   * especialistas, eles trabalham em sequencia, sem rajada simultanea
   * (que estoura o limite de velocidade do provedor de IA).
   */
  private gateBusy = false;
  private gateWaiters: Array<() => void> = [];

  private async acquireGate(): Promise<void> {
    if (!this.gateBusy && this.gateWaiters.length === 0) {
      this.gateBusy = true;
      return;
    }
    await new Promise<void>((resolve) => this.gateWaiters.push(resolve));
  }

  private releaseGate(): void {
    const next = this.gateWaiters.shift();
    if (next) {
      // a vez passa direto para o proximo da fila (o portao continua ocupado)
      next();
    } else {
      this.gateBusy = false;
    }
  }

  constructor(private readonly opts: AgentRuntimeOptions) {
    this.board = new Board(path.join(opts.dataDir, 'board.json'));
    this.budget = new DailyTokenBudget(path.join(opts.dataDir, 'usage.json'), dailyTokenCapFromEnv());
    for (const def of this.loadRoster()) this.agents.set(def.id, { def, busy: false, queue: [] });
  }

  private loadRoster(): AgentDef[] {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(this.opts.dataDir, 'agents.json'), 'utf8')) as AgentDef[];
      const ok = raw.filter(
        (a) => a && typeof a.id === 'string' && /^[a-z0-9_-]{1,24}$/.test(a.id) && typeof a.name === 'string' && typeof a.mission === 'string' && Array.isArray(a.tools),
      );
      if (ok.length) return ok.slice(0, 24).map((a) => ({ ...a, everyMinutes: a.everyMinutes ?? 0, role: a.role ?? '' }));
    } catch {
      // usa o padrao
    }
    return DEFAULT_ROSTER;
  }

  sessionId(id: string): string {
    return `agent-${id}`;
  }

  /** Coloca os bonequinhos no escritorio (ociosos) e agenda os ciclos automaticos. */
  start(autoRun: boolean): void {
    for (const st of this.agents.values()) {
      this.emit(st.def, 'session.start', { reason: 'startup' });
      if (autoRun && st.def.everyMinutes > 0) {
        const ms = st.def.everyMinutes * 60_000;
        st.timer = setInterval(() => void this.run(st.def.id, st.def.mission), ms);
        st.timer.unref?.();
      }
    }
  }

  stop(): void {
    this.stopped = true;
    for (const st of this.agents.values()) {
      if (st.timer) clearInterval(st.timer);
      st.abort?.abort();
    }
  }

  status(): AgentStatus[] {
    return [...this.agents.values()].map((st) => ({
      id: st.def.id,
      key: `office:${this.sessionId(st.def.id)}`,
      name: st.def.name,
      role: st.def.role,
      busy: st.busy,
      queued: st.queue.length,
      lastRun: st.lastRun,
      lastSummary: st.lastSummary,
    }));
  }

  has(id: string): boolean {
    return this.agents.has(id);
  }

  /** Estado da trava diaria de tokens (dia, usado, teto, estourou?). */
  budgetStatus(): BudgetStatus {
    return this.budget.status();
  }

  /**
   * Entrega uma tarefa a um agente (de voce ou de outro agente).
   * A atribuicao coloca o agente para trabalhar o quanto antes (nao espera o
   * proximo ciclo automatico dele): se ele esta livre e ninguem esta rodando,
   * comeca na hora; senao, entra na fila e comeca assim que chegar a vez dele
   * (um agente por vez no escritorio — ver acquireGate).
   */
  assign(to: string, task: string, from: string): boolean {
    const st = this.agents.get(to);
    if (!st || to === from) return false;
    st.queue.push(`Tarefa pedida por ${from}: ${task.slice(0, 1500)}`);
    void this.drain(st);
    return true;
  }

  /** Voce pede algo direto a um agente. */
  command(id: string, task: string): boolean {
    const st = this.agents.get(id);
    if (!st) return false;
    st.queue.push(`Pedido do Brandon: ${task.slice(0, 1500)}`);
    void this.drain(st);
    return true;
  }

  /** Dispara o ciclo normal do agente agora. */
  runNow(id: string): boolean {
    const st = this.agents.get(id);
    if (!st) return false;
    st.queue.push(st.def.mission);
    void this.drain(st);
    return true;
  }

  private async drain(st: AgentState): Promise<void> {
    if (st.busy || this.stopped) return;
    if (this.budget.exceeded()) {
      // trava diaria: a tarefa fica na fila e o resumo diz o motivo de verdade
      st.lastSummary = BUDGET_SUMMARY;
      return;
    }
    const task = st.queue.shift();
    if (!task) return;
    await this.run(st.def.id, task);
    if (st.queue.length) void this.drain(st);
  }

  /** Conversa direta (sem ferramentas): voce pergunta, o agente responde com base no que ja fez. */
  async chat(id: string, message: string, history: { role: 'user' | 'agent'; text: string }[], signal?: AbortSignal): Promise<string> {
    const st = this.agents.get(id);
    const llm = this.opts.getLlm();
    if (!st) throw new LlmError('unknown_agent');
    if (!llm) throw new LlmError('provider_not_configured');
    const mine = this.board
      .list({ agentId: id })
      .slice(-12)
      .map((i) => `- [${i.kind}] ${i.title}`)
      .join('\n');
    const msgs: LlmMessage[] = [
      {
        role: 'system',
        content: `${systemPromptFor(st.def)}\nAgora voce esta CONVERSANDO com o Brandon (sem usar ferramentas). Responda em ate 120 palavras. Estado: ${st.busy ? 'trabalhando agora' : 'ocioso'}. Ultimo resumo: ${st.lastSummary ?? 'ainda nao rodou'}.\nSeus itens recentes no quadro:\n${mine || '(nenhum)'}`,
      },
      ...history.map((h): LlmMessage => ({ role: h.role === 'user' ? 'user' : 'assistant', content: h.text })),
      { role: 'user', content: message },
    ];
    const r = await chatCompletion(llm, msgs, undefined, signal);
    this.budget.add(r.usage ?? 0);
    return r.content.trim();
  }

  /* ----------------------------------------------------------------------- */

  private emit(def: AgentDef, kind: NormalizedEventKind, extra: Partial<NormalizedEvent> = {}): void {
    try {
      this.opts.engine.ingest({
        provider: 'office',
        kind,
        ts: Date.now(),
        sessionId: this.sessionId(def.id),
        projectName: 'Negócio',
        agentName: def.name,
        agentRole: def.role,
        model: this.opts.getLlm()?.model,
        ...extra,
      });
    } catch {
      // nunca derruba o agente por causa da UI
    }
  }

  private async run(id: string, task: string): Promise<void> {
    const st = this.agents.get(id);
    if (!st || this.stopped) return;
    if (st.busy) {
      st.queue.push(task);
      return;
    }
    const llm = this.opts.getLlm();
    if (!llm) {
      // sem chave configurada: o agente fica parado de verdade (nada de simular trabalho)
      st.lastSummary = 'Sem provedor de IA configurado. Coloque a chave em Configuracoes.';
      return;
    }
    if (this.budget.exceeded()) {
      // trava diaria de tokens: nao inicia ciclo novo ate o dia seguinte
      st.lastSummary = BUDGET_SUMMARY;
      return;
    }
    // Um agente por vez no escritorio inteiro: quem chega espera a sua vez.
    await this.acquireGate();
    if (this.stopped) {
      this.releaseGate();
      return;
    }
    st.busy = true;
    st.abort = new AbortController();
    const { def } = st;
    this.emit(def, 'prompt.submit', { detail: task.slice(0, 100) });
    const specs = def.tools.map((t) => TOOL_SPECS[t]).filter(Boolean);
    const msgs: LlmMessage[] = [
      { role: 'system', content: systemPromptFor(def) },
      { role: 'user', content: task },
    ];
    let summary = '';
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const reply = await chatCompletion(llm, msgs, specs, st.abort.signal);
        this.budget.add(reply.usage ?? 0);
        if (!reply.toolCalls.length) {
          summary = reply.content.trim();
          break;
        }
        msgs.push({ role: 'assistant', content: reply.content || null, tool_calls: reply.toolCalls });
        for (const call of reply.toolCalls) {
          const name = call.function.name;
          const allowed = def.tools.includes(name);
          const toolUseId = call.id || `${name}-${step}`;
          this.emit(def, 'tool.start', { toolName: name, toolUseId });
          const out = allowed
            ? await runTool(name, call.function.arguments, {
                agentId: def.id,
                board: this.board,
                assign: (to, t, from) => this.assign(to, t, from),
              })
            : 'Ferramenta fora da sua funcao.';
          this.emit(def, 'tool.end', { toolName: name, toolUseId });
          msgs.push({ role: 'tool', tool_call_id: call.id, name, content: out.slice(0, 6000) });
        }
        if (step === MAX_STEPS - 1) summary = 'Parei no limite de passos deste ciclo.';
      }
      st.lastSummary = summary || 'Ciclo concluido.';
      st.lastRun = Date.now();
      this.opts.log?.(`agente ${def.id}: ciclo concluido`);
      this.emit(def, 'turn.stop');
    } catch (err) {
      const kind = err instanceof LlmError ? err.message : 'agent_failed';
      st.lastSummary = `Falhou: ${kind}`;
      st.lastRun = Date.now();
      if (kind !== 'aborted') this.emit(def, 'turn.error', { errorKind: kind });
      else this.emit(def, 'turn.stop');
    } finally {
      st.busy = false;
      st.abort = undefined;
      this.releaseGate();
    }
  }
}
