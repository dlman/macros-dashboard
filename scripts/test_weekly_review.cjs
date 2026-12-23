const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');
const core = read('core.js');
const interactions = read('interactions.js');

function fixture(configure = () => {}) {
  const days = Array.from({ length: 28 }, (_, i) => ({
    date: '2025-08-' + String(i + 1).padStart(2, '0'),
    calories: i < 21 ? 1700 : 1756, protein: i < 21 ? 100 : 160,
    carbs: 150, fat: 60, weight: 150 + Math.max(0, i - 21) / 4,
    drinks: i === 23 ? '1 whiskey' : null, lifting: i % 2 ? 'Y' : null
  }));
  const profile = { date: days.at(-1).date, mean: 2400, nObs: 20, spanDays: 27,
    windowDays: 35, ci68Low: 2200, ci68High: 2600 };
  const dashboardData = {
    data: { '2025-08': days }, stepsData: [],
    sleepData: days.map(({date}, i) => ({ date, perf: i < 21 ? 60 : 70, hours: 7, bedtime_hour: 0 })),
    bayesian: {
      tdeeTimeline: [{...profile, date: days[20].date, mean: 2300}, profile],
      tdeePosterior: {...profile, mean: 2500}, currentTDEE: {...profile, mean: 2450}
    }
  };
  configure(dashboardData, days);
  const context = vm.createContext({ console, window: { dashboardData, matchMedia: () => ({matches: false}) },
    localStorage: { getItem: () => null }, document: { getElementById: () => null } });
  const run = source => vm.runInContext(source, context);
  run(core);
  run('rangeStartIdx = 21; rangeEndIdx = 27;');
  return run;
}

test('a morning macro snapshot stays partial after midnight until nutrition sync advances', () => {
  function snapshot(cutoff) {
    return fixture((feed, days) => {
      feed.macrosCompleteThrough = cutoff;
      days.at(-1).calories = 160;
    });
  }
  const early = snapshot('2025-08-27');
  assert.equal(early('allDates.at(-1)'), '2025-08-27');
  assert.equal(early('dashboardFreshnessStatuses()[0].latestDate'), '2025-08-27');
  assert.equal(early('weeklyReviewPeriods(allDays).lastDays[0].date'), '2025-08-21');
  assert.equal(early('macroByDate["2025-08-28"]'), undefined);
  const planning = read('weekly-planning-ui.js');
  early(planning.slice(planning.indexOf('function planningDays('), planning.indexOf('function currentPlanningModel(')));
  early('const planningToday = () => "2025-08-28"');
  assert.equal(early('planningDays("2025-08-28").at(-1).calories'), 160);
  const later = snapshot('2025-08-28');
  assert.equal(later('weeklyReviewPeriods(allDays).lastDays.at(-1).calories'), 160);
});

test('below maintenance compares food and alcohol to the last valid Bayesian estimate', () => {
  const run = fixture((feed, days) => {
    feed.macrosCompleteThrough = '2025-08-28';
    feed.bayesian.currentTDEE.date = '2025-08-27';
    feed.bayesian.tdeeTimeline.at(-1).date = '2025-08-27';
    days[23].calories = 2400; // Plus one whiskey exceeds maintenance.
    days[24].calories = 2450; // Exactly at maintenance counts.
  });
  const result = run('intakeMaintenanceComparison(getFilteredDays())');
  assert.equal(result.maintenance, 2450);
  assert.equal(result.date, '2025-08-27');
  assert.equal(result.count, 6);
  assert.equal(result.source, 'Bayesian');
  assert.equal(run('intakeMaintenanceComparison(allDays.slice(14, 21)).maintenance'), 2300);
  assert.equal(run('intakeMaintenanceComparison(allDays.slice(0, 7))'), null);
  assert.equal(run('intakeMaintenanceComparison([])'), null);
});

test('an unavailable model never turns the selected week into its own threshold', () => {
  const run = fixture();
  run('window.dashboardData.bayesian.currentTDEE.mean = NaN');
  assert.equal(run('intakeMaintenanceComparison(getFilteredDays()).maintenance'), 2400);
  run('window.dashboardData.bayesian.tdeeTimeline.at(-1).nObs = 2');
  assert.equal(run('intakeMaintenanceComparison(getFilteredDays()).maintenance'), 2300);
  run('window.dashboardData.bayesian = null');
  assert.equal(run('intakeMaintenanceComparison(getFilteredDays())'), null);
});

