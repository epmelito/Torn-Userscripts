'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { digitProfile } = require('../src/nice-targets');
const { nextPattern, generateTargets, estimateEnergy } = require('../src/nice-long-term');

test('selective digit search agrees with direct enumeration for small ranges', () => {
  for (const lower of [0, 68, 420, 688, 3999, 6900]) for (const [a,b] of [[1,0],[0,1],[1,1],[2,0]]) {
    let expected = lower;
    while (expected < 200000) { const p = digitProfile(String(expected)); if (p.count69 >= a && p.count420 >= b) break; expected++; }
    if (expected >= 200000) continue;
    assert.equal(nextPattern(lower, a, b, { remaining: 100000 }), expected);
  }
});

test('target generation is explicitly selective and respects a work limit', () => {
  const result = generateTargets(60, { remaining: 100000 });
  assert.equal(result.status, 'selective');
  assert(result.targets.some(t => t.lower === 69));
  assert(result.targets.some(t => t.upper - t.lower > 1));
  for (const t of result.targets) for (let i = t.lower; i < t.upper; i++)
    assert.deepEqual(digitProfile(String(i)), { count69: t.count69, count420: t.count420 });
  assert.equal(generateTargets(60, { remaining: 1 }).status, 'limit');
});

test('multi-session estimates use restored happiness and stop on work limits', () => {
  const input = { start: 1000, target: 2000, stat: 'strength', perk: 1, gym: { energy: 5, dots: { strength: 4 } }, happiness: 5000, restoredHappiness: 5000, sessionEnergy: 100, maxSessions: 10000 };
  const restored = estimateEnergy(input);
  const depleted = estimateEnergy({ ...input, restoredHappiness: 0 });
  assert.equal(restored.status, 'estimated');
  assert(restored.energy > 100);
  assert(depleted.status !== 'estimated' || depleted.energy > restored.energy);
  assert.equal(estimateEnergy({ ...input, maxSessions: 1 }).status, 'limit');
});

test('session estimates represent hundreds, thousands, and tens of thousands of energy', () => {
  const base = { start: 100, stat: 'strength', perk: 1, gym: { energy: 5, dots: { strength: 4 } }, happiness: 5000, restoredHappiness: 5000, sessionEnergy: 100, maxSessions: 1000 };
  const energy = [500, 2000, 20000].map(target => estimateEnergy({ ...base, target }));
  assert(energy.every(x => x.status === 'estimated'));
  assert(energy[0].energy >= 100 && energy[0].energy < 1000);
  assert(energy[1].energy >= 1000 && energy[1].energy < 10000);
  assert(energy[2].energy >= 10000);
});

test('assignment selection preserves useful current patterns without forcing protection', () => {
  const { selectLongTerm } = require('../src/nice-long-term');
  const names = ['strength','speed','defense','dexterity'];
  const stats = Object.fromEntries(names.map((s,i) => [s, { kind:'native', value:['60','416','696969','0'][i], protected:i===3 }]));
  const g = { id:1, available:true, energy:5, dots:{strength:4,speed:4,defense:0,dexterity:4} };
  const input = { stats, gyms:[g], perks:Object.fromEntries(names.map(s=>[s,1])), happiness:5000, restoredHappiness:5000, sessionEnergy:100,
    limits:{targetWork:400000,maxSessions:100000,maxAssignments:5000,perStat:6} };
  const result = selectLongTerm(input);
  assert.equal(result.status, 'estimated');
  assert.equal(result.plan.targets.defense.unchanged, true);
  assert.equal(result.account.stats.defense.protected, false);
  assert.equal(result.coverage.targetGeneration, 'selective');
  assert.equal(selectLongTerm({ ...input, previousPlan: result.plan }).plan.estimatedEnergy, result.plan.estimatedEnergy);
});

test('progression stays affordable and strictly below a target; close targets hand off', () => {
  const { progression } = require('../src/nice-long-term');
  const base = { stat:'strength', current:{kind:'native',value:'100',protected:false}, target:{lower:200,upper:201},
    gyms:[{id:1,available:true,energy:5,dots:{strength:4}}], perk:1, happiness:5000, available:50, maxTrains:100 };
  const result = progression(base);
  assert.equal(result.status, 'progression');
  assert(result.action.cost <= base.available);
  assert(result.modeledUpper < base.target.lower);
  assert.equal(progression({ ...base, target:{lower:101,upper:102} }).status, 'precision-handoff');
  assert.equal(progression({ ...base, available:0 }).status, 'waiting');
});

