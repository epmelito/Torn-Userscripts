'use strict';
// Sanitized offline preview of the maintained renderer; no userscript requests run.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const edition = process.argv[2] === 'pda' ? 'pda' : 'web';
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, edition, `gym_advisor_${edition}.js`), 'utf8');
const style = source.match(/style\.textContent = `([\s\S]*?)`;\s*document\.head\.appendChild\(style\)/)?.[1];
if (!style) throw Error('Could not find maintained Advisor styles');
const hook = `globalThis.previewAdvisor = { paint, updateNice, buildSettings, gym: GYM_BY_NAME.get("george's"),
  set(state) { niceEnabled = state.enabled; niceSession = state.session; niceController = state.controller;
    niceResult = state.result; niceRequestedSnapshot = state.snapshot;
    niceAuthorization = state.result ? { snapshot: state.snapshot, result: state.result } : undefined; },
  attach: enableNiceAcquisition }; return;`;
const patched = source.replace("  const style = document.createElement('style');", hook);
if (patched === source) throw Error('Could not install preview hook');
const safeScript = value => value.replace(/<\/script/gi, '<\\/script');
const markup = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{background:#121416;color:#ececec;font:13px Arial,sans-serif;margin:0;padding:16px} .preview{max-width:760px;margin:auto}
body.preview-narrow .preview{width:360px;max-width:100%;margin:0}.preview-tools{display:flex;gap:8px;align-items:center;margin-bottom:12px}.preview-tools select{background:#24272a;color:#fff;padding:6px;border:1px solid #656d76;border-radius:4px}
#gymroot ul{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;padding:0;list-style:none}#gymroot li{background:#292c30;border:1px solid #444;padding:6px;min-width:0}
#gymroot input{width:3.5em}#gymroot button{margin-top:5px} @media(max-width:500px){body{padding:8px}#gymroot ul{grid-template-columns:repeat(2,minmax(0,1fr))}}
${style.replaceAll('${PANEL_ID}', 'torn-ratio-advisor')}</style></head><body><main class="preview">
<div class="preview-tools"><label for="scenario">Preview state</label><select id="scenario"></select></div>
<div id="gymroot"><ul class="properties_demo">${['strength','defense','speed','dexterity'].map(k => `<li class="${k}___demo"><b>${k[0].toUpperCase()+k.slice(1)}</b><br><input type="number" value="0"><br><button class="torn-btn">Train</button></li>`).join('')}</ul></div>
<section id="torn-ratio-advisor"><div class="tga-head"><strong>Likidy's Gym Advisor</strong><div class="tga-meta">George's - 5 E/train - 100 E available</div><details class="tga-settings"><summary>Settings</summary><div class="tga-form"></div></details></div><div class="tga-summary"><div class="tga-targets"></div><div class="tga-perks"></div></div><div class="tga-grid"></div><div class="tga-alloc"></div><div class="tga-nice" hidden></div></section>
</main><script>globalThis.GM_info = { script: { version: "0.8.1" } };</script><script>${safeScript(patched)}</script><script>
const choice = document.querySelector('#scenario');
const cases = { settings: 'Settings', normal: 'Normal mode', ready: 'Ready to train', missing: '420 pattern missing', gym: 'Switch gym', energy: 'Insufficient energy', loading: 'Finding targets', suspended: 'Focus suspended', recovery: 'Conditional recovery', exhausted: 'Search exhausted', unavailable: 'Target not selected', completed: 'Qualification detected', expanded: 'Expanded plan' };
for (const [value, label] of Object.entries(cases)) choice.add(new Option(label, value));
const params = new URLSearchParams(location.search); choice.value = cases[params.get('case')] ? params.get('case') : 'ready';
choice.addEventListener('change', () => { const url = new URL(location.href); url.searchParams.set('case', choice.value); location.href = url.href; });
if (params.get('narrow') === '1') document.body.classList.add('preview-narrow');
const state = choice.value, panel = document.getElementById('torn-ratio-advisor');
if (state === 'settings') { previewAdvisor.buildSettings(panel); panel.querySelector('.tga-settings').open = true; }
const gym = previewAdvisor.gym;
const stats = { strength: { value: '69', protected: false }, defense: { value: '420', protected: true }, speed: { value: '12345', protected: false }, dexterity: { value: '42069', protected: false } };
if (state === 'missing') { stats.defense.value = '100'; stats.dexterity.value = '100'; }
const snapshot = { stats, activeGym: gym.id, energy: state === 'energy' ? 5 : 100 };
const data = { stats: { strength: 69, defense: 420, speed: 12345, dexterity: 42069 }, energy: snapshot.energy, happy: 5025, gym };
const targets = { strength: { lower: 6990, upper: 7000, count69: 1, count420: 0 }, defense: { unchanged: true, count69: 0, count420: 1 }, speed: { lower: 12690, upper: 12700, count69: 1, count420: 0 }, dexterity: { unchanged: true, count69: 1, count420: 1 } };
if (state === 'unavailable') delete targets.speed;
if (state === 'expanded') targets.strength = { lower: 690, upper: 691, count69: 1, count420: 0 };
const actionGym = state === 'gym' ? { id: 777, name: 'Balboas Gym', energy: 5 } : gym;
const actionCount = state === 'recovery' ? 1 : 2;
const action = { gym: actionGym, count: actionCount, cost: actionCount * actionGym.energy };
panel.querySelector('.tga-meta').textContent = gym.name + ' - ' + gym.energy + ' E/train - ' + snapshot.energy + ' E available';
const result = state === 'completed' ? { status: 'qualified' } : state === 'loading' ? undefined :
  { status: state === 'energy' ? 'insufficient-energy' : 'candidate', phase: state === 'recovery' ? 'precision' : 'progression', estimatedRemainingEnergy: 690,
    plan: { targets, unresolvedRecovery: state === 'recovery' ? 1 : 0 }, selection: { coverage: { complete: false } },
    recommendation: { stat: 'strength', affordable: state !== 'energy', action,
      precisionAfterBatch: state === 'recovery', supportingEvidence: state === 'recovery' ? { kind: 'numerical' } : {} },
    detail: state === 'recovery' || state === 'exhausted' ? { local: { status: 'limit' } } : undefined };
if (state === 'completed') stats.strength.value = '69696969';
const session = { enabled: true, observe: () => snapshot, evidenceFresh: () => true, recordTraining: () => false,
  disable() { this.enabled = false; }, enable() { this.enabled = true; }, suspend() {}, resume() {} };
const controller = { calculate: () => new Promise(() => {}), disable() {} };
document.querySelector('li.strength___demo input').value = String(action.count);
if (state === 'normal' || state === 'settings') { previewAdvisor.set({ enabled: false }); previewAdvisor.paint(panel, data, {}, false, false); }
else { previewAdvisor.set({ enabled: true, session, controller, result, snapshot }); previewAdvisor.updateNice(panel, data);
  if (['expanded', 'recovery', 'unavailable', 'exhausted'].includes(state)) panel.querySelector('.tga-nice details').open = true;
  if (state === 'suspended') { previewAdvisor.attach(); previewAdvisor.set({ enabled: true, session, controller, result, snapshot }); window.dispatchEvent(new Event('blur')); }
}
</script></body></html>`;
const previewDirectory = path.join(os.tmpdir(), 'gym-advisor-nice-preview');
fs.mkdirSync(previewDirectory, { recursive: true });
const out = path.join(previewDirectory, `nice-preview-${edition}.html`);
fs.writeFileSync(out, markup);
process.stdout.write(out + '\n');
