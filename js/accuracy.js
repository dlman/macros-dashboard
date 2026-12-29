// Forecasts are issued on this device. Never run a newer model to reconstruct
// an old prediction, even when the TDEE timeline or DXA calibration changes.
const FORECAST_STORAGE = 'macros_dashboard_forecasts_v1';
const WEIGHT_HORIZONS = [30, 60, 90];
let forecastStorageError = false;

function validForecast(f) {
  const dateOK = date => typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  return ['recent', 'build', 'scenario'].includes(f?.kind) && dateOK(f.issued) && dateOK(f.origin) &&
    f.origin <= f.issued && [f.intake, f.home, f.start].every(Number.isFinite) &&
    Array.isArray(f.daily) && f.daily.length > 0 && f.daily.length <= 168 &&
    f.daily.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite)) &&
    Array.isArray(f.weights) && f.weights.length && f.weights.every(w =>
      Number.isInteger(w?.horizon) && w.horizon > 0 && w.horizon <= f.daily.length &&
      [w.weight, w.low, w.high].every(Number.isFinite));
}

function readForecasts() {
  const entries = JSON.parse(localStorage.getItem(FORECAST_STORAGE) || '[]');
  if (!Array.isArray(entries) || !entries.every(validForecast)) throw new Error('Invalid forecast history');
  return entries;
}

function forecastWeek(days, end) {
  const start = addDaysToDate(end, -6);
  return days.filter(d => d.date >= start && d.date <= end);
}

function forecastMeanWeight(days, end) {
  return buildMean(forecastWeek(days, end).filter(d => d.weight > 0).map(d => d.weight), 4);
}

function makeForecast(kind, days, intake, horizon, issued = localDateISO()) {
  const complete = getAnalyticsDays();
  const end = complete.at(-1)?.date;
  if (!end || days.at(-1)?.date !== end || daysBetweenDates(end, issued) > 3)
    return { error: 'Use the latest range with a completed log from the last 3 days.' };
  const week = forecastWeek(complete, end).filter(d => d.calories > 0);
  if (kind === 'recent') {
    if (week.length < 5) return { error: 'Waiting for 5 intake logs in the past week.' };
    intake = avgEffectiveCalories(week);
  }
  const point = scenarioStartingPoint(days);
  const home = point && forecastMeanWeight(complete, point.date);
  if (home == null || daysBetweenDates(point.date, issued) > 3)
    return { error: 'Needs a recent weigh-in and 4 readings in its trailing week.' };
  const profile = workingTDEEProfile(planningHistory(days));
  if (!(profile.maintenance > 0 && intake > 0 && Number.isFinite(intake)) ||
      (profile.source === 'endpoint' && profile.sampleSize < 2))
    return { error: 'Waiting for a usable intake and maintenance estimate.' };
  const horizons = kind === 'scenario' ? [horizon] : WEIGHT_HORIZONS;
  if (!horizons.every(n => Number.isInteger(n) && n >= 7 && n <= 168))
    return { error: 'Choose a forecast between 1 and 24 weeks.' };
  // Freeze a small [body fat %, lean lb] pair for each possible scan day.
  // Weekly snapshots should still match a scan taken between weight checkpoints.
  const weights = [], daily = [];
  for (let n = 1; n <= horizons.at(-1); n++) {
    const prediction = weightForecastAt(point, intake, profile, n);
    const { date, weight, low, high } = prediction;
    if (horizons.includes(n)) weights.push({ horizon: n, weight, low, high });
    const comp = scenarioProjectedBodyComp(weight, days, date);
    const state = comp.primaryState === 'fed' && kind === 'scenario' ? comp.fedState : comp.cutState;
    daily.push([+state.bodyFatPct.toFixed(4), +state.lean.toFixed(4)]);
  }
  const entry = { kind, issued, origin: point.date, intake, home, start: point.weight, weights, daily };
  return validForecast(entry) ? { entry } : { error: 'Forecast unavailable for these inputs.' };
}

function saveForecast(kind, days, intake, horizon) {
  const issued = localDateISO();
  try {
    const entries = readForecasts();
    if (kind === 'recent' && entries.some(f => f.kind === kind &&
        WeeklyPlanning.weekStart(f.issued) === WeeklyPlanning.weekStart(issued))) return { duplicate: true };
    const { entry, error } = makeForecast(kind, days, intake, horizon, issued);
    if (error) return { error };
    if (entries.some(f => f.kind === kind && f.origin === entry.origin && f.intake === entry.intake &&
        f.daily.length === entry.daily.length && f.weights[0].weight === entry.weights[0].weight &&
        JSON.stringify(f.daily) === JSON.stringify(entry.daily))) return { duplicate: true };
    localStorage.setItem(FORECAST_STORAGE, JSON.stringify([...entries, entry]));
    forecastStorageError = false;
    return { entry };
  } catch {
    forecastStorageError = true;
    return { error: 'Could not save in this browser. Check local storage.' };
  }
}