test('waiting for the strongest gym preserves a nearby cheaper precision opportunity', () => {
  const { progression } = require('../src/nice-long-term');
  const model = require('../web/gym_advisor_web');
  const gyms = ["woody's workout", 'knuckle heads'].map(name => ({ ...model.GYM_BY_NAME.get(name), available: true }));
  const result = progression({ stat: 'speed', current: { kind: 'precise', value: '107754.1645148972', protected: false },
    target: { lower: 107769, upper: 107770 }, gyms, perk: 1, happiness: 4895, naturalHappinessMax: 5025,
    transitionWindow: 700, available: 5, gymEnergyLimit: 150, maxTrains: 30, localEnergyBudget: 850,
    localLimits: { maxWork: 1000000, maxBytes: 8000000 } });
  assert.equal(result.status, 'precision-handoff');
  assert(result.local.candidates.some(candidate => candidate.kind === 'covered' && candidate.action.gym.id === gyms[0].id && candidate.action.cost === 5));
});

test('a cheap narrow target is not treated as a safe first batch', () => {
  const { progression } = require('../src/nice-long-term');
  const near = { stat:'strength', current:{kind:'native',value:'68',protected:false}, target:{lower:69,upper:70},
    gyms:[{id:1,available:true,energy:5,dots:{strength:4}}], perk:1, happiness:5000, available:100, maxTrains:20 };
  assert.equal(progression(near).status, 'precision-handoff');
});

test('closed-form restored sessions match a session-by-session recurrence', () => {
  const solver = require('../src/nice-solver');
  const cfg = { start: 100, target: 20000, stat: 'strength', perk: 1, gym: { energy: 5, dots: { strength: 4 } }, happiness: 5000, restoredHappiness: 5000, sessionEnergy: 100, maxSessions: 1000 };
  const result = estimateEnergy(cfg); let x = cfg.start, energy = 0;
  while (x < cfg.target) {
    const h = Math.max(0, cfg.restoredHappiness - 10 * solver.happyLoss(5));
    for (let i=0; i<20 && x<cfg.target; i++) { x += solver.gain(x,h,cfg.gym,'strength',1).mean; energy += 5; }
  }
  assert.equal(result.energy, energy);
  assert(result.work < result.sessions);
});

test('qualifying selective assignments can require thousands and tens of thousands of energy', () => {
  const { selectLongTerm } = require('../src/nice-long-term');
  const stats = { strength:{kind:'native',value:'60',protected:false}, speed:{kind:'native',value:'420',protected:true},
    defense:{kind:'native',value:'696969',protected:true}, dexterity:{kind:'native',value:'0',protected:true} };
  for (const [dots, min, max] of [[.1,1000,10000],[.01,10000,100000]]) {
    const r = selectLongTerm({ stats, gyms:[{id:1,energy:5,available:true,dots:{strength:dots}}], perks:{strength:1},
      happiness:0,restoredHappiness:0,sessionEnergy:100,limits:{targetWork:400000,maxSessions:1000000,maxAssignments:5000,perStat:6} });
    assert.equal(r.status, 'estimated'); assert(r.plan.estimatedEnergy >= min && r.plan.estimatedEnergy < max);
    const profiles = Object.values(r.plan.targets);
    assert(profiles.reduce((n,t)=>n+t.count69,0)>0 && profiles.reduce((n,t)=>n+t.count420,0)>0);
    assert(profiles.reduce((n,t)=>n+t.count69+t.count420,0)>=5);
  }
});

test('previous viable assignment survives truncation and assignment exhaustion is explicit', () => {
  const { selectLongTerm } = require('../src/nice-long-term');
  const names=['strength','speed','defense','dexterity'];
  const stats=Object.fromEntries(names.map((s,i)=>[s,{kind:'native',value:['60','416','696969','0'][i],protected:i>1}]));
  const input={stats,gyms:[{id:1,available:true,energy:5,dots:{strength:4,speed:4}}], perks:Object.fromEntries(names.map(s=>[s,1])),
    happiness:5000,restoredHappiness:5000,sessionEnergy:100,limits:{targetWork:400000,maxSessions:100000,maxAssignments:5000,perStat:6}};
  const previous = selectLongTerm(input).plan;
  const result = selectLongTerm({ ...input, previousPlan:previous, limits:{...input.limits,maxAssignments:1,perStat:1} });
  assert.equal(result.coverage.assignmentsVisited, 1); assert.equal(result.coverage.exhausted, true);
  assert.deepEqual(Object.fromEntries(names.map(n=>[n,result.plan.targets[n].lower])), Object.fromEntries(names.map(n=>[n,previous.targets[n].lower])));
});

