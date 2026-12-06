// ==UserScript==
// @name         Likidy's Inventory Exporter
// @namespace    likidyspliff-torn-tools
// @version      1.2.1
// @description  Read-only Torn inventory exporter with item types and market values.
// @match        https://www.torn.com/*
// @connect      api.torn.com
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// ==/UserScript==

(function () {
    'use strict';

    const KEY_STORAGE = 'inventoryExporterApiKey';
    const CATALOG_CACHE = 'inventoryExporterCatalog';
    const CATALOG_CACHE_TIME = 'inventoryExporterCatalogTime';

    const LIMIT = 250;
    const CATALOG_TTL = 10 * 60 * 1000; // 10 minutes

    const INVENTORY_CATEGORIES = [
        'Collectible',
        'Clothing',
        'Other',
        'Tool',
        'Melee',
        'Defensive',
        'Material',
        'Car',
        'Primary',
        'Secondary',
        'Book',
        'Special',
        'Supply Pack',
        'Temporary',
        'Enhancer',
        'Artifact',
        'Flower',
        'Booster',
        'Medical',
        'Candy',
        'Jewelry',
        'Alcohol',
        'Plushie',
        'Drug',
        'Energy Drink'
    ];

    function getApiKey() {
        let key = GM_getValue(KEY_STORAGE, '');

        if (!key) {
            key = prompt(
                'Enter your Torn API key.\n\n' +
                'Use a dedicated Minimal Access key.\n' +
                'It is stored locally by Tampermonkey.'
            );

            if (!key) {
                throw new Error('No API key entered.');
            }

            key = key.trim();

            if (key.length !== 16) {
                throw new Error('Torn API keys should be 16 characters.');
            }

            GM_setValue(KEY_STORAGE, key);
        }

        return key;
    }

    function redactCredential(message, apiKey) {
        return String(message)
            .split(apiKey).join('[redacted]')
            .split(encodeURIComponent(apiKey)).join('[redacted]');
    }

    function apiRequest(url, apiKey) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url,
                headers: { Authorization: `ApiKey ${apiKey}` },
                timeout: 20000,

                onload: response => {
                    try {
                        const data = JSON.parse(response.responseText);

                        if (data.error) {
                            const message =
                                data.error.error ||
                                data.error.message ||
                                JSON.stringify(data.error);

                            reject(new Error(`Torn API error: ${message}`));
                            return;
                        }

                        resolve(data);
                    } catch {
                        reject(new Error('Could not parse Torn API response.'));
                    }
                },

                onerror: () =>
                    reject(new Error('Network error contacting Torn API.')),

                ontimeout: () =>
                    reject(new Error('Torn API request timed out.'))
            });
        }).catch(error => {
            throw new Error(redactCredential(error?.message || 'Unexpected request error.', apiKey));
        });
    }

    async function fetchInventory() {
        const apiKey = getApiKey();
        const allItems = [];

        for (const category of INVENTORY_CATEGORIES) {
            let offset = 0;

            while (true) {
                const url =
                    'https://api.torn.com/v2/user/inventory' +
                    `?cat=${encodeURIComponent(category)}` +
                    `&limit=${LIMIT}` +
                    `&offset=${offset}` +
                    '&comment=InvExporter';

                const data = await apiRequest(url, apiKey);
                const items = data?.inventory?.items;

                if (!Array.isArray(items)) {
                    throw new Error(
                        `Unexpected inventory response for ${category}.`
                    );
                }

                allItems.push(...items);

                if (items.length < LIMIT) {
                    break;
                }

                offset += LIMIT;
            }
        }

        return allItems;
    }

    async function fetchItemCatalog() {
        const cached = GM_getValue(CATALOG_CACHE, null);
        const cacheTime = GM_getValue(CATALOG_CACHE_TIME, 0);

        if (
            cached &&
            Array.isArray(cached) &&
            Date.now() - cacheTime < CATALOG_TTL
        ) {
            return cached;
        }

        const apiKey = getApiKey();

        const url =
            'https://api.torn.com/v2/torn/items' +
            '?comment=InvExporter';

        const data = await apiRequest(url, apiKey);

        if (!Array.isArray(data?.items)) {
            throw new Error('Unexpected Torn item catalog response.');
        }

        GM_setValue(CATALOG_CACHE, data.items);
        GM_setValue(CATALOG_CACHE_TIME, Date.now());

        return data.items;
    }

    function aggregateInventory(items) {
        const grouped = new Map();

        for (const item of items) {
            const key = `${item.id}|${item.faction_owned ? 1 : 0}`;

            if (!grouped.has(key)) {
                grouped.set(key, {
                    id: Number(item.id),
                    name: item.name,
                    amount: 0,
                    equipped: false,
                    factionOwned: Boolean(item.faction_owned)
                });
            }

            const row = grouped.get(key);

            row.amount += Number(item.amount || 0);
            row.equipped ||= Boolean(item.equipped);
        }

        return [...grouped.values()];
    }

    function createCatalogMap(catalog) {
        const map = new Map();

        for (const item of catalog) {
            map.set(Number(item.id), item);
        }

        return map;
    }

    function enrichRows(inventory, catalog) {
        const catalogMap = createCatalogMap(catalog);

        return aggregateInventory(inventory)
            .map(row => {
                const meta = catalogMap.get(row.id);

                const marketPrice =
                    Number(meta?.value?.market_price || 0);

                return {
                    ...row,
                    type: meta?.type || 'Unknown',
                    marketPrice,
                    totalValue: marketPrice * row.amount
                };
            })
            .sort((a, b) => b.totalValue - a.totalValue);
    }

    function money(value) {
        return '$' + Math.round(value).toLocaleString('en-US');
    }

    function escapeMarkdown(value) {
        return String(value)
            .replace(/\|/g, '\\|')
            .replace(/\n/g, ' ');
    }

    function makeMarkdown(rows) {
        const totalQuantity =
            rows.reduce((sum, row) => sum + row.amount, 0);

        const totalValue =
            rows.reduce((sum, row) => sum + row.totalValue, 0);

        const equippedValue =
            rows
                .filter(row => row.equipped)
                .reduce((sum, row) => sum + row.totalValue, 0);

        const factionOwnedValue =
            rows
                .filter(row => row.factionOwned)
                .reduce((sum, row) => sum + row.totalValue, 0);

        const lines = [
            '# Torn Inventory',
            '',
            `Distinct items: ${rows.length}`,
            `Total quantity: ${totalQuantity}`,
            `Estimated inventory market value: ${money(totalValue)}`,
            `Equipped gear market value: ${money(equippedValue)}`,
            `Faction-owned item value: ${money(factionOwnedValue)}`,
            '',
            '> Values use Torn generic market prices. Unique weapon/armor rolls may be worth more or less than the generic value.',
            '',
            '| Item | Qty | Type | Each | Total | Equipped | Faction-owned | Item ID |',
            '|---|---:|---|---:|---:|:---:|:---:|---:|'
        ];

        for (const row of rows) {
            lines.push(
                `| ${escapeMarkdown(row.name)} ` +
                `| ${row.amount} ` +
                `| ${escapeMarkdown(row.type)} ` +
                `| ${money(row.marketPrice)} ` +
                `| ${money(row.totalValue)} ` +
                `| ${row.equipped ? 'Yes' : ''} ` +
                `| ${row.factionOwned ? 'Yes' : ''} ` +
                `| ${row.id} |`
            );
        }

        return lines.join('\n');
    }

    async function exportInventory(button) {
        const originalText = button?.textContent;

        try {
            if (button) {
                button.disabled = true;
                button.textContent = 'Loading...';
            }

            const [inventory, catalog] = await Promise.all([
                fetchInventory(),
                fetchItemCatalog()
            ]);

            const rows = enrichRows(inventory, catalog);
            const markdown = makeMarkdown(rows);

            GM_setClipboard(markdown, 'text');

            console.log('Torn Inventory Export:\n\n' + markdown);

            if (button) {
                button.textContent = 'Copied!';
            }

            alert(
                'Inventory copied to clipboard.\n\n' +
                `${rows.length} distinct item rows found.\n\n` +
                'Paste it directly into ChatGPT.'
            );

        } catch (error) {
            const safeMessage = String(error?.message || 'Unexpected error.');
            console.error(safeMessage);

            alert(
                'Inventory export failed:\n\n' +
                safeMessage
            );

            if (button) {
                button.textContent = 'Error';
            }

        } finally {
            if (button) {
                setTimeout(() => {
                    button.disabled = false;
                    button.textContent = originalText;
                }, 1500);
            }
        }
    }

    function createButton() {
        if (document.getElementById('torn-inventory-export-button')) {
            return;
        }

        const button = document.createElement('button');

        button.id = 'torn-inventory-export-button';
        button.textContent = 'Copy Inventory';

        Object.assign(button.style, {
            position: 'fixed',
            left: '20px',
            bottom: '20px',
            zIndex: '999999',
            padding: '7px 11px',
            background: '#333',
            color: '#ddd',
            border: '1px solid #777',
            borderRadius: '5px',
            cursor: 'pointer',
            fontWeight: 'bold',
            fontSize: '12px',
            boxShadow: '0 2px 8px rgba(0,0,0,.5)',
            opacity: '0.9'
        });

        button.addEventListener(
            'click',
            () => exportInventory(button)
        );

        document.body.appendChild(button);
    }

    GM_registerMenuCommand(
        'Export inventory now',
        () => exportInventory()
    );

    GM_registerMenuCommand(
        'Set / change Torn API key',
        () => {
            const key = prompt('Enter the new Torn API key:');

            if (!key) return;

            const cleanKey = key.trim();

            if (cleanKey.length !== 16) {
                alert('Torn API keys should be 16 characters.');
                return;
            }

            GM_setValue(KEY_STORAGE, cleanKey);

            GM_deleteValue(CATALOG_CACHE);
            GM_deleteValue(CATALOG_CACHE_TIME);

            alert('API key saved locally.');
        }
    );

    GM_registerMenuCommand(
        'Forget Torn API key',
        () => {
            GM_deleteValue(KEY_STORAGE);
            GM_deleteValue(CATALOG_CACHE);
            GM_deleteValue(CATALOG_CACHE_TIME);

            alert('Stored API key and item cache cleared.');
        }
    );

    GM_registerMenuCommand(
        'Refresh item prices',
        () => {
            GM_deleteValue(CATALOG_CACHE);
            GM_deleteValue(CATALOG_CACHE_TIME);

            alert(
                'Cached item prices cleared. ' +
                'The next export will fetch fresh values.'
            );
        }
    );

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            createButton
        );
    } else {
        createButton();
    }
})();