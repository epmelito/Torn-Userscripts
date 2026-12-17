import { HistoryStore } from './history-store';
import { MarketRuntime } from './runtime';
import { managerTransport, TornsyAdapter } from './tornsy';
import { ScreenerPanel } from './screener';

declare const GM_xmlhttpRequest: Parameters<typeof managerTransport>[0];
type Session = { dispose: () => void; runtime?: MarketRuntime; error?: string };
const key = '__likidyStockMarketRuntime';
const host = globalThis as typeof globalThis & { [key]?: Session };

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  host[key]?.dispose();
  let disposed = false, generation = 0, runtime: MarketRuntime | undefined, store: HistoryStore | undefined, panel: ScreenerPanel | undefined, unsubscribe: (() => void) | undefined;
  const session: Session = { dispose: () => {} };
  host[key] = session;
  const relevant = () => location.pathname === '/page.php' && new URLSearchParams(location.search).get('sid') === 'stocks'
    && !!document.querySelector('.content-wrapper[role="main"] > #stockmarketroot');
  const sync = () => {
    const onRoute = relevant();
    if (!onRoute) {
      generation++; unsubscribe?.(); unsubscribe = undefined; runtime?.stop(); runtime = undefined; session.runtime = undefined; store?.close(); store = undefined; panel?.destroy(); panel = undefined;
      return;
    }
    const root = document.querySelector('.content-wrapper[role="main"] > #stockmarketroot');
    if (root) { panel ??= new ScreenerPanel(); panel.placeBefore(root); }
    if (document.visibilityState !== 'visible') { generation++; runtime?.stop(); return; }
    if (runtime) { runtime.start(); return; }
    if (pending) return;
    if (typeof indexedDB === 'undefined') { session.error = 'IndexedDB unavailable'; panel?.showError(session.error); return; }
    const token = ++generation;
    pending = true;
    void HistoryStore.open(indexedDB).then(db => {
      pending = false;
      if (disposed || token !== generation || !relevant() || document.visibilityState !== 'visible') { db.close(); if (!disposed) sync(); return; }
      if (typeof GM_xmlhttpRequest !== 'function') { db.close(); session.error = 'Tampermonkey transport unavailable'; panel?.showError(session.error); return; }
      store = db; session.error = undefined; runtime = new MarketRuntime(new TornsyAdapter(managerTransport(GM_xmlhttpRequest), () => Math.floor(Date.now() / 1000)), db, navigator.locks, () => Math.floor(Date.now() / 1000));
      session.runtime = runtime; unsubscribe = runtime.subscribe(state => panel?.update(state)); runtime.start();
    }).catch(error => { pending = false; if (!disposed && token === generation) { session.error = String(error); panel?.showError(session.error); } });
  };
  let pending = false;
  const pop = () => sync();
  const visibility = () => sync();
  window.addEventListener('popstate', pop); document.addEventListener('visibilitychange', visibility);
  const originalPush = history.pushState, originalReplace = history.replaceState;
  const push: History['pushState'] = function (this: History, ...args) { originalPush.apply(this, args); sync(); };
  const replace: History['replaceState'] = function (this: History, ...args) { originalReplace.apply(this, args); sync(); };
  history.pushState = push; history.replaceState = replace;
  const observer = new MutationObserver(records => {
    for (const record of records) for (const node of [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)]) {
      if (node instanceof Element && (node.id === 'stockmarketroot' || node.matches('.content-wrapper[role="main"]') || node.querySelector('#stockmarketroot'))) { sync(); return; }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  session.dispose = () => {
    if (disposed) return; disposed = true; generation++; observer.disconnect(); window.removeEventListener('popstate', pop); document.removeEventListener('visibilitychange', visibility);
    if (history.pushState === push) history.pushState = originalPush;
    if (history.replaceState === replace) history.replaceState = originalReplace;
    unsubscribe?.(); runtime?.stop(); store?.close(); panel?.destroy(); if (host[key] === session) delete host[key];
  };
  sync();
}
