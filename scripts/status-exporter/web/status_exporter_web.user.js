// ==UserScript==
// @name         Likidy's Status Exporter
// @namespace    likidyspliff-torn-tools
// @version      1.3.0
// @license      MIT
// @description  Read-only account status including stock holdings, cash balances, perks, war/travel and company effectiveness.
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

    const KEY_STORAGE = 'statusExporterApiKey';
    const API_BASE = 'https://api.torn.com/v2';
    const COMMENT = 'StatusExport';
    const LIMIT = 250;
    const STOCK_SELL_FEE_RATE = 0.001; // Torn's 0.1% fee on stock sales.

    /*
     * One combined request gets nearly all of the current account state.
     *
     * battlestats + money are why this script needs a Limited Access key.
     */
    const USER_SELECTIONS = [
        'profile',
        'bars',
        'cooldowns',
        'battlestats',
        'money',
        'refills',
        'merits',
        'workstats',
        'job',
        'jobpoints',
        'education',
        'faction',
        'organizedcrime',
        'property',
        'travel',
        'skills',
        'equipment',
        'weaponexp',
        'ammo',
        'icons',
        'perks',
        'gym',
        'timestamp'
    ];

    /*
     * Only inventory categories useful for a normal progression-status review.
     * Full inventory remains the job of the separate Inventory Exporter.
     * Include owned enhancers and strategically relevant inventory categories.
     */
    const STATUS_INVENTORY_CATEGORIES = [
        'Drug',
        'Alcohol',
        'Candy',
        'Medical',
        'Energy Drink',
        'Booster',
        'Book',
        'Supply Pack',
        'Special',
        'Enhancer'
    ];

    const SUITCASE_BONUS_BY_NAME = new Map([
        ['Small Suitcase', 1],
        ['Medium Suitcase', 2],
        ['Large Suitcase', 3]
    ]);

    /*
     * Item IDs are a fallback in case item names ever change or are omitted.
     */
    const SUITCASE_BONUS_BY_ID = new Map([
        [419, 1],
        [420, 2],
        [421, 3]
    ]);

    const SUITCASE_NAMES = new Set(
        SUITCASE_BONUS_BY_NAME.keys()
    );

    function getApiKey() {
        let key = GM_getValue(KEY_STORAGE, '');

        if (!key) {
            key = prompt(
                'Enter your Torn Status Exporter API key.\n\n' +
                'Use the dedicated Limited Access key you created.\n' +
                'The key is stored locally by Tampermonkey.'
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

    function apiRequest(path, params = {}) {
        const key = getApiKey();

        const url = new URL(API_BASE + path);

        for (const [name, value] of Object.entries(params)) {
            if (
                value !== undefined &&
                value !== null &&
                value !== ''
            ) {
                url.searchParams.set(name, String(value));
            }
        }

        url.searchParams.set('comment', COMMENT);

        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url: url.toString(),

                /*
                 * API v2 officially supports Authorization headers.
                 * This keeps the key out of the URL.
                 */
                headers: {
                    Authorization: `ApiKey ${key}`
                },

                timeout: 20000,

                onload: response => {
                    try {
                        const data = JSON.parse(response.responseText);

                        if (data?.error) {
                            const message =
                                data.error.error ||
                                data.error.message ||
                                JSON.stringify(data.error);

                            reject(
                                new Error(`Torn API error: ${message}`)
                            );
                            return;
                        }

                        if (response.status < 200 || response.status >= 300) {
                            reject(new Error(`Torn API HTTP ${response.status}`));
                            return;
                        }
                        if (!data || typeof data !== 'object' || Array.isArray(data)) {
                            reject(new Error('Unexpected Torn API response.'));
                            return;
                        }
                        resolve(data);

                    } catch {
                        reject(
                            new Error(
                                'Could not parse Torn API response.'
                            )
                        );
                    }
                },

                onerror: () => {
                    reject(
                        new Error(
                            'Network error contacting Torn API.'
                        )
                    );
                },

                ontimeout: () => {
                    reject(
                        new Error('Torn API request timed out.')
                    );
                }
            });
        });
    }

    async function safeApiRequest(path, params = {}) {
        try {
            return await apiRequest(path, params);
        } catch (error) {
            console.warn(
                `Optional request failed: ${path}`,
                error
            );

            return {
                __error: error.message
            };
        }
    }

    async function fetchCoreStatus() {
        return apiRequest('/user', {
            selections: USER_SELECTIONS.join(',')
        });
    }

    async function fetchReferenceData() {
        const [education, merits, crimes] = await Promise.all([
            safeApiRequest('/torn/education'),
            safeApiRequest('/torn/merits'),
            safeApiRequest('/torn/crimes')
        ]);
        return { education, merits, crimes };
    }

    function crimeKey(value) {
        return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    async function fetchCrimeUniques(core, reference) {
        const result = new Map();
        if (!Array.isArray(core.skills)) return result;
        const catalog = reference?.crimes;
        const byName = new Map(Array.isArray(catalog)
            ? catalog.map(crime => [crimeKey(crime.name), crime]) : []);
        // Only started Crimes 2.0 skills. No historical tracking or per-crime logic.
        for (const skill of core.skills) {
            if (!(Number(skill.level) > 0)) continue;
            const key = crimeKey(skill.slug || skill.name);
            const crime = byName.get(key) || byName.get(crimeKey(skill.name));
            if (!crime || !Number.isInteger(crime.id) || crime.id <= 0) {
                if (!['hunting', 'racing', 'reviving'].includes(key)) result.set(key, 'Unknown (crime reference not matched)');
                continue;
            }
            if (result.has(key)) continue;
            const data = await safeApiRequest(`/user/${crime.id}/crimes`);
            const uniques = data?.crimes?.uniques;
            const total = crime.unique_outcomes_count;
            if (!Array.isArray(uniques) || !Number.isInteger(total) || total < 0 ||
                uniques.some(unique => !Number.isInteger(unique?.id))) {
                result.set(key, 'Unknown');
                continue;
            }
            const obtained = new Set(uniques.map(unique => unique.id));
            const expected = crime.unique_outcomes_ids;
            if (Array.isArray(expected) && expected.length === total) {
                const ids = new Set(expected);
                if ([...obtained].some(id => !ids.has(id))) {
                    result.set(key, 'Unknown (reference mismatch)');
                    continue;
                }
            }
            result.set(key, obtained.size <= total ? `${obtained.size}/${total}` : 'Unknown (reference mismatch)');
        }
        return result;
    }

    async function fetchAvailableOCs() {
        return safeApiRequest('/user/organizedcrimes');
    }

    async function fetchProgressStats() {
        // One compact, stable API view rather than a full personal-stats dump.
        return safeApiRequest('/user/personalstats', { cat: 'popular' });
    }

    async function fetchOwnCompanyEffectiveness(core) {
        // The employee endpoint exposes your own effectiveness with a Limited key.
        if (core?.job?.type !== 'company') {
            return null;
        }

        const data = await safeApiRequest('/company/employees');
        if (data.__error) return data;

        const employees = data.employees;
        if (!Array.isArray(employees)) {
            return { __error: 'Company employees data was not returned.' };
        }

        const own = employees.find(employee =>
            Number(employee.id) === Number(core.profile?.id)
        );
        if (!own) {
            return { __error: 'Your employee record was not found.' };
        }

        return own;
    }

    async function fetchFactionWars() {
        /*
         * Public-access endpoint containing the faction's current
         * ranked war, raids, and territory wars.
         */
        return safeApiRequest('/faction/wars');
    }

    async function fetchStockStatus() {
        /*
         * Only two additional read-only requests. Both are documented API v2
         * endpoints; user/stocks requires Limited Access, torn/stocks Public.
         * Failures are shown as unavailable, never mistaken for $0 holdings.
         */
        const [holdings, market] = await Promise.all([
            safeApiRequest('/user/stocks'),
            safeApiRequest('/torn/stocks')
        ]);
        return { holdings, market };
    }

    async function fetchStatusInventory() {
        const rows = [];
        const failures = [];

        /*
         * /user/inventory is cached for up to one hour per category.
         * Supplying a current timestamp bypasses that cache so newly bought,
         * sold, or consumed items appear in the status snapshot immediately.
         */
        const inventoryTimestamp =
            Math.floor(Date.now() / 1000);

        /*
         * Inventory API requires one category per request.
         */
        for (const category of STATUS_INVENTORY_CATEGORIES) {
            let offset = 0;

            while (true) {
                const data = await safeApiRequest(
                    '/user/inventory',
                    {
                        cat: category,
                        limit: LIMIT,
                        offset,
                        timestamp: inventoryTimestamp
                    }
                );

                if (data.__error) {
                    failures.push(`${category}: ${data.__error}`);
                    break;
                }

                const items = data?.inventory?.items;
                if (!Array.isArray(items)) {
                    failures.push(`${category}: inventory items not returned`);
                    break;
                }

                for (const item of items) {
                    if (!item || !Number.isInteger(item.id) || !item.name ||
                        !Number.isInteger(item.amount) || item.amount < 0 ||
                        typeof item.faction_owned !== 'boolean') {
                        if (!failures.some(message => message.startsWith(`${category}:`))) {
                            failures.push(`${category}: malformed inventory row`);
                        }
                        continue;
                    }

                    rows.push({
                        id: Number(item.id),
                        name: item.name,
                        amount: Number(item.amount || 0),
                        category,
                        factionOwned: Boolean(
                            item.faction_owned
                        )
                    });
                }

                if (items.length < LIMIT) {
                    break;
                }

                offset += LIMIT;
            }
        }

        /*
         * Aggregate duplicate stacks.
         */
        const grouped = new Map();

        for (const row of rows) {
            const key =
                `${row.id}|${row.category}|` +
                `${row.factionOwned ? 1 : 0}`;

            if (!grouped.has(key)) {
                grouped.set(key, {
                    ...row,
                    amount: 0
                });
            }

            grouped.get(key).amount += row.amount;
        }

        const items = [...grouped.values()]
            .filter(row => row.amount > 0)
            .sort((a, b) => {
                const cat =
                    a.category.localeCompare(b.category);

                if (cat !== 0) return cat;

                return a.name.localeCompare(b.name);
            });
        return { items, failures };
    }

    function stockSharePrice(value) {
        if (!Number.isFinite(Number(value))) return 'Unknown';
        return '$' + Number(value).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function isNumeric(value) {
        return typeof value === 'number' && Number.isFinite(value);
    }

    function availableStoredCash(moneyData) {
        // City Bank is locked until maturity; company funds are excluded.
        const faction = moneyData?.faction === null ? 0 : moneyData?.faction?.money;
        const fields = [moneyData?.wallet, faction, moneyData?.vault, moneyData?.cayman_bank];
        if (!fields.every(isNumeric)) return null;
        return fields.reduce((sum, value) => sum + value, 0);
    }

    const CASH_TOTAL_LABEL = 'Wallet + faction + vault + Cayman + net stock proceeds (excludes City Bank)';

    function formatStockBenefit(lines, bonus, reference) {
        const parts = [];
        if (reference?.description) parts.push(reference.description);
        if (typeof reference?.passive === 'boolean') parts.push(reference.passive ? 'passive' : 'claimable benefit');
        if (isNumeric(bonus?.increment)) parts.push(`increment: ${number(bonus.increment)}`);
        parts.push(`available: ${yesNo(bonus?.available)}`);
        if (isNumeric(bonus?.progress)) parts.push(`progress (API): ${number(bonus.progress)}`);
        const frequency = bonus?.frequency ?? reference?.frequency;
        if (isNumeric(frequency)) parts.push(`frequency (API): ${number(frequency)}`);
        // The schema does not document units for progress or frequency.
        lines.push(`  Benefit: ${parts.length ? parts.join(' | ') : 'Unknown'}`);
    }

    function formatStocks(lines, stockStatus, moneyData) {
        lines.push('## Stocks');
        const holdings = stockStatus?.holdings;
        const market = stockStatus?.market;
        if (!holdings || holdings.__error) {
            lines.push('Unavailable: ' +
                (holdings?.__error || 'No stock holdings response returned.'));
            lines.push('');
            return;
        }
        if (!Array.isArray(holdings.stocks) || holdings.stocks.some(stock =>
            !Number.isSafeInteger(stock?.shares) || stock.shares < 0 || !Number.isInteger(stock.id))) {
            lines.push('Unavailable: Unrecognized stock holdings response.');
            lines.push('');
            return;
        }

        const stocks = holdings.stocks.filter(stock => Number(stock?.shares) > 0);
        if (!stocks.length) {
            lines.push('No shares currently held.');
            lines.push('Total stock value: $0');
            lines.push('Estimated stock proceeds after 0.1% selling fee: $0');
            const cash = availableStoredCash(moneyData);
            lines.push(`${CASH_TOTAL_LABEL}: ${money(cash)}`);
            lines.push('');
            return;
        }

        const priceList = market?.stocks;
        if (market?.__error || !Array.isArray(priceList)) {
            lines.push('Market prices unavailable: ' +
                (market?.__error || 'No stock prices returned.'));
        }
        const prices = new Map(
            Array.isArray(priceList)
                ? priceList.map(stock => [Number(stock.id), stock])
                : []
        );
        let gross = 0;
        let allPricesKnown = true;
        const rows = stocks.map(stock => {
            const quote = prices.get(Number(stock.id));
            const shares = Number(stock.shares);
            const price = Number(quote?.market?.price);
            const priced = Boolean(quote) &&
                Number.isFinite(price) && price > 0 &&
                Number.isSafeInteger(shares) && shares > 0;
            const value = priced ? shares * price : null;
            if (value === null || !Number.isFinite(value)) {
                allPricesKnown = false;
            } else {
                gross += value;
            }
            return {
                label: quote?.acronym || `Stock #${stock.id}`,
                name: quote?.name || '',
                shares,
                price: priced ? price : null,
                value,
                bonus: stock.bonus,
                benefit: quote?.bonus
            };
        }).sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
        for (const row of rows) {
            const title = row.name ? `${row.label} (${row.name})` : row.label;
            lines.push(`- ${title}: ${number(row.shares)} shares` +
                (row.value === null || !Number.isFinite(row.value)
                    ? ' — price unavailable'
                    : ` × ${stockSharePrice(row.price)} = ${money(row.value)}`));
            formatStockBenefit(lines, row.bonus, row.benefit);
        }
        if (allPricesKnown) {
            const net = gross * (1 - STOCK_SELL_FEE_RATE);
            lines.push(`Total stock value: ${money(gross)}`);
            lines.push(`Estimated stock proceeds after 0.1% selling fee: ${money(net)}`);
            const cash = availableStoredCash(moneyData);
            lines.push(`${CASH_TOTAL_LABEL}: ${money(cash === null ? null : cash + net)}`);
        } else {
            lines.push('Total stock value: Unknown (one or more prices unavailable).');
            lines.push(`${CASH_TOTAL_LABEL}: Unknown (cannot safely value all holdings).`);
        }
        lines.push('Stock prices are estimates at export time; sale proceeds can change.');
        lines.push('');
    }

    function suitcaseCapacityBonus(item) {
        if (!item) {
            return 0;
        }

        const byId =
            SUITCASE_BONUS_BY_ID.get(Number(item.id));

        if (byId !== undefined) {
            return byId;
        }

        return (
            SUITCASE_BONUS_BY_NAME.get(item.name) || 0
        );
    }

    function getOwnedSuitcase(statusInventory) {
        if (!Array.isArray(statusInventory)) {
            return null;
        }

        const suitcases = statusInventory
            .filter(
                item =>
                    suitcaseCapacityBonus(item) > 0 &&
                    Number(item.amount) > 0
            )
            .sort(
                (a, b) =>
                    suitcaseCapacityBonus(b) -
                    suitcaseCapacityBonus(a)
            );

        return suitcases[0] || null;
    }

    function factionTravelCapacityBonus(perks) {
        if (!Array.isArray(perks?.faction)) {
            return 0;
        }

        let total = 0;

        for (const perk of perks.faction) {
            const match = String(perk).match(
                /([+-]?\s*\d+)\s+travel item capacity/i
            );

            if (!match) {
                continue;
            }

            total +=
                Number(
                    match[1].replace(/\s+/g, '')
                ) || 0;
        }

        return total;
    }

    function travelCapacityContext(
        property,
        perks,
        suitcase
    ) {
        const modifications =
            Array.isArray(property?.modifications)
                ? property.modifications
                : [];

        const staff =
            Array.isArray(property?.staff)
                ? property.staff
                : [];

        const hasAirstrip = modifications.some(
            modification =>
                String(modification).toLowerCase() ===
                'airstrip'
        );

        const hasPilot = staff.some(
            member =>
                String(member?.type).toLowerCase() ===
                    'pilot' &&
                Number(member?.amount) > 0
        );

        const airstripActive =
            hasAirstrip && hasPilot;

        const base = airstripActive ? 15 : 10;
        const faction =
            factionTravelCapacityBonus(perks);
        const suitcaseBonus =
            suitcaseCapacityBonus(suitcase);

        return {
            base,
            baseLabel: airstripActive
                ? 'Airstrip + Pilot'
                : 'Standard',
            faction,
            suitcase: suitcaseBonus,
            total: base + faction + suitcaseBonus
        };
    }

    function number(value) {
        if (
            value === null ||
            value === undefined ||
            Number.isNaN(Number(value))
        ) {
            return 'Unknown';
        }

        return Number(value).toLocaleString('en-US');
    }

    function yesNo(value) {
        return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : 'Unknown';
    }

    function money(value) {
        if (
            value === null ||
            value === undefined ||
            Number.isNaN(Number(value))
        ) {
            return 'Unknown';
        }

        return '$' +
            Math.round(Number(value))
                .toLocaleString('en-US');
    }

    function duration(seconds) {
        if (!isNumeric(seconds) || seconds < 0) return 'Unknown';
        seconds = Math.floor(seconds);

        if (seconds === 0) {
            return '0s';
        }

        const days = Math.floor(seconds / 86400);
        seconds %= 86400;

        const hours = Math.floor(seconds / 3600);
        seconds %= 3600;

        const minutes = Math.floor(seconds / 60);
        seconds %= 60;

        const parts = [];

        if (days) parts.push(`${days}d`);
        if (hours) parts.push(`${hours}h`);
        if (minutes) parts.push(`${minutes}m`);

        if (
            seconds &&
            days === 0 &&
            hours === 0
        ) {
            parts.push(`${seconds}s`);
        }

        return parts.join(' ') || '0s';
    }

    function tctTime(timestamp) {
        if (!isNumeric(timestamp) || timestamp <= 0) return 'Unknown';

        const date = new Date(
            Number(timestamp) * 1000
        );

        if (!Number.isFinite(date.getTime())) return 'Unknown';
        return (
            date.toISOString()
                .replace('T', ' ')
                .slice(0, 19) +
            ' TCT'
        );
    }

    function remainingUntil(timestamp, now) {
        if (!isNumeric(timestamp) || !isNumeric(now)) return null;

        return Math.max(
            0,
            Number(timestamp) - Number(now)
        );
    }

    function barFullIn(bar, now) {
        if (!bar) {
            return '';
        }

        if (!isNumeric(bar.current) || !isNumeric(bar.maximum)) return 'Unknown';
        if (bar.current >= bar.maximum) {
            return 'FULL';
        }

        const value = Number(bar.full_time || 0);

        if (!value) {
            return 'Unknown';
        }

        /*
         * Supports Torn returning either an absolute timestamp
         * or a remaining-second value.
         */
        const seconds =
            value > 1000000000
                ? value - now
                : value;

        return duration(seconds);
    }

    function barLine(label, bar, now) {
        if (!bar) {
            return `${label}: Unknown`;
        }

        return (
            `${label}: ${number(bar.current)} / ` +
            `${number(bar.maximum)} ` +
            `(full in ${barFullIn(bar, now)})`
        );
    }

    function formatProfileStatus(status, now) {
        if (!status) {
            return 'Unknown';
        }

        const parts = [];

        if (status.state) {
            parts.push(status.state);
        }

        if (status.description) {
            parts.push(status.description);
        }

        if (
            status.until &&
            Number(status.until) > now
        ) {
            parts.push(
                `until ${tctTime(status.until)} ` +
                `(${duration(
                    remainingUntil(status.until, now)
                )})`
            );
        }

        return parts.join(' — ') || 'Unknown';
    }

    function buildEducationMap(data) {
        const map = new Map();

        function walk(node) {
            if (!node) return;

            if (Array.isArray(node)) {
                for (const item of node) {
                    walk(item);
                }
                return;
            }

            if (typeof node !== 'object') {
                return;
            }

            if (Array.isArray(node.courses)) {
                for (const course of node.courses) {
                    if (
                        course &&
                        course.id !== undefined
                    ) {
                        map.set(
                            Number(course.id),
                            course.name ||
                            course.title ||
                            `Course ${course.id}`
                        );
                    }
                }
            }

            for (const value of Object.values(node)) {
                walk(value);
            }
        }

        walk(data?.education);

        return map;
    }

    function buildMeritMap(data) {
        const map = new Map();
        const merits = data?.merits;

        if (!Array.isArray(merits)) {
            return map;
        }

        for (const merit of merits) {
            if (merit?.id !== undefined) {
                map.set(
                    Number(merit.id),
                    merit.name ||
                    merit.title ||
                    `Merit ${merit.id}`
                );
            }
        }

        return map;
    }

    function getBattleModifierSummary(stats) {
        const seen = new Map();

        for (const statName of [
            'strength',
            'defense',
            'speed',
            'dexterity'
        ]) {
            const stat = stats?.[statName];

            if (!Array.isArray(stat?.modifiers)) {
                continue;
            }

            for (const modifier of stat.modifiers) {
                const key =
                    `${modifier.effect}|` +
                    `${modifier.value}|` +
                    `${modifier.type}`;

                if (!seen.has(key)) {
                    seen.set(key, modifier);
                }
            }
        }

        return [...seen.values()];
    }

    function battleStatLine(label, stat) {
        if (!stat) {
            return `${label}: Unknown`;
        }

        const modifier = isNumeric(stat.modifier) ? stat.modifier : null;

        let text =
            `${label}: ${number(stat.value)}`;

        if (modifier === null) {
            text += ' (modifier unknown)';
        } else if (modifier !== 0) {
            const sign =
                modifier > 0 ? '+' : '';

            text +=
                ` (${sign}${modifier}% modifier)`;
        }

        return text;
    }

    function currentJobPoints(job, jobpoints) {
        if (job?.type === 'company') {
            // Match company *type*, not its individual company ID.
            const found = Array.isArray(jobpoints?.companies)
                ? jobpoints.companies.find(entry =>
                    Number(entry.company?.id) === Number(job.type_id)
                )
                : null;
            return found ? Number(found.points) : null;
        }

        if (job?.type !== 'job' || !jobpoints?.jobs) return null;

        const name = String(job.name || '').toLowerCase();
        const keys = ['army', 'casino', 'education', 'grocer', 'law', 'medical'];
        const key = keys.find(item => name.includes(item));
        return key ? jobpoints.jobs[key] ?? null : null;
    }

    function formatActivePerks(lines, perks) {
        lines.push('## Active Perks');

        const categories = [
            'faction', 'job', 'property', 'education',
            'enhancer', 'book', 'stock', 'merit'
        ];

        if (!perks || typeof perks !== 'object' || Array.isArray(perks)) {
            lines.push('Unavailable from API.');
            lines.push('');
            return;
        }

        let count = 0;
        const hospitalPerks = [];
        // Keep API-provided wording, and do not assume an absent modifier is 0%.
        for (const category of [...new Set([...categories, ...Object.keys(perks)])]) {
            const entries = perks[category];
            if (!Array.isArray(entries) || !entries.length) continue;

            lines.push(`${category[0].toUpperCase() + category.slice(1)}:`);
            for (const entry of entries) {
                const text = String(entry);
                lines.push(`- ${text}`);
                if (/hospital/i.test(text)) {
                    hospitalPerks.push(`${category}: ${text}`);
                }
                count++;
            }
        }

        if (!count) lines.push('No active perks reported.');
        lines.push('Hospital-related perks: ' +
            (hospitalPerks.length ? hospitalPerks.join(' | ') : 'None reported by API'));
        lines.push('');
    }

    function formatProgressStats(lines, data) {
        lines.push('## Progress Indicators');
        if (!data || data.__error || !data.personalstats) {
            lines.push(`Unavailable: ${data?.__error || 'No personalstats returned'}`);
            lines.push('');
            return;
        }

        const p = data.personalstats;
        const rows = [
            ['Attacks won', p.attacking?.attacks?.won],
            ['Attacks lost', p.attacking?.attacks?.lost],
            ['Attack assists', p.attacking?.attacks?.assist],
            ['Ranked-war hits', p.attacking?.faction?.ranked_war_hits],
            ['Best kill streak', p.attacking?.killstreak?.best],
            ['Xanax taken', p.drugs?.xanax],
            ['Drug overdoses', p.drugs?.overdoses],
            ['Lifetime rehabilitations', p.drugs?.rehabilitations?.amount],
            ['Rehab fees paid', p.drugs?.rehabilitations?.fees, 'money'],
            ['Travel trips', p.travel?.total],
            ['Total awards', p.other?.awards],
            ['Current activity streak', p.other?.activity?.streak?.current],
            ['Recorded net worth', p.networth?.total, 'money']
        ];
        let found = 0;
        for (const [label, value, format] of rows) {
            if (value === null || value === undefined) continue;
            lines.push(`${label}: ${format === 'money' ? money(value) : number(value)}`);
            found++;
        }
        if (!found) lines.push('No recognized progress fields returned.');
        lines.push('');
    }

    function formatCompanyEffectiveness(lines, companyEmployee) {
        if (!companyEmployee) return;
        lines.push('Company effectiveness:');
        if (companyEmployee.__error) {
            lines.push(`- Unavailable: ${companyEmployee.__error}`);
        } else if (companyEmployee.effectiveness &&
                   typeof companyEmployee.effectiveness === 'object') {
            const efficiency = companyEmployee.effectiveness;
            lines.push(`- Total: ${number(efficiency.total)}`);
            for (const [key, label] of [
                ['addiction', 'Addiction modifier'],
                ['inactivity', 'Inactivity modifier'],
                ['settled_in', 'Settled-in modifier'],
                ['working_stats', 'Working-stat contribution']
            ]) {
                if (efficiency[key] !== null && efficiency[key] !== undefined) {
                    lines.push(`- ${label}: ${number(efficiency[key])}`);
                }
            }
        } else {
            lines.push('- Not available in this API response.');
        }
    }

    function warState(war, now) {
        if (!war) {
            return 'None';
        }

        const start = Number(war.start || 0);
        const end =
            war.end === null ||
            war.end === undefined
                ? null
                : Number(war.end);

        if (end && end <= now) {
            return 'Ended';
        }

        if (start && start > now) {
            return (
                `Scheduled — starts ${tctTime(start)} ` +
                `(${duration(start - now)})`
            );
        }

        return start > 0 ? 'Active' : 'Unknown';
    }

    function warParticipants(war) {
        if (!Array.isArray(war?.factions)) {
            return '';
        }

        return war.factions
            .map(faction => faction?.name)
            .filter(Boolean)
            .join(' vs ');
    }

    function formatFactionActivity(
        lines,
        factionWars,
        now
    ) {
        lines.push('## Faction Activity');

        if (factionWars?.__error) {
            lines.push(
                `Unavailable: ${factionWars.__error}`
            );
            lines.push('');
            return;
        }

        const wars = factionWars?.wars;

        if (!wars) {
            lines.push('Unavailable from API.');
            lines.push('');
            return;
        }

        const ranked = wars.ranked;

        if (ranked === undefined) {
            lines.push('Ranked war: Unknown');
        } else if (ranked === null) {
            lines.push('Ranked war: None');
        } else {
            let text =
                `Ranked war: ${warState(ranked, now)}`;

            const participants =
                warParticipants(ranked);

            if (participants) {
                text += ` — ${participants}`;
            }

            if (ranked.target !== undefined) {
                text +=
                    ` — target ${number(ranked.target)}`;
            }

            lines.push(text);
        }

        const raids =
            Array.isArray(wars.raids)
                ? wars.raids
                : [];

        if (!raids.length) {
            lines.push(Array.isArray(wars.raids) ? 'Raids: None' : 'Raids: Unknown');
        } else {
            lines.push(`Raids: ${raids.length}`);

            for (const raid of raids.slice(0, 5)) {
                const participants =
                    warParticipants(raid);

                lines.push(
                    `- ${warState(raid, now)}` +
                    `${participants
                        ? ` — ${participants}`
                        : ''}`
                );
            }
        }

        const territoryWars =
            Array.isArray(wars.territory)
                ? wars.territory
                : [];

        if (!territoryWars.length) {
            lines.push(Array.isArray(wars.territory) ? 'Territory wars: None' : 'Territory wars: Unknown');
        } else {
            lines.push(
                `Territory wars: ${territoryWars.length}`
            );

            for (
                const war of territoryWars.slice(0, 5)
            ) {
                const participants =
                    warParticipants(war);

                lines.push(
                    `- ${war.territory || 'Unknown territory'}: ` +
                    `${warState(war, now)}` +
                    `${participants
                        ? ` — ${participants}`
                        : ''}`
                );
            }
        }

        lines.push('');
    }

    function formatOC(lines, core, availableOCs, now) {
        lines.push('## Organized Crime');

        const oc = core.organizedCrime;

        if (oc === undefined) {
            lines.push('Current OC: Unknown');
        } else if (oc === null) {
            lines.push('Current OC: None');
        } else if (oc.error) {
            lines.push(
                `Current OC: ${oc.error}`
            );
        } else {
            lines.push(
                `Current OC: ${oc.name || 'Unknown'}`
            );

            if (oc.difficulty !== undefined) {
                lines.push(
                    `Difficulty: ${oc.difficulty}`
                );
            }

            if (oc.status) {
                lines.push(
                    `Status: ${oc.status}`
                );
            }

            if (oc.ready_at) {
                lines.push(
                    `Ready: ${tctTime(oc.ready_at)} ` +
                    `(${duration(
                        remainingUntil(
                            oc.ready_at,
                            now
                        )
                    )})`
                );
            }

            const userId = core.profile?.id;

            const ownSlot =
                Array.isArray(oc.slots)
                    ? oc.slots.find(
                        slot =>
                            slot?.user?.id === userId
                    )
                    : null;

            if (ownSlot) {
                lines.push(
                    `Your role: ` +
                    `${ownSlot.position || 'Unknown'}`
                );

                if (
                    ownSlot.checkpoint_pass_rate !==
                    undefined
                ) {
                    lines.push(
                        `Checkpoint pass rate: ` +
                        `${ownSlot.checkpoint_pass_rate}%`
                    );
                }
            }
        }

        const available =
            availableOCs?.organizedcrimes;

        if (Array.isArray(available)) {
            lines.push(
                `Recruiting OCs returned: ` +
                `${available.length} (showing first ${Math.min(5, available.length)} returned)`
            );

            for (
                const crime of available.slice(0, 5)
            ) {
                const slots =
                    Array.isArray(crime.slots)
                        ? crime.slots
                        : [];

                const slotText = slots
                    .map(slot => {
                        let text =
                            slot.position ||
                            'Unknown role';

                        if (
                            slot.checkpoint_pass_rate !==
                            undefined
                        ) {
                            text +=
                                ` (${slot.checkpoint_pass_rate}% CPR)`;
                        }

                        return text;
                    })
                    .join(', ');

                lines.push(
                    `- ${crime.name || 'Unknown OC'}` +
                    `${crime.difficulty !== undefined
                        ? ` [difficulty ${crime.difficulty}]`
                        : ''}` +
                    `${slotText
                        ? ` — ${slotText}`
                        : ''}`
                );
            }
        } else {
            lines.push('Recruiting OCs: Unavailable');
        }

        lines.push('');
    }

    function makeMarkdown(
        core,
        references,
        statusInventory,
        availableOCs,
        factionWars,
        progressStats,
        companyEmployee,
        stockStatus,
        crimeUniques = new Map()
    ) {
        const lines = [];

        const hasApiTimestamp = isNumeric(core.timestamp) && core.timestamp > 0;
        const now = hasApiTimestamp ? core.timestamp : Math.floor(Date.now() / 1000);

        const profile = core.profile || {};
        const bars = core.bars || {};
        const cooldowns =
            core.cooldowns || {};
        const moneyData =
            core.money || {};
        const refills =
            core.refills || {};
        const stats =
            core.battlestats || {};
        const work =
            core.workstats || {};
        const job = core.job;
        const jobpoints =
            core.jobpoints || {};
        const merits =
            core.merits || {};
        const faction = core.faction;
        const property =
            core.property || null;
        const travel =
            core.travel || null;
        const education =
            core.education || {};
        const equipment = core.equipment;
        const ammo = core.ammo;
        const icons = core.icons;
        const skills = core.skills;
        const perks = core.perks;
        const gym =
            core.gym || null;

        const inventoryItems = statusInventory?.items || [];
        const inventoryFailures = statusInventory?.failures || [];
        const consumables = inventoryItems.filter(item => !SUITCASE_NAMES.has(item.name) && !SUITCASE_BONUS_BY_ID.has(item.id));
        const suitcase = getOwnedSuitcase(inventoryItems.filter(item => !item.factionOwned));
        const suitcaseKnown = !inventoryFailures.some(message => message.startsWith('Enhancer:'));

        const travelCapacity =
            travelCapacityContext(
                property,
                perks,
                suitcase
            );

        const educationMap =
            buildEducationMap(
                references.education
            );

        const meritMap =
            buildMeritMap(
                references.merits
            );

        lines.push('# Torn Status');
        lines.push('');
        lines.push(
            `Generated: ${tctTime(now)}${hasApiTimestamp ? '' : ' (local clock; API timestamp unavailable)'}`
        );
        lines.push('');

        /*
         * ACCOUNT
         */
        lines.push('## Account');
        lines.push(
            `Name: ${profile.name || 'Unknown'}` +
            `${profile.id
                ? ` [${profile.id}]`
                : ''}`
        );
        lines.push(
            `Level: ${number(profile.level)}`
        );
        lines.push(
            `Age: ${number(profile.age)} days`
        );
        lines.push(
            `Donator status: ` +
            `${profile.donator_status ?? 'Unknown'}`
        );
        lines.push(
            `Status: ` +
            `${formatProfileStatus(
                profile.status,
                now
            )}`
        );
        lines.push('');

        /*
         * BARS
         */
        lines.push('## Bars');
        lines.push(
            barLine(
                'Energy',
                bars.energy,
                now
            )
        );
        lines.push(
            barLine(
                'Nerve',
                bars.nerve,
                now
            )
        );
        lines.push(
            barLine(
                'Happiness',
                bars.happy,
                now
            )
        );
        lines.push(
            barLine(
                'Life',
                bars.life,
                now
            )
        );

        if (bars.chain) {
            lines.push(
                `Chain: ` +
                `${bars.chain.current ?? 'Unknown'} / ` +
                `${bars.chain.max ?? 'Unknown'}`
            );
        } else {
            lines.push(`Chain: ${bars.chain === null ? 'None' : 'Unknown'}`);
        }

        lines.push('');

        /*
         * COOLDOWNS
         */
        lines.push('## Cooldowns');
        lines.push(
            `Drug: ${duration(cooldowns.drug)}`
        );
        lines.push(
            `Booster: ${duration(
                cooldowns.booster
            )}`
        );
        lines.push(
            `Medical: ${duration(
                cooldowns.medical
            )}`
        );
        lines.push('');

        /*
         * REFILLS
         */
        lines.push('## Daily Refills');
        lines.push(
            `Energy refill used: ` +
            `${yesNo(refills.energy)}`
        );
        lines.push(
            `Nerve refill used: ` +
            `${yesNo(refills.nerve)}`
        );
        lines.push(
            `Special refills: ` +
            `${number(refills.special_count)}`
        );
        lines.push('');

        /*
         * MONEY
         */
        lines.push('## Money');
        lines.push(
            `Wallet: ${money(moneyData.wallet)}`
        );
        lines.push(
            `Points: ${number(moneyData.points)}`
        );

        lines.push(`Property vault: ${money(moneyData.vault)}`);
        if (moneyData.company) lines.push(`Company: ${money(moneyData.company)}`);
        lines.push(`Cayman bank: ${money(moneyData.cayman_bank)}`);

        if (moneyData.city_bank) {
            lines.push(
                `City Bank investment: ` +
                `${money(
                    moneyData.city_bank.amount
                )}`
            );

            if (
                moneyData.city_bank.profit !==
                undefined
            ) {
                lines.push(
                    `City Bank profit: ` +
                    `${money(
                        moneyData.city_bank.profit
                    )}`
                );
            }

            if (moneyData.city_bank.until) {
                lines.push(
                    `City Bank matures: ` +
                    `${tctTime(
                        moneyData.city_bank.until
                    )}`
                );
            }
        } else {
            lines.push(`City Bank investment: ${moneyData.city_bank === null ? 'None' : 'Unknown'}`);
        }

        if (moneyData.faction) {
            lines.push(
                `Faction balance: ` +
                `${money(
                    moneyData.faction.money
                )}` +
                ` / ${number(
                    moneyData.faction.points
                )} points`
            );
        } else {
            lines.push(`Faction balance: ${moneyData.faction === null ? 'None' : 'Unknown'}`);
        }

        lines.push('');

        /*
         * STOCK HOLDINGS
         */
        formatStocks(lines, stockStatus, moneyData);

        /*
         * BATTLE STATS
         */
        lines.push('## Battle Stats');
        lines.push(
            battleStatLine(
                'Strength',
                stats.strength
            )
        );
        lines.push(
            battleStatLine(
                'Defense',
                stats.defense
            )
        );
        lines.push(
            battleStatLine(
                'Speed',
                stats.speed
            )
        );
        lines.push(
            battleStatLine(
                'Dexterity',
                stats.dexterity
            )
        );
        lines.push(
            `Base total: ${number(stats.total)}`
        );

        const modifiers =
            getBattleModifierSummary(stats);

        if (modifiers.length) {
            lines.push('Active stat modifiers:');

            for (const mod of modifiers) {
                lines.push(
                    `- ${mod.effect || mod.type}: ` +
                    `${mod.value > 0 ? '+' : ''}` +
                    `${mod.value}%` +
                    `${mod.type
                        ? ` (${mod.type})`
                        : ''}`
                );
            }
        } else {
            lines.push(
                ['strength', 'defense', 'speed', 'dexterity'].every(name => Array.isArray(stats[name]?.modifiers)) ? 'Active stat modifiers: None' : 'Active stat modifiers: Unknown'
            );
        }

        lines.push('');

        /*
         * PROGRESS INDICATORS
         */
        formatProgressStats(lines, progressStats);

        /*
         * CONSUMABLES
         */
        lines.push('## Relevant Inventory');

        if (consumables.length) {
            let currentCategory = null;

            for (const item of consumables) {
                if (
                    item.category !==
                    currentCategory
                ) {
                    currentCategory =
                        item.category;

                    lines.push(
                        `### ${currentCategory}`
                    );
                }

                lines.push(
                    `- ${item.name}: ` +
                    `${number(item.amount)}` +
                    `${item.factionOwned
                        ? ' [faction-owned]'
                        : ''}`
                );
            }
        } else {
            lines.push(inventoryFailures.length ? 'No items returned from successful requests.' : 'None found.');
        }
        if (inventoryFailures.length) {
            lines.push('Inventory incomplete:');
            for (const failure of inventoryFailures) lines.push(`- ${failure}`);
        }

        lines.push('');

        /*
         * CRIME SKILLS
         */
        lines.push('## Skills');

        const activeSkills =
            Array.isArray(skills)
                ? skills.filter(
                    skill =>
                        Number(skill.level) > 0
                )
                : [];

        if (activeSkills.length) {
            for (const skill of activeSkills) {
                lines.push(
                    `- ${skill.name || skill.slug}: ` +
                    `${skill.level}` +
                        (crimeUniques.has(crimeKey(skill.slug || skill.name))
                            ? ` | Unique outcomes: ${crimeUniques.get(crimeKey(skill.slug || skill.name))}`
                            : '')
                );
            }
        } else {
            lines.push(
                Array.isArray(skills) ? 'No non-zero skills returned.' : 'Skills unavailable.'
            );
        }

        lines.push('');

        if (!Array.isArray(references.crimes?.crimes)) {
            lines.push('Crime unique outcomes unavailable (crime reference not returned).');
            lines.push('');
        }

        /*
         * JOB
         */
        lines.push('## Job');

        if (job) {
            lines.push(
                `Job: ${job.name || 'Unknown'}`
            );
            lines.push(
                `Position: ` +
                `${job.position || 'Unknown'}`
            );
            if (job.type === 'company') {
                const companyType = jobpoints.companies?.find?.(entry => Number(entry.company?.id) === Number(job.type_id));
                lines.push(`Company type: ${companyType?.company?.name || (job.type_id != null ? `Type ID ${job.type_id}` : 'Unknown')}`);
                lines.push(`Company stars: ${number(job.rating)}`);
            }

            if (
                job.days_in_company !==
                undefined
            ) {
                lines.push(
                    `Days in company: ` +
                    `${job.days_in_company}`
                );
            }

            const currentPoints =
                currentJobPoints(
                    job,
                    jobpoints
                );

            if (
                currentPoints !== null
            ) {
                lines.push(
                    `Current job points: ` +
                    `${currentPoints}`
                );
            }
        } else {
            lines.push(`Job: ${job === null ? 'None' : 'Unknown'}`);
        }

        lines.push(
            `Manual: ${number(
                work.manual_labor
            )}`
        );
        lines.push(
            `Intelligence: ${number(
                work.intelligence
            )}`
        );
        lines.push(
            `Endurance: ${number(
                work.endurance
            )}`
        );
        lines.push(
            `Work stat total: ${number(
                work.total
            )}`
        );
        formatCompanyEffectiveness(lines, companyEmployee);

        if (Array.isArray(jobpoints.companies)) {
            const retained = jobpoints.companies.filter(entry => Number(entry.points) > 0 &&
                !(job?.type === 'company' && Number(entry.company?.id) === Number(job.type_id)));
            if (retained.length) {
                lines.push('Retained company job points:');
                for (const entry of retained) lines.push(`- ${entry.company?.name || 'Unknown company type'}: ${number(entry.points)}`);
            }
        }
        if (jobpoints.jobs) {
            const nonZeroJobs =
                Object.entries(
                    jobpoints.jobs
                ).filter(
                    ([, points]) =>
                        Number(points) > 0
                );

            if (nonZeroJobs.length) {
                lines.push('City job points:');

                for (
                    const [name, points]
                    of nonZeroJobs
                ) {
                    lines.push(
                        `- ${name}: ${points}`
                    );
                }
            }
        }

        lines.push('');

        /*
         * EDUCATION
         */
        lines.push('## Education');

        const currentCourse =
            education.current;

        if (currentCourse) {
            const courseName =
                educationMap.get(
                    Number(currentCourse.id)
                ) ||
                `Course ID ${currentCourse.id}`;

            lines.push(
                `Current course: ${courseName}`
            );

            if (currentCourse.until) {
                lines.push(
                    `Ends: ` +
                    `${tctTime(
                        currentCourse.until
                    )}`
                );

                lines.push(
                    `Remaining: ` +
                    `${duration(
                        remainingUntil(
                            currentCourse.until,
                            now
                        )
                    )}`
                );
            }
        } else {
            lines.push(
                `Current course: ${education.current === null ? 'None' : 'Unknown'}`
            );
        }

        if (Array.isArray(education.complete)) {
            lines.push(`Completed courses: ${education.complete.length}`);
            for (const id of education.complete) {
                lines.push(`- ${educationMap.get(Number(id)) || `Course ID ${id}`}`);
            }
        } else {
            lines.push('Completed courses: Unknown');
        }
        lines.push('');

        /*
         * MERITS
         */
        lines.push('## Merits');
        lines.push(
            `Available: ${number(
                merits.available
            )}`
        );
        lines.push(
            `Used: ${number(merits.used)}`
        );
        if (merits.honors !== undefined) {
            lines.push(`Honors earned: ${number(merits.honors)}`);
        }
        if (merits.medals !== undefined) {
            lines.push(`Medals earned: ${number(merits.medals)}`);
        }

        const upgrades =
            Array.isArray(merits.upgrades)
                ? merits.upgrades.filter(
                    upgrade =>
                        Number(upgrade.level) > 0
                )
                : [];

        if (upgrades.length) {
            lines.push('Upgrades:');

            for (const upgrade of upgrades) {
                const name =
                    meritMap.get(
                        Number(upgrade.id)
                    ) ||
                    `Merit ID ${upgrade.id}`;

                lines.push(
                    `- ${name}: ` +
                    `${upgrade.level}/10`
                );
            }
        }

        lines.push('');

        /*
         * FACTION
         */
        lines.push('## Faction');

        if (faction) {
            lines.push(
                `Faction: ${faction.name}` +
                `${faction.id
                    ? ` [${faction.id}]`
                    : ''}`
            );
            lines.push(
                `Position: ` +
                `${faction.position || 'Unknown'}`
            );

            if (
                faction.days_in_faction !==
                undefined
            ) {
                lines.push(
                    `Days in faction: ` +
                    `${faction.days_in_faction}`
                );
            }
        } else {
            lines.push(`Faction: ${faction === null ? 'None' : 'Unknown'}`);
        }

        lines.push('');
        formatActivePerks(lines, perks);

        /*
         * OC
         */
        formatOC(
            lines,
            core,
            availableOCs,
            now
        );

        /*
         * FACTION ACTIVITY
         */
        formatFactionActivity(
            lines,
            factionWars,
            now
        );

        /*
         * PROPERTY
         */
        lines.push('## Property');

        if (property) {
            lines.push(
                `Property: ` +
                `${property.property?.name ||
                    'Unknown'}`
            );

            lines.push(
                `Maximum happiness: ` +
                `${number(property.happy)}`
            );

            if (
                Array.isArray(property.modifications) &&
                property.modifications.length
            ) {
                lines.push(
                    `Modifications: ` +
                    property.modifications.join(', ')
                );
            } else {
                lines.push('Modifications: None');
            }

            if (property.owner) {
                lines.push(
                    `Owner: ` +
                    `${property.owner.name}` +
                    `${property.owner.id
                        ? ` [${property.owner.id}]`
                        : ''}`
                );
            }

            if (property.upkeep) {
                lines.push(
                    `Property upkeep: ` +
                    `${money(
                        property.upkeep.property
                    )}`
                );

                lines.push(
                    `Staff upkeep: ` +
                    `${money(
                        property.upkeep.staff
                    )}`
                );
            }

            if (
                property.rental_period_remaining !==
                undefined
            ) {
                lines.push(
                    `Rental days remaining: ` +
                    `${property.rental_period_remaining}`
                );
            }

            if (
                Array.isArray(property.staff) &&
                property.staff.length
            ) {
                lines.push(
                    `Staff: ` +
                    property.staff
                        .map(
                            s =>
                                `${s.type} x${s.amount}`
                        )
                        .join(', ')
                );
            } else {
                lines.push('Staff: None');
            }
        } else {
            lines.push(
                'Property: Unknown'
            );
        }

        lines.push('');

        /*
         * TRAVEL
         */
        lines.push('## Travel');
        lines.push(
            `Suitcase: ` +
            `${suitcase
                ? `${suitcase.name} ` +
                    `(+${travelCapacity.suitcase})`
                : suitcaseKnown ? 'None' : 'Unknown'}`
        );
        const capacityKnown = suitcaseKnown && Array.isArray(property?.modifications) && Array.isArray(property?.staff) && Array.isArray(perks?.faction);
        lines.push(
            `Travel capacity: ${capacityKnown ? travelCapacity.total : 'Unknown'}`
        );
        if (capacityKnown) lines.push(
            `Capacity breakdown: ` +
            `${travelCapacity.baseLabel} ` +
            `${travelCapacity.base} + ` +
            `Faction ${travelCapacity.faction} + ` +
            `Suitcase ${travelCapacity.suitcase}`
        );

        if (
            travel &&
            Number(travel.time_left) > 0
        ) {
            lines.push(
                `Destination: ` +
                `${travel.destination ||
                    'Unknown'}`
            );
            lines.push(
                `Method: ` +
                `${travel.method || 'Unknown'}`
            );
            lines.push(
                `Time remaining: ` +
                `${duration(
                    travel.time_left
                )}`
            );

            if (travel.arrival_at) {
                lines.push(
                    `Arrival: ` +
                    `${tctTime(
                        travel.arrival_at
                    )}`
                );
            }
        } else {
            lines.push(
                `Status: ${travel?.time_left === 0 && travel.destination ? (travel.destination === 'Torn' || travel.destination === 'Torn City' ? 'In Torn City / not traveling' : `Abroad in ${travel.destination}`) : 'Unknown'}`
            );
        }

        lines.push('');

        /*
         * GYM
         */
        lines.push('## Gym');

        if (gym) {
            lines.push(
                `Current gym: ` +
                `${gym.name || 'Unknown'}`
            );
            if (Array.isArray(gym.unlocked_gyms)) {
                lines.push('Unlocked gyms: ' + (gym.unlocked_gyms.map(entry =>
                    `${entry.name || `Gym ID ${entry.id}`} (${entry.available === true ? 'available' : entry.available === false ? 'unavailable' : 'availability unknown'})`
                ).join(', ') || 'None returned'));
            } else {
                lines.push('Unlocked gyms: Unknown');
            }
        } else {
            lines.push(
                'Current gym: Unknown'
            );
        }

        lines.push('');

        /*
         * EQUIPMENT
         */
        lines.push('## Equipment');

        if (
            Array.isArray(equipment) &&
            equipment.length
        ) {
            for (const item of equipment) {
                let line =
                    `- ${item.name || 'Unknown item'}`;

                if (item.type) {
                    line += ` [${item.type}]`;
                }

                if (
                    item.slot !== undefined
                ) {
                    line += ` [slot ${item.slot}]`;
                }

                if (item.ammo) {
                    line +=
                        ` — ${item.ammo.name} ` +
                        `(${item.ammo.type}), ` +
                        `${number(
                            item.ammo.quantity
                        )} ammo (API quantity)`;
                }

                const details = [];
                for (const [key, label] of [['damage', 'Damage'], ['accuracy', 'Accuracy'], ['armor', 'Armor'], ['quality', 'Quality']]) {
                    if (isNumeric(item.stats?.[key])) details.push(`${label}: ${number(item.stats[key])}${key === 'quality' ? '%' : ''}`);
                }
                if (item.stats === undefined && (item.type === 'Weapon' || item.type === 'Armor')) details.push('Item stats unavailable');
                if (item.rarity) details.push(`Rarity: ${item.rarity}`);
                const experience = Array.isArray(core.weaponexp) ? core.weaponexp.find(entry => Number(entry.id) === Number(item.id)) : null;
                if (isNumeric(experience?.exp)) details.push(`Weapon experience: ${number(experience.exp)}%`);
                if (Array.isArray(item.bonuses) && item.bonuses.length) details.push('Bonuses: ' + item.bonuses.map(bonus => `${bonus.title || `Bonus ID ${bonus.id}`} (${number(bonus.value)})`).join(', '));
                if (Array.isArray(item.mods) && item.mods.length) details.push('Mods: ' + item.mods.map(mod => mod.name || `Mod ID ${mod.id}`).join(', '));
                if (details.length) line += ` | ${details.join(' | ')}`;
                lines.push(line);
            }
            if (!Array.isArray(core.weaponexp)) lines.push('Weapon experience: Unavailable');
        } else {
            lines.push(
                Array.isArray(equipment) ? 'No equipment returned.' : 'Equipment unavailable.'
            );
        }

        lines.push('');

        /*
         * AMMO
         */
        lines.push('## Ammo');

        let ammoLines = 0;

        if (Array.isArray(ammo)) {
            for (const ammoItem of ammo) {
                for (
                    const type of
                    ammoItem.types || []
                ) {
                    if (
                        Number(type.quantity) <= 0
                    ) {
                        continue;
                    }

                    ammoLines++;

                    lines.push(
                        `- ${ammoItem.name} / ` +
                        `${type.name}: ` +
                        `${number(
                            type.quantity
                        )}` +
                        `${type.equipped
                            ? ' [equipped]'
                            : ''}`
                    );
                }
            }
        }

        if (!ammoLines) {
            lines.push(
                Array.isArray(ammo) ? 'No ammo returned.' : 'Ammo unavailable.'
            );
        }

        lines.push('');

        /*
         * ICONS
         */
        lines.push('## Active Icons');

        if (
            Array.isArray(icons) &&
            icons.length
        ) {
            for (const icon of icons) {
                let text =
                    `- ${icon.title}`;

                if (icon.description) {
                    text +=
                        ` — ${String(icon.description).replace(/<br\s*\/?\s*>/gi, '; ')}`;
                }

                if (
                    icon.until &&
                    Number(icon.until) > now
                ) {
                    text +=
                        ` — ${duration(
                            remainingUntil(
                                icon.until,
                                now
                            )
                        )} remaining`;
                }

                lines.push(text);
            }
        } else {
            lines.push(Array.isArray(icons) ? 'None.' : 'Icons unavailable.');
        }

        lines.push('');

        return lines.join('\n');
    }

    let exporting = false;
    async function exportStatus(button) {
        if (exporting) return;
        exporting = true;
        const originalText =
            button?.textContent;

        try {
            if (button) {
                button.disabled = true;
                button.textContent =
                    'Loading...';
            }

            /*
             * Core account snapshot first.
             */
            const core =
                await fetchCoreStatus();

            /*
             * Reference/current-world data, OC availability, and
             * current faction warfare state.
             */
            const [
                references,
                availableOCs,
                factionWars,
                progressStats,
                companyEmployee,
                stockStatus
            ] = await Promise.all([
                fetchReferenceData(),
                fetchAvailableOCs(),
                fetchFactionWars(),
                fetchProgressStats(),
                fetchOwnCompanyEffectiveness(core),
                fetchStockStatus()
            ]);

            /*
             * Relevant inventory and unique outcomes for started crimes.
             */
            const [statusInventory, crimeUniques] = await Promise.all([
                fetchStatusInventory(),
                fetchCrimeUniques(core, references.crimes)
            ]);

            const markdown =
                makeMarkdown(
                    core,
                    references,
                    statusInventory,
                    availableOCs,
                    factionWars,
                    progressStats,
                    companyEmployee,
                    stockStatus,
                    crimeUniques
                );

            GM_setClipboard(
                markdown,
                'text'
            );

            console.log(
                'Torn Status Export:\n\n' +
                markdown
            );

            if (button) {
                button.textContent =
                    'Copied!';
            }

            alert(
                'Torn status copied to clipboard.\n\n' +
                'Paste it directly into ChatGPT.'
            );

        } catch (error) {
            console.error(error);

            alert(
                'Status export failed:\n\n' +
                error.message +
                '\n\n' +
                'If this is an API-key problem, ' +
                'use the Tampermonkey menu to change the key.'
            );

            if (button) {
                button.textContent =
                    'Error';
            }

        } finally {
            exporting = false;
            if (button) {
                setTimeout(() => {
                    button.disabled = false;
                    button.textContent =
                        originalText;
                }, 1500);
            }
        }
    }

    function createButton() {
        if (
            document.getElementById(
                'torn-status-export-button'
            )
        ) {
            return;
        }

        const button =
            document.createElement(
                'button'
            );

        button.id =
            'torn-status-export-button';

        button.textContent =
            'Copy Status';

        /*
         * Sits directly above Copy Inventory.
         */
        Object.assign(
            button.style,
            {
                position: 'fixed',
                left: '20px',
                bottom: '62px',
                zIndex: '999999',
                padding: '7px 11px',
                background: '#333',
                color: '#ddd',
                border:
                    '1px solid #777',
                borderRadius: '5px',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '12px',
                boxShadow:
                    '0 2px 8px rgba(0,0,0,.5)',
                opacity: '0.9'
            }
        );

        button.addEventListener(
            'click',
            () => exportStatus(button)
        );

        document.body.appendChild(
            button
        );
    }

    GM_registerMenuCommand(
        'Export status now',
        () => exportStatus()
    );

    GM_registerMenuCommand(
        'Set / change Status API key',
        () => {
            const key = prompt(
                'Enter the new Torn Status Exporter API key:'
            );

            if (!key) return;

            const cleanKey =
                key.trim();

            if (
                cleanKey.length !== 16
            ) {
                alert(
                    'Torn API keys should be 16 characters.'
                );
                return;
            }

            GM_setValue(
                KEY_STORAGE,
                cleanKey
            );

            alert(
                'Status Exporter API key saved locally.'
            );
        }
    );

    GM_registerMenuCommand(
        'Forget Status API key',
        () => {
            GM_deleteValue(
                KEY_STORAGE
            );

            alert(
                'Stored Status Exporter API key cleared.'
            );
        }
    );

    if (
        document.readyState ===
        'loading'
    ) {
        document.addEventListener(
            'DOMContentLoaded',
            createButton
        );
    } else {
        createButton();
    }
})();