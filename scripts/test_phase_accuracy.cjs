const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const WeeklyPlanning = require('../js/weekly-planning.js');
const { shift, planWeek } = WeeklyPlanning;

function fixture(store = new Map(), today = '2027-01-18', through = '2027-01-16') {
  const data = {};
  for (let date = '2026-12-06'; date <= today; date = shift(date, 1)) {
    (data[date.slice(0, 7)] ??= []).push({
      date, calories: 2350, protein: 150, carbs: 240, fat: 85, weight: 150,
      drinks: date === '2027-01-15' ? '1 whiskey' : null
    });
  }
  const context = vm.createContext({
    console, WeeklyPlanning,
    window: { matchMedia: () => ({ matches: false }),
      dashboardData: { data, macrosCompleteThrough: through, sleepData: [], stepsData: [] } },
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    document: { getElementById: () => null },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [today + 'T12:00:00'])); }
    }
  });
  const run = code => vm.runInContext(code, context);
  for (const file of ['core', 'growth', 'accuracy']) {
    run(fs.readFileSync(path.join(__dirname, '..', 'js', file + '.js'), 'utf8'));
  }
  return run;
}

const near = (value, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(value - expected) < tolerance, `${value} vs ${expected}`);

test('Build scores a two-sided inclusive band with drinks while Cut keeps its food cap', () => {
  const run = fixture();
  run(`const day = { date: BUILD_START, protein: 180, drinks: '1 whiskey' };
    const target = buildTargetOn(day.date);
    const score = diff => dayCalorieScore({ ...day, calories: target - 110 + diff });`);
  assert.ok(run('target > 0'));
  assert.ok(run('score(-100).hit && score(100).hit && score(-101).below && score(101).above'));
  assert.ok(run('overallOnTrack({ ...day, calories: target - 110 })'));
  assert.ok(run(`dayCalorieScore({ ...day, date: '2026-12-28', calories: goals.calories }).hit`));
  assert.equal(run(`overallOnTrack({ ...day, date: '2026-12-28', calories: goals.calories })`), false);
  assert.equal(run('dayCalorieScore({ ...day, calories: 0 })'), null);
});

test('Build plan changes preserve earlier scores, including upgrades from an undated plan', () => {
  const store = new Map([['macros_dashboard_build_v1', JSON.stringify({ plan: { offset: 45, low: 0, high: 0.2 } })]]);
  const run = fixture(store);
  run(`const before = buildTargetOn('2027-01-08');
    buildState = withBuildPlan(buildState, BUILD_PLANS.lean_bulk, '2027-01-09');
    localStorage.setItem(BUILD_STORAGE, JSON.stringify(buildState))`);
  assert.equal(run(`buildTargetOn('2027-01-08')`), run('before'));
  const reload = fixture(store);
  assert.equal(reload(`buildPlanOn('2027-01-08').offset`), 45);
  assert.equal(reload(`buildPlanOn('2027-01-09').offset`), 100);
  assert.equal(reload(`withBuildPlan(buildState, BUILD_PLANS.maingain, '2026-12-30').plans[0].date`), '2026-12-29');
});

test('an observed maintenance estimate survives later syncs and unsaved dates use earlier logs only', () => {
  const store = new Map();
  const run = fixture(store);
  run(`workingTDEEProfile = () => ({source:'bayesian_current', maintenance:2475});
    rememberBuildMaintenance();`);
  const reload = fixture(store, '2027-01-20', '2027-01-19');
  reload(`workingTDEEProfile = history => ({source:'endpoint', sampleSize:history.length,
    maintenance:2200 + Number(history.at(-1).date.slice(-2))});
    rememberBuildMaintenance();`);
  assert.equal(reload(`buildMaintenanceOn('2027-01-18')`), 2475);
  assert.equal(reload(`buildMaintenanceOn('2027-01-19')`), 2218);
  assert.equal(reload(`buildMaintenanceOn('2027-01-22')`), 2219);
});

test('the bulk is active before its first completed log without scoring any Cut days', () => {
  const run = fixture(new Map(), '2026-12-29', '2026-12-28');
  assert.equal(run(`overviewPhase('2026-12-28')`), 'build');
  assert.equal(run(`overviewPhase('2026-12-23')`), 'cut');
  assert.equal(run(`phaseOn('2026-12-28')`), 'cut');
  assert.match(run(`recommendationList({}, null, getAnalyticsDays(), [])[0].title`), /Build/);
  const view = run('buildOverviewData(getAnalyticsDays(), buildState)');
  assert.equal(view.preview, false);
  assert.equal(view.adherence.total, 0);
  assert.equal(view.range.length, 0);
  assert.equal(view.recent.length, 0);
  assert.equal(view.review.delta, 0);
  assert.equal(view.review.target, run(`buildTargetOn('2026-12-29')`));
  assert.equal(view.baseline, undefined);
  assert.equal(run('BUILD_BASELINE_DATE'), '2026-12-31');
  assert.equal(run(`overviewPhase('2026-12-31','2027-01-12','2027-01-13')`), 'build');
});

