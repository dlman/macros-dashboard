// =====================================================================
// DAY DETAIL PANEL (enhanced with sleep data + food pills + keyboard nav)
// =====================================================================
let currentPanelDate = null;
let bodyCompState = 'cut';

function findDay(dateStr) {
  for (const m of ACTIVE_MONTHS) {
    const found = data[m.key].find(d => d.date === dateStr);
    if (found) return { day: found, month: m.key };
  }
  return null;
}

function openPanel(dateStr) {
  const result = findDay(dateStr);
  if (!result) return;
  currentPanelDate = dateStr;
  const { day } = result;
  const dateObj = new Date(day.date + 'T12:00:00');
  document.getElementById('panelDate').textContent = dateObj.toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric' });
  document.getElementById('panelMonth').textContent = monthEntry(day.date)?.longLabel || monthKey(day.date);

  // Macro stats
  const macroStats = document.getElementById('panelMacroStats');
  macroStats.innerHTML = `
    <div class="mini-stat"><div class="ms-label">Calories</div><div class="ms-val" style="color:#fbbf24">${day.calories ? energyLabel(day.calories) : '—'}</div></div>
    <div class="mini-stat"><div class="ms-label">Protein</div><div class="ms-val" style="color:#f59e0b">${day.protein ? day.protein+'g' : '—'}</div></div>
    <div class="mini-stat"><div class="ms-label">Carbs</div><div class="ms-val" style="color:#38bdf8">${day.carbs ? day.carbs+'g' : '—'}</div></div>
    <div class="mini-stat"><div class="ms-label">Fat</div><div class="ms-val" style="color:#f97316">${day.fat ? day.fat+'g' : '—'}</div></div>
  `;

  const score = dayCalorieScore(day);
  if (score?.includesDrinks) macroStats.innerHTML += `<div class="mini-stat"><div class="ms-label">Incl. drinks · ${score.hit ? 'In range' : score.below ? 'Below' : 'Above'}</div>
    <div class="ms-val">${energyLabel(score.intake)}</div></div>
    <div class="mini-stat"><div class="ms-label">${PHASE_LABELS[score.phase]} ±${energyLabel(BUILD_TOLERANCE)}</div><div class="ms-val">${energyLabel(score.target)}</div></div>`;

  // Sleep stats
  const sleep = sleepByDate[dateStr];
  const sleepStats = document.getElementById('panelSleepStats');
  if (sleep) {
    sleepStats.innerHTML = `
      <div class="mini-stat"><div class="ms-label">Sleep Perf</div><div class="ms-val" style="color:${perfColor(sleep.perf)}">${sleep.perf}%</div></div>
      <div class="mini-stat"><div class="ms-label">Hours</div><div class="ms-val" style="color:#f59e0b">${sleep.hours}h</div></div>
      <div class="mini-stat"><div class="ms-label">Bedtime</div><div class="ms-val" style="color:#38bdf8;font-size:14px">${sleep.bedtime}</div></div>
      <div class="mini-stat"><div class="ms-label">Deep/REM</div><div class="ms-val" style="color:#34d399;font-size:14px">${sleep.deep}/${sleep.rem}h</div></div>
    `;
    // Recovery score
    const rec = recoveryScore(sleep);
    sleepStats.innerHTML += `<div class="mini-stat"><div class="ms-label">Recovery</div><div class="ms-val" style="color:${perfColor(rec)}">${rec}</div></div>`;
  } else {
    sleepStats.innerHTML = '<div class="mini-stat"><div class="ms-label">Sleep</div><div class="ms-val" style="color:#64748b">No data</div></div>';
  }

  // Badges
  const badges = document.getElementById('panelBadges');
  badges.innerHTML = '';
  if (day.weight) badges.innerHTML += `<span class="pill weight">⚖️ ${weightLabel(day.weight)}</span>`;
  if (day.lifting === 'Y') badges.innerHTML += `<span class="pill lift">🏋️ Lifted</span>`;
  if (sleep) badges.innerHTML += `<span class="pill sleep">😴 ${sleep.efficiency}% efficiency</span>`;

  // Protein per lb
  if (day.weight && day.protein) {
    badges.innerHTML += `<span class="pill" style="background:rgba(245,158,11,0.15);color:#f59e0b;">💪 ${ratioLabel(day.protein, day.weight)}</span>`;
  }

  // Drink calorie estimate breakdown
  const drinkEstimate = parseDrinks(day.drinks);
  const drinkCalEst = drinkEstimate.calories;
  if (drinkEstimate.count !== 0) {
    const badge = document.createElement('span');
    badge.className = 'pill drink';
    badge.textContent = `🍹 ${drinkLogLabel(day.drinks, drinkEstimate)}`;
    badges.appendChild(badge);
  }
  if (drinkCalEst > 0) {
    const effectiveCal = effectiveCalories(day);
    badges.innerHTML += `<span class="pill" style="background:rgba(239,68,68,0.15);color:#ef4444;">🔥 ~${energyLabel(drinkCalEst)} drink cals · ~${energyLabel(effectiveCal)} effective total</span>`;
  }
  if (drinkEstimate.needsReview) {
    const review = document.createElement('span');
    review.className = 'pill';
    const reasons = [];
    if (drinkEstimate.assumptions.includes('quantity_one')) reasons.push('unlisted quantities assumed 1 serving');
    if (drinkEstimate.assumptions.includes('soju_half_bottle')) reasons.push('soju assumed half bottle per serving');
    if (drinkEstimate.assumptions.includes('generic_serving')) reasons.push('generic drinks/cocktails use 140 kcal each');
    if (drinkEstimate.unparsed.length) reasons.push(`unrecognized text uses 140 kcal per entry: ${drinkEstimate.unparsed.join('; ')}`);
    review.textContent = `Alcohol estimate: ${reasons.join(' · ')}`;
    badges.appendChild(review);
  }

  // Food pills
  const foodPills = document.getElementById('panelFoodPills');
  const foods = parseFoods(day.notes);
  foodPills.innerHTML = foods.map(f => `<span class="food-pill ${isFoodProteinRich(f)?'protein':''}">${f}</span>`).join('');

  // Raw notes
  document.getElementById('panelNotes').textContent = day.notes || 'No notes';

  document.getElementById('dayPanel').classList.add('open');
  document.getElementById('overlay').classList.add('show');
}

function closePanel() {
  document.getElementById('dayPanel').classList.remove('open');
  document.getElementById('overlay').classList.remove('show');
  currentPanelDate = null;
}
document.getElementById('closePanel').addEventListener('click', closePanel);
document.getElementById('overlay').addEventListener('click', closePanel);

// =====================================================================
// MOBILE CHART ZOOM
// =====================================================================
let lastChartTap = { id: null, time: 0 };
let chartZoomState = null;
let chartTouchZoomState = null;
const chartTouchPointers = new Set();

function chartHasRangeZoom(chart) {
  return Boolean(chart?.isZoomedOrPanned?.());
}

window.updateChartZoomUi = function updateChartZoomUi(chart) {
  if (!chart?.canvas) return;
  const hasZoom = chartHasRangeZoom(chart);
  chart.canvas.closest('.chart-card, .hero-main')?.classList.toggle('chart-is-zoomed', hasZoom);
  const modalReset = document.getElementById('chartZoomReset');
  if (modalReset && chartZoomState?.canvasId === chart.canvas.id) {
    modalReset.classList.toggle('show', hasZoom);
  }
};

function resetChartZoom(canvas) {
  const chart = canvas ? Chart.getChart(canvas) : null;
  if (!chart?.resetZoom) return;
  chart.resetZoom('none');
  window.updateChartZoomUi(chart);
}

function getTouchZoomBox(canvas) {
  const wrapper = canvas.closest('.chart-wrapper, .hero-chart');
  if (!wrapper) return null;
  let box = wrapper.querySelector(':scope > .chart-touch-zoom-box');
  if (!box) {
    box = document.createElement('div');
    box.className = 'chart-touch-zoom-box';
    wrapper.appendChild(box);
  }
  return box;
}

function clampChartZoomRange(scale, rawMin, rawMax) {
  if (!scale || !Number.isFinite(rawMin) || !Number.isFinite(rawMax)) return null;
  const minRaw = Math.min(rawMin, rawMax);
  const maxRaw = Math.max(rawMin, rawMax);
  if (scale.type === 'category') {
    const labelCount = scale.getLabels?.().length || 0;
    if (!labelCount) return null;
    const min = Math.max(0, Math.min(labelCount - 1, Math.floor(minRaw)));
    const max = Math.max(0, Math.min(labelCount - 1, Math.ceil(maxRaw)));
    return max - min >= 1 ? { min, max } : null;
  }
  const min = Math.max(scale.min, minRaw);
  const max = Math.min(scale.max, maxRaw);
  return max > min ? { min, max } : null;
}

function updateTouchZoomBox(state, currentX) {
  const chart = state.chart;
  const chartArea = chart.chartArea;
  const canvasRect = state.canvas.getBoundingClientRect();
  const wrapperRect = state.box.parentElement.getBoundingClientRect();
  const start = Math.max(canvasRect.left + chartArea.left, Math.min(canvasRect.left + chartArea.right, state.startX));
  const current = Math.max(canvasRect.left + chartArea.left, Math.min(canvasRect.left + chartArea.right, currentX));
  const left = Math.min(start, current) - wrapperRect.left;
  const width = Math.abs(current - start);
  state.box.style.display = width >= 6 ? 'block' : 'none';
  state.box.style.left = `${left}px`;
  state.box.style.width = `${width}px`;
  state.box.style.top = `${chartArea.top}px`;
  state.box.style.height = `${chartArea.bottom - chartArea.top}px`;
}

function cancelTouchRangeZoom() {
  if (!chartTouchZoomState) return;
  chartTouchZoomState.box.style.display = 'none';
  try { chartTouchZoomState.canvas.releasePointerCapture(chartTouchZoomState.pointerId); } catch (err) {}
  chartTouchZoomState = null;
}

function bindTouchRangeZoom(canvas) {
  if (canvas.dataset.touchRangeZoomBound === 'true') return;
  canvas.dataset.touchRangeZoomBound = 'true';
  canvas.addEventListener('pointerdown', (evt) => {
    if (evt.pointerType === 'mouse' || !canvas.closest('#chartZoomFrame')) return;
    chartTouchPointers.add(evt.pointerId);
    if (chartTouchPointers.size > 1) {
      cancelTouchRangeZoom();
      return;
    }
    const chart = Chart.getChart(canvas);
    const xScale = chart?.scales?.x;
    if (!chart?.zoomScale || !xScale || !chart.chartArea) return;
    const canvasRect = canvas.getBoundingClientRect();
    const x = evt.clientX - canvasRect.left;
    const y = evt.clientY - canvasRect.top;
    const area = chart.chartArea;
    if (x < area.left || x > area.right || y < area.top || y > area.bottom) return;
    const box = getTouchZoomBox(canvas);
    if (!box) return;
    chartTouchZoomState = {
      canvas,
      chart,
      box,
      pointerId: evt.pointerId,
      startX: evt.clientX,
      startY: evt.clientY,
      currentX: evt.clientX,
      active: false
    };
  }, { passive: false });

  canvas.addEventListener('pointermove', (evt) => {
    if (!chartTouchZoomState || chartTouchZoomState.pointerId !== evt.pointerId) return;
    if (chartTouchPointers.size > 1) {
      cancelTouchRangeZoom();
      return;
    }
    const dx = Math.abs(evt.clientX - chartTouchZoomState.startX);
    const dy = Math.abs(evt.clientY - chartTouchZoomState.startY);
    if (!chartTouchZoomState.active) {
      if (dx < 10 && dy < 10) return;
      if (dy > dx * 1.2) {
        cancelTouchRangeZoom();
        return;
      }
      chartTouchZoomState.active = true;
      try { canvas.setPointerCapture(evt.pointerId); } catch (err) {}
    }
    evt.preventDefault();
    chartTouchZoomState.currentX = evt.clientX;
    updateTouchZoomBox(chartTouchZoomState, evt.clientX);
  }, { passive: false });

  function finishTouchRangeZoom(evt) {
    if (evt.pointerType !== 'mouse') chartTouchPointers.delete(evt.pointerId);
    if (!chartTouchZoomState || chartTouchZoomState.pointerId !== evt.pointerId) return;
    if (!chartTouchZoomState.active || chartTouchPointers.size > 0) {
      cancelTouchRangeZoom();
      return;
    }
    evt.preventDefault();
    const state = chartTouchZoomState;
    chartTouchZoomState = null;
    state.box.style.display = 'none';
    const distance = Math.abs(state.currentX - state.startX);
    if (distance < 24) return;
    const canvasRect = state.canvas.getBoundingClientRect();
    const minPixel = Math.min(state.startX, state.currentX) - canvasRect.left;
    const maxPixel = Math.max(state.startX, state.currentX) - canvasRect.left;
    const scale = state.chart.scales.x;
    const range = clampChartZoomRange(scale, scale.getValueForPixel(minPixel), scale.getValueForPixel(maxPixel));
    if (!range) return;
    state.chart.zoomScale('x', range, 'none');
    window.updateChartZoomUi(state.chart);
  }

  canvas.addEventListener('pointerup', finishTouchRangeZoom, { passive: false });
  canvas.addEventListener('pointercancel', finishTouchRangeZoom, { passive: false });
}

function openChartZoom(canvas) {
  if (!canvas || chartZoomState) return;
  const title = document.getElementById('chartZoomTitle');
  const frame = document.getElementById('chartZoomFrame');
  const card = canvas.closest('.chart-card, .hero-main');
  const wrapper = canvas.closest('.chart-wrapper, .hero-chart');
  if (!wrapper) return;
  const label = card?.querySelector('h3, #heroTitle')?.textContent?.trim() || 'Chart';
  const parent = wrapper.parentNode;
  const placeholder = document.createComment(`chart-zoom-placeholder:${canvas.id || label}`);
  parent.insertBefore(placeholder, wrapper);
  frame.appendChild(wrapper);
  wrapper.classList.add('zoomed-live');
  title.textContent = label;
  chartZoomState = { wrapper, parent, placeholder, canvasId: canvas.id };
  document.getElementById('chartZoomReset')?.classList.toggle('show', chartHasRangeZoom(Chart.getChart(canvas)));
  document.getElementById('chartZoomOverlay').classList.add('show');
  document.getElementById('chartZoomModal').classList.add('open');
  document.getElementById('chartZoomModal').setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => {
    const chart = Chart.getChart(canvas);
    if (chart) {
      chart.resize();
      chart.update('none');
      window.updateChartZoomUi(chart);
    }
  });
}

