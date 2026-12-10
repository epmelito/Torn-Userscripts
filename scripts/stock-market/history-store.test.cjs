const test = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
function load(path) { const code=esbuild.buildSync({entryPoints:[path],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text; const m={exports:{}}; require('node:vm').compileFunction(code,['module','exports'])(m,m.exports); return m.exports; }
const {planAcquisition,reconcile,analyticalInputs}=load('src/history-store.ts');
const {HistoricalData,REFERENCE_STOCKS}=load('src/analysis/history.ts');
const active=1796922000, hour=3600;
const row=(h,close=10,shares=100)=>({symbol:'ASS',startHour:h,open:10,high:11,low:9,close,outstandingShares:shares});
test('bootstrap, two-candle reconciliation and targeted gaps',()=>{
 let plan=planAcquisition(new HistoricalData([]),active); assert.equal(plan.length,35);assert.deepEqual(plan[0],{symbol:'ASS',from:active-720*hour,to:active,limit:720});
 const inputs=[];for(const symbol of REFERENCE_STOCKS)for(let i=1;i<=720;i++)inputs.push({symbol,startHour:active-i*hour,close:10,outstandingShares:100});
 plan=planAcquisition(new HistoricalData(inputs),active);assert.equal(plan.length,35);assert.equal(plan[0].limit,2);
 inputs.find(x=>x.symbol==='ASS'&&x.startHour===active-100*hour).close=0;
 plan=planAcquisition(new HistoricalData(inputs),active);assert.deepEqual(plan.filter(x=>x.symbol==='ASS').map(x=>x.limit),[1,2]);
});
test('field-specific ambiguity, malformed updates and response sequence',()=>{
 let stored=reconcile(undefined,[row(active-hour)],1);
 stored=reconcile(stored,[row(active-hour,11,-1)],3);assert.equal(stored.fields.close.value,11);assert.equal(stored.fields.outstandingShares.value,100);
 stored=reconcile(stored,[row(active-hour,12,200)],2);assert.equal(stored.fields.close.value,11);assert.equal(stored.fields.outstandingShares.value,100);
 stored=reconcile(stored,[row(active-hour,11,100),row(active-hour,12,100)],4);
 const d=new HistoricalData(analyticalInputs([stored])).observation('ASS',active-hour,active);
 assert.equal(d.close.reason,'ambiguous-duplicate');assert.equal(d.outstandingShares.value,100);
 stored=reconcile(stored,[row(active-hour,13,100)],5);assert.equal(stored.fields.close.value,13);assert.equal(stored.fields.close.ambiguous,undefined);
});
