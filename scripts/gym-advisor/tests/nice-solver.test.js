'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const solver = require('../src/nice-solver.js');
const { prefix, expectation, uniformGain } = solver;
const limits = { maxCells: 1000000, maxWork: 5000000, maxBytes: 64 * 1024 * 1024 };
const solve = opts => solver.solve({ ...limits, ...opts });
const close = (a,b,tol=1e-8) => assert.ok(Math.abs(a-b)<tol, `${a} vs ${b}`);
test('recovery screen distinguishes qualification, passed, skipped and unresolved targets', () => {
  const gym = { available: true, energy: 10, dots: { strength: 5 } };
  const make = (currentTarget, laterTargets, gyms = [gym]) => solver.prepareRecoveryScreen({
    happiness: [0, 5025], gyms, stat: 'strength', perk: 1, currentTarget, laterTargets,
    maxIntervals: 5, maxGyms: 5 });
  assert.equal(make([100, 101], [])(100).intervals[0].energyLowerBound, 0);
  assert.equal(make([90, 91], [])(100).intervals[0].status, 'passed');
  const s = make([100.001, 100.002], [[110, 111], [120, 121]])(100);
  assert.equal(s.intervals[0].status, 'skipped-next-train');
  assert.equal(s.intervals[1].status, 'unresolved');
  assert.ok(s.intervals[2].energyLowerBound > s.intervals[1].energyLowerBound);
  const tiny = { available: true, energy: 5, dots: { strength: .000001 } };
  assert.equal(make([100.001, 100.002], [], [gym, tiny])(100).intervals[0].status, 'unresolved');
});
test('target-specific upper rate and minimum-next-gain bounds enclose modeled gains', () => {
  for (const stat of ['strength', 'speed', 'defense', 'dexterity']) {
    const gyms = [{ energy: 5, dots: { [stat]: 2 } }, { energy: 10, dots: { [stat]: 5.5 } }]
      .map(g => ({ ...g, available: true }));
    for (const [hmin, hmax] of [[0, 0], [0, 5025], [5000, 5025], [90000, 99999]]) {
      for (const x of [0, 100000, 49999000]) {
        const t = [x + 500, x + 501];
        const screen = solver.prepareRecoveryScreen({ happiness: [hmin, hmax], gyms, stat,
          perk: 1.07, currentTarget: t, laterTargets: [], maxIntervals: 1, maxGyms: 2 });
        const r = screen(x);
        for (const gym of gyms) for (const h of [hmin, (hmin + hmax) / 2, hmax]) {
          const g = solver.gain(x, h, gym, stat, 1.07);
          assert.ok(r.minNextGain <= Math.max(0, g.mean - g.width) + 1e-9);
          assert.ok(r.intervals[0].maxGainPerEnergy + 1e-9 >= (g.mean + g.width) / gym.energy);
        }
      }
    }
  }
  const gym = { energy: 10, dots: { strength: 5 }, available: true };
  const r = solver.prepareRecoveryScreen({ happiness: [0, 5025], gyms: [gym], stat: 'strength',
    perk: 1, currentTarget: [100500, 100501], laterTargets: [], maxIntervals: 1, maxGyms: 1 })(100000);
  assert.ok(r.minimumEnergyLowerBound > 106 && r.minimumEnergyLowerBound < 107);
});

test('optimistic bounds never exceed expenditure along attainable one- and two-train paths', () => {
  for (const stat of ['strength', 'speed', 'defense', 'dexterity']) {
    const gyms = [{ energy: 5, dots: { [stat]: 2 } }, { energy: 10, dots: { [stat]: 5.5 } }]
      .map(g => ({ ...g, available: true }));
    const start = 100000.125, happy = 5025, perk = 1.07;
    function check(x, h, spent, remaining) {
      for (const gym of gyms) {
        const g = solver.gain(x, h, gym, stat, perk);
        for (const q of [-1, 0, 1]) {
          const y = x + Math.max(0, g.mean + q * g.width);
          const lo = Math.floor(y), cost = spent + gym.energy;
          const r = solver.prepareRecoveryScreen({ happiness: [0, happy], gyms, stat, perk,
            currentTarget: [lo, lo + 1], laterTargets: [], maxIntervals: 1, maxGyms: 2 })(start);
          assert.ok(['qualified', 'unresolved'].includes(r.intervals[0].status));
          assert.ok(r.minimumEnergyLowerBound !== null && r.minimumEnergyLowerBound <= cost + 1e-9);
          if (remaining > 1) for (const loss of [4, 5, 6]) {
            check(y, Math.max(0, h - Math.round(gym.energy * loss / 10)), cost, remaining - 1);
          }
        }
      }
    }
    check(start, happy, 0, 2);
  }
});

