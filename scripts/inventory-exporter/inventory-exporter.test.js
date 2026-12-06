const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, 'web/inventory_exporter_web.user.js'), 'utf8')
    .replace('    if (document.readyState ===', '    globalThis.testApi = { fetchInventory, fetchItemCatalog, apiRequest, exportInventory };\n    if (document.readyState ===');
const key = 'fake/key+1234567';
assert.notEqual(encodeURIComponent(key), key);
const requests = [];
const logs = [];
const alerts = [];
let mode = 'success';
let firstPage = true;
const storage = { inventoryExporterApiKey: key };
const context = {
    GM_getValue: (name, fallback) => storage[name] ?? fallback,
    GM_setValue: (name, value) => { storage[name] = value; },
    GM_registerMenuCommand() {},
    GM_xmlhttpRequest(options) {
        requests.push(options);
        if (mode === 'error') {
            storage.inventoryExporterApiKey = 'changed-key-1234';
            options.onload({ responseText: JSON.stringify({ error: { error: `Bad ${key} and ${encodeURIComponent(key)}` } }) });
        } else if (options.url.includes('/inventory')) {
            const items = firstPage ? Array(250).fill({}) : [];
            firstPage = false;
            options.onload({ responseText: JSON.stringify({ inventory: { items } }) });
        } else {
            options.onload({ responseText: JSON.stringify({ items: [] }) });
        }
    },
    document: { readyState: 'loading', addEventListener() {} },
    console: { error: message => logs.push(message), log() {} },
    alert: message => alerts.push(message),
    URL, setTimeout
};
vm.runInNewContext(source, context);
(async () => {
    await context.testApi.fetchInventory();
    await context.testApi.fetchItemCatalog();
    assert.ok(requests.some(r => r.url.includes('offset=250')));
    assert.ok(requests.some(r => r.url.includes('/v2/torn/items?comment=InvExporter')));
    for (const request of requests) {
        assert.equal(request.headers.Authorization, `ApiKey ${key}`);
        assert.equal(new URL(request.url).searchParams.has('key'), false);
        assert.ok(!request.url.includes(key));
    }
    mode = 'error';
    await context.testApi.exportInventory();
    assert.ok(logs[0].includes('[redacted]'));
    assert.ok(alerts[0].includes('[redacted]'));
    for (const output of [logs[0], alerts[0]]) {
        assert.ok(!output.includes(key));
        assert.ok(!output.includes(encodeURIComponent(key)));
        assert.equal((output.match(/\[redacted\]/g) || []).length, 2);
    }
    console.log('Inventory exporter regression tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
