// ==UserScript==
// @name         Likidy's Finance Dashboard
// @namespace    local.torn.finance
// @version      0.4.12
// @description  cash, stocks, sale inventory and live market-based price estimates, with local transaction evidence (no realized profit yet).
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @noframes
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      api.torn.com
// ==/UserScript==

(function () {
  'use strict';

  // ======================================================================
  // ====================== USER-EDITABLE PARAMETERS ======================
  // ======================================================================
  // ALL budget assumptions, feature switches and refresh rates live here.
  // You can ALSO edit the budget values from Finance > Settings inside Torn.
  // Settings saved in Tampermonkey OVERRIDE these defaults. Use "Reset budget
  // settings" in the panel to resume these CONFIG values after editing them.
  const CONFIG = Object.freeze({
    VERSION: '0.4.12',
    API_BASE: 'https://api.torn.com/v2',
    DEFAULTS: Object.freeze({
      // HOUSE: auto-read first, use manual entries or conservative fallback if needed.
      housingFallback30Days: 20_000_000, // Used ONLY if housing cannot be calculated
      rentMode: 'auto',                   // 'auto' or 'manual'
      upkeepMode: 'auto',                 // 'auto' or 'manual'
      rentDaysMode: 'auto',               // 'auto' or 'manual'
      rentShare: 'split',                 // 'split' (50%) or 'full' (100%)
      upkeepShare: 'split',               // Each cost independently configurable
      manualRentTotal: 0,                // Total lease price BEFORE the split
      manualRentDuration: 30,            // Original lease length in days
      manualRentDaysRemaining: 15,       // Only used if rentDaysMode='manual'
      manualUpkeepDaily: 327_500,        // Total daily upkeep + staff BEFORE split
      // Used only when verified property+staff upkeep cannot be read.
      conservativeDailyUpkeep: 327_500,  // Conservative fallback, not a floor on live data
      tradingCash: 21_000_000,          // For any trading destination or item
      emergencyReserve: 8_000_000,
      extraCommitted: 0,
      marketListingCount: 5,            // Cheapest valid market listings averaged per item
      marketDiscountPct: 5,             // Discount from gross market asking prices
      bankCapGoal: 2_000_000_000,       // Single long-term bank goal
      countFactionBalance: true,
      countPropertyVault: true,
      countCayman: false,
    }),
    STOCK_SELL_FEE_BPS: 10,             // 0.10% fee from current Torn rules
    HOUSING_UPKEEP_DAYS: 30,            // Reserve this many days of upkeep
    STOCK_MAX_AGE_MINUTES: 90,          // Never advise investing from older quotes
    REFRESH_MINUTES: 20,                // Poll ONLY while Torn tab is open
    SNAPSHOT_MINUTES: 60,               // Save a balance sample at most hourly
    SIDEBAR_RETRY_MS: 8_000,            // Sidebar can rerender during navigation
    INVENTORY_PAGE_LIMIT: 10,
    INVENTORY_LIMIT: 250,
    HISTORY_MAX_ROWS: 1_000,
    CATEGORIES: Object.freeze([
      'Collectible', 'Clothing', 'Other', 'Tool', 'Melee', 'Defensive',
      'Material', 'Car', 'Primary', 'Secondary', 'Book', 'Special',
      'Supply Pack', 'Temporary', 'Enhancer', 'Artifact', 'Flower',
      'Booster', 'Medical', 'Candy', 'Jewelry', 'Alcohol', 'Plushie',
      'Drug', 'Energy Drink',
    ]),
  });
  // ================= END USER-EDITABLE PARAMETERS =======================

  const STORE = Object.freeze({
    key: 'tf_api_key_v1', config: 'tf_user_settings_v1',
    money: 'tf_last_money_v1', drugs: 'tf_last_drugs_v1',
    inventory: 'tf_inventory_audit_v1', history: 'tf_cash_samples_v1',
    stocks: 'tf_stocks_v1', property: 'tf_property_v1',
    importKey: 'tf_finance_import_api_key_v1', // Legacy separate key, migrated to one key when possible
    selfId: 'tf_finance_self_id_v1',
    saleRules: 'tf_for_sale_rules_v1', marketQuotes: 'tf_market_quotes_v1',
    costAnchor: 'tf_xanax_cost_anchor_v1', // Unknown-cost starting balance plus later reconciled lots
  });
  const read = (key, fallback) => { try { return GM_getValue(key, fallback); } catch (_) { return fallback; } };
  const write = (key, value) => GM_setValue(key, value);
  const commaFmt = n => Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString('en-US') : '';
  const parseCommaInt = raw => {
    const value = String(raw).trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) return null;
    const n = Number(value.replace(/,/g, ''));
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  };
  const moneyFmt = n => Number.isFinite(n) ? '$' + Math.round(n).toLocaleString('en-US') : 'Unavailable';
  const intFmt = n => Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—';
  const textHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const validMoney = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  const num = x => typeof x === 'number' && Number.isFinite(x) ? x : null;
  const dateUTC = ms => Number.isFinite(ms) ? new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' TCT' : 'Unknown';
  const cloneDefaults = () => ({...CONFIG.DEFAULTS});
  const loadConfig = () => {
    const saved = read(STORE.config, {});
    const c = saved && typeof saved === 'object' && !Array.isArray(saved) ? {...saved} : {};
    if (!Number.isSafeInteger(c.tradingCash) && Number.isSafeInteger(c.japanTravelCapital))
      c.tradingCash = c.japanTravelCapital;
    // Existing 20m housing budget is retained as the fallback, not added twice.
    if (!Number.isSafeInteger(c.housingFallback30Days) && Number.isSafeInteger(c.housing30Days))
      c.housingFallback30Days = c.housing30Days;
    delete c.japanTravelCapital;
    delete c.housing30Days;
    delete c.firstBankGoal;
    delete c.xanaxTarget; // Personal reserve is set in For Sale rules.
    delete c.xanaxSalePrice; // Legacy override is migrated to an item-specific rule.
    const cfg = cloneDefaults();
    for (const [key, fallback] of Object.entries(cfg)) {
      if (typeof fallback === 'boolean' && typeof c[key] === 'boolean') cfg[key] = c[key];
      if (typeof fallback === 'number' && Number.isSafeInteger(c[key]) && c[key] >= 0) cfg[key] = c[key];
      if (typeof fallback === 'string' && typeof c[key] === 'string' &&
          (key === 'rentShare' || key === 'upkeepShare' ? ['full','split'] : ['auto','manual']).includes(c[key])) cfg[key] = c[key];
    }
    cfg.marketListingCount = Math.min(10, Math.max(1,cfg.marketListingCount));
    cfg.marketDiscountPct = Math.min(50,cfg.marketDiscountPct);
    return cfg;
  };
  // A single opt-in: keys present in this dictionary are For Sale.
  // No implicit liquidation of items held for crimes, events or personal use.
  function validSaleRules(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const out = {};
    for (const [key, rule] of Object.entries(value)) {
      if (!/^[1-9]\d{0,8}$/.test(key) || !rule ||
          !Number.isSafeInteger(rule.reserve) || rule.reserve < 0 || rule.reserve > 1_000_000_000 ||
          (rule.manualNetPrice !== undefined && rule.manualNetPrice !== null &&
          (!Number.isSafeInteger(rule.manualNetPrice) || rule.manualNetPrice < 0 || rule.manualNetPrice > 1_000_000_000_000)))
        return null;
      out[String(Number(key))] = {reserve: rule.reserve};
      if (rule.manualNetPrice > 0) out[String(Number(key))].manualNetPrice = rule.manualNetPrice;
    }
    return out;
  }
  const loadSaleRules = () => {
    const original = read(STORE.saleRules, null);
    return original === null ? {'206':{reserve:12}} :
      (validSaleRules(original) ?? {'206':{reserve:12}});
  };
  function normalizedInventory(value) {
    return value && value.byCategory && typeof value.byCategory === 'object' && !Array.isArray(value.byCategory)
      ? value : {byCategory:{}, fullScanAt:null};
  }
  const drugTally = items => {
    const matching = (Array.isArray(items) ? items : []).filter(x =>
      Number(x.id) === 206 || String(x.name || '').toLowerCase() === 'xanax');
    const units = xs => xs.reduce((sum, x) => sum + (Number.isFinite(Number(x.amount)) ? Math.max(0, Number(x.amount)) : 0), 0);
    return {owned: units(matching.filter(x => !x.factionOwned)), faction: units(matching.filter(x => x.factionOwned))};
  };
  const state = {
    tab: 'overview', open: false, busy: false, message: '', error: '',
    settingsDirty:false, saleDirty:false, apiDirty:false,
    inventoryFilter: 'selected', inventorySearch: '', inventoryPage: 0, identityChecked: false,
    cfg: loadConfig(), apiKey: read(STORE.key, ''),
    money: read(STORE.money, null), drugs: read(STORE.drugs, null),
    inventory: normalizedInventory(read(STORE.inventory, null)), saleRules: loadSaleRules(),
    inventoryBusy: false, inventoryError: '', inventoryMessage: '', purchasePriceEstimates: {}, recordedCostEstimates: {}, salePriceEstimates: {}, selfId: read(STORE.selfId, null),
    costAnchor: read(STORE.costAnchor, null),
    marketQuotes: loadMarketQuotes(), marketBusy:false, marketMessage:'', marketError:'', preserveSaleDrafts:true,
    history: read(STORE.history, []),
    stocks: read(STORE.stocks, null), property: read(STORE.property, null),
    importKey: read(STORE.importKey, ''), ledgerBusy: false, ledgerError: '', ledgerMessage: '', evidence: null,
    optionalErrors: {},
    lastFullRefresh: 0, lastRefreshError: '',
    refreshAllBusy:false, refreshAllStage:'',
  };
  // Old releases stored a separate transaction key. If it is identical to the
  // ordinary dashboard key, migrate without asking the user to enter it again.
  if (state.importKey && state.apiKey && state.importKey === state.apiKey) {
    state.importKey = '';
    GM_deleteValue(STORE.importKey);
  }
  if (!state.apiKey && state.importKey) {
    state.apiKey = state.importKey;
    write(STORE.key, state.apiKey);
    state.importKey = '';
    GM_deleteValue(STORE.importKey);
  }
  // Transfer a pre-v0.4.3 Xanax override once, without changing other items.
  const legacyPrice=read(STORE.config,{})?.xanaxSalePrice;
  if (Number.isSafeInteger(legacyPrice) && legacyPrice>0 && state.saleRules['206'] &&
      !state.saleRules['206'].manualNetPrice) {
    state.saleRules['206'].manualNetPrice=legacyPrice;
    write(STORE.saleRules,state.saleRules);
  }
  const cleanedConfig=read(STORE.config,{});
  if (cleanedConfig && typeof cleanedConfig==='object' && 'xanaxSalePrice' in cleanedConfig) {
    const copied={...cleanedConfig};delete copied.xanaxSalePrice;write(STORE.config,copied);
  }
  if (!Array.isArray(state.history)) state.history = [];
  if (state.drugs && Array.isArray(state.drugs.drugItems)) {
    const total = drugTally(state.drugs.drugItems);
    state.drugs = {...state.drugs, quantity: total.owned, factionQuantity: total.faction};
    write(STORE.drugs, state.drugs);
  }

  const shareFraction = mode => mode === 'full' ? 1 : 0.5;
  const daysSince = at => Number.isFinite(at) ? Math.max(0,(Date.now()-at)/86_400_000) : Infinity;
  /** Housing data is incomplete sometimes. Never silently mistake base upkeep for full staff costs. */
  function computeHousing(cfg, snap) {
    // Never reuse an old rental from another lease: use conservative fallback.
    const p = snap && daysSince(snap.at) < 1.1 ? snap.data : null;
    const rentTotal = cfg.rentMode === 'manual' ? cfg.manualRentTotal :
      (p && validMoney(p.rentTotal) ? p.rentTotal : null);
    const reportedUpkeep = p && validMoney(p.upkeep) ? p.upkeep : null;
    // Full upkeep from the v2 /user/properties object includes property + staff.
    // Older stored snapshots have only a scalar, which may omit staff; do not
    // mistake those for a complete verified breakdown.
    const verifiedUpkeep = !!p?.upkeepVerified && reportedUpkeep !== null;
    let upkeepTotal = cfg.upkeepMode === 'manual' ? cfg.manualUpkeepDaily : null;
    let upkeepSource = cfg.upkeepMode === 'manual' ? 'Manual' : 'Torn API (property + staff)';
    if (cfg.upkeepMode === 'auto') {
      if (verifiedUpkeep) {
        upkeepTotal = reportedUpkeep; // No fallback floor applied to trusted live total.
      } else if (validMoney(cfg.conservativeDailyUpkeep)) {
        upkeepTotal = cfg.conservativeDailyUpkeep;
        upkeepSource = 'Conservative fallback (complete API total unavailable)';
      } else {
        upkeepSource = 'Unavailable';
      }
    }
    const duration = cfg.rentDaysMode === 'manual' ? cfg.manualRentDuration :
      (p && Number.isSafeInteger(p.duration) ? p.duration : null);
    const daysRemaining = cfg.rentDaysMode === 'manual' ? cfg.manualRentDaysRemaining :
      (p && Number.isSafeInteger(p.daysRemaining) ? Math.max(0,p.daysRemaining-Math.floor(daysSince(snap.at))) : null);
    const known = validMoney(rentTotal) && validMoney(upkeepTotal);
    const rentShare = known ? rentTotal * shareFraction(cfg.rentShare) : null;
    const upkeepShare = known ? upkeepTotal * shareFraction(cfg.upkeepShare) * CONFIG.HOUSING_UPKEEP_DAYS : null;
    const reserve = known ? rentShare + upkeepShare : cfg.housingFallback30Days;
    return {known, reserve, rentTotal, upkeepTotal, reportedUpkeep, upkeepSource,
      upkeepProperty:verifiedUpkeep?p.upkeepProperty:null,
      upkeepStaff:verifiedUpkeep?p.upkeepStaff:null,
      rentShare, upkeepShare, duration, daysRemaining,
      usingFallback: !known, source: cfg.rentMode === 'manual' ? 'Manual rent' : rentTotal === null ? 'Unavailable' : 'Torn API',
      daysSource: cfg.rentDaysMode === 'manual' ? 'Manual' : 'Torn API'};
  }
  /** Stock proceeds reflect market prices less sale fees. Never count unsold items. */
  function computeStocks(snap) {
    if (!snap || !Array.isArray(snap.holdings) || !Array.isArray(snap.quotes))
      return {ready:false, gross:null, net:null, items:[], reason:'Stocks not checked. Grant user/stocks and torn/stocks access.'};
    if ((Date.now()-snap.at) > CONFIG.STOCK_MAX_AGE_MINUTES*60_000)
      return {ready:false, gross:null, net:null, items:[], reason:'Stock prices are out of date. Refresh first.'};
    const prices = new Map(snap.quotes.map(q => [Number(q.id), q]));
    const items = [], missing = [];
    for (const h of snap.holdings) {
      if (!Number.isSafeInteger(h.shares) || h.shares < 0) { missing.push(String(h.id));continue; }
      const quote = prices.get(Number(h.id));
      if (h.shares && (!quote || !validMoney(quote.price))) {missing.push(String(h.id));continue;}
      if (!h.shares) continue;
      items.push({id:h.id, shares:h.shares, name:quote.name, acronym:quote.acronym,
        price:quote.price, gross:h.shares*quote.price});
    }
    if (missing.length) return {ready:false,gross:null,net:null,items:[],reason:'Missing a market price for stock IDs: '+missing.join(', ')};
    const gross = items.reduce((s,x)=>s+x.gross,0);
    if (!Number.isFinite(gross) || gross<0) return {ready:false,reason:'Invalid stock value.',items:[],gross:null,net:null};
    const net = Math.max(0,Math.floor(gross*(1-CONFIG.STOCK_SELL_FEE_BPS/10_000)));
    return {ready:true, gross, net, items, fee:gross-net, ageMin:Math.floor((Date.now()-snap.at)/60_000)};
  }
  function computeBudget(m, cfg, stocksSnap = state.stocks, propertySnap = state.property) {
    if (!m || !validMoney(m.wallet)) return {ready:false, reason:'Wallet balance not verified.'};
    const parts = [['Wallet',m.wallet]];
    const conditional = [
      ['Faction balance',cfg.countFactionBalance,m.faction?.money],
      ['Property vault',cfg.countPropertyVault,m.vault],
      ['Cayman bank',cfg.countCayman,m.cayman_bank],
    ];
    const unknown = conditional.filter(([,selected,amount])=>selected && !validMoney(amount)).map(([name])=>name);
    for(const [name,selected,amount] of conditional) if(selected && validMoney(amount))parts.push([name,amount]);
    const liquid=parts.reduce((s,[,n])=>s+n,0);
    const housing=computeHousing(cfg,propertySnap), stock=computeStocks(stocksSnap);
    const reserves=housing.reserve+cfg.tradingCash+cfg.emergencyReserve+cfg.extraCommitted;
    const totalFunds=stock.ready?Math.floor(liquid+stock.net):null;
    const surplus=totalFunds!==null?Math.max(0,totalFunds-reserves):null;
    const bankPrincipal=m.city_bank && validMoney(m.city_bank.amount)?m.city_bank.amount:0;
    const existing=m.city_bank && bankPrincipal>0;
    const remainingCap=Math.max(0,cfg.bankCapGoal-bankPrincipal);
    const ready=unknown.length===0 && stock.ready;
    return {ready,unknown,parts,liquid,totalFunds,reserves,surplus,housing,stock,
      bankPrincipal,existing,remainingCap,
      investable:ready?(existing?0:Math.min(surplus,remainingCap)):null,
      bankProfit:m.city_bank && validMoney(m.city_bank.profit)?m.city_bank.profit:null,
      bankMaturity:m.city_bank && Number.isFinite(m.city_bank.until)?m.city_bank.until*1000:null};
  }

  function request(path, key = state.apiKey) {
    return new Promise((resolve, reject) => {
      if (!key) return reject(new Error('Save an API key in Settings first.'));
      // Strictly constructed URLs; key goes in Authorization header, NEVER URL.
      if (!/^\/[a-z]+\/(?:[a-z]+|\d+\/(?:trade|itemmarket))(?:\?[\w=&%,+\-]*)?$/.test(path))
        return reject(new Error('Blocked unexpected API request path.'));
      GM_xmlhttpRequest({
        method: 'GET', url: CONFIG.API_BASE + path,
        headers: { Authorization: 'ApiKey ' + key, Accept: 'application/json' },
        timeout: 15_000,
        onload: response => {
          let body;
          try { body = JSON.parse(response.responseText); }
          catch (_) { reject(new Error('Torn sent a non-JSON response (HTTP ' + response.status + ').')); return; }
          if (response.status !== 200 || body.error) {
            const error = body.error || {};
            reject(new Error('Torn API ' + path.split('?')[0] + ' (' + (error.code ?? response.status) + '): ' + (error.error || 'Request failed')));
          } else resolve(body);
        },
        onerror: () => reject(new Error('Network error contacting api.torn.com.')),
        ontimeout: () => reject(new Error('Torn API request timed out.')),
      });
    });
  }

  function verifiedMoney(data) {
    const m = data?.money;
    if (!m || !validMoney(m.wallet)) throw new Error('/user/money response has no valid wallet amount.');
    // Do not coerce absent values to zero (that could create false investment advice).
    for (const field of ['vault','cayman_bank']) if (!validMoney(m[field])) m[field] = null;
    if (!m.faction || !validMoney(m.faction.money)) m.faction = null;
    if (m.city_bank !== null && m.city_bank !== undefined && !validMoney(m.city_bank.amount))
      throw new Error('Unexpected bank investment data.');
    return m;
  }

  function saveSnapshot(m, observedAt) {
    const previous = state.history[state.history.length - 1];
    if (previous && observedAt - previous.at < CONFIG.SNAPSHOT_MINUTES * 60_000) return;
    state.history.push({at: observedAt, wallet: m.wallet, faction: m.faction?.money ?? null,
      vault: m.vault, cayman: m.cayman_bank, bank: m.city_bank?.amount ?? 0,
      stocks: computeStocks(state.stocks).net});
    state.history = state.history.slice(-CONFIG.HISTORY_MAX_ROWS);
    write(STORE.history, state.history);
  }

  /** Only the Drug category is polled routinely, and it is NOT assigned value. */
  async function fetchInventoryCategory(category) {
    const items = [], seen = new Set();
    // Torn currently rejects unfiltered inventory requests with API error 21.
    if (!CONFIG.CATEGORIES.includes(category)) throw new Error('Unsupported inventory category.');
    const categoryQuery='cat=' + encodeURIComponent(category) + '&';
    let path = '/user/inventory?' + categoryQuery + 'limit=' + CONFIG.INVENTORY_LIMIT;
    for (let page = 0; page < CONFIG.INVENTORY_PAGE_LIMIT; page++) {
      if (seen.has(path)) throw new Error('Inventory pagination repeated a page for ' + category);
      seen.add(path);
      const result = await request(path);
      if (!result.inventory || !Array.isArray(result.inventory.items)) throw new Error('Unrecognized inventory data for ' + category);
      items.push(...result.inventory.items.map(v => ({id: v.id, name: String(v.name || ''), amount: v.amount,
        equipped: Boolean(v.equipped), factionOwned: Boolean(v.faction_owned), category:category||'All'})));
      const next = result._metadata?.links?.next;
      if (!next) return {items, cacheTime: Number.isFinite(Number(result.inventory.timestamp)) && Number(result.inventory.timestamp) > 0 ? Number(result.inventory.timestamp) * 1000 : null};
      const u = new URL(next, CONFIG.API_BASE);
      if (u.origin !== 'https://api.torn.com' || !u.pathname.startsWith('/v2/user/inventory'))
        throw new Error('Blocked unsafe inventory pagination link.');
      // Preserve only expected paging values, never follow arbitrary requests.
      const offset = u.searchParams.get('offset');
      if (!offset || !/^\d+$/.test(offset)) throw new Error('Unrecognized inventory pagination link.');
      path = '/user/inventory?' + categoryQuery + 'limit=' + CONFIG.INVENTORY_LIMIT + '&offset=' + offset;
    }
    throw new Error('Inventory pagination safety limit reached (' + category + ').');
  }

  // Torn inventory must be checked by a valid category. The old unfiltered
  // fallback produced API error 21 and was not a reliable ownership source.
  // Individual missing items become verified zero only after a full category scan.
  function rememberCategory(category, snapshot) {
    if (!state.inventory || !state.inventory.byCategory) state.inventory = {byCategory:{},fullScanAt:null};
    state.inventory.byCategory[category] = {items:snapshot.items, checkedAt:Date.now(), cacheAt:snapshot.cacheTime};
    write(STORE.inventory, state.inventory);
  }
  async function scanInventoryForSale() {
    if (state.inventoryBusy || state.busy || state.ledgerBusy) return;
    if (!state.apiKey) {state.inventoryError = 'Set an API key in Settings first.';render();return;}
    state.inventoryBusy = true; state.inventoryError='';
    state.inventoryMessage='Scanning inventory categories. This may use several API requests.';render();
    try {
      const byCategory={};
      // This is user-initiated, not a recurring 25-category poll.
      for (const category of CONFIG.CATEGORIES) {
        const snapshot = await fetchInventoryCategory(category);
        byCategory[category]={items:snapshot.items,checkedAt:Date.now(),cacheAt:snapshot.cacheTime};
      }
      state.inventory={byCategory,fullScanAt:Date.now()};
      write(STORE.inventory,state.inventory);
      const qty=Object.values(byCategory).reduce((n,v)=>n+v.items.length,0);
      state.inventoryMessage='Inventory scan complete: '+qty+' item entries across '+CONFIG.CATEGORIES.length+' categories. All are excluded unless marked For Sale.';
    } catch(err) {
      // Do not persist a partially scanned inventory as complete.
      state.inventoryError='Inventory scan incomplete: '+err.message+'. Previous inventory remains unchanged.';
    } finally {state.inventoryBusy=false;render();}
  }
  const inventoryTimestamp = snap => snap && Number.isFinite(snap.cacheAt) ? Math.min(snap.checkedAt,snap.cacheAt) : snap?.checkedAt;
  // A successful full-category scan can establish an absent item as zero
  // personal, unequipped units. A market quote alone never establishes quantity.
  function completeInventoryCheckedAt() {
    const inv=state.inventory;
    if (!Number.isFinite(inv?.fullScanAt) || inv.fullScanAt<=0 ||
        !CONFIG.CATEGORIES.every(c=>Array.isArray(inv.byCategory?.[c]?.items))) return null;
    const oldest=Math.min(...CONFIG.CATEGORIES.map(c=>inventoryTimestamp(inv.byCategory[c])||0));
    return oldest>0 ? oldest : null;
  }
  function inventoryItemOrKnownAbsent(id, entries=inventoryItems()) {
    const found=entries.get(Number(id));
    if (found) return found;
    const checkedAt=completeInventoryCheckedAt();
    if (!checkedAt) return null;
    const quote=marketQuote(id);
    return {id:Number(id),name:quote?.name||('Item #'+id),
      category:quote?.itemType||'Not in inventory',owned:0,checkedAt,knownAbsent:true};
  }
  function inventoryItems() {
    const found=new Map();
    const byCategory=state.inventory?.byCategory || {};
    for (const [category,snapshot] of Object.entries(byCategory)) {
      if (!Array.isArray(snapshot?.items)) continue;
      for (const item of snapshot.items) {
        const id=Number(item.id), qty=Number(item.amount);
        if (!Number.isSafeInteger(id) || id<=0 || !Number.isSafeInteger(qty) || qty<0) continue;
        if (item.factionOwned || item.equipped) continue;
        const previous=found.get(id);
        if (previous) {
          previous.owned += qty;
          previous.checkedAt=Math.min(previous.checkedAt,inventoryTimestamp(snapshot)||0);
        } else found.set(id,{id,name:String(item.name || ('Item #'+id)),category,
          owned:qty,checkedAt:inventoryTimestamp(snapshot)||0});
      }
    }
    // The Drug category refreshes on ordinary balance updates. Old users have
    // a separate Drug snapshot, so display Xanax from it until first new refresh.
    if (!byCategory.Drug && state.drugs && Number.isSafeInteger(state.drugs.quantity)) {
      found.set(206,{id:206,name:'Xanax',category:'Drug',owned:state.drugs.quantity,
        checkedAt:state.drugs.at||state.drugs.checkedAt||0});
    }
    return found;
  }
  // Market prices are separate from purchased cost and actual realized sales.
  // Never treat a market quote as current cash.
  function loadMarketQuotes() {
    const data=read(STORE.marketQuotes,{}), out={};
    if (!data || typeof data!=='object' || Array.isArray(data)) return out;
    for (const [id,q] of Object.entries(data)) {
      if (!/^[1-9]\d{0,8}$/.test(id) || !q || !validMoney(q.gross) ||
          !Number.isFinite(q.checkedAt) || !Number.isFinite(q.cacheAt) ||
          !Number.isSafeInteger(q.listingsUsed) || q.listingsUsed<0 ||
          !Number.isSafeInteger(q.sampleSize) || q.sampleSize<1 || q.sampleSize>10) continue;
      out[id]={gross:q.gross,checkedAt:q.checkedAt,cacheAt:q.cacheAt,
        listingsUsed:q.listingsUsed,sampleSize:q.sampleSize,requiresOverride:!!q.requiresOverride,
        name:typeof q.name==='string'?q.name.slice(0,120):null,
        itemType:typeof q.itemType==='string'?q.itemType.slice(0,60):null};
    }
    return out;
  }
  const MARKET_REFRESH_MS=30*60_000, MARKET_MAX_AGE_MS=90*60_000;
  const marketAge = q => q ? Math.max(0, Date.now()-Math.min(q.checkedAt,q.cacheAt)) : Infinity;
  const marketQuote = id => {
    const q=state.marketQuotes[id];return q && q.sampleSize===state.cfg.marketListingCount && marketAge(q)<=MARKET_MAX_AGE_MS?q:null;
  };
  function parseMarketQuote(body,id,count=CONFIG.DEFAULTS.marketListingCount) {
    const market=body?.itemmarket;
    if (!market || !Array.isArray(market.listings) || Number(market.item?.id)!==Number(id))
      throw new Error('Market listings did not match item #'+id+'.');
    const usable=market.listings.filter(v=>validMoney(v?.price) && v.price>0 &&
      Number.isSafeInteger(v?.amount) && v.amount>0).sort((a,b)=>a.price-b.price);
    const lowest=usable.slice(0,count);
    const requiresOverride=usable.some(v=>v.item_details !== undefined && v.item_details !== null);
    const gross=lowest.length ? lowest.reduce((total,v)=>total+v.price,0)/lowest.length:null;
    if (!Number.isSafeInteger(Number(market.cache_timestamp)) || market.cache_timestamp<=0 ||
        market.cache_timestamp*1000>Date.now()+300_000)
      throw new Error('Market cache timestamp missing for item #'+id+'.');
    return {gross:gross??0,listingsUsed:lowest.length,sampleSize:count,requiresOverride,
      name:typeof market.item.name==='string'?market.item.name.slice(0,120):null,
      itemType:typeof market.item.type==='string'?market.item.type.slice(0,60):null};
  }
  function marketNetPrice(id) {
    const q=marketQuote(id);
    if (!q || !q.listingsUsed || q.requiresOverride || !validMoney(q.gross) || !q.gross) return null;
    return {price:q.gross*(1-state.cfg.marketDiscountPct/100),source:'Market',listings:q.listingsUsed};
  }
  function saleNetPrice(id) {
    const rule=state.saleRules[id];
    if (rule?.manualNetPrice>0) return {price:rule.manualNetPrice,source:'Manual'};
    return marketNetPrice(id);
  }
  function saleNetSource(id,price) {
    if (price?.source==='Manual') return 'Your manual net-price override';
    if (price?.source==='Market') return 'Market price less '+intFmt(state.cfg.marketDiscountPct)+'%';
    return marketQuote(id)?.requiresOverride?'Unique item: manual price needed':'No usable recent price';
  }
  const marketWait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  async function refreshMarketForIds(ids,{force=false}={}) {
    if (state.marketBusy || !state.apiKey || !state.open || document.visibilityState==='hidden') return;
    const filtered=[...new Set(ids.map(Number))].filter(id=>Number.isSafeInteger(id)&&id>0)
      .filter(id=>force?marketAge(state.marketQuotes[id])>60_000:
        !state.marketQuotes[id] || state.marketQuotes[id].sampleSize!==state.cfg.marketListingCount ||
        marketAge(state.marketQuotes[id])>MARKET_REFRESH_MS)
      .slice(0,8);
    if (!filtered.length) return;
    state.marketBusy=true;state.marketError='';state.marketMessage='Updating market prices…';
    const errors=[];
    // Cap each user action at eight public market requests, paced at >=1s.
    for (let i=0;i<filtered.length;i++) {
      if (!state.open || document.visibilityState==='hidden') break;
      const id=filtered[i];
      try {
        const body=await request('/market/'+id+'/itemmarket?limit=100');
        const q=parseMarketQuote(body,id,state.cfg.marketListingCount);
        const at=Date.now();
        state.marketQuotes[id]={...q,checkedAt:at,cacheAt:body.itemmarket.cache_timestamp*1000};
      } catch(err) {errors.push('#'+id+': '+err.message);}
      if (i+1<filtered.length) await marketWait(1100);
    }
    // Protect GM storage against unbounded accumulation if hundreds of items are checked over time.
    const recent=Object.entries(state.marketQuotes).sort((a,b)=>b[1].checkedAt-a[1].checkedAt).slice(0,250);
    state.marketQuotes=Object.fromEntries(recent);write(STORE.marketQuotes,state.marketQuotes);
    state.marketBusy=false;
    state.marketMessage='Market prices checked. '+(filtered.length-errors.length)+' updated.';
    state.marketError=errors.length?errors.slice(0,3).join(' · ')+(errors.length>3?' · and more':''):'';
    render();
  }
  function visibleMarketIds() {
    return [...main.querySelectorAll('.sale-item-card:not([hidden])')]
      .map(x=>Number(x.dataset.saleId)).filter(Number.isSafeInteger);
  }
  function refreshVisibleMarketPrices(force=false) {
    if (!state.open || state.tab!=='settings' || state.refreshAllBusy) return;
    const ids=visibleMarketIds();
    if (ids.length) void refreshMarketForIds(ids,{force});
  }
  function classifiedInventory() {
    const items=inventoryItems(), rows=[];
    for (const [id,rule] of Object.entries(state.saleRules)) {
      const item=inventoryItemOrKnownAbsent(Number(id),items);
      const fresh=!!item && item.checkedAt>0 && (Date.now()-item.checkedAt)<=90*60_000;
      const quantity=fresh?Math.max(0,item.owned-rule.reserve):null;
      rows.push({id:Number(id),item,rule,fresh,quantity});
    }
    // Build names separately to avoid expression precedence ambiguity.
    return rows.map(row=>({...row,name:row.item?.name || marketQuote(row.id)?.name || (row.id===206?'Xanax':'Item #'+row.id)}));
  }
  function costReferenceForSale(rows) {
    let cost=0,missing=0,units=0,matched=0,estimated=0;
    for (const row of rows) {
      if (row.quantity===null) {missing++;continue;}
      if (!row.quantity) continue;
      const matchedLots=state.recordedCostEstimates[row.id];
      const avg=state.purchasePriceEstimates[row.id];
      // Assign saleable units from the oldest remaining lots. Unknown-cost
      // opening inventory retains the existing seven-day price proxy.
      if (matchedLots && matchedLots.owned===row.item?.owned &&
          matchedLots.checkedAt===row.item?.checkedAt && row.quantity<=matchedLots.owned) {
        let toPrice=row.quantity,recorded=0,proxy=0,hasKnown=false,hasProxy=false;
        for (const lot of matchedLots.lots) {
          const used=Math.min(toPrice,lot.qty);
          if (!used) continue;
          if (lot.unit===null) {
            if (!avg || !validMoney(avg.price)) break;
            proxy+=used*avg.price;hasProxy=true;
          } else {
            recorded+=used*lot.unit;hasKnown=true;
          }
          toPrice-=used;
          if (!toPrice) break;
        }
        if (!toPrice && validMoney(recorded+proxy)) {
          cost+=recorded+proxy;units+=row.quantity;
          if (hasKnown) matched++;
          if (hasProxy) estimated++;
          continue;
        }
      }
      if (!avg || !validMoney(avg.price)) {missing++;continue;}
      cost+=row.quantity*avg.price;units+=row.quantity;estimated++;
    }
    return {cost,missing,units,matched,estimated};
  }
  function purchaseEstimates(entries) {
    const totals={};
    const windowStart=Math.floor((Date.now()-7*86400000)/1000);
    for (const row of entries) {
      if (row.kind!=='purchase' || row.timestamp<windowStart) continue;
      const p=row.payload?.data;
      const id=Number(p?.item), qty=Number(p?.quantity), cost=Number(p?.cost_total);
      if (!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(qty)||qty<=0||!validMoney(cost)||
          (validMoney(p.cost_each) && p.cost_each*qty !== cost)) continue;
      if (!totals[id]) totals[id]={spent:0,units:0};
      totals[id].spent += cost; totals[id].units += qty;
    }
    return Object.fromEntries(Object.entries(totals).map(([id,v])=>[id,{price:v.spent/v.units,units:v.units}]));
  }
  // Rolling Xanax cost model. The first observed inventory is a cost-UNKNOWN
  // opening balance, never a fictional zero balance. From that point forward,
  // actual purchase prices are retained only when every recorded quantity
  // movement reconciles against a subsequent fresh inventory snapshot.
  // This still cannot guarantee coverage of market/bazaar/gift movements.
  function validCostAnchor(anchor, id) {
    return !!anchor && anchor.schema===1 && anchor.selfId===id &&
      Number.isSafeInteger(anchor.owned) && anchor.owned>=0 &&
      Number.isFinite(anchor.checkedAt) && anchor.checkedAt>0 &&
      Array.isArray(anchor.lots) && anchor.lots.every(l=>
        Number.isSafeInteger(l.qty) && l.qty>0 &&
        (l.unit===null || validMoney(l.unit))) &&
      anchor.lots.reduce((sum,l)=>sum+l.qty,0)===anchor.owned;
  }
  function rollForwardXanaxCost(entries, metadata) {
    // A successful Drug scan that contains no Xanax proves a zero balance;
    // this can establish a useful fresh zero-cost starting point.
    let item=inventoryItems().get(206);
    if (!item && Array.isArray(state.inventory?.byCategory?.Drug?.items)) {
      const snap=state.inventory.byCategory.Drug;
      item={owned:0,checkedAt:inventoryTimestamp(snap)||0};
    }
    if (!item || !Number.isSafeInteger(item.owned) || item.owned<0 ||
        !Number.isFinite(item.checkedAt) || item.checkedAt<=0 ||
        (Date.now()-item.checkedAt)>90*60_000 ||
        !Number.isSafeInteger(state.selfId) || state.selfId<=0) return null;

    const baseline=()=>({schema:1,selfId:state.selfId,owned:item.owned,
      checkedAt:item.checkedAt,lots:item.owned?[{qty:item.owned,unit:null}]:[]});
    const saveAnchor=(anchor)=>{
      state.costAnchor=anchor;write(STORE.costAnchor,anchor);return anchor;
    };
    let anchor=state.costAnchor;
    if (!validCostAnchor(anchor,state.selfId) || anchor.checkedAt>item.checkedAt)
      return saveAnchor(baseline());
    if (anchor.checkedAt===item.checkedAt)
      return anchor.owned===item.owned?anchor:saveAnchor(baseline());

    // Do not advance an anchor while an import is still incomplete. A gap in
    // any source makes a recorded-price allocation unsafe.
    for (const source of ['purchases','consumption','trades']) {
      const meta=metadata.find(m=>m.key==='stream:'+source);
      if (!meta?.backfillDone || meta.updatePath ||
          !Number.isFinite(meta.lastSyncAt) || meta.lastSyncAt<item.checkedAt) return null;
    }

    const until=Math.floor(item.checkedAt/1000);
    const after=Math.floor(anchor.checkedAt/1000);
    const details=new Map(entries.filter(e=>e.kind==='detail' &&
      e.payload?.id!==undefined).map(e=>[String(e.payload.id),e.payload]));
    const movements=[];
    const add=(at,key,qty,spent)=>{
      if (!timeInt(at) || !Number.isSafeInteger(qty) || !qty ||
          (qty>0 && (!validMoney(spent) || !Number.isFinite(spent/qty)))) return false;
      if (at<=after || at>until) return true;
      movements.push({at,key,qty,unit:qty>0?spent/qty:null});
      return true;
    };
    for (const row of entries) {
      if (!timeInt(row.timestamp)) continue;
      if (row.kind==='purchase') {
        if (row.timestamp<=after || row.timestamp>until) continue;
        const p=row.payload?.data;
        if (Number(p?.item)!==206) continue;
        const qty=Number(p.quantity),spent=Number(p.cost_total);
        if (!Number.isSafeInteger(qty)||qty<=0 || !validMoney(spent) ||
            (validMoney(p.cost_each) && Math.abs(p.cost_each*qty-spent)>0.01) ||
            !add(row.timestamp,row.key,qty,spent)) return saveAnchor(baseline());
      } else if (row.kind==='consumption') {
        if (row.timestamp<=after || row.timestamp>until) continue;
        const logType=Number(row.payload?.details?.id);
        if (![2290,2291].includes(logType) || !add(row.timestamp,row.key,-1,0))
          return saveAnchor(baseline());
      } else if (row.kind==='trade') {
        const trade=details.get(String(row.payload?.id));
        if (!trade || !Array.isArray(trade.items) || !timeInt(trade.completed_at)) {
          // A trade with incomplete details must not silently be skipped.
          if (row.timestamp>after && row.timestamp<=until) return saveAnchor(baseline());
          continue;
        }
        if (trade.completed_at<=after || trade.completed_at>until) continue;
        let inbound=0,outbound=0,paid=0,received=0,complex=false;
        for (const part of trade.items) {
          const owner=Number(part?.user_id);
          if (!Number.isSafeInteger(owner) || owner<=0) {complex=true;break;}
          if (part.type==='Item') {
            const id=Number(part.details?.id),qty=part.details?.amount;
            if (!Number.isSafeInteger(id) || id<=0 ||
                !Number.isSafeInteger(qty) || qty<=0) {complex=true;break;}
            if (id===206) {
              if (owner===state.selfId) outbound+=qty;
              else inbound+=qty;
            } else complex=true;
          } else if (part.type==='Money') {
            if (!validMoney(part.details?.amount)) {complex=true;break;}
            if (owner===state.selfId) paid+=part.details.amount;
            else received+=part.details.amount;
          } else complex=true;
        }
        if (!inbound && !outbound) continue;
        if (complex || (inbound>0 && outbound>0)) return saveAnchor(baseline());
        if (inbound) {
          if (!(paid>0) || received>0 ||
              !add(trade.completed_at,row.key,inbound,paid)) return saveAnchor(baseline());
        } else if (!add(trade.completed_at,row.key,-outbound,0)) return saveAnchor(baseline());
      }
    }
    movements.sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));
    const lots=anchor.lots.map(l=>({...l}));
    let remaining=anchor.owned;
    for (let i=0;i<movements.length;i++) {
      const move=movements[i];
      // Same-second mixed directions cannot be ordered defensibly.
      if (i && move.at===movements[i-1].at &&
          Math.sign(move.qty)!==Math.sign(movements[i-1].qty)) return saveAnchor(baseline());
      if (move.qty>0) {lots.push({qty:move.qty,unit:move.unit});remaining+=move.qty;}
      else {
        if (remaining < -move.qty) return saveAnchor(baseline());
        let remove=-move.qty;
        while(remove) {
          const lot=lots[0];
          if (!lot) return saveAnchor(baseline());
          const taken=Math.min(remove,lot.qty);
          lot.qty-=taken;remove-=taken;
          if (!lot.qty) lots.shift();
        }
        remaining+=move.qty;
      }
    }
    // A discrepancy means missing/ambiguous acquisition or disposal records.
    // Reset to unknown, never present a false reconstructed value.
    if (remaining!==item.owned) return saveAnchor(baseline());
    return saveAnchor({schema:1,selfId:state.selfId,
      checkedAt:item.checkedAt,owned:item.owned,lots});
  }

  /** Current rented property uses /user/property ID to match extended /user/properties. */
  function parseProperty(current, listing) {
    if (!current?.property || !Array.isArray(listing?.properties)) throw new Error('Property details missing.');
    const p0=current.property;
    const prop=listing.properties.find(p=>Number(p.id)===Number(p0.id)) ||
      listing.properties.find(p=>p.status==='rented' && Number(p.id)===Number(p0.id));
    if (!prop) throw new Error('The current rental is not visible in user/properties. Use housing overrides.');
    // Torn v2 supplies upkeep as {property, staff}. A scalar value from an
    // older response cannot establish the staff-inclusive daily total.
    const u=prop.upkeep;
    const fullUpkeep=!!u && typeof u==='object' && !Array.isArray(u) &&
      Number.isSafeInteger(u.property) && u.property>=0 &&
      Number.isSafeInteger(u.staff) && u.staff>=0 &&
      Number.isSafeInteger(u.property+u.staff);
    return {id:prop.id, name:typeof prop.property==='string'?prop.property:(typeof prop.property?.name==='string'?prop.property.name:'Property '+String(prop.id)),
      rentTotal:validMoney(prop.cost)?prop.cost:null,
      duration:Number.isSafeInteger(prop.rental_period)?prop.rental_period:null,
      daysRemaining:Number.isSafeInteger(prop.rental_period_remaining)?prop.rental_period_remaining:null,
      upkeep:fullUpkeep?(u.property+u.staff):null,
      upkeepProperty:fullUpkeep?u.property:null,
      upkeepStaff:fullUpkeep?u.staff:null,
      upkeepVerified:fullUpkeep};
  }
  function parseStockSnapshots(user,market) {
    if (!Array.isArray(user?.stocks) || !Array.isArray(market?.stocks)) throw new Error('Stock data format was not recognized.');
    const holdings=user.stocks.map(s=>({id:Number(s.id),shares:Number(s.shares)}));
    const quotes=market.stocks.map(s=>({id:Number(s.id),name:String(s.name||''),acronym:String(s.acronym||''),price:num(s.market?.price)}));
    if (holdings.some(s=>!Number.isSafeInteger(s.id)||!Number.isSafeInteger(s.shares)||s.shares<0))
      throw new Error('Unexpected stock holdings data.');
    return {at:Date.now(),holdings,quotes};
  }
  async function refreshNow() {
    if(state.busy)return;
    state.busy=true;state.error='';state.message='Checking your money, stocks and home…';render();
    const problems=[];
    try {
      if(!state.apiKey)throw new Error('No API key saved. Open Settings and save one.');
      const response=await request('/user/money');
      const m=verifiedMoney(response), at=Date.now();
      state.money={at,data:m};write(STORE.money,state.money);
      state.lastFullRefresh=at;
      const tasks=await Promise.allSettled([
        request('/user/property'),request('/user/properties'),
        request('/user/stocks'),request('/torn/stocks'),
        fetchInventoryCategory('Drug'),
      ]);
      const [home,properties,holdings,market,drugs]=tasks;
      if(home.status==='fulfilled' && properties.status==='fulfilled') {
        try {state.property={at:Date.now(),data:parseProperty(home.value,properties.value)};write(STORE.property,state.property);delete state.optionalErrors.property;}
        catch(err){state.property=null;write(STORE.property,null);problems.push('Home: '+err.message);state.optionalErrors.property=err.message;}
      } else {
        const why=[home,properties].filter(x=>x.status==='rejected').map(x=>x.reason.message).join('; ');
        state.property=null;write(STORE.property,null);state.optionalErrors.property=why; problems.push('Home: '+why);
      }
      if(holdings.status==='fulfilled' && market.status==='fulfilled') {
        try {state.stocks=parseStockSnapshots(holdings.value,market.value);write(STORE.stocks,state.stocks);delete state.optionalErrors.stocks;}
        catch(err){state.stocks=null;write(STORE.stocks,null);state.optionalErrors.stocks=err.message;problems.push('Stocks: '+err.message);}
      } else {
        const why=[holdings,market].filter(x=>x.status==='rejected').map(x=>x.reason.message).join('; ');
        state.stocks=null;write(STORE.stocks,null);state.optionalErrors.stocks=why;problems.push('Stocks: '+why);
      }
      if(drugs.status==='fulfilled') {
        const tally=drugTally(drugs.value.items);
        state.drugs={at:drugs.value.cacheTime,checkedAt:Date.now(),quantity:tally.owned,factionQuantity:tally.faction,drugItems:drugs.value.items};
        write(STORE.drugs,state.drugs);
        rememberCategory('Drug',drugs.value);
      } else problems.push('Xanax: '+drugs.reason.message);
      // Refresh only categories the user has explicitly opted into selling.
      // Drug was already fetched above. A full inventory scan is always manual.
      const knownItems=inventoryItems();
      const selected=new Set();
      for (const id of Object.keys(state.saleRules)) {
        const category=knownItems.get(Number(id))?.category || state.marketQuotes[id]?.itemType;
        if (category!=='Drug' && CONFIG.CATEGORIES.includes(category)) selected.add(category);
      }
      for (const category of selected) {
        try {rememberCategory(category,await fetchInventoryCategory(category));}
        catch(err){problems.push(category+' inventory: '+err.message);}
      }
      // Unknown item categories cannot be queried individually. A manual
      // category scan can verify their quantities or absence without guessing.

      saveSnapshot(m,at);
      state.lastRefreshError='';
      state.message=problems.length?'Money updated. Some information needs attention: '+problems.join(' | '):'';
    } catch(err){state.error=err.message;state.lastRefreshError=err.message;state.message='Could not update money.';}
    finally{state.busy=false;render();}
  }

  let restoreFocusTo=null;
  function hasUnsavedChanges(){return state.settingsDirty||state.saleDirty||state.apiDirty;}
  function confirmDiscard(){
    if(!hasUnsavedChanges())return true;
    if(!confirm('You have unsaved changes. Discard them?'))return false;
    state.settingsDirty=false;state.saleDirty=false;state.apiDirty=false;
    state.preserveSaleDrafts=false;
    return true;
  }
  function show() {
    restoreFocusTo=document.activeElement instanceof HTMLElement?document.activeElement:null;
    state.open = true;
    state.tab = state.apiKey ? state.tab : 'settings';
    // Explicit inline styles prevent Shadow DOM's :host reset from defeating [hidden].
    host.hidden = false;
    host.style.display = 'block';
    host.style.pointerEvents = 'auto';
    render();
    main.querySelector('[role=tab][aria-selected=true]')?.focus({preventScroll:true});
    if (!state.evidence) void loadEvidenceSummary();
    if (state.apiKey && !state.refreshAllBusy && (!state.money || Date.now() - state.money.at > CONFIG.REFRESH_MINUTES * 60_000)) void refreshNow();
    if (state.apiKey && !state.refreshAllBusy) void refreshMarketForIds(Object.keys(state.saleRules).map(Number));
  }
  function hide() {
    if(!confirmDiscard())return;
    state.open = false;
    host.hidden = true;
    host.style.pointerEvents = 'none';
    host.style.display = 'none';
    if(restoreFocusTo?.isConnected)restoreFocusTo.focus({preventScroll:true});
  }

  const host = document.createElement('div');
  host.id = 'tf-dashboard-root';
  host.hidden = true;
  // IMPORTANT: [hidden] alone can be overridden by the :host{all:initial}
  // rule below. Keep the entire screen overlay non-rendered/non-interactive
  // until the user explicitly opens it.
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:none;pointer-events:none;';
  const shadow = host.attachShadow({mode: 'closed'});
  document.documentElement.appendChild(host);
  const css = document.createElement('style');
  css.textContent = `
    :host{all:initial;color-scheme:dark;--bg:#08050D;--surface:#12091F;--panel:#201033;--b:#59238A;--muted:#D8AAFA;--txt:#F7F2FC;--accent:#B32BFF;--positive:#52FF91;--negative:#FF456D;font-family:system-ui,Segoe UI,Arial,sans-serif}
    :host([hidden]){display:none!important;pointer-events:none!important}
    *,*:before,*:after{box-sizing:border-box}
    ::selection{background:#59238A;color:var(--txt)}
    :is(.body,.scroller){overscroll-behavior:contain}
    :is(.body,.scroller)::-webkit-scrollbar{width:10px;height:10px}
    :is(.body,.scroller)::-webkit-scrollbar-thumb{background:#59238A;border:2px solid var(--bg);border-radius:12px}
    :is(.body,.scroller)::-webkit-scrollbar-track{background:var(--bg)}
    .shade{position:fixed;inset:0;background:#000a;display:flex;align-items:center;justify-content:center;padding:12px;color:var(--txt);font:14px/1.45 system-ui,Segoe UI,Arial,sans-serif}
    /* Fixed dimensions across tabs. Only the content panel scrolls. */
    .shell{background:var(--bg);width:min(840px,calc(100vw - 24px));height:min(1000px,calc(100vh - 20px));height:min(1000px,calc(100dvh - 20px));min-height:0;border:1px solid var(--b);border-radius:13px;box-shadow:0 18px 60px #000b;display:flex;flex-direction:column;overflow:hidden}
    .head{display:flex;align-items:center;gap:10px;padding:16px 20px;border-bottom:1px solid var(--b);background:#12091F}
    .title{font-size:19px;line-height:1.25;font-weight:750;flex:1;margin:0;letter-spacing:-.015em}.refresh-all{font-size:12px;font-weight:600;padding:6px 9px;white-space:nowrap;background:transparent;border-color:#452365}.refresh-all:hover{background:#201033}.pill{border:1px solid var(--b);border-radius:99px;padding:4px 9px;color:var(--muted);font-size:11px}
    button{font:inherit;cursor:pointer;border:1px solid var(--b);background:#201033;color:var(--txt);padding:8px 11px;border-radius:7px;touch-action:manipulation;transition:background-color .16s ease,border-color .16s ease}
    button:hover{background:#392052;border-color:var(--accent)}button:active{background:#59238A}
    button.primary{background:#59238A;border-color:#B32BFF;color:#fff;font-weight:650}button.primary:hover{background:#7229B1}
    :is(button,input,select,summary,[role=tab]):focus-visible{outline:2px solid #D066FF;outline-offset:3px}
    button:disabled{opacity:.58;cursor:wait}input:disabled,select:disabled{opacity:.65;cursor:not-allowed}
    .close{font-size:18px;padding:4px 11px}
    .tabs{display:flex;border-bottom:1px solid var(--b);gap:5px;padding:8px 16px 0}
    .tabs button{border-radius:7px 7px 0 0;background:transparent;border-bottom:2px solid transparent;padding:9px 13px 8px}.tabs button.active{background:var(--panel);color:#fff;border-bottom-color:var(--accent);font-weight:650}
    .body{padding:16px 20px;overflow-y:auto;scrollbar-gutter:stable;flex:1;min-height:0;min-width:0}
    h2{font-size:15px;font-weight:700;margin:0 0 10px;letter-spacing:-.01em;text-wrap:balance}p{margin:7px 0 12px;line-height:1.5}small,.hint{color:var(--muted);font-size:12px;line-height:1.5}
    .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
    .tile{background:var(--surface);border:1px solid #40205F;border-radius:9px;padding:12px;min-width:0}
    .hero{grid-column:1/-1;background:var(--panel);border-color:var(--b)}.value{font-size:29px;font-weight:750;overflow-wrap:anywhere;margin:3px 0}.metric{font-size:18px;font-weight:700;overflow-wrap:anywhere;margin-top:4px}.label{font-size:12px;color:var(--muted)}
    .section{margin-top:17px;padding-top:14px;border-top:1px solid #452365}.flex{display:flex;gap:9px;align-items:center;flex-wrap:wrap}.push{margin-left:auto}
    .muted{color:var(--muted)}.notice{border:1px solid var(--b);border-radius:8px;padding:11px 12px;background:#201033;margin-bottom:12px;line-height:1.5}
    .notice.warn{border-color:#B32BFF}.notice.error{border-color:#FF456D}.good{color:#52FF91}.danger{color:#FF456D}
    .kv{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px 14px;margin:13px 0;align-items:center}
    .kv>*{border-bottom:1px solid #452365;padding-bottom:6px}.kv strong{text-align:right;overflow-wrap:anywhere}
    .bar{height:9px;border-radius:20px;background:#12091F;overflow:hidden}.bar>span{height:100%;display:block;background:#B32BFF}
    input,select{background:#12091F;border:1px solid #59238A;color:var(--txt);border-radius:7px;padding:9px;width:100%;font:inherit;min-width:0;caret-color:#D066FF}
    input:hover,select:hover{border-color:#9252C5}input::placeholder{color:#C58EDC;opacity:1}
    .field{display:block;padding:8px 0}.field label{display:block;font-weight:600;font-size:13px;margin-bottom:5px}.field small{display:block;margin-top:4px}
    .settingsgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 17px}
    .check{display:flex;gap:8px;align-items:center;margin:9px 0}.check input{width:auto}
    .buttonbar{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
    .scroller{overflow:auto;max-height:310px;border:1px solid var(--b);border-radius:7px}
    tr[hidden]{display:none!important}
    table{width:100%;border-collapse:collapse;font-size:12px;white-space:nowrap}th,td{padding:8px 10px;text-align:right;border-bottom:1px solid var(--b)}th:first-child,td:first-child{text-align:left}th{position:sticky;top:0;background:#12091F}
    .line{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
    .inline-note{color:var(--muted);font-size:12px}
    .filterbar{display:grid;grid-template-columns:minmax(150px,1fr) minmax(150px,1.2fr);gap:10px;margin:12px 0}
    .filterbar label{display:block;font-size:12px;color:var(--muted);margin-bottom:4px}
    .visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
    details.fold{border-top:1px solid var(--b);margin-top:14px;padding-top:12px}
    details.fold summary{cursor:pointer;font-weight:650;padding:7px 0;list-style-position:inside;touch-action:manipulation}details.fold summary:hover{color:#D066FF}
    details.fold .kv{margin:9px 0}
    .bankbox{margin-top:14px;border-top:1px solid var(--b);padding-top:12px}
    .footer{font-size:11px;color:var(--muted);padding:10px 18px;border-top:1px solid #452365;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
    .sale-list{display:flex;flex-direction:column;gap:7px;margin:8px 0}
    .sale-item-card{border:1px solid #452365;border-radius:9px;padding:10px 12px;background:var(--surface);min-width:0}
    .sale-item-card .sale-name{margin:0}
    .sale-item-card .sale-subline{margin:0 0 4px}
    .sale-item-card[hidden]{display:none!important}
    .sale-header{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
    .sale-name{margin:0;font-size:14px;min-width:0}.sale-name strong{overflow-wrap:anywhere}
    .sale-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:5px 0 7px}
    .sale-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 14px}
    .sale-info{display:flex;flex-direction:column;gap:2px;min-width:0;text-align:left}
    .sale-info.sale-net{text-align:center}
    .sale-info.sale-quantity{text-align:right}
    .sale-info strong{font-size:16px;overflow-wrap:anywhere}
    .sale-info strong.sale-net-price{color:#52FF91}
    .sale-info strong.sale-net-price.unavailable{color:var(--txt)}
    .sale-info small,.sale-field small{line-height:1.25;overflow-wrap:anywhere}
    .sale-field{display:flex;flex-direction:column;gap:3px;min-width:0}
    .sale-field input{min-width:0;padding:6px 9px}.sale-label{font-size:12px;color:var(--muted)}
    .sale-result{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:8px;padding-top:7px;border-top:1px solid #452365}
    .sale-result strong{color:var(--txt);font-size:17px;overflow-wrap:anywhere;text-align:right}.sale-result strong.good{color:#52FF91}
    .sale-pagination{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
    .sale-pagination button{padding:6px 10px}
    .save-indicator{color:#D8AAFA;font-size:12px;align-self:center}.save-indicator[hidden]{display:none!important}
    .activity-summary{background:var(--surface);border:1px solid #452365;border-radius:9px;padding:6px 14px;margin:13px 0}
    .kv-pair{display:flex;align-items:baseline;justify-content:space-between;gap:14px;padding:9px 0;border-bottom:1px solid #452365}
    .kv-pair:last-child{border-bottom:none}.kv-pair strong{font-variant-numeric:tabular-nums;font-size:15px}
    .coverage-line{margin:0 0 8px;padding-bottom:8px;border-bottom:1px solid #452365}
    :is(.metric,.value,.sale-result strong,.sale-info strong,.kv strong,td,.pill){font-variant-numeric:tabular-nums}
    @media(max-width:390px){.sale-fields{grid-template-columns:1fr}.sale-stats{gap:5px}.sale-info strong{font-size:14px}}
    @media(prefers-reduced-motion:reduce){button{transition:none}}
    @media(max-width:550px){.shade{padding:0}.shell{width:100vw;height:100vh;height:100dvh;border-radius:0}.body{padding:13px}.head{padding:12px}.grid,.settingsgrid,.filterbar{grid-template-columns:1fr}.hero{grid-column:1}.value{font-size:23px}.footer{padding:9px 12px}}
  `;
  const main = document.createElement('div');
  shadow.append(css, main);

  function entry(label, value) { return `<div>${textHtml(label)}</div><strong>${textHtml(value)}</strong>`; }
  function tile(label, value, hint = '', tone = '') {
    return `<div class="tile"><div class="label">${textHtml(label)}</div><div class="metric ${tone==='positive'?'good':tone==='negative'?'danger':''}">${textHtml(value)}</div>${hint ? `<small>${textHtml(hint)}</small>` : ''}</div>`;
  }
  function inventoryFreshness() {
    if (!state.drugs) return 'Not checked';
    if (!Number.isFinite(state.drugs.at)) return 'Torn did not provide an inventory timestamp. Inventory may be cached for about 15 minutes.';
    const age = Math.max(0, Math.floor((Date.now() - state.drugs.at) / 60_000));
    const approx = Math.max(0, 15 - age);
    return 'As of ' + dateUTC(state.drugs.at) + ' · ' + age + 'm old · Torn cache ~15 minutes' +
      (age < 15 ? ' (about ' + approx + 'm left)' : '');
  }
  function saleOverview() {
    const rows=classifiedInventory();
    const totals=costReferenceForSale(rows);
    const ready=rows.filter(r=>r.quantity!==null);
    const saleable=ready.reduce((n,r)=>n+r.quantity,0);
    const xanax=rows.find(r=>r.id===206);
    let potential=0,pricedCount=0,unpriced=0;
    for (const row of ready) {
      if (!row.quantity) continue;
      const pricing=saleNetPrice(row.id);
      if (!pricing) {unpriced++;continue;}
      potential+=row.quantity*pricing.price;pricedCount++;
    }
    const unknown=rows.some(r=>r.quantity===null);
    const xanaxCost=xanax?.quantity!==null ? state.purchasePriceEstimates[206] : null;
    const xanaxLine=xanax ? 'Xanax: '+(xanax.quantity===null?'inventory needs refreshing':
      intFmt(xanax.item.owned)+' owned − '+intFmt(xanax.rule.reserve)+' kept = '+intFmt(xanax.quantity)+' For Sale') : '';
    return `<div class="section"><div class="line"><h2>For Sale inventory</h2><small>Only items you select</small></div>
      <div class="grid">
        ${tile('Items selected',intFmt(rows.length),'Everything else is excluded')}
        ${tile('Units you can sell',unknown?'Quantity not checked':intFmt(saleable),unknown?'Scan inventory to check selected items':'After quantities you keep')}
        ${tile('Estimated inventory cost',totals.units?moneyFmt(totals.cost):'Not established',
          totals.missing?'Some purchase costs or counts are unknown':totals.matched&&!totals.estimated?'Recorded purchases, FIFO estimate':totals.matched?'Recorded FIFO and recent-price estimates':'Recent purchase prices, not verified cost basis')}
        ${tile('Estimated sale proceeds',pricedCount?moneyFmt(potential):saleable===0&&!unknown?'$0':'Unavailable',
          unpriced?unpriced+' selected items lack usable prices':'Based on market quotes or your net-price overrides',pricedCount?'positive':'')}
      </div>
      ${xanaxLine?`<p class="hint">${textHtml(xanaxLine)}. ${textHtml(inventoryFreshness())}</p>`:''}
      ${xanaxCost && xanax?.quantity?`<p class="hint">Xanax acquisition reference: ${moneyFmt(xanaxCost.price)} each from recent purchases (not matched cost basis).</p>`:''}
      <small>Sale proceeds are estimates, not available cash. Market asking prices are reduced by ${intFmt(state.cfg.marketDiscountPct)}% unless a manual net price is set. Only For Sale items count.</small></div>`;
  }
  function overview() {
    if (!state.money) return '<div class="notice">No balances yet. Open Settings, save your API key, then refresh.</div>';
    const b=computeBudget(state.money.data,state.cfg), h=b.housing, st=b.stock;
    const ageMin=Math.floor((Date.now()-state.money.at)/60_000);
    const stale=ageMin>Math.max(60,CONFIG.REFRESH_MINUTES*3);
    const progress=Math.min(100,state.cfg.bankCapGoal?100*b.bankPrincipal/state.cfg.bankCapGoal:0);
    const numStock=st.ready?moneyFmt(st.net):'Unavailable';
    const rentDays=h.daysRemaining===null?'Unknown':h.daysRemaining+' day'+(h.daysRemaining===1?'':'s');
    const rentTarget=h.rentShare===null?'Unknown':moneyFmt(h.rentShare);
    const fullFunds=b.ready?moneyFmt(b.totalFunds):'Unavailable';
    const stockAndCash=b.ready?moneyFmt(b.liquid)+' cash + '+moneyFmt(st.net)+' stocks after fees':'Refresh cash and stocks.';
    const bankFunds=b.ready?moneyFmt(b.existing?b.surplus:b.investable):'Unavailable';
    const bankCalculation=b.ready?moneyFmt(b.totalFunds)+' total − '+moneyFmt(b.reserves)+' set aside':'Refresh cash and stocks.';
    const bankLabel=b.existing?'Extra after planned expenses':'Could add to bank';
    const nextBank=b.ready?Math.min(state.cfg.bankCapGoal, b.bankPrincipal+(b.bankProfit||0)+b.surplus):null;
    const problem=!st.ready?st.reason:b.unknown.length?'The following account balances could not be verified: '+b.unknown.join(', '):'';
    const reserveRows=[
      entry('Next rent (your share)',h.rentShare===null?'Unknown':moneyFmt(h.rentShare)),
      entry('30 days of upkeep (your share)',h.upkeepShare===null?'Unknown':moneyFmt(h.upkeepShare)),
      ...(h.usingFallback?[entry('Housing estimate used',moneyFmt(h.reserve))]:[]),
      entry('Trading cash',moneyFmt(state.cfg.tradingCash)),
      entry('Emergency cash',moneyFmt(state.cfg.emergencyReserve)),
      ...(state.cfg.extraCommitted?[entry('Other upcoming bills',moneyFmt(state.cfg.extraCommitted))]:[]),
      entry('Total planned cash needs',moneyFmt(b.reserves)),
    ].join('');
    const stockRows=st.ready?st.items.map(x=>entry((x.acronym||x.name)+' ('+intFmt(x.shares)+' shares)',moneyFmt(x.gross))).join(''):'';
    const cashRows=b.parts.map(([label,value])=>entry(label,moneyFmt(value))).join('');
    return `
      ${stale?'<div class="notice warn">Money figures are over an hour old. Refresh before making decisions.</div>':''}
      ${state.lastRefreshError?`<div class="notice warn">Refresh failed: ${textHtml(state.lastRefreshError)}</div>`:''}
      ${!b.ready?`<div class="notice warn">${textHtml(problem)}</div>`:''}
      <div class="grid">
        <div class="tile hero"><div class="label">Cash + stocks if sold</div><div class="value">${fullFunds}</div>
          <small>${textHtml(stockAndCash)}. Stocks are not cash until sold.</small></div>
        ${tile('Cash',moneyFmt(b.liquid),b.parts.map(([name])=>name).join(' + '))}
        ${tile('Stocks after selling fee',numStock,st.ready?'Estimated proceeds, not guaranteed':'Check stock access or refresh prices')}
        ${tile('Next PI rent',rentDays,rentTarget==='Unknown'?'Cost not available':'Your share: '+rentTarget)}
        ${tile(bankLabel,bankFunds,b.ready?(b.existing?'Potential cash after selling stocks and setting aside bills and reserves':'If stocks are sold; after bills and reserves'):'Need updated cash and stocks',b.ready&&b.surplus===0?'negative':'')}
      </div>
      ${saleOverview()}
      <div class="bankbox"><div class="line"><strong>City Bank</strong><small>${moneyFmt(b.bankPrincipal)} / ${moneyFmt(state.cfg.bankCapGoal)}</small></div>
        <div class="bar" style="margin:10px 0"><span style="width:${progress.toFixed(2)}%"></span></div>
        ${b.existing?`<small>Principal: ${moneyFmt(b.bankPrincipal)} · Interest: ${b.bankProfit===null?'Unknown':moneyFmt(b.bankProfit)} · Ends: ${b.bankMaturity?dateUTC(b.bankMaturity):'Unknown'}</small>${b.ready && b.bankProfit!==null?`<p class="hint">Possible next bank amount: <strong>${moneyFmt(nextBank)}</strong>, if stocks are sold and balances stay the same. Includes current bank principal and interest.</p>`:''}`:''}</div>
      <div class="section line"><small>Cash checked ${dateUTC(state.money.at)} · Stocks checked ${state.stocks?dateUTC(state.stocks.at):'not available'}</small><button data-action="refresh" ${state.busy||state.refreshAllBusy?'disabled':''}>Refresh</button></div>
      <details class="fold"><summary>Housing details</summary><div class="kv">
        ${entry('Total rent',h.rentTotal===null?'Unknown':moneyFmt(h.rentTotal))}
        ${entry('Rent payment',state.cfg.rentShare==='split'?'Half (50%)':'Full (100%)')}
        ${entry('Your next rent',h.rentTotal===null?'Unknown':moneyFmt(h.rentTotal)+' × '+(state.cfg.rentShare==='split'?'50%':'100%')+' = '+rentTarget)}
        ${entry('Lease length',h.duration===null?'Unknown':h.duration+' days')}
        ${entry('Days until renewal',rentDays)}
        ${h.upkeepProperty!==null?entry('Property upkeep / day',moneyFmt(h.upkeepProperty)):''}
        ${h.upkeepStaff!==null?entry('Staff upkeep / day',moneyFmt(h.upkeepStaff)):''}
        ${entry('Full property upkeep / day',h.upkeepTotal===null?'Unknown':moneyFmt(h.upkeepTotal))}
        ${entry('Upkeep payment',state.cfg.upkeepShare==='split'?'Half (50%)':'Full (100%)')}
        ${entry('Your upkeep for 30 days',h.upkeepTotal===null?'Unknown':moneyFmt(h.upkeepTotal)+' × '+(state.cfg.upkeepShare==='split'?'50%':'100%')+' × '+CONFIG.HOUSING_UPKEEP_DAYS+' = '+moneyFmt(h.upkeepShare))}
        ${entry('Housing planning amount',moneyFmt(h.reserve))}
      </div><small>Rent: ${textHtml(h.source)} · Countdown: ${textHtml(h.daysSource)} · Upkeep: ${textHtml(h.upkeepSource)}. When complete API staff costs are available, they replace the conservative fallback.</small></details>
      <details class="fold"><summary>Cash and stocks</summary><div class="kv">${cashRows}${entry('Stocks before sale fee',st.ready?moneyFmt(st.gross):'Unknown')}${st.ready?entry('Estimated fee (0.1%)','−'+moneyFmt(st.fee)):''}${entry('Stock proceeds',numStock)}${b.ready?entry('Total funds',moneyFmt(b.totalFunds)):''}</div>
        ${st.ready && st.items.length?`<div class="section"><strong>Your shares</strong><div class="kv">${stockRows}</div></div>`:''}
        <small>Shares must be sold before you can spend or deposit the proceeds; prices can move. Faction money may require a banker withdrawal.</small></details>
      <details class="fold"><summary>Budget details</summary>
        <p class="hint">Planned cash needs are budgeting amounts, not money moved into another account or proof you've already saved them. They are excluded from the bank estimate to protect your trading and upcoming bills.</p>
        <div class="kv">${reserveRows}</div>
        <small>${h.usingFallback?'Housing uses a fallback estimate; rent and upkeep are not counted again.':'Housing covers next rent and 30 days of upkeep.'} Extra funds after expenses: ${b.ready?textHtml(bankCalculation):'need current figures'}. Values from selling stocks are conditional.</small></details>`;
  }

  // ======================================================================
  // TRANSACTION EVIDENCE: local-only, resumable collection. No profit model yet.
  // ======================================================================
  const LEDGER = Object.freeze({
    DB: 'torn-finance-evidence-v1', VERSION: 1, PAGE: 100,
    MAX_PAGES: 12, MAX_DETAILS: 24,
    streams: Object.freeze([
      {name: 'purchases', kind: 'purchase', endpoint: '/user/log', log: '4201'},
      {name: 'consumption', kind: 'consumption', endpoint: '/user/log', log: '2290,2291'},
      {name: 'trades', kind: 'trade', endpoint: '/user/trades', category: 'finished'},
    ]),
  });
  const positiveInt = n => Number.isSafeInteger(n) && n >= 0;
  const timeInt = n => Number.isSafeInteger(n) && n > 0;
  const financeKey = () => state.importKey || state.apiKey; // legacy different import keys remain usable until the user unifies them
  let evidenceDBPromise;

  function openEvidenceDB() {
    if (evidenceDBPromise) return evidenceDBPromise;
    evidenceDBPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is not available in this browser.'));
      const req = indexedDB.open(LEDGER.DB, LEDGER.VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('entries')) db.createObjectStore('entries', {keyPath: 'key'});
        if (!db.objectStoreNames.contains('metadata')) db.createObjectStore('metadata', {keyPath: 'key'});
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Unable to open transaction database.'));
      req.onblocked = () => reject(new Error('Transaction database is blocked by another open tab.'));
    }).catch(err => { evidenceDBPromise = null; throw err; });
    return evidenceDBPromise;
  }

  async function evidenceRead(storeName, key = null) {
    const db = await openEvidenceDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = key === null ? tx.objectStore(storeName).getAll() : tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Cannot read saved finance evidence.'));
      tx.onabort = () => reject(tx.error || new Error('Evidence read aborted.'));
    });
  }

  async function evidenceSave(entries, meta) {
    const db = await openEvidenceDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['entries', 'metadata'], 'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error('Unable to save finance evidence.'));
      tx.onerror = () => {}; // Transaction abort reports the failure once.
      for (const entry of entries) tx.objectStore('entries').put(entry);
      if (meta) tx.objectStore('metadata').put(meta);
    });
  }

  // Only follow Torn-generated, same-host URLs for the intended data stream.
  // Never allow API keys, redirects to other endpoints, or unexpected filters.
  function allowedHistoryPath(path, stream) {
    if (typeof path !== 'string' || path.length > 600) throw new Error('Invalid history request path.');
    const input = path.startsWith('/user/') ? '/v2' + path : path;
    const u = new URL(input, 'https://api.torn.com');
    if (u.origin !== 'https://api.torn.com' || u.username || u.password || u.hash) throw new Error('Blocked unsafe history URL.');
    if (u.pathname !== '/v2' + stream.endpoint) throw new Error('History URL targeted another endpoint.');
    const names = stream.log ? ['log', 'limit', 'from', 'to', 'nanostamp', 'sort'] : ['cat', 'limit', 'from', 'to', 'sort'];
    for (const [key, value] of u.searchParams) {
      if (!names.includes(key) || value.length > 120) throw new Error('Unexpected history query parameter.');
    }
    if (stream.log && u.searchParams.get('log') !== stream.log) throw new Error('History log filters changed unexpectedly.');
    if (stream.category && u.searchParams.get('cat') !== stream.category) throw new Error('History trade category changed unexpectedly.');
    if (u.searchParams.get('limit') !== String(LEDGER.PAGE)) throw new Error('Unexpected history page limit.');
    for (const key of ['from', 'to']) {
      const value = u.searchParams.get(key);
      if (value !== null && !/^\d{1,11}$/.test(value)) throw new Error('Invalid history date boundary.');
    }
    const nano = u.searchParams.get('nanostamp');
    if (nano !== null && !/^\d{1,22}$/.test(nano)) throw new Error('Invalid history nanostamp.');
    if (u.searchParams.get('sort') !== null && !['ASC', 'DESC'].includes(u.searchParams.get('sort'))) throw new Error('Unexpected history sorting.');
    return u.pathname.slice(3) + u.search;
  }

  function historyStartPath(stream, since = null) {
    const query = stream.log ? 'log=' + stream.log : 'cat=' + stream.category;
    const from = timeInt(since) ? '&from=' + since : '';
    return stream.endpoint + '?' + query + '&limit=' + LEDGER.PAGE + from;
  }

  function historyFallbackPath(stream, oldestTimestamp, since = null, inclusive = true) {
    const cutoff = Math.max(0, oldestTimestamp - (inclusive ? 0 : 1));
    return historyStartPath(stream, since) + '&to=' + cutoff;
  }

  function parseHistoryPage(body, stream) {
    const values = stream.log ? body?.log : body?.trades;
    if (!Array.isArray(values) || !body?._metadata || !body._metadata.links) throw new Error('Unexpected ' + stream.name + ' API response.');
    const entries = [];
    const seen = new Set();
    let oldest = Infinity, newest = 0;
    for (const value of values) {
      const id = value?.id;
      const timestamp = value?.timestamp;
      if ((typeof id !== 'string' && !positiveInt(id)) || !String(id) || !timeInt(timestamp))
        throw new Error('Missing unique ID or timestamp in ' + stream.name + '.');
      if (stream.log && !stream.log.split(',').includes(String(value.details?.id)))
        throw new Error('Unexpected log type in ' + stream.name + '.');
      if (stream.category && !timeInt(value.completed_at))
        throw new Error('Non-finished trade in completed-trades history.');
      const key = stream.kind + ':' + String(id);
      if (seen.has(key)) throw new Error('Duplicate ID within ' + stream.name + ' API page.');
      seen.add(key);
      oldest = Math.min(oldest, timestamp);
      newest = Math.max(newest, timestamp);
      // Original response is stored for future normalization/reconciliation.
      entries.push({key, kind: stream.kind, timestamp, payload: value});
    }
    return {entries, oldest, newest, count: values.length, link: body._metadata.links.prev || null};
  }

  function nextHistoryPath(stream, page, since) {
    if (!page.count) return null;
    if (page.link) {
      // Link must remain in the selected stream and preserve filters.
      return allowedHistoryPath(page.link, stream);
    }
    // Inclusive overlap ensures records sharing the boundary second are not
    // silently dropped. No-progress pages stop with an explicit warning.
    if (page.count === LEDGER.PAGE) return historyFallbackPath(stream, page.oldest, since, true);
    return historyFallbackPath(stream, page.oldest, since, false);
  }

  function initialStreamMeta(stream) {
    return {key: 'stream:' + stream.name, newest: null,
      backfillPath: historyStartPath(stream), backfillDone: false,
      lastSyncAt: null, warning: '', pages: 0};
  }

  async function syncHistoryStream(stream) {
    const original = await evidenceRead('metadata', 'stream:' + stream.name);
    const meta = original ? {...original} : initialStreamMeta(stream);
    let pages = 0, collected = 0;
    const key = financeKey();
    const known = new Set((await evidenceRead('entries')).filter(r => r.kind === stream.kind).map(r => r.key));

    // Incremental catch-up is checkpointed independently of the backfill.
    // A crash or page cap must never advance the high-water mark past missing pages.
    if (timeInt(meta.newest)) {
      const since = Math.max(1, meta.updateSince || meta.newest - 1);
      let path = meta.updatePath || historyStartPath(stream, since);
      let min = meta.updateMin ?? Infinity;
      const visited = new Set();
      while (path && pages < LEDGER.MAX_PAGES) {
        path = allowedHistoryPath(path, stream);
        if (visited.has(path)) throw new Error(stream.name + ': repeated update URL.');
        visited.add(path);
        const page = parseHistoryPage(await request(path, key), stream);
        const unseen = page.entries.some(r => !known.has(r.key));
        if (page.count && (page.oldest > min || (page.oldest === min && !unseen)))
          throw new Error(stream.name + ': update page made no progress; same-second coverage uncertain.');
        if (page.count) min = page.oldest;
        for (const entry of page.entries) known.add(entry.key);
        meta.updateMax = Math.max(meta.updateMax || meta.newest, page.newest);
        meta.lastSyncAt = Date.now();
        pages++; collected += page.entries.length;
        path = page.count >= LEDGER.PAGE || page.link ? nextHistoryPath(stream, page, since) : null;
        if (path) {
          meta.updatePath = path; meta.updateSince = since; meta.updateMin = min;
        } else {
          meta.newest = meta.updateMax;
          delete meta.updatePath; delete meta.updateSince;
          delete meta.updateMin; delete meta.updateMax;
        }
        await evidenceSave(page.entries, meta);
      }
      if (path) throw new Error(stream.name + ': incremental update paused at page cap; rerun to resume.');
    }

    if (!meta.backfillDone) {
      let path = meta.backfillPath || historyStartPath(stream);
      let min = meta.backfillMin ?? Infinity;
      const visited = new Set();
      while (path && pages < LEDGER.MAX_PAGES) {
        path = allowedHistoryPath(path, stream);
        if (visited.has(path)) throw new Error(stream.name + ': repeated backfill URL.');
        visited.add(path);
        const page = parseHistoryPage(await request(path, key), stream);
        const unseen = page.entries.some(r => !known.has(r.key));
        if (page.count && (page.oldest > min || (page.oldest === min && !unseen)))
          throw new Error(stream.name + ': backfill page made no progress; same-second coverage uncertain.');
        if (page.count) min = page.oldest;
        for (const entry of page.entries) known.add(entry.key);
        if (!timeInt(meta.newest) && page.count) meta.newest = page.newest;
        meta.lastSyncAt = Date.now();
        pages++; collected += page.entries.length;
        path = nextHistoryPath(stream, page, null);
        meta.backfillDone = !page.count;
        meta.backfillPath = path;
        meta.backfillMin = min;
        meta.warning = meta.backfillDone ? 'No earlier records found at the tested boundary; lifetime completeness is not guaranteed.' : '';
        meta.pages = (meta.pages || 0) + 1;
        await evidenceSave(page.entries, meta);
      }
    }
    return {pages, collected, complete: meta.backfillDone, updatesPending: !!meta.updatePath};
  }

  async function syncTradeDetails() {
    const all = await evidenceRead('entries');
    const completed = all.filter(r => r.kind === 'trade');
    const detailed = new Set(all.filter(r => r.kind === 'detail').map(r => r.key));
    const pending = completed.filter(r => !detailed.has('detail:' + String(r.payload.id)));
    let fetched = 0;
    for (const row of pending.slice(0, LEDGER.MAX_DETAILS)) {
      const id = String(row.payload.id);
      if (!/^\d{1,15}$/.test(id)) throw new Error('Trade ID has unexpected format.');
      const body = await request('/user/' + id + '/trade', financeKey());
      if (!body?.trade || String(body.trade.id) !== id || !Array.isArray(body.trade.items) || !timeInt(body.trade.completed_at))
        throw new Error('Unexpected details for trade ' + id + '.');
      await evidenceSave([{key: 'detail:' + id, kind: 'detail', timestamp: body.trade.completed_at, payload: body.trade}], null);
      fetched++;
    }
    return {fetched, remaining: pending.length - fetched};
  }

  function salesEstimates(entries) {
    if (!Number.isSafeInteger(state.selfId) || state.selfId<=0) return {};
    const cutoff=Math.floor((Date.now()-7*86400000)/1000), totals={};
    for (const row of entries) {
      if (row.kind!=='detail' || !row.payload || row.timestamp<cutoff || row.timestamp>Math.floor(Date.now()/1000)) continue;
      const items=row.payload.items;
      if (!Array.isArray(items) || !items.length) continue;
      let id=null, quantity=0, money=0, valid=true;
      for (const part of items) {
        const own=Number(part?.user_id)===state.selfId;
        const other=Number.isSafeInteger(Number(part?.user_id)) && Number(part.user_id)>0 && !own;
        if (part?.type==='Money' && other && validMoney(part.details?.amount) && part.details.amount>0) {
          money += part.details.amount;
        } else if (part?.type==='Item' && own && Number.isSafeInteger(part.details?.id) && part.details.id>0 &&
          Number.isSafeInteger(part.details?.amount) && part.details.amount>0) {
          if (id!==null && id!==part.details.id) {valid=false;break;}
          id=part.details.id;quantity+=part.details.amount;
        } else {valid=false;break;}
      }
      // Only price unambiguous, single-item-type sales paid by the other player.
      if (!valid || !id || !quantity || !money || !Number.isSafeInteger(money) || !Number.isSafeInteger(quantity)) continue;
      if (!totals[id]) totals[id]={cash:0,units:0,trades:0};
      totals[id].cash+=money;totals[id].units+=quantity;totals[id].trades++;
    }
    return Object.fromEntries(Object.entries(totals).map(([id,t])=>[id,{price:t.cash/t.units,units:t.units,trades:t.trades}]));
  }

  async function ensureSelfId() {
    if (Number.isSafeInteger(state.selfId) && state.selfId>0) return;
    if (!financeKey()) return;
    const body=await request('/user/basic', financeKey());
    const id=body?.profile?.id;
    if (!Number.isSafeInteger(id) || id<=0) throw new Error('Torn did not return your player ID for sales pricing.');
    state.selfId=id;write(STORE.selfId,id);
  }

  function summarizeEvidence(entries, meta) {
    const counts = {purchase: 0, consumption: 0, trade: 0, detail: 0};
    const ranges = {};
    for (const r of entries) {
      if (!(r.kind in counts)) continue;
      counts[r.kind]++;
      if (!ranges[r.kind]) ranges[r.kind] = {min: r.timestamp, max: r.timestamp};
      else {ranges[r.kind].min = Math.min(ranges[r.kind].min, r.timestamp);
        ranges[r.kind].max = Math.max(ranges[r.kind].max, r.timestamp);}
    }
    return {counts, ranges, streams: meta.filter(x => x.key.startsWith('stream:'))};
  }

  async function loadEvidenceSummary() {
    state.recordedCostEstimates = {};
    try {
      const [entries, meta] = await Promise.all([evidenceRead('entries'), evidenceRead('metadata')]);
      state.evidence = summarizeEvidence(entries, meta);
      state.purchasePriceEstimates = purchaseEstimates(entries);
      state.recordedCostEstimates = {};
      if (!state.identityChecked && financeKey() && !state.selfId) {
        state.identityChecked=true;
        try {await ensureSelfId();} catch (err) {state.ledgerError='Recent sale prices unavailable: '+err.message;}
      }
      const fifo=rollForwardXanaxCost(entries,meta);
      if (fifo) state.recordedCostEstimates[206]=fifo;
      state.salePriceEstimates = salesEstimates(entries);
      if (!state.ledgerError || !state.ledgerError.startsWith('Recent sale prices')) state.ledgerError = '';
    } catch (err) {state.ledgerError = err.message;}
    render();
  }

  async function syncEvidence() {
    if (state.ledgerBusy) return;
    if (!financeKey()) {state.ledgerError = 'Save an API key in Settings before synchronizing.'; render(); return;}
    state.ledgerBusy = true; state.ledgerError = ''; state.ledgerMessage = 'Importing transaction evidence…'; render();
    const outcomes = [];
    const issues = [];
    try {
      await openEvidenceDB();
      try {await ensureSelfId();} catch (err) {outcomes.push('Sale price identity check: '+err.message);issues.push('Sale price identity check: '+err.message);}
      for (const stream of LEDGER.streams) {
        state.ledgerMessage = 'Importing ' + stream.name + '…'; render();
        try { const result = await syncHistoryStream(stream);
          outcomes.push(stream.name + ': ' + result.collected + ' records examined' + (result.complete ? '' : ' (partial)'));
        } catch (err) { outcomes.push(stream.name + ': ' + err.message); issues.push(stream.name + ': ' + err.message); }
      }
      try {const detail = await syncTradeDetails();
        outcomes.push('trade details: ' + detail.fetched + ' imported' + (detail.remaining ? ', ' + detail.remaining + ' pending' : ''));
      } catch (err) {outcomes.push('trade details: ' + err.message);issues.push('trade details: ' + err.message);}
      state.ledgerMessage = outcomes.join(' | ');
      await loadEvidenceSummary();
    } catch (err) {state.ledgerError = err.message;issues.push(err.message);}
    finally {state.ledgerBusy = false; render();}
    return {issues};
  }

  // One user-initiated refresh of every data source. The calls run in stages,
  // not concurrently, to avoid overlapping the API-heavy inventory and history
  // collectors. Every existing source keeps its own error and freshness metadata.
  async function refreshAll() {
    if (state.refreshAllBusy) return;
    if (state.busy || state.inventoryBusy || state.marketBusy || state.ledgerBusy) {
      state.message='Another update is running. Try Refresh all again once it finishes.';render();return;
    }
    if (!state.apiKey) {
      state.error='Save an API key in Settings before using Refresh all.';render();return;
    }
    if (hasUnsavedChanges()) {
      state.message='Save your changes before refreshing all.';render();return;
    }
    state.refreshAllBusy=true;
    state.refreshAllStage='Starting';
    state.error=''; state.message='';
    const warnings=[];
    const stage=label=>{state.refreshAllStage=label;render();};
    const stillOpen=()=>{
      if (!state.open || document.visibilityState==='hidden')
        throw new Error('Refresh paused because Torn Finance is no longer visible. Run Refresh all again to finish.');
    };
    try {
      stage('Updating balances, stocks and housing');
      await refreshNow();
      if (state.error) warnings.push('Balances: '+state.error);
      else if (state.message) warnings.push('Balances: '+state.message);
      stillOpen();

      stage('Scanning inventory');
      await scanInventoryForSale();
      if (state.inventoryError) warnings.push('Inventory: '+state.inventoryError);
      else if (/could not finish/i.test(state.inventoryMessage)) warnings.push('Inventory: '+state.inventoryMessage);
      stillOpen();

      stage('Updating selected market prices');
      state.marketError='';
      const selected=Object.keys(state.saleRules).map(Number).filter(id=>Number.isSafeInteger(id)&&id>0);
      // refreshMarketForIds intentionally limits each call to 8 paced lookups.
      // Batch larger For Sale selections rather than silently skipping items.
      for (let i=0;i<selected.length;i+=8) {
        stillOpen();
        await refreshMarketForIds(selected.slice(i,i+8),{force:true});
        if (state.marketError) warnings.push('Market: '+state.marketError);
      }
      stillOpen();

      stage('Syncing trading history');
      const ledgerResult=await syncEvidence();
      if (state.ledgerError) warnings.push('Trading history: '+state.ledgerError);
      for (const issue of ledgerResult?.issues||[])
        if (!warnings.some(w=>w.includes(issue))) warnings.push('Trading history: '+issue);
      // An import can end with a resumable partial history or an individual
      // stream warning; never describe that as fully successful.
      if (/\(partial\)|\b\d+\s+pending\b|(?:\s|:)(?:error|failed|paused|incomplete)/i.test(state.ledgerMessage))
        warnings.push('Trading history: Some records remain to be synced. See Activity.');
    } catch (err) {
      warnings.push(err.message || 'Refresh stopped.');
    } finally {
      state.refreshAllBusy=false;
      state.refreshAllStage='';
      state.error='';
      state.message=warnings.length
        ? 'Refresh finished with issues. '+warnings.join(' | ')
        : 'Refresh complete: balances, inventory, market prices and trading history updated.';
      render();
    }
  }

  async function exportEvidenceJSON() {
    const [entries, meta] = await Promise.all([evidenceRead('entries'), evidenceRead('metadata')]);
    const backup = {format: 'torn-finance-evidence', version: 1, exported_at: new Date().toISOString(), entries, metadata: meta, for_sale_rules: state.saleRules};
    const blob = new Blob([JSON.stringify(backup, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'torn-finance-evidence-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function validateEvidenceBackup(value) {
    if (!value || value.format !== 'torn-finance-evidence' || value.version !== 1 ||
        !Array.isArray(value.entries) || !Array.isArray(value.metadata) ||
        value.entries.length > 500000 || value.metadata.length > 100) throw new Error('Not a supported finance evidence backup.');
    const keys = new Set();
    for (const row of value.entries) {
      if (!row || !['purchase','consumption','trade','detail'].includes(row.kind) ||
          typeof row.key !== 'string' || row.key !== row.kind + ':' + String(row.payload?.id) ||
          !/^(purchase|consumption|trade|detail):[A-Za-z0-9_-]{1,100}$/.test(row.key) || !timeInt(row.timestamp) || !row.payload || typeof row.payload !== 'object' || keys.has(row.key))
        throw new Error('Backup contains an invalid or repeated transaction entry.');
      keys.add(row.key);
    }
    for (const row of value.metadata) {
      if (!row || typeof row.key !== 'string' || !/^stream:(purchases|consumption|trades)$/.test(row.key) ||
          typeof row.backfillDone !== 'boolean') throw new Error('Backup contains invalid sync metadata.');
    }
    if (value.for_sale_rules !== undefined && validSaleRules(value.for_sale_rules) === null)
      throw new Error('Backup contains invalid For Sale rules.');
    return value;
  }

  async function restoreEvidence(file) {
    if (!file || file.size > 50 * 1024 * 1024) throw new Error('Select a finance evidence backup under 50 MB.');
    const parsed = validateEvidenceBackup(JSON.parse(await file.text()));
    if (!confirm('Replace existing transaction evidence with ' + parsed.entries.length + ' backup records? If this backup contains For Sale rules, those will also be restored. Dashboard balances and API keys are unaffected.')) return;
    const db = await openEvidenceDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['entries','metadata'], 'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error('Backup restore was not committed.'));
      tx.objectStore('entries').clear(); tx.objectStore('metadata').clear();
      for (const row of parsed.entries) tx.objectStore('entries').put(row);
      for (const row of parsed.metadata) tx.objectStore('metadata').put(row);
    });
    if (parsed.for_sale_rules !== undefined) {
      state.saleRules = validSaleRules(parsed.for_sale_rules);
      write(STORE.saleRules,state.saleRules);
    }
    // A restored history can differ from the records used to establish the
    // rolling cost anchor. Reset it rather than retain an unsupported basis.
    state.costAnchor=null;GM_deleteValue(STORE.costAnchor);
    state.ledgerMessage = 'Restored ' + parsed.entries.length + ' evidence records from JSON backup.';
    await loadEvidenceSummary();
  }

  const displayRange = r => r ? dateUTC(r.min * 1000) + ' to ' + dateUTC(r.max * 1000) : 'No records';
  const SALE_PAGE_SIZE=8;
  function saleInventoryManager() {
    const entries=inventoryItems();
    const ids=new Set([...entries.keys(), ...Object.keys(state.saleRules).map(Number)]);
    const rows=[...ids].filter(Number.isSafeInteger).sort((a,b)=>{
      const ax=state.saleRules[a]?0:1,bx=state.saleRules[b]?0:1;
      return ax-bx || (entries.get(a)?.name||'').localeCompare(entries.get(b)?.name||'') || a-b;
    });
    const categories=[...new Set([...entries.values()].map(x=>x.category))].sort();
    const opts=[['selected','For Sale only'],['all','All items'],...categories.map(c=>[c,c])];
    const categorySelect=opts.map(([value,label])=>`<option value="${textHtml(value)}" ${state.inventoryFilter===value?'selected':''}>${textHtml(label)}</option>`).join('');
    const cards=rows.map(id=>{
      const item=inventoryItemOrKnownAbsent(id,entries),rule=state.saleRules[id];
      const fresh=item && item.checkedAt>0 && (Date.now()-item.checkedAt)<=90*60000;
      const quote=marketQuote(id), price=saleNetPrice(id);
      const saleable=fresh?Math.max(0,item.owned-(rule?.reserve||0)):null;
      const estimate=!rule?'Not selected':saleable===null?'Scan inventory':saleable===0?'$0':price?moneyFmt(saleable*price.price):'Price unavailable';
      const marketText=!quote?'Not checked':quote.listingsUsed?moneyFmt(quote.gross):'No listings';
      const marketHint=quote?.requiresOverride?'Unique item rolls: set a manual price':quote?.listingsUsed?
        quote.listingsUsed+' cheapest listings · '+Math.floor(marketAge(quote)/60000)+'m old':'No market listings found';
      const itemName=item?.name||quote?.name||(id===206?'Xanax':'Item #'+id);
      const itemCategory=item?.category||quote?.itemType||'Unknown';
      return `<div class="sale-item-card" data-sale-item-row="true" data-sale-id="${id}" data-item-category="${textHtml(itemCategory)}" data-item-name="${textHtml(itemName.toLowerCase())}">
        <div class="sale-header"><label class="check sale-name"><input type="checkbox" name="sale-${id}" ${rule?'checked':''}>
          <strong>${textHtml(itemName)}</strong></label><span class="inline-note">${fresh?(item.knownAbsent?'0 in inventory':intFmt(item.owned)+' owned'):'Quantity not checked'}</span></div>
        <div class="inline-note sale-subline">Item #${id} · ${textHtml(itemCategory)}</div>
        <div class="sale-stats">
          <div class="sale-info"><span class="sale-label">Market value / unit</span><strong>${marketText}</strong><small>${textHtml(marketHint||'Select Update visible prices to check.')}</small></div>
          <div class="sale-info sale-net"><span class="sale-label">Net sale / unit</span><strong data-sale-net-price class="sale-net-price ${price?.price>0?'':'unavailable'}">${price?.price>0?moneyFmt(price.price):'Unavailable'}</strong><small data-sale-net-source>${textHtml(saleNetSource(id,price))}</small></div>
          <div class="sale-info sale-quantity"><span class="sale-label">Saleable quantity</span><strong data-sale-quantity>${saleable===null?'Unknown':intFmt(saleable)}</strong><small>Owned minus Keep</small></div>
        </div>
        <div class="sale-fields">
          <label class="sale-field"><span class="sale-label">Keep</span><input name="keep-${id}" type="text" inputmode="numeric" autocomplete="off" data-number="true" value="${commaFmt(rule?.reserve||0)}" aria-label="Quantity to keep for ${textHtml(item?.name||id)}"></label>
          <label class="sale-field"><span class="sale-label">Net-price override / unit</span><input name="price-${id}" type="text" inputmode="numeric" autocomplete="off" data-number="true" value="${rule?.manualNetPrice?commaFmt(rule.manualNetPrice):''}" placeholder="Automatic" aria-label="Net selling price override for ${textHtml(item?.name||id)}"><small>Blank = market price after ${intFmt(state.cfg.marketDiscountPct)}% deduction</small></label>
        </div>
        <div class="sale-result"><span>Estimated net proceeds</span><strong data-sale-proceeds class="${rule&&saleable>0&&price?'good':''}">${textHtml(estimate)}</strong></div>
      </div>`;
    }).join('');
    return `<p class="hint">Select items you intend to sell. Prices use the ${intFmt(state.cfg.marketListingCount)} cheapest market listings less ${intFmt(state.cfg.marketDiscountPct)}%, or your optional net-price override.</p>
      ${state.inventoryError?`<div class="notice error">${textHtml(state.inventoryError)}</div>`:''}
      ${state.inventoryMessage?`<div class="notice">${textHtml(state.inventoryMessage)}</div>`:''}
      ${state.marketError?`<div class="notice warn">Market prices: ${textHtml(state.marketError)}</div>`:''}
      ${state.marketMessage?`<p class="hint">${textHtml(state.marketMessage)}</p>`:''}
      <form id="tf-sale-rules-form">
      <div class="buttonbar"><button type="button" data-action="scan-inventory" ${state.inventoryBusy||state.busy||state.refreshAllBusy?'disabled':''}>${state.inventoryBusy?'Scanning…':'Scan inventory'}</button><button type="button" data-action="market-visible" ${state.marketBusy||state.refreshAllBusy?'disabled':''}>${state.marketBusy?'Checking prices…':'Update visible market prices'}</button><button class="primary" type="submit" ${state.inventoryBusy?'disabled':''}>Save For Sale items</button><span class="save-indicator" id="tf-sale-draft-indicator" role="status" aria-live="polite" ${state.saleDirty?'':'hidden'}>Unsaved changes</span></div>
      <div class="filterbar"><div><label for="tf-inventory-filter">Item type</label><select id="tf-inventory-filter">${categorySelect}</select></div>
      <div><label for="tf-inventory-search">Find item</label><input id="tf-inventory-search" type="search" autocomplete="off" placeholder="Search name or item ID…" value="${textHtml(state.inventorySearch)}"></div></div>
      <div class="sale-list">${cards||'<div class="notice">No items loaded. Scan inventory first.</div>'}</div>
      <div class="sale-pagination"><small id="tf-sale-page-label" role="status" aria-live="polite"></small><span><button type="button" data-action="sale-prev">Previous</button> <button type="button" data-action="sale-next">Next</button></span></div></form>
      <small>Market prices do not confirm that you own an item. If a selected item says “Quantity not checked”, select Scan inventory. An item missing from a recent successful scan of every category is 0 in inventory. Only approved, verified units contribute to sale estimates; unsold items never increase bank cash.</small>`;
  }
  function filterSaleRows() {
    const form=main.querySelector('#tf-sale-rules-form');
    if (!form) return;
    const category=state.inventoryFilter,search=state.inventorySearch.trim().toLowerCase();
    const all=[...form.querySelectorAll('.sale-item-card')];
    const matching=all.filter(row=>{
      const checked=!!row.querySelector('input[type=checkbox]')?.checked;
      const good=category==='all'||(category==='selected'&&checked)||category===row.dataset.itemCategory;
      return good && (!search||row.dataset.itemName.includes(search)||row.dataset.saleId.includes(search));
    });
    const pages=Math.max(1,Math.ceil(matching.length/SALE_PAGE_SIZE));
    state.inventoryPage=Math.min(Math.max(0,state.inventoryPage),pages-1);
    const shown=new Set(matching.slice(state.inventoryPage*SALE_PAGE_SIZE,(state.inventoryPage+1)*SALE_PAGE_SIZE));
    for(const row of all) row.hidden=!shown.has(row);
    const label=form.querySelector('#tf-sale-page-label');
    if(label) label.textContent=matching.length?'Showing '+(state.inventoryPage*SALE_PAGE_SIZE+1)+'–'+Math.min(matching.length,(state.inventoryPage+1)*SALE_PAGE_SIZE)+' of '+matching.length+' items':'No matching items';
    const prev=form.querySelector('[data-action=sale-prev]'),next=form.querySelector('[data-action=sale-next]');
    if(prev)prev.disabled=state.inventoryPage===0;
    if(next)next.disabled=state.inventoryPage>=pages-1;
    for (const row of shown) previewSaleCard(row);
  }
  function previewSaleCard(row) {
    const id=Number(row.dataset.saleId),item=inventoryItemOrKnownAbsent(id);
    const reserve=parseCommaInt(row.querySelector('[name^="keep-"]')?.value||'');
    const overrideRaw=row.querySelector('[name^="price-"]')?.value.trim()||'';
    const override=overrideRaw===''?0:parseCommaInt(overrideRaw);
    const fresh=item && item.checkedAt>0 && (Date.now()-item.checkedAt)<=90*60000;
    const saleable=fresh && reserve!==null?Math.max(0,item.owned-reserve):null;
    // Read the draft override, not the last saved override. Clearing a manual
    // price immediately restores market pricing without a misleading preview.
    const auto=marketNetPrice(id),price=override>0?override:(override===0?auto?.price:null);
    const source=override>0?{source:'Manual'}:(override===0?auto:null);
    const qtyEl=row.querySelector('[data-sale-quantity]'),resultEl=row.querySelector('[data-sale-proceeds]');
    const netEl=row.querySelector('[data-sale-net-price]'),sourceEl=row.querySelector('[data-sale-net-source]');
    if(netEl) {netEl.textContent=price>0?moneyFmt(price):override===null?'Invalid price':'Unavailable';
      netEl.classList.toggle('unavailable',!(price>0));}
    if(sourceEl)sourceEl.textContent=override===null?'Enter a valid whole-number net price':saleNetSource(id,source);
    if(qtyEl)qtyEl.textContent=saleable===null?'Unknown':intFmt(saleable);
    if(resultEl) {resultEl.textContent=!row.querySelector('input[type=checkbox]')?.checked?'Not selected':
      saleable===null?'Refresh inventory':saleable===0?'$0':price>0?moneyFmt(saleable*price):'Price unavailable';
      resultEl.classList.toggle('good',!!row.querySelector('input[type=checkbox]')?.checked && saleable>0 && price>0);}
  }
  function activity() {
    const s = state.evidence;
    const counts = s?.counts || {purchase:0, consumption:0, trade:0, detail:0};
    const streamLabels={purchases:'Foreign purchases',consumption:'Xanax use',trades:'Finished trades'};
    const statuses=LEDGER.streams.map(stream=>{
      const meta=s?.streams?.find(x=>x.key==='stream:'+stream.name);
      const status=!meta?'Not started':meta.backfillDone?'History boundary checked; older records may exist':'More history to sync';
      const range=s?.ranges?.[stream.kind];
      return `<div class="kv-pair"><span>${textHtml(streamLabels[stream.name]||stream.name)}</span><strong>${intFmt(counts[stream.kind])}</strong></div>
        <p class="hint coverage-line">${textHtml(status)} · ${textHtml(displayRange(range))}</p>`;
    }).join('');
    return `<h2>Trading history</h2><p class="hint">Purchase, use, and sale records saved only in this browser. Profit tracking is not enabled yet.</p>
      ${state.ledgerError ? `<div class="notice error" role="alert">${textHtml(state.ledgerError)}</div>` : ''}
      ${state.ledgerMessage ? `<div class="notice" role="status">${textHtml(state.ledgerMessage)}</div>` : ''}
      <div class="activity-summary"><div class="kv-pair"><span>Foreign purchases</span><strong>${intFmt(counts.purchase)}</strong></div>
        <div class="kv-pair"><span>Xanax use</span><strong>${intFmt(counts.consumption)}</strong></div>
        <div class="kv-pair"><span>Finished trades</span><strong>${intFmt(counts.trade)}</strong></div>
        <div class="kv-pair"><span>Trades with details</span><strong>${intFmt(counts.detail)} / ${intFmt(counts.trade)}</strong></div></div>
      <div class="buttonbar"><button class="primary" data-action="sync-ledger" ${state.ledgerBusy||state.refreshAllBusy?'disabled':''}>${state.ledgerBusy?'Syncing…':'Sync trading history'}</button>
        <button data-action="backup-export" ${state.ledgerBusy?'disabled':''}>Back up history</button>
        <button data-action="backup-import" ${state.ledgerBusy?'disabled':''}>Restore history</button>
        <input id="tf-evidence-file" type="file" aria-label="Choose history backup file" accept=".json,application/json" style="display:none"></div>
      <p class="hint">Backups contain private transaction details but never API keys. Keep them secure.</p>
      <details class="fold"><summary>Import coverage</summary><p class="hint">These are observed records, not proof that all historical events were retrieved.</p>${statuses}</details>
      <details class="fold" data-fold="old-snapshots"><summary>Balance snapshots</summary>${history()}</details>`;
  }

  function history() {
    const rows=state.history.slice(-40).reverse().map(x=>`<tr><td>${dateUTC(x.at)}</td><td>${moneyFmt(x.wallet)}</td><td>${x.faction===null?'—':moneyFmt(x.faction)}</td><td>${x.stocks===null||x.stocks===undefined?'—':moneyFmt(x.stocks)}</td><td>${moneyFmt(x.bank)}</td></tr>`).join('');
    return `<h2>Balance history</h2><p class="hint">These are account snapshots, not profits. Cash moved into stocks or the bank is not new income.</p>
      <div class="buttonbar"><button data-action="export">Download CSV</button><button data-action="clear-history">Clear history</button></div>
      <div class="scroller"><table><thead><tr><th>Checked</th><th>Wallet</th><th>Faction</th><th>Stocks (net)</th><th>Bank</th></tr></thead><tbody>${rows||'<tr><td colspan="5">No history yet.</td></tr>'}</tbody></table></div>`;
  }

  const BUDGET_FIELDS=[
    ['tradingCash','Trading cash ($)','Money available for travel and other purchases'],
    ['emergencyReserve','Emergency cash ($)','Flexible reserve for surprises'],
    ['extraCommitted','Other upcoming bills ($)','Exclude rent and upkeep already included below'],
    ['marketListingCount','Cheapest listings to average','Default: 5 listings per item (1 to 10)'],
    ['marketDiscountPct','Market price deduction (%)','Default: 5%. Used for automatic prices only (0 to 50)'],
    ['bankCapGoal','Long-term bank goal ($)','Normally $2 billion'],
  ];
  const HOUSING_FIELDS=[
    ['housingFallback30Days','Housing fallback ($ / 30 days)','Only used when automatic housing data is unavailable'],
    ['manualRentTotal','Manual rent, full property ($)','Used if rent source is Manual'],
    ['manualRentDuration','Manual lease duration (days)','Used if days source is Manual'],
    ['manualRentDaysRemaining','Manual days remaining','Used if days source is Manual'],
    ['manualUpkeepDaily','Manual daily upkeep, full property ($)','Includes all staff; used if upkeep source is Manual'],
    ['conservativeDailyUpkeep','Conservative daily upkeep ($)','Safety fallback if API only reports base upkeep'],
  ];
  const SETTING_FIELDS=[...HOUSING_FIELDS,...BUDGET_FIELDS];
  function settingFields(fields){return fields.map(([id,label,hint])=>`<div class="field"><label for="tf-${id}">${textHtml(label)}</label>
    <input id="tf-${id}" name="${id}" type="text" inputmode="numeric" autocomplete="off" value="${commaFmt(state.cfg[id])}" data-number="true"><small>${textHtml(hint)}</small></div>`).join('');}
  function dropdown(id,label,opts){return `<div class="field"><label for="tf-${id}">${textHtml(label)}</label><select id="tf-${id}" name="${id}">${opts.map(([value,title])=>`<option value="${value}" ${state.cfg[id]===value?'selected':''}>${title}</option>`).join('')}</select></div>`;}
  function settings() {
    const c=state.cfg;
    const raw=state.property?.data;
    return `<h2>Settings</h2><p class="hint">Open the section you want to change.</p>
      <form id="tf-settings-form">
      <details class="fold" data-fold="housing"><summary>Housing</summary>
        <p class="hint">Rent and upkeep can each be split with your spouse.</p>
        ${raw?`<div class="notice">Property: ${textHtml(raw.name)} · Checked ${dateUTC(state.property.at)}.</div>`:'<div class="notice">Property not checked yet. Refresh Overview.</div>'}
        <div class="settingsgrid">
          ${dropdown('rentMode','Rent price',[['auto','Automatic'],['manual','Manual']])}
          ${dropdown('rentShare','Who pays rent?',[['split','Split 50/50'],['full','I pay all']])}
          ${dropdown('rentDaysMode','Rent countdown',[['auto','Automatic'],['manual','Manual']])}
          ${dropdown('upkeepMode','Daily upkeep',[['auto','Automatic / conservative'],['manual','Manual']])}
          ${dropdown('upkeepShare','Who pays upkeep?',[['split','Split 50/50'],['full','I pay all']])}
        </div>
        <details class="fold" data-fold="housing-overrides"><summary>Manual amounts &amp; fallbacks</summary><div class="settingsgrid">${settingFields(HOUSING_FIELDS)}</div></details>
      </details>
      <details class="fold" data-fold="trading"><summary>Trading &amp; savings</summary>
        <div class="settingsgrid">${settingFields(BUDGET_FIELDS)}</div>
        <p class="hint">Market quotes automatically price approved For Sale items. Leave an item’s override blank to use market pricing; manual overrides are net amounts.</p>
      </details>
      <details class="fold" data-fold="accounts"><summary>Accounts to include</summary>
        ${[['countFactionBalance','Personal faction balance'],['countPropertyVault','Property vault'],['countCayman','Cayman bank']].map(([id,label])=>`<label class="check"><input type="checkbox" name="${id}" ${c[id]?'checked':''}>${textHtml(label)}</label>`).join('')}
      </details>
      <div class="buttonbar"><button type="submit" class="primary">Save settings</button><button type="button" data-action="reset-settings">Restore defaults</button></div>
      </form>
      <details class="fold" data-fold="sale-items"><summary>For Sale items (${Object.keys(state.saleRules).length} selected)</summary>${saleInventoryManager()}</details>
      <details class="fold" data-fold="api"><summary>API key</summary>
        <p class="hint">${state.apiKey?'Key saved locally.':'No key saved.'} One key is used for balances and transaction imports. It needs access to user/money, user/inventory, user/property, user/properties, user/stocks, torn/stocks, user/basic, user/trades, trade details, market item listings, and user/log (4201, 2290, 2291).</p>
        ${state.importKey && state.importKey!==state.apiKey?'<p class="hint">An older separate import key is still stored for compatibility. Saving a new single key will replace both.</p>':''}
        <form id="tf-api-form"><div class="field"><label for="tf-api">${state.apiKey?'Replace API key':'Enter API key'}</label>
        <input id="tf-api" name="api" type="password" autocomplete="off" placeholder="Leave empty to keep existing" maxlength="64" spellcheck="false"></div>
        <div class="buttonbar"><button type="submit" class="primary">Save and verify key</button><button type="button" data-action="remove-key">Remove saved key</button></div></form>
        <small>Stored only in Tampermonkey. Sent to api.torn.com in the Authorization header, never included in exports.</small></details>`;
  }

  let renderedTab=null;
  function render() {
    if (!state.open) return;
    const sameTab=renderedTab===state.tab;
    const oldBody=main.querySelector('.body');
    const oldScroll=sameTab ? oldBody?.scrollTop ?? 0 : 0;
    const openFolds=sameTab ? new Set([...main.querySelectorAll('details[data-fold][open]')].map(x=>x.dataset.fold)) : new Set();
    const active=shadow.activeElement;
    const focusDescriptor=active && main.contains(active) ? {
      id:active.id||null, name:active.getAttribute('name'),action:active.dataset?.action||null,
      tab:active.dataset?.tab||null,
      selection:typeof active.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null,
    } : null;
    const oldSettingsForm=sameTab && state.tab==='settings' && state.settingsDirty?main.querySelector('#tf-settings-form'):null;
    const settingsDrafts=oldSettingsForm?[...oldSettingsForm.elements].filter(el=>el.name).map(el=>({
      name:el.name,checked:el.checked,value:el.value,type:el.type,
    })):null;
    const oldApiInput=sameTab && state.tab==='settings' && state.apiDirty?main.querySelector('#tf-api'):null;
    const apiDraft=oldApiInput?.value??null;
    const oldSaleForm=sameTab && state.tab==='settings' && state.preserveSaleDrafts!==false ?main.querySelector('#tf-sale-rules-form'):null;
    const saleDrafts=oldSaleForm?new Map([...oldSaleForm.querySelectorAll('.sale-item-card')].map(card=>[
      card.dataset.saleId,{checked:card.querySelector('input[type=checkbox]')?.checked,
        reserve:card.querySelector('[name^="keep-"]')?.value,
        override:card.querySelector('[name^="price-"]')?.value}])):null;
    state.preserveSaleDrafts=true;
    const content = state.tab === 'settings' ? settings() : state.tab === 'activity' ? activity() : overview();
    main.innerHTML = `<div class="shade" data-action="backdrop">
      <div class="shell" role="dialog" aria-modal="true" aria-labelledby="tf-dialog-title">
        <div class="head"><h1 class="title" id="tf-dialog-title">Torn Finance</h1><button class="refresh-all" data-action="refresh-all" type="button" title="${textHtml(state.refreshAllStage||'Refresh balances, inventory, prices and trading history')}" ${state.refreshAllBusy?'disabled aria-busy="true"':''}>${state.refreshAllBusy?'Refreshing…':'Refresh all'}</button><span class="visually-hidden" role="status" aria-live="polite">${textHtml(state.refreshAllStage)}</span><span class="pill">v${CONFIG.VERSION}</span>
        <button data-action="close" class="close" aria-label="Close dashboard">×</button></div>
        <div class="tabs" role="tablist" aria-label="Finance sections">${[['overview','Overview'],['activity','Activity'],['settings','Settings']].map(([id,label]) =>
          `<button id="tf-tab-${id}" data-action="tab" data-tab="${id}" class="${state.tab===id?'active':''}" role="tab" tabindex="${state.tab===id?0:-1}" aria-controls="tf-tab-content" aria-selected="${state.tab===id}">${label}</button>`).join('')}</div>
        <div class="body" id="tf-tab-content" role="tabpanel" tabindex="-1" aria-labelledby="tf-tab-${state.tab}">${state.error ? `<div class="notice error" role="alert">${textHtml(state.error)}</div>` : ''}
        ${state.message ? `<div class="notice" role="status" aria-live="polite">${textHtml(state.message)}</div>` : ''}${content}</div>
        <div class="footer"><span>Read-only · Deposits remain manual</span><span>Saved in this browser</span></div>
      </div></div>`;
    renderedTab=state.tab;
    if (saleDrafts) for (const card of main.querySelectorAll('.sale-item-card')) {
      const draft=saleDrafts.get(card.dataset.saleId);if (!draft)continue;
      card.querySelector('input[type=checkbox]').checked=draft.checked;
      card.querySelector('[name^="keep-"]').value=draft.reserve;
      card.querySelector('[name^="price-"]').value=draft.override;
    }
    if(settingsDrafts) for(const saved of settingsDrafts){
      const el=main.querySelector('#tf-settings-form')?.elements.namedItem(saved.name);
      if(!el)continue;
      if(saved.type==='checkbox')el.checked=saved.checked;else el.value=saved.value;
    }
    if(apiDraft!==null){const input=main.querySelector('#tf-api');if(input)input.value=apiDraft;}
    for (const fold of main.querySelectorAll('details[data-fold]')) if (openFolds.has(fold.dataset.fold)) fold.open=true;
    main.querySelector('.body').scrollTop=oldScroll;
    filterSaleRows();
    if(focusDescriptor){
      const match=[...main.querySelectorAll('button,input,select,summary')].find(el=>
        focusDescriptor.id&&el.id===focusDescriptor.id ||
        focusDescriptor.name&&el.getAttribute('name')===focusDescriptor.name ||
        focusDescriptor.action&&el.dataset.action===focusDescriptor.action&&(!focusDescriptor.tab||el.dataset.tab===focusDescriptor.tab));
      if(match){match.focus({preventScroll:true});
        if(focusDescriptor.selection&&typeof match.setSelectionRange==='function')
          try{match.setSelectionRange(...focusDescriptor.selection);}catch(_){} }
    }
  }
  main.addEventListener('click', ev => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'backdrop') { if (ev.target === btn) hide(); return; }
    if (action === 'close') { hide(); return; }
    if (action === 'tab') { if(state.tab!==btn.dataset.tab&&!confirmDiscard())return; state.tab = btn.dataset.tab; state.message = ''; render();
      if (state.tab === 'activity') void loadEvidenceSummary(); return; }
    if (action === 'refresh-all') { void refreshAll(); return; }
    if (action === 'refresh') { void refreshNow(); if (state.open) void refreshMarketForIds(Object.keys(state.saleRules).map(Number),{force:true}); return; }
    if (action === 'scan-inventory') { void scanInventoryForSale(); return; }
    if (action === 'market-visible') { refreshVisibleMarketPrices(true); return; }
    if (action === 'sale-prev' || action === 'sale-next') {state.inventoryPage+=action==='sale-next'?1:-1;filterSaleRows();refreshVisibleMarketPrices();return;}
    if (action === 'reset-settings') {
      if (!confirm('Reset all budget settings to the CONFIG defaults at the top of the script?')) return;
      state.cfg = cloneDefaults(); state.settingsDirty=false; GM_deleteValue(STORE.config); state.message = 'Budget settings reset to script defaults.'; render();
    }
    if (action === 'clear-history') {
      if (!confirm('Permanently erase locally saved cash snapshots?')) return;
      state.history = []; write(STORE.history, []); state.message = 'Local snapshot history cleared.'; render();
    }
    if (action === 'remove-key') {
      if (!confirm('Remove this userscript’s locally stored Torn API key?')) return;
      state.apiKey = ''; state.importKey=''; state.apiDirty=false; GM_deleteValue(STORE.key); GM_deleteValue(STORE.importKey); state.message = 'API key removed. Saved data was retained.'; render();
    }
    if (action === 'export') exportCSV();
    if (action === 'sync-ledger') { void syncEvidence(); return; }
    if (action === 'backup-export') { void exportEvidenceJSON().catch(err => {state.ledgerError=err.message;render();}); return; }
    if (action === 'backup-import') { main.querySelector('#tf-evidence-file')?.click(); return; }
  });
  main.addEventListener('toggle',ev=>{
    if(ev.target?.dataset?.fold==='sale-items' && ev.target.open && state.tab==='settings') {
      refreshVisibleMarketPrices();
    }
  },true);
  function updateSaleDraftIndicator(){const x=main.querySelector('#tf-sale-draft-indicator');if(x)x.hidden=!state.saleDirty;}
  main.addEventListener('change', ev => {
    if (ev.target.closest?.('#tf-settings-form')) state.settingsDirty=true;
    if (ev.target.id==='tf-inventory-filter') {state.inventoryFilter=ev.target.value;state.inventoryPage=0;filterSaleRows();refreshVisibleMarketPrices();return;}
    if (ev.target.matches?.('#tf-sale-rules-form input[type=checkbox]')) {state.saleDirty=true;updateSaleDraftIndicator();filterSaleRows();return;}
    if (ev.target.id !== 'tf-evidence-file' || state.ledgerBusy) return;
    const file = ev.target.files?.[0];
    if (!file) return;
    state.ledgerBusy = true;
    void restoreEvidence(file).catch(err => {state.ledgerError=err.message;})
      .finally(() => {state.ledgerBusy=false;render();});
  });
  main.addEventListener('input', ev => {
    if(ev.target.closest?.('#tf-settings-form'))state.settingsDirty=true;
    if(ev.target.id==='tf-api')state.apiDirty=true;
    if(ev.target.matches?.('#tf-sale-rules-form [name^=keep-],#tf-sale-rules-form [name^=price-]')){state.saleDirty=true;updateSaleDraftIndicator();}
    if (ev.target.id==='tf-inventory-search') {state.inventorySearch=ev.target.value;state.inventoryPage=0;filterSaleRows();}
    if (ev.target.matches?.('#tf-sale-rules-form [name^=keep-],#tf-sale-rules-form [name^=price-]')) previewSaleCard(ev.target.closest('.sale-item-card'));
  });
  main.addEventListener('focusout', ev => {
    if (!(ev.target.matches && ev.target.matches('[data-number="true"]'))) return;
    const value = parseCommaInt(ev.target.value);
    if (value !== null) ev.target.value = commaFmt(value);
  });
  main.addEventListener('submit', ev => {
    ev.preventDefault();
    if (ev.target.id === 'tf-sale-rules-form') {
      const form=ev.target, next={};
      const ids=new Set([...inventoryItems().keys(),...Object.keys(state.saleRules).map(Number)]);
      for (const id of ids) {
        if (!form.elements.namedItem('sale-'+id)?.checked) continue;
        const parsed=parseCommaInt(form.elements.namedItem('keep-'+id)?.value||'');
        if (parsed===null || parsed>1_000_000_000) {
          state.inventoryError='Enter a valid whole-number reserve for item #'+id+'.';render();return;
        }
        const rawPrice=form.elements.namedItem('price-'+id)?.value.trim()||'';
        const price=rawPrice===''?0:parseCommaInt(rawPrice);
        if (price===null || price>1_000_000_000_000) {
          state.inventoryError='Enter a valid net price for item #'+id+', or leave it blank for automatic.';render();return;
        }
        next[id]={reserve:parsed};
        if(price>0)next[id].manualNetPrice=price;
      }
      state.saleRules=next; write(STORE.saleRules,next);
      state.inventoryError='';state.saleDirty=false;state.inventoryMessage='For Sale items saved. Other inventory stays excluded.';
      state.preserveSaleDrafts=false;render();refreshVisibleMarketPrices();return;
    }
    if (ev.target.id === 'tf-settings-form') {
      const form = ev.target, next = {...state.cfg};
      for (const [id] of SETTING_FIELDS) {
        const raw = form.elements.namedItem(id).value;
        const parsed = parseCommaInt(raw);
        if (parsed === null) {
          state.error = 'Enter a whole number for ' + id + ' (for example 20,000,000).'; render(); return;
        }
        next[id] = parsed;
      }
      for (const id of ['rentMode','rentShare','rentDaysMode','upkeepMode','upkeepShare']) next[id] = form.elements.namedItem(id).value;
      for (const id of ['countFactionBalance','countPropertyVault','countCayman'])
        next[id] = form.elements.namedItem(id).checked;
      if (next.marketListingCount<1 || next.marketListingCount>10 || next.marketDiscountPct>50) {
        state.error='Market settings must be 1–10 listings and a 0–50% deduction.';render();return;
      }
      if (!next.bankCapGoal || !next.manualRentDuration) {
        state.error = 'Bank goal and manual rental duration must be greater than zero.'; render(); return;
      }
      state.cfg = next; write(STORE.config, next); state.settingsDirty=false; state.error = ''; state.message = 'Settings saved.'; render();
    }
    if (ev.target.id === 'tf-api-form') {
      const raw = ev.target.elements.namedItem('api').value.trim();
      if (!raw) { state.error = 'Enter a new API key, or keep the existing one unchanged.'; render(); return; }
      if (!/^[a-zA-Z0-9]{16,64}$/.test(raw)) { state.error = 'The API key has an unexpected format.'; render(); return; }
      // One key for both features. Verify both permissions before replacing old keys.
      Promise.all([request('/user/money', raw).then(verifiedMoney),request('/user/log?log=4201&limit=1',raw).then(body=>{
        if (!Array.isArray(body?.log)) throw new Error('Purchase logs were not accessible.');
      }),request('/user/basic',raw).then(body=>{
        if (!Number.isSafeInteger(body?.profile?.id) || body.profile.id<=0) throw new Error('Account identity is unavailable.');
        if (Number.isSafeInteger(state.selfId) && state.selfId>0 && state.selfId!==body.profile.id)
          throw new Error('This key belongs to a different Torn player. Transaction history was not changed.');
        return body.profile.id;
      })]).then(([, , id]) => {
        state.apiKey=raw; state.importKey='';write(STORE.key,raw);GM_deleteValue(STORE.importKey);
        state.selfId=id;write(STORE.selfId,id);state.identityChecked=true;
        state.apiDirty=false;state.error='';state.message='API key saved for balances and history.';render();void refreshNow();
      }).catch(err => {state.error='Key not saved. Check money and log permissions: '+err.message;render();});
    }
  });
  function exportCSV() {
    const rows = [['UTC/TCT','Wallet','Faction personal balance','Property vault','Cayman bank','Stocks after fees','City bank principal'],
      ...state.history.map(x => [new Date(x.at).toISOString(),x.wallet,x.faction??'',x.vault??'',x.cayman??'',x.stocks??'',x.bank])];
    const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = 'torn-finance-snapshots.csv'; document.body.appendChild(a);a.click();a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  main.addEventListener('keydown',e=>{
    if(!state.open)return;
    const tabs=[...main.querySelectorAll('[role=tab]')];
    if(e.target.closest?.('[role=tab]') && ['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){
      e.preventDefault();
      const index=tabs.indexOf(e.target);
      const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:
        (index+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
      const dest=tabs[next]?.dataset.tab;
      if(dest && (dest===state.tab||confirmDiscard())){
        state.tab=dest;state.message='';render();
        main.querySelector('[role=tab][aria-selected=true]')?.focus({preventScroll:true});
        if(state.tab==='activity')void loadEvidenceSummary();
      }
      return;
    }
    if(e.key==='Tab'){
      const focusables=[...main.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),summary,[tabindex="0"]')]
        .filter(el=>el.getClientRects().length>0&&el.getAttribute('aria-hidden')!=='true' && el.tabIndex>=0 && !el.closest('[hidden]'));
      if(!focusables.length)return;
      const first=focusables[0],last=focusables[focusables.length-1];
      if(e.shiftKey&&(e.target===first||!main.contains(e.target))){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&(e.target===last||!main.contains(e.target))){e.preventDefault();first.focus();}
    }
  });
  document.addEventListener('keydown', e => { if (state.open && e.key === 'Escape') {e.preventDefault();hide();} });
  window.addEventListener('beforeunload', e => {
    if(state.open && hasUnsavedChanges()){e.preventDefault();e.returnValue='';}
  });

  // Torn changes its sidebar during navigation. Reattach the link if necessary.
  // On layouts where a safe sidebar is unavailable, show a small fixed launcher.
  const launcher = document.createElement('button');
  launcher.id = 'tf-finance-launcher';
  launcher.type = 'button'; launcher.textContent = '▦ Finance';
  launcher.title = 'Open Torn Finance';
  launcher.addEventListener('click', show);
  launcher.style.cssText = 'z-index:2147482900;font:600 13px system-ui;cursor:pointer;border:1px solid #59238A;border-radius:6px;background:#201033;color:#F7F2FC;padding:7px 10px;';
  let sidebarNode = null;
  function attachLauncher() {
    const candidate = document.querySelector('#sidebarroot') || document.querySelector('#sidebar') ||
      document.querySelector('aside[class*="sidebar"]') || document.querySelector('nav[aria-label*="Sidebar"]');
    if (candidate && candidate !== host && candidate.isConnected) {
      if (launcher.parentNode !== candidate) candidate.appendChild(launcher);
      launcher.style.position = 'relative'; launcher.style.inset = 'auto';
      launcher.style.display = 'block'; launcher.style.margin = '9px auto'; launcher.style.width = 'calc(100% - 20px)';
      sidebarNode = candidate;
    } else if (!sidebarNode || !sidebarNode.isConnected) {
      if (launcher.parentNode !== document.body) document.body.appendChild(launcher);
      launcher.style.position = 'fixed'; launcher.style.left = '5px'; launcher.style.top = '45%';
      launcher.style.width = 'auto'; launcher.style.margin = '0';
      sidebarNode = null;
    }
  }
  attachLauncher();
  setInterval(attachLauncher, CONFIG.SIDEBAR_RETRY_MS);
  if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('Open Torn Finance', show);
  setInterval(() => {
    if (document.visibilityState !== 'visible' || !state.apiKey || state.busy || state.refreshAllBusy) return;
    if (!state.money || Date.now() - state.money.at >= CONFIG.REFRESH_MINUTES * 60_000) void refreshNow();
    if (state.open && !state.marketBusy) void refreshMarketForIds(Object.keys(state.saleRules).map(Number));
  }, CONFIG.REFRESH_MINUTES * 60_000);
})();
