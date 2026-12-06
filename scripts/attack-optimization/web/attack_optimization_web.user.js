// ==UserScript==
// @name         Likidy's Attack Controller
// @namespace    local.torn.attackcontroller.web
// @version      0.1.0
// @description  Manual attack controller for Torn with an ATTACK button and optional Space hotkey.
// @match        https://www.torn.com/page.php*
// @match        https://www.torn.com/profiles.php*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  const MELEE = '[id="weapon_melee"][aria-describedby~="label_attacker_melee"]';
  const TEMP = '[id="weapon_temp"][aria-describedby~="label_attacker_temporary"]';
  const PRIMARY = '[id="weapon_main"][aria-describedby~="label_attacker_primary"]';
  const SECONDARY = '[id="weapon_second"][aria-describedby~="label_attacker_secondary"]';
  const DEFAULT_STRATEGY = { temporaryFirst: true, selector: MELEE, firearm: false, spaceHotkey: false };
  let combatStrategy = DEFAULT_STRATEGY;
  const BLOCKERS = '[role="dialog"], [aria-modal="true"], dialog[open], [class^="modal___"], [class*=" modal___"], [class^="dialogWrapper___"], [class*=" dialogWrapper___"], [class^="dialogButtons___"], [class*=" dialogButtons___"], [class^="preloader___"], [class*=" preloader___"], [class^="preloaderWrap___"], [class*=" preloaderWrap___"], .loading';
  const EXTERNAL_BLOCKERS = '[role="dialog"], [aria-modal="true"], dialog[open], [class^="modal___"], [class*=" modal___"], [class^="tt-prevent-join-attack"], [class*=" tt-prevent-join-attack"]';
  const BUTTON_ID = 'likidy-attack-controller-button';
  const prefix = name => `[class^="${name}___"], [class*=" ${name}___"]`;
  const PLAYER_AREA = prefix('playerArea'), PLAYER_WINDOW = prefix('playerWindow'), MODAL = prefix('modal');
  const DIALOG_WRAPPER = prefix('dialogWrapper'), DIALOG = prefix('dialog'), DIALOG_BUTTONS = prefix('dialogButtons');
  const BOTTOM_MARKER = prefix('bottomMarker');
  const ALL_BLOCKERS = BLOCKERS + ', [class^="tt-prevent-join-attack"], [class*=" tt-prevent-join-attack"]';
  const KEYBOARD_EXCLUSIONS = 'input, textarea, select, button, [role~="button"], [contenteditable]:not([contenteditable="false"]), [role="textbox"]';
  const DISARMED = '[class^="disarmedWeapon___"], [class*=" disarmedWeapon___"], [class^="disarmedContainer___"], [class*=" disarmedContainer___"]';

  function hasPrefix(element, prefix) {
    for (const name of element.classList) if (name.startsWith(prefix)) return true;
    return false;
  }

  function available(element, hitTest = true, allowNoPointer = false) {
    if (!element || !element.isConnected || element.matches(':disabled, [disabled], [aria-disabled="true"], [aria-busy="true"]') ||
        element.closest('[hidden], [inert], [disabled], [aria-hidden="true"], [aria-disabled="true"], [aria-busy="true"]') ||
        element.closest(DISARMED) || element.querySelector(DISARMED)) return false;
    const doc = element.ownerDocument;
    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      const style = doc.defaultView.getComputedStyle(node);
      if (style.display === 'none' || style.visibility !== 'visible' || (node === element && !allowNoPointer && style.pointerEvents === 'none') || Number(style.opacity) === 0) return false;
    }
    if (!hitTest) return true;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const hit = doc.elementFromPoint(x, y);
    return !!hit && (hit === element || element.contains(hit));
  }

  function nonRendered(element) {
    const view = element.ownerDocument.defaultView;
    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      const style = view.getComputedStyle(node);
      if (style.display === 'none' || style.contentVisibility === 'hidden') return true;
    }
    return false;
  }

  function layout(root, melee) {
    const areas = root.querySelectorAll(PLAYER_AREA);
    if ((areas.length !== 1 && areas.length !== 2) || !melee) return null;
    const area = melee.closest(PLAYER_AREA);
    if (area !== areas[0] && area !== areas[1]) return null;
    const windows = root.querySelectorAll(PLAYER_WINDOW);
    if (windows.length !== areas.length) return null;
    const attacker = one(area, PLAYER_WINDOW);
    if (!attacker) return null;
    if (areas.length === 1) return attacker;
    const other = one(area === areas[0] ? areas[1] : areas[0], PLAYER_WINDOW);
    if (!other || attacker === other || attacker.contains(other) || other.contains(attacker)) return null;
    const modal = root.querySelector(MODAL);
    return modal && attacker.contains(modal) ? null : other;
  }

  function one(root, selector) {
    const nodes = root.querySelectorAll(selector);
    return nodes.length === 1 ? nodes[0] : null;
  }

  function started(weapon) { return weapon && hasPrefix(weapon, 'attackStarted___'); }
  function ready(weapon) {
    return hasPrefix(weapon, 'hoverEnabled___') && weapon.classList.contains('c-pointer') &&
      /^attack with\b/i.test((weapon.getAttribute('aria-label') || '').trim()) && available(weapon);
  }
  function action(root, doc, strategy = DEFAULT_STRATEGY, mountedButton = null) {
    if (!root || !root.isConnected) return null;
    const melees = root.querySelectorAll(MELEE), temps = strategy.temporaryFirst ? root.querySelectorAll(TEMP) : null;
    const anchor = melees.length === 1 ? layout(root, melees[0]) : null;
    if (!anchor || (mountedButton && mountedButton.parentElement !== anchor)) { if (mountedButton) mountedButton.remove(); return null; }
    if (temps && temps.length > 1) return null;
    const melee = melees[0], temp = temps && temps[0];
    const external = doc.querySelectorAll(EXTERNAL_BLOCKERS);
    for (const node of external) if (!root.contains(node) && !nonRendered(node)) return null;
    const blockers = root.querySelectorAll(ALL_BLOCKERS);
    let modal = null, wrapper = null, dialog = null, dialogButtons = null;
    if (blockers.length) {
      modal = one(root, MODAL);
      if (!modal || !hasPrefix(modal, 'defender')) return null;
      wrapper = one(modal, DIALOG_WRAPPER);
      dialog = wrapper && one(wrapper, DIALOG);
      dialogButtons = dialog && one(dialog, DIALOG_BUTTONS);
      if (!wrapper || !dialog || !dialogButtons || !hasPrefix(dialog, 'green')) return null;
      for (const node of blockers) {
        if ((node !== modal && node !== wrapper && node !== dialog && node !== dialogButtons) || node.classList.contains('loading')) return null;
      }
    }
    let start = null, leave = null, mug = null, hospitalize = null, dialogCount = 0;
    for (const button of root.querySelectorAll('button')) {
      const name = button.textContent.trim().replace(/\s+/g, ' ').toLowerCase();
      if (name === 'continue' || name === 'join' || name === 'join fight') return null;
      if (dialogButtons && dialogButtons.contains(button)) dialogCount++;
      if (name === 'start fight') { if (start) return null; start = button; }
      else if (name === 'leave') { if (leave) return null; leave = button; }
      else if (name === 'mug') { if (mug) return null; mug = button; }
      else if (name === 'hospitalize') { if (hospitalize) return null; hospitalize = button; }
    }
    if (modal) {
      const modalTemps = strategy.temporaryFirst ? temps : root.querySelectorAll(TEMP);
      if (modalTemps.length > 1 || modal.querySelectorAll('button').length !== dialogCount || started(melee) || started(modalTemps[0])) return null;
      if (dialogCount === 1 && start && dialogButtons.contains(start) && !leave && !mug && !hospitalize &&
          start.matches('button[type="submit"]') && available(start)) return start;
      if (dialogCount === 3 && !start && leave && mug && hospitalize && dialogButtons.contains(leave) && dialogButtons.contains(mug) && dialogButtons.contains(hospitalize) &&
          leave.matches('button[type="submit"]') && mug.matches('button[type="submit"]') && hospitalize.matches('button[type="submit"]') &&
          available(leave) && available(mug, false) && available(hospitalize, false)) return leave;
      return null;
    }
    if (start || leave || mug || hospitalize || !melee || !started(melee)) return null;
    if (strategy.temporaryFirst) {
      if (!temp || !started(temp)) return null;
      if (!hasPrefix(temp, 'emptySlot___')) return ready(temp) ? temp : null;
      if (!available(temp, false, true) || hasPrefix(temp, 'hoverEnabled___') || temp.classList.contains('c-pointer') ||
          (temp.getAttribute('aria-label') || '').trim().toLowerCase() !== 'this weapon is not available') return null;
    }
    const weapon = strategy.firearm ? one(root, strategy.selector) : melee;
    if (!weapon || (strategy.firearm && !started(weapon))) return null;
    if (strategy.firearm) {
      const marker = one(weapon, BOTTOM_MARKER);
      const match = marker && /^(\d+)\s*\/\s*(\d+)\s*\(\s*(\d+)\s*\)$/.exec(marker.textContent.trim());
      if (!match || Number(match[1]) <= 0 || Number(match[1]) > Number(match[2])) return null;
    }
    return ready(weapon) ? weapon : null;
  }

  function handleInput(event, doc, location, kind, strategy = DEFAULT_STRATEGY, mountedRoot = null, mountedButton = null) {
    if (!event.isTrusted || event.defaultPrevented || doc.visibilityState !== 'visible' || !doc.hasFocus()) return;
    if (location.hostname !== 'www.torn.com' || location.pathname !== '/page.php' || new URLSearchParams(location.search).get('sid') !== 'attack') return;
    if (kind === 'keyboard') {
      if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !event.target || typeof event.target.closest !== 'function' || event.target.closest(KEYBOARD_EXCLUSIONS)) return;
    } else if (kind !== 'button' || event.detail === 0) return;
    const roots = doc.querySelectorAll('#attack-root');
    if (roots.length !== 1 || (mountedRoot && roots[0] !== mountedRoot)) { if (mountedButton) mountedButton.remove(); return; }
    const target = action(roots[0], doc, strategy, mountedButton);
    if (target) {
      if (kind === 'keyboard') { event.preventDefault(); event.stopImmediatePropagation(); }
      target.click();
    }
  }

  function mount(doc, location) {
    if (location.hostname !== 'www.torn.com' || location.pathname !== '/page.php' || new URLSearchParams(location.search).get('sid') !== 'attack') return false;
    const root = one(doc, '#attack-root');
    if (!root) return false;
    const melee = one(root, MELEE);
    const window = layout(root, melee);
    if (!window || doc.getElementById(BUTTON_ID)) return false;
    const button = doc.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = 'ATTACK';
    Object.assign(button.style, { position: 'absolute', zIndex: '2', left: '50%', bottom: '40px', transform: 'translateX(-50%)', width: '160px', maxWidth: '90%', minWidth: '0', boxSizing: 'border-box', height: '34px', border: '1px solid #656565', borderRadius: '5px', backgroundColor: '#262626', color: '#f1f1f1', font: '600 13px/1.2 Arial,sans-serif', boxShadow: 'none', textTransform: 'uppercase', opacity: '1', animation: 'none', transition: 'none' });
    const targetRoute = location.pathname + location.search;
    button.dataset.attackRoute = targetRoute;
    button.addEventListener('click', event => {
      event.stopImmediatePropagation();
      if (!root.isConnected || location.pathname + location.search !== targetRoute || !root.contains(button)) { button.remove(); return; }
      handleInput(event, doc, location, 'button', combatStrategy, root, button);
    });
    window.appendChild(button);
    return true;
  }

  let bootstrap = null;
  function initialize(doc, location) {
    if (bootstrap) { bootstrap.observer.disconnect(); clearTimeout(bootstrap.timeout); bootstrap = null; }
    if (doc.getElementById(BUTTON_ID) || mount(doc, location)) return;
    if (location.hostname !== 'www.torn.com' || location.pathname !== '/page.php' || new URLSearchParams(location.search).get('sid') !== 'attack') return;
    // Bootstrap only: stop observing after a mount or a short initialization window.
    const initialSearch = location.search;
    const observer = new MutationObserver(() => {
      if (location.search !== initialSearch || doc.getElementById(BUTTON_ID) || mount(doc, location)) { observer.disconnect(); clearTimeout(timeout); bootstrap = null; }
    });
    observer.observe(doc.documentElement, { childList: true, subtree: true });
    const timeout = setTimeout(() => { observer.disconnect(); bootstrap = null; }, 15000);
    bootstrap = { observer, timeout };
  }

  function reconcile(doc, location) {
    const root = one(doc, '#attack-root');
    const melee = root && one(root, MELEE);
    const validRoute = location.hostname === 'www.torn.com' && location.pathname === '/page.php' && new URLSearchParams(location.search).get('sid') === 'attack';
    const anchor = validRoute && root && layout(root, melee);
    const buttons = doc.querySelectorAll(`[id="${BUTTON_ID}"]`);
    for (const button of buttons) {
      if (buttons.length !== 1 || !anchor || button.parentElement !== anchor || button.dataset.attackRoute !== location.pathname + location.search) button.remove();
    }
    if (anchor && !doc.getElementById(BUTTON_ID)) mount(doc, location);
  }

  function startResizeReconciliation(doc, location, win) {
    let observer = null, expiry = null, queued = null;
    function onAttackRoute() {
      return location.hostname === 'www.torn.com' && location.pathname === '/page.php' && new URLSearchParams(location.search).get('sid') === 'attack';
    }
    function cancel() {
      if (observer) { observer.disconnect(); observer = null; }
      if (expiry !== null) { win.clearTimeout(expiry); expiry = null; }
      if (queued !== null) { win.clearTimeout(queued); queued = null; }
    }
    function schedule() {
      if (!onAttackRoute()) { cancel(); return; }
      if (queued !== null) return;
      queued = win.setTimeout(() => {
        queued = null;
        if (onAttackRoute()) reconcile(doc, location);
        else cancel();
      }, 0);
    }
    win.addEventListener('resize', () => {
      if (!onAttackRoute()) { cancel(); return; }
      if (!observer) {
        observer = new win.MutationObserver(schedule);
        observer.observe(doc.documentElement, { childList: true, subtree: true });
      }
      win.clearTimeout(expiry);
      expiry = win.setTimeout(() => { observer.disconnect(); observer = null; expiry = null; }, 1000);
      schedule();
    });
    win.addEventListener('popstate', () => { if (!onAttackRoute()) cancel(); });
  }

  const SETTINGS_ID = 'likidy-attack-controller-settings';
  const DEFAULTS = { temporaryFirst: true, mainWeapon: 'melee', spaceHotkey: false };
  function validateSettings(value) {
    value = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    return {
      temporaryFirst: typeof value.temporaryFirst === 'boolean' ? value.temporaryFirst : DEFAULTS.temporaryFirst,
      mainWeapon: ['primary', 'secondary', 'melee'].includes(value.mainWeapon) ? value.mainWeapon : DEFAULTS.mainWeapon,
      spaceHotkey: typeof value.spaceHotkey === 'boolean' ? value.spaceHotkey : DEFAULTS.spaceHotkey
    };
  }
  function prepareStrategy(value) {
    const settings = validateSettings(value);
    return { temporaryFirst: settings.temporaryFirst, selector: settings.mainWeapon === 'primary' ? PRIMARY : settings.mainWeapon === 'secondary' ? SECONDARY : MELEE,
      firearm: settings.mainWeapon !== 'melee', spaceHotkey: settings.spaceHotkey };
  }
  function createHotkeyLifecycle(doc, location) {
    let listening = false;
    const onSpace = event => handleInput(event, doc, location, 'keyboard', combatStrategy);
    return enabled => {
      if (enabled === listening) return;
      if (enabled) doc.addEventListener('keydown', onSpace, true);
      else doc.removeEventListener('keydown', onSpace, true);
      listening = enabled;
    };
  }
  function profileState(doc, location) {
    if (location.hostname !== 'www.torn.com' || location.pathname !== '/profiles.php') return { status: 'other' };
    const params = new URLSearchParams(location.search), ids = params.getAll('XID');
    if (ids.length !== 1 || !/^[1-9]\d*$/.test(ids[0])) return { status: 'other' };
    const links = doc.querySelectorAll('[class^="menuInfoRow___"] a[class^="menuValue___"], [class*=" menuInfoRow___"] a[class^="menuValue___"], [class^="menuInfoRow___"] a[class*=" menuValue___"], [class*=" menuInfoRow___"] a[class*=" menuValue___"]');
    if (links.length !== 1) return { status: 'pending' };
    let url;
    try { url = new URL(links[0].href, 'https://www.torn.com'); } catch { return { status: 'pending' }; }
    const own = url.searchParams.getAll('XID');
    if (url.origin !== 'https://www.torn.com' || url.pathname !== '/profiles.php' || own.length !== 1 || !/^[1-9]\d*$/.test(own[0])) return { status: 'pending' };
    if (own[0] !== ids[0]) return { status: 'other' };
    const root = one(doc, '#profileroot');
    const container = root && one(root, '.user-profile');
    const anchor = container && one(container, ':scope > .medals-wrapper');
    return anchor ? { status: 'ready', anchor } : { status: 'pending' };
  }
  function profileAnchor(doc, location) { return profileState(doc, location).anchor || null; }
  function mountSettings(doc, location, storage) {
    const anchor = profileAnchor(doc, location);
    const existing = doc.querySelectorAll(`[id="${SETTINGS_ID}"]`);
    if (existing.length === 1 && anchor && existing[0].nextElementSibling === anchor) return true;
    for (const node of existing) node.remove();
    if (!anchor) return false;
    let settings = validateSettings(storage.get());
    const panel = doc.createElement('details'); panel.id = SETTINGS_ID;
    panel.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin:10px 0;padding:15px;background:#333;color:#ccc;border:1px solid #444;border-radius:5px;font:12px Arial,sans-serif;';
    const summary = doc.createElement('summary'); summary.textContent = 'Attack Controller Settings'; summary.style.cssText = 'font-weight:700;line-height:12px;cursor:pointer;'; panel.appendChild(summary);
    const note = doc.createElement('p'); note.textContent = 'Changes save automatically and apply when the attack page is opened or refreshed. Firearm reload remains manual pending live verification.'; note.style.cssText = 'color:#aaa;margin:12px 0 8px;line-height:1.4;'; panel.appendChild(note);
    function settingsRow(label) {
      const row = doc.createElement('label'); row.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px;margin:6px 0;min-height:28px;';
      const text = doc.createElement('span'); text.textContent = label; row.appendChild(text);
      panel.appendChild(row); return row;
    }
    function checkbox(label, key) {
      const row = settingsRow(label);
      const input = doc.createElement('input'); input.type = 'checkbox'; input.checked = settings[key];
      input.addEventListener('change', () => { settings[key] = input.checked; storage.set(settings); });
      row.insertBefore(input, row.firstChild); return input;
    }
    const temporary = checkbox('Temporary weapon first', 'temporaryFirst');
    const row = settingsRow('Main weapon');
    const main = doc.createElement('select');
    main.style.cssText = 'box-sizing:border-box;max-width:100%;height:28px;padding:4px 8px;border:1px solid #656565;border-radius:5px;background:#111;color:#f1f1f1;font:12px Arial,sans-serif;';
    for (const value of ['primary', 'secondary', 'melee']) { const option = doc.createElement('option'); option.value = value; option.textContent = value[0].toUpperCase() + value.slice(1); option.style.cssText = 'background:#111;color:#f1f1f1;'; main.appendChild(option); }
    main.value = settings.mainWeapon; main.addEventListener('change', () => { settings.mainWeapon = main.value; storage.set(settings); }); row.appendChild(main);
    const space = checkbox('Space hotkey', 'spaceHotkey');
    const reset = doc.createElement('button'); reset.type = 'button'; reset.textContent = 'Reset defaults';
    reset.style.cssText = 'box-sizing:border-box;max-width:100%;height:28px;padding:0 10px;background:#262626;color:#f1f1f1;border:1px solid #656565;border-radius:5px;font:12px/26px Arial,sans-serif;cursor:pointer;';
    reset.addEventListener('click', () => { settings = { ...DEFAULTS }; temporary.checked = settings.temporaryFirst; main.value = settings.mainWeapon; space.checked = settings.spaceHotkey; storage.set(settings); });
    panel.appendChild(reset); anchor.before(panel); return true;
  }
  let profileBootstrap = null;
  function initializeProfile(doc, location, win, storage) {
    if (profileBootstrap) { profileBootstrap(); profileBootstrap = null; }
    function removeSettings() { for (const node of doc.querySelectorAll(`[id="${SETTINGS_ID}"]`)) node.remove(); }
    const state = profileState(doc, location);
    if (state.status === 'ready') { mountSettings(doc, location, storage); return; }
    removeSettings();
    if (state.status !== 'pending') return;
    const route = location.pathname + location.search;
    const observer = new win.MutationObserver(() => {
      if (location.pathname + location.search !== route) { removeSettings(); profileBootstrap(); profileBootstrap = null; return; }
      const current = profileState(doc, location);
      if (current.status === 'pending') return;
      if (current.status === 'ready') mountSettings(doc, location, storage);
      else removeSettings();
      profileBootstrap(); profileBootstrap = null;
    });
    observer.observe(doc.documentElement, { childList: true, subtree: true });
    const timeout = win.setTimeout(() => { observer.disconnect(); profileBootstrap = null; }, 15000);
    profileBootstrap = () => { observer.disconnect(); win.clearTimeout(timeout); };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { action, handleInput, mount, startResizeReconciliation, validateSettings, prepareStrategy, createHotkeyLifecycle, profileAnchor, mountSettings, initializeProfile };
  } else if (!document[Symbol.for('likidy.attack.controller')]) {
    document[Symbol.for('likidy.attack.controller')] = true;
    const storage = { get: () => GM_getValue('profileSettings', {}), set: value => GM_setValue('profileSettings', value) };
    const setHotkey = createHotkeyLifecycle(document, location);
    function initializeCombat() {
      if (location.hostname === 'www.torn.com' && location.pathname === '/page.php' && new URLSearchParams(location.search).get('sid') === 'attack') combatStrategy = prepareStrategy(storage.get());
      else combatStrategy = DEFAULT_STRATEGY;
      setHotkey(combatStrategy.spaceHotkey);
      initialize(document, location);
    }
    initializeCombat();
    initializeProfile(document, location, window, storage);
    startResizeReconciliation(document, location, window);
    window.addEventListener('popstate', () => {
      const button = document.getElementById(BUTTON_ID);
      if (button && button.dataset.attackRoute !== location.pathname + location.search) button.remove();
      const settings = document.getElementById(SETTINGS_ID);
      if (settings) settings.remove();
      initializeCombat();
      initializeProfile(document, location, window, storage);
    });
  }
})();