test('the original January plan starts December 29 with subsequent changes still dated', () => {
  const first = {date:'2027-01-01', offset:75, low:0.1, high:0.2};
  const next = {date:'2027-01-06', offset:100, low:0.1, high:0.3};
  const store = new Map([['macros_dashboard_build_v1', JSON.stringify({plan:next, plans:[first,next]})]]);
  const run = fixture(store);
  assert.equal(run(`buildPlanOn('2026-12-29').offset`), 75);
  assert.equal(run(`buildPlanOn('2027-01-05').offset`), 75);
  assert.equal(run(`buildPlanOn('2027-01-06').offset`), 100);
});

test('the saved surplus applies from December 29 including scan day and across New Year', () => {
  const run = fixture();
  run(`buildState = withBuildPlan(buildState, BUILD_PLANS.lean_bulk, '2026-12-29');
    const score = (date, delta) => dayCalorieScore({date, drinks:'1 whiskey', calories:buildMaintenanceOn(date) + 100 - 110 + delta});`);
  assert.equal(run(`phaseCalorieBand('2026-12-28')`), null);
  for (const date of ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']) {
    assert.equal(run(`score('${date}', 0).phase`), 'build');
    assert.equal(run(`score('${date}', 0).delta`), 0);
    assert.ok(run(`score('${date}', -100).hit && score('${date}', 100).hit`));
    assert.ok(run(`score('${date}', -101).below && score('${date}', 101).above`));
  }
  assert.equal(run(`buildWeeklyBlocks(getAnalyticsDays(), '2027-01-03').at(-1).days.length`), 6);
});

test('mixed rolling adherence excludes missing intake and respects the Cut cap', () => {
  const run = fixture();
  run(`const mixed = [{date:'2026-12-28',calories:1700},{date:BUILD_START,calories:1700},
    {date:'2027-01-02',calories:null},{date:'2027-01-03',calories:buildTargetOn('2027-01-03')}];`);
  assert.equal(run('rollingAdherence(mixed, 4).calHit[0]'), 67);
  assert.equal(run('summarizeRange(mixed, []).calorieScore.total'), 3);
  assert.match(run('recommendationList({}, null, mixed, [])[0].text'), /1 below/);
});

test('weight pace needs two Build weeks and at least four measurements in each', () => {
  const run = fixture();
  run(`const index = Object.fromEntries(Array.from({ length:14 }, (_, i) => {
    const date = addDaysToDate(BUILD_START, i);
    return [date, { weight: 150 + (i >= 7 ? 0.2 : 0) + creatineScaleAdjustmentForDate(date) }];
  }));`);
  assert.equal(run(`buildWeightPace('2027-01-10', index)`), null);
  near(run(`buildWeightPace('2027-01-11', index)`), .2);
  run(`for (let n = 1; n <= 4; n++) delete index['2027-01-0' + n];`);
  assert.equal(run(`buildWeightPace('2027-01-11', index)`), null);
});

test('a New Year week budgets planned and already logged alcohol once and preserves manual entries', () => {
  const run = fixture(new Map(), '2027-01-01', '2026-12-31');
  run(`buildMaintenanceOn = () => 2400;
    buildState = withBuildPlan(buildState, BUILD_PLANS.lean_bulk, '2026-12-30');`);
  const plan = planWeek({
    today: '2027-01-01', foodGoal: 2100, maintenance: { mean: 2400 }, baselineSteps: 7000,
    days: [{ date: '2026-12-28', calories: 2100, drinkCalories: 150 },
      { date: '2026-12-31', calories: 2350, drinkCalories: 150 },
      { date: '2027-01-01', calories: 1200, drinkCalories: 110 }],
    drafts: { '2027-01-01': { drinkCount: 2, drinkRate: 150 },
      '2027-01-02': { food: 2450, drinkCount: 2 }, '2027-01-03': { food: 2150 } },
    targetForDate: run('phaseCalorieBand')
  });
  const [cut, , , scan, today, saturday, sunday] = plan.rows;
  assert.ok(cut.onTarget && !cut.band);
  assert.equal(scan.band.phase, 'build');
  assert.equal(scan.deviation, 0);
  assert.ok(scan.onTarget);
  assert.equal(today.band.phase, 'build');
  assert.equal(today.food, 2090);
  assert.equal(today.intake, 2500);
  assert.equal(today.deficit, -100);
  assert.ok(today.onTarget);
  assert.ok(!saturday.autoFood && !saturday.onTarget && saturday.deviation === 170);
  assert.ok(!sunday.onTarget && sunday.deviation === -350);
});

test('a missing steps baseline leaves the intake score available without estimating burn', () => {
  const plan = planWeek({today:'2027-01-04', days:[], baselineSteps:null, maintenance:{mean:2400},
    targetForDate: () => ({target:2500, tolerance:100})});
  assert.equal(plan.rows[0].onTarget, true);
  assert.equal(plan.rows[0].deficit, null);
  assert.equal(plan.totalDeficit, null);
});

