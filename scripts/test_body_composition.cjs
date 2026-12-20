const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const scanDay = new Date(2026, 11, 5, 12).getTime();
const context = vm.createContext({
  console,
  Date: class extends Date {
    constructor(...args) { super(...(args.length ? args : [scanDay])); }
    static now() { return scanDay; }
  },
  window: { matchMedia: () => ({ matches: false }) },
  localStorage: { getItem: () => null },
  document: { getElementById: () => null },
});
for (const file of ['js/data.js', 'js/core.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
}
const run = source => vm.runInContext(source, context);
const near = (actual, expected, label = '') => assert.ok(
  Math.abs(actual - expected) < 1e-8, `${label}: ${actual} != ${expected}`
);

test('archived scan forecasts are scored before updating the loss split', () => {
  const result = run(`DXA_CALIBRATIONS.get(DXA_SCAN_DECEMBER.date)`);
  assert.equal(result.count, 3);
  const [apr, sep, dec] = result.checks;
  assert.equal(apr.cutShare, 0.20);
  assert.deepEqual([apr, sep, dec].map(p => p.original.toFixed(2)), ['20.23', '17.74', '16.88']);
  assert.deepEqual([apr, sep, dec].map(p => p.predicted.toFixed(2)), ['20.44', '18.19', '17.43']);
  for (const row of result.checks) assert.ok(row.asOf < row.date);
  const mae = key => result.checks.reduce((sum, row) => sum + Math.abs(row[key] - row.actual), 0) / result.count;
  assert.equal(mae('original').toFixed(2), '0.98');
  assert.equal(mae('predicted').toFixed(2), '0.58');
  near(result.cutShare, 0.294092279);
  assert.ok(result.errorScale > 0.98 && result.errorScale < 1.00);
});

test('changing a scan cannot revise its own prediction or an earlier fitted split', () => {
  const result = run(`(() => {
    const scans = DXA_SCANS.slice(0, 4);
    const altered = scans.map((s, i) => i === 3 ? {...s, bodyFatPct: 17} : s);
    const revised = buildDxaCalibrations(altered, []);
    return { original: DXA_CALIBRATIONS.get(scans[3].date), changed: revised.get(scans[3].date),
      before: DXA_CALIBRATIONS.get(scans[2].date), stillBefore: revised.get(scans[2].date) };
  })()`);
  assert.deepEqual(result.before, result.stillBefore);
  near(result.original.checks[2].predicted, result.changed.checks[2].predicted);
  assert.ok(result.changed.cutShare < result.original.cutShare);
});

test('the calibrated split preserves scan mass, gain assumptions and stable tissue during creatine changes', () => {
  const result = run(`(() => {
    const scan = DXA_SCAN_DECEMBER;
    const date = '2026-12-18';
    const weight = scan.totalMass + creatineScaleDeltaFromAnchor(scan.date, date);
    const at = loss => estimateBodyCompRangeAtWeight(weight - loss, allDays, date, scan);
    return {scan, flat: at(0), gain: at(-2), small: at(1), large: at(4), shares: bodyCompModelShares(allDays),
      split: dxaCalibrationForAnchor(scan).cutShare,
      historical: bodyCompModelSharesForAnchor(allDays, DXA_SCAN_SEPTEMBER).cutFatFreeShare};
  })()`);
  const { scan, flat, small, large, gain, split } = result;
  near(flat.fat, scan.fatMass);
  near(gain.fatFreeShare, result.shares.gainFatFreeShare);
  near(result.historical, 0.05);
  near(scan.fatMass - small.fat, 1 - split);
  near(scan.fatMass - large.fat, 4 * (1 - split));
  for (const p of [flat, small, large, gain]) {
    near(p.fat + p.lean + p.bone, p.weight);
    near(p.bodyFatPct, 100 * p.fat / p.weight);
    near(p.fatLow + p.leanHigh + p.bone, p.weight);
    near(p.fatHigh + p.leanLow + p.bone, p.weight);
    assert.ok(p.bodyFatPctLow < p.bodyFatPct && p.bodyFatPct < p.bodyFatPctHigh);
  }
});

test('the next scan is replayed on prior weights only and begins a new calibration period', () => {
  const result = run(`(() => {
    const current = DXA_SCAN_DECEMBER;
    const scans = DXA_SCANS.slice(0, 4);
    const next = {...current, date: '2027-01-05', totalMass: 143, bodyFatPct: 17.2};
    const days = Array.from({length: 7}, (_, i) => ({
      date: addDaysToDate(next.date, i - 7), weight: 144 - i * 0.05
    }));
    const past = allDays.filter(d => d.date < '2026-12-20');
    const rows = [...past, ...days];
    const build = more => buildDxaCalibrations([...scans, next], [...rows, ...more]).get(next.date);
    const extra = [{date: next.date, weight: 250}, {date: '2027-01-06', weight: 110}];
    const point = bodyCompWeightAnchor(rows);
    const expected = estimateBodyCompAtWeight(point.weight, rows, point.date, current);
    return {normal: build([]), future: build(extra), expected: expected.bodyFatPct,
      prior: dxaCalibrationForAnchor(current)};
  })()`);
  assert.deepEqual(result.normal, result.future);
  assert.equal(result.normal.count, 4);
  const next = result.normal.checks.at(-1);
  assert.equal(next.asOf, '2027-01-04');
  near(next.predicted, result.expected);
  near(next.cutShare, result.prior.cutShare);
  assert.notEqual(result.normal.cutShare, result.prior.cutShare);
});

test('sparse, stale, and increasing weights do not teach the cut model', () => {
  const results = run(`(() => {
    const scans = [...DXA_SCANS.slice(0, 4), {...DXA_SCAN_DECEMBER, date: '2027-01-10'}];
    const rows = (start, count, weight) => Array.from({length:count}, (_, i) => ({date: addDaysToDate(start,i),weight}));
    return [[], rows('2027-01-08',2,140), rows('2026-12-10',7,140), rows('2027-01-03',7,155)]
      .map(days => buildDxaCalibrations(scans, days).get('2027-01-10'));
  })()`);
  for (const p of results) {
    assert.equal(p.count, 3);
    assert.equal(p.checks.at(-1).skipped, true);
    near(p.cutShare, 0.294092279);
  }
});

test('after December, Overview, goal scenarios and weekly projections share a rolling starting point', () => {
  const result = run(`(() => {
    const days = allDays.filter(d => d.date <= '2026-12-18');
    const values = { calories: 1800, sleep: 7, drinks: 0, weeks: 4 };
    const p = bodyFatTargetProjection(days, 15.5);
    const goal = scenarioTimeToBodyFatGoal(values, 15.5, days, []);
    const series = scenarioForecastSeries('test', values, days, []);
    const target = estimateBodyCompAtWeight(p.targetWeight, days, p.projectedDate, DXA_SCAN_DECEMBER);
    return {p, goal, first: series.bodyComp[0], target, raw: days.findLast(d => d.weight).weight};
  })()`);
  const {p, goal, first, target, raw} = result;
  assert.notEqual(p.currentWeight, raw);
  near(goal.currentWeight, p.currentWeight);
  near(first.weight, p.currentWeight);
  near(first.bodyFatPct, p.currentBfPct);
  near(goal.currentBfPct, p.currentBfPct);
  near(target.bodyFatPct, 15.5);
  assert.ok(p.currentBfLow < p.currentBfPct - 0.98);
  assert.ok(p.currentBfHigh > p.currentBfPct + 0.98);
  assert.ok(p.targetRange.weightPadding >= 2.5);
  assert.ok(p.targetRange.cutLow < p.targetWeight && p.targetRange.cutHigh > p.targetWeight);
  assert.ok(p.targetRange.daysLow <= p.daysToTarget && p.targetRange.daysHigh >= p.daysToTarget);
});

test('a custom deadline can cross the year without inheriting the December buffer', () => {
  const result = run("yearEndBodyFatRunway(getAnalyticsDays(allDays), 15.5, '2027-02-10')");
  assert.equal(result.deadline, '2027-02-10');
  assert.equal(result.finalDeadline, result.deadline);
  assert.equal(result.finalBufferDays, 0);
  assert.ok(result.daysRemaining > 40);
});

test('April scan anchor and existing main-model estimate are preserved', () => {
  const scan = run('estimateBodyCompAtWeight(DXA_SCAN.totalMass, allDays, DXA_SCAN.date)');
  near(scan.bodyFatPct, 21.2);
  near(scan.lean, 120.6);
  const cases = run(`allDays.filter(d => d.weight && d.date < DXA_SCAN_SEPTEMBER.date).map(d => {
    const p = estimateBodyCompAtWeight(d.weight, allDays, d.date);
    const shares = bodyCompModelShares(allDays);
    const delta = d.weight - p.creatineWater - DXA_SCAN.totalMass;
    const ffm = DXA_FAT_FREE_MASS + delta * (delta < 0 ? shares.cutFatFreeShare : shares.gainFatFreeShare);
    return { actual: p.bodyFatPct, expected: (d.weight - p.creatineWater - ffm) / d.weight * 100 };
  })`);
  for (const p of cases) near(p.actual, p.expected);
});

test('September anchor uses the same-day scale weight and retains clothed scanner mass as provenance', () => {
  const result = run(`({scan:DXA_SCAN_SEPTEMBER,
    model:estimateBodyCompRangeAtWeight(DXA_SCAN_SEPTEMBER.totalMass, allDays, DXA_SCAN_SEPTEMBER.date)})`);
  near(result.scan.totalMass,155.5);
  near(result.scan.reportedTotalMass,156.3);
  near(result.scan.fatMass,155.5*0.186);
  near(result.model.fat,result.scan.fatMass);
  near(result.model.lean,result.scan.leanMass);
  near(result.model.bone,6.1);
  near(result.model.lean+result.model.fat+result.model.bone,155.5);
  near(result.model.creatineWater,result.model.anchorCreatineWater);
  assert.equal(result.model.bodyFatPct.toFixed(1),'18.6');
  assert.ok(result.model.leanLow<=result.scan.leanMass && result.model.leanHigh>=result.scan.leanMass);
});

test('all four DXA points stay unchanged when changing the body-comp view', () => {
  const result=run(`({cut:bodyCompEstimate(getAnalyticsDays(),'cut').filter(p=>p.measured),fed:bodyCompEstimate(getAnalyticsDays(),'fed').filter(p=>p.measured)})`);
  assert.equal(result.cut.length,4);
  for(let i=0;i<4;i++) {
    near(result.cut[i].fat,result.fed[i].fat);
    near(result.cut[i].lean,result.fed[i].lean);
    near(result.cut[i].weight,result.fed[i].weight);
    near(result.cut[i].fat+result.cut[i].lean+result.cut[i].bone,result.cut[i].weight);
  }
  near(result.cut[2].bodyFatPct,18.6);
  near(result.cut[3].bodyFatPct,18);
});

test('new DXA can anchor current goals without fabricating a macro log or 7-day weight', () => {
  const p = run(`(() => {
    const days = getAnalyticsDays(allDays);
    const anchor = bodyCompWeightAnchor(days);
    const scenario = scenarioTimeToBodyFatGoal({calories:1800,sleep:7,drinks:0},15,days,[]);
    const projection = bodyFatTargetProjection(days,15);
    return {anchor,scenario,projection,scan:DXA_SCAN_DECEMBER};
  })()`);
  assert.equal(p.anchor.source,'DXA measurement');
  assert.equal(p.anchor.date,'2026-12-05');
  near(p.anchor.weight,147.7);
  near(p.scan.reportedTotalMass,148.6);
  near(p.scan.reportedLeanMass,115.8);
  near(p.scenario.currentBfPct,18);
  near(p.scenario.cutTargetWeight,p.scenario.fedTargetWeight);
  assert.equal(p.projection.currentWeightAnchor,'DXA measurement');
  near(p.projection.currentBfPct,18);
  near(p.projection.currentBfLow,18);
  near(p.projection.currentBfHigh,18);
});

test('December does not replace historical September estimates or invent a hydration offset', () => {
  const p = run(`(() => {
    const days = allDays.filter(day => day.date <= '2026-12-02');
    const historical = bodyCompWeightAnchor(days);
    const forecast = scenarioForecastEnvelope({calories:1800,weeks:4,sleep:7,drinks:0},getAnalyticsDays(allDays),[]);
    return {historical,forecast};
  })()`);
  assert.equal(p.historical.date,'2026-12-02');
  assert.equal(p.forecast.primaryState,'scan');
  assert.equal(p.forecast.fedDelta,0);
  assert.deepEqual(p.forecast.stateComparable,p.forecast.cutMid);
});

test('post-December averages retain the scan anchor across the creatine reload', () => {
  const result = run(`(() => {
    const scan = DXA_SCAN_DECEMBER;
    const dates = dateKeysBetween('2026-12-06', '2026-12-12');
    const prior = allDays.filter(day => day.date < scan.date && day.weight);
    const baseline = avg(creatineAdjustedWeightDays([...prior.slice(-6), {date:scan.date,weight:scan.totalMass}]), 'weight');
    const rows = [...prior, ...dates.map(date => ({
      date, weight: baseline + creatineScaleAdjustmentForDate(date)
    }))];
    const anchor = bodyCompWeightAnchor(rows);
    return {anchor, expected: scan.totalMass + creatineScaleDeltaFromAnchor(scan.date, anchor.date)};
  })()`);
  assert.equal(result.anchor.source, 'DXA-calibrated 7-day average');
  assert.equal(result.anchor.date, '2026-12-12');
  assert.ok(result.anchor.weight > 147.7);
  near(result.anchor.weight, result.expected);
});

test('same-day DXA supersedes a trailing average and preserves the measured body-fat result', () => {
  const p=run(`(()=>{
    const days=allDays.filter(d=>d.date<='2026-09-23');
    const anchor=bodyCompWeightAnchor(days);
    const projection=bodyFatTargetProjection(days,18);
    return {anchor,projection};
  })()`);
  assert.equal(p.anchor.source,'DXA measurement');
  near(p.anchor.weight,155.5);
  near(p.projection.currentWeight,155.5);
  near(p.projection.currentBfPct,18.6);
});

test('post-scan rolling weight carries only the change from the scan-date home-scale trend', () => {
  const p=run(`(()=>{
    const days=allDays.filter(d=>d.date<='2026-09-24');
    const weights=days.filter(d=>d.weight);
    const scanIndex=weights.findIndex(d=>d.date===DXA_SCAN_SEPTEMBER.date);
    const baseline=avg(weights.slice(Math.max(0,scanIndex-6),scanIndex+1),'weight');
    const current=avg(weights.slice(-7),'weight');
    return {anchor:bodyCompWeightAnchor(days),expected:DXA_SCAN_SEPTEMBER.totalMass+current-baseline,current};
  })()`);
  assert.equal(p.anchor.source,'DXA-calibrated 7-day average');
  near(p.anchor.weight,p.expected);
  assert.notEqual(p.anchor.weight,p.current);
});

test('post-scan targets use the confirmed fed anchor and expose a cut-state equivalent', () => {
  const cases=run(`[15,16,17,18].map(target=>{
    const days=[{date:'2026-09-24',weight:155.5,protein:170,lifting:'Y'}];
    const current=estimateBodyCompAtWeight(155.5,days,'2026-09-24');
    const weights=bodyFatTargetWeightsFromCurrent(current,target,days);
    return {target,weights,scenario:scenarioProjectedBodyComp(weights.fedStateTarget,days,'2026-10-01'),
      model:estimateBodyCompRangeAtWeight(weights.fedStateTarget,days,'2026-10-01')};
  })`);
  for(const p of cases) {
    near(p.scenario.fedState.bodyFatPct,p.target);
    near(p.model.bodyFatPct,p.target);
    const expectedGap=run('activeScaleStateGap()');
    near(p.weights.fedStateTarget-p.weights.cutStateTarget,expectedGap);
    near(p.scenario.fedDelta,expectedGap);
    near(p.scenario.fedState.fat,p.scenario.cutState.fat);
    near(p.model.lean+p.model.fat+p.model.bone,p.model.weight);
  }
});

test('December 30 runway uses the 15.8% goal with the December scan and no fed/cut offset', () => {
  const result = run(`yearEndBodyFatRunway(getAnalyticsDays(allDays))`);
  assert.equal(result.targetBfPct, 15.8);
  const previous = run(`yearEndBodyFatRunway(getAnalyticsDays(allDays), 15.5)`);
  assert.ok(result.targetWeight > previous.targetWeight);
  assert.ok(result.requiredWeeklyLoss < previous.requiredWeeklyLoss);
  assert.equal(result.deadline, '2026-12-30');
  assert.equal(result.finalDeadline, '2026-12-31');
  assert.equal(result.finalBufferDays, 1);
  assert.equal(result.anchorDate, '2026-12-05');
  assert.equal(result.targetWeight, result.targetCutWeight);
  assert.equal(result.targetWeight, result.targetFedWeight);
  assert.ok(result.daysRemaining > 0);
  near(result.requiredWeeklyLoss, (result.tissueWeightRemaining / result.daysRemaining) * 7);
  near(result.requiredDailyDeficit, (result.tissueWeightRemaining * 3500) / result.daysRemaining);
  assert.equal(result.effectiveCalorieTarget, Math.round(result.maintenance - result.requiredDailyDeficit));
});

test('a historical scenario never jumps to a scan unavailable at its starting date', () => {
  const p=run(`(()=>{
    const days=[{date:'2026-09-01',weight:160,protein:170,lifting:'Y'}];
    const forecast=scenarioProjectedBodyComp(155,days,'2026-10-01');
    const timeline=bodyFatGoalTimeline(160,'2026-09-01',0.03,15,days);
    return {forecast,timeline};
  })()`);
  assert.equal(p.forecast.cutState.anchorDate,'2026-04-08');
  assert.equal(p.timeline.bodyComp.anchorDate,'2026-04-08');
});

test('historical date ranges do not acquire the September scan measurement', () => {
  const p=run(`(()=>{
    const original=rangeEndIdx;
    try {rangeEndIdx=allDates.indexOf('2026-08-01');
      return bodyCompEstimate(allDays.filter(d=>d.date<='2026-08-01')).filter(p=>p.measured).map(p=>p.date);
    } finally {rangeEndIdx=original;}
  })()`);
  assert.deepEqual(Array.from(p),['2026-01-06','2026-04-08']);
});

test('scenario and main estimates agree before, during and after creatine, in both weight branches', () => {
  const cases = run(`['2026-04-08', '2026-07-10', '2026-09-03'].flatMap(date =>
    [145, 155, 160.6, 175].flatMap(weight => [allDays, allDays.slice(-28)].map(days => ({
      main: estimateBodyCompRangeAtWeight(weight, days, date),
      scenario: scenarioProjectedBodyComp(weight, days, date).cutState
    }))))`);
  for (const { main, scenario } of cases) {
    for (const key of ['fat', 'lean', 'fatFreeMass', 'bodyFatPct', 'leanLow', 'leanHigh', 'fatLow', 'fatHigh']) {
      near(scenario[key], main[key], key);
    }
  }
});

test('cut and fed target weights round-trip through their displayed models', () => {
  const cases = run(`[allDays, allDays.slice(-28), []].flatMap(days =>
    [10, 15, 16, 17, 18, 21.2, 30, 40].map(target => {
      const current = estimateBodyCompAtWeight(154, days, '2026-09-03');
      const weights = bodyFatTargetWeightsFromCurrent(current, target, days);
      const delta = DXA_PREV_FAT_FREE_MASS - DXA_FAT_FREE_MASS;
      return { target,
        cut: scenarioProjectedBodyComp(weights.cutStateTarget, days, '2026-09-03').cutState.bodyFatPct,
        fed: scenarioProjectedBodyComp(weights.fedStateTarget - delta, days, '2026-09-03').fedState.bodyFatPct
      };
    }))`);
  for (const p of cases) {
    near(p.cut, p.target, 'cut target');
    near(p.fed, p.target, 'fed target');
  }
});

test('target solver uses the supplied range model, not a hidden all-history default', () => {
  const result = run(`(() => {
    const days = [{ date: '2026-09-03', weight: 154, protein: 0, lifting: 'N' }];
    const current = estimateBodyCompAtWeight(154, days, days[0].date);
    const target = bodyFatTargetWeightsFromCurrent(current, 15, days).cutStateTarget;
    return { bf: estimateBodyCompAtWeight(target, days, days[0].date).bodyFatPct,
      differs: Math.abs(target - bodyFatTargetWeightsFromCurrent(current, 15, allDays).cutStateTarget) > 0.01 };
  })()`);
  near(result.bf, 15);
  assert.equal(result.differs, true);
});

test('future target retains the existing full-creatine assumption without changing current BF', () => {
  const result = run(`(() => {
    const current = estimateBodyCompAtWeight(159, allDays, '2026-07-03');
    const target = bodyFatTargetWeightsFromCurrent(current, 15, allDays).cutStateTarget;
    return { water: current.creatineWater, full: CREATINE_FULL_WATER_LBS,
      future: estimateBodyCompAtWeight(target, allDays, '2026-09-03').bodyFatPct };
  })()`);
  assert.ok(result.water < result.full);
  near(result.future, 15);
});

test('creatine pause and restart change modeled water without resetting it to zero', () => {
  const result = run(`({
    full: creatineScaleAdjustmentForDate('2026-11-13'),
    paused: creatineScaleAdjustmentForDate('2026-11-28'),
    restarted: creatineScaleAdjustmentForDate('2026-11-29'),
    current: creatineScaleAdjustmentForDate('2026-12-01'),
    reloaded: creatineScaleAdjustmentForDate('2026-12-19')
  })`);
  near(result.full, 1.8);
  assert.ok(result.paused > 0 && result.paused < result.full);
  assert.ok(result.restarted > result.paused);
  assert.ok(result.current > result.restarted);
  near(result.reloaded, 1.8);
});

test('invalid targets and missing current state return unavailable targets', () => {
  const results = run(`[null, NaN, Infinity, -1, 0, 100, 101].map(target =>
    bodyFatTargetWeightsFromCurrent(estimateBodyCompAtWeight(154), target)).concat([
      bodyFatTargetWeightsFromCurrent(null, 15), bodyFatTargetWeightsFromCurrent({weight: NaN, fat: 20}, 15)
    ])`);
  for (const result of results) {
    assert.equal(result.cutStateTarget, null);
    assert.equal(result.fedStateTarget, null);
    assert.equal(result.scanStateGap, null);
  }
});

test('lower BF goals require lower target weights', () => {
  const targets = run(`[15, 16, 17, 18].map(target =>
    bodyFatTargetWeightsFromCurrent(estimateBodyCompAtWeight(154), target))`);
  for (let i = 1; i < targets.length; i++) {
    assert.ok(targets[i].cutStateTarget > targets[i - 1].cutStateTarget);
    assert.ok(targets[i].fedStateTarget > targets[i - 1].fedStateTarget);
  }
});

test('modeled lean intervals contain their point estimates and exclude bone', () => {
  const cases = run(`allDays.filter(d => d.weight).flatMap(d => {
    const scenario = scenarioProjectedBodyComp(d.weight, allDays, d.date);
    return [scenario.cutState, scenario.fedState];
  }).concat([estimateBodyCompRangeAtWeight(DXA_SCAN.totalMass, allDays, DXA_SCAN.date)])`);
  for (const p of cases) {
    const bone = p.bone;
    assert.ok(p.leanLow <= p.lean && p.lean <= p.leanHigh);
    near(p.lean + p.fat + bone, p.weight, 'point mass');
    near(p.leanLow + p.fatHigh + bone, p.weight, 'lower lean mass');
    near(p.leanHigh + p.fatLow + bone, p.weight, 'upper lean mass');
    near(p.fatFreeMass, p.weight - p.fat, 'fat-free mass');
  }
});

test('scan-anchored intervals exclude each scan\'s bone mass', () => {
  const cases = run(`[
    { scan: DXA_SCAN, ffm: DXA_FAT_FREE_MASS, bone: DXA_BONE_MASS },
    { scan: DXA_SCAN_PREV, ffm: DXA_PREV_FAT_FREE_MASS, bone: DXA_PREV_BONE_MASS }
  ].flatMap(({scan, ffm, bone}) => [0, 1.8].map(water => ({ bone,
    p: scanAnchoredBodyCompRange(scan.totalMass + water, ffm, bone, 0.95, water)
  })))`);
  for (const { p, bone } of cases) {
    assert.ok(p.leanLow <= p.lean && p.lean <= p.leanHigh);
    near(p.leanLow + p.fatHigh + bone, p.weight);
    near(p.leanHigh + p.fatLow + bone, p.weight);
  }
});

test('fed-state conversion adds only non-fat mass and keeps interval arithmetic consistent', () => {
  const { cut, fed, delta } = run(`(() => {
    const p = scenarioProjectedBodyComp(154, allDays, '2026-09-03');
    return { cut: p.cutState, fed: p.fedState, delta: p.fedDelta };
  })()`);
  near(fed.fat, cut.fat);
  near(fed.weight - cut.weight, delta);
  near(fed.lean - cut.lean, delta);
  near(fed.fatFreeMass - cut.fatFreeMass, delta);
  assert.ok(fed.bodyFatPct < cut.bodyFatPct);
});

test('milestones, scenario goals and year-end runway use the same target model for their ranges', () => {
  const cases = run(`[allDays, allDays.slice(-60)].map(days => {
    const projection = bodyFatTargetProjection(days, 15);
    const scenario = scenarioTimeToBodyFatGoal({ calories: 1800, sleep: 7, drinks: 0 }, 15, days, []);
    const baseline = baselineAnalyticsDays(getAnalyticsDays(days));
    const runway = yearEndBodyFatRunway(days, 15);
    const anchor = bodyCompWeightAnchor(baseline);
    const expected = bodyFatTargetWeightsFromCurrent(
      estimateBodyCompAtWeight(anchor.weight, baseline, anchor.date), 15, baseline, runway.deadline);
    const fedAnchor = projection.anchorDate >= '2026-09-23';
    const loadedDate = addDaysToDate(CREATINE_RESTART_DATE, CREATINE_RAMP_DAYS - 1);
    // Targets are already in the DXA anchor's state, not raw scale readings.
    const targetBf = (weight, date) => estimateBodyCompAtWeight(
      weight, days, date || loadedDate, bodyCompAnchorForDate(projection.anchorDate)).bodyFatPct;
    const scenarioWeight = fedAnchor ? scenario.fedTargetWeight : scenario.cutTargetWeight;
    return {
      projection, scenario, runway, expected,
      projectionBf: targetBf(projection.targetWeight, projection.projectedDate),
      scenarioBf: targetBf(scenarioWeight, scenario.projectedDate)
    };
  })`);
  for (const { projection, scenario, runway, expected, projectionBf, scenarioBf } of cases) {
    assert.ok(projection && scenario && runway);
    const fedAnchor = projection.anchorDate >= '2026-09-23';
    near(projectionBf, 15);
    near(scenarioBf, 15);
    near(runway.targetWeight, Number((fedAnchor ? expected.fedStateTarget : expected.cutStateTarget).toFixed(1)));
    near(runway.targetCutWeight, Number(expected.cutStateTarget.toFixed(1)));
    near(runway.targetFedWeight, Number(expected.fedStateTarget.toFixed(1)));
  }
});

test('goal ETA is the first dated body-fat crossing before, during and after the creatine ramp', () => {
  const cases = run(`['2026-06-01', '2026-07-03', '2026-07-15', '2026-09-03'].flatMap(date =>
    [0.03, 0.1, 0.25].map(pace => {
      const target = 18;
      const timeline = bodyFatGoalTimeline(159.9, date, pace, target, allDays);
      const prevDate = addDaysToDate(date, timeline.daysToTarget - 1);
      const prevWeight = 159.9 - pace * (timeline.daysToTarget - 1) + creatineScaleDeltaFromAnchor(date, prevDate);
      return { timeline, target,
        previous: estimateBodyCompAtWeight(prevWeight, allDays, prevDate, bodyCompAnchorForDate(date)).bodyFatPct,
        expectedDate: addDaysToDate(date, timeline.daysToTarget) };
    }))`);
  for (const p of cases) {
    assert.ok(p.timeline.daysToTarget > 0);
    assert.ok(p.timeline.bodyComp.bodyFatPct <= p.target + 1e-10);
    assert.ok(p.previous > p.target);
    assert.equal(p.timeline.projectedDate, p.expectedDate);
  }
});

test('a future loaded target above current weight cannot imply zero days now', () => {
  const p = run(`(() => {
    const date = '2026-07-03';
    const weight = 159.9;
    const current = estimateBodyCompAtWeight(weight, allDays, date);
    const target = current.bodyFatPct - 0.1;
    const future = bodyFatTargetWeightsFromCurrent(current, target, allDays);
    return { future: future.cutStateTarget, weight,
      timeline: bodyFatGoalTimeline(weight, date, 0.05, target, allDays) };
  })()`);
  assert.ok(p.future > p.weight);
  assert.ok(p.timeline.daysToTarget > 0);
  assert.equal(p.timeline.alreadyThere, false);
});

test('already reached goals remain zero days even with no loss pace', () => {
  const cases = run(`[null, NaN, Infinity, 0, -0.1, 0.1].map(pace =>
    bodyFatGoalTimeline(147, '2026-09-03', pace, 18, allDays))`);
  for (const p of cases) {
    assert.equal(p.daysToTarget, 0);
    assert.equal(p.alreadyThere, true);
    assert.equal(p.projectedDate, '2026-09-03');
    near(p.projectedWeight, 147);
  }
});

test('unreached goals with invalid, zero or gaining pace have no ETA', () => {
  const cases = run(`[null, NaN, Infinity, 0, -0.1].map(pace =>
    bodyFatGoalTimeline(160, '2026-09-03', pace, 15, allDays)).concat([
      bodyFatGoalTimeline(160, '2026-09-03', 0.001, 15, allDays, 0, 30),
      bodyFatGoalTimeline(160, 'invalid', 0.1, 15, allDays),
      bodyFatGoalTimeline(160, '2026-09-03', 0.1, NaN, allDays)
    ])`);
  for (const p of cases) {
    assert.equal(p.achievable, false);
    assert.equal(p.daysToTarget, null);
    assert.equal(p.projectedDate, null);
  }
});

test('scenario ETA, projected weight, BF and date all describe the same point', () => {
  const cases = run(`['2026-07-03', '2026-09-03'].flatMap(date => [18, 20.5].map(target => {
    const days = [{date, weight: 163, calories: 1900, protein: 160}];
    const goal = scenarioTimeToBodyFatGoal({calories: 1500, sleep: 7, drinks: 0}, target, days, []);
    const forecast = calculateWhatIf(1500, goal.daysToTarget / 7, 7, 0, days, []);
    const state = scenarioProjectedBodyComp(forecast.projectedWeightExact, days, forecast.projectedDate);
    const before = calculateWhatIf(1500, (goal.daysToTarget - 1) / 7, 7, 0, days, []);
    return {goal, forecast, state,
      before: scenarioProjectedBodyComp(before.projectedWeightExact, days, before.projectedDate).cutState.bodyFatPct};
  }))`);
  for (const {goal, forecast, state, before} of cases) {
    assert.ok(goal.daysToTarget > 0);
    near(goal.projectedWeight, forecast.projectedWeightExact);
    assert.equal(goal.projectedDate, forecast.projectedDate);
    near(goal.targetStates.cutState.bodyFatPct, state.cutState.bodyFatPct);
    assert.ok(state.cutState.bodyFatPct <= goal.targetBfPct + 1e-10);
    assert.ok(before > goal.targetBfPct);
  }
});

test('date-specific target weights round-trip during the ramp instead of assuming full water', () => {
  const p = run(`(() => {
    const date = '2026-07-05';
    const current = estimateBodyCompAtWeight(160, allDays, date);
    const target = bodyFatTargetWeightsFromCurrent(current, 20, allDays, date);
    return {actual: estimateBodyCompAtWeight(target.cutStateTarget, allDays, date).bodyFatPct};
  })()`);
  near(p.actual, 20);
});

test('stable creatine reproduces the ordinary weight-gap ETA including year rollover', () => {
  const p = run(`(() => {
    const weight = 155;
    const date = '2026-12-28';
    const current = estimateBodyCompAtWeight(weight, allDays, date);
    const target = bodyFatTargetWeightsFromCurrent(current, 15, allDays, date).fedStateTarget;
    return {expected: Math.ceil((weight - target) / 0.1),
      timeline: bodyFatGoalTimeline(weight, date, 0.1, 15, allDays)};
  })()`);
  assert.equal(p.timeline.daysToTarget, p.expected);
  assert.ok(p.timeline.projectedDate.startsWith('2027-'));
});

test('raw and creatine-adjusted trend inputs cannot collide in the cache', () => {
  const p = run(`(() => {
    const days = Array.from({length: 21}, (_, i) => ({date: addDaysToDate('2026-07-02', i),
      weight: 160 - i * 0.04 + creatineScaleAdjustmentForDate(addDaysToDate('2026-07-02', i)), calories: 2000}));
    const raw = stateSpaceWeightTrendPoints(days);
    const adjusted = stateSpaceWeightTrendPoints(creatineAdjustedWeightDays(days));
    const rawAgain = stateSpaceWeightTrendPoints(days);
    return {same: raw === adjusted, cached: raw === rawAgain,
      rawWeight: raw.at(-1).rawWeight, adjustedWeight: adjusted.at(-1).rawWeight};
  })()`);
  assert.equal(p.same, false);
  assert.equal(p.cached, true);
  near(p.rawWeight - p.adjustedWeight, 1.8);
});

test('milestone ETA ranges bracket the point estimate and never report negative days', () => {
  const cases = run(`['2026-07-03', '2026-09-03'].flatMap(date => [18, 20.5].map(target => {
    const days = Array.from({length: 14}, (_, i) => ({date: addDaysToDate(date, i - 13),
      weight: 161 - i * 0.1, calories: 1900, protein: 160}));
    return bodyFatTargetProjection(days, target);
  }))`);
  for (const p of cases) {
    assert.ok(p);
    if (p.daysToTarget != null) {
      assert.ok(p.daysToTarget >= 0);
      assert.ok(p.targetRange.daysLow <= p.daysToTarget);
      assert.ok(p.targetRange.daysHigh >= p.daysToTarget);
    }
  }
});

test('sparse unreached milestones stay visible without inventing an ETA', () => {
  const p = run(`bodyFatTargetProjection([{date:'2026-09-03', weight:160}], 15)`);
  assert.ok(p);
  assert.equal(p.daysToTarget, null);
  assert.equal(p.alreadyThere, false);
  assert.equal(p.targetRange.daysLow, null);
});

test('year-end ETA uses the dated path and deadline budget counts tissue, not future water', () => {
  const p = run(`(() => {
    const days = Array.from({length: 40}, (_, i) => ({date: addDaysToDate('2026-05-25', i),
      weight: 163 - i * 0.08 + creatineScaleAdjustmentForDate(addDaysToDate('2026-05-25', i)), calories: 2000, protein: 160}));
    const result = yearEndBodyFatRunway(days, 18, '2026-07-15');
    const baseline = baselineAnalyticsDays(getAnalyticsDays(days));
    const timeline = bodyFatGoalTimeline(result.currentWeight, result.currentWeightDate, result.actualWeeklyLoss / 7, 18, baseline);
    return {result, timeline, waterDelta: creatineScaleDeltaFromAnchor(result.currentWeightDate, '2026-07-15')};
  })()`);
  assert.equal(p.result.projectedDate, p.timeline.projectedDate);
  near(p.result.requiredDailyDeficit * p.result.daysRemaining / 3500, p.result.tissueWeightRemaining);
  near(p.result.tissueWeightRemaining - p.result.weightRemaining, p.waterDelta);
});