function closeChartZoom() {
  if (chartZoomState) {
    const { wrapper, parent, placeholder, canvasId } = chartZoomState;
    if (parent && placeholder?.parentNode === parent) {
      parent.insertBefore(wrapper, placeholder);
      placeholder.remove();
    }
    wrapper.classList.remove('zoomed-live');
    const canvas = canvasId ? document.getElementById(canvasId) : wrapper.querySelector('canvas');
    requestAnimationFrame(() => {
      const chart = canvas ? Chart.getChart(canvas) : null;
      if (chart) {
        chart.resize();
        chart.update('none');
      }
    });
  }
  chartZoomState = null;
  document.getElementById('chartZoomFrame').innerHTML = '';
  document.getElementById('chartZoomReset')?.classList.remove('show');
  document.getElementById('chartZoomOverlay').classList.remove('show');
  document.getElementById('chartZoomModal').classList.remove('open');
  document.getElementById('chartZoomModal').setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

function isMobileViewport() {
  return window.matchMedia('(max-width: 900px)').matches;
}

function isCompactMobileViewport() {
  return window.matchMedia('(max-width: 560px)').matches;
}

function attachChartZoomHandlers() {
  document.querySelectorAll(`[data-tab-section="${activeTab}"] canvas`).forEach(canvas => {
    if (!allCharts[canvas.id] || canvas.dataset.zoomBound === 'true') return;
    bindTouchRangeZoom(canvas);
    const card = canvas.closest('.chart-card, .hero-main');
    if (card && !card.querySelector('.chart-reset-btn:not(.modal-reset)')) {
      const resetBtn = document.createElement('button');
      resetBtn.className = 'chart-reset-btn';
      resetBtn.type = 'button';
      resetBtn.textContent = 'Reset zoom';
      resetBtn.addEventListener('click', (evt) => {
        evt.stopPropagation();
        resetChartZoom(canvas);
      });
      card.appendChild(resetBtn);
    }
    canvas.dataset.zoomBound = 'true';
    canvas.addEventListener('dblclick', () => openChartZoom(canvas));
    canvas.addEventListener('touchend', () => {
      if (!isMobileViewport()) return;
      const now = Date.now();
      if (lastChartTap.id === canvas.id && now - lastChartTap.time < 320) {
        openChartZoom(canvas);
        lastChartTap = { id: null, time: 0 };
      } else {
        lastChartTap = { id: canvas.id, time: now };
      }
    }, { passive: true });
  });
}

document.getElementById('closeChartZoom').addEventListener('click', closeChartZoom);
document.getElementById('chartZoomOverlay').addEventListener('click', closeChartZoom);
document.getElementById('chartZoomReset')?.addEventListener('click', () => {
  const canvas = chartZoomState?.canvasId ? document.getElementById(chartZoomState.canvasId) : null;
  resetChartZoom(canvas);
});

// Navigate prev/next
function navigateDay(direction) {
  if (!currentPanelDate) return;
  const idx = allDates.indexOf(currentPanelDate);
  if (idx < 0) return;
  const newIdx = idx + direction;
  if (newIdx >= 0 && newIdx < allDates.length) {
    openPanel(allDates[newIdx]);
  }
}
document.getElementById('prevDay').addEventListener('click', () => navigateDay(-1));
document.getElementById('nextDay').addEventListener('click', () => navigateDay(1));

// Keyboard navigation
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closePanel(); closeSettings(); closeChartZoom(); }
  if (currentPanelDate) {
    if (e.key === 'ArrowLeft') navigateDay(-1);
    if (e.key === 'ArrowRight') navigateDay(1);
  }
});

// =====================================================================
// THEME TOGGLE
// =====================================================================
document.getElementById('themeToggle').addEventListener('click', () => {
  const nextTheme = resolvedTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(nextTheme);
  refreshDashboard();
  persistUiState();
});

systemThemeQuery.addEventListener('change', () => {
  if (themePreference !== 'system') return;
  applyTheme('system');
  refreshDashboard();
  persistUiState();
});

// =====================================================================
// UNIT TOGGLE
// =====================================================================
document.getElementById('unitToggle').addEventListener('click', () => {
  useMetric = !useMetric;
  refreshDashboard();
  persistUiState();
});

// =====================================================================
// SETTINGS PANEL
// =====================================================================
function openSettings() {
  syncSettingsForm();
  document.getElementById('settingsPanel').classList.add('open');
  document.getElementById('settingsOverlay').classList.add('show');
  renderAnnotations();
}
function closeSettings() {
  document.getElementById('settingsPanel').classList.remove('open');
  document.getElementById('settingsOverlay').classList.remove('show');
}
document.getElementById('settingsBtn').addEventListener('click', openSettings);
document.getElementById('closeSettings').addEventListener('click', closeSettings);
document.getElementById('settingsOverlay').addEventListener('click', closeSettings);

// Annotations
function renderAnnotations() {
  const list = document.getElementById('annotationList');
  list.innerHTML = annotations.map((a, i) => `
    <div class="annotation-item">
      <span class="dot"></span>
      <span>${a.date.slice(5)} — ${a.label}</span>
      <button onclick="annotations.splice(${i},1);renderAnnotations();persistUiState();">✕</button>
    </div>
  `).join('');
}

document.getElementById('addAnnotationBtn').addEventListener('click', () => {
  const date = document.getElementById('annotationDate').value;
  const text = document.getElementById('annotationText').value;
  if (date && text) {
    annotations.push({ date, label: text });
    document.getElementById('annotationDate').value = '';
    document.getElementById('annotationText').value = '';
    renderAnnotations();
    persistUiState();
    refreshDashboard();
  }
});

// Apply settings
document.getElementById('applySettings').addEventListener('click', () => {
  const nextCalories = parseInt(document.getElementById('goalCalories').value);
  goals.calories = Number.isFinite(nextCalories) && nextCalories > 0 ? nextCalories : 2100;
  goals.deadline = document.getElementById('goalDeadline').value;
  goals.protein = null;
  goals.carbs = parseInt(document.getElementById('goalCarbs').value) || 150;
  goals.fat = parseInt(document.getElementById('goalFat').value) || 80;
  goals.sleep = parseFloat(document.getElementById('goalSleep').value) || 7;
  goals.sleepPerf = parseInt(document.getElementById('goalSleepPerf').value) || 70;
  goals.bedtime = document.getElementById('goalBedtime').value || '12:30 AM';

  // Recovery weights
  const rws = +document.getElementById('recovWtSleep').value / 100;
  const rwe = +document.getElementById('recovWtEff').value / 100;
  const rwr = +document.getElementById('recovWtResp').value / 100;
  const rwd = +document.getElementById('recovWtDrink').value / 100;
  if (Math.abs((rws + rwe + rwr + rwd) - 1) < 0.02) {
    recoveryWeights = { sleep: rws, efficiency: rwe, resp: rwr, drink: rwd };
  }

  syncSettingsForm();
  refreshDashboard();
  persistUiState();
  closeSettings();
});

// =====================================================================
// DATE RANGE SLIDER
// =====================================================================
const rangeStartEl = document.getElementById('rangeStart');
const rangeEndEl = document.getElementById('rangeEnd');
const compareModeEl = document.getElementById('compareMode');
const eventFilterEl = document.getElementById('eventFilter');
function updateRangeLabels() {
  if (parseInt(rangeStartEl.value) > parseInt(rangeEndEl.value)) {
    if (document.activeElement === rangeStartEl) rangeEndEl.value = rangeStartEl.value;
    else rangeStartEl.value = rangeEndEl.value;
  }
  const s = parseInt(rangeStartEl.value);
  const e = parseInt(rangeEndEl.value);
  document.getElementById('rangeStartLabel').textContent = allDates[s] ? allDates[s].slice(5) : '';
  document.getElementById('rangeEndLabel').textContent = allDates[e] ? allDates[e].slice(5) : '';
  // Sync date pickers
  const rsde = document.getElementById('rangeStartDate');
  const rede = document.getElementById('rangeEndDate');
  if (rsde && rede && allDates.length) {
    rsde.value = allDates[Math.min(s, allDates.length - 1)] || '';
    rede.value = allDates[Math.min(e, allDates.length - 1)] || '';
  }
  document.querySelectorAll('.range-preset-btn').forEach(button => {
    const presetRange = rangeIndicesForPreset(button.dataset.rangePreset);
    const active = presetRange.start === s && presetRange.end === e;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}
let _rangeDebounce = null;
function debouncedRangeRefresh() {
  activeRangePreset = null;
  updateRangeLabels();
  clearTimeout(_rangeDebounce);
  _rangeDebounce = setTimeout(() => { refreshDashboard(); persistUiState(); }, 250);
}
rangeStartEl.addEventListener('input', debouncedRangeRefresh);
rangeEndEl.addEventListener('input', debouncedRangeRefresh);
document.querySelectorAll('.range-preset-btn').forEach(button => {
  button.addEventListener('click', () => {
    activeRangePreset = button.dataset.rangePreset;
    const range = rangeIndicesForPreset(button.dataset.rangePreset);
    rangeStartEl.value = range.start;
    rangeEndEl.value = range.end;
    rangeStartIdx = range.start;
    rangeEndIdx = range.end;
    updateRangeLabels();
    refreshDashboard();
    persistUiState();
  });
});
const compareModeHints = {
  equal_span: 'Matches the prior period length to your selected range',
  prior_7: 'Always uses the 7 days before your range starts',
  prior_28: 'Always uses the 28 days before your range starts',
  prior_month: 'Same day-count from the previous calendar month'
};
compareModeEl.addEventListener('change', () => {
  compareMode = compareModeEl.value;
  const hint = document.getElementById('compareModeHint');
  if (hint) hint.textContent = compareModeHints[compareMode] || '';
  refreshDashboard();
  persistUiState();
});
eventFilterEl.addEventListener('change', () => {
  eventFilter = eventFilterEl.value;
  refreshDashboard();
  persistUiState();
});

// Recovery weight validation
['recovWtSleep','recovWtEff','recovWtResp','recovWtDrink'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', () => {
    const total = ['recovWtSleep','recovWtEff','recovWtResp','recovWtDrink'].reduce((s, i) => s + (+document.getElementById(i).value || 0), 0);
    const el = document.getElementById('recovWtTotal');
    if (el) {
      el.textContent = `Total: ${total}%`;
      el.style.color = total === 100 ? 'var(--col-green)' : 'var(--col-red)';
    }
  });
});

// Date picker sync
const rangeStartDateEl = document.getElementById('rangeStartDate');
const rangeEndDateEl = document.getElementById('rangeEndDate');
const defaultEndIdx = defaultRangeEndIndex();
if (rangeStartDateEl && rangeEndDateEl) {
  rangeEndDateEl.value = allDates[defaultEndIdx] || '';
  rangeStartDateEl.value = allDates[0] || '';
  rangeStartDateEl.min = allDates[0] || '';
  rangeStartDateEl.max = analyticsCutoffDate();
  rangeEndDateEl.min = allDates[0] || '';
  rangeEndDateEl.max = analyticsCutoffDate();

  function syncDateToRange() {
    activeRangePreset = null;
    const startDate = rangeStartDateEl.value;
    const endDate = rangeEndDateEl.value;
    let startIdx = allDates.indexOf(startDate);
    let endIdx = allDates.indexOf(endDate);
    if (startIdx < 0) startIdx = allDates.findIndex(d => d >= startDate);
    if (endIdx < 0) endIdx = allDates.findIndex(d => d >= endDate);
    if (startIdx < 0) startIdx = 0;
    const maxIdx = maxAnalyticsIndex();
    if (endIdx < 0) endIdx = maxIdx;
    endIdx = Math.min(endIdx, maxIdx);
    if (startIdx > endIdx) [startIdx, endIdx] = [endIdx, startIdx];
    rangeStartEl.value = startIdx;
    rangeEndEl.value = endIdx;
    rangeStartIdx = startIdx;
    rangeEndIdx = endIdx;
    updateRangeLabels();
    refreshDashboard();
    persistUiState();
  }

  rangeStartDateEl.addEventListener('change', syncDateToRange);
  rangeEndDateEl.addEventListener('change', syncDateToRange);
}