test('proven first-train overshoot is excluded and handoff invokes the maintained local evaluator', () => {
  const { selectLongTerm, progression } = require('../src/nice-long-term');
  const stats={strength:{kind:'native',value:'6969',protected:true},speed:{kind:'native',value:'420',protected:true},
    defense:{kind:'native',value:'0',protected:true},dexterity:{kind:'native',value:'136960',protected:false}};
  const gyms=[{id:1,available:true,energy:10,dots:{dexterity:4}}];
  const r=selectLongTerm({stats,gyms,perks:{dexterity:1.102314},happiness:5000,restoredHappiness:5000,sessionEnergy:150,
    limits:{targetWork:400000,maxSessions:100000,maxAssignments:5000,perStat:6}});
  assert(r.coverage.rejectedFirstTrain > 0);
  assert.notEqual(r.plan?.targets.dexterity?.lower,136969);
  const local=progression({stat:'dexterity',current:stats.dexterity,target:{lower:136969,upper:136970},gyms,perk:1.102314,
    happiness:5000,available:50,maxTrains:10,localEnergyBudget:50,localLimits:{maxWork:1000000,maxBytes:8000000}});
  assert.equal(local.status,'precision-handoff'); assert(local.local && typeof local.local.status === 'string');
});

test('fresh precise observations revalidate a target without discarding later equivalent intervals', () => {
  const { progression, createPlanningBudget } = require('../src/nice-long-term');
  const gyms = [2, 2.4, 3.2, 3.6, 4].map((speed, i) =>
    ({ id: i + 1, energy: 5, available: true, dots: { speed } }));
  const ledger = createPlanningBudget({ targetWork: 400000, estimatorWork: 1000000, assignments: 5000,
    transitionWork: 1000000, localWork: 1000000, localBytes: 8000000, handoffs: 4 });
  const args = { stat: 'speed', current: { kind: 'precise', value: '120409.96', protected: false },
    target: { lower: 120420, upper: 120421 }, gyms, perk: 1.1016, happiness: 4958,
    available: 5, maxTrains: 1, localEnergyBudget: 20, revalidatePrimary: true,
    localLimits: { maxWork: 1000000, maxBytes: 8000000 }, budgetLedger: ledger };
  const precise = progression(args);
  assert.equal(precise.status, 'unresolved');
  assert.equal(precise.reason, 'first-train-overshoot');
  assert.equal(ledger.snapshot().used.targetWork, 0);
  assert.equal(ledger.snapshot().used.localWork, 0);
  const exhausted = createPlanningBudget({ targetWork: 1, estimatorWork: 1, assignments: 1,
    transitionWork: 2, localWork: 100, localBytes: 100, handoffs: 1 });
  assert.deepEqual(progression({ ...args, budgetLedger: exhausted }),
    { status: 'limit', reason: 'transition-work' });
  assert.equal(exhausted.snapshot().used.localWork, 0);
  const coarse = progression({ ...args, budgetLedger: undefined,
    current: { kind: 'native', value: '120409', protected: false } });
  assert.equal(coarse.status, 'precision-handoff');
  const later = progression({ ...args, budgetLedger: undefined,
    equivalentTargets: [{ lower: 121420, upper: 121421 }] });
  assert.notEqual(later.reason, 'first-train-overshoot');
  const overlapping = progression({ ...args, budgetLedger: undefined,
    target: { lower: 120420, upper: 120430 },
    equivalentTargets: [{ lower: 120425, upper: 120426 }] });
  assert.notEqual(overlapping.reason, 'first-train-overshoot');
});