// Express both sides on the home scale. Preserve the forecast's change from
// its original DXA-adjusted baseline, without using any later scan offsets.
function weightChecks(entries, horizon, days = getAnalyticsDays()) {
  const end = days.at(-1)?.date;
  return entries.flatMap(f => {
    const w = f.weights.find(w => w.horizon === horizon);
    if (!w) return [];
    const date = addDaysToDate(f.origin, horizon);
    if (date <= f.issued) return [];
    const pending = !end || date > end;
    const actual = pending ? null : forecastMeanWeight(days, date);
    const offset = f.home - f.start;
    const expected = w.weight + offset, low = w.low + offset, high = w.high + offset;
    const logs = days.filter(d => d.date >= f.origin && d.date < date && d.calories > 0);
    return [{ date, issued: f.issued, intake: f.intake, pending, actual, expected, low, high,
      intakeDelta: !pending && logs.length >= horizon * .8 ? avgEffectiveCalories(logs) - f.intake : null,
      error: actual == null ? null : expected - actual,
      inside: actual == null ? null : actual >= low && actual <= high }];
  }).reverse();
}

function scanChecks(entries, scans = DXA_SCANS) {
  // One observation per report and source, using the last eligible issue.
  return scans.flatMap(scan => {
    const match = entries.findLast(f => f.issued < scan.date && scan.date <= addDaysToDate(f.origin, f.daily.length));
    if (!match) return [];
    const [fat, lean] = match.daily[daysBetweenDates(match.origin, scan.date) - 1];
    const actualLean = scan.reportedLeanMass ?? scan.leanMass;
    return [{ date: scan.date, issued: match.issued, intake: match.intake, fat, lean,
      actualFat: scan.bodyFatPct, actualLean, fatError: fat - scan.bodyFatPct, leanError: lean - actualLean }];
  }).reverse();
}

function archivedScanChecks() {
  return DXA_SCANS.flatMap(scan => {
    const saved = DXA_FORECAST_HISTORY[scan.date];
    return saved ? [{ date: scan.date, issued: saved.asOf, fat: saved.predicted,
      actualFat: scan.bodyFatPct, fatError: saved.predicted - scan.bodyFatPct }] : [];
  }).reverse();
}

function forecastErrors(rows, field) {
  const errors = rows.map(r => r[field]).filter(Number.isFinite);
  return { n: errors.length, mae: buildMean(errors.map(Math.abs)), bias: buildMean(errors) };
}

let recentForecastStatus;

function addForecastButton(root, kind, days, intake, horizon) {
  root.innerHTML = `<button type="button" class="hdr-btn">${kind === 'scenario' ? 'Track scenario' : 'Track Build plan'}</button>
    <span role="status">Compare with later weigh-ins and scans under Progress.</span>`;
  const button = root.querySelector('button');
  button.onclick = () => {
    const result = saveForecast(kind, days, intake, horizon);
    root.querySelector('span').textContent = result.error ||
      `${result.duplicate ? 'Already saved' : 'Saved'} in this browser · Progress → Forecast accuracy`;
    if (result.error) return;
    button.disabled = true;
    document.getElementById('forecastSource').value = kind;
    setForecastHorizons(kind, horizon);
  };
}

function setForecastHorizons(kind, selected) {
  const control = document.getElementById('forecastHorizon');
  let horizons = WEIGHT_HORIZONS;
  if (kind === 'scenario') {
    try {
      horizons = [...new Set(readForecasts().filter(f => f.kind === kind).map(f => f.daily.length))].sort((a,b) => a-b);
    } catch { horizons = []; }
  }
  control.hidden = !horizons.length;
  control.innerHTML = horizons.map(n => `<option value="${n}">${n} days</option>`).join('');
  if (horizons.includes(selected)) control.value = selected;
}

function bindForecastAccuracy() {
  recentForecastStatus = saveForecast('recent', getAnalyticsDays());
  const source = document.getElementById('forecastSource');
  setForecastHorizons(source.value);
  source.onchange = () => {
    setForecastHorizons(source.value);
    renderForecastAccuracy();
  };
  document.getElementById('forecastHorizon').onchange = renderForecastAccuracy;
}