test('no supported recovery bound remains unresolved with a positive explicit charge', () => {
  const gym = { energy: 10, dots: { strength: 5 }, available: true };
  const screen = solver.prepareRecoveryScreen({ happiness: [0, 5025], gyms: [gym], stat: 'strength',
    perk: 1, currentTarget: [100, 101], laterTargets: [[50000001, 50000002]], maxIntervals: 2, maxGyms: 1 });
  const r = screen(102);
  assert.deepEqual(r.intervals.map(t => t.status), ['passed', 'outside-model']);
  assert.equal(r.minimumEnergyLowerBound, null);
  assert.equal(solver.prepareRecoveryCost(screen, { multiplier: 1, unresolvedCost: 500 })(102), 500);
  assert.equal(solver.prepareRecoveryCost(screen, { multiplier: 1, unresolvedCost: 500 })(100), 0);
  assert.throws(() => solver.prepareRecoveryCost(screen, { multiplier: 1, unresolvedCost: 0 }));
  assert.throws(() => solver.prepareRecoveryScreen({ happiness: [0, 5025], gyms: [gym], stat: 'strength',
    perk: 1, currentTarget: [-1, 1], laterTargets: [], maxIntervals: 1, maxGyms: 1 }));
});

test('automatic recovery bounds change the actual gym policy under explicit cost assumptions', () => {
  const gyms = [{ id: 1, energy: 5, dots: { strength: 4.6 } }, { id: 2, energy: 10, dots: { strength: 2.2 } }]
    .map(g => ({ ...g, available: true }));
  const currentTarget = [107, 108];
  const screen = solver.prepareRecoveryScreen({ happiness: [0, 5025], gyms, stat: 'strength',
    perk: 1, currentTarget, laterTargets: [[118, 119]], maxIntervals: 2, maxGyms: 2 });
  const opts = { ...limits, state: { stat: 100.5, happy: 5025 }, base: 98, end: 118,
    step: .05, budget: 10, unit: 5, targets: [currentTarget], gyms, stat: 'strength',
    perk: 1, restricted: false, available: 10, outsideCost: 1000 };
  const r = [1, 3].map(multiplier => solver.plan({ ...opts,
    terminalCost: solver.prepareRecoveryCost(screen, { multiplier, unresolvedCost: 1000 }) }));
  assert.equal(r[0].action.gym.id, 1);
  assert.equal(r[1].action.gym.id, 2);
  assert.ok(r[0].p > 0 && r[0].p < 1);
  close(r[1].p, 1);
  assert.ok(r[0].score < 10);
  close(r[1].score, 10);
  close(r[0].outsideProbability, 0);
  close(r[1].outsideProbability, 0);
});

