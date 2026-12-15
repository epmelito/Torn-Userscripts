'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gain } = require('../src/nice-solver');
const { envelope, screen } = require('../src/nice-screen');
const names = ['strength','speed','defense','dexterity'];
const gym = (energy, dots) => ({ available:true, energy, dots:Object.fromEntries(names.map(n=>[n,dots])) });
const gyms = [gym(5,3),gym(10,5)];
const limits = { maxWork:10000000,maxBytes:50000000,maxBlocks:100000,maxIntervals:100000,maxProfiles:10000,maxAllocations:100000 };
const stats = values => Object.fromEntries(names.map((n,i)=>[n,{kind:'native',value:values[i],protected:false}]));
const opts = (values,horizon=20) => ({ stats:stats(values),gyms,happyUpper:5025,perks:Object.fromEntries(names.map(n=>[n,1])),horizon,bias:0,spread:1,limits });

test('envelopes bound all short independent action sequences and retain coarse upper bound', () => {
 const args={start:6900.25,coarse:false,happyUpper:5025,gyms,stat:'strength',perk:1,horizon:20,bias:.003,spread:2,maxWork:1000,maxBytes:1000};
 const env=envelope(args);
 function enumerate(x,energy,happy){
   assert.ok(x <= env[energy]);
   for(const g of gyms) if(energy+g.energy<=20){
     const v=gain(x,happy,g,'strength',1); enumerate(x+v.mean*1.003+v.width*2,energy+g.energy,Math.max(0,happy-5));
   }
 }
 enumerate(args.start,0,5025);
 const coarse=envelope({...args,start:6900,coarse:true});
 assert.ok(coarse[0]>=6901);
 for(let i=0;i<env.length;i++) assert.ok(env[i]>=i && (i===0 || env[i]>=env[i-1]));
});

test('frontier includes integer and fractional cells; saturation never evaluates above domain', () => {
 for(const value of ['69.0','69.25']) {
   const o=opts([0,0,0,0],0); o.stats.strength={kind:'precise',value,protected:false};
   const r=screen(o); assert.equal(r.status,'complete');
   assert.ok(r.groups.strength.flatMap(g=>g.candidates).some(c=>c.kind==='interval' && c.lower<=69 && c.upper>69));
 }
 const e=envelope({start:49999999,coarse:false,happyUpper:99999,gyms,stat:'strength',perk:1,horizon:100,bias:0,spread:1,maxWork:1000,maxBytes:1000});
 assert.equal(e[100],50000000); assert.ok([...e].every(x=>x<=50000000));
 const o=opts([50000000,'69696969420','50000001',0]); const r=screen(o);
 assert.equal(r.status,'complete'); assert.equal(r.groups.strength[0].candidates.length,1);
 assert.equal(r.groups.defense[0].candidates.length,1); assert.equal(r.account.qualification,'detected');
});

test('maintained gain is nondecreasing at representative happiness boundaries', () => {
 for(const name of names) for(const x of [0,50000000]) {
   const means=[0,1,5025,99998,99999].map(h=>gain(x,h,gyms[0],name,1).mean);
   assert.ok(means.every((v,i)=>!i || v>=means[i-1]));
 }
});

test('allocation profiles match independent exhaustive products and retain alternatives', () => {
 const o=opts([6900,42000,6900,42000],30); const r=screen(o); assert.equal(r.status,'complete');
 const reference=[];
 for(let a=0;a<r.groups.strength.length;a++) for(let b=0;b<r.groups.speed.length;b++)
 for(let c=0;c<r.groups.defense.length;c++) for(let d=0;d<r.groups.dexterity.length;d++){
   const indices=[a,b,c,d], gs=names.map((n,i)=>r.groups[n][indices[i]]);
   const x=gs.reduce((s,g)=>s+g.profile.count69,0), y=gs.reduce((s,g)=>s+g.profile.count420,0);
   const e=gs.reduce((s,g)=>s+g.minEnergy,0);
   if(x&&y&&x+y>=5&&e<=o.horizon) reference.push({profiles:indices,minEnergy:e});
 }
 assert.deepEqual(r.allocations,reference);
 assert.ok(Object.values(r.groups).some(gs=>gs.some(g=>g.candidates.length>1)));
 assert.deepEqual(screen(o).allocations,r.allocations);
});