updateRangeLabels();
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    activeTab = btn.dataset.tab;
    applyActiveTab();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    refreshDashboard();
    persistUiState();
  });
});
document.getElementById('tabJumpRow').addEventListener('click', (e) => {
  const btn = e.target.closest('.jump-chip');
  if (!btn) return;
  scrollToTabTarget(btn.dataset.jumpTarget);
});
document.getElementById('backToTopBtn').addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// =====================================================================
// EXPORT
// =====================================================================
// Per-chart export
document.querySelectorAll('.export-btn').forEach(btn => {
  const title = btn.closest('.chart-card')?.querySelector('h3')?.textContent || 'chart';
  btn.setAttribute('aria-label', `Save ${title} as a PNG`);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const chartId = btn.dataset.chart;
    const canvas = document.getElementById(chartId);
    if (canvas) {
      const link = document.createElement('a');
      link.download = `${chartId}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    }
  });
});

// Load the PNG renderer only when a user asks for an export.
let pngRenderer;
async function exportPng(button, element, filename) {
  button.disabled = true;
  try {
    pngRenderer ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
      script.onload = () => resolve(window.html2canvas);
      script.onerror = () => {
        pngRenderer = null;
        reject(new Error('Could not load the PNG renderer.'));
      };
      document.head.appendChild(script);
    });
    const render = await pngRenderer;
    const canvas = await render(element, { backgroundColor: getComputedStyle(document.body).backgroundColor, scale: 2 });
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
  } catch (error) {
    console.error('PNG export failed', error);
    alert('Unable to save the image. Check your connection and try again.');
  } finally {
    button.disabled = false;
  }
}

document.getElementById('exportAllBtn').addEventListener('click', event => {
  exportPng(event.currentTarget, document.getElementById('mainContent'), `macros_${activeTab}_${localDateISO()}.png`);
});

document.getElementById('weeklyReviewExportBtn').addEventListener('click', event => {
  const rangeDays = displayedWeeklyReport.lastDays;
  const stamp = rangeDays.length ? `${rangeDays[0].date}_to_${rangeDays[rangeDays.length - 1].date}` : 'latest_week';
  exportPng(event.currentTarget, document.getElementById('weeklyReport'), `weekly_review_${stamp}.png`);
});

document.getElementById('weeklyMarkdownExportBtn').addEventListener('click', () => {
  const md = generateWeeklyMarkdown(displayedWeeklyReport);
  navigator.clipboard.writeText(md).then(() => {
    const btn = document.getElementById('weeklyMarkdownExportBtn');
    const orig = btn.textContent;
    btn.textContent = '✅ Copied!';
    setTimeout(() => btn.textContent = orig, 2000);
  }).catch(() => {
    // Fallback: download as .md file
    const blob = new Blob([md], { type: 'text/markdown' });
    const link = document.createElement('a');
    link.download = 'weekly_review.md';
    link.href = URL.createObjectURL(blob);
    link.click();
  });
});

// =====================================================================
// WHAT-IF CALCULATOR
// =====================================================================
function syncScenarioModeUi() {
  document.querySelectorAll('#whatifModeTabs .mtab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.whatifMode === scenarioPlannerMode);
  });
  document.querySelectorAll('.whatif-field[data-whatif-mode]').forEach(el => {
    el.hidden = el.dataset.whatifMode !== scenarioPlannerMode;
  });
}

function bindScenarioFieldPair(inputId, sliderId) {
  const input = document.getElementById(inputId);
  const slider = document.getElementById(sliderId);
  if (!input || !slider) return;
  const syncValue = (source, target) => {
    target.value = source.value;
    if (inputId === 'whatifCal' || inputId === 'whatifDrinks') scenarioPreset = '';
    syncScenarioPresetButtons();
  };
  input.addEventListener('input', () => syncValue(input, slider));
  slider.addEventListener('input', () => {
    syncValue(slider, input);
    runScenarioPlanner();
  });
}

document.getElementById('whatifCalcBtn').addEventListener('click', runScenarioPlanner);
document.querySelectorAll('.scenario-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const defaults = getScenarioDefaults(getRangeDays(), getSleepForDaysUnfiltered(getRangeDays()));
    scenarioPreset = btn.dataset.preset;
    const presetValues = defaults[scenarioPreset] || defaults.current;
    if (SURPLUS_PRESETS[scenarioPreset]) {
      scenarioPlannerMode = 'horizon';
      syncScenarioModeUi();
    }
    setScenarioInputs({ ...presetValues, weeks: scenarioWeeks() });
    syncScenarioPresetButtons();
    scenarioFormInitialized = true;
    runScenarioPlanner();
  });
});
document.querySelectorAll('#whatifModeTabs .mtab').forEach(btn => {
  btn.addEventListener('click', () => {
    scenarioPlannerMode = btn.dataset.whatifMode || 'horizon';
    syncScenarioModeUi();
    runScenarioPlanner();
  });
});
document.querySelectorAll('#bodyCompStateToggle .mtab').forEach(btn => {
  btn.addEventListener('click', () => {
    bodyCompState = btn.dataset.bodyCompState || 'cut';
    document.querySelectorAll('#bodyCompStateToggle .mtab').forEach(el => el.classList.toggle('active', el === btn));
    updateBodyCompChart(getFilteredDays());
  });
});
document.getElementById('whatifGoalBf').defaultValue = WORKING_BODY_FAT_PCT;
document.getElementById('whatifGoalBfSlider').defaultValue = WORKING_BODY_FAT_PCT;
[
  ['whatifCal', 'whatifCalSlider'],
  ['whatifWeeks', 'whatifWeeksSlider'],
  ['whatifGoalBf', 'whatifGoalBfSlider'],
  ['whatifDrinks', 'whatifDrinksSlider']
].forEach(([inputId, sliderId]) => bindScenarioFieldPair(inputId, sliderId));
syncScenarioModeUi();

function syncSettingsForm() {
  document.getElementById('goalDeadlineTarget').textContent = `${WORKING_BODY_FAT_PCT}%`;
  document.getElementById('goalDeadline').value = goals.deadline;
  document.getElementById('goalCalories').value = goals.calories;
  document.getElementById('goalProtein').value = currentProteinGoal();
  document.getElementById('goalCarbs').value = goals.carbs;
  document.getElementById('goalFat').value = goals.fat;
  document.getElementById('goalSleep').value = goals.sleep;
  document.getElementById('goalBedtime').value = goals.bedtime;
  document.getElementById('goalSleepPerf').value = goals.sleepPerf;
  // Recovery weights
  document.getElementById('recovWtSleep').value = Math.round(recoveryWeights.sleep * 100);
  document.getElementById('recovWtEff').value = Math.round(recoveryWeights.efficiency * 100);
  document.getElementById('recovWtResp').value = Math.round(recoveryWeights.resp * 100);
  document.getElementById('recovWtDrink').value = Math.round(recoveryWeights.drink * 100);
  updateRecoveryWeightTotal();
}

function updateRecoveryWeightTotal() {
  const total = ['recovWtSleep','recovWtEff','recovWtResp','recovWtDrink']
    .reduce((sum, id) => sum + (parseInt(document.getElementById(id).value) || 0), 0);
  const el = document.getElementById('recovWtTotal');
  if (Math.abs(total - 100) < 2) {
    el.textContent = `Total: ${total}%`;
    el.style.color = 'var(--text-faint)';
  } else {
    el.textContent = `Total: ${total}% ⚠️ Must equal 100% to save`;
    el.style.color = '#ef4444';
  }
}
['recovWtSleep','recovWtEff','recovWtResp','recovWtDrink'].forEach(id => {
  document.getElementById(id).addEventListener('input', updateRecoveryWeightTotal);
});

function syncControlsFromState() {
  document.getElementById('themeToggle').textContent = resolvedTheme() === 'light' ? '☀️ Theme' : '🌙 Theme';
  document.getElementById('unitToggle').textContent = useMetric ? 'kg / kJ' : 'lbs / kcal';
  document.getElementById('compareMode').value = compareMode;
  document.getElementById('compareModeHint').textContent = compareModeHints[compareMode] || '';
  document.getElementById('eventFilter').value = eventFilter;
  document.querySelectorAll('.mtab[data-metric]').forEach(btn => btn.classList.toggle('active', btn.dataset.metric === currentMetric));
}

function renderTabChrome() {
  const config = TAB_CHROME[activeTab] || TAB_CHROME.overview;
  const titleEl = document.getElementById('tabChromeTitle');
  const subEl = document.getElementById('tabChromeSub');
  const jumpRow = document.getElementById('tabJumpRow');
  if (titleEl) titleEl.textContent = config.title;
  if (subEl) subEl.textContent = config.summary;
  if (jumpRow) {
    jumpRow.innerHTML = config.jumps.map(jump => `<button class="jump-chip" data-jump-target="${jump.selector}">${jump.label}</button>`).join('');
  }
}

function scrollToTabTarget(selector) {
  const target = document.querySelector(selector);
  if (!target) return;
  let current = target;
  while (current) {
    if (current.tagName === 'DETAILS') current.open = true;
    current = current.parentElement;
  }
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function applyActiveTab() {
  document.querySelectorAll('[data-tab-section]').forEach(section => {
    section.classList.toggle('tab-section-hidden', section.dataset.tabSection !== activeTab);
  });
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const selected = btn.dataset.tab === activeTab;
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-pressed', String(selected));
  });
  renderTabChrome();
}

// Mobile sections remember the user's choice across a breakpoint change.
// Advanced analysis is opt-in at every screen size.
let lastMobileLayout;
const sectionState = new WeakMap();
function syncResponsiveLayout() {
  const mobile = isMobileViewport();
  if (mobile === lastMobileLayout) return;
  document.querySelectorAll('#mobileControlShell, .mobile-detail-shell, .explore-module').forEach(shell => {
    if (lastMobileLayout === true) shell.dataset.mobileOpen = String(shell.open);
    shell.open = !mobile || shell.dataset.mobileOpen === 'true';
    sectionState.set(shell, shell.open);
  });
  lastMobileLayout = mobile;
}

function persistUiState() {
  persistState({
    themePreference,
    rangeStart: rangeStartIdx,
    rangeEnd: rangeEndIdx,
    followLatest: rangeEndIdx === maxAnalyticsIndex(),
    rangePreset: activeRangePreset,
    currentMetric,
    calorieMode,
    chosenMonths,
    macroVisibility,
    compareMode,
    eventFilter,
    activeTab
  });
}

function energyValue(v, digits = 0) {
  if (v == null || Number.isNaN(v)) return null;
  const val = useMetric ? v * 4.184 : v;
  return +val.toFixed(digits);
}

function weightValue(v, digits = 1) {
  if (v == null || Number.isNaN(v)) return null;
  const val = useMetric ? v * 0.453592 : v;
  return +val.toFixed(digits);
}

function calcAxisBounds(values, padding = 1) {
  const clean = values.filter(v => v != null && !Number.isNaN(v));
  if (!clean.length) return { min: 0, max: 10 };
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  if (min === max) return { min: min - padding, max: max + padding };
  return { min: min - padding, max: max + padding };
}

function updateWeightChart(days) {
  const compact = isCompactMobileViewport();
  const chart = allCharts.weightChart;
  const points = days.filter(d => d.weight).map(d => ({
    label: `${d.date.slice(5)} (${monthLabel(d.date)})`,
    date: d.date,
    value: d.weight
  }));
  const pointByDate = Object.fromEntries(points.map(p => [p.date, p]));
  const dateKeys = chartDateKeysFor(points.map(p => p.date));
  const rollingByDate = Object.fromEntries(
    rollingAvg(points.map(p => p.value), 7).map((v, i) => [points[i].date, v == null ? null : weightValue(v)])
  );
  const vals = dateKeys.map(date => pointByDate[date] ? weightValue(pointByDate[date].value) : null);
  const rolling = dateKeys.map(date => rollingByDate[date] ?? null);
  const expectedBand = expectedWeightBandSeries(days, dateKeys);
  chart.data.labels = dateKeys.map(date => `${date.slice(5)} (${monthLabel(date)})`);
  chart.data.datasets[0].data = vals;
  chart.data.datasets[1].data = rolling;
  chart.options.plugins.rangeHighlights = vacationHighlightConfig(dateKeys);
  // Linear regression line
  const validIndices = vals.map((v, i) => v != null ? i : null).filter(v => v !== null);
  const validVals = validIndices.map(i => vals[i]);
  if (validIndices.length >= 3) {
    const n = validIndices.length;
    const sumX = validIndices.reduce((a, b) => a + b, 0);
    const sumY = validVals.reduce((a, b) => a + b, 0);
    const sumXY = validIndices.reduce((s, x, i) => s + x * validVals[i], 0);
    const sumX2 = validIndices.reduce((s, x) => s + x * x, 0);
    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;
    const regressionData = vals.map((_, i) => +(intercept + slope * i).toFixed(1));
    const lbsPerWeek = slope * 7;
    const trendDs = chart.data.datasets.find(d => d.label === 'Trend');
    if (!trendDs) {
      chart.data.datasets.push({ label: 'Trend', data: regressionData, borderColor: 'rgba(251,113,133,0.6)', borderDash: [4, 6], borderWidth: 1.5, pointRadius: 0, fill: false, tension: 0 });
    } else {
      trendDs.data = regressionData;
    }
    const rateText = `${lbsPerWeek < 0 ? '' : '+'}${weightValue(lbsPerWeek)} ${weightUnit()}/week`;
    const weightChartHeader = document.querySelector('#weightChart')?.closest('.chart-card')?.querySelector('h3');
    if (weightChartHeader) weightChartHeader.textContent = compact ? `Weight — 7d avg (${rateText})` : `Weight — 7d avg, regression (${rateText})`;
  } else {
    chart.data.datasets = chart.data.datasets.filter(ds => ds.label !== 'Trend');
    document.querySelector('#weightChart').closest('.chart-card').querySelector('h3').textContent = 'Weight';
  }

  // Update glyco-adjusted line (what would weight be at Jan 6 glycogen level?)
  const glycoAdjData = dateKeys.map(date => {
    const p = pointByDate[date];
    const s = glycogenByDate[date];
    if (!p) return null;
    if (!s) return null;
    const delta = s.massLbs - glycogenRefState.massLbs;
    return +((p.value - delta)).toFixed(1);
  });
  const glycoDs = chart.data.datasets.find(d => d.label === 'Glyco-adj (vs Jan 6)');
  if (!glycoDs) {
    chart.data.datasets.push({ label: 'Glyco-adj (vs Jan 6)', data: glycoAdjData, borderColor: 'rgba(192,132,252,0.75)', borderDash: [4,4], pointRadius: 0, tension: 0.4, fill: false, spanGaps: true, borderWidth: 1.5 });
  } else {
    glycoDs.data = glycoAdjData;
    glycoDs.spanGaps = true;
  }
  const expectedLowData = expectedBand?.low || [];
  const expectedHighData = expectedBand?.high || [];
  const expectedLowDs = chart.data.datasets.find(d => d.label === 'Expected lane lower');
  const expectedHighDs = chart.data.datasets.find(d => d.label === '30-day expected lane');
  if (!expectedLowDs) {
    chart.data.datasets.push({
      label: 'Expected lane lower',
      data: expectedLowData,
      borderColor: 'transparent',
      backgroundColor: 'transparent',
      pointRadius: 0,
      pointHoverRadius: 0,
      pointHitRadius: 0,
      fill: false,
      spanGaps: true,
      order: 12
    });
  } else {
    expectedLowDs.data = expectedLowData;
  }
  if (!expectedHighDs) {
    chart.data.datasets.push({
      label: '30-day expected lane',
      data: expectedHighData,
      borderColor: 'rgba(56,189,248,0.22)',
      backgroundColor: 'rgba(56,189,248,0.10)',
      pointRadius: 0,
      pointHoverRadius: 0,
      pointHitRadius: 0,
      borderWidth: 1,
      fill: '-1',
      spanGaps: true,
      order: 11
    });
  } else {
    expectedHighDs.data = expectedHighData;
    expectedHighDs.fill = '-1';
  }
  chart.data.datasets[0].pointRadius = dateKeys.map(date => {
    const eventPoint = drinkDates.has(date) || liftDates.has(date);
    if (!pointByDate[date]) return 0;
    return compact ? (eventPoint ? 5 : 3) : (eventPoint ? 7 : 5);
  });
  chart.data.datasets[0].pointStyle = dateKeys.map(date => drinkDates.has(date) ? 'triangle' : liftDates.has(date) ? 'rectRot' : 'circle');
  chart.data.datasets[0].pointBackgroundColor = dateKeys.map(date => {
    if (drinkDates.has(date)) return EVENT_COLORS.drink;
    if (liftDates.has(date)) return EVENT_COLORS.lift;
    return '#34d399';
  });
  chart.data.datasets[0].pointBorderColor = dateKeys.map(date => drinkDates.has(date) || liftDates.has(date) ? 'rgba(15,17,23,0.85)' : 'transparent');
  chart.data.datasets[0].pointBorderWidth = dateKeys.map(date => drinkDates.has(date) || liftDates.has(date) ? 1.5 : 0);
  chart.data.datasets[1].data = rolling;
  chart.options.onClick = (evt, elements) => {
    const date = dateKeys[elements?.[0]?.index];
    if (elements.length && elements[0].datasetIndex === 0 && pointByDate[date]) openPanel(date);
  };
  const bounds = calcAxisBounds([...vals, ...(expectedBand?.low || []), ...(expectedBand?.high || [])], useMetric ? 0.8 : 2);
  chart.options.plugins.legend.display = !compact;
  chart.options.plugins.tooltip.filter = item => item.dataset.label !== 'Expected lane lower';
  chart.options.scales.x.ticks.maxTicksLimit = compact ? 6 : 20;
  chart.options.scales.x.ticks.minRotation = compact ? 42 : 0;
  chart.options.scales.x.ticks.maxRotation = compact ? 42 : 50;
  chart.options.plugins.tooltip.callbacks.label = ctx => {
    const point = pointByDate[dateKeys[ctx.dataIndex]];
    if (ctx.datasetIndex === 0) return point ? ` ${weightLabel(point.value)}` : '';
    if (ctx.dataset.label === '7-day Avg') return ` 7d avg: ${ctx.parsed.y} ${weightUnit()}`;
    if (ctx.dataset.label === 'Trend') return ` Trend: ${ctx.parsed.y} ${weightUnit()}`;
    if (ctx.dataset.label === 'Glyco-adj (vs Jan 6)') {
      const s = glycogenByDate[dateKeys[ctx.dataIndex]];
      return s ? ` Glyco-adj: ${ctx.parsed.y} ${weightUnit()} (${s.loadPct}% glycogen loaded)` : ` Glyco-adj: ${ctx.parsed.y} ${weightUnit()}`;
    }
    if (ctx.dataset.label === '30-day expected lane') {
      const band = expectedBand?.byDate?.[dateKeys[ctx.dataIndex]];
      return band ? ` 30d expected lane: ${weightLabel(band.low)}–${weightLabel(band.high)}` : '';
    }
    if (ctx.dataset.label === 'Expected lane lower') return '';
    return ` ${ctx.parsed.y} ${weightUnit()}`;
  };
  chart.options.scales.y.min = Math.floor(bounds.min);
  chart.options.scales.y.max = Math.ceil(bounds.max);
  chart.options.scales.y.ticks.stepSize = useMetric ? 1 : 2;
  chart.options.scales.y.ticks.callback = v => `${v} ${weightUnit()}`;
  chart.update();
}

function updateAdjustedWeightViewChart(days) {
  const compact = isCompactMobileViewport();
  const chart = allCharts.gpWeightChart;
  if (!chart) return;
  const points = days
    .filter(d => d.weight && glycogenByDate[d.date])
    .map(d => {
      const state = glycogenByDate[d.date];
      const deltaRaw = +(state.massLbs - glycogenRefState.massLbs).toFixed(2);
      return {
        date: d.date,
        actualRaw: d.weight,
        adjustedRaw: +(d.weight - deltaRaw).toFixed(2),
        actual: weightValue(d.weight),
        adjusted: weightValue(+(d.weight - deltaRaw).toFixed(2)),
        delta: weightValue(deltaRaw, 2),
        deltaRaw,
        loadPct: state.loadPct,
        glycogenG: state.glycogenG,
        massLbs: state.massLbs
      };
    });
  const noteEl = document.getElementById('adjustedWeightNote');
  if (!points.length) {
    chart.data.labels = [];
    chart.data.datasets.forEach(ds => { ds.data = []; });
    chart.options.plugins.rangeHighlights = { enabled: false, ranges: [], dateKeys: [] };
    chart.update();
    if (noteEl) noteEl.textContent = 'This view needs weigh-ins inside the selected range.';
    return;
  }
  const pointByDate = Object.fromEntries(points.map(p => [p.date, p]));
  const dateKeys = chartDateKeysFor(points.map(p => p.date));
  chart.data.labels = dateKeys.map(date => date.slice(5));
  chart.data.datasets[0].data = dateKeys.map(date => pointByDate[date]?.actual ?? null);
  chart.data.datasets[1].data = dateKeys.map(date => pointByDate[date]?.adjusted ?? null);
  chart.data.datasets[2].data = dateKeys.map(date => pointByDate[date]?.delta ?? null);
  chart.options.plugins.rangeHighlights = vacationHighlightConfig(dateKeys);
  chart.data.datasets[0].spanGaps = true;
  chart.data.datasets[1].spanGaps = true;
  chart.data.datasets[2].backgroundColor = dateKeys.map(date => (pointByDate[date]?.deltaRaw || 0) >= 0 ? 'rgba(59,130,246,0.18)' : 'rgba(251,191,36,0.18)');
  chart.data.datasets[2].borderColor = dateKeys.map(date => (pointByDate[date]?.deltaRaw || 0) >= 0 ? 'rgba(59,130,246,0.45)' : 'rgba(251,191,36,0.45)');
  chart.data.datasets[0].pointRadius = dateKeys.map(date => pointByDate[date] ? (compact ? 1.5 : 2.5) : 0);
  chart.data.datasets[0].pointHoverRadius = compact ? 3.5 : 5;
  const weightBounds = calcAxisBounds([...points.map(p => p.actual), ...points.map(p => p.adjusted)], useMetric ? 0.8 : 2);
  const deltaBounds = calcAxisBounds(points.map(p => p.delta), useMetric ? 0.3 : 0.8);
  chart.options.plugins.legend.display = !compact;
  chart.options.plugins.tooltip.callbacks.title = ctx => dateKeys[ctx[0].dataIndex] || '';
  chart.options.plugins.tooltip.callbacks.label = ctx => {
    if (!pointByDate[dateKeys[ctx.dataIndex]]) return '';
    if (ctx.datasetIndex === 0) return ` Actual: ${ctx.parsed.y} ${weightUnit()}`;
    if (ctx.datasetIndex === 1) return ` Glyco-adjusted: ${ctx.parsed.y} ${weightUnit()}`;
    if (ctx.datasetIndex === 2) return ` Glycogen/water delta vs Jan 6: ${ctx.parsed.y > 0 ? '+' : ''}${ctx.parsed.y} ${weightUnit()}`;
    return '';
  };
  chart.options.plugins.tooltip.callbacks.afterBody = ctx => {
    const point = pointByDate[dateKeys[ctx[0].dataIndex]];
    if (!point) return [];
    return [
      `Modeled glycogen load: ${point.loadPct}% (${point.glycogenG}g)`,
      `Modeled glycogen + water mass: ~${point.massLbs} lbs`
    ];
  };
  chart.options.scales.y.min = Math.floor(weightBounds.min);
  chart.options.scales.y.max = Math.ceil(weightBounds.max);
  chart.options.scales.y.ticks.stepSize = useMetric ? 1 : 2;
  chart.options.scales.y.ticks.callback = v => `${v} ${weightUnit()}`;
  chart.options.scales.x.ticks.maxTicksLimit = compact ? 6 : 20;
  chart.options.scales.x.ticks.minRotation = compact ? 42 : 0;
  chart.options.scales.x.ticks.maxRotation = compact ? 42 : 50;
  chart.options.scales.y2.min = Math.floor(deltaBounds.min);
  chart.options.scales.y2.max = Math.ceil(deltaBounds.max);
  chart.options.scales.y2.ticks.stepSize = useMetric ? 0.5 : 1;
  chart.options.scales.y2.ticks.callback = v => `${v > 0 ? '+' : ''}${v} ${weightUnit()}`;
  chart.options.scales.y2.title.display = !compact;
  chart.update();
  if (noteEl) {
    const latest = points[points.length - 1];
    const signLabel = latest.deltaRaw > 0 ? 'more glycogen/water than Jan 6' : latest.deltaRaw < 0 ? 'less glycogen/water than Jan 6' : 'about the same glycogen/water as Jan 6';
    noteEl.textContent = `Latest modeled delta: ${latest.deltaRaw > 0 ? '+' : ''}${weightLabel(latest.deltaRaw, 2)} (${signLabel}); current load ${latest.loadPct}%.`;
  }
}

function updateGlycogenChart(days) {
  const compact = isCompactMobileViewport();
  const chart = allCharts.glycogenChart;
  if (!chart) return;
  // Recompute glycogen model for the currently filtered days
  const tdeeEst = window.dashboardData?.bayesian?.tdeePosterior?.mean || _bayesTDEE || 2400;
  const states = glycogenStateModel(days, tdeeEst, GLYCOGEN_MAX_G);
  if (!states.length) return;
  const stateByDate = Object.fromEntries(states.map(s => [s.date, s]));
  const dateKeys = chartDateKeysFor(states.map(s => s.date));
  const keyedStates = dateKeys.map(date => stateByDate[date] || null);
  const dxaDates = DXA_SCANS.map(scan => scan.date);
  const loadColors = keyedStates.map(s =>
    !s ? 'rgba(100,116,139,0.18)' :
    s.loadPct >= 70 ? 'rgba(52,211,153,0.55)' :
    s.loadPct >= 40 ? 'rgba(251,191,36,0.55)' :
                      'rgba(248,113,113,0.55)'
  );
  chart.data.labels = dateKeys.map(date => date.slice(5));
  chart.data.datasets[0].data = keyedStates.map(s => s?.loadPct ?? null);
  chart.data.datasets[0].pointBackgroundColor = loadColors;
  chart.data.datasets[0].backgroundColor = loadColors;
  chart.data.datasets[0].pointRadius = keyedStates.map(s => !s ? 0 : dxaDates.includes(s.date) ? (compact ? 5.5 : 8) : (compact ? 1.5 : 2));
  chart.data.datasets[0].pointStyle = keyedStates.map(s => s && dxaDates.includes(s.date) ? 'triangle' : 'circle');
  chart.options.plugins.rangeHighlights = vacationHighlightConfig(dateKeys);
  chart.options.plugins.tooltip.callbacks.title = ctx => dateKeys[ctx[0].dataIndex] || '';
  chart.options.plugins.tooltip.callbacks.label = ctx => {
    if (ctx.dataset.label === '_fill') return null;
    const s = keyedStates[ctx.dataIndex];
    if (!s) return '';
    const lines = [
      ` Glycogen: ${s.loadPct}% loaded (${s.glycogenG}g)`,
      ` Bound water: ~${(s.waterG / 453.592).toFixed(2)} lbs`,
      ` Glyco+water mass: ~${s.massLbs} lbs`,
    ];
    if (s.drinkKcal > 0) lines.push(` 🍺 Alcohol: ~${s.drinkKcal} kcal — impaired synthesis + liver depletion applied`);
    if (dxaDates.includes(s.date)) lines.unshift(` 📍 DXA ${formatShortDate(s.date)}`);
    return lines;
  };
  chart.update();
  // Update summary note
  const latest = states[states.length - 1];
  const noteEl = document.getElementById('glycogenNote');
  if (noteEl && latest) noteEl.textContent = `Current: ${latest.loadPct}% loaded (~${latest.massLbs} lbs glyco+water)`;
}

function renderDxaHistory(days) {
  const summary = document.getElementById('dxaScanSummary');
  if (!summary) return;
  const end = currentBodyCompScan(days)?.date || days.at(-1)?.date;
  const scans = DXA_SCANS.filter(scan => scan.date <= end);
  const latest = scans.at(-1);
  if (!latest) { summary.replaceChildren(); return; }
  const expanded = summary.querySelector('details')?.open;
  const profile = dxaCalibrationForAnchor(latest);
  const mass = value => weightValue(value, 1) ?? '—';
  const scanDate = date => `${formatShortDate(date)}, ${date.slice(0, 4)}`;
  const metrics = latest.reportedTotalMass
    ? `${weightLabel(latest.reportedTotalMass)} reported · ${weightLabel(latest.totalMass)} home scale`
    : weightLabel(latest.totalMass);
  summary.innerHTML = `
    <div class="dxa-scan-heading"><strong>Latest DXA · ${scanDate(latest.date)} · ${latest.bodyFatPct.toFixed(1)}% BF</strong><span>${metrics}</span></div>
    <table class="dxa-history" aria-label="DXA measurements"><thead><tr><th>Scan</th><th>BF</th><th>Fat</th><th>Lean</th><th>Bone</th><th>VAT</th></tr></thead>
      <tbody>${scans.map(scan => `<tr><th scope="row">${scanDate(scan.date)}</th>
        <td>${scan.bodyFatPct.toFixed(1)}%</td><td>${mass(scan.reportedFatMass ?? scan.fatMass)}</td>
        <td>${mass(scan.reportedLeanMass ?? scan.leanMass)}</td><td>${mass(scan.reportedBoneMass ?? scan.boneMass)}</td>
        <td>${weightValue(scan.visceralFat, 2) ?? '—'}</td></tr>`).join('')}</tbody>
    </table>
    <div class="dxa-scan-note">Mass in ${weightUnit()} · lean excludes bone · VAT = visceral fat. ${latest.context || ''}</div>
    <div class="dxa-scan-note">Gain model · ${gainModelNote(latest, days)}</div>
    ${profile ? renderDxaCalibration(profile, expanded) : ''}`;
}

function renderDxaCalibration(profile, expanded) {
  const checked = profile.checks.filter(row => !row.skipped);
  if (!checked.length) return '<p class="dxa-scan-note">Waiting for comparable pre-scan weights.</p>';
  const meanMiss = key => (checked.reduce((sum, row) => sum + Math.abs(row.actual - row[key]), 0) / checked.length).toFixed(2);
  const pct = x => `${x.toFixed(2)}%`;
  const fat = 100 * (1 - profile.cutShare);
  const low = 100 * (1 - Math.min(0.40, profile.cutShare + profile.shareSpread));
  const high = 100 * (1 - Math.max(0.05, profile.cutShare - profile.shareSpread));
  return `<details class="dxa-calibration" ${expanded ? 'open' : ''}>
    <summary>How the estimate is calibrated <span>${checked.length} scan checks</span></summary>
    <p>For each unit of weight lost after adjusting for creatine water, the model assigns <strong>${fat.toFixed(1)}% to fat</strong> and ${(100 - fat).toFixed(1)}% to fat-free mass. The latter includes water and cannot tell you how much muscle changed.</p>
    <table class="dxa-history" aria-label="Body fat estimates before each scan">
      <thead><tr><th>Scan</th><th>Original</th><th>Replay</th><th>DXA</th></tr></thead>
      <tbody>${profile.checks.map(row => `<tr><th scope="row">${formatShortDate(row.date)}</th>
        ${row.skipped ? '<td colspan="2">No usable loss data</td>' : `<td>${pct(row.original)}</td><td>${pct(row.predicted)}</td>`}
        <td>${pct(row.actual)}</td></tr>`).join('')}</tbody>
    </table>
    <p>Mean absolute error was <strong>${meanMiss('original')}</strong> percentage points originally and <strong>${meanMiss('predicted')}</strong> in the replay.</p>
    <p>Each replay starts with the original weight estimate and uses only earlier scan results. The first starts with an 80% fat assumption. Later scans update the split for future estimates.</p>
    <p>The model also checks what happens if fat accounts for ${low.toFixed(0)}–${high.toFixed(0)}% of the loss. Past errors widen the displayed range by about ±${profile.errorScale.toFixed(1)} percentage points around the estimate. Measured DXA values stay fixed.</p>
  </details>`;
}

function updateBodyCompChart(days) {
  document.querySelector('[data-body-comp-state="cut"]').textContent = 'Cut Equivalent';
  document.querySelector('[data-body-comp-state="fed"]').textContent = 'Fed / Scan';
  renderDxaHistory(days);
  const compact = isCompactMobileViewport();
  const chart = allCharts.bodyCompChart;
  const bodyComp = bodyCompEstimate(days, bodyCompState);
  const bodyCompByDate = Object.fromEntries(bodyComp.map(d => [d.date, d]));
  const dateKeys = chartDateKeysFor(bodyComp.map(d => d.date));
  const keyedBodyComp = dateKeys.map(date => bodyCompByDate[date] || null);
  const fatVals = keyedBodyComp.map(d => d ? weightValue(d.fat) : null);
  const leanVals = keyedBodyComp.map(d => d ? weightValue(d.lean) : null);
  const fatLowVals = keyedBodyComp.map(d => d && !d.measured ? weightValue(d.fatLow) : null);
  const fatHighVals = keyedBodyComp.map(d => d && !d.measured ? weightValue(d.fatHigh) : null);
  chart.data.labels = dateKeys.map(date => date.slice(5));
  chart.options.plugins.rangeHighlights = vacationHighlightConfig(dateKeys);
  chart.data.datasets[0].data = fatHighVals;
  chart.data.datasets[0].pointHoverRadius = 0;
  chart.data.datasets[0].pointHitRadius = 0;
  chart.data.datasets[1].data = fatLowVals;
  chart.data.datasets[1].pointHoverRadius = 0;
  chart.data.datasets[1].pointHitRadius = 0;
  chart.data.datasets[2].data = fatVals;
  chart.data.datasets[2].pointRadius = keyedBodyComp.map(d => !d || d.measured ? 0 : (compact ? 2.5 : 4));
  chart.data.datasets[3].data = leanVals;
  chart.data.datasets[3].pointRadius = keyedBodyComp.map(d => !d || d.measured ? 0 : (compact ? 2 : 3));
  chart.data.datasets[4].data = keyedBodyComp.map(d => d?.measured ? weightValue(d.fat) : null);
  chart.data.datasets[5].data = keyedBodyComp.map(d => d?.measured ? weightValue(d.lean) : null);
  chart.data.datasets[4].pointRadius = compact ? 4.5 : 7;
  chart.data.datasets[4].pointHoverRadius = compact ? 5.5 : 8;
  chart.data.datasets[5].pointRadius = compact ? 4.5 : 7;
  chart.data.datasets[5].pointHoverRadius = compact ? 5.5 : 8;
  const fatBounds = calcAxisBounds([...fatVals, ...fatHighVals.filter(v => v != null)], useMetric ? 1 : 2);
  const leanBounds = calcAxisBounds(leanVals, useMetric ? 1 : 1);
  chart.options.plugins.legend.display = !compact;
  chart.options.plugins.tooltip.callbacks.title = ctx => dateKeys[ctx[0].dataIndex] || '';
  chart.options.plugins.tooltip.callbacks.label = ctx => {
    const d = keyedBodyComp[ctx.dataIndex];
    if (!d) return '';
    if (ctx.datasetIndex === 2) return ` Est. fat: ${weightLabel(d.fat)} (~${d.bodyFatPct.toFixed(1)}% BF)`;
    if (ctx.datasetIndex === 3) return ` Est. lean: ${weightLabel(d.lean)}`;
    if (ctx.datasetIndex === 4) return ` Measured fat: ${weightLabel(d.fat)} (~${d.bodyFatPct.toFixed(1)}% BF)`;
    return ` Measured lean: ${weightLabel(d.lean)}`;
  };
  chart.options.plugins.tooltip.callbacks.afterBody = ctx => {
    const d = keyedBodyComp[ctx[0].dataIndex];
    if (!d) return [];
    const gs = glycogenByDate[d.date];
    const glycoNote = gs ? `  Glycogen: ${gs.loadPct}% loaded (~${gs.glycogenG}g, +${gs.waterG}g water)` : '';
    if (d.measured) {
      const scanDelta = gs ? (gs.loadPct - glycogenRefState.loadPct).toFixed(1) : null;
      const deltaNote = scanDelta !== null ? `  vs Jan 6 reference: ${scanDelta > 0 ? '+' : ''}${scanDelta}% glycogen load` : '';
      const stateNote = bodyCompState === 'fed' && d.stateDelta
        ? ` Fed-state comparable: ${weightLabel(d.weight)} (${d.stateDelta >= 0 ? '+' : ''}${weightLabel(d.stateDelta, 2)} vs cut-state)`
        : ` Total: ${weightLabel(d.weight)}`;
      return [` DXA measured point on ${d.scanLabel || d.date}`, stateNote, d.context, glycoNote, deltaNote].filter(Boolean);
    }
    return [
      ` Estimated from dynamic DXA model (${d.displayState === 'scan' ? 'scan-state' : d.displayState === 'fed' ? 'fed-state' : 'cut-state equivalent'})`,
      bodyCompCreatineNote(d),
      ` Modeled BF range: ${d.bodyFatPctLow.toFixed(1)}%–${d.bodyFatPctHigh.toFixed(1)}%`,
      ` Total: ${weightLabel(d.weight)}`,
      glycoNote
    ].filter(Boolean);
  };
  chart.options.interaction = { mode: 'index', intersect: false, axis: 'x' };
  chart.options.scales.y.title.text = `Fat Mass (${weightUnit()})`;
  chart.options.scales.y.ticks.callback = v => `${v} ${weightUnit()}`;
  chart.options.scales.y.min = Math.floor(fatBounds.min);
  chart.options.scales.y.max = Math.ceil(fatBounds.max);
  chart.options.scales.y.title.display = !compact;
  chart.options.scales.y2.title.text = `Lean Mass (${weightUnit()})`;
  chart.options.scales.y2.ticks.callback = v => `${v} ${weightUnit()}`;
  chart.options.scales.y2.min = Math.floor(leanBounds.min);
  chart.options.scales.y2.max = Math.ceil(leanBounds.max);
  chart.options.scales.y2.title.display = !compact;
  chart.options.scales.x.ticks.maxTicksLimit = compact ? 6 : 16;
  chart.options.scales.x.ticks.minRotation = compact ? 42 : 0;
  chart.options.scales.x.ticks.maxRotation = compact ? 42 : 50;
  chart.update();

  const latestEstimated = [...bodyComp].reverse().find(Boolean);
  const bodyCompRangeNote = document.getElementById('bodyCompRangeNote');
  if (bodyCompRangeNote) {
    bodyCompRangeNote.textContent = latestEstimated
      ? latestEstimated.measured
        ? `Latest DXA: ${formatShortDate(latestEstimated.date)} · ${latestEstimated.bodyFatPct.toFixed(1)}% BF. The scan point is the same in both views.`
        : latestEstimated.anchorDate >= DXA_SCAN_SEPTEMBER.date
          ? `${formatShortDate(latestEstimated.date)} weigh-in · ~${latestEstimated.bodyFatPct.toFixed(1)}% BF (${latestEstimated.bodyFatPctLow.toFixed(1)}%–${latestEstimated.bodyFatPctHigh.toFixed(1)}%). Overview uses a rolling weight average.`
      : compact
        ? `Latest ${bodyCompState}-state est.: ~${latestEstimated.bodyFatPct.toFixed(1)}% BF · range ${latestEstimated.bodyFatPctLow.toFixed(1)}%–${latestEstimated.bodyFatPctHigh.toFixed(1)}%.`
        : bodyCompState === 'fed'
          ? `Fed-state comparable estimate: ~${latestEstimated.bodyFatPct.toFixed(1)}% body fat, with a likely range of ${latestEstimated.bodyFatPctLow.toFixed(1)}%–${latestEstimated.bodyFatPctHigh.toFixed(1)}% after restoring Jan 6-like glycogen/hydration and creatine water into lean mass.`
          : `Cut-state estimate: ~${latestEstimated.bodyFatPct.toFixed(1)}% body fat, with a likely range of ${latestEstimated.bodyFatPctLow.toFixed(1)}%–${latestEstimated.bodyFatPctHigh.toFixed(1)}% based on the DXA anchor, weigh-ins, lifting, protein adherence, and creatine water adjustment.`
      : 'Latest estimated body fat range will appear here once the selected range has weigh-ins.';
  }
}

// Keep the exact buckets used for this view, including the no-match fallback.
// Changing the chart's legend should only redraw that chart.
let nutritionMonths = {};

function syncMonthButtons(containerId, months, visible) {
  document.getElementById(containerId).querySelectorAll('.mtoggle').forEach((btn, index) => {
    const key = ACTIVE_MONTHS[index].key;
    btn.hidden = !months[key]?.length;
    btn.setAttribute('aria-pressed', String(visible.includes(key)));
    btn.disabled = visible.length === 1 && visible[0] === key;
  });
}

function setMonthLines(chart, months, visible, metric, target, label) {
  const datasets = ACTIVE_MONTHS.filter(m => visible.includes(m.key)).map(m => ({
    label: m.label,
    data: months[m.key].map(day => ({
      x: Number(day.date.slice(8)), y: metric === 'calories'
        ? energyValue(day.date >= MAINTENANCE_START ? effectiveCalories(day) : day.calories) : day[metric], date: day.date
    })),
    borderColor: m.color, backgroundColor: m.bg, tension: 0.25, pointRadius: 3, pointHoverRadius: 6, borderWidth: 2, spanGaps: 1
  }));
  const dates = datasets.flatMap(ds => ds.data.map(point => point.x));
  const start = dates.length ? Math.min(...dates, 30) : 1;
  const end = Math.max(start + 1, ...dates);
  chart.options.scales.x.min = start;
  chart.options.scales.x.max = end;
  chart.options.scales.x.ticks.maxTicksLimit = isMobileChartViewport() ? 8 : 16;
  if (target == null && metric === 'calories') {
    for (const line of [...datasets]) {
      for (const phase of new Set(line.data.map(p => phaseOn(p.date)))) {
        const points = line.data.filter(p => phaseOn(p.date) === phase).map(({ x, date }) => {
          const value = phase === 'cut' ? goals.calories : phaseCalorieBand(date).target;
          return { x, y: value == null ? null : energyValue(value) };
        });
        datasets.push({ label: `${line.label} · ${PHASE_LABELS[phase]} target`, data: points,
          borderColor: phase === 'maintenance' ? HERO_PHASES.maintenance.color : line.borderColor,
          borderDash: [6, 4], pointRadius: points.length === 1 ? 3 : 0, borderWidth: 1.5 });
      }
    }
  } else datasets.push({
    label, data: [{ x: start, y: target }, { x: end, y: target }],
    borderColor: resolvedTheme() === 'light' ? '#b45309' : '#fbbf24', borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5
  });
  chart.data.datasets = datasets;
}

function updateCaloriesChart(months) {
  const chart = allCharts.caloriesChart;
  const view = calorieMonthView(months, calorieMode, chosenMonths);
  syncMonthButtons('calToggles', months, view.visible);
  document.querySelectorAll('#calModes button').forEach(btn => {
    const selected = btn.dataset.mode === view.mode;
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-pressed', String(selected));
    if (btn.dataset.mode === 'compare') {
      btn.disabled = !view.canCompare;
      btn.title = view.canCompare ? 'Include the previous calendar month' : 'Include dates from the previous month to compare';
    }
  });
  const summary = document.getElementById('calSummary');
  const selected = ACTIVE_MONTHS.filter(m => view.visible.includes(m.key));
  const hasBands = selected.some(m => months[m.key].some(d => d.date >= MAINTENANCE_START));
  summary.innerHTML = selected.map(m => {
    const days = months[m.key];
    const average = buildMean(days.map(d => d.date >= MAINTENANCE_START ? effectiveCalories(d) : d.calories));
    return `<span style="--month-color:${m.color}">${m.longLabel} · ${energyLabel(average)}/day</span>`;
  }).join('') + (hasBands
    ? '<span class="cal-target">Dashed lines show phase targets. Drinks count from Dec 29, 2026.</span>'
    : `<span class="cal-target">Cut target · ${energyLabel(goals.calories)}</span>`);
  setMonthLines(chart, months, view.visible, 'calories', hasBands ? null : energyValue(goals.calories), 'Target');
  const bounds = calcAxisBounds(chart.data.datasets.flatMap(ds => ds.data.map(point => point.y)), useMetric ? 400 : 250);
  const step = useMetric ? 250 : 100;
  chart.options.plugins.tooltip.callbacks.label = ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y.toLocaleString()} ${energyUnit()}`;
  chart.options.scales.y.min = Math.max(0, Math.floor(bounds.min / step) * step);
  chart.options.scales.y.max = Math.ceil(bounds.max / step) * step;
  chart.options.scales.y.ticks.callback = v => `${v.toLocaleString()} ${energyUnit()}`;
  chart.update();
}

function updateWaterfallChart(days) {
  const compact = isCompactMobileViewport();
  const chart = allCharts.waterfallChart;
  const balance = energyBalanceSummary(days);
  const baseTDEE = balance?.maintenance;
  const view = balance?.daily ?? [];
  const title = document.getElementById('waterfallTitle');
  const source = balance?.tdeeSource === 'bayesian_timeline' ? 'Rolling Bayesian'
    : balance?.tdeeSource === 'bayesian_historical' ? 'Full-range Bayesian' : 'Estimated';
  const interval = !compact && balance?.rangeLow != null && balance?.rangeHigh != null
    ? ` (${energyLabel(balance.rangeLow)}–${energyLabel(balance.rangeHigh)})` : '';
  title.textContent = balance
    ? `Cumulative Calorie Deficit · ${source} TDEE ~${energyLabel(baseTDEE)}${interval}`
    : 'Cumulative Calorie Deficit · No data';
  const viewByDate = Object.fromEntries(view.map(d => [d.date, d]));
  const dateKeys = chartDateKeysFor(view.map(d => d.date));
  const keyedView = dateKeys.map(date => viewByDate[date] || null);
  chart.data.labels = dateKeys.map(date => date.slice(5));
  chart.data.datasets[0].data = keyedView.map(d => d ? energyValue(d.cum) : null);
  chart.data.datasets[0].backgroundColor = keyedView.map(d => d && d.cum >= 0 ? 'rgba(52,211,153,0.7)' : 'rgba(248,113,113,0.7)');
  chart.data.datasets[1].data = keyedView.map(d => d ? energyValue(d.delta) : null);
  chart.data.datasets[1].pointRadius = keyedView.map(d => !d ? 0 : compact ? (Math.abs(d.delta) > 800 ? 3.5 : 1.8) : (Math.abs(d.delta) > 800 ? 5 : 3));
  chart.data.datasets[1].pointBackgroundColor = keyedView.map(d => d && d.delta >= 0 ? '#34d399' : '#f87171');
  chart.options.plugins.legend.display = !compact;
  chart.options.plugins.rangeHighlights = vacationHighlightConfig(dateKeys);
  chart.options.onClick = (evt, elements) => {
    const point = keyedView[elements?.[0]?.index];
    if (point) openPanel(point.date);
  };
  chart.options.plugins.tooltip.callbacks.title = ctx => dateKeys[ctx[0].dataIndex] || '';
  chart.options.plugins.tooltip.callbacks.label = ctx => {
    const d = keyedView[ctx.dataIndex];
    if (!d) return '';
    if (ctx.datasetIndex === 0) {
      const eqLbs = Math.abs(d.cum) / 3500;
      return [` Cumulative: ${energyLabel(d.cum)}`, ` ≈ ${weightValue(eqLbs)} ${weightUnit()} equivalent`];
    }
    return [` Today: ${energyLabel(d.delta)}`, ` Ate ~${energyLabel(d.totalCalories)} incl. est. drinks vs ~${energyLabel(baseTDEE)} TDEE`];
  };
  chart.options.scales.y.title.text = `Cumulative (${energyUnit()})`;
  chart.options.scales.y.ticks.callback = v => `${v.toLocaleString()} ${energyUnit()}`;
  chart.options.scales.y2.title.text = `Daily (${energyUnit()})`;
  chart.options.scales.y2.ticks.callback = v => `${v > 0 ? '+' : ''}${v.toLocaleString()} ${energyUnit()}`;
  chart.options.scales.x.ticks.maxTicksLimit = compact ? 6 : 20;
  chart.options.scales.x.ticks.minRotation = compact ? 42 : 0;
  chart.options.scales.x.ticks.maxRotation = compact ? 42 : 50;
  chart.options.scales.y.title.display = !compact;
  chart.options.scales.y2.title.display = !compact;
  chart.update();
}

function updateMacroChart(months) {
  const metricLabels = { protein: 'Daily Protein (g)', carbs: 'Daily Carbs (g)', fat: 'Daily Fat (g)' };
  document.getElementById('macroChartTitle').textContent = metricLabels[currentMetric];
  const chart = allCharts.macroChart;
  const available = ACTIVE_MONTHS.filter(m => months[m.key]?.length);
  const visible = ACTIVE_MONTHS.filter((m, index) => months[m.key]?.length && macroVisibility[index]).map(m => m.key);
  if (!visible.length && available.length) {
    const latest = available.at(-1);
    macroVisibility[ACTIVE_MONTHS.indexOf(latest)] = true;
    visible.push(latest.key);
  }
  syncMonthButtons('macroToggles', months, visible);
  const goal = currentMetric === 'protein' ? currentProteinGoal(Object.values(months).flat()) : goals[currentMetric];
  const bounds = metricBounds[currentMetric];
  setMonthLines(chart, months, visible, currentMetric, goal, `Goal (${goal}g)`);
  chart.options.plugins.tooltip.callbacks.label = ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y}g`;
  const values = chart.data.datasets.flatMap(ds => ds.data.map(point => point.y));
  chart.options.scales.y.min = Math.min(bounds.min, ...values);
  chart.options.scales.y.max = Math.max(bounds.max, ...values);
  chart.options.scales.y.ticks.callback = v => `${v}g`;
  chart.update();
}

function updateMacroStackedChart(days) {
  const chart = allCharts.macroStackedChart;
  const splits = days.map(macroSplitForDay);
  const splitByDate = Object.fromEntries(days.map((d, index) => [d.date, splits[index]]));
  const dateKeys = chartDateKeysFor(days.map(d => d.date));
  const keyedSplits = dateKeys.map(date => splitByDate[date] || null);
  chart.data.labels = dateKeys.map(date => date.slice(5));
  chart.data.datasets[0].data = keyedSplits.map(d => d?.proteinPct ?? null);
  chart.data.datasets[1].data = keyedSplits.map(d => d?.carbsPct ?? null);
  chart.data.datasets[2].data = keyedSplits.map(d => d?.fatPct ?? null);
  chart.options.plugins.rangeHighlights = vacationHighlightConfig(dateKeys);
  chart.options.plugins.tooltip.callbacks.title = ctx => dateKeys[ctx[0].dataIndex] || '';
  chart.options.plugins.tooltip.callbacks.label = ctx => {
    const split = keyedSplits[ctx.dataIndex];
    if (!split) return '';
    if (ctx.datasetIndex === 0) return ` Protein: ${split.proteinPct}% (${energyLabel(split.proteinKcal)})`;
    if (ctx.datasetIndex === 1) return ` Carbs: ${split.carbsPct}% (${energyLabel(split.carbsKcal)})`;
    return ` Fat: ${split.fatPct}% (${energyLabel(split.fatKcal)})`;
  };
  chart.options.plugins.tooltip.callbacks.afterBody = ctx => {
    const split = keyedSplits[ctx[0].dataIndex];
    return split ? [` Total from macros: ${energyLabel(split.totalKcal)}`] : [];
  };
  chart.options.scales.y.min = 0;
  chart.options.scales.y.max = 100;
  chart.options.scales.y.ticks.stepSize = 10;
  chart.options.scales.y.ticks.callback = v => `${v}%`;
  chart.update();
}

function updateDonutCharts(months) {
  ACTIVE_MONTHS.map(m => ['donut' + m.key, m.key]).forEach(([id, month]) => {
    const chart = allCharts[id];
    const days = months[month];
    if (!chart || !days?.length) return;
    const pCal = avg(days, 'protein') * 4;
    const cCal = avg(days, 'carbs') * 4;
    const fCal = avg(days, 'fat') * 9;
    const total = pCal + cCal + fCal || 1;
    chart.data.labels = [`Protein (${((pCal / total) * 100).toFixed(0)}%)`, `Carbs (${((cCal / total) * 100).toFixed(0)}%)`, `Fat (${((fCal / total) * 100).toFixed(0)}%)`];
    chart.data.datasets[0].data = [energyValue(pCal), energyValue(cCal), energyValue(fCal)];
    chart.options.plugins.tooltip.callbacks.label = ctx => ` ${ctx.label}: ${ctx.parsed.toLocaleString()} ${energyUnit()}`;
    chart.update();
  });
}

function updateSimpleMonthBars() {
  const liftingChart = Chart.getChart(document.getElementById('liftingChart'));
  const drinksChart = Chart.getChart(document.getElementById('drinksChart'));
  const activityMonths = calendarActivityMonthBuckets();
  liftingChart.data.datasets[0].data = ACTIVE_MONTHS.map(m => liftDayCount(activityMonths[m.key] || []));
  drinksChart.data.datasets[0].data = ACTIVE_MONTHS.map(m => drinkDayCount(activityMonths[m.key] || []));
  liftingChart.update();
  drinksChart.update();
}

function updateLiftRestChart(days) {
  const chart = allCharts.liftRestChart;
  const lift = days.filter(d => d.lifting === 'Y');
  const rest = days.filter(d => d.lifting !== 'Y');
  const rows = liftRestDeltaRows(days);
  chart.data.labels = rows.map(r => r.label);
  chart.data.datasets[0].label = `Lift vs Rest (lift n=${lift.length}, rest n=${rest.length})`;
  chart.data.datasets[0].data = rows.map(r => liftRestDisplayDelta(r.pctDelta));
  chart.data.datasets[0].backgroundColor = rows.map(r => r.pctDelta > 0 ? 'rgba(245,158,11,0.75)' : r.pctDelta < 0 ? 'rgba(248,113,113,0.75)' : 'rgba(148,163,184,0.7)');
  const bounds = calcAxisBounds(rows.map(r => r.pctDelta), 6);
  chart.options.plugins.tooltip.callbacks.label = ctx => {
    const row = rows[ctx.dataIndex];
    return ` Lift vs rest: ${row.pctDelta > 0 ? '+' : ''}${row.pctDelta}%`;
  };
  chart.options.plugins.tooltip.callbacks.afterBody = ctx => {
    const row = rows[ctx[0].dataIndex];
    return [
      ` Lift days: ${row.liftValue.toLocaleString()} ${row.unit}`,
      ` Rest days: ${row.restValue.toLocaleString()} ${row.unit}`,
      ` Raw delta: ${row.deltaRaw > 0 ? '+' : ''}${row.deltaRaw.toLocaleString()} ${row.unit}`
    ];
  };
  chart.options.scales.x.min = Math.min(-5, Math.floor(bounds.min / 5) * 5);
  chart.options.scales.x.max = Math.max(5, Math.ceil(bounds.max / 5) * 5);
  chart.update();
}

function updateAdherenceChart(days) {
  document.getElementById('adherenceBasis').textContent = [
    days.some(d => d.date < MAINTENANCE_START) && `Cut days count at or below ${energyLabel(goals.calories)} from food.`,
    days.some(d => phaseOn(d.date) === 'maintenance') && `Dec 29–31 count within ±${energyLabel(BUILD_TOLERANCE)} of maintenance including drinks.`,
    days.some(d => d.date >= BUILD_START) && `Build days count within ±${energyLabel(BUILD_TOLERANCE)} of that day's target, including drinks.`
  ].filter(Boolean).join(' ');
  const chart = allCharts.adherenceChart;
  const adh = rollingAdherence(days);
  if (adh) {
    chart.data.labels = adh.labels;
    chart.data.datasets[0].data = adh.calHit;
    chart.data.datasets[1].data = adh.proHit;
  } else {
    chart.data.labels = [];
    chart.data.datasets[0].data = [];
    chart.data.datasets[1].data = [];
  }
  chart.update();
}

