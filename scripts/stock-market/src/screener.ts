import { REFERENCE_STOCKS, ReferenceStockSymbol } from './analysis/history';
import type { FeatureAssessment, StockAssessment, Strategy, StrategyAssessment } from './analysis/strategies';
import type { RuntimeState } from './runtime';

type View = 'market' | Strategy;
const views: readonly { key: View; label: string }[] = [
  { key: 'market', label: 'Market' }, { key: 'dip7', label: '7-day dip' },
  { key: 'dip_flow', label: 'Dip + share growth' }, { key: 'range20', label: '30-day range' },
];
const css = `
.lsm-panel{box-sizing:border-box;width:100%;margin:0 0 8px;padding:8px;color:#f3e8ff;background:#160e23;border:1px solid #7e3cc1;border-radius:5px;font:12px Arial,sans-serif;line-height:1.4}
.lsm-panel *{box-sizing:border-box}.lsm-panel button,.lsm-panel summary{font:inherit;color:inherit}.lsm-panel button:focus-visible,.lsm-panel summary:focus-visible{outline:2px solid #bb86fc;outline-offset:2px}
.lsm-header{display:flex;align-items:center;justify-content:space-between;gap:8px}.lsm-header h2{color:#f3e8ff;font:bold 14px Arial,sans-serif;margin:0}.lsm-panel button{background:#392050;border:1px solid #75518f;border-radius:5px;padding:5px 8px;cursor:pointer}.lsm-panel button:hover{background:#6733a1}
.lsm-panel [hidden]{display:none!important}.lsm-status{color:#f3e8ff;margin:8px 0 4px;overflow-wrap:anywhere}.lsm-status p{margin:2px 0}.lsm-muted{color:#b8a7c9}.lsm-nav{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0}.lsm-nav button[aria-pressed=true]{background:#6733a1;border-color:#bb86fc}.lsm-hint{margin:5px 0;color:#b8a7c9}.lsm-list{border:1px solid #382346;border-radius:5px;overflow:hidden}.lsm-row{margin:0;border-bottom:1px solid #382346;background:#241531}.lsm-row:last-child{border-bottom:0}.lsm-row summary{display:grid;grid-template-columns:minmax(58px,1fr) minmax(75px,1fr) minmax(90px,1.3fr);gap:8px;align-items:center;padding:6px 8px;cursor:pointer;list-style:none}.lsm-row summary::-webkit-details-marker{display:none}.lsm-row summary:hover{background:#392050}.lsm-row summary::before{content:none}.lsm-symbol{font-weight:bold}.lsm-more{font-weight:normal;color:#b8a7c9;margin-left:6px}.lsm-price{text-align:right;font-variant-numeric:tabular-nums}.lsm-result{text-align:right;color:#f3e8ff}.lsm-details{padding:4px 8px 8px;border-top:1px solid #382346;overflow-wrap:anywhere}.lsm-details p{margin:3px 0}.lsm-empty{padding:9px;color:#b8a7c9}.lsm-panel ::selection{background:#6733a1;color:#f3e8ff}
.lsm-scroll-hint{display:none;color:#b8a7c9;margin:4px 0}.lsm-tablewrap{overflow-x:auto}.lsm-table{min-width:560px}.lsm-columns,.lsm-row summary{display:grid;grid-template-columns:42px minmax(100px,1.3fr) repeat(4,minmax(78px,1fr));gap:8px;align-items:center;padding:6px 8px}.lsm-columns{color:#b8a7c9;font-weight:bold}.lsm-columns span:not(:nth-child(2)),.lsm-num{text-align:right;font-variant-numeric:tabular-nums}.lsm-row summary{grid-template-columns:42px minmax(100px,1.3fr) repeat(4,minmax(78px,1fr))}.lsm-table[data-view=market] .lsm-rank,.lsm-table[data-view=dip7] .lsm-share,.lsm-table[data-view=dip7] .lsm-range,.lsm-table[data-view=dip_flow] .lsm-range,.lsm-table[data-view=range20] .lsm-share,.lsm-table[data-view=range20] .lsm-return{display:none}.lsm-table[data-view=market] .lsm-columns,.lsm-table[data-view=market] .lsm-row summary{grid-template-columns:minmax(100px,1.3fr) repeat(4,minmax(78px,1fr))}.lsm-table[data-view=dip7] .lsm-columns,.lsm-table[data-view=dip7] .lsm-row summary,.lsm-table[data-view=range20] .lsm-columns,.lsm-table[data-view=range20] .lsm-row summary{grid-template-columns:42px minmax(100px,1.3fr) repeat(2,minmax(78px,1fr))}.lsm-table[data-view=dip_flow] .lsm-columns,.lsm-table[data-view=dip_flow] .lsm-row summary{grid-template-columns:42px minmax(100px,1.3fr) repeat(3,minmax(78px,1fr))}.lsm-warning{color:#fbbf24;font-weight:bold;margin:5px 0}.lsm-diagnostics{margin:5px 0;color:#b8a7c9}.lsm-details h3{font:bold 12px Arial,sans-serif;margin:8px 0 3px;color:#f3e8ff}@media(max-width:600px){.lsm-scroll-hint{display:block}.lsm-table{min-width:510px}.lsm-table[data-view=dip7],.lsm-table[data-view=dip_flow],.lsm-table[data-view=range20]{min-width:300px}.lsm-table[data-view=dip7] .lsm-columns,.lsm-table[data-view=dip7] .lsm-row summary,.lsm-table[data-view=range20] .lsm-columns,.lsm-table[data-view=range20] .lsm-row summary{grid-template-columns:30px minmax(65px,1fr) repeat(2,minmax(65px,1fr))}.lsm-table[data-view=dip_flow] .lsm-columns,.lsm-table[data-view=dip_flow] .lsm-row summary{grid-template-columns:25px minmax(58px,1fr) repeat(3,minmax(54px,1fr))}.lsm-columns span{overflow-wrap:anywhere}}@media(max-width:450px){.lsm-nav button{flex:1 1 44%}}
`;
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node;
}
function stamp(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return 'Unavailable';
  const date = new Date(seconds * 1000); return Number.isNaN(date.getTime()) ? 'Unavailable' : date.toISOString().replace('T', ' ').replace('.000Z', ' UTC');
}
function issue(reason: string): string {
  return ({ 'missing-row': 'hour missing', 'missing-value': 'value missing', 'invalid-value': 'invalid value', 'ambiguous-duplicate': 'conflicting values', 'hour-not-completed': 'hour not complete' } as Record<string, string>)[reason] ?? 'data unavailable';
}
function percent(value: number, threshold: number): string {
  const n = value * 100, text = n.toFixed(2);
  const sign = Number(text) === threshold && n !== threshold ? (n < threshold ? '< ' : '> ') : '';
  return sign + text + '%';
}
function feature(item: FeatureAssessment | undefined, threshold: number): string {
  if (!item) return 'Unavailable';
  if (item.status === 'available') return percent(item.value, threshold);
  if (item.reason === 'incomplete-coverage') return `Unavailable: ${item.gap.symbol} ${stamp(item.gap.hour)} (${issue(item.gap.issue.reason)})`;
  return item.reason === 'zero-range' ? 'Unavailable: zero price range' : 'Unavailable: calculation could not be completed';
}
function outcome(result: StrategyAssessment | undefined): string {
  if (!result) return 'Unavailable';
  if (result.status === 'eligible') return 'Qualified at assessment';
  if (result.status === 'unavailable') return `Unavailable: ${result.feature === 'sevenDayReturn' ? '7-day return' : result.feature === 'shareGrowth24h' ? 'share growth' : 'range position'}`;
  return ({ 'insufficient-dip': 'Does not qualify: dip above -1%', 'insufficient-share-growth': 'Does not qualify: share growth below 1%', 'above-range-limit': 'Does not qualify: range position above 20%' })[result.reason];
}
interface Row { element: HTMLDetailsElement; price: HTMLElement; rank: HTMLElement; dip: HTMLElement; share: HTMLElement; range: HTMLElement; details: HTMLElement; }

