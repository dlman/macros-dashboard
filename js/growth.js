// Inputs to the build view are illustrative planning settings, never changes
// to the cut goals. Each review uses four calendar weeks ending at the selected
// cutoff, independent of the event filter or the width of the graph.
const BUILD_START = '2027-01-01';
const BUILD_PLANS = {
  maingain: { offset: 25, low: 0, high: 0.10 },
  lean_bulk: { offset: 100, low: 0.10, high: 0.30 }
};
const BUILD_STORAGE = 'macros_dashboard_build_v1';

function validBuildPlan(plan) {
  return plan && [plan.low, plan.high, plan.offset].every(Number.isFinite) &&
    plan.low >= 0 && plan.low <= plan.high && plan.high <= 2 &&
    plan.offset >= 0 && plan.offset <= 300;
}

function readBuildState() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(BUILD_STORAGE)); } catch {}
  return {
    plan: validBuildPlan(saved?.plan) ? saved.plan : { ...BUILD_PLANS.maingain },
    checks: Array.isArray(saved?.checks) ? saved.checks.filter(item =>
      typeof item?.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(item.date) &&
      [item.waist, item.lift].every(n => n === null || Number.isFinite(n) && n > 0)) : []
  };
}

function buildMean(values, minimum = 1) {
  const valid = values.filter(Number.isFinite);
  return valid.length >= minimum ? valid.reduce((sum, x) => sum + x, 0) / valid.length : null;
}

function buildWeeklyBlocks(history, end, start = BUILD_START) {
  const indexed = new Map(history.map(row => [row.date, row]));
  return Array.from({ length: 4 }, (_, i) => {
    const dates = Array.from({ length: 7 }, (_, j) => addDaysToDate(end, i * 7 + j - 27)).filter(date => date >= start);
    const days = dates.map(date => indexed.get(date)).filter(Boolean);
    const weighed = creatineAdjustedWeightDays(days.filter(day => day.weight > 0));
    const logged = days.filter(day => Number.isFinite(day.calories) && day.calories > 0);
    return {
      logged, days, calendarDays: dates.length,
      weight: buildMean(weighed.map(row => row.weight), 4),
      intake: buildMean(logged.map(effectiveCalories), 6),
      steps: buildMean(dates.map(getActivityStepForDate), 4),
      sleep: buildMean(dates.map(d => sleepByDate[d]?.hours), 4),
      recovery: buildMean(dates.map(d => recoveryByDate[d]?.recovery ?? recoveryScore(sleepByDate[d])), 4),
      excluded: dates.some(date => isVacationDate(date) || isInDietBreak(date))
    };
  });
}

function buildCheckDelta(checks, end, key) {
  const rows = checks.filter(c => c.date <= end && c.date >= addDaysToDate(end, -27) && Number.isFinite(c[key]))
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = rows.at(-1);
  if (!latest || daysBetweenDates(rows[0].date, latest.date) < 14 || daysBetweenDates(latest.date, end) > 7) return null;
  return latest[key] - rows[0][key];
}

function buildCalorieReview(weeks, plan, maintenance, { waist, lift, stale, preview, guard } = {}) {
  const difference = (first, last, key) => [first[key], last[key]].every(Number.isFinite) ? last[key] - first[key] : null;
  const early = difference(weeks[0], weeks[1], 'weight');
  const pace14 = difference(weeks[2], weeks[3], 'weight');
  const span = difference(weeks[0], weeks[3], 'weight');
  const pace28 = span == null ? null : span / 3;
  const steps = difference(weeks[0], weeks[3], 'steps');
  const sleep = difference(weeks[0], weeks[3], 'sleep');
  const recovery = difference(weeks[0], weeks[3], 'recovery');
  const logged = weeks.flatMap(w => w.logged ?? []);
  const completeWeeks = weeks.every(w => w.calendarDays === 7 && Number.isFinite(w.intake));
  const average = completeWeeks ? (logged.length ? avgEffectiveCalories(logged) : buildMean(weeks.map(w => w.intake), 4)) : null;
  const target = maintenance + plan.offset;
  const result = { early, pace14, pace28, target, average, steps, sleep, recovery, waist, lift,
    action: 'Hold', delta: 0, confidence: 'Low' };
  const hold = (reason, confidence = 'Low') => ({ ...result, reason, confidence });
  if (preview) return hold('Preview using your cut logs. Changes are paused until four weeks of build data are available.');
  if (stale) return hold('The latest log is stale or this is a historical range. Review current data before making a change.');
  if (!Number.isFinite(target) || ![average, early, pace14, pace28].every(Number.isFinite))
    return hold('Collect four weeks with at least four weigh-ins and six complete intake days each week.');
  if (weeks.some(w => w.excluded)) return hold('A vacation or diet break overlaps the review. Wait for four comparable weeks.');
  const rates = [early, pace14, pace28];
  const confidence = [waist, lift, steps, sleep, recovery].every(Number.isFinite) ? 'Moderate' : 'Low';
  const below = rates.every(rate => rate < plan.low);
  const above = rates.every(rate => rate > plan.high);
  if (!below && !above) return hold(rates.every(x => x >= plan.low && x <= plan.high)
    ? 'Both halves of the month are within your target pace.' : 'The two 14-day trends and the monthly trend do not agree on a change.', confidence);
  if (Math.abs(average - target) > 100 || Math.abs(weeks.at(-1).intake - target) > 100)
    return hold('Intake is outside your planned range. Compare the plan with your actual food and drinks before moving the target.');
  if (Math.abs(steps) >= 2500 || sleep <= -1 || recovery <= -15)
    return hold('Activity, sleep or recovery shifted materially. Recheck after a more comparable week.');
  if (below && (guard || waist >= 0.5 || lift > 0 && pace28 >= 0))
    return hold(guard || waist >= 0.5 ? 'Check the waist or DXA change before increasing intake.'
      : 'Your reference lift improved while weight was steady. Recheck next week.', 'Moderate');
  const delta = below ? Math.min(50, 300 - plan.offset) : -Math.min(50, plan.offset);
  if (!delta) return hold('Your plan is at the edge of the build range. Recheck the maintenance estimate and target pace.');
  return { ...result, action: below ? 'Increase' : 'Decrease', delta,
    confidence,
    reason: `Both 14-day windows and the 28-day trend are ${below ? 'below' : 'above'} your target pace while intake is near plan. Review again in a week.` };
}