test('short selections use the rolling estimate trained through their own end date', () => {
  const run = fixture();
  const balance = run('energyBalanceSummary(getFilteredDays())');
  assert.equal(balance.tdeeSource, 'bayesian_timeline');
  assert.equal(balance.maintenance, 2400);
  assert.equal(balance.totalDeficit, 7 * (2400 - 1756) - 110);
  assert.equal(run('energyBalanceSummary(allDays.slice(14, 21)).maintenance'), 2300);
  assert.equal(run('workingTDEEProfile(allDays).maintenance'), 2450);
});

test('the waterfall, its heading and the summary use the same energy model', () => {
  const run = fixture();
  run(`
    const heading = {};
    document.getElementById = id => id === 'waterfallTitle' ? heading : null;
    const isCompactMobileViewport = () => false;
    const vacationHighlightConfig = () => ({});
    const axis = () => ({title:{}, ticks:{}});
    const allCharts = {waterfallChart: {data:{datasets:[{},{}]}, update() {},
      options:{plugins:{legend:{}, tooltip:{callbacks:{}}}, scales:{x:axis(), y:axis(), y2:axis()}}}};
  `);
  run(interactions.slice(interactions.indexOf('function updateWaterfallChart('),
    interactions.indexOf('function updateMacroChart(')));
  for (const days of ['getFilteredDays()', 'allDays', 'allDays.slice(14, 21)']) {
    run('updateWaterfallChart(' + days + ')');
    const balance = run('energyBalanceSummary(' + days + ')');
    assert.equal(run('allCharts.waterfallChart.data.datasets[0].data.at(-1)'), balance.totalDeficit);
    assert.ok(run('heading.textContent').includes(run('energyLabel(' + balance.maintenance + ')')));
  }
});

test('7D retrieves the previous seven logged days outside the selection', () => {
  const run = fixture();
  const report = run('generateWeeklyReport()');
  assert.equal(report.lastDays.length, 7);
  assert.equal(report.prevWeek.length, 7);
  assert.equal(report.prevWeek.at(-1).date, '2025-08-21');
  assert.equal(report.previousSummary.avgCalories, 1700);
  assert.equal(report.previousSummary.avgSleepPerf, 60);
  assert.equal(report.previousSummary.proteinHitRate, 0);
  assert.match(report.text, /56 kcal vs prior 7/);
  assert.match(run('generateWeeklyMarkdown()'), /100% vs 0%/);
  assert.equal(run('rangeStartIdx = 14; generateWeeklyReport().previousSummary.avgCalories'), 1700);
});

test('missing nights do not pull earlier sleep data into either week', () => {
  const run = fixture();
  run('sleepData.splice(21, 7); sleepData.splice(14, 1); rangeStartIdx = 0');
  const report = run('generateWeeklyReport()');
  assert.equal(report.lastSleep.length, 0);
  assert.equal(report.prevSleep.length, 6);
  assert.equal(report.avgSleepPerf, null);
  assert.match(run('generateWeeklyMarkdown()'), /Sleep: No data/);
});

test('a partial or absent prior week never becomes a zero-valued comparison', () => {
  const run = fixture();
  for (const start of [0, 3]) {
    run('rangeStartIdx = ' + start + '; rangeEndIdx = rangeStartIdx + 6');
    const report = run('generateWeeklyReport()');
    assert.equal(report.previousSummary, null);
    assert.doesNotMatch(report.text, /[↑↓]/);
    assert.match(run('generateWeeklyMarkdown()'), /Not enough data for comparison/);
  }
});

test('prior logged days respect the event filter and never overlap the review', () => {
  const run = fixture();
  const report = run("rangeStartIdx = 14; eventFilter = 'lift_days'; generateWeeklyReport()");
  assert.equal(report.prevWeek.length, 7);
  assert.ok(report.prevWeek.every(day => day.lifting === 'Y' && day.date < report.lastDays[0].date));
});

test('Markdown reports signed endpoint change, while loss metrics remain positive for loss', () => {
  const run = fixture();
  assert.match(run('generateWeeklyMarkdown()'), /Weight Change: \+1\.5 lbs/);
  assert.match(run('useMetric = true; generateWeeklyMarkdown()'), /Weight Change: \+0\.7 kg/);
  run('useMetric = false; allDays.at(-1).weight = 148');
  assert.equal(run('actualWeightLoss(getFilteredDays())'), 2);
  assert.match(run('generateWeeklyMarkdown()'), /Weight Change: -2 lbs/);
  run('allDays.at(-1).weight = 150');
  assert.match(run('generateWeeklyMarkdown()'), /Weight Change: 0 lbs/);
  assert.doesNotMatch(run('rangeStartIdx = 27; generateWeeklyMarkdown()'), /Weight Change:/);
});
