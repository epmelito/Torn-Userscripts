// ==UserScript==
// @name         Likidy's Attack Hospital Timer (PDA)
// @namespace    ej.torn.attack-hospital-timer.pda
// @version      1.0.0
// @description  Shows hospital countdowns for attack targets and your own status on My Faction.
// @match        https://www.torn.com/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    const personalSettingKey = 'ej_personal_hospital_enabled_pda';
    const displayId = 'ej-attack-hospital-countdown';
    const refreshMs = 30_000;
    const retryMs = 45_000;
    const meleeSelector = '[id="weapon_melee"][aria-describedby~="label_attacker_melee"]';
    const prefix = name => `[class^="${name}___"], [class*=" ${name}___"]`;

    function one(root, selector) {
        const nodes = root.querySelectorAll(selector);
        return nodes.length === 1 ? nodes[0] : null;
    }

    function readTargetId(href) {
        const url = new URL(href);
        if (url.hostname !== 'www.torn.com' || !['page.php', 'loader.php', 'loader2.php'].includes(url.pathname.split('/').pop())) return null;
        if (!['attack', 'getInAttack'].includes(url.searchParams.get('sid'))) return null;
        const id = url.searchParams.get('user2ID');
        return id && /^\d+$/.test(id) ? id : null;
    }

    function findPanel(doc) {
        const root = one(doc, '#attack-root');
        if (!root) return null;
        const melee = one(root, meleeSelector);
        const areas = root.querySelectorAll(prefix('playerArea'));
        const windows = root.querySelectorAll(prefix('playerWindow'));
        if (!melee || (areas.length !== 1 && areas.length !== 2) || windows.length !== areas.length) return null;
        const area = melee.closest(prefix('playerArea'));
        if (area !== areas[0] && area !== areas[1]) return null;
        const attacker = one(area, prefix('playerWindow'));
        if (!attacker) return null;
        if (areas.length === 1) return attacker;
        const defender = one(area === areas[0] ? areas[1] : areas[0], prefix('playerWindow'));
        if (!defender || attacker === defender || attacker.contains(defender) || defender.contains(attacker)) return null;
        const modal = root.querySelector(prefix('modal'));
        return modal && attacker.contains(modal) ? null : defender;
    }

    function combatPhase(doc) {
        const root = one(doc, '#attack-root');
        if (!root) return 'unknown';
        const melee = one(root, meleeSelector);
        if (melee) for (const name of melee.classList) if (name.startsWith('attackStarted___')) return 'active';
        let victory = false, finishing = false, result = false;
        for (const modal of root.querySelectorAll(prefix('modal'))) {
            if (![...modal.classList].some(name => name.startsWith('defender___'))) continue;
            const buttons = modal.querySelectorAll('button');
            const names = [];
            for (const button of buttons) names.push(button.textContent.trim().replace(/\s+/g, ' ').toLowerCase());
            if (buttons.length === 1 && names[0] === 'continue' && /\byou defeated\b/i.test(modal.textContent)) result = true;
            if (buttons.length === 3 && [...buttons].every(button => button.matches(':disabled')) &&
                modal.querySelector('.loading, ' + prefix('preloader') + ', ' + prefix('preloaderWrap'))) finishing = true;
            if (buttons.length === 3 && names.includes('leave') && names.includes('mug') && names.includes('hospitalize')) victory = true;
        }
        if (finishing) return 'finishing';
        if (victory) return 'victory';
        if (result) return 'result';
        return melee ? 'idle' : 'unknown';
    }

    function format(seconds) {
        const h = Math.floor(seconds / 3600);
        const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
        const s = String(seconds % 60).padStart(2, '0');
        return h ? `${h}:${m}:${s}` : `${m}:${s}`;
    }

    function createPersonalTimer(env) {
        const { document: doc, window: win, now, getValue, setValue, listen } = env;
        let enabled = getValue(personalSettingKey, false) === true, settingsChanged = null;
        let active = false, timer = null, observer = null, observerRoot = null, observedFaction = null, observedHeader = null;
        let faction = null, header = null, heading = null, links = null, divider = null, display = null, layoutHeader = null, layoutStyle = null;
        let key = null, storageLength = -1, raw = null, until = null, nextDiscovery = 0, storageUnavailable = false;

        function inScope() {
            const url = new URL(win.location.href);
            return url.hostname === 'www.torn.com' && url.pathname === '/factions.php' && url.searchParams.get('step') === 'your';
        }
        function removeDisplay() {
            if (display) display.remove();
            display = null;
            if (layoutHeader) layoutHeader.removeAttribute('data-ej-personal-hospital');
            layoutHeader = null;
            if (layoutStyle) layoutStyle.remove();
            layoutStyle = null;
        }
        function stop() {
            active = false;
            if (timer !== null) win.clearTimeout(timer);
            timer = null;
            observer?.disconnect(); observer = null; observerRoot = null; observedFaction = null; observedHeader = null;
            faction = null; header = null; heading = null; links = null; divider = null; removeDisplay();
            key = null; storageLength = -1; raw = null; until = null; nextDiscovery = 0; storageUnavailable = false;
        }
        function readExpiry() {
            if (storageUnavailable && now() < nextDiscovery) return;
            try {
                const storage = win.sessionStorage;
                const length = storage.length;
                let value = key === null ? null : storage.getItem(key);
                if (now() >= nextDiscovery || (key !== null && (value === null || length !== storageLength))) {
                    const matches = [];
                    for (let i = 0; i < length; i++) {
                        const candidate = storage.key(i);
                        if (/^sidebarData\d+$/.test(candidate || '')) matches.push(candidate);
                    }
                    storageLength = length; nextDiscovery = now() + 10000;
                    const nextKey = matches.length === 1 ? matches[0] : null;
                    if (nextKey !== key) { key = nextKey; raw = null; until = null; }
                    value = key === null ? null : storage.getItem(key);
                }
                storageUnavailable = false;
                if (value === null) { raw = null; until = null; return; }
                if (value === raw) return;
                raw = value; until = null;
                let parsed;
                try { parsed = JSON.parse(value); } catch (_) { return; }
                const icons = parsed?.statusIcons?.icons;
                if (!icons || typeof icons !== 'object' || Array.isArray(icons)) return;
                const hospital = icons.hospital;
                if (!hospital || typeof hospital !== 'object') return;
                const expiry = hospital.timerExpiresAt;
                if (Number.isSafeInteger(expiry) && expiry > 0) until = expiry;
            } catch (_) { key = null; storageLength = -1; raw = null; until = null; storageUnavailable = true; nextDiscovery = now() + 10000; }
        }
        function reconcileHeader() {
            if (!active) return;
            if (!faction?.isConnected) faction = doc.querySelector('#factions');
            const root = faction?.parentElement || null;
            const next = faction?.querySelector(':scope > .content-title') || null;
            if (header !== next) { removeDisplay(); header = next; }
            heading = header?.querySelector(':scope > #skip-to-content') || null;
            links = header?.querySelector(':scope > .links-top-wrap') || null;
            divider = header?.querySelector(':scope > hr.page-head-delimiter') || null;
            if (root !== observerRoot || faction !== observedFaction || header !== observedHeader) {
                observer?.disconnect(); observer = null; observerRoot = root; observedFaction = faction; observedHeader = header;
                if (root) {
                    observer = new win.MutationObserver(() => { reconcileHeader(); render(); });
                    observer.observe(root, { childList: true });
                    observer.observe(faction, { childList: true });
                    if (header) observer.observe(header, { childList: true });
                }
            }
        }
        function render() {
            if (!header || !heading || !links || !divider || !until || until <= Math.floor(now() / 1000)) { removeDisplay(); return; }
            if (heading.nextElementSibling !== links) {
                if (!display || heading.nextElementSibling !== display || display.nextElementSibling !== links) removeDisplay();
                if (!display) return;
            }
            if (!display) {
                display = doc.createElement('span');
                display.id = 'ej-personal-hospital-countdown';
                display.style.cssText = 'min-width:0;overflow:hidden;text-align:center;font:600 12px/1.5 Arial,sans-serif;white-space:nowrap;';
                layoutStyle = doc.createElement('style');
                layoutStyle.textContent = `[data-ej-personal-hospital] { display:grid !important; grid-template-columns:max-content minmax(0,1fr) max-content; }
[data-ej-personal-hospital] > #skip-to-content { grid-area:1 / 1; align-self:baseline; }
[data-ej-personal-hospital] > .links-top-wrap { grid-area:1 / 3; }
[data-ej-personal-hospital] > .clear { display:none; }
[data-ej-personal-hospital] > hr.page-head-delimiter { grid-area:2 / 1 / 3 / 4; width:100%; box-sizing:border-box; align-self:center; }
[data-ej-personal-hospital] > #ej-personal-hospital-countdown { grid-area:1 / 2; align-self:baseline; }`;
                doc.head.appendChild(layoutStyle);
                layoutHeader = header; layoutHeader.setAttribute('data-ej-personal-hospital', '');
                header.insertBefore(display, links);
            }
            const seconds = until - Math.floor(now() / 1000);
            const text = `Hospital: ${format(seconds)}`;
            if (display.textContent !== text) display.textContent = text;
            const color = seconds > 1200 ? '#fb923c' : '#4ade80';
            if (display.dataset.color !== color) { display.style.color = color; display.dataset.color = color; }
        }
        function tick() {
            timer = null;
            if (!active) return;
            if (!inScope() || doc.visibilityState !== 'visible') { stop(); return; }
            readExpiry();
            if (!faction?.isConnected) reconcileHeader();
            render();
            timer = win.setTimeout(tick, 1000 - now() % 1000);
        }
        function navigate() {
            const saved = getValue(personalSettingKey, false) === true;
            if (saved !== enabled) { enabled = saved; settingsChanged?.(enabled); if (!enabled) stop(); }
            if (!enabled) return;
            if (!inScope() || doc.visibilityState !== 'visible') { stop(); return; }
            if (!active) { active = true; tick(); }
            else { readExpiry(); reconcileHeader(); render(); }
        }
        function applyEnabled(value) {
            if (enabled === value) return;
            enabled = value;
            if (enabled) navigate(); else stop();
            settingsChanged?.(enabled);
        }
        listen(personalSettingKey, (_key, _old, value) => applyEnabled(value === true));
        return {
            navigate, visibility: navigate,
            isEnabled: () => enabled,
            setEnabled(value) { const next = value === true; if (setValue(personalSettingKey, next) === false) { settingsChanged?.(enabled); return; } applyEnabled(next); },
            onSettingsChange(callback) { settingsChanged = callback; }
        };
    }

    function createProfileSettings(env, personal) {
        const { document: doc, window: win } = env;
        const id = 'ej-attack-hospital-timer-settings';
        let bootstrap = null, checkbox = null, panel = null;
        function remove() {
            checkbox = null;
            panel?.remove(); panel = null;
        }
        function profileState() {
            const url = new URL(win.location.href);
            if (url.hostname !== 'www.torn.com' || url.pathname !== '/profiles.php') return { status: 'other' };
            const ids = url.searchParams.getAll('XID');
            if (ids.length !== 1 || !/^[1-9]\d*$/.test(ids[0])) return { status: 'other' };
            const headerIds = new Set([...doc.querySelectorAll('#header-root a[href*="profiles.php"]')].map(link => {
                try {
                    const own = new URL(link.href, 'https://www.torn.com');
                    const values = own.searchParams.getAll('XID');
                    return own.origin === 'https://www.torn.com' && own.pathname === '/profiles.php' && values.length === 1 && /^[1-9]\d*$/.test(values[0]) ? values[0] : null;
                } catch (_) { return null; }
            }).filter(Boolean));
            if (headerIds.size !== 1) return { status: 'pending' };
            if (!headerIds.has(ids[0])) return { status: 'other' };
            const root = one(doc, '#profileroot');
            const container = root && one(root, '.user-profile');
            const anchor = container && one(container, ':scope > .medals-wrapper');
            return anchor ? { status: 'ready', anchor } : { status: 'pending' };
        }
        function mount(anchor) {
            const existing = doc.querySelectorAll(`[id="${id}"]`);
            if (existing.length === 1 && existing[0].parentElement === anchor.parentElement && existing[0] === panel) return;
            remove();
            for (const node of existing) node.remove();
            panel = doc.createElement('details'); panel.id = id;
            panel.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin:10px 0;padding:15px;background:#333;color:#ccc;border:1px solid #444;border-radius:5px;font:12px Arial,sans-serif;';
            const summary = doc.createElement('summary'); summary.textContent = 'Attack Hospital Timer Settings';
            summary.style.cssText = 'font-weight:700;line-height:12px;cursor:pointer;'; panel.appendChild(summary);
            const note = doc.createElement('p'); note.textContent = 'Changes save automatically and apply immediately.';
            note.style.cssText = 'color:#aaa;margin:12px 0 8px;line-height:1.4;'; panel.appendChild(note);
            const row = doc.createElement('label'); row.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px;margin:6px 0;min-height:28px;';
            checkbox = doc.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = personal.isEnabled();
            checkbox.addEventListener('change', () => personal.setEnabled(checkbox.checked));
            const label = doc.createElement('span'); label.textContent = 'Personal hospital timer';
            row.appendChild(checkbox); row.appendChild(label); panel.appendChild(row); anchor.before(panel);
        }
        function navigate() {
            if (bootstrap) { bootstrap(); bootstrap = null; }
            const state = profileState();
            if (state.status === 'ready') { mount(state.anchor); return; }
            remove();
            if (state.status !== 'pending') return;
            const route = win.location.href;
            const observer = new win.MutationObserver(() => {
                if (win.location.href !== route) { remove(); bootstrap?.(); bootstrap = null; return; }
                const current = profileState();
                if (current.status === 'pending') return;
                if (current.status === 'ready') mount(current.anchor); else remove();
                bootstrap?.(); bootstrap = null;
            });
            observer.observe(doc.documentElement, { childList: true, subtree: true });
            const timeout = win.setTimeout(() => { observer.disconnect(); bootstrap = null; }, 15000);
            bootstrap = () => { observer.disconnect(); win.clearTimeout(timeout); };
        }
        personal.onSettingsChange(value => { if (checkbox) checkbox.checked = value; });
        return { navigate };
    }

    function createTimer(env) {
        const { document: doc, window: win, now, send, personal, profileSettings, apiKey } = env;
        let state = fresh(null), generation = 0, request = null, display = null, displayColor = null;
        let updateTimer = null, apiTimer = null, positionTimer = null, observer = null, observerTimer = null;
        let transitionObserver = null, transitionTimer = null, transitionQueued = null, transitionMode = null;
        let lastApiResult = 'Not requested', lastError = '';

        function fresh(targetId) {
            return { targetId, until: 0, active: false, completed: false, blocked: false, combat: null, phase: 'unknown', fightPending: false, lastRequest: 0, nextRequest: 0 };
        }
        function cancelTimer(id) { if (id !== null) win.clearTimeout(id); }
        function removeDisplay() { if (display) { display.remove(); display = null; } displayColor = null; }
        function abortRequest() {
            generation++;
            const previous = request;
            request = null;
            previous?.abort?.();
        }
        function stopReconcile() {
            if (observer) { observer.disconnect(); observer = null; }
            cancelTimer(observerTimer); observerTimer = null;
            cancelTimer(positionTimer); positionTimer = null;
        }
        function stopTransition() {
            if (transitionObserver) { transitionObserver.disconnect(); transitionObserver = null; }
            cancelTimer(transitionTimer); transitionTimer = null;
            cancelTimer(transitionQueued); transitionQueued = null; transitionMode = null;
        }
        function reset(targetId) {
            cancelTimer(updateTimer); updateTimer = null;
            cancelTimer(apiTimer); apiTimer = null;
            stopReconcile(); stopTransition(); abortRequest(); removeDisplay();
            state = fresh(targetId);
            lastApiResult = 'Not requested for this target'; lastError = '';
        }
        function currentTarget() { return readTargetId(win.location.href); }
        function ensureDisplay(panel) {
            if (display && display.isConnected) {
                if (display.parentNode !== panel) panel.appendChild(display);
                return display;
            }
            display = doc.createElement('div');
            display.id = displayId;
            display.setAttribute('role', 'timer');
            display.setAttribute('aria-live', 'off');
            display.style.cssText = [
                'position:absolute', 'left:50%', 'bottom:65px', 'transform:translateX(-50%)',
                'width:160px', 'max-width:90%', 'min-width:0', 'box-sizing:border-box', 'pointer-events:none',
                'z-index:2', 'height:34px', 'display:flex',
                'justify-content:center', 'align-items:center',
                'border:1px solid #656565', 'border-radius:5px',
                'background:#262626', 'color:#f1f1f1',
                'font:600 13px/1.2 Arial,sans-serif', 'white-space:nowrap'
            ].join(';');
            displayColor = '#f1f1f1';
            panel.appendChild(display);
            return display;
        }
        function renderCountdown(el, seconds) {
            const time = format(seconds);
            if (el.dataset.remaining !== time) { el.dataset.remaining = time; el.textContent = `Hospital: ${time}`; }
            const color = seconds > 60 ? '#f1f1f1' : seconds > 10 ? '#facc15' : seconds > 3 ? '#fb923c' : '#ff4545';
            if (color !== displayColor) { el.style.color = color; displayColor = color; }
        }
        function position() {
            positionTimer = null;
            if (!state.active || state.combat !== false || doc.visibilityState !== 'visible') return;
            const panel = findPanel(doc);
            if (!panel) return;
            const seconds = state.until - Math.floor(now() / 1000);
            if (seconds <= 0) return;
            const el = ensureDisplay(panel);
            if (el) renderCountdown(el, seconds);
        }
        function queuePosition() {
            if (positionTimer === null && state.active && doc.visibilityState === 'visible') positionTimer = win.setTimeout(position, 0);
        }
        function render() {
            updateTimer = null;
            if (!state.active || state.combat !== false || doc.visibilityState !== 'visible') return;
            if (currentTarget() !== state.targetId) { navigate(); return; }
            const seconds = state.until - Math.floor(now() / 1000);
            if (seconds <= 0) {
                state.active = false; state.completed = true;
                removeDisplay(); cancelTimer(apiTimer); apiTimer = null;
                return;
            }
            const el = display;
            if (el && el.isConnected) {
                renderCountdown(el, seconds);
            }
            updateTimer = win.setTimeout(render, 1000 - now() % 1000);
        }
        function scheduleApi() {
            cancelTimer(apiTimer); apiTimer = null;
            if (!state.targetId || !apiKey || state.blocked || state.combat !== false || doc.visibilityState !== 'visible' || request || state.completed) return;
            apiTimer = win.setTimeout(fetchStatus, Math.max(0, state.nextRequest - now()));
        }
        function failed(token, message) {
            if (token !== generation) return;
            if (currentTarget() !== state.targetId) { navigate(); return; }
            request = null;
            state.nextRequest = state.lastRequest + retryMs;
            syncCombat();
            if (state.combat !== false) return;
            lastApiResult = message; lastError = message;
            scheduleApi();
        }
        function fetchStatus() {
            apiTimer = null;
            if (!state.targetId || !apiKey || request || state.blocked || state.combat !== false || state.completed || doc.visibilityState !== 'visible') return;
            if (currentTarget() !== state.targetId) { navigate(); return; }
            syncCombat();
            if (state.combat !== false) return;
            if (now() < state.nextRequest) { scheduleApi(); return; }
            const token = ++generation, id = state.targetId;
            state.lastRequest = now(); state.nextRequest = state.lastRequest + refreshMs;
            lastApiResult = 'Request pending';
            try {
                request = send({
                    method: 'GET', url: `https://api.torn.com/v2/user/${id}/basic?comment=SimpleHospitalTimer`,
                    headers: { Authorization: `ApiKey ${apiKey}` }, timeout: 10_000,
                    onload(response) {
                        if (token !== generation) return;
                        if (currentTarget() !== id) { navigate(); return; }
                        request = null;
                        syncCombat();
                        if (state.combat !== false) return;
                        try {
                            const data = JSON.parse(response.responseText);
                            if (data.error) {
                                state.blocked = true; state.active = false;
                                cancelTimer(updateTimer); updateTimer = null; removeDisplay();
                                lastError = `Torn API ${data.error.code}: ${data.error.error}`; lastApiResult = 'Error';
                                return;
                            }
                            if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
                            const status = data.profile?.status;
                            if (!status || typeof status.state !== 'string') throw new Error('Missing profile.status');
                            const hospitalized = status.state.toLowerCase() === 'hospital';
                            const until = Number(status.until);
                            if (hospitalized && (!(typeof status.until === 'number' || (typeof status.until === 'string' && /^\d+$/.test(status.until))) || !Number.isSafeInteger(until) || until <= 0)) throw new Error('Invalid hospital expiry');
                            lastError = ''; lastApiResult = `Target status: ${status.state}`;
                            if (hospitalized && until > now() / 1000) {
                                state.until = until; state.active = true; state.completed = false;
                                cancelTimer(updateTimer); render(); queuePosition(); scheduleApi();
                            } else {
                                state.active = false; state.completed = true;
                                cancelTimer(updateTimer); updateTimer = null; removeDisplay();
                            }
                        } catch (error) { failed(token, `Invalid API response: ${error.message}`); }
                    },
                    onerror() { failed(token, 'API network request failed'); },
                    ontimeout() { failed(token, 'API request timed out'); }
                });
            } catch (error) { failed(token, `API request failed: ${error.message}`); }
        }
        function syncCombat() {
            let phase = combatPhase(doc);
            if (phase === 'idle' && state.fightPending) phase = 'unknown';
            if (phase === 'active' || phase === 'victory' || phase === 'finishing') state.fightPending = true;
            if (phase === 'result') state.fightPending = false;
            const combat = phase === 'unknown' ? null : phase !== 'idle';
            const previous = state.combat;
            state.phase = phase;
            state.combat = combat;
            if (combat !== false) {
                if (request) abortRequest();
                cancelTimer(updateTimer); updateTimer = null;
                cancelTimer(apiTimer); apiTimer = null;
                if (combat === true) { if (transitionMode !== 'finish' || phase === 'result') stopTransition(); state.active = false; removeDisplay(); }
            } else if (previous === true) {
                if (transitionMode === 'finish') stopTransition();
                state.completed = false;
                state.nextRequest = Math.max(state.nextRequest, state.lastRequest + refreshMs);
            }
            return combat;
        }
        function reconcile() {
            positionTimer = null;
            const target = currentTarget();
            if (target !== state.targetId) { navigate(); return; }
            if (!target || doc.visibilityState !== 'visible') return;
            const previous = state.combat;
            const combat = syncCombat();
            if (previous === null && combat !== null) stopReconcile();
            if (combat === false && previous !== false) {
                if (state.active) { cancelTimer(updateTimer); render(); }
                scheduleApi();
            }
            if (state.active && combat === false) position();
        }
        function watchTransition(mode) {
            if (transitionObserver || !state.targetId || doc.visibilityState !== 'visible') return;
            const root = one(doc, '#attack-root');
            if (!root) return;
            transitionMode = mode;
            transitionObserver = new win.MutationObserver(() => {
                if (transitionQueued === null) transitionQueued = win.setTimeout(() => { transitionQueued = null; reconcile(); }, 0);
            });
            transitionObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
            transitionTimer = win.setTimeout(stopTransition, 30000);
        }
        function boundedReconcile() {
            if (!state.targetId || !apiKey || doc.visibilityState !== 'visible') return;
            if (currentTarget() !== state.targetId) { navigate(); return; }
            if (!observer && doc.documentElement) {
                observer = new win.MutationObserver(() => {
                    if (positionTimer === null) positionTimer = win.setTimeout(reconcile, 0);
                });
                observer.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
            }
            cancelTimer(observerTimer);
            observerTimer = win.setTimeout(stopReconcile, state.combat === null ? 15000 : 1000);
            if (positionTimer === null) positionTimer = win.setTimeout(reconcile, 0);
        }
        function navigate() {
            personal?.navigate();
            profileSettings?.navigate();
            const target = currentTarget();
            if (target !== state.targetId) reset(target);
            else if (target && state.completed) { state.completed = false; state.nextRequest = Math.max(state.nextRequest, state.lastRequest + refreshMs); }
            if (!target || !apiKey || doc.visibilityState !== 'visible') return;
            syncCombat();
            if (state.active && state.until <= Math.floor(now() / 1000)) { state.active = false; state.completed = false; removeDisplay(); }
            if (state.combat === false) { if (state.active) { cancelTimer(updateTimer); render(); queuePosition(); } scheduleApi(); }
            boundedReconcile();
        }
        function visibility() {
            personal?.visibility();
            if (doc.visibilityState !== 'visible') {
                cancelTimer(updateTimer); updateTimer = null;
                cancelTimer(apiTimer); apiTimer = null;
                stopReconcile(); stopTransition(); abortRequest(); removeDisplay();
            } else navigate();
        }
        win.addEventListener('popstate', navigate);
        win.addEventListener('hashchange', navigate);
        win.addEventListener('pageshow', navigate);
        win.addEventListener('resize', boundedReconcile);
        doc.addEventListener('visibilitychange', visibility);
        function manualInput(event) {
            if (!event.isTrusted || !state.targetId || !apiKey || doc.visibilityState !== 'visible') return;
            let finishing = false;
            if (event.type === 'keydown') {
                if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
                    (event.target instanceof win.Element && event.target.closest('input, textarea, select, button, [contenteditable]:not([contenteditable="false"]), [role="textbox"]'))) return;
            } else {
                if (!(event.target instanceof win.Element)) return;
                const button = event.target.closest('button');
                if (!button) return;
                const text = button.textContent.trim().replace(/\s+/g, ' ').toLowerCase();
                if (button.id !== 'likidy-attack-controller-button' && text !== 'start fight' && text !== 'leave') return;
                finishing = text === 'leave';
            }
            const previous = state.combat;
            const combat = syncCombat();
            if (state.phase === 'finishing' || state.phase === 'result') return;
            if (combat === true && !finishing && state.phase !== 'victory') return;
            if (combat === false && previous !== false) scheduleApi();
            watchTransition(finishing || previous === true || state.phase === 'victory' ? 'finish' : 'entry');
        }
        doc.addEventListener('click', manualInput, { capture: true, passive: true });
        doc.addEventListener('keydown', manualInput, { capture: true, passive: true });
        navigate();
        return { navigate, visibility, getState: () => ({ ...state }), position };
    }

    function createPdaTransport(win, httpGet) {
        return options => {
            let finished = false;
            const timer = win.setTimeout(() => { if (!finished) { finished = true; options.ontimeout(); } }, options.timeout);
            const finish = callback => value => {
                if (finished) return;
                finished = true; win.clearTimeout(timer); callback(value);
            };
            const reject = finish(() => options.onerror());
            try {
                Promise.resolve(httpGet(options.url, options.headers)).then(finish(reply => {
                    const status = Number(reply?.status ?? reply?.statusCode);
                    const raw = reply?.responseText ?? reply?.response ?? reply?.data;
                    try { options.onload({ status, responseText: typeof raw === 'string' ? raw : JSON.stringify(raw) }); }
                    catch (_) { options.onerror(); }
                }), reject);
            } catch (_) { Promise.resolve().then(reject); }
            return { abort() { if (!finished) { finished = true; win.clearTimeout(timer); } } };
        };
    }

    function createPdaStorage(win) {
        return {
            getValue(key, fallback) { try { const value = win.localStorage.getItem(key); return value === null ? fallback : JSON.parse(value); } catch (_) { return fallback; } },
            setValue(key, value) { try { win.localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { win.alert('Could not save the hospital timer setting.'); return false; } },
            listen(key, callback) { win.addEventListener('storage', event => { if (event.key === key || event.key === null) { let value; try { value = JSON.parse(event.newValue); } catch (_) { value = false; } callback(key, null, value); } }); }
        };
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { readTargetId, findPanel, format, createTimer, createPersonalTimer, createProfileSettings, createPdaTransport, createPdaStorage };
    } else {
        const key = '###PDA-APIKEY###';
        const apiKey = /^[a-z0-9]{16}$/i.test(key) ? key : '';
        const storage = createPdaStorage(window);
        const personal = createPersonalTimer({ document, window, now: Date.now, ...storage });
        const profileSettings = createProfileSettings({ document, window }, personal);
        const send = createPdaTransport(window, typeof PDA_httpGet === 'function' ? PDA_httpGet : () => { throw new Error('PDA HTTP unavailable'); });
        createTimer({ document, window, now: Date.now, personal, profileSettings, apiKey, send });
    }
})();
