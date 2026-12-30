// Only this view changes with the picker. A preview never changes the
// calendar shading, synced history, nutrition targets or cut deadline.
let overviewChoice = 'auto';
const buildEl = id => document.getElementById(id);
const buildDate = date => `${formatShortDate(date)}, ${date.slice(0, 4)}`;
const buildBalance = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${energyLabel(Math.abs(value))}`;
const buildStat = (name, value, hint) => `<div class="build-stat"><span>${name}</span><strong>${value}</strong><small>${hint}</small></div>`;

function syncOverviewView() {
  const end = getRangeDays().at(-1)?.date;
  const phase = overviewChoice === 'auto' ? overviewPhase(end) : overviewChoice;
  const maintaining = phase === 'maintenance';
  for (const id of ['cutSidebar', 'bodyFatMilestoneStrip', 'yearEndRunway', 'overviewSummarySection',
      'forecastStrip', 'cutInsightStrip', 'stickySummary']) buildEl(id).hidden = phase !== 'cut';
  buildEl('buildSidebar').hidden = phase === 'cut';
  buildEl('buildOverview').hidden = phase !== 'build';
  document.querySelectorAll('[data-overview]').forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.overview === overviewChoice)));
  buildEl('overviewScope').textContent = {
    maintenance: 'Maintenance · Dec 29–31, 2026',
    build: end < BUILD_START ? 'Build preview · starts Jan 1, 2027' : 'Building · review through ' + buildDate(end),
    cut: 'Cut history · ended Dec 29, 2026'
  }[phase];
  renderTabChrome();
  if (phase !== 'cut') {
    buildEl('tabChromeSub').textContent = maintaining
      ? 'The cut ended Dec 29. Maintenance runs through the Dec 31 DXA, followed by Build on Jan 1.'
      : 'Track your pace, calorie target and changes since your baseline scan.';
    const summary = buildEl('tabJumpRow').querySelector('[data-jump-target="#overviewSummarySection"]');
    if (summary) {
      summary.dataset.jumpTarget = maintaining ? '#buildSidebar' : '#buildOverview';
      summary.textContent = maintaining ? 'Maintenance' : 'Build progress';
    }
  }
  return phase;
}

function renderMaintenanceOverview(filteredDays) {
  const today = localDateISO();
  const completed = getAnalyticsDays();
  const latest = completed.at(-1)?.date;
  const end = getRangeDays().at(-1)?.date;
  const current = end === latest && phaseOn(today) === 'maintenance';
  const targetDate = current ? today : phaseOn(end) === 'maintenance' ? end : MAINTENANCE_START;
  const target = buildMaintenanceOn(targetDate);
  const logs = completed.filter(d => phaseOn(d.date) === 'maintenance' && d.calories > 0);
  const score = calorieAdherence(logs);
  const scan = DXA_SCANS.find(s => s.date === BUILD_BASELINE_DATE);
  const plan = buildPlanOn(BUILD_START);
  renderHeroWeightChart(filteredDays, current);
  buildEl('heroTitle').textContent = 'Maintenance';
  buildEl('heroSubtitle').textContent = 'The cut ended Dec 29. The plan is to eat at maintenance through the Dec 31 DXA and start Build on Jan 1.';
  buildEl('buildSidebar').innerHTML = `
    <article class="build-card maintenance-card">
      <div class="build-head"><span class="eyebrow">Estimated maintenance</span><span class="build-tag">${formatShortDate(targetDate)}</span></div>
      <h3>${target == null ? 'Estimate pending' : energyLabel(target) + '/day'}</h3>
      <p>${target == null ? 'Waiting for more weigh-ins.' : `${energyValue(target - BUILD_TOLERANCE).toLocaleString()}–${energyLabel(target + BUILD_TOLERANCE)} including drinks. No planned deficit or surplus.`}</p>
      <div class="build-pair">
        ${buildStat('Average intake', logs.length ? energyLabel(avgEffectiveCalories(logs)) : '—', 'Maintenance days only')}
        ${buildStat('In range', score.total ? `${score.count}/${score.total} days` : 'Pending', 'Completed logs only')}
      </div>
      <p>${logs.length ? `Maintenance logs through ${formatShortDate(logs.at(-1).date)}.`
        : latest ? `Food logs complete through ${formatShortDate(latest)}. Waiting for the first maintenance log.` : 'Waiting for completed logs.'}</p>
    </article>
    <article class="build-card">
      <div class="build-head"><span class="eyebrow">DXA baseline</span><span class="build-tag">${scan ? 'Recorded' : today > BUILD_BASELINE_DATE ? 'Report pending' : 'Scheduled'}</span></div>
      <h3>${buildDate(BUILD_BASELINE_DATE)}</h3>
      <p>${scan ? `${scan.bodyFatPct.toFixed(1)}% body fat · ${weightLabel(scan.leanMass)} lean mass`
        : 'Enter the report under Plan &amp; check-ins to set the baseline for Build.'}</p>
    </article>
    <article class="build-card">
      <div class="build-head"><span class="eyebrow">Build plan</span><span class="build-tag">${buildDate(BUILD_START)}</span></div>
      <h3>${buildBalance(plan.offset)}/day</h3>
      <p>${plan.offset ? 'Planned surplus above estimated maintenance.' : 'The saved plan stays at estimated maintenance.'} Applies from Jan 1.</p>
    </article>`;
}

function gainModelNote(anchor, history) {
  const count = GAIN_CALIBRATIONS.get(anchor.date)?.count || 0;
  const split = bodyCompModelSharesForAnchor(history, anchor).gainFatFreeShare;
  return `${Math.round(split * 100)}% of gain after creatine water is assigned to fat-free mass. ${count
    ? `Adjusted using ${count} comparable DXA gain interval${count === 1 ? '' : 's'}.`
    : 'Illustrative split from lifting frequency and protein consistency. No comparable DXA gain interval yet.'}`;
}

function buildCasesTable(cases) {
  return `<table class="build-cases">
    <thead><tr><th scope="col">Case</th><th scope="col">Lean Δ</th><th scope="col">Fat Δ</th><th scope="col">Body fat</th></tr></thead>
    <tbody>${cases.map(row => `<tr><th scope="row">${row.label}</th><td>${formatSignedWeight(row.leanChange, 2)}</td>
      <td>${formatSignedWeight(row.fatChange, 2)}</td><td>${row.bodyFatPct.toFixed(1)}%</td></tr>`).join('')}</tbody>
  </table>`;
}

function buildCasesNote(water) {
  return `Lean change excludes ${formatSignedWeight(water, 2)} of modeled creatine water. Other fluid changes are unresolved. The outer cases vary the lean share by 20 percentage points on gains or 10 on losses and allow ±${weightLabel(0.25, 2)} of lean-for-fat exchange per 30 days, even at stable weight. These are illustrative cases, not measured muscle gain.`;
}

function renderBuildOverview(filteredDays) {
  const data = buildOverviewData(getRangeDays(), buildState);
  renderHeroWeightChart(filteredDays);
  if (!data) {
    buildEl('heroTitle').textContent = 'Waiting for logs';
    buildEl('heroSubtitle').textContent = '';
    buildEl('buildSidebar').replaceChildren();
    buildEl('buildOverview').replaceChildren();
    return;
  }
  const { profile, point, composition, preview, baseline, latest, water, glycogenWater, guard, weeks, recent, adherence, plan, range, balance, review, outlook } = data;
  const { target, action, reason, confidence, delta, pace14, pace28, waist, lift } = review;
  const paceLabel = `${weightValue(plan.low, 2)}–${weightLabel(plan.high, 2)}/week`;
  const recentDays = weeks.at(-1).days;
  const protein = recentDays.filter(hitProteinFloor).length;
  const fmtPace = value => value == null ? '—' : formatSignedWeight(value, 2) + '/wk';
  const fmtDiff = (value, unit, digits = 0) => value == null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(digits)} ${unit}`;
  const fmtAverage = (value, unit) => value == null ? '—' : `${value.toFixed(1)}${unit}`;
  const tdeeRange = Number.isFinite(profile.rangeLow) && Number.isFinite(profile.rangeHigh)
    ? `${energyValue(profile.rangeLow).toLocaleString()}–${energyLabel(profile.rangeHigh)}` : 'Range unavailable';
  buildEl('heroTitle').textContent = 'Weight & training';
  buildEl('heroSubtitle').textContent = `Target gain of ${paceLabel}. ${preview
    ? 'The build review begins with January logs.' : 'The weekly review uses all completed days, independent of chart filters.'}`;
  buildEl('buildSidebar').innerHTML = `
    <article class="build-card build-review">
      <div class="build-head"><span class="eyebrow">Weekly calorie review</span><span class="build-tag">${confidence} confidence</span></div>
      <h3>${action}${delta ? ' ' + buildBalance(delta) + '/day' : ''}</h3>
      <p>${reason}${delta ? ` Try ${energyLabel(target + delta)}/day. Your saved target stays unchanged.` : ''}</p>
      <div class="build-pair">${buildStat('14-day pace', fmtPace(pace14), 'Latest two weeks')}
        ${buildStat('28-day pace', fmtPace(pace28), 'First vs last week')}</div>
    </article>
    <article class="build-card">
      <div class="build-head"><span class="eyebrow">Daily target · food + drinks</span><span class="build-tag">${buildBalance(plan.offset)}</span></div>
      <h3>${energyLabel(target)}</h3>
      <p>${energyValue(target - BUILD_TOLERANCE).toLocaleString()}–${energyLabel(target + BUILD_TOLERANCE)} per day including alcohol</p>
      <div class="build-pair">${buildStat('In range', adherence.total ? `${adherence.count}/${adherence.total} days` : '—', preview ? 'Preview at planned intake' : 'Dated targets · last 7 days')}
        ${buildStat('Actual intake', recent.length ? energyLabel(avgEffectiveCalories(recent)) : '—', '7-day average')}</div>
    </article>
    <article class="build-card">
      <span class="eyebrow">${profile.source.startsWith('bayesian') ? 'Bayesian maintenance' : 'Estimated maintenance'}</span>
      <h3>${energyLabel(profile.maintenance)}</h3>
      <p>${tdeeRange} · ${profile.source.startsWith('bayesian') ? 'Bayesian range' : 'Trend estimate'}</p>
    </article>`;

  const latestWeek = weeks.at(-1);
  const measuredChange = latest && latest !== baseline ? latest.leanMass - baseline.leanMass : null;
  const estimatedChange = baseline ? composition.lean - baseline.leanMass - water : null;
  const onScan = point?.date === latest?.date;
  const guardLabel = preview ? 'Preview' : guard || waist >= 0.5 || pace28 > plan.high ? 'Review trend'
    : pace28 == null || waist == null || measuredChange == null ? 'Partial data' : 'Within limits';
  const anchor = composition && bodyCompAnchorForDate(composition.anchorDate);
  buildEl('buildOverview').innerHTML = `
    <section class="build-card">
      <div class="build-head"><h3>Muscle-building progress</h3><span class="build-tag">${baseline ? 'Baseline · ' + buildDate(baseline.date) : 'Baseline pending'}</span></div>
      <p>${baseline ? `Starting DXA · ${weightLabel(baseline.leanMass)} lean at ${baseline.bodyFatPct.toFixed(1)}% body fat.`
        : 'Add the December 31 DXA or your first later scan in Plan & check-ins. Earlier scans inform estimates only.'}</p>
      <div class="build-four">
        ${buildStat('Measured lean', latest ? weightLabel(latest.leanMass) : '—',
          measuredChange == null ? 'Two build scans needed for change' : formatSignedWeight(measuredChange) + ' since baseline')}
        ${buildStat('Lean Δ since baseline', formatSignedWeight(estimatedChange),
          `${onScan ? 'DXA' : 'Estimate'} · excludes modeled creatine water`)}
        ${buildStat('Creatine water Δ', formatSignedWeight(water, 2), glycogenWater == null ? 'Modeled since baseline'
          : `Glycogen-bound water ${formatSignedWeight(glycogenWater, 2)} · context only`)}
        ${buildStat(onScan ? 'DXA body fat' : 'Estimated body fat', composition ? (onScan ? '' : '~') + composition.bodyFatPct.toFixed(1) + '%' : '—',
          composition && !onScan ? `${composition.bodyFatPctLow.toFixed(1)}–${composition.bodyFatPctHigh.toFixed(1)}% model range` : 'Latest scan')}
      </div>
      <p>${anchor ? gainModelNote(anchor, getAnalyticsDays().filter(d => d.date <= data.end)) : ''} Lean mass includes water. Use repeat scans to assess changes at stable weight.</p>
    </section>
    <div class="build-columns">
      <section class="build-card">
        <div class="build-head"><h3>Guardrails</h3><span class="build-tag">${guardLabel}</span></div>
        <div class="build-pair">
          ${buildStat('Waist Δ', fmtDiff(waist, 'in', 2), 'Last 28 days')}
          ${buildStat('Reference lift Δ', formatSignedWeight(lift), 'Same lift and reps')}
          ${buildStat('Weight gain target', paceLabel, 'Weekly trend')}
          ${buildStat('DXA body fat Δ', measuredChange == null ? '—' : fmtDiff(latest.bodyFatPct - baseline.bodyFatPct, 'pts', 1), 'Since baseline')}
        </div>
        <p>Review above your pace range, at +0.5 in waist or +1 body fat point. Check-ins need at least 14 days between readings.</p>
      </section>
      <section class="build-card">
        <div class="build-head"><h3>Training & recovery</h3><span class="build-tag">Last 7 days</span></div>
        <div class="build-pair">
          ${buildStat('Protein target', recentDays.length ? `${protein}/${recentDays.length} days` : '—', `${proteinGoalForDay(data.end)} g/day currently`)}
          ${buildStat('Lifting', recentDays.length ? `${liftDayCount(recentDays)} days` : '—', latestWeek.steps == null ? 'Step data pending' : `${Math.round(latestWeek.steps).toLocaleString()} activity steps/day`)}
          ${buildStat('Sleep', fmtAverage(latestWeek.sleep, ' h'), fmtDiff(review.sleep, 'h', 1) + ' vs first week')}
          ${buildStat('Recovery', fmtAverage(latestWeek.recovery, '%'), fmtDiff(review.recovery, 'pts') + ' vs first week')}
        </div>
        <p>${review.average == null ? '28-day intake pending' : `28-day intake · ${energyLabel(review.average)}/day`} · ${review.steps == null ? 'Activity comparison pending' : fmtDiff(review.steps, 'activity steps/day') + ' vs first week'}. Missing inputs lower confidence.</p>
      </section>
    </div>
    <section class="build-card">
      <div class="build-head"><h3>Weight at planned intake</h3><span class="build-tag">${energyLabel(target)}/day</span></div>
      <p>${point ? `From ${weightLabel(point.weight)} on ${buildDate(point.date)}. Ranges vary maintenance at fixed intake and use the dashboard’s 3,500 kcal/lb approximation.` : 'Waiting for a weigh-in.'}</p>
      <div class="build-four">
        ${outlook.map(p => buildStat(`${p.horizon} days · ${formatShortDate(p.date)}`, weightLabel(p.weight), `${weightValue(p.low)}–${weightLabel(p.high)}`)).join('')}
        ${buildStat('Cumulative balance', balance ? buildBalance(-balance.totalDeficit) : '—', `${range.length} ${preview ? 'pre-Build' : 'Build'} days in range vs historical maintenance`)}
      </div>
      ${outlook.length ? `<details><summary>90-day composition scenarios</summary>${buildCasesTable(outlook.at(-1).cases)}
        <p>${buildCasesNote(outlook.at(-1).water)}</p></details>` : ''}
      <div class="build-actions forecast-save" id="trackBuild"></div>
    </section>`;
  if (outlook.length) addForecastButton(buildEl('trackBuild'), 'build', planningHistory(getRangeDays()), target);
}