test('synthetic qualifying routes progress through the maintained local handoff', () => {
  const { selectLongTerm, progression } = require('../src/nice-long-term');
  const { gain } = require('../src/nice-solver'), { inspectAccount } = require('../src/nice-targets');
  for (const [dots, minimum] of [[1,100],[.1,1000],[.01,10000]]) {
    const stats={strength:{kind:'precise',value:'60',protected:false},speed:{kind:'native',value:'420',protected:true},
      defense:{kind:'native',value:'696969',protected:true},dexterity:{kind:'native',value:'0',protected:true}};
    const gym={id:1,energy:5,available:true,dots:{strength:dots}};
    const plan=selectLongTerm({stats,gyms:[gym],perks:{strength:1},happiness:0,restoredHappiness:0,sessionEnergy:100,
      limits:{targetWork:400000,maxSessions:1000000,maxAssignments:5000,perStat:6}}).plan;
    assert(plan && plan.estimatedEnergy >= minimum);
    let x=60, spent=0, handedOff=false;
    for (let step=0; step<2000 && inspectAccount(stats).qualification !== 'detected'; step++) {
      const current={kind:'precise',value:String(x),protected:false};
      const next=progression({stat:'strength',current,target:plan.targets.strength,gyms:[gym],perk:1,happiness:0,
        available:100,maxTrains:20,localEnergyBudget:100,localLimits:{maxWork:1000000,maxBytes:8000000}});
      let action=next.action;
      if (next.status==='precision-handoff') {
        handedOff=true;
        action=next.local?.candidates.find(c=>c.kind==='covered' && c.affordable)?.action;
      }
      assert(action, 'the maintained local evaluator must provide a covered next action');
      assert(action.cost<=100);
      for(let i=0;i<action.count;i++){x+=gain(x,0,gym,'strength',1).mean;spent+=gym.energy;}
      stats.strength.value=String(x);
    }
    assert.equal(inspectAccount(stats).qualification,'detected');
    assert(handedOff); assert(spent>=minimum);
  }
});

test('progression hands off before losing the recorded two-train continuation', () => {
  const { progression } = require('../src/nice-long-term');
  const { GYM_BY_NAME } = require('../web/gym_advisor_web');
  const gyms = [...new Map([...GYM_BY_NAME.values()].filter(g=>g.id<=15).map(g=>[g.id,{...g,available:true}])).values()];
  const result = progression({ stat:'strength', current:{kind:'precise',value:'101603.45',protected:false},
    target:{lower:101669,upper:101670}, gyms, perk:1.1016000000000001, happiness:4970, available:150, maxTrains:15,
    localEnergyBudget:150, localLimits:{maxWork:20000000,maxBytes:32000000} });
  assert.equal(result.status,'precision-handoff');
  const covered = result.local.candidates.find(c=>c.kind==='covered-continuation' && c.action.gym.id===8 &&
    c.followups.some(f=>f.action.gym.id===10 && f.coveredSequenceEnergy===15));
  assert(covered, 'expected the maintained evaluator to retain the 15 E covered continuation');
});

test('local handoff includes certified equivalent intervals and recovery groups', () => {
  const { progression } = require('../src/nice-long-term');
  const { GYM_BY_NAME } = require('../web/gym_advisor_web');
  const gyms = [...new Map([...GYM_BY_NAME.values()].filter(g=>g.id<=15).map(g=>[g.id,{...g,available:true}])).values()];
  const result=progression({ stat:'strength',current:{kind:'precise',value:'101668.9',protected:false},
    target:{lower:101669,upper:101670},equivalentTargets:[{lower:101690,upper:101700}],
    recoveryGroups:[{profile:{count69:0,count420:0},candidates:[{kind:'interval',lower:101600,upper:101601}]}],
    gyms,perk:1.1016,happiness:4970,available:150,maxTrains:15,localEnergyBudget:150,localLimits:{maxWork:20000000,maxBytes:32000000} });
  assert.equal(result.status,'precision-handoff');
  assert.equal(result.local.coverage.targetIntervals,2);
  assert(result.local.handoffs.some(x=>x.kind==='unchanged'));
});

test('assignment comparison gives recovery evidence weight beyond an energy tie', () => {
  const { compareAssignments } = require('../src/nice-long-term');
  const unresolved={unresolvedRecovery:1,estimatedEnergy:10,uncertainTargets:1};
  const alternative={unresolvedRecovery:0,estimatedEnergy:20,uncertainTargets:1};
  assert(compareAssignments(alternative,unresolved)<0);
});