const discrete = (x, e, a) => a.gains.map(([g,p]) => ({lo:x+g,hi:x+g,p}));
const toy = (target, actions, start=0, budget=2) => solve({start,base:0,end:10,step:1,budget,unit:1,targets:[target],actions,transition:discrete,terminalCost:()=>100,outsideCost:100});
test('setup action',()=>{
  const a={name:'A',cost:1,gains:[[5,.5],[7,.5]]}, b={name:'B',cost:1,gains:[[3,1]]};
  const r=toy([6,7],[a,b]); assert.equal(r.action.name,'B'); close(r.p,1);close(r.score,2);
});
test('adaptive branches choose different actions',()=>{
  const a={name:'A',cost:1,gains:[[1,.5],[3,.5]]}, b={name:'B',cost:1,gains:[[2,1]]}, c={name:'C',cost:1,gains:[[4,1]]};
  const r=toy([5,6],[a,b,c]); assert.equal(r.action.name,'A');close(r.p,1);
  assert.equal(toy([5,6],[a,b,c],1,1).action.name,'C');
  assert.equal(toy([5,6],[a,b,c],3,1).action.name,'B');
});
test('narrow uniform target integrates fractional overlap',()=>{
  const r=solve({start:0,base:0,end:4,step:.1,budget:1,unit:1,targets:[[.9,1.1]],actions:[{cost:1}],transition:x=>uniformGain(x,1.5,1.5),terminalCost:()=>100,outsideCost:100});
  close(r.p,.2/3);close(r.score,1+100*(1-.2/3));
});
test('clamped distribution preserves atom and mass',()=>{
  const d=uniformGain(0,1,2);close(d[0].p,.25);close(d[1].p,.75);
  const v=Float64Array.from([0,1,0]), p=prefix(v);close(expectation(v,p,.5,2.5,0),.5);close(expectation(v,p,-1,0,.2),.2);
});
test('recovery cost changes preference',()=>{
  const a={name:'A',cost:10,gains:[[10,.99],[20,.01]]}, b={name:'B',cost:20,gains:[[10,.98],[15,.02]]};
  const opts={start:0,base:0,end:30,step:1,budget:20,unit:10,targets:[[10,11]],actions:[a,b],transition:discrete,terminalCost:x=>x>=20?2000:50,outsideCost:2000};
  const r=solve(opts);assert.equal(r.action.name,'B');close(r.score,21);close(r.p,.98);
  close(solve({...opts,actions:[a]}).score,30);
  assert.equal(solve({...opts,objective:'reference'}).action.name,'A');
});
test('preflight refuses incomplete grid work',()=>{
  const r=solve({start:0,base:0,end:10,step:1,budget:2,unit:1,targets:[[5,6]],actions:[{cost:1}],transition:x=>uniformGain(x,1,0),terminalCost:()=>100,outsideCost:100,maxWork:1});
  assert.equal(r.status,'limit'); assert.equal(r.action,null);
});
test('synthetic gym model returns an evaluated narrow-target action',()=>{
  const gyms=[{id:1,energy:5,dots:{strength:2}},{id:2,energy:5,dots:{strength:4}},{id:3,energy:10,dots:{strength:5.5}}].map(g=>({...g,available:true}));
  const r=solver.plan({...limits,state:{stat:100641,happy:5025},base:100640,end:100670,step:.05,budget:20,unit:5,targets:[[100669,100670]],gyms,stat:'strength',perk:1,restricted:false,available:0,terminalCost:()=>100,outsideCost:100});
  assert.equal(r.status,'evaluated'); assert.ok(r.p>0 && r.p<=1); assert.equal(r.affordable,false);
});
test('out-of-grid probability is not free completion',()=>{
  const r=solve({start:0,base:0,end:2,step:1,budget:1,unit:1,targets:[[1,2]],actions:[{cost:1}],transition:x=>uniformGain(x,1.5,1.5),terminalCost:()=>100,outsideCost:200});
  close(r.p,1/3); close(r.outsideProbability,1/3); close(r.score,101);
});
test('memory preflight and exact upper target boundary',()=>{
  const opts={start:0,base:0,end:1,step:.1,budget:1,unit:1,targets:[[.2,.3]],actions:[{cost:1}],transition:x=>uniformGain(x,.3,0),terminalCost:()=>100,outsideCost:100};
  assert.equal(solve(opts).p,0); assert.equal(solve({...opts,maxBytes:1}).status,'limit');
});
test('eligibility and range projection reject unknown inputs',()=>{
  const gym={available:true,energy:10,dots:{strength:5}};
  assert.equal(solver.actions([gym],'strength',true,20).length,0);
  assert.equal(solver.actions([{...gym,available:false}],'strength',false,20).length,0);
  assert.equal(solver.actions([gym],'defense',false,20).length,0);
  assert.equal(solver.actions([gym],'strength',false,20).length,2);
  assert.equal(solver.project([100,101],5025,gym,'strength',undefined,1),null);
  const p=solver.project([100,101],5025,gym,'strength',1,2);
  assert.ok(p.range[1]>p.range[0]); assert.equal(p.happy,5015);
  assert.equal(solver.contains([[6,7]],7),false);
});

