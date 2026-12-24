import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfficeEngine, DEFAULT_ENGINE_OPTIONS } from '../shared/engine.ts';
import { Board, runTool, normalizePlace, type ToolContext } from '../server/agents/tools.ts';
import { DailyTokenBudget, dailyTokenCapFromEnv, dayKeySaoPaulo } from '../server/agents/budget.ts';
import { chatCompletion, type LlmConfig } from '../server/agents/llm.ts';
import { AgentRuntime } from '../server/agents/runtime.ts';

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-test-'));
}

function ctxFor(board: Board): ToolContext {
  return { agentId: 'cacador', board, assign: () => true };
}

describe('normalizePlace', () => {
  it('ignora caixa, acentos e pontuacao', () => {
    expect(normalizePlace('São Paulo!')).toBe('sao paulo');
    expect(normalizePlace('  Padaria   Pão-Dourado ')).toBe('padaria pao dourado');
    expect(normalizePlace('AÇAÍ & CIA.')).toBe('acai cia');
  });
});

describe('dedupe de leads (registro anti-repeticao)', () => {
  it('recusa o mesmo nome + cidade, mesmo com caixa/acento/pontuacao diferentes', async () => {
    const board = new Board(path.join(tmpDir(), 'board.json'));
    const ctx = ctxFor(board);
    const first = await runTool('save_lead', JSON.stringify({ name: 'Padaria Pão Dourado', city: 'São Paulo', need: 'sem site' }), ctx);
    expect(first).toContain('Lead salvo');
    const dup = await runTool('save_lead', JSON.stringify({ name: 'PADARIA pao dourado!', city: 'Sao Paulo', need: 'outra coisa' }), ctx);
    expect(dup).toContain('ja registrado');
    expect(dup).toContain('Padaria Pão Dourado');
    expect(dup).toContain('nao pesquise nem salve de novo');
    expect(board.list({ kind: 'lead' })).toHaveLength(1);
  });

  it('aceita o mesmo nome em cidade diferente', async () => {
    const board = new Board(path.join(tmpDir(), 'board.json'));
    const ctx = ctxFor(board);
    await runTool('save_lead', JSON.stringify({ name: 'Padaria Pão Dourado', city: 'São Paulo', need: 'sem site' }), ctx);
    const other = await runTool('save_lead', JSON.stringify({ name: 'Padaria Pão Dourado', city: 'Campinas', need: 'sem site' }), ctx);
    expect(other).toContain('Lead salvo');
    expect(board.list({ kind: 'lead' })).toHaveLength(2);
  });

  it('sem cidade informada, o mesmo nome tambem e recusado', async () => {
    const board = new Board(path.join(tmpDir(), 'board.json'));
    const ctx = ctxFor(board);
    await runTool('save_lead', JSON.stringify({ name: 'Mercado Bom Preço', need: 'sem site' }), ctx);
    const dup = await runTool('save_lead', JSON.stringify({ name: 'mercado bom preco', need: 'sem site' }), ctx);
    expect(dup).toContain('ja registrado');
    expect(board.list({ kind: 'lead' })).toHaveLength(1);
  });

  it('nao mexe em rascunhos nem relatorios com o mesmo titulo', async () => {
    const board = new Board(path.join(tmpDir(), 'board.json'));
    const ctx = ctxFor(board);
    await runTool('save_lead', JSON.stringify({ name: 'Loja X', city: 'Recife', need: 'sem site' }), ctx);
    const draft = await runTool('save_draft', JSON.stringify({ title: 'Loja X', text: 'abordagem' }), ctx);
    const report = await runTool('save_report', JSON.stringify({ title: 'Loja X', text: 'relato' }), ctx);
    expect(draft).toContain('Rascunho salvo');
    expect(report).toContain('Relatorio salvo');
    expect(board.list()).toHaveLength(3);
  });

  it('findLead acha pelo nome normalizado', () => {
    const board = new Board(path.join(tmpDir(), 'board.json'));
    board.add({ kind: 'lead', agentId: 'cacador', title: 'Açaí do Zé', body: 'x', meta: { city: 'Belém' } });
    expect(board.findLead('acai do ze', 'belem')?.title).toBe('Açaí do Zé');
    expect(board.findLead('acai do ze', 'manaus')).toBeUndefined();
  });
});