test('protected, unknown and limits are explicit', () => {
 const o=opts(['69696969',420,0,0]); o.stats.strength.protected=true;
 let r=screen(o); assert.equal(r.status,'complete'); assert.equal(r.account.qualification,'detected');
 assert.equal(r.groups.strength[0].candidates.length,1);
 o.stats.speed=null; assert.equal(screen(o).status,'unknown');
 for(const k of ['maxWork','maxBytes','maxBlocks','maxIntervals','maxProfiles','maxAllocations']) {
   const x=opts([6969,420,6969,420],20); x.limits={...limits,[k]:0};
   assert.equal(screen(x).status,'limit',k);
 }
});

test('later intervals and distinct equal-total assignments remain available', () => {
 const r=screen(opts([49000000,49000000,49000000,49000000],100));
 assert.equal(r.status,'complete');
 const candidates=r.groups.strength.flatMap(g=>g.candidates).filter(c=>c.kind==='interval');
 assert.ok(candidates.some(c=>c.minEnergy>0));
 assert.ok(candidates.some(c=>c.upper-c.lower>1));
 const seen=new Map(); let distinct=false;
 for(const a of r.allocations){
   const ps=a.profiles.map((i,j)=>r.groups[names[j]][i].profile);
   const key=ps.reduce((s,p)=>s+p.count69,0)+','+ps.reduce((s,p)=>s+p.count420,0);
   if(seen.has(key) && JSON.stringify(seen.get(key))!==JSON.stringify(a.profiles)) distinct=true;
   seen.set(key,a.profiles);
 }
 assert.ok(distinct);
});

test('gym eligibility follows the solver per stat and rejects unsupported eligible costs', () => {
 const o=opts(['69696969',420,0,0]);
 o.gyms=[null,{available:false,energy:5,dots:{}},{available:true,energy:5,dots:{strength:0}},
   {available:true,energy:0,dots:{strength:3}},{available:true,energy:5,dots:{speed:3}}];
 let r=screen(o); assert.equal(r.status,'complete');
 assert.deepEqual(r.groups.strength.flatMap(g=>g.candidates).map(c=>c.kind),['unchanged']);
 assert.ok(r.envelopes.speed); assert.equal(r.envelopes.strength,undefined);
 o.gyms=[{available:false,energy:2.5,dots:{}},{available:true,energy:2.5,dots:{strength:0}}];
 r=screen(o); assert.equal(r.status,'complete');
 for(const name of names) assert.deepEqual(r.groups[name].flatMap(g=>g.candidates).map(c=>c.kind),['unchanged']);
 o.stats.strength.value=100;
 o.gyms=[{available:true,energy:2.5,dots:{strength:3}}];
 assert.throws(()=>screen(o),/Eligible gym energy/);
 assert.throws(()=>envelope({start:0,coarse:false,happyUpper:1,gyms:o.gyms,stat:'strength',perk:1,horizon:10,bias:0,spread:1,maxWork:100,maxBytes:1000}),/Eligible gym energy/);
});

test('no eligible gyms do not consume envelope memory', () => {
 const o=opts([0,0,0,0],1000);
 o.gyms=[]; o.limits={...limits,maxBytes:2048};
 const r=screen(o);
 assert.equal(r.status,'complete');
 assert.deepEqual(r.envelopes,{});
 assert.ok(r.estimatedBytes<=2048);
 for(const name of names) assert.deepEqual(r.groups[name].map(g=>g.candidates.map(c=>c.kind)),[['unchanged']]);
});

