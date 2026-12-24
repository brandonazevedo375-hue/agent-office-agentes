/**
 * Trava diaria de tokens: soma o uso reportado pelo provedor de IA no dia
 * (fuso America/Sao_Paulo) e, ao bater o teto, o runtime nao inicia novos
 * ciclos/tarefas ate o dia seguinte. O acumulado fica num arquivo JSON no
 * diretorio de dados, para sobreviver a reinicios dentro do mesmo dia.
 * Teto: variavel de ambiente AI_DAILY_TOKEN_CAP (padrao 2_000_000).
 */
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_DAILY_TOKEN_CAP = 2_000_000;

/** Dia atual (YYYY-MM-DD) no fuso America/Sao_Paulo. */
export function dayKeySaoPaulo(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Le o teto da variavel de ambiente; valor invalido ou <= 0 usa o padrao. */
export function dailyTokenCapFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.AI_DAILY_TOKEN_CAP);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_DAILY_TOKEN_CAP;
}

export interface BudgetStatus {
  day: string;
  used: number;
  cap: number;
  exceeded: boolean;
}

export class DailyTokenBudget {
  private day: string;
  private usedTokens = 0;

  constructor(
    private readonly file: string | null,
    private readonly cap: number = dailyTokenCapFromEnv(),
    private readonly now: () => Date = () => new Date(),
  ) {
    this.day = dayKeySaoPaulo(this.now());
    if (this.file) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as { day?: string; used?: number };
        if (raw.day === this.day && typeof raw.used === 'number' && raw.used > 0) this.usedTokens = Math.floor(raw.used);
      } catch {
        // sem arquivo ainda: comeca do zero
      }
    }
  }

  /** Vira o dia: zera o acumulado quando a data (Sao Paulo) muda. */
  private syncDay(): void {
    const today = dayKeySaoPaulo(this.now());
    if (today !== this.day) {
      this.day = today;
      this.usedTokens = 0;
      this.persist();
    }
  }

  private persist(): void {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify({ day: this.day, used: this.usedTokens }), { mode: 0o600 });
    } catch {
      // a trava segue em memoria mesmo se o disco falhar
    }
  }

  /** Soma tokens reportados por uma resposta do provedor (0 quando nao ha usage). */
  add(tokens: number): void {
    this.syncDay();
    if (!Number.isFinite(tokens) || tokens <= 0) return;
    this.usedTokens += Math.floor(tokens);
    this.persist();
  }

  used(): number {
    this.syncDay();
    return this.usedTokens;
  }

  exceeded(): boolean {
    return this.used() >= this.cap;
  }

  status(): BudgetStatus {
    const used = this.used();
    return { day: this.day, used, cap: this.cap, exceeded: used >= this.cap };
  }
}