// These tests require the actual maintained edition files in the feature checkout.
for (const edition of ['web', 'pda']) {
  test(`${edition}: isolated gain matches maintained model`, () => {
    const hadWindow = Object.hasOwn(global, 'window');
    const previousWindow = global.window;
    let model;
    try {
      if (edition === 'pda') global.window = {};
      model = require(`../${edition}/gym_advisor_${edition}.js`);
    } finally {
      if (hadWindow) global.window = previousWindow;
      else delete global.window;
    }
    for (const key of ['strength', 'speed', 'defense', 'dexterity']) {
      for (const stat of [0, 1234.56, 100000, 49999999, 50000000]) {
        const gym = { energy: 10, dots: { [key]: 5.5 } };
        close(solver.gain(stat, 5025, gym, key, 1.07).mean,
          model.estimatedGain(stat, 5025, 5.5, 10, key) * 1.07);
      }
    }
  });
}

function validationOptions(overrides = {}) {
  const gyms = [{id:1,energy:5,dots:{strength:4.6}}, {id:2,energy:10,dots:{strength:2.2}}].map(g=>({...g,available:true}));
  return {...limits, state:{stat:100.5,happy:5025}, targets:[[107,108]], gyms, stat:'strength', perk:1,
    restricted:false, budget:10, available:10, base:98,end:120,step:.05,unit:5,
    maxTotalWork:5000000,maxIntervals:5,maxGyms:5,recoveryTargets:[[118,119]],
    recoveryAssumptions:[{multiplier:1,unresolvedCost:1000,outsideCost:1000}],
    tolerances:{completion:.1,score:10,spent:10}, ...overrides};
}