function renderDeficitLagInsight(days) {
  const el = document.getElementById('deficitLagInsight');
  if (!el) return;
  const lag = deficitToScaleLag(days);
  if (!lag) { el.innerHTML = ''; return; }
  const peak = lag.strongest;
  // Convert r to a "signal strength" 0–100 for intuition (|r| of 0.3+ is strong for noisy bio data)
  const strength = Math.min(100, Math.round(Math.abs(peak.r) / 0.3 * 100));
  const strengthLabel = strength >= 80 ? 'Strong' : strength >= 40 ? 'Moderate' : 'Weak';
  const strengthColor = strength >= 80 ? 'var(--col-green)' : strength >= 40 ? 'var(--col-amber)' : 'var(--col-red)';

  // Build a simple timeline visualization
  const dotsHtml = lag.lags.map(l => {
    const isStrongest = l.lag === peak.lag;
    const opacity = Math.max(0.15, Math.abs(l.r) / 0.3);
    const size = isStrongest ? 32 : 20;
    const bg = isStrongest ? 'rgba(251,191,36,0.9)' : `rgba(100,116,139,${opacity})`;
    const border = isStrongest ? '2px solid rgba(251,191,36,1)' : '2px solid transparent';
    const labelColor = isStrongest ? '#fbbf24' : 'var(--text-faint)';
    return `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
      <div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};border:${border};"></div>
      <span style="font-size:11px;color:${labelColor};font-weight:${isStrongest ? '600' : '400'};">${l.lag}d</span>
    </div>`;
  }).join('');

  el.innerHTML = `
    <div style="padding:14px 16px;border-radius:10px;background:var(--card-bg);font-size:13px;">
      <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:10px;">
        <strong>When does a deficit show on the scale?</strong>
        <span style="color:${strengthColor};font-size:12px;">${strengthLabel} signal</span>
      </div>
      <div style="display:flex;align-items:center;gap:2px;margin-bottom:8px;">
        <span style="font-size:11px;color:var(--text-faint);margin-right:6px;">Deficit day</span>
        <div style="flex:1;display:flex;align-items:center;justify-content:space-around;position:relative;">
          <div style="position:absolute;top:50%;left:0;right:0;height:2px;background:var(--border);transform:translateY(-50%);z-index:0;"></div>
          ${dotsHtml}
        </div>
        <span style="font-size:11px;color:var(--text-faint);margin-left:6px;">Scale</span>
      </div>
      <div style="font-size:12px;color:var(--text-muted);">Your deficit takes about <strong>${peak.lag} day${peak.lag > 1 ? 's' : ''}</strong> to show up on the scale. Don't read too much into weigh-ins sooner than that.</div>
    </div>`;
}