// Independently enumerate concrete outcomes and mixed-stat action orders. The
// screen's generated candidates and bounds are consulted only for assertions.
test('independent forward paths do not lose qualifying profiles or overstate energy', t => {
 const scenarios=[{bias:0,spread:1},{bias:-.003,spread:1},{bias:.003,spread:1},{bias:0,spread:2}];
 let checked=0, mixed=0, trained=0, coarse=0, boundary=0, changed=0, newlyQualified=0;
 function profile(x) {
   const s=String(Math.floor(x));
   return [Array.from(s.matchAll(/(?=69)/g)).length,Array.from(s.matchAll(/(?=420)/g)).length];
 }
 for(const fixture of [
   {values:[69696969,68.9999995,420,419.9999995], coarseSpeed:true},
   {values:[69696969,49999998.999,420,419.9999995], coarseSpeed:false},
   {values:[696969,68.9999995,420,419.9999995], coarseSpeed:true, unqualified:true}
 ]) for(const scenario of scenarios) {
   const initial=fixture.values, o=opts(initial.map(Math.floor),15);
   o.stats.strength={kind:'native',value:initial[0],protected:true};
   o.stats.defense={kind:'native',value:420,protected:true};
   o.stats.speed=fixture.coarseSpeed ? {kind:'native',value:68,protected:false} :
     {kind:'precise',value:String(initial[1]),protected:false};
   o.stats.dexterity={kind:'precise',value:String(initial[3]),protected:false};
   o.gyms=[gym(5,.000001),gym(10,.000002)];
   o.bias=scenario.bias; o.spread=scenario.spread;
   const result=screen(o); assert.equal(result.status,'complete');
   if(fixture.unqualified) assert.equal(result.account.qualification,'not-detected');
   function check(values,spent,spentBy) {
     const ps=values.map(profile), n69=ps.reduce((a,p)=>a+p[0],0), n420=ps.reduce((a,p)=>a+p[1],0);
     if(!n69 || !n420 || n69+n420<5) return;
     const indices=names.map((name,i)=>{
       const index=result.groups[name].findIndex(g=>g.profile.count69===ps[i][0] && g.profile.count420===ps[i][1]);
       assert.notEqual(index,-1,`${name} missing profile`);
       const group=result.groups[name][index];
       const candidate=group.candidates.find(c=>spentBy[i]===0 ? c.kind==='unchanged' :
         c.kind==='interval' && c.lower<=values[i] && values[i]<c.upper);
       assert.ok(candidate,`${name} missing candidate for modeled value`);
       assert.ok(candidate.minEnergy<=spentBy[i]);
       assert.ok(group.minEnergy<=spentBy[i]);
       return index;
     });
     const allocation=result.allocations.find(a=>a.profiles.every((p,i)=>p===indices[i]));
     assert.ok(allocation); assert.ok(allocation.minEnergy<=spent);
     checked++; if(spentBy[1] && spentBy[3]) mixed++; if(spent) trained++;
     if(fixture.unqualified && spent>0) newlyQualified++;
     if(ps.some((p,i)=>p.some((v,j)=>v!==profile(initial[i])[j]))) changed++;
     if(fixture.coarseSpeed) coarse++; else boundary++;
   }
   function walk(values,spent,spentBy,happy,depth) {
     check(values,spent,spentBy);
     if(depth===3) return;
     for(const i of [1,3]) for(const g of o.gyms) {
       if(spent+g.energy>o.horizon) continue;
       const v=gain(values[i],happy,g,names[i],1); assert.ok(v);
       for(const q of [-1,0,1]) {
         const next=values.slice(); next[i]+=Math.max(0,v.mean*(1+scenario.bias)+q*v.width*scenario.spread);
         if(next[i]>=50000000) continue;
         const costs=spentBy.slice(); costs[i]+=g.energy;
         walk(next,spent+g.energy,costs,Math.max(0,happy-Math.round(g.energy*.5)),depth+1);
       }
     }
   }
   walk(initial,0,[0,0,0,0],o.happyUpper,0);
 }
 assert.ok(checked>100 && mixed>0 && trained>0 && coarse>0 && boundary>0 && changed>0 && newlyQualified>0);
 t.diagnostic(`qualifying paths=${checked}, mixed-stat=${mixed}, trained=${trained}, coarse=${coarse}, near-boundary=${boundary}, changed-profile=${changed}, newly-qualified=${newlyQualified}`);
});
