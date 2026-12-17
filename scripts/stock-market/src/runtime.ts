import { HistoricalData, REFERENCE_STOCKS } from './analysis/history';
import { evaluateStrategies, rankCandidates } from './analysis/strategies';
import { HistoryStore, planAcquisition } from './history-store';
import { MarketSnapshot, TornsyAdapter, TornsyError } from './tornsy';

type Analysis = ReturnType<typeof evaluateStrategies>;
export interface RuntimeState {
  snapshot?: MarketSnapshot; market: 'unavailable' | 'refreshing' | 'fresh' | 'stale' | 'source-failure';
  history: 'unavailable' | 'refreshing' | 'ready' | 'stale' | 'source-failure' | 'coordination-unavailable';
  assessedAt?: number; decisionBoundary?: number; coverage?: ReturnType<HistoricalData['marketCloseCoverage']>;
  analysis?: Analysis; rankings?: { dip7: ReturnType<typeof rankCandidates>; dip_flow: ReturnType<typeof rankCandidates>; range20: ReturnType<typeof rankCandidates> };
  error?: string;
}
type Locks = Pick<LockManager, 'request'>;
export function retryAfterSeconds(value: string | undefined, now: number): number {
  if (!value) return 60;
  if (/^\d+$/.test(value)) return Math.max(1, Number(value));
  const date = Date.parse(value); return Number.isFinite(date) ? Math.max(1, Math.ceil(date / 1000 - now)) : 60;
}

