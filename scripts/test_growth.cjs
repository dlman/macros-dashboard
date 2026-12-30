const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
function model(scans = []) {
  const context = vm.createContext({
    console, window: { matchMedia: () => ({ matches: false }) },
    localStorage: { getItem: key => key === 'macros_dashboard_local_scans_v1' ? JSON.stringify(scans) : null },
    document: { getElementById: () => null },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : ['2027-03-02T12:00:00'])); }
    }
  });
  const run = code => vm.runInContext(code, context);
  for (const file of ['data', 'core', 'growth']) {
    run(fs.readFileSync(path.join(root, 'js', file + '.js'), 'utf8'));
  }
  return run;
}
const run = model();
const near = (a, b, tolerance = 1e-7) => assert.ok(Math.abs(a - b) < tolerance, `${a} vs ${b}`);
const baseline = {date: '2026-12-31', totalMass: 150, bodyFatPct: 16, leanMass: 120};
const next = {date: '2027-02-01', totalMass: 154, bodyFatPct: 16.2, leanMass: 123};

test('lifting and protein improve the gain split independently and preserve more lean when cutting', () => {
  const [none, trained, protein, both] = run(`[0, 1, 2, 3].map(mask =>
    bodyCompModelShares(Array.from({length:28}, (_, i) => ({date:addDaysToDate('2027-01-01', i),
      protein: mask & 2 ? 180 : 70, lifting: mask & 1 && i % 7 < 4 ? 'Y' : null}))))`);
  for (const middle of [trained, protein]) {
    assert.ok(none.gainFatFreeShare < middle.gainFatFreeShare && middle.gainFatFreeShare < both.gainFatFreeShare);
    assert.ok(none.cutFatFreeShare > middle.cutFatFreeShare && middle.cutFatFreeShare > both.cutFatFreeShare);
  }
});

test('DXA check-ins reject future, invalid, nonphysical and duplicate scan records', () => {
  const mock = model([baseline, baseline, {...baseline, date:'2027-02-31'}, {...baseline, date:'2027-01-15', leanMass:160},
    {...baseline, date:'2027-04-01'}, {...baseline, date:'2026-12-05'}]);
  assert.equal(mock('DXA_SCANS.filter(s=>s.local).length'), 1);
  assert.equal(mock('bodyCompAnchorForDate("2026-12-30").date'), '2026-12-05');
  near(mock('bodyCompAnchorForDate("2027-01-01").boneMass'), 6);
});

test('a build pair updates only the gain calibration, after the second scan', () => {
  const mock = model([next, baseline]);
  const p = mock(`DXA_SCANS.slice(-2).map(s=>({gain:GAIN_CALIBRATIONS.get(s.date),
    cut:DXA_CALIBRATIONS.get(s.date).cutShare, measured:estimateBodyCompAtWeight(s.totalMass,[],s.date)}))`);
  assert.equal(p[0].gain.count,0);
  assert.equal(p[1].gain.count,1);
  assert.ok(p[1].gain.adjustment > 0);
  near(p[0].cut,p[1].cut);
  near(p[1].measured.lean,next.leanMass);
  near(p[1].measured.bodyFatPct,next.bodyFatPct);
});

test('later habits cannot change the earlier build estimate', () => {
  const mock = model([baseline]);
  const result = mock(`(() => {
    const rows = Array.from({length:28}, (_, i) => ({date:addDaysToDate('2027-01-01',i),
      protein:i < 7 ? 90 : 180,lifting:i < 7 ? null : 'Y'}));
    return [rows.slice(0,7), rows].map(days=>estimateBodyCompAtWeight(151,days,'2027-01-07').fat);
  })()`);
  near(result[0],result[1]);
});

test('regaining below the previous DXA weight uses the gain share on the new pounds', () => {
  const result = run(`(() => {
    const days = Array.from({length:10},(_,i)=>({ date:addDaysToDate('2026-12-10',i),weight:139,protein:180,lifting:'Y'}));
    const start = scenarioStartingPoint(days);
    const future = addDaysToDate(start.date, 30);
    const water = creatineScaleDeltaFromAnchor(start.date,future);
    const now = scenarioProjectedBodyComp(start.weight,days,start.date).cutState;
    const then = scenarioProjectedBodyComp(start.weight+water+1,days,future).cutState;
    return {now,then,water,shares:bodyCompModelShares(days)};
  })()`);
  assert.ok(result.then.weight < 147.7);
  near(result.then.lean-result.now.lean-result.water, result.shares.gainFatFreeShare);
  near(result.then.fat-result.now.fat, 1-result.shares.gainFatFreeShare);
});

test('a cut after a bulk uses the loss share and the timeline agrees with the planner', () => {
  const mock=model([baseline]);
  const p=mock(`(() => {
    const days=Array.from({length:28},(_,i)=>({date:addDaysToDate('2027-01-01',i),weight:155,protein:175,lifting:'Y'}));
    const start=scenarioStartingPoint(days);
    const now=scenarioProjectedBodyComp(start.weight,days,start.date).cutState;
    const later=scenarioProjectedBodyComp(start.weight-1,days,addDaysToDate(start.date,7)).cutState;
    const goal=bodyFatGoalTimeline(start.weight,start.date,0.1,15,days);
    return {now,later,goal,loss:bodyCompModelSharesForAnchor(days,DXA_SCANS.at(-1)).cutFatFreeShare,
      check:scenarioProjectedBodyComp(goal.projectedWeight,days,goal.projectedDate).cutState};
  })()`);
  near(p.now.lean-p.later.lean,p.loss);
  near(p.check.bodyFatPct,p.goal.bodyComp.bodyFatPct);
});