test('optional transition window uses a conservative per-target bound and batch buffer', () => {
  const { progression } = require('../src/nice-long-term');
  const base={stat:'strength',current:{kind:'native',value:'100',protected:false},target:{lower:10000,upper:10001},
    gyms:[{id:1,available:true,energy:5,dots:{strength:4}}],perk:1,happiness:5000,available:50,maxTrains:10,transitionWindow:700};
  const unknownFuture=progression(base);
  assert.equal(unknownFuture.status,'precision-handoff');
  assert(unknownFuture.transition.lowerBound <= 750);
  assert.equal(unknownFuture.transition.happinessUpper,99999);
  const fixedScenario=progression({...base,happinessUpper:5000});
  assert.equal(fixedScenario.status,'progression');
  assert(fixedScenario.action.cost<=50);
  assert.equal(progression({...base,happinessUpper:4999}).status,'unavailable');
});

test('window is evaluated independently for each selected stat target', () => {
  const { progression } = require('../src/nice-long-term');
  const gym={id:1,available:true,energy:5,dots:{strength:4,speed:4}};
  const base={current:{kind:'native',value:'100',protected:false},gyms:[gym],perk:1,happiness:5000,happinessUpper:5000,
    available:50,maxTrains:10,transitionWindow:700};
  assert.equal(progression({...base,stat:'strength',target:{lower:200,upper:201}}).status,'precision-handoff');
  assert.equal(progression({...base,stat:'speed',target:{lower:10000,upper:10001}}).status,'progression');
});

test('one planning ledger bounds selection and repeated precision handoffs without combining counters', () => {
  const { createPlanningBudget, selectLongTerm, progression } = require('../src/nice-long-term');
  const names=['strength','speed','defense','dexterity'];
  const stats=Object.fromEntries(names.map((s,i)=>[s,{kind:'native',value:['60','416','696969','0'][i],protected:i>1}]));
  const gym={id:1,available:true,energy:5,dots:{strength:4,speed:4}};
  const ledger=createPlanningBudget({targetWork:400000,estimatorWork:100000,assignments:5000,transitionWork:10000,localWork:1000000,localBytes:8000000,handoffs:1});
  const result=selectLongTerm({stats,gyms:[gym],perks:Object.fromEntries(names.map(s=>[s,1])),happiness:5000,restoredHappiness:5000,sessionEnergy:100,
    limits:{targetWork:400000,maxSessions:100000,maxAssignments:5000,perStat:6},budgetLedger:ledger});
  assert(result.plan); assert(result.budget.used.targetWork>0); assert(result.budget.used.estimatorWork>0);
  assert.equal(result.budget.used.assignments,result.coverage.assignmentsVisited);
  const args={stat:'strength',current:{kind:'precise',value:'68',protected:false},target:{lower:69,upper:70},gyms:[gym],perk:1,
    happiness:5000,available:50,maxTrains:10,localEnergyBudget:50,localLimits:{maxWork:1000000,maxBytes:8000000},budgetLedger:ledger};
  const first=progression(args);
  assert.equal(first.status,'precision-handoff');
  assert.equal(first.budget.used.handoffs,1);
  assert.equal(first.budget.used.localWork,first.local.work);
  assert.equal(first.budget.used.localBytes,first.local.estimatedBytes);
  assert(first.budget.used.transitionWork>0);
  const second=progression(args);
  assert.equal(second.status,'limit'); assert.equal(second.reason,'local-budget');
  assert.equal(ledger.snapshot().used.handoffs,1);
});

test('target-layer exhaustion prevents additional searches without affecting the local budget', () => {
  const { createPlanningBudget, selectLongTerm }=require('../src/nice-long-term');
  const ledger=createPlanningBudget({targetWork:0,estimatorWork:100,assignments:100,transitionWork:100,localWork:100,localBytes:100,handoffs:1});
  const stats={strength:{kind:'native',value:'1',protected:false},speed:{kind:'native',value:'1',protected:false},
    defense:{kind:'native',value:'1',protected:false},dexterity:{kind:'native',value:'1',protected:false}};
  const result=selectLongTerm({stats,gyms:[],perks:{},happiness:5000,restoredHappiness:5000,sessionEnergy:100,
    limits:{targetWork:100,maxSessions:100,maxAssignments:100,perStat:1},budgetLedger:ledger});
  assert.equal(result.status,'limit'); assert.equal(result.reason,'planning-budget');
  assert.equal(ledger.snapshot().remaining.localWork,100);
});