function updateFoodFreqChart(days) {
  const chart = allCharts.foodFreqChart;
  const foodFreqs = foodFrequency(days).slice(0, 20);
  const prevDays = getPreviousPeriodDays();
  const prevFoodMap = {};
  if (prevDays.length) {
    foodFrequency(prevDays).forEach(([food, count]) => { prevFoodMap[food] = count; });
  }

  // Compute average calorie day when each food appears
  const foodCalAssoc = {};
  foodFreqs.forEach(([food]) => {
    const daysWithFood = days.filter(d => d.notes && d.notes.toLowerCase().includes(food.toLowerCase()));
    const daysWithoutFood = days.filter(d => !d.notes || !d.notes.toLowerCase().includes(food.toLowerCase()));
    foodCalAssoc[food] = {
      withAvg: daysWithFood.length ? Math.round(daysWithFood.reduce((s, d) => s + d.calories, 0) / daysWithFood.length) : 0,
      withoutAvg: daysWithoutFood.length ? Math.round(daysWithoutFood.reduce((s, d) => s + d.calories, 0) / daysWithoutFood.length) : 0,
      count: daysWithFood.length
    };
  });

  chart.data.labels = foodFreqs.map(f => f[0].length > 30 ? f[0].slice(0, 28) + '…' : f[0]);
  chart.data.datasets[0].data = foodFreqs.map(f => f[1]);
  chart.data.datasets[0].backgroundColor = foodFreqs.map(f => isFoodProteinRich(f[0]) ? 'rgba(245,158,11,0.7)' : 'rgba(100,116,139,0.5)');
  chart.data.datasets[0].label = 'Current Range';

  // Add or update comparison dataset
  if (prevDays.length && chart.data.datasets.length < 2) {
    chart.data.datasets.push({
      label: 'Prior Period',
      data: [],
      backgroundColor: 'rgba(148,163,184,0.3)',
      borderColor: 'rgba(148,163,184,0.6)',
      borderWidth: 1
    });
  }
  if (prevDays.length && chart.data.datasets.length >= 2) {
    chart.data.datasets[1].data = foodFreqs.map(([food]) => prevFoodMap[food] || 0);
  } else if (chart.data.datasets.length >= 2) {
    chart.data.datasets.splice(1);
  }

  chart.options.plugins.tooltip.callbacks.label = ctx => {
    const food = foodFreqs[ctx.dataIndex]?.[0];
    if (!food) return '';
    if (ctx.datasetIndex === 1) {
      const prevCount = prevFoodMap[food] || 0;
      return ` Prior period: ${prevCount} times in ${prevDays.length} days`;
    }
    const assoc = foodCalAssoc[food];
    const prevCount = prevFoodMap[food] || 0;
    const delta = prevDays.length ? ` (${ctx.parsed.x - prevCount >= 0 ? '+' : ''}${ctx.parsed.x - prevCount} vs prior)` : '';
    return [
      ` ${ctx.parsed.x} times in ${days.length} days${delta}`,
      ` Avg cal when eaten: ${energyLabel(assoc.withAvg)}`,
      ` Avg cal otherwise: ${energyLabel(assoc.withoutAvg)}`,
      ` Δ ${assoc.withAvg - assoc.withoutAvg > 0 ? '+' : ''}${energyLabel(assoc.withAvg - assoc.withoutAvg)}`
    ];
  };
  chart.update();
}