/** A single route lifecycle. Consumers may subscribe without mounting any UI. */
export class MarketRuntime {
  state: RuntimeState = { market: 'unavailable', history: 'unavailable' };
  private listeners = new Set<(state: RuntimeState) => void>();
  private generation = 0;
  private controller?: AbortController;
  private running = false;
  private timer?: ReturnType<typeof setTimeout>;
  private boundaryTimer?: ReturnType<typeof setTimeout>;
  private cycle?: Promise<void>;
  private acquisition?: Promise<void>;
  private cooldownUntil = 0;
  private forbidden = false;
  private recoveryUntil = 0;
  private waiters = new Set<() => void>();
  private revision = -1;
  private boundary = 0;
  constructor(private readonly adapter: TornsyAdapter, private readonly store: HistoryStore,
    private readonly locks: Locks | undefined, private readonly now: () => number) {}
  subscribe(listener: (state: RuntimeState) => void): () => void { this.listeners.add(listener); listener(this.state); return () => this.listeners.delete(listener); }
  private update(patch: Partial<RuntimeState>): void { this.state = { ...this.state, ...patch }; for (const listener of this.listeners) listener(this.state); }
  start(): void {
    if (this.running) return; this.running = true; this.controller = new AbortController(); const gen = ++this.generation;
    if (this.state.analysis && this.boundary !== this.now() - this.now() % 3600) this.update({ history: 'stale' });
    if (this.cycle) void this.cycle.finally(() => { if (this.alive(gen)) void this.refresh(gen); });
    this.armBoundary(gen); void this.run(gen);
  }
  private armBoundary(gen: number): void {
    if (!this.alive(gen)) return;
    const delay = (3600 - this.now() % 3600) * 1000;
    this.boundaryTimer = setTimeout(() => {
      if (!this.alive(gen)) return;
      if (this.state.analysis && this.boundary !== this.now() - this.now() % 3600) this.update({ history: 'stale' });
      this.armBoundary(gen);
    }, delay);
  }
  stop(): void { this.running = false; this.generation++; this.controller?.abort(); this.controller = undefined; if (this.timer !== undefined) clearTimeout(this.timer); if (this.boundaryTimer !== undefined) clearTimeout(this.boundaryTimer); this.timer = undefined; this.boundaryTimer = undefined; for (const cancel of this.waiters) cancel(); this.waiters.clear(); this.update({ market: this.state.snapshot ? 'stale' : 'unavailable', history: this.state.history === 'refreshing' ? 'unavailable' : this.state.history }); }
  private alive(gen: number): boolean { return this.running && this.generation === gen; }
  private async run(gen: number): Promise<void> {
    if (this.alive(gen)) this.timer = setTimeout(() => { void this.run(gen); }, 60000);
    await this.refresh(gen);
  }
  private evaluate(data: HistoricalData, revision: number, boundary: number): void {
    if (this.revision === revision && this.boundary === boundary) return;
    const analysis = evaluateStrategies(data, boundary);
    this.revision = revision; this.boundary = boundary;
    this.update({ assessedAt: this.now(), decisionBoundary: boundary, coverage: data.marketCloseCoverage(boundary), analysis,
      rankings: { dip7: rankCandidates(analysis.stocks, 'dip7'), dip_flow: rankCandidates(analysis.stocks, 'dip_flow'), range20: rankCandidates(analysis.stocks, 'range20') } });
  }
  private async failure(error: unknown): Promise<void> {
    if (error instanceof TornsyError && error.status === 403) { this.forbidden = true; this.cooldownUntil = Math.max(this.cooldownUntil, this.now() + 300); }
    if (error instanceof TornsyError && error.kind === 'rate-limit') this.cooldownUntil = Math.max(this.cooldownUntil, this.now() + retryAfterSeconds(error.retryAfter, this.now()));
    if (this.cooldownUntil > this.now()) { try { await this.store.blockUntil(this.cooldownUntil); } catch { /* lifecycle may already be closed */ } }
  }
  private async attempt<T>(gen: number, action: () => Promise<T>): Promise<T> {
    let last: unknown;
    for (let i = 0; i < 3 && this.alive(gen); i++) {
      this.cooldownUntil = Math.max(this.cooldownUntil, await this.store.blockedUntil());
      if (!this.alive(gen) || this.forbidden || this.now() < this.cooldownUntil) throw last ?? new Error('Source unavailable');
      try { return await action(); } catch (error) {
        last = error; await this.failure(error);
        if (!(error instanceof TornsyError) || error.kind === 'rate-limit' || error.status === 403 || (error.kind === 'http' && (error.status ?? 0) < 500) || error.kind === 'malformed-response') break;
        if (i < 2) await new Promise<void>(resolve => { const finish = () => { clearTimeout(timer); this.waiters.delete(finish); resolve(); }; const timer = setTimeout(finish, (i + 1) * 2000); this.waiters.add(finish); });
      }
    }
    throw last ?? new Error('Stopped');
  }
  async refresh(gen = this.generation): Promise<void> {
    if (!this.alive(gen) || this.cycle) return;
    const task = this.refreshOnce(gen); this.cycle = task;
    try { await task; } finally { if (this.cycle === task) this.cycle = undefined; }
  }
  private async refreshOnce(gen: number): Promise<void> {
    if (this.state.analysis && this.boundary !== this.now() - this.now() % 3600) this.update({ history: 'stale' });
    try { this.cooldownUntil = Math.max(this.cooldownUntil, await this.store.blockedUntil()); }
    catch (error) { if (this.alive(gen)) this.update({ market: 'unavailable', history: 'source-failure', error: String(error) }); return; }
    if (!this.alive(gen)) return;
    if (this.forbidden || this.now() < this.cooldownUntil) { this.update({ market: 'source-failure', history: this.state.analysis ? (this.boundary === this.now() - this.now() % 3600 ? this.state.history : 'stale') : 'unavailable', error: this.forbidden ? 'HTTP 403' : 'Rate limited' }); return; }
    this.update({ market: 'refreshing' });
    let snapshot: MarketSnapshot;
    try { snapshot = await this.attempt(gen, () => this.adapter.market(this.controller?.signal)); }
    catch (error) { if (this.alive(gen)) this.update({ market: 'source-failure', history: this.state.analysis ? (this.boundary === this.now() - this.now() % 3600 ? this.state.history : 'stale') : 'unavailable', error: String(error) }); return; }
    if (!this.alive(gen)) return;
    const now = this.now(), boundary = now - now % 3600;
    const fresh = snapshot.providerTimestamp <= now + 60 && snapshot.providerTimestamp >= now - 180;
    this.update({ snapshot, market: fresh ? 'fresh' : 'stale', error: undefined,
      ...(this.state.analysis && this.boundary !== boundary ? { history: 'stale' as const } : {}) });
    if (!fresh || snapshot.activeHour !== boundary || now < boundary + 60) { if (!this.state.analysis || this.boundary !== boundary) this.update({ history: this.state.analysis ? 'stale' : 'unavailable' }); return; }
    if (this.acquisition) return;
    const task = this.acquire(gen, snapshot, boundary); this.acquisition = task;
    void task.finally(() => {
      if (this.acquisition === task) this.acquisition = undefined;
      if (this.running && this.generation !== gen) void this.refresh();
    });
  }
  private async acquire(gen: number, snapshot: MarketSnapshot, boundary: number): Promise<void> {
    try {
      if (this.boundary === boundary && this.revision >= 0) {
        const [revision, reconciled] = await Promise.all([this.store.revision(), this.store.reconciled(boundary)]);
        if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary) return;
        if (this.locks && revision === this.revision && reconciled.size === REFERENCE_STOCKS.length) { this.update({ history: 'ready' }); return; }
      }
      const current = await this.store.loadSnapshot(); if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary) return;
      if (this.boundary !== boundary || this.revision !== current.revision) this.update({ history: 'refreshing' });
      this.evaluate(current.data, current.revision, boundary);
      if (this.now() < this.recoveryUntil) { this.update({ history: 'unavailable', error: 'Recovery deferred' }); return; }
      if (!this.locks) { this.update({ history: 'coordination-unavailable', error: 'Web Locks unavailable; historical acquisition disabled' }); return; }
      await this.locks.request('likidy-stock-history-acquisition', { ifAvailable: true, mode: 'exclusive' }, async lock => {
        if (!this.alive(gen)) return;
        if (!lock) { this.update({ history: 'refreshing' }); return; }
        this.cooldownUntil = Math.max(this.cooldownUntil, await this.store.blockedUntil());
        if (!this.alive(gen) || this.now() < this.cooldownUntil) { if (this.alive(gen)) this.update({ history: 'source-failure', error: 'Rate limited' }); return; }
        const existing = await this.store.loadSnapshot(); const reconciled = await this.store.reconciled(boundary);
        if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary) return;
        this.evaluate(existing.data, existing.revision, boundary);
        const plans = planAcquisition(existing.data, boundary, reconciled);
        if (!plans.length) { this.update({ history: 'ready' }); return; }
        this.update({ history: 'refreshing' });
        const symbols = REFERENCE_STOCKS.filter(s => plans.some(p => p.symbol === s));
        let cursor = 0, failed = false;
        const worker = async () => {
          while (this.alive(gen) && this.now() - this.now() % 3600 === boundary && !this.forbidden && this.now() >= this.cooldownUntil) {
            const symbol = symbols[cursor++]; if (!symbol) return;
            try {
              for (const range of plans.filter(p => p.symbol === symbol)) {
                const sequence = await this.store.reserveSequence(); if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary) return;
                const history = await this.attempt(gen, () => this.adapter.history({ ...range, snapshot }, this.controller?.signal));
                if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary || this.forbidden || this.now() < this.cooldownUntil) return;
                await this.store.commit(history, sequence); if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary) return;
              }
              if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary) return;
              await this.store.markIfComplete(symbol, boundary);
            } catch (error) { failed = true; await this.failure(error); }
          }
        };
        await Promise.all(Array.from({ length: Math.min(3, symbols.length) }, worker));
        if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary) return;
        const updated = await this.store.loadSnapshot(); if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary) return;
        this.evaluate(updated.data, updated.revision, boundary);
        const gaps = new Set(planAcquisition(updated.data, boundary, new Set(REFERENCE_STOCKS)).map(p => p.symbol));
        if (!this.alive(gen) || this.now() - this.now() % 3600 !== boundary) return;
        if (failed || gaps.size) this.recoveryUntil = this.now() + 300;
        this.update({ history: failed || this.forbidden || this.now() < this.cooldownUntil ? 'source-failure' : gaps.size ? 'unavailable' : 'ready', error: this.forbidden ? 'HTTP 403' : this.now() < this.cooldownUntil ? 'Rate limited' : failed ? 'Historical acquisition failed' : gaps.size ? 'Historical coverage incomplete' : undefined });
      });
    } catch (error) { if (this.alive(gen)) this.update({ history: 'source-failure', error: String(error) }); }
  }
}