test('auto forecasts use only completed logs, survive reloads and issue once per week', () => {
  const store = new Map();
  const run = fixture(store);
  const saved = run(`saveForecast('recent', getAnalyticsDays())`);
  assert.ok(saved.entry, saved.error);
  assert.equal(saved.entry.origin, '2027-01-16');
  near(saved.entry.intake, 2350 + 110 / 7);
  assert.deepEqual(Array.from(saved.entry.weights, w => w.horizon), [30, 60, 90]);
  const reload = fixture(store, '2027-01-20', '2027-01-19');
  assert.ok(reload(`saveForecast('recent', getAnalyticsDays()).duplicate`));
  assert.equal(reload('JSON.stringify(readForecasts()[0])'), JSON.stringify(saved.entry));
});

test('automatic snapshots require five food logs and four recent weights', () => {
  const run = fixture();
  run(`const recent = getAnalyticsDays().slice(-7);
    recent.slice(0, 3).forEach(row => { row.calories = null; });`);
  assert.match(run(`saveForecast('recent', getAnalyticsDays()).error`), /5 intake/);
  run(`recent[0].calories = 2300; recent.slice(0,4).forEach(row => { row.weight = null; });`);
  assert.match(run(`saveForecast('recent', getAnalyticsDays()).error`), /4 readings/);
  assert.equal(run('readForecasts().length'), 0);
});

test('a saved scenario matches its projection and rejects stale, historical or duplicate saves', () => {
  const run = fixture();
  run(`const days = getAnalyticsDays(), r = calculateWhatIf(2510, 4, 8, 2, days, []);
    const saved = saveForecast('scenario', days, r.totalDailyIntake, 28);`);
  near(run('saved.entry.weights[0].weight'), run('r.projectedWeightExact'));
  near(run('saved.entry.daily.at(-1)[0]'), run('scenarioProjectedBodyComp(r.projectedWeightExact, days, r.projectedDate).cutState.bodyFatPct'), .0001);
  assert.ok(run(`saveForecast('scenario', days, r.totalDailyIntake, 28).duplicate`));
  assert.ok(run(`saveForecast('scenario', days.slice(0, -1), 2300, 28).error`));
  assert.ok(run(`makeForecast('recent', days, null, null, '2027-02-01').error`));
  assert.equal(run('readForecasts().length'), 1);
});

test('Build forecasts match the displayed outlook at all three horizons', () => {
  const run = fixture();
  run(`const days = getAnalyticsDays(), view = buildOverviewData(days, buildState);
    const saved = saveForecast('build', days, view.review.target).entry;`);
  assert.ok(run(`saved.weights.every((w,i) => ['weight','high','low'].every(k => w[k] === view.outlook[i][k]))`));
});

test('later home weights compare like-for-like despite a DXA scale offset and missing data', () => {
  const run = fixture();
  run(`const entry = { issued:'2027-01-01', origin:'2027-01-01', home:150, start:152, intake:2300,
    weights:[{horizon:7,weight:153,low:152,high:154}] };
    const week = Array.from({length:7}, (_,i) => ({ date:addDaysToDate(entry.origin, i+1), weight:150.5, calories:2350 }));
    const check = days => weightChecks([entry], 7, days)[0];`);
  assert.ok(run('check(week.slice(0,6)).pending'));
  assert.equal(run('check(week.slice(4)).error'), null);
  assert.equal(run('check(week.slice(3)).intakeDelta'), null);
  assert.equal(run('check(week).expected'), 151);
  assert.equal(run('check(week).error'), .5);
  assert.equal(run('check(week).intakeDelta'), 50);
  assert.ok(run('check(week).inside'));
});

test('scans use only one frozen prior forecast on the exact day, never a same-day or expired forecast', () => {
  const run = fixture();
  run(`const entries = [1,2,3].map(n => ({issued:'2027-01-0'+n, origin:'2027-01-01',
      daily:[[18,113],[17+n,114],[16,115]]}));
    const scans = ['2027-01-01','2027-01-03','2027-01-05'].map(date =>
      ({ date, bodyFatPct:18.5, leanMass:115, reportedLeanMass:116 }));
    const matches = scanChecks(entries, scans);`);
  assert.equal(run('matches.length'), 1);
  assert.equal(run('matches[0].issued'), '2027-01-02');
  near(run('matches[0].fatError'), .5);
  near(run('matches[0].leanError'), -2);
});

test('absolute errors and directional bias exclude missing outcomes and keep the original cut archive separate', () => {
  const run = fixture();
  const stats = run(`forecastErrors([{e:null},{e:-2},{e:1}], 'e')`);
  assert.equal(stats.n, 2);
  near(stats.mae, 1.5);
  near(stats.bias, -.5);
  const old = run(`forecastErrors(archivedScanChecks(), 'fatError')`);
  assert.equal(old.n, 3);
  near(old.bias, -.983020512);
  assert.equal(run('readForecasts().length'), 0);
});

test('unreadable storage is left intact and reported to the user', () => {
  const key = 'macros_dashboard_forecasts_v1';
  const store = new Map([[key, 'corrupt']]);
  const run = fixture(store);
  assert.match(run(`saveForecast('recent', getAnalyticsDays()).error`), /storage/);
  assert.equal(store.get(key), 'corrupt');
});