function updateSleepCharts(days) {
  const compact = isCompactMobileViewport();
  const recoveryChart = allCharts.recoveryChart;
  const scores = days.map(d => recoveryScore(d));
  const hasWhoopRecovery = days.some(d => recoveryByDate[d.date]?.recovery != null);
  recoveryChart.data.labels = days.map(d => d.date.slice(5));
  recoveryChart.data.datasets[0].data = scores;
  recoveryChart.data.datasets[0].pointRadius = scores.map(s => compact ? (s < 30 || s > 75 ? 4.5 : 2) : (s < 30 || s > 75 ? 6 : 3));
  recoveryChart.data.datasets[0].pointBackgroundColor = scores.map(s => perfColor(s));
  recoveryChart.data.datasets[1].data = rollingAvg(scores, 7);
  const hrvData = days.map(d => recoveryByDate[d.date]?.hrv ?? null);
  const hrvBaseline = rollingAvgMin(hrvData, 21, 7);
  recoveryChart.data.datasets[2].data = hrvData;
  recoveryChart.data.datasets[3].data = hrvBaseline;
  const hasHrv = hrvData.some(v => v !== null);
  recoveryChart.options.scales.yHrv.display = hasHrv;
  recoveryChart.options.scales.yHrv.title.display = hasHrv;
  recoveryChart.options.plugins.legend.display = !compact;
  recoveryChart.options.scales.x.ticks.maxTicksLimit = compact ? 6 : 20;
  recoveryChart.options.scales.x.ticks.minRotation = compact ? 42 : 0;
  recoveryChart.options.scales.x.ticks.maxRotation = compact ? 42 : 50;
  recoveryChart.options.onClick = (evt, elements) => { if (elements.length) openPanel(days[elements[0].index].date); };
  recoveryChart.options.plugins.tooltip.callbacks.title = ctx => days[ctx[0].dataIndex]?.date || '';
  recoveryChart.options.plugins.tooltip.callbacks.label = ctx => {
    if (ctx.datasetIndex === 1) return ` 7d avg: ${ctx.parsed.y.toFixed(0)}`;
    if (ctx.datasetIndex === 2) {
      const baseline = hrvBaseline[ctx.dataIndex];
      const delta = baseline != null && ctx.parsed.y != null ? ctx.parsed.y - baseline : null;
      return delta == null
        ? ` HRV: ${ctx.parsed.y?.toFixed(1)} ms`
        : [` HRV: ${ctx.parsed.y.toFixed(1)} ms`, ` vs 21d baseline: ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} ms`];
    }
    if (ctx.datasetIndex === 3) return ` HRV 21d baseline: ${ctx.parsed.y?.toFixed(1)} ms`;
    const d = days[ctx.dataIndex];
    const prev = prevDay(d.date);
    const source = recoveryByDate[d.date]?.recovery != null ? 'WHOOP' : 'Custom';
    return [` ${source} recovery: ${ctx.parsed.y}`, ` Sleep: ${d.perf}% perf, ${d.hours}h`, drinkDates.has(prev) ? ' 🍹 drank prev night' : ''];
  };
  recoveryChart.update();

  const recoveryTitle = document.querySelector('#recoveryChart')?.closest('.chart-card')?.querySelector('h3');
  if (recoveryTitle) recoveryTitle.textContent = compact ? '💪 Recovery + HRV' : '💪 Recovery + WHOOP HRV';
  const recoverySubtitle = document.getElementById('recoverySubtitle');
  if (recoverySubtitle) {
    const latestHrvIdx = [...hrvData.keys()].reverse().find(i => hrvData[i] != null);
    const latestHrv = latestHrvIdx != null ? hrvData[latestHrvIdx] : null;
    const latestBaseline = latestHrvIdx != null ? hrvBaseline[latestHrvIdx] : null;
    const delta = latestHrv != null && latestBaseline != null ? latestHrv - latestBaseline : null;
    const sourceCopy = hasWhoopRecovery ? 'Recovery line uses WHOOP recovery when present, otherwise your custom composite.' : 'Recovery line uses your custom composite score.';
    const hrvCopy = latestHrv == null
      ? 'HRV line appears when WHOOP HRV data is available.'
      : delta == null
        ? `Latest HRV: ${latestHrv.toFixed(1)} ms.`
        : `Latest HRV: ${latestHrv.toFixed(1)} ms (${delta >= 0 ? '+' : ''}${delta.toFixed(1)} vs 21d baseline).`;
    recoverySubtitle.textContent = compact ? hrvCopy : `${sourceCopy} ${hrvCopy}`;
  }

  if (!document.getElementById('sleepTrendShell').open) return;
  const sleepPerfChart = allCharts.sleepPerfChart;
  sleepPerfChart.data.labels = days.map(d => d.date.slice(5));
  sleepPerfChart.data.datasets[0].data = days.map(d => d.perf);
  sleepPerfChart.data.datasets[0].backgroundColor = days.map(d => perfColor(d.perf, 0.8));
  sleepPerfChart.options.onClick = (evt, elements) => { if (elements.length) openPanel(days[elements[0].index].date); };
  sleepPerfChart.options.plugins.tooltip.callbacks.title = ctx => days[ctx[0].dataIndex]?.date || '';
  sleepPerfChart.options.plugins.tooltip.callbacks.label = ctx => {
    const d = days[ctx.dataIndex];
    return [` Performance: ${d.perf}%`, ` Sleep: ${d.hours}h  Bedtime: ${d.bedtime}${drinkDates.has(prevDay(d.date)) ? ' 🍹 prev night' : ''}`];
  };
  sleepPerfChart.update();

  const sleepDurChart = allCharts.sleepDurChart;
  sleepDurChart.data.labels = days.map(d => d.date.slice(5));
  sleepDurChart.data.datasets[0].data = days.map(d => d.hours);
  sleepDurChart.data.datasets[0].pointBackgroundColor = days.map(d => perfColor(d.perf));
  sleepDurChart.options.onClick = (evt, elements) => { if (elements.length) openPanel(days[elements[0].index].date); };
  sleepDurChart.options.plugins.tooltip.callbacks.label = ctx => ` ${ctx.parsed.y.toFixed(1)}h sleep — ${days[ctx.dataIndex].perf}% performance`;
  sleepDurChart.update();

  const sleepStagesChart = Chart.getChart(document.getElementById('sleepStagesChart'));
  sleepStagesChart.data.labels = days.map(d => d.date.slice(5));
  sleepStagesChart.data.datasets[0].data = days.map(d => d.deep);
  sleepStagesChart.data.datasets[1].data = days.map(d => d.rem);
  sleepStagesChart.data.datasets[2].data = days.map(d => d.light);
  sleepStagesChart.update();

  const debtChart = allCharts.sleepDebtChart;
  const debt = sleepDebt(days);
  debtChart.data.labels = debt.map(d => d.date.slice(5));
  debtChart.data.datasets[0].data = debt.map(d => +d.debt.toFixed(1));
  debtChart.update();
}