export class ScreenerPanel {
  readonly element = element('section', 'lsm-panel');
  private content = element('div');
  private marketStatus = element('p');
  private historyStatus = element('p');
  private timeStatus = element('p', 'lsm-muted');
  private coverage = element('p', 'lsm-muted');
  private nav = element('nav', 'lsm-nav');
  private list = element('div', 'lsm-list');
  private table = element('div', 'lsm-table');
  private warning = element('p', 'lsm-warning');
  private scrollHint = element('p', 'lsm-scroll-hint', 'Scroll sideways to see all columns.');
  private empty = element('p', 'lsm-empty');
  private availability = element('p', 'lsm-muted');
  private rows = new Map<ReferenceStockSymbol, Row>();
  private controls = new Map<View, HTMLButtonElement>();
  private view: View = 'market';
  private lastAnalysis?: RuntimeState['analysis'];
  private lastRankings?: RuntimeState['rankings'];
  private state: RuntimeState = { market: 'unavailable', history: 'unavailable' };
  private toggle = element('button', '', 'Hide screener');

  constructor() {
    this.element.setAttribute('aria-label', 'Stock market opportunity screener');
    const style = element('style'); style.textContent = css;
    const header = element('header', 'lsm-header'); const title = element('h2', '', 'Opportunity screener');
    this.content.id = 'lsm-screener-content'; this.toggle.type = 'button'; this.toggle.setAttribute('aria-expanded', 'true'); this.toggle.setAttribute('aria-controls', this.content.id);
    this.toggle.addEventListener('click', () => { const open = this.content.hidden; this.content.hidden = !open; this.toggle.textContent = open ? 'Hide screener' : 'Show screener'; this.toggle.setAttribute('aria-expanded', String(open)); });
    header.append(title, this.toggle);
    const status = element('div', 'lsm-status'); status.setAttribute('role', 'status'); status.append(this.marketStatus, this.historyStatus);
    const diagnostics = element('details', 'lsm-diagnostics'); diagnostics.append(element('summary', '', 'Data details'), this.timeStatus, this.coverage);
    const tablewrap = element('div', 'lsm-tablewrap'); tablewrap.setAttribute('role', 'region'); tablewrap.setAttribute('aria-label', 'Stock results; scroll horizontally if needed'); tablewrap.tabIndex = 0;
    const headings = element('div', 'lsm-columns');
    for (const [name, cls] of [['Rank','lsm-rank'],['Stock',''],['Price ($)',''],['7-day return (%)','lsm-return'],['24-hour share growth (%)','lsm-share'],['30-day range position (%)','lsm-range']]) headings.append(element('span', cls, name));
    this.table.append(headings, this.list); tablewrap.append(this.table);
    this.nav.setAttribute('aria-label', 'Choose a market view');
    for (const { key, label } of views) {
      const button = element('button', '', label); button.type = 'button'; button.setAttribute('aria-pressed', String(key === this.view));
      button.addEventListener('click', () => { if (this.view === key) return; this.view = key; this.renderView(); }); this.controls.set(key, button); this.nav.append(button);
    }
    this.empty.hidden = true;
    for (const symbol of REFERENCE_STOCKS) {
      const row = element('details', 'lsm-row'); const summary = element('summary');
      const label = element('span', 'lsm-symbol', symbol); label.append(element('span', 'lsm-more', 'Details'));
      const rank = element('span', 'lsm-rank lsm-num'); const price = element('span', 'lsm-price', 'Unavailable');
      const dip = element('span', 'lsm-return lsm-num'); const share = element('span', 'lsm-share lsm-num'); const range = element('span', 'lsm-range lsm-num');
      summary.append(rank, label, price, dip, share, range); const details = element('div', 'lsm-details');
      row.append(summary, details); this.rows.set(symbol, { element: row, price, rank, dip, share, range, details }); this.list.append(row);
    }
    this.warning.setAttribute('role', 'status');
    this.content.append(status, this.warning, this.nav, this.availability, diagnostics, element('p', 'lsm-hint', 'Prices are observations, not guaranteed trade prices. Results are not trade recommendations.'), this.empty, this.scrollHint, tablewrap);
    this.element.append(style, header, this.content);
    for (const row of this.rows.values()) this.updateDetails(row);
    this.renderView(); this.update(this.state);
  }
  placeBefore(root: Element): void {
    if (this.element.parentElement !== root.parentElement || this.element.nextElementSibling !== root) root.parentElement?.insertBefore(this.element, root);
  }
  destroy(): void { this.element.remove(); }
  showError(message: string): void { this.update({ ...this.state, market: 'unavailable', history: 'source-failure', error: message }); }
  update(state: RuntimeState): void {
    this.state = state;
    const old = !!state.analysis && state.history !== 'ready';
    this.warning.hidden = !old; this.warning.textContent = old ? 'Previous results: history may be out of date. Do not treat these as current qualifications.' : '';
    this.marketStatus.textContent = `Quotes: ${state.market.replace(/-/g, ' ')}${state.market === 'source-failure' ? '. Could not refresh prices; try again later.' : ''}`;
    const historyError = state.error === 'IndexedDB unavailable' ? 'Browser storage is unavailable.' : state.error === 'Tampermonkey transport unavailable' ? 'The userscript manager cannot make requests.' : state.error === 'HTTP 403' ? 'Tornsy denied access. Reload the page to try again.' : 'Could not refresh history; try again later.';
    this.historyStatus.textContent = `History: ${state.history.replace(/-/g, ' ')}${state.history === 'source-failure' ? '. ' + historyError : state.history === 'coordination-unavailable' ? '. History updates require browser lock support.' : ''}`;
    this.timeStatus.textContent = `Tornsy prices observed: ${stamp(state.snapshot?.providerTimestamp)} | Received: ${stamp(state.snapshot?.retrievedAt)} | Historical input boundary: ${stamp(state.decisionBoundary)} | Assessed: ${stamp(state.assessedAt)}`;
    const gap = state.coverage;
    this.coverage.textContent = gap?.status === 'available' ? `7-day dip history: 169 completed hourly closes available; 30-day range and share growth are stock-specific.` : gap?.status === 'unavailable' ? `7-day dip history unavailable: ${gap.symbol}, ${stamp(gap.hour)} (${issue(gap.issue.reason)}). Range and share coverage are stock-specific.` : 'Historical coverage unavailable.';
    const quotes = new Map<string, { value: unknown; count: number }>();
    for (const q of state.snapshot?.quotes ?? []) { const prev = quotes.get(q.symbol); quotes.set(q.symbol, { value: q.price, count: (prev?.count ?? 0) + 1 }); }
    for (const [symbol, row] of this.rows) { const quote = quotes.get(symbol); const p = quote?.value; const text = quote && quote.count > 1 ? 'Ambiguous' : typeof p === 'number' && Number.isFinite(p) && p > 0 ? `$${p.toFixed(2)}` : 'Unavailable'; if (row.price.textContent !== text) row.price.textContent = text; }
    this.updateAccessibleNames();
    if (this.lastAnalysis !== state.analysis || this.lastRankings !== state.rankings) {
      this.lastAnalysis = state.analysis; this.lastRankings = state.rankings;
      const stocks = new Map(state.analysis?.stocks.map(stock => [stock.symbol, stock]) ?? []);
      for (const [symbol, row] of this.rows) this.updateDetails(row, stocks.get(symbol));
      this.renderView();
    }
  }
  private updateAccessibleNames(): void {
    for (const [symbol, row] of this.rows) {
      const parts = [`Stock: ${symbol}`, `Price: ${row.price.textContent}`];
      if (this.view !== 'market') parts.unshift(`Rank: ${row.rank.textContent}`);
      if (this.view !== 'range20') parts.push(`7-day return: ${row.dip.textContent}`);
      if (this.view === 'market' || this.view === 'dip_flow') parts.push(`24-hour share growth: ${row.share.textContent}`);
      if (this.view === 'market' || this.view === 'range20') parts.push(`30-day range position: ${row.range.textContent}`);
      row.element.querySelector('summary')?.setAttribute('aria-label', parts.join(', '));
    }
  }
  private updateDetails(row: Row, stock?: StockAssessment): void {
    const lines = stock ? [
      `7-day return: ${feature(stock.features.sevenDayReturn, -1)} (qualifies at -1% or lower)`,
      `24-hour outstanding-share growth: ${feature(stock.features.shareGrowth24h, 1)} (qualifies at 1% or higher; not traded volume)`,
      `30-day close range position: ${feature(stock.features.rangePosition, 20)} (qualifies at 20% or lower)`,
      'Coverage: dip needs 169 market closes; share growth needs 25 share observations; range needs 720 stock closes. Displayed values are rounded; decisions use full precision.',
      `7-day dip: ${outcome(stock.strategies.dip7)}`,
      `Dip + share growth: ${outcome(stock.strategies.dip_flow)}`,
      `30-day range: ${outcome(stock.strategies.range20)}`,
    ] : ['Historical analysis unavailable.'];
    const nodes = lines.map((line, i) => { const p = element('p', '', line); if (i === 0 || i === 4) { const wrap = element('div'); wrap.append(element('h3', '', i === 0 ? 'Measures and coverage' : 'Strategy results'), p); return wrap; } return p; });
    row.details.replaceChildren(...nodes);
  }
  private renderView(): void {
    const stocks = new Map(this.state.analysis?.stocks.map(stock => [stock.symbol, stock]) ?? []);
    this.table.dataset.view = this.view; this.scrollHint.hidden = this.view !== 'market';
    for (const { key, label } of views) {
      const button = this.controls.get(key)!; button.setAttribute('aria-pressed', String(key === this.view));
      const count = key === 'market' ? REFERENCE_STOCKS.length : this.state.rankings?.[key].length;
      button.textContent = `${label} (${count === undefined ? '—' : count})`;
    }
    const unavailableCount = this.view === 'market' ? 0 : this.state.analysis?.stocks.filter(stock => stock.strategies[this.view as Strategy].status === 'unavailable').length;
    this.availability.textContent = this.view === 'market' || unavailableCount === undefined ? '' : `Analysis unavailable for ${unavailableCount} ${unavailableCount === 1 ? 'stock' : 'stocks'}.`;
    const selected = this.view === 'market' ? REFERENCE_STOCKS : (this.state.rankings?.[this.view].map(x => x.symbol) ?? []);
    const shown = new Set<ReferenceStockSymbol>(selected);
    for (const [symbol, row] of this.rows) {
      row.element.hidden = !shown.has(symbol);
      const stock = stocks.get(symbol);
      const metric = (f: FeatureAssessment | undefined, threshold: number) => f?.status === 'available' ? percent(f.value, threshold) : 'Unavailable';
      row.dip.textContent = metric(stock?.features.sevenDayReturn, -1); row.share.textContent = metric(stock?.features.shareGrowth24h, 1); row.range.textContent = metric(stock?.features.rangePosition, 20);
      row.rank.textContent = this.view === 'market' ? '' : String(selected.indexOf(symbol) + 1);
    }
    // Reorder only when the view or historical ranking changes, never for quote-only updates.
    const focused = document.activeElement && document.activeElement instanceof HTMLElement && this.list.contains(document.activeElement) ? document.activeElement : undefined;
    for (const symbol of selected) this.list.append(this.rows.get(symbol)!.element);
    if (focused && focused !== document.activeElement && !focused.closest('details')?.hidden) focused.focus({ preventScroll: true });
    this.updateAccessibleNames();
    this.empty.hidden = selected.length !== 0;
    if (!this.state.analysis || this.view === 'market') this.empty.textContent = 'Historical analysis is unavailable.';
    else {
      const unavailable = this.state.analysis.stocks.filter(stock => stock.strategies[this.view as Strategy].status === 'unavailable').length;
      this.empty.textContent = unavailable ? `No qualifying stocks found; analysis unavailable for ${unavailable}.` : 'No stocks currently qualify for this strategy.';
    }
  }
}