test('stable weight supports sensitivity to recomposition without awarding muscle by default', () => {
  const rows=run(`compositionCases({ weight:150, lean:120, fat:24 },{ weight:151, bone:6, fat:24 },30,1)`);
  assert.ok(rows[0].leanChange < 0 && rows[2].leanChange > 0);
  near(rows[1].leanChange,0);
  rows.forEach(p=>{near(p.lean+p.fat+6,151);near(p.leanChange+p.fatChange,0);});
});

test('maintenance and surplus presets keep alcohol in the budget exactly once', () => {
  const totals=run(`(() => {
    const days=Array.from({length:14},(_,i)=>({date:addDaysToDate('2027-01-01',i),weight:150,calories:2300,drinks:i%3?'2 beers':null}));
    const presets=getScenarioDefaults(days,[]);
    return ['maintain',...Object.keys(SURPLUS_PRESETS)].map(key=>{
      const p=presets[key], s=scenarioEnergyBalance(p.calories,p.drinks,days);
      return { above:s.totalDailyIntake-s.tdee, alcohol:s.alcohol.dailyAlcoholCalories };
    });
  })()`);
  totals.forEach(({above,alcohol},i)=>{ assert.ok(alcohol>0); near(above,[0,25,100,200,300][i],0.01); });
});

test('30, 60 and 90 day outlooks preserve the target surplus and bracket the midpoint', () => {
  const rows=run(`buildWeightOutlook({date:'2026-12-22',weight:146},2500,
    {maintenance:2400,rangeLow:2250,rangeHigh:2550},[{date:'2026-12-22',weight:146}])`);
  assert.equal(rows.length,3);
  rows.forEach((p,i)=>{
    assert.equal(p.horizon,30*(i+1));
    near(p.weight,146+100*p.horizon/3500);
    assert.ok(p.low<p.weight && p.weight<p.high);
    near(p.cases[1].leanChange+p.cases[1].fatChange,p.weight-146);
  });
});

const review = run('buildCalorieReview');
const plan = {low:0.1,high:0.3,offset:100};
const samples = pace => Array.from({length:4},(_,i)=>({calendarDays:7,weight:145+i*pace,intake:2500,steps:8000,sleep:7,recovery:72}));
test('a sustained signal can move the suggested target while leaving the plan untouched', () => {
  const increase=review(samples(0),plan,2400,{lift:0,waist:0});
  assert.equal(increase.action,'Increase');
  assert.equal(increase.delta,50);
  assert.equal(increase.confidence,'Moderate');
  assert.equal(review(samples(0.2),plan,2400).action,'Hold');
  assert.equal(review(samples(0.5),plan,2400).delta,-50);
  assert.equal(review(samples(0.5),plan,2400).confidence,'Low');
  assert.equal(plan.offset,100);
});

test('incomplete, disrupted, out-of-range and conflicting weeks all hold', () => {
  for (const change of [{calendarDays:6},{weight:null},{weight:145},{intake:null},{intake:2700},{excluded:true},{steps:12000},{sleep:5},{recovery:43}]) {
    const rows=samples(0.5);
    Object.assign(rows.at(-1),change);
    assert.equal(review(rows,plan,2400).action,'Hold',JSON.stringify(change));
  }
  for (const reason of [{stale:true},{guard:true},{waist:0.6},{lift:5},{preview:true}])
    assert.equal(review(samples(0),plan,2400,reason).action,'Hold');
});

test('calendar review includes Dec 29–31 and excludes cut days, future logs and partial calories', () => {
  const weeks=run(`buildWeeklyBlocks(Array.from({length:50},(_,i)=>({date:addDaysToDate('2026-12-15',i),
    weight:145,calories:i===20?null:2450,drinks:'1 beer'})),'2027-01-17')`);
  assert.equal(weeks.flatMap(w=>w.days)[0].date,'2026-12-29');
  assert.equal(weeks.flatMap(w=>w.days).length,20);
  assert.equal(weeks.flatMap(w=>w.logged).length,19);
  assert.ok(weeks.at(-1).intake>2450);
  assert.equal(review(weeks,plan,2400).action,'Hold');
});

test('check-ins must be recent and comparable before they can affect a decision', () => {
  const check=run('buildCheckDelta');
  const rows=[{date:'2027-02-02',waist:31},{date:'2027-02-22',waist:31.5},{date:'2027-03-01',waist:45}];
  near(check(rows,'2027-02-28','waist'),0.5);
  assert.equal(check(rows,'2027-02-15','waist'),null);
  assert.equal(check(rows,'2027-02-28','lift'),null);
});

test('short chart ranges share the Build maintenance and starting point without using future logs', () => {
  const p = run(`(() => {
    const history = allDays.filter(day => day.date <= '2026-12-18');
    const short = history.slice(-3);
    const view = buildOverviewData(short, {plan:BUILD_PLANS.maingain, checks:[]});
    const plan = getScenarioDefaults(short, []).maingain;
    const projection = calculateWhatIf(plan.calories,4,plan.sleep,plan.drinks,short,[]);
    return {end:planningHistory(short).at(-1).date, projection,
      maintenance:view.profile.maintenance, target:view.review.target, weight:view.point.weight};
  })()`);
  assert.equal(p.end,'2026-12-18');
  near(p.projection.tdee,p.maintenance);
  near(p.projection.totalDailyIntake,p.target,0.01);
  near(p.projection.currentWeight,p.weight);
});