function bindBuildControls() {
  rememberBuildMaintenance();
  const status = buildEl('buildStatus');
  const planForm = buildEl('buildPlanForm');
  const tools = buildEl('buildTools');
  const feedback = message => { status.textContent = message; };
  const save = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { feedback('Could not save. Check browser storage permissions.'); return false; }
    feedback('Saved in this browser.');
    return true;
  };
  const choose = key => { overviewChoice = key; refreshDashboard(); };
  document.querySelectorAll('[data-overview]').forEach(btn =>
    btn.addEventListener('click', () => choose(btn.dataset.overview)));
  buildEl('buildEdit').addEventListener('click', () => {
    tools.hidden = !tools.hidden;
    buildEl('buildEdit').setAttribute('aria-expanded', String(!tools.hidden));
    feedback('');
  });
  const fillPlan = plan => {
    for (const key of ['offset', 'low', 'high']) planForm.elements[key].value = plan[key];
  };
  fillPlan(buildState.plan);
  document.querySelectorAll('[data-plan]').forEach(btn =>
    btn.addEventListener('click', () => fillPlan(BUILD_PLANS[btn.dataset.plan])));
  planForm.addEventListener('submit', event => {
    event.preventDefault();
    const plan = Object.fromEntries([...new FormData(planForm)].map(([k, v]) => [k, Number(v)]));
    if (!validBuildPlan(plan)) return feedback('Check the weekly range. The minimum cannot exceed the maximum.');
    const next = withBuildPlan(buildState, plan);
    if (!save(BUILD_STORAGE, next)) return;
    buildState = next;
    feedback(`Plan saved from ${buildDate(next.plans.at(-1).date)}. Earlier scores are unchanged.`);
    if (overviewChoice === 'maintenance' || (overviewChoice === 'auto' && phaseOn(localDateISO()) === 'maintenance')) {
      refreshDashboard();
    } else choose('build');
  });

  function bindRecordForm(form, history, scans) {
    const date = form.elements.date;
    const inputs = [...form.querySelectorAll('input[type="number"]')];
    const remove = form.querySelector('[data-remove]');
    const rows = () => scans ? DXA_SCANS.filter(s => s.local) : buildState.checks;
    date.max = localDateISO();
    if (scans && date.max < BUILD_BASELINE_DATE) {
      form.querySelectorAll('input,button').forEach(el => { el.disabled = true; });
      history.textContent = 'Enter your report starting December 31, 2026.';
      return;
    }
    date.value = scans && !rows().length ? BUILD_BASELINE_DATE : date.max;
    const load = () => {
      const row = rows().find(r => r.date === date.value);
      for (const input of inputs) input.value = row?.[input.name] ?? '';
      remove.disabled = !row;
    };
    const render = () => {
      history.replaceChildren();
      for (const row of rows().slice().sort((a, b) => b.date.localeCompare(a.date))) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = buildDate(row.date);
        button.addEventListener('click', () => { date.value = row.date; load(); });
        history.append(button);
      }
      load();
    };
    function update(entry) {
      const next = rows().filter(row => row.date !== date.value);
      if (entry) next.push(entry);
      if (scans) {
        if (!save(SCAN_STORAGE, next)) return;
        refreshScanModels();
      } else {
        if (!save(BUILD_STORAGE, { ...buildState, checks: next })) return;
        buildState.checks = next;
      }
      if (!entry) feedback('Entry removed.');
      render();
      refreshDashboard();
    }
    date.addEventListener('change', load);
    remove.addEventListener('click', () => {
      if (rows().some(r => r.date === date.value) && window.confirm(`Remove the local entry for ${date.value}?`)) update(null);
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const entry = { date: date.value };
      for (const input of inputs) entry[input.name] = input.value === '' ? null : input.valueAsNumber;
      if (scans) {
        if (!localDxaScan(entry)) return feedback('Check the report date, total mass, body fat and lean mass. Bone mass must be positive.');
        if (BUILT_IN_SCANS.some(scan => scan.date === entry.date)) return feedback('That date already has a synced scan.');
      } else if (entry.waist == null && entry.lift == null) return feedback('Enter a waist measurement or reference lift.');
      update(entry);
    });
    render();
  }
  bindRecordForm(buildEl('buildCheckForm'), buildEl('buildChecks'), false);
  bindRecordForm(buildEl('buildScanForm'), buildEl('buildScans'), true);
}