function updateInsightCharts(days) {
  const macroDays = getFilteredDays();
  const { afterDrink, afterClean } = drinkSleepCohorts(macroDays, days);
  const drinkSleepChart = Chart.getChart(document.getElementById('drinkSleepChart'));
  const avgAfterDrink = afterDrink.length ? +(afterDrink.reduce((a, b) => a + b, 0) / afterDrink.length).toFixed(1) : null;
  const avgAfterClean = afterClean.length ? +(afterClean.reduce((a, b) => a + b, 0) / afterClean.length).toFixed(1) : null;
  drinkSleepChart.data.labels = [`After Drink (n=${afterDrink.length})`, `After Clean (n=${afterClean.length})`];
  drinkSleepChart.data.datasets[0].data = [avgAfterDrink, avgAfterClean];
  drinkSleepChart.update();

  const dowChart = Chart.getChart(document.getElementById('dowChart'));
  const dowAvg = dayOfWeekAverages(days);
  dowChart.data.datasets[0].data = dowAvg;
  dowChart.data.datasets[0].backgroundColor = dowAvg.map(v => perfColor(v, 0.8));
  dowChart.update();

}

function updateMoreSleepCharts(days) {
  const macroDays = getFilteredDays();
  const bedtimeChart = Chart.getChart(document.getElementById('bedtimeSleepScatter'));
  const bedtimePoints = days.map(d => {
    const hour = d.bedtime_hour > 12 ? d.bedtime_hour - 24 : d.bedtime_hour;
    return { x: hour, y: d.perf, date: d.date, bedtime: d.bedtime };
  });
  bedtimeChart.data.datasets[0].data = bedtimePoints.map(p => ({ x: p.x, y: p.y }));
  bedtimeChart.data.datasets[0].backgroundColor = bedtimePoints.map(p => perfColor(p.y, 0.7));
  bedtimeChart.options.plugins.tooltip.callbacks.label = ctx => {
    const p = bedtimePoints[ctx.dataIndex];
    return [` ${p.date}`, ` Bedtime: ${p.bedtime}`, ` Sleep: ${p.y}%`];
  };
  bedtimeChart.update();

  const bucketChart = Chart.getChart(document.getElementById('bedtimeBucketChart'));
  const buckets = bedtimeBuckets(days);
  bucketChart.data.labels = buckets.map(b => b.label);
  bucketChart.data.datasets[0].data = buckets.map(b => b.value);
  bucketChart.update();

  const respChart = Chart.getChart(document.getElementById('respRateChart'));
  respChart.data.labels = days.map(d => d.date.slice(5));
  respChart.data.datasets[0].data = days.map(d => d.resp);
  respChart.update();

  const calSleepChart = Chart.getChart(document.getElementById('calSleepScatterChart'));
  const scatter = sleepIntakePairs(macroDays, days).map(p => ({ x: energyValue(p.intake), y: p.perf, date: p.date }));
  calSleepChart.data.datasets[0].data = scatter.map(p => ({ x: p.x, y: p.y }));
  calSleepChart.data.datasets[0].backgroundColor = scatter.map(p => perfColor(p.y, 0.7));
  calSleepChart.options.plugins.tooltip.callbacks.label = ctx => {
    const p = scatter[ctx.dataIndex];
    return [` Wake date: ${p.date}`, ` Waking-day intake: ${p.x.toLocaleString()} ${energyUnit()}`, ` Sleep: ${p.y}%`];
  };
  calSleepChart.options.scales.x.title.text = `Food + alcohol (${energyUnit()})`;
  calSleepChart.options.scales.x.ticks.callback = v => `${v.toLocaleString()} ${energyUnit()}`;
  calSleepChart.update();

  const annotatedChart = Chart.getChart(document.getElementById('sleepAnnotatedChart'));
  annotatedChart.data.labels = days.map(d => d.date.slice(5));
  annotatedChart.data.datasets[0].data = days.map(d => d.perf);
  annotatedChart.data.datasets[0].pointRadius = days.map(d => drinkDates.has(prevDay(d.date)) || liftDates.has(prevDay(d.date)) ? 7 : 3);
  annotatedChart.data.datasets[0].pointStyle = days.map(d => {
    if (drinkDates.has(prevDay(d.date))) return 'triangle';
    if (liftDates.has(prevDay(d.date))) return 'rectRot';
    return 'circle';
  });
  annotatedChart.data.datasets[0].pointBackgroundColor = days.map(d => {
    if (drinkDates.has(prevDay(d.date))) return EVENT_COLORS.drink;
    if (liftDates.has(prevDay(d.date))) return EVENT_COLORS.lift;
    return EVENT_COLORS.normal;
  });
  annotatedChart.data.datasets[0].pointBorderColor = days.map(d => drinkDates.has(prevDay(d.date)) || liftDates.has(prevDay(d.date)) ? 'rgba(15,17,23,0.85)' : 'transparent');
  annotatedChart.data.datasets[0].pointBorderWidth = days.map(d => drinkDates.has(prevDay(d.date)) || liftDates.has(prevDay(d.date)) ? 1.5 : 0);
  annotatedChart.options.plugins.tooltip.callbacks.title = ctx => days[ctx[0].dataIndex]?.date || '';
  annotatedChart.options.plugins.tooltip.callbacks.label = ctx => {
    const d = days[ctx.dataIndex];
    const flags = [];
    if (drinkDates.has(prevDay(d.date))) flags.push('🍹 drank prev');
    if (liftDates.has(prevDay(d.date))) flags.push('🏋️ lifted previous day');
    return [` Perf: ${d.perf}%  Sleep: ${d.hours}h`, ...flags];
  };
  annotatedChart.update();
}