test('full hidden-stat interval supports cheapest qualifying train without precision',()=>{
  const opts=validationOptions({state:{statFloor:100,happy:5025},targets:[[105,110]],available:0});
  const r=solver.validatePlan(opts);
  assert.equal(r.status,'interval-supported');assert.deepEqual(r.range,[100,101]);
  assert.equal(r.action.gym.id,1);assert.equal(r.affordable,false);
  const chosen=r.candidates.find(c=>c.action===r.action);
  for(const [lo,hi] of chosen.ranges){assert.ok(lo>=105 && hi<110);}
  // Already qualifying throughout the half-open native interval.
  assert.equal(solver.validatePlan({...opts,targets:[[100,101]]}).status,'qualified');
});
test('uncertain hidden digits, gaps and mixed qualification require precision',()=>{
  const opts=validationOptions({state:{statFloor:100,happy:5025}});
  for(const targets of [[[107,108]],[[100.5,101]],[[105,107],[108,110]]]) {
    const r=solver.validatePlan({...opts,targets});
    assert.equal(r.status,'precision-needed');assert.equal(r.action,null);
  }
  assert.equal(solver.validatePlan({...opts,state:{stat:100.5,statFloor:100,happy:5025}}).status,'invalid-input');
});
test('scenario gain bounds enclose one-train outcomes throughout the full native interval',()=>{
  for(const stat of ['strength','speed','defense','dexterity']) {
    const gym={available:true,energy:5,dots:{[stat]:4.6}};
    for(const scenario of solver.STRESS_CASES) {
      const [lo,hi]=solver.oneTrainEnvelope([100,101],5025,{gym},stat,1,scenario);
      for(const x of [100,100.1,100.5,100.9,100.999999]) {
        const g=solver.gain(x,5025,gym,stat,1);
        assert.ok(lo<=x+Math.max(0,g.mean*(1+scenario.bias)-g.width*scenario.spread));
        assert.ok(hi>=x+g.mean*(1+scenario.bias)+g.width*scenario.spread);
      }
    }
  }
});
test('scenario adapter uses persistent bias on every transition and recovery bounds',()=>{
  const opts=validationOptions();
  for(const scenario of solver.STRESS_CASES){
    const pool=solver.actions(opts.gyms,opts.stat,false,opts.budget,1);
    const screen=solver.prepareRecoveryScreen({happiness:[0,opts.state.happy],gyms:opts.gyms,stat:opts.stat,
      perk:opts.perk,currentTarget:opts.targets[0],laterTargets:opts.recoveryTargets,maxIntervals:5,maxGyms:5,...scenario});
    const terminalCost=solver.prepareRecoveryCost(screen,opts.recoveryAssumptions[0]);
    const r=solver.plan({...opts,terminalCost,outsideCost:1000,...scenario});
    const ref=solve({...opts,start:opts.state.stat,actions:pool,terminalCost,outsideCost:1000,
      transition:(x,spent,a)=>{const g=solver.gain(x,Math.max(0,5025-.5*spent),a.gym,opts.stat,opts.perk);
        return uniformGain(x,g.mean*(1+scenario.bias),g.width*scenario.spread);}});
    assert.equal(r.action?.gym.id,ref.action?.gym.id);close(r.p,ref.p);close(r.score,ref.score);
    const x=100, b=screen(x);for(const {gym} of pool) for(const happy of [0,1000,5025]){
      const g=solver.gain(x,happy,gym,opts.stat,opts.perk);
      assert.ok(b.minNextGain<=Math.max(0,g.mean*(1+scenario.bias)-g.width*scenario.spread)+1e-10);
      const targetGain=solver.gain(107,happy,gym,opts.stat,opts.perk);
      assert.ok(b.intervals[0].maxGainPerEnergy+1e-10>=(targetGain.mean*(1+scenario.bias)+targetGain.width*scenario.spread)/gym.energy);
    }
  }
});
test('persistent stress scenarios change validation even if initial gym stays the same',()=>{
  const r=solver.validatePlan(validationOptions());
  assert.equal(r.status,'estimate-sensitive');assert.equal(r.action,null);assert.equal(r.evaluations.length,8);
  const refined=r.evaluations.filter((_,i)=>i%2===1);
  assert.ok(refined.every(v=>v.action.gym.id===1));
  assert.ok(refined.find(v=>v.scenario==='negative-bias').p>refined.find(v=>v.scenario==='positive-bias').p);
});
test('recovery and stress disagreement withholds a candidate; stable wide target passes experimental gate',()=>{
  const opts=validationOptions({recoveryAssumptions:[{multiplier:1,unresolvedCost:1000,outsideCost:1000},{multiplier:3,unresolvedCost:1000,outsideCost:1000}]});
  const r=solver.validatePlan(opts);assert.equal(r.status,'action-sensitive');assert.equal(r.action,null);
  assert.equal(r.evaluations.length,16);
  const safe=solver.validatePlan({...opts,targets:[[105,110]],available:0});
  assert.equal(safe.status,'stable-under-tested-assumptions');assert.equal(safe.action.gym.id,1);
  assert.equal(safe.affordable,false);assert.ok(safe.evaluations.every(v=>v.p===1));
});
test('material grid sensitivity is not hidden by nominal action agreement',()=>{
  const gyms=[{id:1,energy:5,dots:{strength:2}},{id:2,energy:5,dots:{strength:4}},{id:3,energy:10,dots:{strength:5.5}}].map(g=>({...g,available:true}));
  const r=solver.validatePlan(validationOptions({state:{stat:100641,happy:5025},base:100641,end:100780,
    targets:[[100669,100670]],gyms,budget:20,available:20,recoveryTargets:[],
    recoveryAssumptions:[{multiplier:3,unresolvedCost:1000,outsideCost:1000}],
    tolerances:{completion:.01,score:10,spent:10}}));
  assert.equal(r.status,'grid-sensitive');assert.equal(r.action,null);
  assert.equal(r.evaluations[0].action.gym.id,r.evaluations[1].action.gym.id);
  assert.ok(Math.abs(r.evaluations[0].p-r.evaluations[1].p)>.01);
  assert.ok(r.issues.includes('action-sensitive'));
});
test('aggregate validation limit is checked before performing scenario solves',()=>{
  const r=solver.validatePlan(validationOptions({maxTotalWork:1}));
  assert.equal(r.status,'limit');assert.equal(r.action,null);assert.equal(r.evaluations,undefined);
});
test('out-of-grid probability is an unresolved outcome even with positive conditional completion',()=>{
  const r=solver.validatePlan(validationOptions({end:108,budget:5}));
  assert.equal(r.status,'unresolved-outcomes');assert.equal(r.action,null);
  assert.ok(r.evaluations.some(v=>v.p>0 && v.outsideProbability>0));
});