test('recovery alternatives are deferred until explicitly requested', () => {
  const { progression }=require('../src/nice-long-term');
  const recoveryGroups=[{profile:{count69:0,count420:0},candidates:[{kind:'interval',lower:60,upper:61}]}];
  const target={lower:69,upper:70,recoveryGroups};
  const args={stat:'strength',current:{kind:'precise',value:'68',protected:false},target,
    gyms:[{id:1,available:true,energy:5,dots:{strength:4}}],perk:1,happiness:5000,available:50,maxTrains:10,
    localEnergyBudget:50,localLimits:{maxWork:1000000,maxBytes:8000000}};
  const ordinary=progression(args);
  assert.equal(ordinary.status,'precision-handoff');
  assert.equal(ordinary.deferredRecoveryGroups.length,1);
  assert.equal(ordinary.local.handoffs.length,0);
  const requested=progression({...args,recoveryGroups,revalidatePrimary:true});
  assert(requested.local.handoffs.some(h=>h.kind==='unchanged'));
  assert.equal(requested.deferredRecoveryGroups.length,0);
});

test('transition-work exhaustion returns a limit without authorizing progression', () => {
  const { createPlanningBudget, progression }=require('../src/nice-long-term');
  const ledger=createPlanningBudget({targetWork:1,estimatorWork:1,assignments:1,transitionWork:1,localWork:100,localBytes:100,handoffs:1});
  const result=progression({stat:'strength',current:{kind:'native',value:'100',protected:false},target:{lower:200,upper:201},
    gyms:[{id:1,available:true,energy:5,dots:{strength:4}}],perk:1,happiness:5000,available:50,maxTrains:10,budgetLedger:ledger});
  assert.equal(result.status,'limit'); assert.equal(result.reason,'transition-work'); assert.equal(result.action,undefined);
});

test('estimator stops internally at its remaining work allowance', () => {
  const input={start:100,target:20000,stat:'strength',perk:1,gym:{energy:5,dots:{strength:4}},happiness:5000,restoredHappiness:5000,sessionEnergy:100,maxSessions:1000,maxWork:1};
  const result=estimateEnergy(input);
  assert.equal(result.status,'limit'); assert.equal(result.energy,null); assert.equal(result.work,1);
});

test('immediate transition uses natural maximum and observed boosted happiness', () => {
  const { progression }=require('../src/nice-long-term');
  const { GYM_BY_NAME }=require('../web/gym_advisor_web');
  const gyms=[...new Map([...GYM_BY_NAME.values()].filter(g=>g.id<=15).map(g=>[g.id,{...g,available:true}])).values()];
  const args={stat:'strength',current:{kind:'precise',value:'100',protected:false},target:{lower:6969,upper:6970},
    gyms,perk:1.1016000000000001,happiness:4970,naturalHappinessMax:5025,available:150,maxTrains:15,transitionWindow:700};
  const normal=progression(args); assert.equal(normal.status,'progression'); assert(normal.action.cost<=150);
  const boosted=progression({...args,happiness:99999}); assert.equal(boosted.status,'precision-handoff');
  assert.equal(boosted.transition.happinessUpper,99999);
});

test('selection cannot exceed a one-unit estimator ledger or authorize an incomplete estimate', () => {
  const { createPlanningBudget, selectLongTerm }=require('../src/nice-long-term');
  const ledger=createPlanningBudget({targetWork:400000,estimatorWork:1,assignments:100,transitionWork:100,localWork:100,localBytes:100,handoffs:1});
  const stats={strength:{kind:'native',value:'60',protected:false},speed:{kind:'native',value:'416',protected:false},
    defense:{kind:'native',value:'696969',protected:true},dexterity:{kind:'native',value:'0',protected:true}};
  const r=selectLongTerm({stats,gyms:[{id:1,energy:5,available:true,dots:{strength:4,speed:4}}],perks:{strength:1,speed:1},
    happiness:5000,restoredHappiness:5000,sessionEnergy:100,limits:{targetWork:400000,maxSessions:100,maxAssignments:100,perStat:2},budgetLedger:ledger});
  assert.equal(r.status,'limit'); assert.equal(r.plan,null); assert.equal(r.coverage.exhausted,true);
  assert.equal(ledger.snapshot().used.estimatorWork,1); assert.equal(ledger.snapshot().remaining.estimatorWork,0);
});