function updateStepsChart(days) {
  const chart = allCharts.stepsChart;
  if (!chart) return;
  const stats = stepStats(days);
  if (!stats) {
    chart.data.labels = [];
    chart.data.datasets[0].data = [];
    chart.data.datasets[0].backgroundColor = [];
    chart.data.datasets[1].data = [];
    chart.data.datasets[2].data = [];
    chart.data.datasets[3].data = [];
    chart.$stepDates = [];
    const count = days.filter(d => getStepForDate(d.date) != null).length;
    document.getElementById('stepStatCards').innerHTML =
      `<p class="step-empty">Step data for ${count} of ${days.length} days. Select a range with at least 3 recorded days to see step trends.</p>`;
    chart.update();
    return;
  }
  const segments = stats.allDates.map((date, index) => stepBarSegments(date, stats.allSteps[index], stats.goalSteps));
  chart.data.labels = stats.allLabels;
  chart.data.datasets[0].data = segments.map(segment => segment.regularSteps);
  chart.data.datasets[0].backgroundColor = segments.map(segment => segment.regularColor);
  chart.data.datasets[1].data = segments.map(segment => segment.urevoSteps);
  chart.data.datasets[2].data = [...Array(6).fill(null), ...stats.rollingAvg];
  chart.data.datasets[3].data = stats.allLabels.map(() => stats.goalSteps);
  chart.$stepDates = stats.allDates;
  chart.update();
  // Update step stat cards
  const el = document.getElementById('stepStatCards');
  if (el) {
    const trendArrow = stats.trendPerWeek > 200 ? '↑' : stats.trendPerWeek < -200 ? '↓' : '→';
    const trendColor = stats.trendPerWeek > 200 ? 'var(--col-green)' : stats.trendPerWeek < -200 ? 'var(--col-red)' : 'var(--col-amber)';
    el.innerHTML = `
      <div class="stat-card"><div class="stat-value">${stats.avg.toLocaleString()}</div><div class="stat-label">Avg steps/day</div></div>
      <div class="stat-card"><div class="stat-value">${stats.goalHit}%</div><div class="stat-label">Days ≥ 8k steps</div></div>
      <div class="stat-card"><div class="stat-value">${stats.max.toLocaleString()}</div><div class="stat-label">Best day</div></div>
      <div class="stat-card"><div class="stat-value" style="color:${trendColor}">${trendArrow} ${Math.abs(stats.trendPerWeek).toLocaleString()}</div><div class="stat-label">Trend (steps/wk)</div></div>
    `;
  }
}

function renderStepsCorrelations(days) {
  const el = document.getElementById('stepsCorrelationInsight');
  if (!el) return;
  const corr = stepsCorrelations(days, getFilteredSleep());
  if (!corr || corr.n_sleep < 5) { el.innerHTML = ''; return; }
  const fmtR = r => r == null ? '—' : (r > 0 ? '+' : '') + r.toFixed(2);
  const rColor = r => r == null ? 'var(--text-faint)' : Math.abs(r) >= 0.2 ? (r > 0 ? 'var(--col-green)' : 'var(--col-red)') : 'var(--col-amber)';

  const badges = [];

  // Steps ↔ sleep
  if (corr.r_sleep != null) {
    const dir = corr.r_sleep > 0 ? 'more steps → better sleep' : 'more steps → worse sleep';
    const strength = Math.abs(corr.r_sleep) >= 0.3 ? 'Strong' : Math.abs(corr.r_sleep) >= 0.1 ? 'Weak' : 'No';
    badges.push(`<div class="insight-badge" title="Pearson r = ${fmtR(corr.r_sleep)} across ${corr.n_sleep} nights">
      <span class="badge-icon">👣</span>
      <span><strong style="color:${rColor(corr.r_sleep)}">${strength} link: ${dir}</strong>
      ${corr.highSleepAvg != null && corr.lowSleepAvg != null
        ? ` — high-step days: ${corr.highSleepAvg}% sleep vs low-step: ${corr.lowSleepAvg}%`
        : ''} <span style="color:var(--text-faint);font-size:11px;">(r = ${fmtR(corr.r_sleep)})</span>
      </span>
    </div>`);
  }

  // Steps ↔ next-day weight
  if (corr.r_weight != null) {
    const dir = corr.r_weight < 0 ? 'more steps → lower next-day weight' : 'more steps → higher next-day weight';
    const strength = Math.abs(corr.r_weight) >= 0.2 ? 'Notable' : 'Weak';
    badges.push(`<div class="insight-badge" title="Pearson r = ${fmtR(corr.r_weight)} across ${corr.n_weight} transitions">
      <span class="badge-icon">⚖️</span>
      <span><strong style="color:${rColor(corr.r_weight)}">${strength}: ${dir}</strong>
      <span style="color:var(--text-faint);font-size:11px;">(r = ${fmtR(corr.r_weight)}, n=${corr.n_weight})</span>
      </span>
    </div>`);
  }

  // Step-adjusted TDEE note — use last day of filtered range (already ≤ yesterday)
  if (corr.avgSteps != null) {
    const lastDay = days[days.length - 1];
    const baseTDEE = historicalTDEEProfile(days).maintenance;
    const adjustedTDEE = lastDay ? stepAdjustedTDEE(baseTDEE, lastDay.date) : null;
    const delta = adjustedTDEE != null ? adjustedTDEE - baseTDEE : null;
    const stepRecord = lastDay ? getStepRecordForDate(lastDay.date) : null;
    const inclineCopy = stepRecord?.inclineSteps
      ? `, including ~${energyLabel(stepRecord.inclineExtraKcal)} from ${stepRecord.inclineSteps.toLocaleString()} UREVO steps at ${stepRecord.inclinePct}% incline`
      : '';
    if (delta != null && Math.abs(delta) > 20) {
      badges.push(`<div class="insight-badge">
        <span class="badge-icon">🔥</span>
        <span><strong>Steps activity term (${lastDay.date.slice(5)}): ${delta > 0 ? '+' : ''}${Math.round(delta)} ${energyUnit()}/day</strong>
        — based on ${getStepForDate(lastDay.date)?.toLocaleString() ?? '—'} steps that day${inclineCopy}, and already factored into the ~${energyLabel(baseTDEE)} TDEE
        </span>
      </div>`);
    }
  }

  el.innerHTML = badges.length ? badges.join('') : '';
}

function refreshDashboard() {
  const compact = isCompactMobileViewport();
  let usingFallback = false;
  let filteredDays = getFilteredDays();
  let filteredSleep = getFilteredSleep();
  const rangeVacation = vacationRangeSummary(getRangeDays());
  if (!filteredDays.length) {
    suppressEventFilter = true;
    filteredDays = getFilteredDays();
    filteredSleep = getFilteredSleep();
    usingFallback = true;
  }
  const previousDays = getPreviousPeriodDays();
  const comparisonCopy = previousDays.length
    ? `compared with ${previousDays.length} prior days from ${compareModeLabel()}`
    : 'no prior period available for this range';
  if (activeTab === 'nutrition') nutritionMonths = monthBuckets(filteredDays);
  document.getElementById('headerSubtitle').innerHTML = `${currentRangeLabel()} &nbsp;|&nbsp; ${daysLeftInYearLabel()} &nbsp;|&nbsp; ${filteredDays.length} tracked days &nbsp;|&nbsp; ${filterLabel()} &nbsp;|&nbsp; ${comparisonCopy} &nbsp;|&nbsp; Click any data point for details`;
  renderDataFreshness();
  document.getElementById('controlSummary').textContent = usingFallback
    ? `No entries matched ${filterLabel()} inside this date range, so the dashboard is temporarily showing the full selected range. ${previousDays.length ? `Comparison still uses ${compareModeLabel()}.` : 'No prior period is available.'}${rangeVacation ? ` Vacation tag present: ${rangeVacation.spanText} (${rangeVacation.days} day${rangeVacation.days === 1 ? '' : 's'}), kept separate from baseline-cut maintenance cross-checks.` : ''}`
    : `Showing ${filterLabel()} in the selected range. ${previousDays.length ? `Comparing against ${compareModeLabel()}.` : 'No prior period is available; choose a shorter preset to enable comparisons.'}${rangeVacation ? ` Vacation tag present: ${rangeVacation.spanText} (${rangeVacation.days} day${rangeVacation.days === 1 ? '' : 's'}), kept separate from baseline-cut maintenance cross-checks.` : ''}`;
  const open = id => document.getElementById(id).open;
  try {
    if (activeTab === 'nutrition' && open('nutritionMoreShell')) prepareDonutCards(nutritionMonths);
    mountTabCharts(activeTab);
    attachChartZoomHandlers();
    if (activeTab === 'overview') {
      const phase = syncOverviewView();
      if (phase === 'maintenance') renderMaintenanceOverview(filteredDays);
      else if (phase === 'build') renderBuildOverview(filteredDays);
      else renderExecutiveSummary();
      if (open('weeklyReportShell')) renderWeeklyReport();
    } else if (activeTab === 'progress') {
      if (open('progressHeatmapShell')) renderHeatmap();
      renderForecastAccuracy();
      if (open('progressMonthlyShell')) {
        renderStatCards();
        renderHighlights();
      }
      updateWeightChart(filteredDays);
      updateAdjustedWeightViewChart(filteredDays);
      updateBodyCompChart(filteredDays);
      if (open('progressGlycogenShell')) updateGlycogenChart(filteredDays);
      if (open('progressStepsShell')) {
        updateStepsChart(filteredDays);
        renderStepsCorrelations(filteredDays);
      }
      const bodyCompTitle = document.getElementById('bodyCompChart').closest('.chart-card').querySelector('h3');
      bodyCompTitle.textContent = compact ? 'DXA Body Composition Estimate' : 'DXA-Anchored Body Composition Estimate (Fat vs Lean Mass)';
    } else if (activeTab === 'nutrition') {
      updateCaloriesChart(nutritionMonths);
      updateWaterfallChart(filteredDays);
      if (open('nutritionTrendShell')) {
        updateMacroChart(nutritionMonths);
        updateAdherenceChart(filteredDays);
        renderDeficitLagInsight(filteredDays);
      }
      if (open('nutritionMoreShell')) {
        updateMacroStackedChart(filteredDays);
        updateDonutCharts(nutritionMonths);
        updateSimpleMonthBars();
        updateLiftRestChart(filteredDays);
        updateFoodFreqChart(filteredDays);
      }
    } else if (activeTab === 'sleep') {
      renderSleepStatCards();
      updateSleepCharts(filteredSleep);
      if (open('sleepInsightShell')) {
        renderSleepInsights();
        updateInsightCharts(filteredSleep);
      }
      if (open('sleepMoreShell')) updateMoreSleepCharts(filteredSleep);
    } else if (activeTab === 'explore') {
      if (open('exploreScenarioModule')) {
        refreshScenario();
        renderPersonalPlanning();
      }
      if (open('exploreSuccessfulWeeksModule')) renderSuccessfulWeeks();
      if (open('exploreCorrModule')) renderCorrMatrix();
      if (open('exploreTrendModule') || open('exploreAuditModule') || open('exploreFoodModule')) {
        renderExploreDiagnostics();
      }
    }
    syncControlsFromState();
  } finally {
    suppressEventFilter = false;
  }
}

function refreshScenario() {
  const scenarioDefaults = getScenarioDefaults(getRangeDays(), getSleepForDaysUnfiltered(getRangeDays()));
  if (!scenarioFormInitialized) {
    setScenarioInputs({ ...scenarioDefaults.current, weeks: scenarioWeeks() });
    scenarioPreset = 'current';
    scenarioFormInitialized = true;
  } else if (scenarioPreset && scenarioDefaults[scenarioPreset]) {
    setScenarioInputs({ ...scenarioDefaults[scenarioPreset], weeks: scenarioWeeks() });
  }
  syncScenarioPresetButtons();
  runScenarioPlanner();
}

function renderDataFreshness() {
  const statuses = dashboardFreshnessStatuses();
  const freshness = document.getElementById('dataFreshness');
  const warning = document.getElementById('dataFreshnessWarning');
  if (!freshness || !warning) return;

  freshness.replaceChildren(...statuses.map(status => {
    const item = document.createElement('span');
    item.className = `data-freshness-item${status.stale ? ' stale' : ''}`;
    const age = status.ageDays == null ? '' : ` (${status.ageDays}d old)`;
    item.textContent = status.latestDate
      ? `${status.label} through ${formatShortDate(status.latestDate)}${status.stale ? age : ''}`
      : `${status.label} unavailable`;
    return item;
  }));

  const stale = statuses.filter(status => status.stale);
  warning.hidden = stale.length === 0;
  warning.textContent = stale.length
    ? `Data warning: ${stale.map(status => status.latestDate
      ? `${status.label.toLowerCase()} last updated ${formatShortDate(status.latestDate)} (${status.ageDays} days ago)`
      : `${status.label.toLowerCase()} has no records`).join('; ')}.`
    : '';
}

// =====================================================================
// INIT
// =====================================================================
function pageBuildVersion() {
  const raw = document.lastModified;
  if (!raw) return null;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return null;
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

const PAGE_BUILD_VERSION = pageBuildVersion();
document.title = `Macros/Sleep Dashboard · Build ${PAGE_BUILD_VERSION || BUILD_VERSION}`;
document.getElementById('buildStamp').textContent = PAGE_BUILD_VERSION && PAGE_BUILD_VERSION !== BUILD_VERSION
  ? `Build ${PAGE_BUILD_VERSION} · Data ${BUILD_VERSION}`
  : `Data ${BUILD_VERSION}`;
renderAnnotations();
syncSettingsForm();
applyTheme(themePreference);
rangeStartEl.max = Math.max(0, allDates.length - 1);
rangeEndEl.max = Math.max(0, allDates.length - 1);
if (activeRangePreset) {
  const presetRange = rangeIndicesForPreset(activeRangePreset);
  rangeStartEl.value = presetRange.start;
  rangeEndEl.value = presetRange.end;
} else {
  if (typeof persistedState.rangeStart === 'number') rangeStartEl.value = persistedState.rangeStart;
  if (!persistedState.followLatest && typeof persistedState.rangeEnd === 'number') {
    const persistedEndDate = allDates[persistedState.rangeEnd] || null;
    rangeEndEl.value = persistedEndDate === LEGACY_DEFAULT_RANGE_END ? defaultEndIdx : persistedState.rangeEnd;
  } else {
    rangeEndEl.value = defaultEndIdx;
  }
}
if (typeof persistedState.compareMode === 'string') compareMode = persistedState.compareMode;
if (typeof persistedState.eventFilter === 'string') eventFilter = persistedState.eventFilter;
activeTab = Object.hasOwn(TAB_CHROME, persistedState.activeTab) ? persistedState.activeTab : 'overview';
updateRangeLabels();
applyActiveTab();
syncResponsiveLayout();
document.querySelectorAll('.mobile-detail-shell, .advanced-shell, .explore-module').forEach(shell => {
  sectionState.set(shell, shell.open);
  shell.addEventListener('toggle', () => {
    if (sectionState.get(shell) === shell.open) return;
    sectionState.set(shell, shell.open);
    if (shell.open && shell.closest('[data-tab-section]')?.dataset.tabSection === activeTab) refreshDashboard();
  });
});
let _responsiveRefresh = null;
let layoutWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === layoutWidth) return;
  layoutWidth = window.innerWidth;
  syncResponsiveLayout();
  clearTimeout(_responsiveRefresh);
  _responsiveRefresh = setTimeout(refreshDashboard, 120);
});
window.addEventListener('scroll', () => {
  document.getElementById('backToTopBtn').classList.toggle('show', window.scrollY > 640);
});

bindBuildControls();
bindForecastAccuracy();
refreshDashboard();
console.log('Dashboard v4 loaded with decision-support analysis and live filters.');
