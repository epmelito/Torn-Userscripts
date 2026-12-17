// ==UserScript==
// @name         Likidy's Merit Exporter
// @namespace    likidyspliff-torn-tools
// @version      0.1.0
// @license      MIT
// @description  Copy a private, read-only snapshot of remaining honors and medals with API progress.
// @match        https://www.torn.com/page.php*
// @match        https://www.torn.com/awards.php*
// @connect      api.torn.com
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    if (location.pathname !== '/awards.php' &&
        new URLSearchParams(location.search).get('sid') !== 'awards') return;

    const VERSION = '0.1.0';
    const KEY_STORAGE = 'meritExporterApiKey';
    const API_BASE = 'https://api.torn.com/v2';
    const CATEGORIES = {
        honors: ['attacking', 'camo', 'weapons', 'education', 'crimes', 'drugs',
            'jail', 'hospital', 'travel', 'gym', 'level', 'competitions', 'money',
            'items', 'commitment', 'casino', 'missions', 'misc'],
        medals: ['general', 'attacking', 'crimes', 'commitment', 'rank', 'level', 'networth']
    };
    const TASKS = Object.entries(CATEGORIES).flatMap(([type, categories]) =>
        categories.map(category => ({ type, category })));
    let exporting = false;

    function setKey() {
        const input = prompt('Enter your Torn Merit Exporter API key.\n\n' +
            'Use your own Minimal Access key (or a suitable higher-access key).\n' +
            'The key is stored locally by your userscript manager.');
        if (input === null || !input.trim()) return null;
        const key = input.trim();
        if (!/^[a-zA-Z0-9]{16}$/.test(key)) {
            throw new Error('Enter a valid 16-character Torn API key.');
        }
        GM_setValue(KEY_STORAGE, key);
        return key;
    }

    function apiRequest(key, selection, category) {
        const url = new URL(`${API_BASE}/user/${selection}`);
        if (category) url.searchParams.set('cat', category);
        url.searchParams.set('comment', 'MeritExport');
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url: url.toString(),
                headers: { Authorization: `ApiKey ${key}` },
                timeout: 20000,
                onload(response) {
                    let data;
                    try { data = JSON.parse(response.responseText); }
                    catch { /* Non-JSON errors handled below. */ }
                    if (data?.error) {
                        const code = Number(data.error.code);
                        const message = String(data.error.error || data.error.message || 'Unknown API error')
                            .split(key).join('[redacted]').slice(0, 300);
                        const error = new Error(`Torn API error ${Number.isFinite(code) ? code : '?'}: ${message}`);
                        // Stop rather than repeatedly sending an invalid key or hitting a rate limit.
                        error.stop = [2, 5, 8, 10, 13, 16, 18].includes(code) || response.status === 429;
                        reject(error);
                    } else if (response.status < 200 || response.status >= 300) {
                        const error = new Error(`HTTP ${response.status}`);
                        error.stop = [401, 403, 429].includes(response.status);
                        reject(error);
                    } else if (!data || typeof data !== 'object' || Array.isArray(data)) {
                        reject(new Error('Invalid JSON response.'));
                    } else {
                        resolve(data);
                    }
                },
                onerror: () => reject(new Error('Network error contacting Torn API.')),
                ontimeout: () => reject(new Error('Torn API request timed out.')),
                onabort: () => reject(new Error('Torn API request aborted.'))
            });
        });
    }

    function validCount(value) {
        return Number.isSafeInteger(value) && value >= 0;
    }

    function parseCategory(data, type, category) {
        const rows = data[type];
        if (!Array.isArray(rows)) throw new Error(`Missing ${type} array.`);
        const ids = new Set();
        return rows.map(row => {
            if (!row || !validCount(row.id) || typeof row.name !== 'string' ||
                typeof row.description !== 'string' || typeof row.is_unlocked !== 'boolean') {
                throw new Error('Unrecognized detailed award record.');
            }
            if (ids.has(row.id)) throw new Error(`Duplicate award ID ${row.id} within category.`);
            ids.add(row.id);
            if (row.is_unlocked) return { id: row.id, earned: true };

            const progress = row.progress;
            const progressValid = progress && Number.isSafeInteger(progress.current) &&
                Number.isSafeInteger(progress.target);
            const award = {
                id: row.id,
                type: type === 'honors' ? 'honor' : 'medal',
                category,
                name: row.name,
                description: row.description,
                current: progressValid ? progress.current : null,
                target: progressValid ? progress.target : null
            };
            if (type === 'honors') {
                award.is_tracked = typeof row.is_tracked === 'boolean' ? row.is_tracked : null;
            }
            const warning = progress !== null && !progressValid ||
                (type === 'honors' && (award.is_tracked === null ||
                    (award.is_tracked && !progressValid) || (!award.is_tracked && progressValid))) ||
                (type === 'medals' && !progressValid);
            return { id: row.id, earned: false, award, warning };
        });
    }

    async function collect(key, onProgress) {
        const startedAt = new Date().toISOString();
        const errors = [];
        const warnings = [];
        const coverage = { honors: {}, medals: {} };
        const seen = { honors: new Map(), medals: new Map() };
        const earned = { honors: 0, medals: 0 };
        const expected = { honors: null, medals: null };
        const remaining = [];
        let stop = null;
        let requests = 0;
        const report = () => onProgress(++requests, TASKS.length + 1);

        try {
            report();
            const data = await apiRequest(key, 'merits');
            if (!validCount(data.merits?.honors) || !validCount(data.merits?.medals)) {
                throw new Error('Missing or invalid earned-award counts.');
            }
            expected.honors = data.merits.honors;
            expected.medals = data.merits.medals;
        } catch (error) {
            errors.push({ endpoint: 'merits', error: error.message });
            if (error.stop) stop = error.message;
        }

        for (const { type, category } of TASKS) {
            if (stop) {
                coverage[type][category] = { status: 'skipped' };
                errors.push({ endpoint: type, category, error: 'Skipped after fatal API error.' });
                continue;
            }
            try {
                report();
                const rows = parseCategory(await apiRequest(key, type, category), type, category);
                // Reject an ambiguous category rather than silently double-counting awards.
                for (const row of rows) {
                    if (seen[type].has(row.id)) {
                        throw new Error(`Award ID ${row.id} also appeared in ${seen[type].get(row.id)}.`);
                    }
                }
                let earnedHere = 0;
                for (const row of rows) {
                    seen[type].set(row.id, category);
                    if (row.earned) { earned[type]++; earnedHere++; }
                    else {
                        remaining.push(row.award);
                        if (row.warning) warnings.push({ type, category, id: row.id,
                            warning: 'Missing, invalid or inconsistent progress fields; review API response.' });
                    }
                }
                coverage[type][category] = { status: 'ok', earned: earnedHere, remaining: rows.length - earnedHere };
            } catch (error) {
                coverage[type][category] = { status: 'failed' };
                errors.push({ endpoint: type, category, error: error.message });
                if (error.stop) stop = error.message;
            }
        }

        const reconciliation = {};
        for (const type of Object.keys(CATEGORIES)) {
            const allCategories = CATEGORIES[type].every(cat => coverage[type][cat]?.status === 'ok');
            reconciliation[type] = !allCategories || expected[type] === null ? 'unverified' :
                earned[type] === expected[type] ? 'match' : 'mismatch';
            if (reconciliation[type] === 'mismatch') warnings.push({ type,
                warning: 'Earned category count differs from user/merits; awards may have changed during export or category coverage may differ.' });
        }
        const successfulCategories = TASKS.filter(({type, category}) => coverage[type][category]?.status === 'ok').length;
        const complete = successfulCategories === TASKS.length && !errors.length && !warnings.length &&
            Object.values(reconciliation).every(value => value === 'match');
        return {
            exporter: 'Torn Merit Exporter', version: VERSION, started_at: startedAt,
            generated_at: new Date().toISOString(), complete,
            requests_attempted: requests, categories_expected: TASKS.length, categories_succeeded: successfulCategories,
            earned_reported: expected, earned_in_categories: earned, reconciliation,
            remaining_count: remaining.length, coverage, errors, warnings, awards: remaining
        };
    }

    function serialize(snapshot) {
        // One compact JSON record per award keeps the snapshot readable without excessive whitespace.
        const { awards, ...summary } = snapshot;
        return JSON.stringify(summary).slice(0, -1) + ',"awards":[\n' +
            awards.map(award => JSON.stringify(award)).join(',\n') + '\n]}';
    }

    async function exportMerits() {
        if (exporting) return;
        exporting = true;
        const button = document.getElementById('torn-merit-export-button');
        try {
            const key = GM_getValue(KEY_STORAGE, '') || setKey();
            if (!key) return;
            if (!/^[a-zA-Z0-9]{16}$/.test(key)) throw new Error('Stored key is invalid. Change it in the userscript menu.');
            if (button) button.disabled = true;
            const snapshot = await collect(key, (n, total) => {
                if (button) button.textContent = `Merits ${n}/${total}`;
            });
            if (!snapshot.categories_succeeded) {
                throw new Error('No award categories were retrieved. ' + (snapshot.errors[0]?.error || 'Check your connection and API key.'));
            }
            GM_setClipboard(serialize(snapshot), 'text');
            alert(`${snapshot.complete ? 'Merit export copied.' : 'Merit export copied (incomplete or unverified).'}\n\n` +
                `Remaining awards returned: ${snapshot.remaining_count}\n` +
                `Categories retrieved: ${snapshot.categories_succeeded}/${snapshot.categories_expected}\n` +
                `Errors: ${snapshot.errors.length}; warnings: ${snapshot.warnings.length}\n\n` +
                'Paste the JSON into ChatGPT, or save it as a .json file and upload it.');
        } catch (error) {
            alert(`Merit export failed:\n${error.message}`);
        } finally {
            exporting = false;
            if (button) { button.disabled = false; button.textContent = 'Copy Merits'; }
        }
    }

    function createButton() {
        if (document.getElementById('torn-merit-export-button')) return;
        const button = document.createElement('button');
        button.id = 'torn-merit-export-button';
        button.type = 'button';
        button.textContent = 'Copy Merits';
        Object.assign(button.style, {
            position: 'fixed', left: '20px', bottom: '104px', zIndex: '999999',
            padding: '7px 11px', background: '#333', color: '#ddd', border: '1px solid #777',
            borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px',
            boxShadow: '0 2px 8px rgba(0,0,0,.5)', opacity: '0.9'
        });
        button.addEventListener('click', exportMerits);
        document.body.appendChild(button);
    }

    GM_registerMenuCommand('Export merits now', exportMerits);
    GM_registerMenuCommand('Set / change Merit API key', () => {
        try { if (setKey()) alert('Merit Exporter API key saved locally.'); }
        catch (error) { alert(error.message); }
    });
    GM_registerMenuCommand('Forget Merit API key', () => {
        GM_deleteValue(KEY_STORAGE);
        alert('Stored Merit Exporter API key cleared.');
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', createButton, { once: true });
    else createButton();
})();