function accuracyTable(label, columns, rows) {
  return `<div class="forecast-scroll" tabindex="0" role="region" aria-label="${label}">
    <table><thead><tr>${columns.map(col => `<th scope="col">${col}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map((cell, i) => `<td data-label="${columns[i]}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function renderForecastAccuracy() {
  const kind = document.getElementById('forecastSource').value;
  const horizon = Number(document.getElementById('forecastHorizon').value);
  let entries = [];
  try {
    entries = readForecasts().filter(f => f.kind === kind && (kind !== 'scenario' || f.daily.length === horizon));
  } catch { forecastStorageError = true; }
  const weights = weightChecks(entries, horizon);
  const scans = scanChecks(entries);
  const scale = forecastErrors(weights, 'error');
  const fat = forecastErrors(scans, 'fatError');
  const lean = forecastErrors(scans, 'leanError');
  const archive = archivedScanChecks();
  const original = forecastErrors(archive, 'fatError');
  const points = n => `${n > 0 ? '+' : ''}${n.toFixed(2)} pp`;
  const pct = n => `${n.toFixed(2)}%`;
  const countText = stats => `${stats.n} check${stats.n === 1 ? '' : 's'}`;
  const rangeHits = weights.filter(w => w.inside).length;
  const description = {
    recent: 'On the first eligible visit each week, the dashboard projects your last 7 days of intake including drinks.',
    build: 'Save a forecast from Weight at planned intake in the Build overview.',
    scenario: 'Use Track scenario in the Scenario Planner to save a fixed-duration projection.'
  }[kind];
  const weightTable = weights.length ? accuracyTable('Weight forecasts',
    ['Saved', 'Due', 'Plan / day', 'Actual intake vs plan', 'Home forecast', '7-day mean', 'Weight error', 'In range'],
    weights.map(w => [buildDate(w.issued), buildDate(w.date), energyLabel(w.intake),
      w.intakeDelta == null ? '—' : buildBalance(Math.round(w.intakeDelta)),
      `${weightLabel(w.expected, 2)}<small>${weightValue(w.low)}–${weightLabel(w.high)}</small>`,
      w.pending ? 'Pending' : w.actual == null ? 'Too few readings' : weightLabel(w.actual, 2),
      formatSignedWeight(w.error, 2), w.inside == null ? '—' : w.inside ? 'Yes' : 'No'])) : '';
  const scanTable = (rows, archived = false) => accuracyTable('DXA forecast comparisons',
    ['Saved', 'DXA date', 'Body fat forecast', 'Measured body fat', 'Body fat error', ...(archived ? [] : ['Lean forecast', 'Measured lean', 'Lean error'])],
    rows.map(r => [buildDate(r.issued), buildDate(r.date), pct(r.fat), pct(r.actualFat), points(r.fatError),
      ...(archived ? [] : [weightLabel(r.lean), weightLabel(r.actualLean), formatSignedWeight(r.leanError, 2)])]));
  const status = forecastStorageError ? 'Forecast storage unavailable. Check this browser’s local storage.'
    : kind === 'recent' && recentForecastStatus?.error ? recentForecastStatus.error : '';
  document.getElementById('forecastResults').innerHTML = `
    <p>${description} Forecasts stay in this browser and cover all dates. ${status}</p>
    ${entries.length ? `<div class="build-four">
      ${buildStat('Weight · mean absolute error', scale.n ? weightLabel(scale.mae, 2) : 'Pending',
        scale.n ? `${countText(scale)} · bias ${formatSignedWeight(scale.bias, 2)}` : `${weights.filter(w => w.pending).length} pending · 4 weigh-ins needed per week`)}
      ${buildStat('Weight in forecast range', scale.n ? `${Math.round(100 * rangeHits / scale.n)}%` : '—',
        scale.n ? `${rangeHits} of ${scale.n} measured outcomes` : 'No measured outcomes yet')}
      ${buildStat('Body fat · mean absolute error', fat.n ? `${fat.mae.toFixed(2)} pp` : 'Pending',
        fat.n ? `${countText(fat)} · bias ${points(fat.bias)}` : 'Waiting for a later DXA')}
      ${buildStat('Lean mass · mean absolute error', lean.n ? weightLabel(lean.mae, 2) : 'Pending',
        lean.n ? `${countText(lean)} · bias ${formatSignedWeight(lean.bias, 2)}` : 'DXA lean mass, excluding bone')}
    </div>
    <p>Positive errors mean the forecast was high. Bias is the average signed error. Body fat differences are in percentage points (pp).</p>
    ${weightTable}
    <p>Home forecasts apply the predicted change to your starting 7-day scale average. Intake differences appear with at least 80% of days logged.</p>
    ${scans.length ? `<h4>DXA comparisons</h4>${scanTable(scans)}` : ''}
    <p>Each DXA checks the latest prior forecast covering the scan date. ${kind === 'scenario' ? 'Only scenarios of the selected duration are included.' : 'Changing the weight horizon leaves DXA checks unchanged.'}</p>`
    : '<p>No forecasts saved for this selection yet.</p>'}
    ${original.n ? `<details><summary>Archived cut forecasts · ${original.n} scans · ${original.mae.toFixed(2)} pp mean absolute error</summary>
      <p>These original pre-scan estimates had a bias of ${points(original.bias)}. They are separate from the forecasts above.</p>
      ${scanTable(archive, true)}</details>` : ''}`;
}