// Keep scale, creatine water and modeled tissue changes in separate ledgers.
// The two outer cases change the split and allow an illustrative exchange
// between fat and lean at stable weight. Neither is a confidence interval.
function compositionCases(current, projected, dayCount, waterDelta) {
  const tissue = projected.weight - current.weight - waterDelta;
  const exchange = Math.abs(tissue) * (tissue >= 0 ? 0.20 : 0.10) + 0.25 * dayCount / 30;
  return ['Conservative', 'Central', 'Optimistic'].map((label, index) => {
    const fat = Math.max(0, Math.min(projected.weight - projected.bone, projected.fat + (1 - index) * exchange));
    const lean = projected.weight - projected.bone - fat;
    return { label, fat, lean, fatChange: fat - current.fat, leanChange: lean - current.lean - waterDelta,
      bodyFatPct: 100 * fat / projected.weight };
  });
}

function buildWeightOutlook(point, intake, profile, days) {
  if (!point || !Number.isFinite(intake) || !Number.isFinite(profile.maintenance)) return [];
  const current = scenarioProjectedBodyComp(point.weight, days, point.date).cutState;
  return [30, 60, 90].map(horizon => {
    const date = addDaysToDate(point.date, horizon);
    const water = creatineScaleDeltaFromAnchor(point.date, date);
    const weightAt = maintenance => point.weight + water + (intake - maintenance) * horizon / 3500;
    const weight = weightAt(profile.maintenance);
    const projected = scenarioProjectedBodyComp(weight, days, date).cutState;
    return { horizon, date, weight, low: weightAt(profile.rangeHigh ?? profile.maintenance + 150),
      high: weightAt(profile.rangeLow ?? profile.maintenance - 150), water,
      cases: compositionCases(current, projected, horizon, water) };
  });
}

function buildOverviewData(selected, state) {
  selected = getAnalyticsDays(selected);
  const end = selected.at(-1)?.date;
  if (!end) return null;
  const history = planningHistory(selected);
  const preview = end < BUILD_START;
  const start = preview ? history[0]?.date : BUILD_START;
  const weeks = buildWeeklyBlocks(history, end, start);
  const profile = workingTDEEProfile(history);
  const point = history.some(d => d.weight > 0) || currentBodyCompScan(history) ? scenarioStartingPoint(history) : null;
  const composition = point && scenarioProjectedBodyComp(point.weight, history, point.date).cutState;
  const scans = DXA_SCANS.filter(scan => scan.date >= BUILD_BASELINE_DATE && scan.date <= point?.date);
  const baseline = scans[0], latest = scans.at(-1);
  const water = baseline ? creatineScaleDeltaFromAnchor(baseline.date, point.date) : null;
  // A morning weigh-in precedes that day's logged meals. Keep the separate
  // glycogen estimate contextual rather than deducting water a second time.
  const waterAt = date => glycogenByDate[prevDay(date)]?.waterG;
  const glycogenWater = baseline && [waterAt(point.date), waterAt(baseline.date)].every(Number.isFinite)
    ? (waterAt(point.date) - waterAt(baseline.date)) / 453.592 : null;
  const guard = !!baseline && latest.bodyFatPct - baseline.bodyFatPct >= 1;
  const review = buildCalorieReview(weeks, state.plan, profile.maintenance, {
    preview, guard, stale: daysBetweenDates(end, analyticsCutoffDate()) > 2 || end !== getAnalyticsDays().at(-1)?.date,
    waist: buildCheckDelta(state.checks, end, 'waist'), lift: buildCheckDelta(state.checks, end, 'lift')
  });
  const recent = weeks.at(-1).logged;
  const hits = recent.filter(day => Math.abs(effectiveCalories(day) - review.target) <= 100).length;
  const range = selected.filter(day => day.date >= start && day.calories > 0);
  return { end, preview, profile, point, composition, baseline, latest, guard, water, glycogenWater, review, weeks,
    hits, recent, range, balance: range.length ? energyBalanceSummary(range) : null,
    outlook: buildWeightOutlook(point, review.target, profile, history) };
}