test('coarse fast path does not choose a more expensive qualifying gym over an unassessed cheaper continuation',()=>{
  const gyms=[{id:1,available:true,energy:5,dots:{strength:1}},{id:2,available:true,energy:10,dots:{strength:2.2}}];
  const r=solver.validatePlan(validationOptions({state:{statFloor:100,happy:5025},gyms,targets:[[105,110]]}));
  assert.equal(r.status,'precision-needed');assert.equal(r.action,null);
  assert.equal(r.candidates.find(c=>c.action.gym.id===2).supported,true);
});

// The previous exhaustive validator remains a diagnostic. The local candidate
// selector prefers modeled coverage and compares fixed first actions only when needed.
function narrowPolicyOptions(overrides = {}) {
  const gyms = [[1,5,2],[2,5,4],[3,10,5.5]].map(([id,energy,dots])=>({id,energy,dots:{strength:dots},available:true}));
  return validationOptions({ state:{stat:100641,happy:5025}, base:100641,end:100780,step:.025,
    targets:[[100669,100670]],recoveryTargets:[[100690,100700]],gyms,budget:20,available:20,
    maxTotalWork:20000000,...overrides });
}

test('direct policy chooses covered actions instead of recovery-bound-driven risk or blanket abstention',()=>{
  const opts=validationOptions({maxTotalWork:1,available:0});
  const wide=solver.recommendLocal({...opts,targets:[[105,110]]});
  const difficult=solver.recommendLocal(opts);
  for(const [r,id,cost] of [[wide,1,5],[difficult,2,10]]) {
    assert.equal(r.status,'direct-supported'); assert.equal(r.action.gym.id,id);
    assert.equal(r.spent,cost); assert.equal(r.evaluated,0); assert.equal(r.affordable,false);
    assert.equal(r.refined,undefined);
  }
});
test('explicit equivalent target union supports the later 10E action without numerical planning',()=>{
  const r=solver.recommendLocal(narrowPolicyOptions({targets:[[100690,100700],[100669,100670]],recoveryTargets:[],maxTotalWork:1}));
  assert.equal(r.status,'direct-supported'); assert.equal(r.action.gym.id,3); assert.equal(r.spent,10);
  assert.equal(r.evaluated,0); assert.ok(r.ranges.every(([lo,hi])=>lo>=100690&&hi<100700));
});
test('separate recovery targets require explicit handoff and never count as local success',()=>{
  const initial=narrowPolicyOptions({budget:10,available:10});
  const opts={...initial,gyms:[initial.gyms[2]]};
  const r=solver.recommendLocal(opts);
  assert.equal(r.status,'alternative-target'); assert.equal(r.action,null);
  assert.equal(r.handoffs[0].action.gym.id,3); assert.deepEqual(r.handoffs[0].target,[100690,100700]);
  assert.equal(solver.recommendLocal({...opts,recoveryTargets:[]}).status,'no-supported-continuation');
  const passed=solver.recommendLocal({...opts,state:{stat:100692,happy:5025}});
  assert.equal(passed.status,'alternative-target'); assert.equal(passed.action,null);
  assert.equal(passed.handoffs[0].status,'qualified');
});
test('zero-hit cost action is exposed only as an unverified diagnostic, not a local success',()=>{
  const a={name:'miss',cost:1,gains:[[8,1]]};
  const r=solve({start:0,base:0,end:10,step:1,budget:1,unit:1,targets:[[5,6]],actions:[a],
    transition:discrete,terminalCost:()=>5,outsideCost:5});
  assert.equal(r.status,'no-modeled-hit'); assert.equal(r.action,null); assert.equal(r.unverifiedCostAction,a);
  const ref=solve({start:0,base:0,end:10,step:1,budget:1,unit:1,targets:[[5,6]],actions:[a],
    transition:discrete,terminalCost:()=>5,outsideCost:5,objective:'reference'});
  assert.equal(ref.unverifiedCostAction,undefined);
});
test('conditional numerical candidate compares the same first action across scenarios without estimate-only abstention',()=>{
  const r=solver.recommendLocal(narrowPolicyOptions());
  assert.equal(r.status,'modeled-candidate'); assert.equal(r.action.gym.id,1);
  assert.equal(r.conditionalContinuation,true); assert.equal(r.scenarioEvidence.length,4);
  assert.ok(r.scenarioEvidence.every(v=>v.action.gym===r.action.gym && v.p>0));
  assert.ok(r.refined.some(v=>v.action.gym!==r.action.gym));
  assert.ok(Math.max(...r.scenarioEvidence.map(v=>v.p))-Math.min(...r.scenarioEvidence.map(v=>v.p))>.5);
  assert.ok(r.handoffs.some(h=>h.action?.gym.id===3));
  assert.equal(r.ready,undefined); // not a production readiness guarantee
});
test('precision and work limits remain explicit rather than implying unreachable targets',()=>{
  const opts=validationOptions({state:{statFloor:100,happy:5025}});
  assert.equal(solver.recommendLocal(opts).status,'precision-needed');
  assert.equal(solver.recommendLocal({...opts,targets:[[105,110]]}).status,'direct-supported');
  const r=solver.recommendLocal(narrowPolicyOptions({maxTotalWork:1}));
  assert.equal(r.status,'limit'); assert.equal(r.action,null); assert.equal(r.refined,undefined);
  assert.ok(r.handoffs.some(h=>h.action?.gym.id===3));
});
test('optional root diagnostics use the existing recurrence and account for additional work',()=>{
  const a={name:'A',cost:1,gains:[[5,.5],[7,.5]]}, b={name:'B',cost:1,gains:[[3,1]]};
  const opts={start:0,base:0,end:10,step:1,budget:2,unit:1,targets:[[6,7]],actions:[a,b],
    transition:discrete,terminalCost:()=>100,outsideCost:100};
  const plain=solve(opts), inspected=solve({...opts,inspectActions:true});
  assert.equal(plain.action,inspected.action); close(plain.p,inspected.p); close(plain.score,inspected.score);
  assert.equal(inspected.rootActions.length,2); close(inspected.rootActions.find(v=>v.action===b).p,1);
  assert.equal(inspected.evaluated,plain.evaluated+2);
  assert.equal(solve({...opts,inspectActions:true,maxWork:plain.workBound}).status,'limit');
});
test('more expensive covered direct action does not hide a cheaper modeled continuation',()=>{
  const gyms=[[1,5,2.2],[2,25,.88]].map(([id,energy,dots])=>({id,energy,dots:{strength:dots},available:true}));
  const opts=validationOptions({gyms,budget:25,available:25,end:130,maxTotalWork:20000000});
  const r=solver.recommendLocal(opts);
  assert.equal(r.directAlternative.action.gym.id,2); assert.equal(r.directAlternative.action.cost,25);
  assert.equal(r.status,'modeled-candidate'); assert.equal(r.action.gym.id,1);
  assert.ok(r.scenarioEvidence.every(v=>v.p>1-1e-10&&v.score<25));
  close(r.score,10);
  const limited=solver.recommendLocal({...opts,maxTotalWork:1});
  assert.equal(limited.status,'direct-supported'); assert.equal(limited.action.gym.id,2);
  assert.equal(limited.comparisonStatus,'limit'); assert.equal(limited.evaluated,0);
});
test('nominal hit without modeled continuation in a tested stress case is not sufficient',()=>{
  const opts=narrowPolicyOptions({targets:[[100650.38,100650.39]],recoveryTargets:[],budget:5,available:5,
    end:100651,step:.01,gyms:[{id:1,energy:5,dots:{strength:2},available:true}]});
  const r=solver.recommendLocal(opts);
  assert.ok(r.refined[0].rootActions[0].p>0);
  assert.equal(r.refined.find(v=>v.scenario==='negative-bias').rootActions[0].p,0);
  assert.equal(r.status,'no-supported-continuation'); assert.equal(r.action,null);
});