describe('DailyTokenBudget (trava diaria de tokens)', () => {
  it('soma o uso e estoura no teto', () => {
    const b = new DailyTokenBudget(null, 100);
    expect(b.exceeded()).toBe(false);
    b.add(60);
    expect(b.used()).toBe(60);
    expect(b.exceeded()).toBe(false);
    b.add(40);
    expect(b.exceeded()).toBe(true);
    expect(b.status()).toMatchObject({ used: 100, cap: 100, exceeded: true });
  });

  it('ignora uso zero ou invalido (provedor sem campo usage)', () => {
    const b = new DailyTokenBudget(null, 100);
    b.add(0);
    b.add(-5);
    b.add(Number.NaN);
    expect(b.used()).toBe(0);
    expect(b.exceeded()).toBe(false);
  });

  it('vira o dia no fuso de Sao Paulo e zera o acumulado', () => {
    let now = new Date('2026-06-15T15:00:00Z'); // 12:00 em Sao Paulo
    const b = new DailyTokenBudget(null, 100, () => now);
    b.add(100);
    expect(b.exceeded()).toBe(true);
    now = new Date(now.getTime() + 24 * 3600_000);
    expect(b.exceeded()).toBe(false);
    expect(b.used()).toBe(0);
  });

  it('persiste o acumulado do dia em arquivo', () => {
    const file = path.join(tmpDir(), 'usage.json');
    const a = new DailyTokenBudget(file, 1000);
    a.add(40);
    const b = new DailyTokenBudget(file, 1000);
    expect(b.used()).toBe(40);
  });

  it('dayKeySaoPaulo usa o calendario de Sao Paulo', () => {
    // 2026-01-01 01:30 UTC ainda e 2025-12-31 22:30 em Sao Paulo (UTC-3)
    expect(dayKeySaoPaulo(new Date('2026-01-01T01:30:00Z'))).toBe('2025-12-31');
    expect(dayKeySaoPaulo(new Date('2026-01-01T04:00:00Z'))).toBe('2026-01-01');
  });

  it('dailyTokenCapFromEnv: padrao 2 milhoes, valor valido vence, lixo volta ao padrao', () => {
    expect(dailyTokenCapFromEnv({})).toBe(2_000_000);
    expect(dailyTokenCapFromEnv({ AI_DAILY_TOKEN_CAP: '500' })).toBe(500);
    expect(dailyTokenCapFromEnv({ AI_DAILY_TOKEN_CAP: 'abc' })).toBe(2_000_000);
    expect(dailyTokenCapFromEnv({ AI_DAILY_TOKEN_CAP: '0' })).toBe(2_000_000);
    expect(dailyTokenCapFromEnv({ AI_DAILY_TOKEN_CAP: '-10' })).toBe(2_000_000);
  });
});

describe('chatCompletion: campo usage da resposta', () => {
  const cfg: LlmConfig = { baseUrl: 'https://provedor.test/v1', apiKey: 'k', model: 'm' };
  afterEach(() => vi.unstubAllGlobals());

  function stubFetch(payload: unknown): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => payload })),
    );
  }

  it('le total_tokens quando o provedor reporta', async () => {
    stubFetch({ choices: [{ message: { content: 'oi' } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } });
    const r = await chatCompletion(cfg, [{ role: 'user', content: 'oi' }]);
    expect(r.content).toBe('oi');
    expect(r.usage).toBe(15);
  });

  it('soma entrada + saida quando nao ha total_tokens', async () => {
    stubFetch({ choices: [{ message: { content: 'oi' } }], usage: { prompt_tokens: 7, completion_tokens: 3 } });
    const r = await chatCompletion(cfg, [{ role: 'user', content: 'oi' }]);
    expect(r.usage).toBe(10);
  });

  it('sem usage na resposta, usage fica undefined (quem chama conta 0)', async () => {
    stubFetch({ choices: [{ message: { content: 'oi' } }] });
    const r = await chatCompletion(cfg, [{ role: 'user', content: 'oi' }]);
    expect(r.usage).toBeUndefined();
  });
});

describe('AgentRuntime: trava diaria em acao', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.AI_DAILY_TOKEN_CAP;
  });

  it('com o teto estourado, nao inicia tarefa nova e o resumo diz orcamento_diario', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: 'resumo do ciclo' } }], usage: { total_tokens: 60 } }),
      })),
    );
    process.env.AI_DAILY_TOKEN_CAP = '50';
    const engine = new OfficeEngine(DEFAULT_ENGINE_OPTIONS, () => Date.now());
    const runtime = new AgentRuntime({
      engine,
      dataDir: tmpDir(),
      getLlm: () => ({ baseUrl: 'https://provedor.test/v1', apiKey: 'k', model: 'm' }),
    });

    // elenco completo, Tesoureiro por ultimo
    const st0 = runtime.status();
    expect(st0).toHaveLength(13);
    expect(st0[st0.length - 1].id).toBe('tesoureiro');

    runtime.runNow('cacador');
    await vi.waitFor(() => {
      expect(runtime.status().find((a) => a.id === 'cacador')?.lastSummary).toBe('resumo do ciclo');
    });
    expect(runtime.budgetStatus()).toMatchObject({ used: 60, cap: 50, exceeded: true });

    runtime.command('cacador', 'procure mais leads');
    await vi.waitFor(() => {
      expect(runtime.status().find((a) => a.id === 'cacador')?.lastSummary).toContain('orcamento_diario');
    });
    // a tarefa nao se perde: fica na fila para o dia seguinte
    expect(runtime.status().find((a) => a.id === 'cacador')?.queued).toBe(1);
    runtime.stop();
  });
});
