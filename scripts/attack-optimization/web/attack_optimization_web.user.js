// ==UserScript==
// @name         Likidy's Attack Controller
// @namespace    local.torn.attackcontroller.web
// @version      0.1.0
// @description  Manual attack controller for Torn with an ATTACK button and optional Space hotkey.
// @match        https://www.torn.com/page.php*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  // Change to true to enable the Space hotkey.
  const ENABLE_SPACE_HOTKEY = false;
  const MELEE = '[id="weapon_melee"][aria-describedby~="label_attacker_melee"]';
  const TEMP = '[id="weapon_temp"][aria-describedby~="label_attacker_temporary"]';
  const BLOCKERS = '[role="dialog"], [aria-modal="true"], dialog[open], [class^="modal___"], [class*=" modal___"], [class^="dialogWrapper___"], [class*=" dialogWrapper___"], [class^="dialogButtons___"], [class*=" dialogButtons___"], [class^="preloader___"], [class*=" preloader___"], [class^="preloaderWrap___"], [class*=" preloaderWrap___"], .loading';
  const EXTERNAL_BLOCKERS = '[role="dialog"], [aria-modal="true"], dialog[open], [class^="modal___"], [class*=" modal___"], [class^="tt-prevent-join-attack"], [class*=" tt-prevent-join-attack"]';
  const BUTTON_ID = 'likidy-attack-controller-button';
  const prefix = name => `[class^="${name}___"], [class*=" ${name}___"]`;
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
    const areas = root.querySelectorAll(prefix('playerArea'));
    if ((areas.length !== 1 && areas.length !== 2) || !melee) return null;
    const area = melee.closest(prefix('playerArea'));
    if (area !== areas[0] && area !== areas[1]) return null;
    const windows = root.querySelectorAll(prefix('playerWindow'));
    if (windows.length !== areas.length) return null;
    const attacker = one(area, prefix('playerWindow'));
    if (!attacker) return null;
    if (areas.length === 1) return attacker;
    const other = one(area === areas[0] ? areas[1] : areas[0], prefix('playerWindow'));
    if (!other || attacker === other || attacker.contains(other) || other.contains(attacker)) return null;
    const modal = root.querySelector(prefix('modal'));
    return modal && attacker.contains(modal) ? null : other;
  }

  function one(root, selector) {
    const nodes = root.querySelectorAll(selector);
    return nodes.length === 1 ? nodes[0] : null;
  }

  function action(root, doc) {
    if (!root || !root.isConnected) return null;
    const melees = root.querySelectorAll(MELEE), temps = root.querySelectorAll(TEMP);
    if (melees.length > 1 || temps.length > 1 || !layout(root, melees[0])) return null;
    const melee = melees[0], temp = temps[0];
    const external = doc.querySelectorAll(EXTERNAL_BLOCKERS);
    for (const node of external) if (!root.contains(node) && !nonRendered(node)) return null;
    const blockers = root.querySelectorAll(BLOCKERS + ', [class^="tt-prevent-join-attack"], [class*=" tt-prevent-join-attack"]');
    let modal = null, wrapper = null, dialog = null, dialogButtons = null;
    if (blockers.length) {
      modal = one(root, prefix('modal'));
      if (!modal || !hasPrefix(modal, 'defender')) return null;
      wrapper = one(modal, prefix('dialogWrapper'));
      dialog = wrapper && one(wrapper, prefix('dialog'));
      dialogButtons = dialog && one(dialog, prefix('dialogButtons'));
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
    const started = weapon => weapon && hasPrefix(weapon, 'attackStarted___');
    if (modal) {
      if (modal.querySelectorAll('button').length !== dialogCount || started(melee) || started(temp)) return null;
      if (dialogCount === 1 && start && dialogButtons.contains(start) && !leave && !mug && !hospitalize &&
          start.matches('button[type="submit"]') && available(start)) return start;
      if (dialogCount === 3 && !start && leave && mug && hospitalize && dialogButtons.contains(leave) && dialogButtons.contains(mug) && dialogButtons.contains(hospitalize) &&
          leave.matches('button[type="submit"]') && mug.matches('button[type="submit"]') && hospitalize.matches('button[type="submit"]') &&
          available(leave) && available(mug, false) && available(hospitalize, false)) return leave;
      return null;
    }
    if (start || leave || mug || hospitalize || !melee || !temp || !started(melee) || !started(temp)) return null;
    const ready = weapon => hasPrefix(weapon, 'hoverEnabled___') && weapon.classList.contains('c-pointer') &&
      /^attack with\b/i.test((weapon.getAttribute('aria-label') || '').trim()) && available(weapon);
    if (hasPrefix(temp, 'emptySlot___')) {
      return available(temp, false, true) && !hasPrefix(temp, 'hoverEnabled___') && !temp.classList.contains('c-pointer') &&
        (temp.getAttribute('aria-label') || '').trim().toLowerCase() === 'this weapon is not available' && ready(melee) ? melee : null;
    }
    return ready(temp) ? temp : null;
  }

  function handleInput(event, doc, location, kind) {
    if (!event.isTrusted || event.defaultPrevented || doc.visibilityState !== 'visible' || !doc.hasFocus()) return;
    if (location.hostname !== 'www.torn.com' || location.pathname !== '/page.php' || new URLSearchParams(location.search).get('sid') !== 'attack') return;
    if (kind === 'keyboard') {
      if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !event.target || typeof event.target.closest !== 'function' || event.target.closest('input, textarea, select, button, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;
    } else if (kind !== 'button' || event.detail === 0) return;
    const roots = doc.querySelectorAll('#attack-root');
    if (roots.length !== 1) return;
    const target = action(roots[0], doc);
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
      if (!root.isConnected || location.pathname + location.search !== targetRoute || !root.contains(button) || layout(root, one(root, MELEE)) !== button.parentElement) { button.remove(); return; }
      handleInput(event, doc, location, 'button');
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

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { action, handleInput, mount, startResizeReconciliation };
  } else if (!document[Symbol.for('likidy.attack.controller')]) {
    document[Symbol.for('likidy.attack.controller')] = true;
    initialize(document, location);
    startResizeReconciliation(document, location, window);
    window.addEventListener('popstate', () => {
      const button = document.getElementById(BUTTON_ID);
      if (button && button.dataset.attackRoute !== location.pathname + location.search) button.remove();
      initialize(document, location);
    });
    if (ENABLE_SPACE_HOTKEY) document.addEventListener('keydown', event => handleInput(event, document, location, 'keyboard'), true);
  }
})();
