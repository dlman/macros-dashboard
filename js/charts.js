// =====================================================================
// CHART DEFAULTS
// =====================================================================
function isMobileChartViewport() {
  return window.matchMedia?.('(max-width: 640px)')?.matches ?? false;
}

function compactTooltipText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function mobileExternalTooltip({ chart, tooltip }) {
  if (!isMobileChartViewport()) return;
  const wrapper = chart.canvas.closest('.chart-wrapper, .hero-chart');
  if (!wrapper) return;
  const parent = wrapper.parentElement || wrapper;
  let readout = parent.querySelector(':scope > .chart-mobile-readout');
  if (!readout) {
    readout = document.createElement('div');
    readout.className = 'chart-mobile-readout';
    parent.insertBefore(readout, wrapper.nextSibling);
  }
  if (!tooltip || tooltip.opacity === 0) {
    readout.classList.remove('show');
    readout.innerHTML = '';
    return;
  }
  const title = compactTooltipText(tooltip.title?.[0]);
  const bodyLines = (tooltip.body || [])
    .flatMap(item => item.lines || [])
    .map(compactTooltipText)
    .filter(Boolean)
    .slice(0, 2);
  const footerLines = (tooltip.footer || [])
    .map(compactTooltipText)
    .filter(Boolean)
    .slice(0, Math.max(0, 3 - bodyLines.length));
  const lines = [...bodyLines, ...footerLines];
  if (!title && !lines.length) {
    readout.classList.remove('show');
    readout.innerHTML = '';
    return;
  }
  readout.innerHTML = `
    ${title ? `<div class="chart-mobile-readout-title">${title}</div>` : ''}
    ${lines.map(line => `<div class="chart-mobile-readout-line">${line}</div>`).join('')}
  `;
  readout.classList.add('show');
}

function mobileAwareTooltip(options = {}) {
  const compact = isMobileChartViewport();
  return {
    enabled: !compact,
    external: compact ? mobileExternalTooltip : undefined,
    backgroundColor: '#1e2535',
    titleColor: '#e2e8f0',
    bodyColor: '#94a3b8',
    borderColor: '#2d3748',
    borderWidth: 1,
    displayColors: !compact,
    titleFont: { size: compact ? 11 : 12, weight: '700' },
    bodyFont: { size: compact ? 10 : 12 },
    footerFont: { size: compact ? 10 : 12 },
    padding: compact ? 8 : 10,
    boxPadding: compact ? 2 : 4,
    caretSize: compact ? 0 : 5,
    cornerRadius: compact ? 6 : 8,
    multiKeyBackground: '#1e2535',
    bodySpacing: compact ? 2 : 4,
    titleSpacing: compact ? 2 : 4,
    titleMarginBottom: compact ? 4 : 6,
    position: 'average',
    callbacks: {},
    ...options
  };
}

function chartDefaults() {
  return {
    responsive: true, maintainAspectRatio: false,
    animation: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? false : { duration: 180 },
    plugins: {
      legend: { display: false },
      tooltip: mobileAwareTooltip(),
      zoom: {
        limits: {
          x: { min: 'original', max: 'original', minRange: 2 },
          y: { min: 'original', max: 'original' },
          y2: { min: 'original', max: 'original' }
        },
        pan: {
          enabled: true,
          mode: 'x',
          modifierKey: 'shift',
          threshold: 8,
          onPanComplete: ({ chart }) => window.updateChartZoomUi?.(chart)
        },
        zoom: {
          mode: 'x',
          wheel: { enabled: true, modifierKey: 'ctrl', speed: 0.08 },
          pinch: { enabled: true },
          drag: {
            enabled: true,
            threshold: 12,
            backgroundColor: 'rgba(56, 189, 248, 0.14)',
            borderColor: 'rgba(56, 189, 248, 0.72)',
            borderWidth: 1
          },
          onZoomComplete: ({ chart }) => window.updateChartZoomUi?.(chart)
        }
      }
    },
    scales: { x: { grid: GRID(), ticks: TICK() }, y: { grid: GRID(), ticks: TICK() } }
  };
}

// A canvas gets its Chart.js instance only on first opening its tab and section.
const allCharts = {};
const chartFactories = new Map();

function registerChart(id, factory) {
  chartFactories.set(id, factory);
}

function mountTabCharts(tab) {
  for (const canvas of document.querySelectorAll(`[data-tab-section="${tab}"] canvas`)) {
    const factory = chartFactories.get(canvas.id);
    if (!factory || allCharts[canvas.id] || canvas.closest('details:not([open]), [hidden]')) continue;
    allCharts[canvas.id] = factory(canvas);
  }
}

const scenarioGoalMarkerPlugin = {
  id: 'scenarioGoalMarker',
  afterDatasetsDraw(chart) {
    const config = chart?.options?.plugins?.scenarioGoalMarker;
    if (!config?.enabled) return;
    const xScale = chart.scales?.x;
    const yScale = chart.scales?.y;
    if (!xScale || !yScale) return;
    const labels = chart.data?.labels || [];
    if (!labels.length) return;

    const maxIndex = Math.max(0, labels.length - 1);
    const targetWeek = Math.max(0, Math.min(maxIndex, config.targetWeek ?? 0));
    const floorIdx = Math.floor(targetWeek);
    const ceilIdx = Math.min(maxIndex, Math.ceil(targetWeek));
    const startX = xScale.getPixelForValue(floorIdx);
    const endX = xScale.getPixelForValue(ceilIdx);
    const frac = ceilIdx === floorIdx ? 0 : (targetWeek - floorIdx) / (ceilIdx - floorIdx);
    const x = startX + ((endX - startX) * frac);
    const y = yScale.getPixelForValue(config.targetWeight);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(251,191,36,0.85)';
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = 'rgba(251,191,36,1)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const label = `${config.targetBfPct?.toFixed?.(1) ?? config.targetBfPct}% goal`;
    ctx.font = '12px -apple-system, BlinkMacSystemFont, sans-serif';
    const textWidth = ctx.measureText(label).width;
    const boxX = Math.min(Math.max(chartArea.left, x + 10), chartArea.right - textWidth - 16);
    const boxY = Math.max(chartArea.top + 6, y - 24);
    ctx.fillStyle = 'rgba(15,23,42,0.92)';
    ctx.fillRect(boxX - 6, boxY - 14, textWidth + 12, 20);
    ctx.fillStyle = 'rgba(251,191,36,0.98)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, boxX, boxY - 4);
    ctx.restore();
  }
};

const rangeHighlightPlugin = {
  id: 'rangeHighlight',
  beforeDatasetsDraw(chart) {
    const config = chart?.options?.plugins?.rangeHighlights;
    if (!config?.enabled) return;
    const ranges = Array.isArray(config.ranges) ? config.ranges : [];
    const markers = Array.isArray(config.markers) ? config.markers : [];
    if (!ranges.length && !markers.length) return;
    const xScale = chart.scales?.x;
    const chartArea = chart.chartArea;
    if (!xScale || !chartArea) return;
    const dateKeys = config.dateKeys || chart.data?.labels || [];
    if (!dateKeys.length) return;

    const dayNumber = dateStr => {
      const t = Date.parse(`${dateStr}T12:00:00`);
      return Number.isFinite(t) ? t / 86400000 : NaN;
    };
    const dateValues = dateKeys.map(dayNumber);
    const indexForDayValue = dayValue => {
      if (!dateValues.length || !Number.isFinite(dayValue)) return null;
      if (dateValues.length === 1) return 0;
      const lastIdx = dateValues.length - 1;
      if (dayValue <= dateValues[0]) {
        const gap = Math.max(1, dateValues[1] - dateValues[0]);
        return (dayValue - dateValues[0]) / gap;
      }
      if (dayValue >= dateValues[lastIdx]) {
        const gap = Math.max(1, dateValues[lastIdx] - dateValues[lastIdx - 1]);
        return lastIdx + ((dayValue - dateValues[lastIdx]) / gap);
      }
      for (let i = 0; i < lastIdx; i++) {
        const start = dateValues[i];
        const end = dateValues[i + 1];
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
        if (dayValue >= start && dayValue <= end) {
          return i + ((dayValue - start) / (end - start));
        }
      }
      return null;
    };
    const pixelForDayValue = dayValue => {
      const index = indexForDayValue(dayValue);
      if (!Number.isFinite(index)) return null;
      const pixel = xScale.getPixelForValue(index);
      return Number.isFinite(pixel) ? pixel : null;
    };

    const { ctx } = chart;
    ctx.save();
    const labels = [];
    const labelRows = [];
    const labelPadding = 6;
    const labelLeft = chartArea.left + labelPadding;
    const labelRight = chartArea.right - labelPadding;
    const labelWidth = labelRight - labelLeft;
    const drawLabel = (label, x, color, firstRow, centered = false) => {
      if (!label || labelWidth <= 0) return;
      ctx.font = '11px -apple-system, BlinkMacSystemFont, sans-serif';
      const width = Math.min(ctx.measureText(label).width, labelWidth);
      const preferred = centered ? x - width / 2
        : x + labelPadding + width <= labelRight ? x + labelPadding : x - labelPadding - width;
      const left = Math.max(labelLeft, Math.min(preferred, labelRight - width));
      const right = left + width;
      // Keep nearby labels legible without moving their date markers.
      let row = firstRow;
      while (labelRows[row]?.some(label => left < label.right + labelPadding && right + labelPadding > label.left)) row++;
      const top = chartArea.top + 7 + row * 17;
      if (top + 11 > chartArea.bottom) return;
      (labelRows[row] ??= []).push({ left, right });
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(label, left, top, labelWidth);
    };
    for (const range of ranges) {
      const startDay = dayNumber(range.start);
      const endDay = dayNumber(range.end);
      if (!Number.isFinite(startDay) || !Number.isFinite(endDay)) continue;
      const leftEdge = pixelForDayValue(startDay - 0.5);
      const rightEdge = pixelForDayValue(endDay + 0.5);
      if (!Number.isFinite(leftEdge) || !Number.isFinite(rightEdge)) continue;
      const bandLeft = Math.max(chartArea.left, Math.min(leftEdge, rightEdge));
      const bandRight = Math.min(chartArea.right, Math.max(leftEdge, rightEdge));
      if (bandRight <= bandLeft) continue;

      ctx.fillStyle = range.color || 'rgba(251,191,36,0.08)';
      ctx.fillRect(bandLeft, chartArea.top, bandRight - bandLeft, chartArea.bottom - chartArea.top);

      const barTop = chartArea.top + 4;
      const barHeight = 16;
      ctx.fillStyle = range.accentColor || 'rgba(251,191,36,0.18)';
      ctx.fillRect(bandLeft, barTop, bandRight - bandLeft, barHeight);

      ctx.strokeStyle = range.innerStripeColor || 'rgba(251,191,36,0.12)';
      ctx.lineWidth = 1;
      for (let x = bandLeft + 8; x < bandRight; x += 10) {
        ctx.beginPath();
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();
      }

      ctx.strokeStyle = range.borderColor || 'rgba(251,191,36,0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bandLeft, chartArea.top);
      ctx.lineTo(bandLeft, chartArea.bottom);
      ctx.moveTo(bandRight, chartArea.top);
      ctx.lineTo(bandRight, chartArea.bottom);
      ctx.stroke();

      labels.push([range.label, (bandLeft + bandRight) / 2, range.labelColor || 'rgba(255,232,166,0.98)', 0, true]);
    }
    if (markers.length) {
      for (const marker of markers) {
        const markerDay = dayNumber(marker.date);
        const x = pixelForDayValue(markerDay);
        if (!Number.isFinite(x) || x < chartArea.left || x > chartArea.right) continue;
        const lineColor = marker.color || EVENT_COLORS.supplement || 'rgba(163,230,53,0.85)';
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();
        ctx.setLineDash([]);

        labels.push([marker.label, x, marker.labelColor || lineColor, 1]);
      }
    }
    labels.forEach(args => drawLabel(...args));
    ctx.restore();
  }
};

const HERO_PHASES = {
  cut: { label: 'Cut', color: '#4ba3ff' },
  maintenance: { label: 'Maintenance', shortLabel: 'Maint.', color: '#bd9bff', boundary: 'Dec 29' },
  build: { label: 'Maingain / lean bulk', shortLabel: 'Maingain', color: '#ff955e', boundary: 'Jan 1' }
};

function heroPhase(date) {
  return date >= '2026-01-01' && date < '2028-01-01' ? HERO_PHASES[phaseOn(date)] : null;
}

function heroPhaseBands(dates) {
  const bands = [];
  dates.forEach((date, index) => {
    const phase = heroPhase(date);
    if (!phase) return;
    const previous = bands.at(-1);
    if (previous?.label === phase.label) previous.last = index;
    else bands.push({ first: index, last: index, year: date.slice(0, 4), ...phase });
  });
  return bands;
}

// Keep boundaries halfway between dates during zoom and pan.
const heroPhasePlugin = {
  id: 'heroPhases',
  beforeDraw({ ctx, chartArea, scales, data }, _args, { bands }) {
    if (!bands?.length || !chartArea || !scales.x) return;
    const { left, right, top, bottom } = chartArea;
    const edge = index => (scales.x.getPixelForValue(index - 1) + scales.x.getPixelForValue(index)) / 2;
    const light = resolvedTheme() === 'light';
    ctx.save();
    ctx.font = `700 ${right - left < 400 ? 11 : 13}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let priorWidth = 0;
    for (const { first, last, year, label, shortLabel, color, boundary } of bands) {
      const start = first === 0 ? left : Math.max(left, edge(first));
      const end = last === data.labels.length - 1 ? right : Math.min(right, edge(last + 1));
      const width = end - start;
      if (width <= 0) continue;
      ctx.fillStyle = color;
      ctx.globalAlpha = light ? 0.23 : 0.31;
      ctx.fillRect(start, top, width, bottom - top);

      // Reserve a separate row above the data so labels never cover annotations.
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.roundRect(start, top - 28, width, 28, [start === left ? 6 : 0, end === right ? 6 : 0, 0, 0]);
      ctx.fill();
      const names = [`${year} · ${label}`];
      if (shortLabel) names.push(`${year} · ${shortLabel}`);
      names.push(label, shortLabel || label);
      const title = names.find(name => ctx.measureText(name).width + 12 <= width);
      ctx.fillStyle = '#0f172a';
      if (title) ctx.fillText(title, start + width / 2, top - 14);

      if (start > left) {
        // Keep the date off narrow headers where it would crowd the phase names.
        if (boundary && priorWidth >= 150 && width >= 250) {
          ctx.beginPath();
          ctx.roundRect(start - 29, top - 24, 58, 20, 10);
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(boundary, start, top - 14);
        }
        ctx.strokeStyle = light ? '#334155' : '#f8fafc';
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.8;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(start, top);
        ctx.lineTo(start, bottom);
        ctx.stroke();
      }
      priorWidth = width;
    }
    ctx.restore();
  }
};

const heroHoverMarkerPlugin = {
  id: 'heroHoverMarker',
  afterDatasetsDraw(chart) {
    const config = chart.options?.plugins?.heroHoverMarker;
    if (!config?.enabled) return;
    const active = chart.getActiveElements?.() || [];
    if (!active.length) return;
    const activeIndex = active[0].index;
    const xScale = chart.scales?.x;
    const chartArea = chart.chartArea;
    if (!xScale || !chartArea || activeIndex == null) return;
    const x = xScale.getPixelForValue(activeIndex);
    if (!Number.isFinite(x) || x < chartArea.left || x > chartArea.right) return;

    const { ctx } = chart;
    ctx.save();
    ctx.strokeStyle = 'rgba(226,232,240,0.52)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.setLineDash([]);

    chart.data.datasets.forEach((dataset, datasetIndex) => {
      if (dataset.hidden) return;
      const yValue = dataset.data?.[activeIndex];
      const yScale = chart.scales?.[dataset.yAxisID || 'y'];
      if (!yScale || !Number.isFinite(yValue)) return;
      const y = yScale.getPixelForValue(yValue);
      if (!Number.isFinite(y) || y < chartArea.top || y > chartArea.bottom) return;
      ctx.fillStyle = chart.getDatasetMeta(datasetIndex).dataset?.options.borderColor || '#e2e8f0';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, datasetIndex === 0 ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
    ctx.restore();
  }
};

Chart.register(rangeHighlightPlugin, heroHoverMarkerPlugin);

function vacationHighlightConfig(dateKeys) {
  if (!Array.isArray(dateKeys) || !dateKeys.length) return { enabled: false, ranges: [], dateKeys: [] };
  const chartStart = dateKeys[0];
  const chartEnd = dateKeys[dateKeys.length - 1];
  const vacationDays = [];
  for (let cursor = chartStart; cursor <= chartEnd; cursor = nextDayStr(cursor)) {
    if (isVacationDate(cursor)) vacationDays.push({ date: cursor });
  }
  const markers = supplementEvents
    .filter(event => event.date >= chartStart && event.date <= chartEnd)
    .map(event => ({
      date: event.date,
      label: event.label,
      color: EVENT_COLORS.supplement,
      labelColor: resolvedTheme() === 'light' ? '#3f6212' : '#d9f99d'
    }));
  if (!vacationDays.length && !markers.length) return { enabled: false, ranges: [], markers: [], dateKeys };
  const ranges = contiguousDateRanges(vacationDays)
    .map(span => ({
      start: span[0].date,
      end: span[span.length - 1].date,
      days: span.length
    }))
    .filter(span => span.end >= chartStart && span.start <= chartEnd)
    .map(span => ({
      start: span.start,
      end: span.end,
      label: span.days === 1 ? 'Vacation' : `Vacation ${span.days}d`,
      labelColor: resolvedTheme() === 'light' ? '#92400e' : '#ffe8a6',
      color: 'rgba(251,191,36,0.12)',
      accentColor: 'rgba(251,191,36,0.22)',
      innerStripeColor: 'rgba(251,191,36,0.08)',
      borderColor: 'rgba(251,191,36,0.34)'
    }));
  return { enabled: !!(ranges.length || markers.length), dateKeys, ranges, markers };
}

const macroTimelineDateKeys = allDays.map(d => d.date);
const sleepTimelineDateKeys = sleepData.map(d => d.date);

function sparklineOptions(color, min = undefined, max = undefined) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? false : { duration: 180 },
    plugins: { legend: { display: false }, tooltip: { ...chartDefaults().plugins.tooltip, displayColors: false, callbacks: {} } },
    scales: {
      x: { display: false, grid: { display: false } },
      y: { display: false, grid: { display: false }, min, max }
    },
    elements: { line: { tension: 0.35, borderWidth: 2.5 }, point: { radius: 0 } }
  };
}

registerChart('heroWeightChart', canvas => new Chart(canvas, {
  type: 'line',
  plugins: [heroPhasePlugin],
  data: { labels: [], datasets: [
    { label: 'Weight', data: [], borderColor: () => resolvedTheme() === 'light' ? '#047857' : '#34d399', backgroundColor: 'rgba(52,211,153,0.14)', fill: true, spanGaps: true, pointRadius: 0, pointHoverRadius: 4, pointHitRadius: 16 },
    { label: '7-day avg', data: [], borderColor: () => resolvedTheme() === 'light' ? '#b45309' : '#fbbf24', borderDash: [6, 4], fill: false, spanGaps: true, pointRadius: 0, pointHoverRadius: 3, pointHitRadius: 16 },
    { label: 'Expected lane lower', data: [], borderColor: 'transparent', backgroundColor: 'transparent', fill: false, spanGaps: true, pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0, order: 10 },
    { label: '30-day expected lane', data: [], borderColor: 'rgba(56,189,248,0.20)', backgroundColor: 'rgba(56,189,248,0.12)', fill: '-1', spanGaps: true, pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0, borderWidth: 1, order: 9 }
  ] },
  options: {
    ...chartDefaults(),
    layout: { padding: { top: 32 } },
    interaction: { mode: 'index', intersect: false, axis: 'x' },
    plugins: {
      ...chartDefaults().plugins,
      heroHoverMarker: { enabled: true },
      tooltip: { ...chartDefaults().plugins.tooltip, filter: item => item.dataset.label !== 'Expected lane lower', callbacks: {} }
    },
    scales: {
      x: { ...chartDefaults().scales.x, ticks: { ...TICK(), maxTicksLimit: isMobileChartViewport() ? 5 : 8 } },
      y: { ...chartDefaults().scales.y, ticks: { ...TICK(), maxTicksLimit: 5, callback: v => `${v} ${weightUnit()}` } }
    }
  }
}));

registerChart('trendDecompChart', canvas => new Chart(canvas, {
  type: 'bar',
  data: {
    labels: ['Scale change', 'Deficit-implied', 'Est. fat change', 'Est. non-fat change'],
    datasets: [{
      data: [],
      backgroundColor: ['rgba(56,189,248,0.72)', 'rgba(245,158,11,0.78)', 'rgba(248,113,113,0.76)', 'rgba(148,163,184,0.72)'],
      borderRadius: 10,
      borderSkipped: false
    }]
  },
  options: {
    ...chartDefaults(),
    indexAxis: 'y',
    plugins: {
      ...chartDefaults().plugins,
      legend: { display: false },
      tooltip: { ...chartDefaults().plugins.tooltip, callbacks: {} }
    },
    scales: {
      x: {
        ...chartDefaults().scales.x,
        ticks: { ...TICK(), callback: v => `${v} ${weightUnit()}` }
      },
      y: { ...chartDefaults().scales.y, ticks: TICK() }
    }
  }
}));

registerChart('scenarioForecastChart', canvas => new Chart(canvas, {
  type: 'line',
  data: { labels: [], datasets: [] },
  options: {
    ...chartDefaults(),
    interaction: { mode: 'index', intersect: false },
    elements: { line: { tension: 0.25, borderWidth: 2.2 }, point: { radius: 0, hoverRadius: 4 } },
    plugins: {
      ...chartDefaults().plugins,
      scenarioGoalMarker: { enabled: false },
      legend: {
        display: true,
        labels: {
          color: '#94a3b8',
          usePointStyle: true,
          boxWidth: 10,
          padding: 16
        }
      },
      tooltip: mobileAwareTooltip({
        filter: ctx => !isMobileChartViewport() || ctx.datasetIndex === 0 || ctx.datasetIndex === 1,
        callbacks: {}
      })
    },
    scales: {
      x: { ...chartDefaults().scales.x, ticks: { ...TICK(), maxTicksLimit: 8 } },
      y: { ...chartDefaults().scales.y, ticks: { ...TICK(), callback: v => `${v} ${weightUnit()}` } }
    }
  },
  plugins: [scenarioGoalMarkerPlugin]
}));

// =====================================================================
// TREND ARROWS & STAT CARDS
// =====================================================================
function renderStatCards() {
  const metrics = [
    { label: 'Avg Calories', key: 'calories', fmt: v => Math.round(v).toLocaleString(), goodDir: 'down' },
    { label: 'Avg Protein (g)', key: 'protein', fmt: v => Math.round(v), goodDir: 'up' },
    { label: 'Avg Carbs (g)', key: 'carbs', fmt: v => Math.round(v), goodDir: 'down' },
    { label: 'Avg Fat (g)', key: 'fat', fmt: v => Math.round(v), goodDir: 'down' },
  ];
  const perLb = [
    { label: `Protein / ${useMetric ? 'kg' : 'lb'} BW`, key: 'protein', fmt: v => v.toFixed(2) + ` g/${useMetric ? 'kg' : 'lb'}`, goodDir: 'up', perLb: true }
  ];

  const grid = document.getElementById('statGrid');
  const filtered = monthBuckets(getFilteredDays());
  grid.innerHTML = '';
  [...metrics, ...perLb].forEach(m => {
    const vals = ACTIVE_MONTHS.map(mo => {
      const d = filtered[mo.key];
      if (!d || !d.length) return null;
      if (m.perLb) {
        const wDays = d.filter(dd => dd.weight);
        const avgW = wDays.length ? avg(wDays, 'weight') : 165;
        return avg(d, m.key) / avgW;
      }
      return avg(d, m.key);
    });

    let arrows = Array(ACTIVE_MONTHS.length).fill('');
    for (let i = 1; i < ACTIVE_MONTHS.length; i++) {
      if (vals[i] == null || vals[i - 1] == null) continue;
      const delta = vals[i] - vals[i-1];
      if (Math.abs(delta) < 1) { arrows[i] = '<span class="trend-arrow trend-neutral">→</span>'; continue; }
      const up = delta > 0;
      if (m.goodDir === 'down' && filtered[ACTIVE_MONTHS[i].key].at(-1).date >= MAINTENANCE_START) {
        arrows[i] = `<span class="trend-arrow trend-neutral">${up ? '▲' : '▼'}</span>`;
        continue;
      }
      const good = (m.goodDir === 'up' && up) || (m.goodDir === 'down' && !up);
      const cls = good ? (up ? 'trend-up-good' : 'trend-down-good') : (up ? 'trend-up-bad' : 'trend-down-bad');
      arrows[i] = `<span class="trend-arrow ${cls}">${up ? '▲' : '▼'}</span>`;
    }

    const card = document.createElement('div');
    card.className = 'stat-card';
    card.innerHTML = `
      <div class="label">${m.label}</div>
      <div class="months">
        ${ACTIVE_MONTHS.map((mo, i) => `<div class="month-val"><span class="month-name">${mo.label}</span><span class="val" style="color:${mo.color}">${vals[i] == null ? '—' : m.fmt(vals[i])}${arrows[i]}</span></div>`).join('')}
      </div>`;
    grid.appendChild(card);
  });

  // Macro-implied vs logged calorie mismatch
  const mismatchCard = document.createElement('div');
  mismatchCard.className = 'stat-card';
  const allFilteredDays = getFilteredDays();
  const mismatchVals = ACTIVE_MONTHS.map(mo => {
    const mDays = filtered[mo.key];
    if (!mDays || !mDays.length) return null;
    const avgLogged = avg(mDays, 'calories');
    const avgImplied = mDays.reduce((s, d) => s + (d.protein * 4 + d.carbs * 4 + d.fat * 9), 0) / mDays.length;
    return { logged: avgLogged, implied: avgImplied, gap: ((avgImplied - avgLogged) / avgLogged * 100) };
  });
  mismatchCard.innerHTML = `
    <div class="label">Macro vs Logged Gap</div>
    <div class="months">
      ${ACTIVE_MONTHS.map((mo, i) => `<div class="month-val"><span class="month-name">${mo.label}</span><span class="val" style="font-size:16px;color:${mismatchVals[i] && Math.abs(mismatchVals[i].gap) > 5 ? 'var(--col-amber)' : 'var(--text-muted)'}">${mismatchVals[i] == null ? '—' : (mismatchVals[i].gap > 0 ? '+' : '') + mismatchVals[i].gap.toFixed(1) + '%'}</span></div>`).join('')}
    </div>`;
  grid.appendChild(mismatchCard);

  // Consistency scores
  const consistencyCard = document.createElement('div');
  consistencyCard.className = 'stat-card';
  const consistencyMetrics = [
    { label: 'Cal', key: 'calories' },
    { label: 'Pro', key: 'protein' }
  ];
  consistencyCard.innerHTML = `
    <div class="label">Consistency (lower variance = higher)</div>
    <div class="months">
      ${ACTIVE_MONTHS.map(mo => {
        const d = filtered[mo.key];
        const calCon = d && d.length >= 3 ? consistencyScore(d, 'calories') : null;
        const proCon = d && d.length >= 3 ? consistencyScore(d, 'protein') : null;
        const calColor = calCon == null ? 'var(--text-muted)' : calCon >= 85 ? 'var(--col-green)' : calCon >= 70 ? 'var(--col-amber)' : 'var(--col-red)';
        const proColor = proCon == null ? 'var(--text-muted)' : proCon >= 85 ? 'var(--col-green)' : proCon >= 70 ? 'var(--col-amber)' : 'var(--col-red)';
        return `<div class="month-val"><span class="month-name">${mo.label}</span><span class="val" style="font-size:13px;"><span style="color:${calColor}">${calCon != null ? calCon + '%' : '—'}</span> / <span style="color:${proColor}">${proCon != null ? proCon + '%' : '—'}</span></span></div>`;
      }).join('')}
    </div>
    <div style="font-size:10px;color:var(--text-faint);margin-top:2px;">Cal / Protein consistency</div>`;
  grid.appendChild(consistencyCard);

  // Monthly progression narrative
  const progressionEl = document.getElementById('monthlyProgression');
  const progression = monthlyProgression(filtered);
  if (progression) {
    progressionEl.innerHTML = `
      <div class="progression-head">Month-over-month</div>
      <div class="progression-strip">
        ${progression.map(item => `
          <div class="progression-chip">
            <div class="progression-range">${item.from} → ${item.to}</div>
            <div class="progression-metrics">
              ${item.parts.map(part => `
                <span class="progression-metric ${part.direction}">
                  <span>${part.label}</span>
                  <strong>${part.value}</strong>
                </span>
              `).join('')}
            </div>
          </div>
        `).join('')}
      </div>`;
    progressionEl.style.display = '';
  } else {
    progressionEl.style.display = 'none';
  }

  // Day-of-week macro patterns + adherence momentum → compact badges
  const dowEl = document.getElementById('dowMacroInsight');
  if (dowEl) {
    const dowMacros = dayOfWeekMacroAverages(allFilteredDays);
    const validDays = dowMacros.filter(d => d.avgCal != null && d.count >= 2);
    const momentum = adherenceMomentum(allFilteredDays);
    const badges = [];

    if (validDays.length >= 5) {
      const highest = validDays.reduce((a, b) => (a.avgCal || 0) > (b.avgCal || 0) ? a : b);
      const lowest = validDays.reduce((a, b) => (a.avgCal || 0) < (b.avgCal || 0) ? a : b);
      const drinkDays = validDays.filter(d => (d.drinkPct || 0) > 30).map(d => d.day);
      const dowTitle = validDays.map(d => `${d.day}: ${d.avgCal} cal · ${d.avgPro}g pro`).join('\n');
      badges.push(`<div class="badge amber" title="${dowTitle}"><strong>${highest.day} ${energyLabel(highest.avgCal)} · ${lowest.day} ${energyLabel(lowest.avgCal)}</strong>Highest vs lowest intake day</div>`);
      if (drinkDays.length) badges.push(`<div class="badge rose"><strong>${drinkDays.join(', ')}</strong>Drink nights cluster</div>`);
    }

    if (momentum) {
      const calIcon = momentum.calHitTrend === 'improving' ? '📈' : momentum.calHitTrend === 'declining' ? '📉' : '➡️';
      const proIcon = momentum.proHitTrend === 'improving' ? '📈' : momentum.proHitTrend === 'declining' ? '📉' : '➡️';
      const weekTitle = momentum.weeks.map(w => `Wk${w.weekNum}: ${w.calHitRate}% cal · ${w.proHitRate}% pro`).join('\n');
      badges.push(`<div class="badge blue" title="${weekTitle}"><strong>${calIcon} Cal ${momentum.calHitTrend} · ${proIcon} Pro ${momentum.proHitTrend}</strong>Adherence momentum (wk-over-wk)</div>`);
    }

    if (badges.length) {
      dowEl.innerHTML = badges.join('');
      dowEl.style.display = '';
    } else {
      dowEl.style.display = 'none';
    }
  }
}

// Highlights & Streaks
function renderHighlights() {
  const badges = document.getElementById('highlightBadges');
  const filteredDays = getFilteredDays();
  if (!filteredDays.length) {
    badges.innerHTML = '<div class="badge">No data in the selected range.</div>';
    return;
  }
  const usesBands = filteredDays.at(-1).date >= MAINTENANCE_START;
  const score = calorieAdherence(filteredDays);
  const wDays = filteredDays.filter(d => d.weight);
  const change = wDays.length > 1 ? wDays.at(-1).weight - wDays[0].weight : null;
  // Streaks
  let maxLiftStreak = 0, curLiftStreak = 0, maxCleanStreak = 0, curCleanStreak = 0;
  let curTrackStreak = 0, maxTrackStreak = 0;
  filteredDays.forEach(d => {
    if (d.lifting === 'Y') { curLiftStreak++; maxLiftStreak = Math.max(maxLiftStreak, curLiftStreak); } else curLiftStreak = 0;
    if (!d.drinks) { curCleanStreak++; maxCleanStreak = Math.max(maxCleanStreak, curCleanStreak); } else curCleanStreak = 0;
    curTrackStreak++; maxTrackStreak = Math.max(maxTrackStreak, curTrackStreak);
  });
  // Protein goal hits
  const proGoalDays = filteredDays.filter(hitProteinFloor).length;
  const proteinFloorLabel = proteinGoalRangeLabel(filteredDays);
  const hiCalDay = filteredDays.reduce((a,b) => (a.calories||0) > (b.calories||0) ? a : b);
  const loCalDay = filteredDays.reduce((a,b) => (a.calories||0) < (b.calories||0) ? a : b);

  badges.innerHTML = `
    <div class="badge ${usesBands ? 'blue' : 'green'}"><strong>${change == null ? 'Need two weigh-ins' : formatSignedWeight(change)}</strong>Weight change (${filteredDays[0].date.slice(5)} → ${filteredDays.at(-1).date.slice(5)})</div>
    ${usesBands && score.total ? `<div class="badge sky"><strong>${score.count}/${score.total} days</strong>Met daily calorie target for the phase</div>` : ''}
    <div class="badge blue"><strong>${wDays.length ? `${weightLabel(wDays[0].weight)} → ${weightLabel(wDays[wDays.length-1].weight)}` : 'No weigh-ins'}</strong>Body weight range</div>
    <div class="badge sky"><strong>${proGoalDays}/${filteredDays.length} days</strong>Hit 90%-of-body-weight protein floor (${proteinFloorLabel})</div>
    <div class="badge amber"><strong>${hiCalDay.date.slice(5)}</strong>Most calories (${energyLabel(hiCalDay.calories)})</div>
    <div class="badge rose"><strong>${loCalDay.date.slice(5)}</strong>Lowest calories (${energyLabel(loCalDay.calories)})</div>
    <div class="badge green"><strong>${maxCleanStreak} days</strong>Longest no-drink streak</div>
    <div class="badge blue"><strong>${maxLiftStreak} days</strong>Longest lift streak (consecutive)</div>
    <div class="badge sky"><strong>${filteredDays.length} days</strong>Tracked days in range</div>
  `;
}

// Sleep stat cards
function renderSleepStatCards() {
  const grid = document.getElementById('sleepStatGrid');
  const filteredSleep = getFilteredSleep();
  const sleepMonths = {};
  ACTIVE_MONTHS.forEach(m => {
    sleepMonths[m.key] = filteredSleep.filter(d => d.date.startsWith(`${m.key}-`));
  });
  const metrics = [
    { label: 'Avg Sleep Performance', key: 'perf', fmt: v => Math.round(v)+'%', goodDir: 'up' },
    { label: 'Avg Sleep Duration', key: 'hours', fmt: v => v.toFixed(1)+'h', goodDir: 'up' },
    { label: 'Avg Time in Bed', key: '_tib', fmt: v => v.toFixed(1)+'h', goodDir: 'down', computed: days => {
      const valid = days.filter(d => d.hours && d.efficiency);
      return valid.length ? valid.reduce((s, d) => s + (d.hours / (d.efficiency / 100)), 0) / valid.length : null;
    }},
    { label: 'Avg Deep Sleep', key: 'deep', fmt: v => v.toFixed(1)+'h', goodDir: 'up' },
    { label: 'Avg REM Sleep', key: 'rem', fmt: v => v.toFixed(1)+'h', goodDir: 'up' },
  ];
  grid.innerHTML = '';
  metrics.forEach(m => {
    const vals = ACTIVE_MONTHS.map(mo => {
      const d = sleepMonths[mo.key] || [];
      return m.computed ? m.computed(d) : avgOrNull(d, m.key);
    });
    let arrows = Array(ACTIVE_MONTHS.length).fill('');
    for (let i = 1; i < ACTIVE_MONTHS.length; i++) {
      if (vals[i] == null || vals[i - 1] == null) continue;
      const delta = vals[i] - vals[i-1];
      if (Math.abs(delta) < 0.5 && m.key === 'perf' || Math.abs(delta) < 0.05 && m.key !== 'perf') { arrows[i] = '<span class="trend-arrow trend-neutral">→</span>'; continue; }
      const up = delta > 0;
      const good = (m.goodDir === 'up' && up) || (m.goodDir === 'down' && !up);
      const cls = good ? (up ? 'trend-up-good' : 'trend-down-good') : (up ? 'trend-up-bad' : 'trend-down-bad');
      arrows[i] = `<span class="trend-arrow ${cls}">${up ? '▲' : '▼'}</span>`;
    }
    const card = document.createElement('div');
    card.className = 'stat-card';
    card.innerHTML = `<div class="label">${m.label}</div><div class="months">${ACTIVE_MONTHS.map((mo,i) => `<div class="month-val"><span class="month-name">${mo.label}</span><span class="val" style="color:${mo.color}">${vals[i] == null ? '—' : m.fmt(vals[i])}${arrows[i]}</span></div>`).join('')}</div>`;
    grid.appendChild(card);
  });
}

// Weekly report
let displayedWeeklyReport;
function renderWeeklyReport() {
  const r = generateWeeklyReport();
  displayedWeeklyReport = r;
  const denom = r.lastDays.length;
  document.querySelector('#weeklyReport .trust-pill.logged').textContent =
    `Latest ${denom} logged day${denom === 1 ? '' : 's'}`;
  document.getElementById('weeklyReportText').textContent = r.text;
  const pills = document.getElementById('weeklyReportPills');
  const includesBands = r.lastDays.some(day => day.date >= MAINTENANCE_START);
  const score = r.currentSummary?.calorieScore;
  pills.innerHTML = `
    ${includesBands
      ? `<span class="rpill ${score.rate >= 70 ? 'good' : 'warn'}">${score.total ? `${score.count}/${score.total} calorie targets` : 'Target pending'}</span>`
      : `<span class="rpill ${r.avgCal <= goals.calories ? 'good' : 'warn'}">${energyLabel(r.avgCal)} avg</span>`}
    <span class="rpill ${r.hiProDays >= 5 ? 'good' : r.hiProDays >= 3 ? 'warn' : 'bad'}">${r.hiProDays}/${denom} protein floor</span>
    <span class="rpill ${r.liftCount >= 3 ? 'good' : r.liftCount >= 2 ? 'warn' : 'bad'}">${r.liftCount}x lifted</span>
    <span class="rpill ${r.drinkCount === 0 ? 'good' : r.drinkCount <= 1 ? 'warn' : 'bad'}">${r.drinkCount} drink nights</span>
    ${r.avgSleepPerf == null ? '' : `<span class="rpill ${r.avgSleepPerf >= 65 ? 'good' : r.avgSleepPerf >= 50 ? 'warn' : 'bad'}">${r.avgSleepPerf}% sleep</span>`}
  `;
  const reviewGrid = document.getElementById('weeklyReviewGrid');
  const reviewCallouts = document.getElementById('weeklyReviewCallouts');
  if (!r.lastDays.length) {
    pills.innerHTML = '';
    reviewGrid.innerHTML = '';
    reviewCallouts.innerHTML = '';
    return;
  }

  const current = r.currentSummary;
  const previous = r.previousSummary;
  const drivers = getDriverRanking(r.lastDays, r.lastSleep);
  const recommendations = recommendationList(current, previous, r.lastDays, r.lastSleep);
  const energyBalance = energyBalanceSummary(r.lastDays);
  const currentTrend = weightTrendReality(r.lastDays).actualLoss;
  const previousTrend = previous ? weightTrendReality(r.prevWeek).actualLoss : null;
  const calorieDelta = compareDelta(current.avgCalories, previous?.avgCalories, 'down', v => energyLabel(v));
  const proteinDelta = compareDelta(current.proteinHitRate, previous?.proteinHitRate, 'up', v => `${Math.round(v)} pts`);
  const sleepDelta = compareDelta(current.avgSleepPerf, previous?.avgSleepPerf, 'up', v => `${Math.round(v)} pts`);
  const vsPrior = delta => delta.available ? `${delta.text} vs prior week` : 'No prior comparison';
  const weeklyFocus = recommendations[0] || { title: 'Keep the current setup stable', text: 'The latest week does not show one dominant issue. Stay consistent and keep collecting clean signal.' };
  const biggestDriver = drivers[0] || { title: 'Not enough signal yet', text: 'The latest week does not have enough contrast to rank a strong behavioral driver.', sample: 'n is limited in the latest 7-day view.' };

  reviewGrid.innerHTML = [
    {
      label: 'Smoothed Weight Trend',
      value: currentTrend != null ? formatSignedWeight(-currentTrend) : '—',
      sub: [
        r.weightChange != null ? `First to last weigh-in ${formatSignedWeight(r.weightChange)}` : null,
        previousTrend != null ? `Prior trend ${formatSignedWeight(-previousTrend)}` : 'No prior comparison'
      ].filter(Boolean).join(' · ')
    },
    {
      label: includesBands ? 'Intake including drinks' : 'Average Food Intake',
      value: energyLabel(includesBands ? current.avgAdjustedCalories : current.avgCalories),
      sub: includesBands ? `${score.count}/${score.total} days at their phase target`
        : energyBalance
        ? `${vsPrior(calorieDelta)} · ~${energyLabel(Math.abs(energyBalance.totalDeficit))} ${energyBalance.totalDeficit >= 0 ? 'below' : 'above'} maintenance including drinks`
        : vsPrior(calorieDelta)
    },
    {
      label: 'Protein Adherence',
      value: `${Math.round(current.proteinHitRate)}%`,
      sub: `${r.hiProDays}/${r.lastDays.length} days at floor · ${vsPrior(proteinDelta)}`
    },
    {
      label: 'Sleep Trend',
      value: current.avgSleepPerf != null ? `${Math.round(current.avgSleepPerf)}%` : '—',
      sub: current.avgSleepHours != null ? `${current.avgSleepHours.toFixed(1)}h avg · ${vsPrior(sleepDelta)}` : 'No sleep entries'
    }
  ].map(card => `
    <div class="score-card">
      <div class="eyebrow">${card.label}</div>
      <div class="value">${card.value}</div>
      <div class="sub">${card.sub}</div>
    </div>
  `).join('');

  reviewCallouts.innerHTML = `
    <div class="review-note">
      <strong>Biggest Driver</strong>
      <p>${biggestDriver.title}. ${biggestDriver.text} ${biggestDriver.sample || ''}</p>
    </div>
    <div class="review-note">
      <strong>Next Focus</strong>
      <p>${weeklyFocus.title}. ${weeklyFocus.text}</p>
    </div>
  `;
}

function renderHeroWeightChart(filteredDays, showScanWindow = false) {
  const weightDays = filteredDays.filter(d => d.weight);
  const chartDates = chartDateKeysFor(weightDays.map(d => d.date));
  // Show the scheduled window even before the next complete log arrives.
  // Extend the calendar only. No additional weights or model points are created.
  const expectedBand = expectedWeightBandSeries(filteredDays, chartDates);
  if (showScanWindow && chartDates.length && chartDates.at(-1) < BUILD_BASELINE_DATE &&
      daysBetweenDates(chartDates.at(-1), BUILD_BASELINE_DATE) <= 7) {
    chartDates.push(...dateKeysBetween(nextDayStr(chartDates.at(-1)), BUILD_BASELINE_DATE));
  }
  document.getElementById('phaseTimeline').hidden = !showScanWindow &&
    !chartDates.some(date => phaseOn(date) === 'maintenance');
  const weightByDate = Object.fromEntries(weightDays.map(d => [d.date, d]));
  const rollingByDate = Object.fromEntries(
    rollingAvg(weightDays.map(d => d.weight), 7).map((v, i) => [weightDays[i].date, v == null ? null : weightValue(v)])
  );
  const weightVals = chartDates.map(date => weightByDate[date] ? weightValue(weightByDate[date].weight) : null);
  const rollingTrend = chartDates.map(date => rollingByDate[date] ?? null);
  const firstWeightTime = weightDays[0] ? new Date(`${weightDays[0].date}T12:00:00`).getTime() : null;
  const pacePoints = weightDays.map((day, index) => ({
    index,
    value: weightValue(day.weight),
    dayOffset: firstWeightTime == null ? index : (new Date(`${day.date}T12:00:00`).getTime() - firstWeightTime) / 86400000
  })).filter(point => Number.isFinite(point.value) && Number.isFinite(point.dayOffset));
  const localPaceByDate = {};
  pacePoints.forEach(point => {
    let sample = pacePoints.filter(candidate => candidate.index <= point.index && candidate.dayOffset >= point.dayOffset - 14);
    if (sample.length < 3) sample = pacePoints.filter(candidate => candidate.index <= point.index).slice(-7);
    if (sample.length < 3) {
      localPaceByDate[weightDays[point.index].date] = '';
      return;
    }
    const n = sample.length;
    const sumX = sample.reduce((sum, candidate) => sum + candidate.dayOffset, 0);
    const sumY = sample.reduce((sum, candidate) => sum + candidate.value, 0);
    const sumXY = sample.reduce((sum, candidate) => sum + (candidate.dayOffset * candidate.value), 0);
    const sumX2 = sample.reduce((sum, candidate) => sum + (candidate.dayOffset * candidate.dayOffset), 0);
    const denom = (n * sumX2) - (sumX * sumX);
    const slope = denom ? ((n * sumXY) - (sumX * sumY)) / denom : 0;
    const weeklyPace = slope * 7;
    localPaceByDate[weightDays[point.index].date] = `Local pace: ${weeklyPace < 0 ? '' : '+'}${weightValue(weeklyPace)} ${weightUnit()}/week`;
  });
  const bandVals = expectedBand ? [...expectedBand.low, ...expectedBand.high] : [];
  const weightBounds = calcAxisBounds([...weightVals, ...rollingTrend, ...bandVals], useMetric ? 0.8 : 2);
  allCharts.heroWeightChart.data.labels = chartDates.map(d => d.slice(5));
  allCharts.heroWeightChart.data.datasets[0].data = weightVals;
  allCharts.heroWeightChart.data.datasets[1].data = rollingTrend;
  allCharts.heroWeightChart.data.datasets[2].data = expectedBand?.low || [];
  allCharts.heroWeightChart.data.datasets[3].data = expectedBand?.high || [];
  allCharts.heroWeightChart.options.plugins.heroPhases = { bands: heroPhaseBands(chartDates) };
  allCharts.heroWeightChart.options.plugins.rangeHighlights = vacationHighlightConfig(chartDates);
  allCharts.heroWeightChart.options.scales.y.min = Math.floor(weightBounds.min);
  allCharts.heroWeightChart.options.scales.y.max = Math.ceil(weightBounds.max);
  allCharts.heroWeightChart.options.scales.y.ticks.callback = v => `${v} ${weightUnit()}`;
  allCharts.heroWeightChart.options.plugins.tooltip.callbacks.title = items => {
    const date = chartDates[items[0]?.dataIndex];
    if (!date) return '';
    const year = date.slice(0, 4);
    const phase = heroPhase(date);
    return `${formatShortDate(date)}, ${year}${phase ? ` · ${phase.label}` : ''}${date === BUILD_BASELINE_DATE ? ' · DXA' : ''}`;
  };
  allCharts.heroWeightChart.options.plugins.tooltip.callbacks.label = ctx => {
    if (ctx.datasetIndex === 0) return `Weight: ${ctx.parsed.y} ${weightUnit()}`;
    if (ctx.datasetIndex === 1) return `7-day avg: ${ctx.parsed.y} ${weightUnit()}`;
    if (ctx.datasetIndex === 3) {
      const band = expectedBand?.byDate?.[chartDates[ctx.dataIndex]];
      return band ? `30d expected lane: ${weightLabel(band.low)}–${weightLabel(band.high)}` : '';
    }
    return '';
  };
  allCharts.heroWeightChart.options.plugins.tooltip.callbacks.footer = items => localPaceByDate[chartDates[items?.[0]?.dataIndex]] || '';
  allCharts.heroWeightChart.update();
}

function renderHeroStage(current, previous, filteredDays, filteredSleep) {
  renderHeroWeightChart(filteredDays);
  const trendReality = weightTrendReality(filteredDays);
  const scaleContext = recentScaleContext(getComparisonCurrentBaseDays(), 28);
  const energyBalance = energyBalanceSummary(filteredDays);
  const plateau = plateauNoiseAssessment(filteredDays, filteredSleep);
  const lag = getLagMetrics(filteredDays, filteredSleep);
  const { lastDays: recentCalDays, prevWeek: priorCalDays,
    lastSleep: recentSleepDays, prevSleep: priorSleepDays } = weeklyReviewPeriods(filteredDays);
  const maintenanceComparison = intakeMaintenanceComparison(recentCalDays);
  const recentCalAvg = avgEffectiveCalories(recentCalDays);
  const priorCalAvg = avgEffectiveCalories(priorCalDays);
  const calDelta7 = recentCalAvg != null && priorCalAvg != null ? recentCalAvg - priorCalAvg : null;
  const recentSleepPerf = avgOrNull(recentSleepDays, 'perf');
  const priorSleepPerf = avgOrNull(priorSleepDays, 'perf');
  const sleepPerfDelta7 = recentSleepPerf != null && priorSleepPerf != null ? recentSleepPerf - priorSleepPerf : null;
  const recentSleepHours = avgOrNull(recentSleepDays, 'hours');
  const priorSleepHours = avgOrNull(priorSleepDays, 'hours');
  const sleepHoursDelta7 = recentSleepHours != null && priorSleepHours != null ? recentSleepHours - priorSleepHours : null;
  const observedLoss = trendReality.actualLoss;
  const weightTrend = observedLoss == null
    ? 'No weigh-in trend yet.'
    : observedLoss >= 0
      ? `Filtered weight trend is down ${weightValue(Math.abs(observedLoss))} ${weightUnit()} across the range.`
      : `Filtered weight trend is up ${weightValue(Math.abs(observedLoss))} ${weightUnit()} across the range.`;
  const sleepTrend = current.avgSleepPerf != null && previous.avgSleepPerf != null ? `${Math.round(current.avgSleepPerf)}% sleep vs ${Math.round(previous.avgSleepPerf)}% in ${compareModeLabel()}.` : 'Sleep direction will appear here once both periods have sleep data.';
  const realityTrend = scaleContext
    ? `Across the latest aligned ${scaleContext.spanDays}-day window, trend loss is ${weightValue(scaleContext.actualLoss)} ${weightUnit()} vs ${weightValue(scaleContext.expectedLoss)} ${weightUnit()} implied by the logged deficit.`
    : '';
  const plateauHeroText = plateau.status === 'plateau'
    ? `Posterior still leans plateau over water noise in this range.`
    : plateau.status === 'noise'
      ? `Posterior still leans water and recovery noise over a true plateau.`
      : plateau.status === 'small_signal'
        ? `The current deficit signal is still too small to call this a plateau.`
        : plateau.title;
  const lagTrend = lag.drinkSleepGap != null && lag.drinkSleepGap > 0 ? `Drink-following mornings are still costing about ${lag.drinkSleepGap.toFixed(0)} sleep-performance points.` : plateauHeroText;
  document.getElementById('heroTitle').textContent = current.weightChange != null && current.weightChange < 0 ? 'Weight Trend and Recovery' : 'Range Trend Overview';
  document.getElementById('heroSubtitle').textContent = `${weightTrend} ${sleepTrend} ${realityTrend} ${lagTrend}`.trim();
  document.getElementById('heroCalValue').textContent = current.avgCalories != null ? energyLabel(current.avgCalories) : '—';
  document.getElementById('heroCalSub').textContent = energyBalance
    ? `${energyBalance.totalDeficit >= 0 ? '~' + energyLabel(Math.abs(energyBalance.totalDeficit)) + ' below' : '~' + energyLabel(Math.abs(energyBalance.totalDeficit)) + ' above'} historical maintenance across the range · ${energyBalance.weeklyPace >= 0 ? '~' + energyLabel(Math.abs(energyBalance.weeklyPace)) + '/week deficit pace' : '~' + energyLabel(Math.abs(energyBalance.weeklyPace)) + '/week surplus pace'}`
    : 'No intake data in the selected range';
  document.getElementById('heroCalInsights').innerHTML = `
    <div class="hero-insight">
      <div class="k">${recentCalAvg != null ? energyLabel(recentCalAvg) : '—'}</div>
      <div class="t">Last ${recentCalDays.length} incl. drinks</div>
      <div class="s">${calDelta7 == null ? 'Need two full 7-day blocks' : calDelta7 === 0 ? 'Unchanged vs prior 7' : `${calDelta7 < 0 ? 'Down' : 'Up'} ${energyLabel(Math.abs(calDelta7))} vs prior 7`}</div>
    </div>
    <div class="hero-insight">
      <div class="k">${maintenanceComparison ? `${maintenanceComparison.count}/${recentCalDays.length}` : '—'}</div>
      <div class="t">At or below maint.</div>
      <div class="s">${maintenanceComparison
        ? `${energyLabel(maintenanceComparison.maintenance)}/day<br>${maintenanceComparison.source} · ${formatShortDate(maintenanceComparison.date)}`
        : recentCalDays.length ? 'No maintenance estimate yet' : 'Need intake data'}</div>
    </div>
  `;
  document.getElementById('heroSleepValue').textContent = current.avgSleepPerf != null ? `${Math.round(current.avgSleepPerf)}%` : '—';
  document.getElementById('heroSleepSub').textContent = current.avgSleepHours != null ? `${current.avgSleepHours.toFixed(1)}h average sleep with ${Math.round(current.sleepHitRate)}% target hit rate` : 'No sleep entries in the selected range';
  document.getElementById('heroSleepInsights').innerHTML = `
    <div class="hero-insight">
      <div class="k">${recentSleepHours != null ? `${recentSleepHours.toFixed(1)}h` : '—'}</div>
      <div class="t">${recentSleepDays.length} night${recentSleepDays.length === 1 ? '' : 's'} avg</div>
      <div class="s">${sleepHoursDelta7 == null ? 'Need a prior 7-night block' : `${sleepHoursDelta7 >= 0 ? '+' : ''}${sleepHoursDelta7.toFixed(1)}h vs prior 7`}</div>
    </div>
    <div class="hero-insight">
      <div class="k">${recentSleepDays.length ? `${recentSleepDays.filter(d => d.perf >= goals.sleepPerf).length}/${recentSleepDays.length}` : '—'}</div>
      <div class="t">Target Nights</div>
      <div class="s">${sleepPerfDelta7 == null ? 'Nights at or above target' : `${sleepPerfDelta7 >= 0 ? '+' : ''}${Math.round(sleepPerfDelta7)} pts vs prior week`}</div>
    </div>
  `;
  document.getElementById('heroPulseTitle').textContent = current.drinkNights === 0 ? 'No drink nights in range' : `${current.drinkNights} drink night${current.drinkNights === 1 ? '' : 's'}`;
  document.getElementById('heroPulseSub').textContent = current.drinkNights === 0 ? 'The biggest recovery drag is absent in this range.' : 'Alcohol load is present and likely affecting recovery.';
  document.getElementById('heroPulse').innerHTML = `
    <div class="pulse-item"><div class="k">${Math.round(current.proteinHitRate)}%</div><div class="t">Protein Floor</div></div>
    <div class="pulse-item"><div class="k">${current.liftCount}x</div><div class="t">Lifts</div></div>
    <div class="pulse-item"><div class="k">${Math.round(current.cleanRate)}%</div><div class="t">Clean Days</div></div>
  `;
}

function renderTdeeLoggingSensitivity(profile) {
  const sensitivity = profile?.loggingSensitivity;
  if (!sensitivity?.rows?.length) return '';
  const covered = sensitivity.loggedDays >= sensitivity.eligibleDays * 0.8;
  const rows = sensitivity.rows.map(row => {
    const net = energyValue(row.netDeficit);
    const label = row.foodMultiplier === 1 ? 'Logged' : `+${Math.round((row.foodMultiplier - 1) * 100)}%`;
    return `<tr><th scope="row">${label}</th><td>${energyValue(row.tdee).toLocaleString()}</td><td>${energyValue(row.intake).toLocaleString()}</td><td>${covered ? `${net > 0 ? '+' : ''}${net.toLocaleString()}` : '—'}</td></tr>`;
  }).join('');
  return `<details class="tdee-sensitivity" id="tdeeLoggingSensitivity">
    <summary>Food logging sensitivity</summary>
    <p>${profile.windowDays ? `Recent ${profile.windowDays}-day model` : 'Full-range model'} · as of ${formatShortDate(sensitivity.asOf)}</p>
    <table aria-label="Food logging assumptions and recalculated energy balance">
      <caption>${energyUnit()}/day · positive net = deficit</caption>
      <thead><tr><th scope="col">Food</th><th scope="col">TDEE</th><th scope="col">Intake</th><th scope="col">Net</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p>Alcohol: ${energyLabel(sensitivity.rows[0].alcohol)}/day, unchanged in every row. Food and TDEE are both recalculated.</p>
    <p>Net covers ${formatShortDate(sensitivity.start)}–${formatShortDate(sensitivity.end)}: ${sensitivity.loggedDays}/${sensitivity.eligibleDays} eligible food days, ${sensitivity.stepDays}/${sensitivity.loggedDays} step days. Vacation and diet-break periods excluded.${covered ? '' : ' Net withheld below 80% food coverage.'}</p>
    <p>Sensitivity, not a confidence interval or a measured TDEE. The same logging bias is assumed across the window; weight, steps and alcohol are held fixed. Missing steps use the model baseline.</p>
  </details>`;
}

function renderForecastStrip(filteredDays, filteredSleep) {
  const weightProjection = observedWeightProjection(filteredDays, 30);
  const deficitPace = deficitProjection(filteredDays, 30);
  const sleepProjection = sleepTargetProjection(filteredSleep, 14);
  const energyBalance = energyBalanceSummary(filteredDays);
  const analyticsDays = getAnalyticsDays();
  const workingProfile = workingTDEEProfile(analyticsDays);
  const baselineDays = baselineAnalyticsDays(analyticsDays);
  const baselineProfile = workingTDEEProfile(baselineDays.length ? baselineDays : analyticsDays);
  const trendProfile = estimateTDEEProfile(analyticsDays);
  const bayesPosterior = freshBayesianPosterior(analyticsDays);
  const bayesCurrent = freshCurrentTDEE(analyticsDays);
  const bayesTimelineLatest = freshBayesianTimelinePoint(analyticsDays);
  const tdeeBacktest = window.dashboardData?.bayesian?.backtest || null;
  const tdeeStability = tdeeStabilityProfile();
  const activityTerms = tdeeActivityTerms(analyticsDays);
  const baselineExclusions = baselineExclusionSummary(analyticsDays);
  const tdeeBand = {
    low: Math.min(workingProfile.rangeLow, baselineProfile.rangeLow),
    high: Math.max(workingProfile.rangeHigh, baselineProfile.rangeHigh)
  };
  const latestDay = filteredDays[filteredDays.length - 1] || null;
  const latestSleep = latestDay ? (sleepByDate[latestDay.date] || filteredSleep[filteredSleep.length - 1] || null) : (filteredSleep[filteredSleep.length - 1] || null);
  const latestWeightDay = [...filteredDays].reverse().find(d => d.weight) || null;
  const scaleNoise = scaleNoiseAssessment(filteredDays, filteredSleep);
  const scaleState = empiricalScaleState();
  const scaleStateCurrent = scaleState?.current || null;
  const scaleStateDisplayOffset = Number.isFinite(scaleStateCurrent?.rollingOffsetAboveCut)
    ? scaleStateCurrent.rollingOffsetAboveCut
    : scaleStateCurrent?.offsetAboveCut;
  const scaleStateDisplayPosition = scaleStatePositionLabel(scaleStateDisplayOffset);
  const scaleStateRollingCutWeight = Number.isFinite(scaleNoise?.rollingWeight) && Number.isFinite(scaleStateDisplayOffset)
    ? scaleNoise.rollingWeight - scaleStateDisplayOffset
    : null;
  const scaleStateGauge = (() => {
    if (!scaleStateCurrent || !Number.isFinite(scaleStateDisplayOffset)) return null;
    const low = Math.min(-1, scaleStateCurrent.offsetLow ?? scaleStateCurrent.offsetAboveCut - 1);
    const high = Math.max((scaleState.bodyCompGap || 1.3) + 1, scaleStateCurrent.offsetHigh ?? scaleStateCurrent.offsetAboveCut + 1);
    const position = value => clamp01((value - low) / Math.max(high - low, 0.1)) * 100;
    return {
      cut: position(0),
      fed: position(scaleState.bodyCompGap || 1.3),
      current: position(scaleStateDisplayOffset)
    };
  })();
  const weighInDelta = latestWeighInDelta(filteredDays);
  const calorieCurrent = currentStreak(filteredDays, d => dayCalorieScore(d)?.hit);
  const proteinCurrent = currentStreak(filteredDays, hitProteinFloor);
  const cleanCurrent = currentStreak(filteredDays, d => !d.drinks);
  const sleepCurrent = currentStreak(filteredSleep, d => d.perf >= goals.sleepPerf);
  const latestScore = dayCalorieScore(latestDay);
  const flags = [];
  if (latestDay?.lifting === 'Y') flags.push('Lift');
  if (latestDay?.drinks) flags.push('Drink');
  if (latestDay && overallOnTrack(latestDay)) flags.push('On-track');

  const bfTargets = [18, 17, 16, 15]
    .map(target => bodyFatTargetProjection(filteredDays, target))
    .filter(Boolean);
  const targetDaysLabel = target => {
    if (target.daysToTarget === 0) return target.currentBfHigh > target.targetBfPct ? 'Within range' : 'Now';
    if (target.daysToTarget == null) return 'No ETA';
    const range = target.targetRange;
    if (!range || range.daysLow == null || range.daysHigh == null) return `~${target.daysToTarget}d`;
    if (range.daysLow === range.daysHigh) return `~${range.daysLow}d`;
    return `~${range.daysLow}-${range.daysHigh}d`;
  };
  const targetWeightRangeLabel = (target, keyLow, keyHigh, fallback) => {
    const range = target.targetRange;
    if (!range || range[keyLow] == null || range[keyHigh] == null) return weightLabel(fallback, 1);
    return `${weightValue(range[keyLow], 1)}–${weightLabel(range[keyHigh], 1)}`;
  };
  const milestoneEl = document.getElementById('bodyFatMilestoneStrip');
  if (milestoneEl) {
    if (!bfTargets.length) {
      milestoneEl.innerHTML = '';
    } else {
      const currentBf = bfTargets[0].currentBfPct;
      const measured = bfTargets[0].currentWeightAnchor === 'DXA measurement';
      const { currentBfLow, currentBfHigh } = bfTargets[0];
      const anchor = bodyCompAnchorForDate(bfTargets[0].anchorDate);
      const scanAnchored = bodyCompAnchorIsFed(anchor);
      const scanOnly = anchor.state === 'scan';
      const primaryLabel = scanOnly ? 'scan-state' : scanAnchored ? 'fed' : 'cut';
      const nextTarget = bfTargets.find(target => !target.alreadyThere);
      const markerPct = clamp01((18 - currentBf) / 3) * 100;
      const creatineWater = bfTargets[0].creatineWater || 0;
      const creatineRangeLabel = creatineWaterRangeLabel(creatineWater);
      const milestoneHtml = bfTargets.map(target => {
        const targetPct = clamp01((18 - target.targetBfPct) / 3) * 100;
        const state = currentBf <= target.targetBfPct ? 'reached' : (target === nextTarget ? 'next' : 'future');
        const primaryWeight = scanAnchored
          ? targetWeightRangeLabel(target, 'fedLow', 'fedHigh', target.fedStateTargetWeight)
          : targetWeightRangeLabel(target, 'cutLow', 'cutHigh', target.cutStateTargetWeight);
        const comparableWeight = scanAnchored
          ? targetWeightRangeLabel(target, 'cutLow', 'cutHigh', target.cutStateTargetWeight)
          : targetWeightRangeLabel(target, 'fedLow', 'fedHigh', target.fedStateTargetWeight);
        return `
          <div class="bf-milestone ${state}" style="--milestone-left:${targetPct}%">
            <div class="bf-dot"></div>
            <div class="bf-ms-label">${target.targetBfPct}%</div>
            <div class="bf-ms-time">${targetDaysLabel(target)}</div>
            <div class="bf-ms-weight">${primaryWeight}${scanOnly ? '' : ' ' + primaryLabel}</div>
            ${scanOnly ? '' : `<div class="bf-ms-fed">${comparableWeight} ${scanAnchored ? 'cut equivalent' : 'fed'}</div>`}
          </div>
        `;
      }).join('');
      milestoneEl.innerHTML = `
        <div class="bf-strip-copy">
          <div class="eyebrow">Body Fat Milestones</div>
          <div class="bf-strip-current">${measured ? '' : '~'}${currentBf.toFixed(1)}% BF</div>
          <div class="bf-estimate-range">${measured ? 'Measured by DXA' : `Model range ${currentBfLow.toFixed(1)}–${currentBfHigh.toFixed(1)}%`} · ${formatShortDate(bfTargets[0].currentWeightAnchorDate)}</div>
          <div class="bf-strip-sub">${nextTarget ? `Next milestone · ${nextTarget.targetBfPct}% around ${targetWeightRangeLabel(nextTarget, scanAnchored ? 'fedLow' : 'cutLow', scanAnchored ? 'fedHigh' : 'cutHigh', scanAnchored ? nextTarget.fedStateTargetWeight : nextTarget.cutStateTargetWeight)}.` : 'The estimate is below all displayed milestones.'}
            ${scanOnly ? (measured ? '' : `Based on the rolling weight trend since the ${formatShortDate(anchor.date)} DXA. See Progress for scan comparisons.`)
              : scanAnchored ? `The ${formatShortDate(anchor.date)} scan was taken in a fed state. The modeled cut equivalent is ${weightLabel(activeScaleStateGap(), 1)} lower.`
              : creatineWater > 0 ? `The model excludes ${weightLabel(creatineWater, 1)} of estimated creatine water (${creatineRangeLabel}) from fat change.` : ''}</div>
        </div>
        <div class="bf-track-wrap">
          <div class="bf-track">
            <div class="bf-track-fill" style="width:${markerPct}%"></div>
            <div class="bf-current-marker" style="left:${markerPct}%"><span>Current</span></div>
            ${milestoneHtml}
          </div>
        </div>
      `;
    }
  }

  const runwayEl = document.getElementById('yearEndRunway');
  if (runwayEl) {
    const deadline = localDateISO() >= MAINTENANCE_START && goals.deadline === DEFAULT_BODY_FAT_DEADLINE
      ? null : goals.deadline;
    const runway = deadline ? yearEndBodyFatRunway(getAnalyticsDays(allDays), WORKING_BODY_FAT_PCT, deadline) : null;
    runwayEl.hidden = !runway;
    runwayEl.classList.remove('achieved', 'on-track', 'narrow', 'adjustment');
    if (!runway) {
      runwayEl.innerHTML = '';
    } else if (deadline <= localDateISO() || !runway.daysRemaining) {
      runwayEl.innerHTML = `<div class="runway-lead">
        <div class="eyebrow">${runway.targetBfPct}% body fat · ${formatShortDate(deadline)}, ${deadline.slice(0, 4)}</div>
        <div class="runway-status">${deadline === localDateISO() ? 'Deadline today' : 'Deadline passed'}</div>
        <div class="runway-status-detail">Choose a new date or clear the deadline in Settings.</div>
      </div>`;
    } else {
      const statusCopy = {
        achieved: { label: 'Estimate at goal', detail: `The model puts the trend at or below ${runway.targetBfPct}%.`, cls: 'achieved' },
        'on-track': { label: 'On track', detail: runway.bufferDays > 0 ? `Projected ${runway.bufferDays} days before the working deadline.` : 'Current pace clears the working deadline.', cls: 'on-track' },
        narrow: { label: 'Narrow margin', detail: 'Current pace is close to the minimum required for the working deadline.', cls: 'narrow' },
        adjustment: { label: 'Behind pace', detail: 'The current 28-day trend falls short of this deadline. You can change the date in Settings.', cls: 'adjustment' }
      }[runway.status];
      const actualPace = runway.actualWeeklyLoss == null
        ? 'Need more data'
        : `${runway.actualWeeklyLoss >= 0 ? '−' : '+'}${weightLabel(Math.abs(runway.actualWeeklyLoss), 2)}/wk`;
      const projectedFinish = runway.projectedDate
        ? `${formatShortDate(runway.projectedDate)}, ${runway.projectedDate.slice(0, 4)}` : 'No finish date';
      const deadlineLabel = `${formatShortDate(deadline)}, ${deadline.slice(0, 4)}`;
      const bufferLabel = runway.finalBufferDays ? ` · ${runway.finalBufferDays}-day buffer to ${formatShortDate(runway.finalDeadline)}` : '';
      runwayEl.classList.add(statusCopy.cls);
      runwayEl.innerHTML = `
        <div class="runway-lead">
          <div class="eyebrow">${runway.targetBfPct}% working deadline · ${deadlineLabel}</div>
          <div class="runway-status">${statusCopy.label}</div>
          <div class="runway-status-detail">${statusCopy.detail}</div>
          <div class="runway-days">As of ${formatShortDate(runway.currentWeightDate)}: <strong>${runway.daysRemaining}</strong> days to ${deadlineLabel} · 28-day trend projects ${projectedFinish}${bufferLabel}</div>
          <div class="trust-row trust-inline"><span class="trust-pill estimated">Estimated from weight trend</span><span class="trust-pill logged">DXA reference · ${formatShortDate(runway.anchorDate)}</span></div>
        </div>
        <div class="runway-metrics">
          <div class="runway-metric">
            <span>Tissue remaining</span>
            <strong>${weightLabel(runway.tissueWeightRemaining, 1)}</strong>
            <small>to ${weightLabel(runway.targetWeight, 1)} ${bodyCompStateLabel(runway.anchorDate)}${runway.targetCutWeight != null && runway.targetCutWeight !== runway.targetWeight ? ` · ${weightLabel(runway.targetCutWeight, 1)} cut equivalent` : ''}</small>
          </div>
          <div class="runway-metric">
            <span>Required pace</span>
            <strong>−${weightLabel(runway.requiredWeeklyLoss, 2)}/wk</strong>
            <small>tissue loss through ${deadlineLabel}</small>
          </div>
          <div class="runway-metric">
            <span>Actual 28d pace</span>
            <strong>${actualPace}</strong>
            <small>7-day average vs 28 days ago; creatine-adjusted</small>
          </div>
          <div class="runway-metric">
            <span>Effective intake</span>
            <strong>${runway.effectiveCalorieTarget > 0 ? energyLabel(runway.effectiveCalorieTarget) + '/day' : 'Unavailable'}</strong>
            <small>includes drinks and logging error · TDEE ~${energyLabel(runway.maintenance)}</small>
          </div>
        </div>
      `;
    }
  }

  document.getElementById('forecastStrip').innerHTML = [
    weightProjection
      ? `
        <div class="forecast-card mobile-secondary">
        <div class="eyebrow">30-Day Weight Pace</div>
        <div class="value">${weightLabel(weightProjection.projectedWeight)}</div>
          <div class="sub">If the filtered observed trend holds, that is ${weightProjection.projectedDelta < 0 ? 'down' : 'up'} ${weightLabel(Math.abs(weightProjection.projectedDelta))} from the latest weigh-in.</div>
          <div class="trust-row trust-inline"><span class="trust-pill projected">Projected</span><span class="trust-pill logged">Observed weigh-ins</span></div>
          <div class="confidence-pill ${weightProjection.confidence.cls}">${weightProjection.confidence.label}</div>
          <div class="tiny">${weightProjection.sampleSize} weigh-ins across ${weightProjection.spanDays} days · state-space filtered trend</div>
        </div>
      `
      : `
        <div class="forecast-card mobile-secondary">
          <div class="eyebrow">30-Day Weight Pace</div>
          <div class="value">—</div>
          <div class="sub">Need at least two weigh-ins in the active view to project the current weight slope forward.</div>
          <div class="trust-row trust-inline"><span class="trust-pill projected">Projected</span><span class="trust-pill logged">Observed weigh-ins</span></div>
          <div class="confidence-pill low">Low confidence</div>
          <div class="tiny">Observed trend projection</div>
        </div>
      `,
    deficitPace
      ? `
        <div class="forecast-card mobile-secondary">
        <div class="eyebrow">30-Day Deficit Pace</div>
        <div class="value">~${weightLabel(Math.abs(deficitPace.projectedLoss))}</div>
          <div class="sub">If intake stays near the recent ${deficitPace.intakeDays}-day average of ${energyLabel(deficitPace.avgIntake)}, the current maintenance gap implies about ${weightLabel(Math.abs(deficitPace.projectedLoss))} of movement in 30 days.</div>
          <div class="trust-row trust-inline"><span class="trust-pill projected">Projected</span><span class="trust-pill estimated">Estimated TDEE</span></div>
          <div class="confidence-pill ${deficitPace.confidence.cls}">${deficitPace.confidence.label}</div>
          <div class="tiny">${formatShortDate(deficitPace.startDate)}–${formatShortDate(deficitPace.endDate)} · ${deficitPace.avgDeficit >= 0 ? 'Deficit' : 'Surplus'} pace: ${energyLabel(Math.abs(deficitPace.avgDeficit))}/day vs ~${energyLabel(deficitPace.maintenance)} current TDEE</div>
        </div>
      `
      : `
        <div class="forecast-card mobile-secondary">
          <div class="eyebrow">30-Day Deficit Pace</div>
          <div class="value">—</div>
          <div class="sub">Need enough intake data in the active view to project the current deficit pace.</div>
          <div class="trust-row trust-inline"><span class="trust-pill projected">Projected</span><span class="trust-pill estimated">Estimated TDEE</span></div>
          <div class="confidence-pill low">Low confidence</div>
          <div class="tiny">Deficit-based estimate</div>
        </div>
      `,
    `
      <div class="forecast-card mobile-primary">
        <div class="eyebrow">Current Maintenance</div>
        ${(() => {
          const bp = bayesCurrent || bayesPosterior;
          if (bp) {
            return `<div class="value">~${energyLabel(bp.mean)}</div>
        <div class="sub">${bayesCurrent ? `Current estimate partially pools the latest ${bp.recentWindowDays}-day evidence toward the weight-adjusted historical average.` : `Historical Bayesian posterior from ${bp.nObs} weight-change intervals.`}</div>
        <div class="trust-row trust-inline"><span class="trust-pill estimated">Bayesian inference</span></div>
        <div class="confidence-pill ${workingProfile.confidence.cls}">${workingProfile.confidence.label}</div>
        <div class="tiny">Historical average: ~${energyLabel(bayesPosterior?.mean ?? bp.mean)} · recent window: ~${energyLabel(bayesTimelineLatest?.mean ?? bp.mean)} · 68% range ${energyLabel(bp.ci68Low)}–${energyLabel(bp.ci68High)}</div>
        <div class="tiny">Uncertainty: ±${energyLabel(bp.statisticalSigma || 0)} model/statistical · ±${energyLabel(bp.loggingSigma || 0)} logging · creatine-adjusted weights</div>
        <div class="tiny">${activityTerms ? `Weekly activity associations (${activityTerms.confidence} confidence): ${activityTerms.stepPer1k >= 0 ? '+' : ''}${activityTerms.stepPer1k} kcal/1k steps · ${activityTerms.liftDay >= 0 ? '+' : ''}${activityTerms.liftDay} lift-day · ${activityTerms.drinkDay >= 0 ? '+' : ''}${activityTerms.drinkDay} drink-day` : 'Weekly activity effects are hidden until the model reaches at least moderate confidence.'}</div>
        <div class="tiny">${tdeeStability ? `Stability: ${tdeeStability.status} · 7-point rolling SD ${energyLabel(tdeeStability.recentSd)} · ${tdeeStability.fullGap >= 0 ? '+' : '−'}${energyLabel(Math.abs(tdeeStability.fullGap))} vs full-range posterior` : 'Stability score will appear once the rolling Bayesian timeline has enough points.'}${baselineExclusions ? ` · baseline-cut fallback excludes ${baselineExclusions.text}` : ''}</div>`;
          }
          const overallTDEEEnsemble = tdeeEnsembleProfile(analyticsDays);
          return `<div class="value">${energyLabel(tdeeBand.low)}–${energyLabel(tdeeBand.high)}</div>
        <div class="sub">Maintenance likely sits in this band, based on your full-cut weight trend and logged intake.</div>
        <div class="trust-row trust-inline"><span class="trust-pill estimated">Estimated maintenance band</span></div>
        <div class="confidence-pill ${workingProfile.confidence.cls}">${workingProfile.confidence.label}</div>
        <div class="tiny">Conservative trend estimate: ~${energyLabel(overallTDEEEnsemble.filtered.maintenance)} · Full-cut estimate: ~${energyLabel(overallTDEEEnsemble.endpoint.maintenance)} · Recent-window estimate: ~${energyLabel(overallTDEEEnsemble.recent.maintenance)} · Working midpoint: ~${energyLabel(workingProfile.maintenance)}${baselineExclusions ? ` · baseline-cut fallback excludes ${baselineExclusions.text}` : ''}</div>`;
        })()}
        ${renderTdeeLoggingSensitivity(bayesTimelineLatest || bayesPosterior)}
      </div>
    `,
    tdeeBacktest
      ? `
        <div class="forecast-card mobile-primary">
          <div class="eyebrow">28-Day Model Backtest</div>
          <div class="value">${weightLabel(tdeeBacktest.mae, 2)} MAE</div>
          <div class="sub">Walk-forward projections missed the realized creatine-adjusted 7-day average by ${weightLabel(tdeeBacktest.mae, 2)} on average.</div>
          <div class="trust-row trust-inline"><span class="trust-pill estimated">Historical validation</span><span class="trust-pill logged">No future leakage</span></div>
          <div class="tiny">${tdeeBacktest.count} checkpoints · mean error ${tdeeBacktest.meanError >= 0 ? '+' : ''}${weightLabel(tdeeBacktest.meanError, 2)} · 68% interval covered ${tdeeBacktest.coverage68}% · 95% covered ${tdeeBacktest.coverage95}%</div>
        </div>
      `
      : `
        <div class="forecast-card mobile-primary">
          <div class="eyebrow">28-Day Model Backtest</div>
          <div class="value">—</div>
          <div class="sub">More complete historical 28-day windows are needed before forecast accuracy can be scored.</div>
        </div>
      `,
    scaleStateCurrent && scaleStateGauge
      ? `
        <div class="forecast-card mobile-primary scale-noise-card ${scaleState.usableForBodyComp ? 'medium' : 'low'}" id="scaleStateCard">
          <div class="eyebrow">Scale State</div>
          <div class="value">${scaleStateDisplayOffset >= 0 ? '+' : ''}${weightLabel(scaleStateDisplayOffset, 2)}</div>
          <div class="sub">${scaleStateDisplayPosition} your empirically learned cut-state based on the 7-weigh-in average.${scaleStateRollingCutWeight == null ? '' : ` Rolling cut-state equivalent: ~${weightLabel(scaleStateRollingCutWeight, 1)}.`}</div>
          <div class="scale-state-gauge" aria-label="Current scale state from cut to fed">
            <div class="scale-state-track"></div>
            <div class="scale-state-tick cut" style="left:${scaleStateGauge.cut}%"><span>Cut</span></div>
            <div class="scale-state-tick fed" style="left:${scaleStateGauge.fed}%"><span>Fed</span></div>
            <div class="scale-state-marker" style="left:${scaleStateGauge.current}%"><span>Current</span></div>
          </div>
          <div class="noise-driver-list">
            ${(scaleStateCurrent.drivers || []).map(driver => `<div class="noise-driver"><span>${driver.label}</span><em>${driver.effectLbs >= 0 ? '+' : ''}${weightLabel(driver.effectLbs, 2)} · ${driver.detail}</em></div>`).join('')}
          </div>
          <div class="confidence-pill ${scaleState.usableForBodyComp ? 'medium' : 'low'}">${scaleState.usableForBodyComp ? 'Walk-forward validated' : 'Diagnostic only'}</div>
          <div class="tiny">${formatShortDate(scaleStateCurrent.date)} latest single-day estimate ${scaleStateCurrent.offsetAboveCut >= 0 ? '+' : ''}${weightLabel(scaleStateCurrent.offsetAboveCut, 2)} · likely ${scaleStateCurrent.offsetLow >= 0 ? '+' : ''}${weightValue(scaleStateCurrent.offsetLow, 1)} to ${scaleStateCurrent.offsetHigh >= 0 ? '+' : ''}${weightLabel(scaleStateCurrent.offsetHigh, 1)}</div>
          <div class="tiny">Walk-forward MAE ${weightLabel(scaleState.metrics?.[scaleState.selectedModel]?.mae || 0, 2)} across ${scaleState.validationRows} checks.${scaleNoise ? ` Scale-noise score ${scaleNoise.noiseScore}/100.` : ''}</div>
        </div>
      `
      : scaleNoise
      ? `
        <div class="forecast-card mobile-primary scale-noise-card ${scaleNoise.cls}">
          <div class="eyebrow">Scale Noise Check</div>
          <div class="value">${scaleNoise.noiseScore}/100</div>
          <div class="sub">${scaleNoise.noiseLabel} water/noise risk on the latest weigh-in.${scaleNoise.creatineWater > 0 ? ` Scale is carrying ~${creatineWaterRangeLabel(scaleNoise.creatineWater)} modeled creatine water.` : ''}</div>
          <div class="noise-driver-list">
            ${scaleNoise.topDrivers.length
              ? scaleNoise.topDrivers.map(driver => `<div class="noise-driver"><span>${driver.label}</span><em>${driver.detail}</em></div>`).join('')
              : '<div class="noise-driver quiet"><span>No major flags</span><em>latest scale read looks clean</em></div>'}
          </div>
          <div class="confidence-pill ${scaleNoise.cls}">${scaleNoise.trustLabel}</div>
          <div class="tiny">${formatShortDate(scaleNoise.date)} · ${weightLabel(scaleNoise.latestWeight)} latest${scaleNoise.rollingWeight == null ? '' : ` · ${scaleNoise.deltaVsRolling >= 0 ? '+' : ''}${weightLabel(scaleNoise.deltaVsRolling)} vs 7d avg`}${scaleNoise.creatineWater > 0 ? ` · non-creatine comparable ~${creatineAdjustedWeightRangeLabel(scaleNoise.latestWeight, scaleNoise.creatineWater)}` : ''}</div>
        </div>
      `
      : `
        <div class="forecast-card mobile-primary scale-noise-card medium">
          <div class="eyebrow">Scale Noise Check</div>
          <div class="value">—</div>
          <div class="sub">Need a recent weigh-in before the dashboard can score water/noise risk.</div>
          <div class="confidence-pill low">Low trust</div>
          <div class="tiny">Uses 7-day average, glycogen, creatine, alcohol, sleep, lifting, and vacation tags.</div>
        </div>
      `,
    `
      <div class="forecast-card mobile-primary">
        <div class="eyebrow">Latest Snapshot</div>
        <div class="value">${latestDay ? formatShortDate(latestDay.date) : '—'}</div>
        <div class="sub">${latestDay ? `${energyLabel(latestScore?.intake ?? latestDay.calories)}${latestScore?.includesDrinks ? ' incl. drinks' : ''}${latestScore ? ` (${buildBalance(latestScore.delta)} vs goal)` : ''} · ${Math.round(latestDay.protein)}g protein` : 'No entries in the active view.'}</div>
        <div class="sub">${latestSleep ? `${Math.round(latestSleep.perf)}% sleep · ${latestSleep.hours.toFixed(1)}h` : 'No sleep entry for the latest logged day.'}</div>
        <div class="trust-row trust-inline"><span class="trust-pill logged">Latest logged entries</span></div>
        <div class="mini-metric-grid">
          <div class="mini-metric"><div class="k">${calorieCurrent}</div><div class="t">Cal Goal</div></div>
          <div class="mini-metric"><div class="k">${proteinCurrent}</div><div class="t">Protein</div></div>
          <div class="mini-metric"><div class="k">${cleanCurrent}</div><div class="t">Clean Days</div></div>
        </div>
        <div class="tiny">${weighInDelta ? `${weightLabel(weighInDelta.latest.weight)} (${weighInDelta.delta > 0 ? '+' : ''}${weightLabel(weighInDelta.delta)} vs prior)` : latestWeightDay ? `${weightLabel(latestWeightDay.weight)} latest weigh-in` : 'No weigh-ins in active view'}${flags.length ? ` · ${flags.join(' · ')}` : ''}${sleepCurrent ? ` · ${sleepCurrent} sleep-target nights` : ''}</div>
      </div>
    `
  ].join('');
}

function renderCutInsightStrip(filteredDays, filteredSleep) {
  const plateau = plateauNoiseAssessment(filteredDays, filteredSleep);
  const scaleContext = recentScaleContext(getComparisonCurrentBaseDays(), 28);
  const energyBalance = energyBalanceSummary(filteredDays);
  const activeTdeeProfile = historicalTDEEProfile(filteredDays);
  const fullBayesTdee = freshBayesianPosterior(getAnalyticsDays());
  const tdeeStability = tdeeStabilityProfile();
  const agreement = modelAgreementSummary(filteredDays, filteredSleep);
  const scaleState = empiricalScaleState();
  const baselineExclusions = baselineExclusionSummary(getAnalyticsDays());
  const gap = scaleContext?.gap ?? null;
  const scaleContextValue = gap == null
    ? 'Need more weigh-ins'
    : gap < -0.35
      ? `Scale ~${weightLabel(Math.abs(gap))} above path`
      : gap > 0.35
        ? `Scale ~${weightLabel(Math.abs(gap))} below path`
        : 'Mostly aligned';
  const scaleContextSub = gap == null
    ? 'Need a contiguous logged window with at least two weigh-ins to compare deficit-implied loss with the filtered scale trend.'
    : `${scaleContext.spanDays}-day aligned window: deficit math implies ${weightLabel(Math.abs(scaleContext.expectedLoss || 0))} ${scaleContext.expectedLoss >= 0 ? 'of loss' : 'of gain'} while the filtered trend shows ${weightLabel(Math.abs(scaleContext.actualLoss || 0))} ${scaleContext.actualLoss >= 0 ? 'of loss' : 'of gain'}.`;
  const scaleContextTiny = scaleState?.current
    ? `${scaleContext ? `${formatShortDate(scaleContext.startDate)}–${formatShortDate(scaleContext.endDate)} · ${scaleContext.intakeDays} completed intake days · TDEE ~${energyLabel(scaleContext.maintenance)} · ` : ''}${formatShortDate(scaleState.current.date)} empirical scale state: ${scaleState.current.offsetAboveCut >= 0 ? '+' : ''}${weightLabel(scaleState.current.offsetAboveCut, 2)} vs cut · 7-weigh-in avg ${scaleState.current.rollingOffsetAboveCut >= 0 ? '+' : ''}${weightLabel(scaleState.current.rollingOffsetAboveCut, 2)}`
    : (energyBalance ? `${energyBalance.totalDeficit >= 0 ? '~' + energyLabel(Math.abs(energyBalance.totalDeficit)) + ' below' : '~' + energyLabel(Math.abs(energyBalance.totalDeficit)) + ' above'} maintenance in-range` : 'Scale-state context needs enough validated weigh-ins.');
  const maintenanceValue = tdeeStability
    ? tdeeStability.status[0].toUpperCase() + tdeeStability.status.slice(1)
    : activeTdeeProfile.confidence.label.replace(' confidence', '');
  const maintenanceSub = fullBayesTdee
    ? `Active maintenance is ~${energyLabel(activeTdeeProfile.maintenance)} with a full-range Bayesian anchor at ${energyLabel(fullBayesTdee.ci68Low)}–${energyLabel(fullBayesTdee.ci68High)}.`
    : `Active maintenance is ~${energyLabel(activeTdeeProfile.maintenance)} with a current range of ${energyLabel(activeTdeeProfile.rangeLow)}–${energyLabel(activeTdeeProfile.rangeHigh)}.`;
  const maintenanceTiny = tdeeStability
    ? `7-point rolling SD ${energyLabel(tdeeStability.recentSd)} · ${tdeeStability.fullGap >= 0 ? '+' : '−'}${energyLabel(Math.abs(tdeeStability.fullGap))} vs full-range Bayesian`
    : `${activeTdeeProfile.sampleSize || filteredDays.length} observations across ${activeTdeeProfile.spanDays || filteredDays.length} days`;
  const statusValueMap = {
    on_track: 'On Track',
    noise: 'Noise-Limited',
    plateau: 'Plateau Risk',
    small_signal: 'Signal Thin',
    unclear: 'Need Data'
  };
  document.getElementById('cutInsightStrip').innerHTML = `
    <div class="coach-card ${plateau.cls}">
      <div class="eyebrow">Cut Status</div>
      <div class="value">${statusValueMap[plateau.status] || 'Need Data'}</div>
      <div class="sub">${plateau.title}</div>
      <div class="tiny">${plateau.text}</div>
    </div>
    <div class="coach-card ${gap == null ? 'warn' : gap < -0.35 ? 'warn' : gap > 0.35 ? 'good' : 'good'}">
      <div class="eyebrow">Scale Context</div>
      <div class="value">${scaleContextValue}</div>
      <div class="sub">${scaleContextSub}</div>
      <div class="tiny">${scaleContextTiny}</div>
    </div>
    <div class="coach-card ${tdeeStability ? (tdeeStability.status === 'stable' ? 'good' : tdeeStability.status === 'settling' ? 'warn' : 'bad') : 'warn'}">
      <div class="eyebrow">Maintenance Confidence</div>
      <div class="value">${maintenanceValue}</div>
      <div class="sub">${maintenanceSub}</div>
      <div class="tiny">${maintenanceTiny}${baselineExclusions ? ` · baseline-cut fallback excludes ${baselineExclusions.text}` : ''}</div>
    </div>
    <div class="coach-card ${agreement.cls}">
      <div class="eyebrow">Model Agreement</div>
      <div class="value">${agreement.value}</div>
      <div class="sub">${agreement.sub}</div>
      <div class="tiny">${agreement.tiny}</div>
    </div>
  `;
}

function renderExecutiveSummary() {
  const filteredDays = getComparisonCurrentDays();
  const filteredSleep = getSleepForDays(getComparisonCurrentBaseDays());
  const previousBaseDays = getPreviousPeriodBaseDays();
  const previousDays = getPreviousPeriodDays();
  const previousSleep = getSleepForDays(previousBaseDays);
  const hasPriorPeriod = previousDays.length > 0;
  const hasPriorSleep = previousSleep.length > 0;
  const currentTrendLoss = weightTrendReality(filteredDays).actualLoss;
  const previousTrendLoss = weightTrendReality(previousDays).actualLoss;
  const current = summarizeRange(filteredDays, filteredSleep);
  const previous = summarizeRange(previousDays, previousSleep);
  const latestWeightRollingAvg = (() => {
    const recentWeights = filteredDays.filter(d => d.weight).slice(-7).map(d => d.weight);
    if (!recentWeights.length) return null;
    return recentWeights.reduce((sum, weight) => sum + weight, 0) / recentWeights.length;
  })();
  const latestCreatineWater = latestCreatineScaleAdjustment(filteredDays);
  const latestWeightRollingAvgCreatineAdjusted = latestWeightRollingAvg != null
    ? +(latestWeightRollingAvg - latestCreatineWater).toFixed(2)
    : null;
  const weightDelta = compareDelta(currentTrendLoss, previousTrendLoss, 'up', v => weightValue(Math.abs(v)).toString(), ` ${weightUnit()}`);
  const calDelta = compareDelta(current.avgCalories, previous.avgCalories, 'down', v => Math.round(energyValue(v) ?? 0).toLocaleString(), ` ${energyUnit()}`);
  const adjustedCalDelta = compareDelta(current.avgAdjustedCalories, previous.avgAdjustedCalories, 'down', v => Math.round(energyValue(v) ?? 0).toLocaleString(), ` ${energyUnit()}`);
  const proteinDelta = compareDelta(current.proteinHitRate, hasPriorPeriod ? previous.proteinHitRate : null, 'up', v => `${Math.round(v)}%`);
  const sleepDelta = compareDelta(current.avgSleepPerf, hasPriorSleep ? previous.avgSleepPerf : null, 'up', v => `${Math.round(v)}%`);
  const drinkDelta = compareDelta(current.drinkNights, hasPriorPeriod ? previous.drinkNights : null, 'down', v => `${Math.round(v)}`);
  const liftDelta = compareDelta(current.liftCount, hasPriorPeriod ? previous.liftCount : null, 'up', v => `${Math.round(v)}`);
  const trendReality = weightTrendReality(filteredDays);
  const scaleContext = recentScaleContext(getComparisonCurrentBaseDays(), 28);
  const energyBalance = energyBalanceSummary(filteredDays);
  const adjustedNetText = adjustedNetLabel(energyBalance);
  const adjustedNetState = adjustedNetDirection(energyBalance);
  const adjustedNetSub = energyBalance
    ? `${current.avgAdjustedCalories != null ? energyLabel(Math.round(current.avgAdjustedCalories)) : '—'} adjusted intake vs ~${energyLabel(energyBalance.maintenance)} historical maintenance · ${energyBalance.weeklyPace >= 0 ? '~' + energyLabel(Math.abs(energyBalance.weeklyPace)) + '/week deficit pace' : '~' + energyLabel(Math.abs(energyBalance.weeklyPace)) + '/week surplus pace'}`
    : 'No adjusted intake data';
  const plateau = plateauNoiseAssessment(filteredDays, filteredSleep);
  const lag = getLagMetrics(filteredDays, filteredSleep);
  const recommendations = recommendationList(current, previous, filteredDays, filteredSleep);
  const drivers = getDriverRanking(filteredDays, filteredSleep);
  const outliers = getOutliers(filteredDays, filteredSleep);
  const foodPatterns = foodPatternSummary(filteredDays);
  const behaviorDays = baselineAnalyticsDays(filteredDays);
  const behaviorSleep = filteredSleep.filter(d => !isVacationDate(d.date) && !isInDietBreak(d.date));
  const scorecardDays = behaviorDays.length ? behaviorDays : filteredDays;
  const scorecardSleep = behaviorSleep.length ? behaviorSleep : filteredSleep;
  const behaviorCurrent = summarizeRange(scorecardDays, scorecardSleep);
  const behaviorEnergyBalance = energyBalanceSummary(scorecardDays);
  const behaviorAdjustedNet = adjustedNetLabel(behaviorEnergyBalance);
  const behaviorExclusions = baselineExclusionSummary(filteredDays);
  const behaviorScope = behaviorExclusions
    ? `Excl. ${behaviorExclusions.text}.`
    : 'Eligible baseline days only.';
  const analyticsRangeDays = getAnalyticsDays();
  const activeTdeeProfile = historicalTDEEProfile(filteredDays);
  const fullBayesTdee = freshBayesianPosterior(analyticsRangeDays);
  const currentBayesTdee = freshCurrentTDEE(analyticsRangeDays);
  const rollingBayesTdee = freshBayesianTimelinePoint(analyticsRangeDays);
  const tdeeStability = tdeeStabilityProfile();
  const tdeeShift = tdeeShiftSummary(analyticsRangeDays);
  const activityTerms = tdeeActivityTerms(analyticsRangeDays);
  const baselineExclusions = baselineExclusionSummary(analyticsRangeDays);
  const coachTdee = endpointTDEEProfile(analyticsRangeDays);
  const activeTdeeSource = activeTdeeProfile.source === 'bayesian_historical'
    ? 'full-range Bayesian posterior'
    : activeTdeeProfile.source === 'bayesian_timeline'
      ? `rolling Bayesian estimate ending ${formatShortDate(activeTdeeProfile.posterior?.date || filteredDays[filteredDays.length - 1]?.date)}`
      : 'range-specific endpoint fallback';
  const activeTdeeSummary = activeTdeeProfile.rangeLow != null && activeTdeeProfile.rangeHigh != null
    ? `${energyLabel(activeTdeeProfile.rangeLow)}–${energyLabel(activeTdeeProfile.rangeHigh)}`
    : `~${energyLabel(activeTdeeProfile.maintenance)}`;

  renderHeroStage(current, previous, filteredDays, filteredSleep);
  renderForecastStrip(filteredDays, filteredSleep);
  renderCutInsightStrip(filteredDays, filteredSleep);

  document.getElementById('stickySummary').innerHTML = `
    <div class="summary-hero">
      <div class="eyebrow">Summary Window</div>
      <div class="hero-value">${labelForDays(getComparisonCurrentBaseDays())}</div>
      <div class="hero-sub">${filteredDays.length} tracked days, ${filteredSleep.length} sleep entries, filtered to ${filterLabel()}. ${hasPriorPeriod ? `Compared with ${previousDays.length} prior days from ${compareModeLabel()}.` : 'No prior period is available; choose a shorter preset to compare.'} ${plateau.title}</div>
    </div>
    <div class="summary-chip"><div class="eyebrow">Weight</div><div class="value">${current.lastWeight != null ? weightLabel(current.lastWeight) : '—'}</div><div class="sub">${hasPriorPeriod ? weightDelta.detail : 'Latest selected-range weigh-in'}${latestCreatineWater > 0 ? `<br>Includes ~${creatineWaterRangeLabel(latestCreatineWater)} creatine water` : ''}</div></div>
    <div class="summary-chip"><div class="eyebrow">Adjusted Net</div><div class="value">${adjustedNetText}</div><div class="sub">${adjustedNetSub}</div></div>
    <div class="summary-chip"><div class="eyebrow">Protein Hit Rate</div><div class="value">${Math.round(current.proteinHitRate)}%</div><div class="sub">${hasPriorPeriod ? `vs prior: ${proteinDelta.text}` : 'Selected-range adherence'}</div></div>
    <div class="summary-chip"><div class="eyebrow">Sleep</div><div class="value">${current.avgSleepPerf != null ? `${Math.round(current.avgSleepPerf)}%` : '—'}</div><div class="sub">${current.avgSleepHours != null ? `${current.avgSleepHours.toFixed(1)}h avg` : 'No sleep data'}</div></div>
  `;

  document.getElementById('executiveKpis').innerHTML = [
    { label: 'Current Weight', value: current.lastWeight != null ? weightLabel(current.lastWeight) : '—', sub: [
      trendReality.actualLoss != null ? `${trendReality.actualLoss >= 0 ? 'Smoothed trend down' : 'Smoothed trend up'} ${weightValue(Math.abs(trendReality.actualLoss))} ${weightUnit()} in range` : 'No weigh-ins',
      latestWeightRollingAvg != null ? `Current 7-day rolling avg ${weightLabel(latestWeightRollingAvg)}` : null,
      latestWeightRollingAvgCreatineAdjusted != null && latestCreatineWater > 0 ? `Ex-creatine comparable ~${creatineAdjustedWeightRangeLabel(latestWeightRollingAvg, latestCreatineWater)}; midpoint ${weightLabel(latestWeightRollingAvgCreatineAdjusted)}` : null
    ].filter(Boolean).join('<br>'), delta: weightDelta },
    { label: 'Adjusted Net', value: adjustedNetText, sub: `${adjustedNetSub}${adjustedNetState === 'neutral' ? ' · maintenance-adjacent' : ''}`, delta: adjustedCalDelta },
    { label: 'Protein Adherence', value: `${Math.round(current.proteinHitRate)}%`, sub: current.avgProtein != null ? `${Math.round(current.avgProtein)}g average protein` : 'No data', delta: proteinDelta },
    { label: 'Sleep Performance', value: current.avgSleepPerf != null ? `${Math.round(current.avgSleepPerf)}%` : '—', sub: current.avgSleepHours != null ? `${current.avgSleepHours.toFixed(1)}h average sleep` : 'No sleep data', delta: sleepDelta },
    { label: 'Drink Nights', value: `${current.drinkNights}`, sub: `${Math.round(current.cleanRate)}% clean-day rate`, delta: drinkDelta, mobileOptional: true },
    { label: 'Lift Frequency', value: `${current.liftCount}x`, sub: `${(current.liftCount / Math.max(current.daysCount, 1) * 7).toFixed(1)} lifts/week pace`, delta: liftDelta, mobileOptional: true }
  ].map(kpi => `
    <div class="kpi-card${kpi.mobileOptional ? ' mobile-optional' : ''}">
      <div class="eyebrow">${kpi.label}</div>
      <div class="value">${kpi.value}</div>
      ${kpi.delta.available ? `<div class="delta-row"><span class="delta-pill ${kpi.delta.cls}">${kpi.delta.text}</span></div>` : ''}
      <div class="sub">${kpi.sub}</div>
    </div>
  `).join('');

  document.getElementById('compareGrid').innerHTML = hasPriorPeriod ? [
    { label: 'Weight Trend', delta: weightDelta, note: `Selected range vs ${compareModeLabel()}` },
    { label: 'Calories', delta: calDelta, note: calDelta.detail },
    { label: 'Protein Hit Rate', delta: proteinDelta, note: proteinDelta.detail },
    { label: 'Sleep Performance', delta: sleepDelta, note: sleepDelta.detail },
    { label: 'Drink Nights', delta: drinkDelta, note: drinkDelta.detail },
    { label: 'Lift Count', delta: liftDelta, note: `${current.liftCount} vs ${previous.liftCount}` },
    { label: 'Expected vs Trend Loss', delta: compareDelta(scaleContext?.actualLoss, scaleContext?.expectedLoss, 'up', v => weightValue(Math.abs(v)).toString(), ` ${weightUnit()}`), note: scaleContext ? `${weightValue(scaleContext.actualLoss)} ${weightUnit()} observed trend vs ${weightValue(scaleContext.expectedLoss)} ${weightUnit()} deficit-implied · ${scaleContext.spanDays}-day aligned window` : 'Need a contiguous logged window with at least two weigh-ins' }
  ].map(item => `
    <div class="compare-card">
      <div class="eyebrow">${item.label}</div>
      <div class="delta">${item.delta.text}</div>
      <div class="tiny">${item.note}</div>
    </div>
  `).join('') : '<div class="compare-empty">No prior period is available for this range. Choose 7D, 14D, 28D, 90D, or This month to enable period comparisons.</div>';

  document.getElementById('tdeeDetailPanel').innerHTML = `
    <div class="tdee-detail-lead">
      The active range <strong>${labelForDays(getComparisonCurrentBaseDays())}</strong> is currently using the <strong>${activeTdeeSource}</strong>, which puts working maintenance around <strong>${activeTdeeSummary}</strong>.
      ${activeTdeeProfile.source === 'endpoint' ? 'This fallback is more sensitive to short-term noise, so use the Bayesian rows below as the steadier cross-check.' : 'The cards below show the broader full-cut anchor and the newer recent-window cross-check so it is easier to see why the number moves.'}
    </div>
    <div class="tdee-detail-grid">
      <div class="tdee-detail-card">
        <div class="eyebrow">Active Range</div>
        <div class="value">~${energyLabel(activeTdeeProfile.maintenance)}</div>
        <div class="sub">${activeTdeeSource}</div>
        <div class="confidence-pill ${activeTdeeProfile.confidence.cls}">${activeTdeeProfile.confidence.label}</div>
        <div class="tiny">${activeTdeeProfile.sampleSize || filteredDays.length} observations across ${activeTdeeProfile.spanDays || filteredDays.length} days</div>
      </div>
      <div class="tdee-detail-card">
        <div class="eyebrow">Current Maintenance</div>
        <div class="value">${currentBayesTdee ? `~${energyLabel(currentBayesTdee.mean)}` : '—'}</div>
        <div class="sub">${currentBayesTdee ? `${energyLabel(currentBayesTdee.ci68Low)}–${energyLabel(currentBayesTdee.ci68High)} 68% range, partially pooled from recent and historical evidence` : 'Current partially pooled maintenance is unavailable.'}</div>
        ${currentBayesTdee ? '<div class="confidence-pill high">Modeled current</div>' : '<div class="confidence-pill low">Low confidence</div>'}
        <div class="tiny">${currentBayesTdee ? `Recent ${currentBayesTdee.recentWindowDays}-day estimate ${energyLabel(currentBayesTdee.recentMean)} · historical average ${energyLabel(currentBayesTdee.historicalMean)} · weight adjustment ${currentBayesTdee.weightAdjustment >= 0 ? '+' : ''}${energyLabel(currentBayesTdee.weightAdjustment)}` : 'Run update_bayes.py after adding new data.'}</div>
      </div>
      <div class="tdee-detail-card">
        <div class="eyebrow">Historical Average</div>
        <div class="value">${fullBayesTdee ? `~${energyLabel(fullBayesTdee.mean)}` : '—'}</div>
        <div class="sub">${fullBayesTdee ? `${energyLabel(fullBayesTdee.ci68Low)}–${energyLabel(fullBayesTdee.ci68High)} across the full cut; use this as context, not forward maintenance` : 'Historical Bayesian posterior unavailable.'}</div>
        ${fullBayesTdee ? '<div class="confidence-pill high">Historical anchor</div>' : '<div class="confidence-pill low">Low confidence</div>'}
        <div class="tiny">${fullBayesTdee ? `${fullBayesTdee.nObs} creatine-adjusted observations · model σ ${energyLabel(fullBayesTdee.statisticalSigma)} · logging σ ${energyLabel(fullBayesTdee.loggingSigma)}` : 'Run update_bayes.py after adding new data.'}</div>
      </div>
      <div class="tdee-detail-card">
        <div class="eyebrow">Stability</div>
        <div class="value">${tdeeStability ? tdeeStability.status[0].toUpperCase() + tdeeStability.status.slice(1) : '—'}</div>
        <div class="sub">${tdeeStability ? `${energyLabel(tdeeStability.recentSd)} rolling SD across the latest ${tdeeStability.points} Bayesian timeline points` : 'Need more rolling Bayesian points before the dashboard can say whether maintenance is stable or still moving around.'}</div>
        <div class="confidence-pill ${tdeeStability ? tdeeStability.confidence.cls : 'low'}">${tdeeStability ? tdeeStability.confidence.label : 'Low confidence'}</div>
        <div class="tiny">${tdeeStability ? `${tdeeStability.fullGap >= 0 ? '+' : '−'}${energyLabel(Math.abs(tdeeStability.fullGap))} vs the full-range posterior · ${tdeeStability.drift >= 0 ? '+' : '−'}${energyLabel(Math.abs(tdeeStability.drift))} drift across the recent window` : 'Stability becomes more useful once we have a longer rolling Bayesian timeline.'}</div>
      </div>
    </div>
    <div class="tdee-detail-note">
      <strong>Recent TDEE shift</strong>
      <p>${tdeeShift ? `The rolling Bayesian estimate is ${tdeeShift.direction === 'flat' ? 'roughly flat' : `${tdeeShift.delta >= 0 ? 'up' : 'down'} ${energyLabel(Math.abs(tdeeShift.delta))}` } versus ${formatShortDate(tdeeShift.previous.date)} (${energyLabel(tdeeShift.previous.mean)} → ${energyLabel(tdeeShift.latest.mean)} over ${tdeeShift.daysApart} days).` : 'Need at least two recent rolling Bayesian points to summarize how maintenance is moving.'}</p>
    </div>
    <div class="tdee-detail-note">
      <strong>Coach estimate vs Bayesian</strong>
      <p>${fullBayesTdee ? `A simple coach-style estimate from recency-weighted intake plus endpoint weight change lands around ${energyLabel(coachTdee.maintenance)}, versus the Bayesian full-range anchor at ~${energyLabel(fullBayesTdee.mean)} (${coachTdee.maintenance >= fullBayesTdee.mean ? '+' : '−'}${energyLabel(Math.abs(coachTdee.maintenance - fullBayesTdee.mean))}).` : `A simple coach-style estimate from recency-weighted intake plus endpoint weight change lands around ${energyLabel(coachTdee.maintenance)}. The Bayesian anchor will show up here when the cached posterior is available for the current analytics range.`}</p>
    </div>
    <div class="tdee-detail-note">
      <strong>How to read the different estimates</strong>
      <p>Historical average summarizes the entire cut. Current maintenance combines the latest rolling estimate with that history, including the expected maintenance shift at your present body weight. The active-range value is what the current view uses and falls back to an endpoint estimate when a matching Bayesian point is unavailable.${baselineExclusions ? ` Baseline-cut cross-checks exclude ${baselineExclusions.text} so those tagged spans do not redefine the normal cutting baseline.` : ''}</p>
    </div>
    <div class="tdee-detail-note">
      <strong>Activity-associated deltas</strong>
      <p>${activityTerms ? `Complete weekly aggregates associate about ${activityTerms.stepPer1k >= 0 ? '+' : ''}${activityTerms.stepPer1k} kcal per 1k steps, ${activityTerms.liftDay >= 0 ? '+' : ''}${activityTerms.liftDay} kcal per lift day, and ${activityTerms.drinkDay >= 0 ? '+' : ''}${activityTerms.drinkDay} kcal per drink day. These are associations, not causal measurements.` : 'Weekly activity deltas stay hidden until complete-week aggregates reach at least moderate confidence.'}</p>
    </div>
  `;

  document.getElementById('actionList').innerHTML = recommendations.map(rec => `
    <div class="insight-item">
      <strong>${rec.title}</strong>
      <p>${rec.text}</p>
    </div>
  `).join('');

  document.getElementById('behaviorScorecard').innerHTML = [
    { label: 'Calories', value: behaviorCurrent.calorieHitRate == null ? '—' : `${behaviorCurrent.calorieHitRate}%`, sub: `${behaviorCurrent.calorieScore.count}/${behaviorCurrent.calorieScore.total} eligible days at their phase target · adjusted net ${behaviorAdjustedNet}. ${behaviorCurrent.avgAdjustedCalories != null ? `${energyLabel(Math.round(behaviorCurrent.avgAdjustedCalories))}/day incl. est. drinks.` : ''} ${behaviorScope}` },
    { label: 'Protein', value: `${Math.round(behaviorCurrent.proteinHitRate)}%`, sub: `${scorecardDays.filter(hitProteinFloor).length}/${scorecardDays.length} eligible days at protein floor (${proteinGoalRangeLabel(scorecardDays)}) · ${currentStreak(scorecardDays, hitProteinFloor)} current / ${bestStreak(scorecardDays, hitProteinFloor)} best. ${behaviorScope}` },
    { label: 'Sleep Perf', value: `${Math.round(behaviorCurrent.sleepHitRate)}%`, sub: `${scorecardSleep.filter(d => d.perf >= goals.sleepPerf).length}/${scorecardSleep.length || 0} eligible nights at sleep target · ${currentStreak(scorecardSleep, d => d.perf >= goals.sleepPerf)} current / ${bestStreak(scorecardSleep, d => d.perf >= goals.sleepPerf)} best. ${behaviorScope}` },
    { label: 'Bedtime', value: `${Math.round(behaviorCurrent.bedtimeHitRate)}%`, sub: `Goal: ${goals.bedtime}. ${behaviorScope}` },
    { label: 'Clean Nights', value: `${Math.round(behaviorCurrent.cleanRate)}%`, sub: `${behaviorCurrent.drinkNights} drink nights across eligible days · ${currentStreak(scorecardDays, d => !d.drinks)} current / ${bestStreak(scorecardDays, d => !d.drinks)} best clean streak. ${behaviorScope}` },
    { label: 'Lifts / Week', value: `${(behaviorCurrent.liftCount / Math.max(behaviorCurrent.daysCount, 1) * 7).toFixed(1)}`, sub: `${behaviorCurrent.liftCount} sessions across ${behaviorCurrent.daysCount} eligible days. ${behaviorScope}` }
  ].map(card => `
    <div class="score-card">
      <div class="eyebrow">${card.label}</div>
      <div class="value">${card.value}</div>
      <div class="sub">${card.sub}</div>
    </div>
  `).join('');

  document.getElementById('patternList').innerHTML = [
    { title: 'Weekday pattern', text: getWeekdayPatternText(filteredSleep) },
    { title: 'Weekend effect', text: current.avgWeekendSleep != null && current.avgWeekdaySleep != null ? `Weekend sleep averages ${current.avgWeekendSleep.toFixed(1)}% vs ${current.avgWeekdaySleep.toFixed(1)}% on weekdays.` : 'Not enough sleep data to compare weekends vs weekdays.' },
    { title: 'Plateau vs noise', text: plateau.text },
    { title: 'Drink-following mornings', text: lag.drinkSleepGap != null ? `${lag.afterDrinkAvg.toFixed(1)}% sleep after drink nights vs ${lag.afterCleanAvg.toFixed(1)}% after clean nights (gap: ${lag.drinkSleepGap.toFixed(1)} pts).` : 'Need more drink-vs-clean sleep contrast in the selected range.' },
    { title: 'Sleep to waking-day intake', text: lag.poorSleepNextDayGap != null ? `${energyLabel(lag.poorSleepNextDayAvg)} after poor sleep vs ${energyLabel(lag.goodSleepNextDayAvg)} after good sleep.` : 'Need more sleep/intake pairs to compare waking-day intake.' },
    { title: 'Highest-calorie outlier', text: `${outliers.highCal.date.slice(5)} at ${energyLabel(outliers.highCal.calories)}.` },
    { title: 'Lowest sleep outlier', text: outliers.lowSleep ? `${outliers.lowSleep.date.slice(5)} at ${outliers.lowSleep.perf}% sleep performance after ${outliers.lowSleep.hours}h.` : 'No sleep entries.' },
    { title: 'Largest logged weight drop', text: outliers.biggestWeightDrop ? `${outliers.biggestWeightDrop.date.slice(5)} moved ${weightValue(Math.abs(outliers.biggestWeightDrop.delta))} ${weightUnit()} vs the previous weigh-in.` : 'Not enough weigh-ins to detect jumps.' }
  ].map(item => `
    <div class="insight-item">
      <strong>${item.title}</strong>
      <p>${item.text}</p>
    </div>
  `).join('');

  document.getElementById('driverList').innerHTML = drivers.map(driver => `
    <div class="driver-item">
      <strong>${driver.title}</strong>
      <p>${driver.text}</p>
      <p class="subtle-note">${driver.sample}</p>
    </div>
  `).join('');

  document.getElementById('foodPatternList').innerHTML = [
    { title: `Foods overrepresented on on-target days (n=${foodPatterns.onTrackCount})`, text: foodPatterns.onTrackFoods.length ? foodPatterns.onTrackFoods.map(formatFoodAssoc).join(', ') : 'No food stands out as especially associated with on-target days in this range.' },
    { title: `Foods overrepresented on high-calorie days (n=${foodPatterns.overTargetCount})`, text: foodPatterns.overTargetFoods.length ? foodPatterns.overTargetFoods.map(formatFoodAssoc).join(', ') : 'No food stands out as especially associated with over-target days in this range.' },
    { title: `Foods before poor-sleep follow-up days (n=${foodPatterns.poorNextSleepCount})`, text: foodPatterns.poorNextSleepFoods.length ? foodPatterns.poorNextSleepFoods.map(formatFoodAssoc).join(', ') : 'No food stands out as especially associated with poor next-day sleep in this range.' },
    { title: 'Most consistent staples', text: foodPatterns.stapleFoods.length ? foodPatterns.stapleFoods.join(', ') : 'No repeated foods found.' }
  ].map(item => `
    <div class="insight-item">
      <strong>${item.title}</strong>
      <p>${item.text}</p>
    </div>
  `).join('');
}

function dayOfWeekAverages(days) {
  const buckets = [[], [], [], [], [], [], []];
  days.forEach(d => {
    const idx = new Date(d.date + 'T12:00:00').getDay();
    buckets[(idx + 6) % 7].push(d.perf);
  });
  return buckets.map(vals => vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : 0);
}

function bedtimeBuckets(days) {
  const buckets = [
    { label: 'Before 2am', values: [] },
    { label: '2am–4am', values: [] },
    { label: 'After 4am', values: [] }
  ];
  days.forEach(d => {
    let hour = d.bedtime_hour > 12 ? d.bedtime_hour - 24 : d.bedtime_hour;
    if (hour < 2) buckets[0].values.push(d.perf);
    else if (hour < 4) buckets[1].values.push(d.perf);
    else buckets[2].values.push(d.perf);
  });
  return buckets.map(bucket => ({
    label: `${bucket.label}\n(n=${bucket.values.length})`,
    value: bucket.values.length ? +(bucket.values.reduce((a, b) => a + b, 0) / bucket.values.length).toFixed(1) : 0
  }));
}

function renderSleepInsights() {
  const filteredSleep = getFilteredSleep();
  const badges = document.getElementById('sleepInsightBadges');
  if (!filteredSleep.length) {
    badges.innerHTML = '<div class="badge">No sleep data in the selected range.</div>';
    return;
  }

  const lag = getLagMetrics(getFilteredDays(), filteredSleep);
  const bedtimeCorr = pearson(
    filteredSleep.map(d => (d.bedtime_hour > 12 ? d.bedtime_hour - 24 : d.bedtime_hour)),
    filteredSleep.map(d => d.perf)
  );
  const bucketData = bedtimeBuckets(filteredSleep);
  const dowAvg = dayOfWeekAverages(filteredSleep);
  const dowLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const bestDowIdx = dowAvg.indexOf(Math.max(...dowAvg));
  const worstDowIdx = dowAvg.indexOf(Math.min(...dowAvg.filter(v => v > 0)));
  const respStart = filteredSleep[0]?.resp;
  const respEnd = filteredSleep[filteredSleep.length - 1]?.resp;

  badges.innerHTML = `
    <div class="badge rose"><strong>${lag.afterDrinkAvg?.toFixed(1) ?? '—'}% vs ${lag.afterCleanAvg?.toFixed(1) ?? '—'}%</strong>Previous-night drinks vs logged clean nights on next-morning sleep (n=${lag.afterDrinkCount}/${lag.afterCleanCount})</div>
    <div class="badge rose"><strong>r = ${bedtimeCorr.toFixed(2)}</strong>Normalized bedtime vs same-night sleep quality (n=${filteredSleep.length})</div>
    <div class="badge amber"><strong>${bucketData.map(b => `${Math.round(b.value)}%`).join(' → ')}</strong>Sleep perf by bedtime bucket with explicit lag framing</div>
    <div class="badge blue"><strong>${dowLabels[bestDowIdx]} ${dowAvg[bestDowIdx].toFixed(1)}% · ${dowLabels[worstDowIdx]} ${dowAvg[worstDowIdx].toFixed(1)}%</strong>Best vs worst day of week for sleep</div>
    <div class="badge green"><strong>${lag.poorSleepNextDayAvg != null ? energyLabel(lag.poorSleepNextDayAvg) : '—'} vs ${lag.goodSleepNextDayAvg != null ? energyLabel(lag.goodSleepNextDayAvg) : '—'}</strong>Waking-day food + alcohol after poor vs good sleep (n=${lag.nextDayCalSample})</div>
    <div class="badge sky"><strong>${lag.liftNextDayWeightGap != null ? formatSignedWeight(lag.liftNextDayWeightGap) : '—'}</strong>Next-day scale move after lift days vs rest days (lag framing)</div>
    <div class="badge sky"><strong>${respStart?.toFixed(1) ?? '—'} → ${respEnd?.toFixed(1) ?? '—'} rpm</strong>Respiratory rate change across selected range</div>
  `;

  // Recovery bottleneck analysis
  const bottleneckEl = document.getElementById('recoveryBottleneckInsight');
  if (bottleneckEl) {
    const bottlenecks = filteredSleep.map(d => recoveryBottleneck(d)).filter(Boolean);
    if (bottlenecks.length >= 3) {
      const avgComponents = {};
      bottlenecks.forEach(components => {
        components.forEach(c => {
          if (!avgComponents[c.name]) avgComponents[c.name] = { total: 0, count: 0 };
          avgComponents[c.name].total += c.value;
          avgComponents[c.name].count++;
        });
      });
      const sorted = Object.entries(avgComponents)
        .map(([name, { total, count }]) => ({ name, avg: Math.round(total / count) }))
        .sort((a, b) => a.avg - b.avg);
      const weakest = sorted[0];
      const strongest = sorted[sorted.length - 1];
      bottleneckEl.innerHTML = `<div class="badge amber" style="max-width:100%;"><strong>Recovery Bottleneck: ${weakest.name} (avg ${weakest.avg}%)</strong>Your weakest recovery component is ${weakest.name} at ${weakest.avg}% average, while ${strongest.name} leads at ${strongest.avg}%. Focus on improving ${weakest.name} for the biggest recovery gains.</div>`;
    } else {
      bottleneckEl.innerHTML = '';
    }
  }

  // Macro ratio → sleep correlation
  const macroSleepEl = document.getElementById('macroSleepInsight');
  if (macroSleepEl) {
    const filteredDays = getFilteredDays();
    const msc = macroSleepCorrelations(filteredDays, filteredSleep);
    if (msc) {
      const strongest = [
        { label: 'Carb %', r: msc.carbPctVsPerf },
        { label: 'Fat %', r: msc.fatPctVsPerf },
        { label: 'Protein %', r: msc.proteinPctVsPerf },
        { label: 'Total calories', r: msc.caloriesVsPerf }
      ].sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0];
      const cq = msc.carbQuartiles;
      macroSleepEl.innerHTML = `<div class="badge blue" style="max-width:100%;"><strong>Macro → Sleep: ${strongest.label} has strongest link (r = ${strongest.r.toFixed(2)})</strong>Carb % vs sleep perf: r = ${msc.carbPctVsPerf.toFixed(2)} · Fat %: r = ${msc.fatPctVsPerf.toFixed(2)} · Protein %: r = ${msc.proteinPctVsPerf.toFixed(2)} · Total cal: r = ${msc.caloriesVsPerf.toFixed(2)}. ${cq[0].label} days (${cq[0].range}): ${cq[0].avgPerf}% avg sleep · ${cq[1].label} days (${cq[1].range}): ${cq[1].avgPerf}% avg sleep. (n=${msc.sampleSize})</div>`;
    } else {
      macroSleepEl.innerHTML = '';
    }
  }

  // Multi-day alcohol rebound
  const reboundEl = document.getElementById('alcoholReboundInsight');
  if (reboundEl) {
    const filteredDays = getFilteredDays();
    const rebound = alcoholRebound(filteredDays);
    if (rebound && rebound.some(r => r.calDelta != null)) {
      const lines = rebound.filter(r => r.calDelta != null).map(r =>
        `Day+${r.lag}: ${r.calDelta > 0 ? '+' : ''}${energyLabel(r.calDelta)} cal (n=${r.drinkNextCal.n}/${r.cleanNextCal.n})${r.sleepDelta != null ? ` · ${r.sleepDelta > 0 ? '+' : ''}${r.sleepDelta} pts sleep` : ''}`
      ).join(' · ');
      const maxLag = rebound.filter(r => r.calDelta != null).sort((a, b) => Math.abs(b.calDelta) - Math.abs(a.calDelta))[0];
      reboundEl.innerHTML = `<div class="badge rose" style="max-width:100%;"><strong>Alcohol Rebound: biggest calorie impact at day+${maxLag.lag} (${maxLag.calDelta > 0 ? '+' : ''}${energyLabel(maxLag.calDelta)})</strong>${lines}. Positive = more calories after drink nights vs clean nights.</div>`;
    } else {
      reboundEl.innerHTML = '';
    }
  }

  // Bedtime quintile optimization
  const bedtimeQEl = document.getElementById('bedtimeQuintileInsight');
  if (bedtimeQEl) {
    const quartiles = bedtimeQuintileAnalysis(filteredSleep);
    if (quartiles) {
      const best = quartiles.reduce((a, b) => a.avgPerf > b.avgPerf ? a : b);
      const worst = quartiles.reduce((a, b) => a.avgPerf < b.avgPerf ? a : b);
      const qText = quartiles.map(q => `${q.label} (${q.hourRange}): ${q.avgPerf}% · ${q.avgHours}h (n=${q.count})`).join(' · ');
      bedtimeQEl.innerHTML = `<div class="badge green" style="max-width:100%;"><strong>Optimal Bedtime: ${best.hourRange} → ${best.avgPerf}% avg sleep</strong>${qText}. Your best sleep happens in the "${best.label}" window; "${worst.label}" (${worst.hourRange}) averages only ${worst.avgPerf}%.</div>`;
    } else {
      bedtimeQEl.innerHTML = '';
    }
  }
}

// =====================================================================
// WEIGHT CHART (enhanced: rolling avg + drink/lift markers + goal annotation)
// =====================================================================
registerChart('weightChart', canvas => {
  const weightPoints = [];
  ACTIVE_MONTHS.forEach(m => {
    data[m.key].filter(d=>d.weight).forEach(d => weightPoints.push({ x: d.date.slice(5)+' ('+m.label+')', y: d.weight, date: d.date }));
  });
  const weightVals = weightPoints.map(p => p.y);
  const weightRolling = rollingAvg(weightVals, 7);
  const weightDates = weightPoints.map(p => p.date);

  // Glycogen-adjusted weight: removes the glycogen+water delta vs. the Jan 6 DXA reference.
  // Interpretation: "what would scale say if you were carrying the same glycogen as Jan 6?"
  // When the line is ABOVE actual weight → you're more depleted now than at reference.
  const glycoAdjWeights = weightPoints.map(p => {
    const s = glycogenByDate[p.date];
    if (!s) return null;
    const delta = s.massLbs - glycogenRefState.massLbs; // positive = carrying more glyco/water now
    return +( (p.y - delta) ).toFixed(1);
  });
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels: weightPoints.map(p=>p.x),
      datasets: [
        {
          label: 'Weight',
          data: weightVals,
          borderColor: '#34d399', backgroundColor: 'rgba(52,211,153,0.08)',
          pointRadius: weightPoints.map(p => {
            const isDrink = drinkDates.has(p.date);
            const isLift = liftDates.has(p.date);
            return isDrink || isLift ? 7 : 5;
          }),
          pointStyle: weightPoints.map(p => drinkDates.has(p.date) ? 'triangle' : liftDates.has(p.date) ? 'rectRot' : 'circle'),
          pointBackgroundColor: weightPoints.map(p => {
            if (drinkDates.has(p.date)) return EVENT_COLORS.drink;
            if (liftDates.has(p.date)) return EVENT_COLORS.lift;
            return '#34d399';
          }),
          tension: 0.3, fill: true, spanGaps: true
        },
        {
          label: '7-day Avg',
          data: weightRolling,
          borderColor: 'rgba(251,191,36,0.6)', borderDash: [6,3],
          pointRadius: 0, tension: 0.4, fill: false, spanGaps: true, borderWidth: 2
        },
        // Dataset 2 reserved for trend line (pushed dynamically by updateWeightChart)
        // Dataset 3 reserved for glyco-adjusted (pushed dynamically by updateWeightChart)
      ]
    },
    options: {
      ...chartDefaults(),
      onClick: (evt, elements) => {
        if (!elements.length) return;
        const el = elements[0];
        if (el.datasetIndex === 0) openPanel(weightDates[el.index]);
      },
      plugins: {
        ...chartDefaults().plugins,
        legend: { display: true, labels: { generateLabels: () => [
          { text: '● Weight', fillStyle:'#34d399', strokeStyle:'transparent', fontColor:'#94a3b8' },
          { text: '— 7-day avg', fillStyle:'rgba(251,191,36,0.6)', strokeStyle:'transparent', fontColor:'#94a3b8' },
          { text: '30d expected lane', fillStyle:'rgba(56,189,248,0.18)', strokeStyle:'rgba(56,189,248,0.35)', fontColor:'#94a3b8' },
          { text: '-- Trend', fillStyle:'rgba(251,113,133,0.6)', strokeStyle:'transparent', fontColor:'#94a3b8' },
          { text: '-- Glyco-adj (vs Jan 6)', fillStyle:'rgba(192,132,252,0.75)', strokeStyle:'transparent', fontColor:'#94a3b8' },
          { text: '▲ Drink day', fillStyle:EVENT_COLORS.drink, strokeStyle:'transparent', fontColor:'#94a3b8' },
          { text: '■ Lift day', fillStyle:EVENT_COLORS.lift, strokeStyle:'transparent', fontColor:'#94a3b8' },
          { text: '-- Creatine event', fillStyle:EVENT_COLORS.supplement, strokeStyle:'transparent', fontColor:'#94a3b8' },
        ], color:'#94a3b8', font:{size:11}, boxWidth:10, padding:14 } },
        tooltip: { ...chartDefaults().plugins.tooltip, callbacks: {
          label: ctx => {
            if (ctx.datasetIndex === 0) return ` ${ctx.parsed.y} ${weightUnit()}`;
            if (ctx.datasetIndex === 1) return ` 7d avg: ${ctx.parsed.y.toFixed(1)} ${weightUnit()}`;
            const s = glycogenByDate[weightDates[ctx.dataIndex]];
            return s ? ` Glyco-adj: ${ctx.parsed.y} ${weightUnit()} (glycogen ${s.loadPct}% loaded)` : '';
          }
        }}
      },
      scales: { x: { ...chartDefaults().scales.x, ticks: { ...TICK(), maxTicksLimit: 20 } }, y: { ...chartDefaults().scales.y, ticks: { ...TICK(), stepSize: useMetric ? 1 : 2, callback: v => v+' '+weightUnit() } } }
    }
  });
});

// =====================================================================
// ACTUAL VS GLYCOGEN-ADJUSTED WEIGHT
// =====================================================================
registerChart('gpWeightChart', () => {
  const gpEl = document.getElementById('gpWeightChart');
  const rowEl = document.getElementById('gpWeightChartRow');
  if (!gpEl) return;
  const adjustedPoints = allDays
    .filter(d => d.weight && glycogenByDate[d.date])
    .map(d => {
      const state = glycogenByDate[d.date];
      const delta = +(state.massLbs - glycogenRefState.massLbs).toFixed(2);
      return {
        date: d.date,
        actual: weightValue(d.weight),
        adjusted: weightValue(+(d.weight - delta).toFixed(2)),
        delta: weightValue(delta, 2),
        loadPct: state.loadPct,
        glycogenG: state.glycogenG,
        massLbs: state.massLbs
      };
    });
  if (!adjustedPoints.length) {
    if (rowEl) rowEl.style.display = 'none';
    return;
  }
  const labels = adjustedPoints.map(p => p.date.slice(5));
  const actual = adjustedPoints.map(p => p.actual);
  const adjusted = adjustedPoints.map(p => p.adjusted);
  const deltas = adjustedPoints.map(p => p.delta);
  const wBounds = calcAxisBounds([...actual, ...adjusted].filter(v => v != null), 2);

  const chart = new Chart(gpEl, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Actual weight',
          data: actual,
          borderColor: 'rgba(52,211,153,0.95)',
          backgroundColor: 'rgba(52,211,153,0.1)',
          pointRadius: 2.5,
          pointHoverRadius: 5,
          fill: false,
          tension: 0.3,
          borderWidth: 2,
          order: 2
        },
        {
          label: 'Glycogen-adjusted',
          data: adjusted,
          borderColor: 'rgba(192,132,252,0.9)',
          backgroundColor: 'rgba(192,132,252,0.08)',
          borderDash: [5, 5],
          pointRadius: 0,
          fill: false,
          tension: 0.3,
          borderWidth: 2,
          order: 1
        },
        {
          label: 'Modeled glycogen/water delta',
          type: 'bar',
          data: deltas,
          yAxisID: 'y2',
          backgroundColor: deltas.map(v => (v || 0) >= 0 ? 'rgba(59,130,246,0.18)' : 'rgba(251,191,36,0.18)'),
          borderColor: deltas.map(v => (v || 0) >= 0 ? 'rgba(59,130,246,0.45)' : 'rgba(251,191,36,0.45)'),
          borderWidth: 1,
          borderRadius: 3,
          borderSkipped: false,
          order: 3
        }
      ]
    },
    options: {
      ...chartDefaults(),
      plugins: {
        ...chartDefaults().plugins,
        rangeHighlights: vacationHighlightConfig(adjustedPoints.map(p => p.date)),
        legend: {
          display: true,
          labels: { generateLabels: () => [
            { text: '— Actual weight', fillStyle: 'rgba(52,211,153,0.95)', strokeStyle: 'transparent', fontColor: '#94a3b8' },
            { text: '- - Glycogen-adjusted', fillStyle: 'rgba(192,132,252,0.9)', strokeStyle: 'transparent', fontColor: '#94a3b8' },
            { text: '▮ Modeled glycogen/water delta', fillStyle: 'rgba(59,130,246,0.28)', strokeStyle: 'transparent', fontColor: '#94a3b8' },
          ], color: '#94a3b8', font: { size: 11 }, boxWidth: 10, padding: 14 }
        },
        tooltip: {
          ...mobileAwareTooltip({ displayColors: !isMobileChartViewport() }),
          callbacks: {
            title: ctx => adjustedPoints[ctx[0].dataIndex]?.date || '',
            label: ctx => {
              if (ctx.datasetIndex === 0) return ` Actual: ${ctx.parsed.y} ${weightUnit()}`;
              if (ctx.datasetIndex === 1) return ` Glyco-adjusted: ${ctx.parsed.y} ${weightUnit()}`;
              if (ctx.datasetIndex === 2) return ` Glycogen/water delta vs Jan 6: ${ctx.parsed.y > 0 ? '+' : ''}${ctx.parsed.y} ${weightUnit()}`;
              return null;
            },
            afterBody: ctx => {
              if (isMobileChartViewport()) return [];
              const point = adjustedPoints[ctx[0].dataIndex];
              if (!point) return [];
              return [
                `Modeled glycogen load: ${point.loadPct}% (${point.glycogenG}g)`,
                `Modeled glycogen + water mass: ~${point.massLbs} lbs`
              ];
            }
          }
        }
      },
      scales: {
        x: { ...chartDefaults().scales.x, ticks: { ...TICK(), maxTicksLimit: 20 } },
        y: { ...chartDefaults().scales.y, min: Math.floor(wBounds.min), max: Math.ceil(wBounds.max),
             ticks: { ...TICK(), stepSize: useMetric ? 1 : 2, callback: v => `${v} ${weightUnit()}` } },
        y2: {
          ...chartDefaults().scales.y,
          position: 'right',
          grid: { drawOnChartArea: false },
          ticks: { ...TICK(), stepSize: useMetric ? 0.5 : 1, callback: v => `${v > 0 ? '+' : ''}${v} ${weightUnit()}` },
          title: { display: true, text: `Delta vs Jan 6 (${weightUnit()})`, color: '#94a3b8', font: { size: 10 } }
        }
      }
    }
  });
  return chart;
});

// =====================================================================
// BODY COMPOSITION
// =====================================================================
registerChart('bodyCompChart', canvas => {
  const bodyComp = bodyCompEstimate();
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels: bodyComp.map(d => d.date.slice(5)),
      datasets: [
        {
          label: 'Estimated Fat Range Upper',
          data: bodyComp.map(d => d.measured ? null : +d.fatHigh.toFixed(1)),
          borderColor: 'rgba(248,113,113,0)',
          backgroundColor: 'rgba(248,113,113,0.08)',
          pointRadius: 0,
          pointHoverRadius: 0,
          pointHitRadius: 0,
          borderWidth: 0,
          fill: false,
          yAxisID: 'y'
        },
        {
          label: 'Estimated Fat Range Lower',
          data: bodyComp.map(d => d.measured ? null : +d.fatLow.toFixed(1)),
          borderColor: 'rgba(248,113,113,0)',
          backgroundColor: 'rgba(248,113,113,0.08)',
          pointRadius: 0,
          pointHoverRadius: 0,
          pointHitRadius: 0,
          borderWidth: 0,
          fill: '-1',
          yAxisID: 'y'
        },
        {
          label: 'Est. Fat Mass',
          data: bodyComp.map(d => +d.fat.toFixed(1)),
          borderColor: '#f87171', backgroundColor: 'rgba(248,113,113,0.15)',
          pointRadius: bodyComp.map(d => d.measured ? 0 : 4), pointHoverRadius: 7, tension: 0.3, fill: true, borderWidth: 2.5,
          yAxisID: 'y'
        },
        {
          label: 'Est. Lean Mass',
          data: bodyComp.map(d => +d.lean.toFixed(1)),
          borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.08)',
          pointRadius: bodyComp.map(d => d.measured ? 0 : 3), tension: 0.3, fill: true, borderWidth: 2,
          yAxisID: 'y2'
        },
        {
          label: 'Measured DXA Fat',
          data: bodyComp.map(d => d.measured ? +d.fat.toFixed(1) : null),
          borderColor: '#f87171', backgroundColor: '#fff7ed', pointBackgroundColor: '#fff7ed',
          pointBorderColor: '#f87171', pointBorderWidth: 2, pointRadius: 7, pointHoverRadius: 8, showLine: false,
          yAxisID: 'y'
        },
        {
          label: 'Measured DXA Lean',
          data: bodyComp.map(d => d.measured ? +d.lean.toFixed(1) : null),
          borderColor: '#f59e0b', backgroundColor: '#fef3c7', pointBackgroundColor: '#fef3c7',
          pointBorderColor: '#f59e0b', pointBorderWidth: 2, pointRadius: 7, pointHoverRadius: 8, showLine: false,
          yAxisID: 'y2'
        },
      ]
    },
    options: {
      ...chartDefaults(),
      interaction: { mode: 'index', intersect: false, axis: 'x' },
      plugins: { ...chartDefaults().plugins,
        rangeHighlights: vacationHighlightConfig(bodyComp.map(d => d.date)),
        legend: {
          display: true,
          labels: {
            color:'#94a3b8',
            font:{size:11},
            boxWidth:10,
            padding:14,
            filter: item => !['Estimated Fat Range Upper', 'Estimated Fat Range Lower'].includes(item.text)
          }
        },
        tooltip: { ...chartDefaults().plugins.tooltip, filter: ctx => ![0, 1].includes(ctx.datasetIndex), callbacks: {
          title: ctx => bodyComp[ctx[0].dataIndex].date,
          label: ctx => {
            const d = bodyComp[ctx.dataIndex];
            if (ctx.datasetIndex === 2) return ` Est. fat: ${weightLabel(d.fat)} (~${d.bodyFatPct.toFixed(1)}% BF)`;
            if (ctx.datasetIndex === 3) return ` Est. lean: ${weightLabel(d.lean)}`;
            if (ctx.datasetIndex === 4) return ` Measured fat: ${weightLabel(d.fat)} (~${d.bodyFatPct.toFixed(1)}% BF)`;
            return ` Measured lean: ${weightLabel(d.lean)}`;
          },
          afterBody: ctx => {
            const d = bodyComp[ctx[0].dataIndex];
            if (!d) return [];
            const gs = glycogenByDate[d.date];
            const glycoNote = gs ? `  Glycogen: ${gs.loadPct}% loaded (~${gs.glycogenG}g, +${gs.waterG}g water)` : '';
            if (d.measured) {
              const refLoad = glycogenRefState.loadPct;
              const scanDelta = gs ? (gs.loadPct - refLoad).toFixed(1) : null;
              const deltaNote = scanDelta !== null ? `  vs Jan 6 reference: ${scanDelta > 0 ? '+' : ''}${scanDelta}% glycogen load` : '';
              return [`  DXA measured point on ${d.scanLabel || d.date}`, `  Total: ${weightLabel(d.weight)}`, glycoNote, deltaNote].filter(Boolean);
            }
            return [
              `  Estimated from dynamic DXA model`,
              bodyCompCreatineNote(d),
              `  Modeled BF range: ${d.bodyFatPctLow.toFixed(1)}%–${d.bodyFatPctHigh.toFixed(1)}%`,
              `  Total: ${weightLabel(d.weight)}`,
              glycoNote
            ].filter(Boolean);
          }
        }}
      },
      scales: {
        x: { ...chartDefaults().scales.x, ticks:{...TICK(),maxTicksLimit:16} },
        y: {
          ...chartDefaults().scales.y, position: 'left',
          title: { display:true, text:`Fat Mass (${weightUnit()})`, color:'#f87171', font:{size:10} },
          ticks: { ...TICK(), callback: v => v + ' ' + weightUnit() }
        },
        y2: {
          ...chartDefaults().scales.y, position: 'right',
          title: { display:true, text:`Lean Mass (${weightUnit()})`, color:'#f59e0b', font:{size:10} },
          ticks: { ...TICK(), callback: v => v + ' ' + weightUnit() },
          grid: { drawOnChartArea: false }
        }
      }
    }
  });
});

// =====================================================================
// GLYCOGEN LOAD CHART
// =====================================================================
registerChart('glycogenChart', () => {
  const el = document.getElementById('glycogenChart');
  if (!el || !glycogenStates.length) return;

  // Colour each point by load level: green ≥70 %, amber 40–70 %, red <40 %
  const loadColors = glycogenStates.map(s =>
    s.loadPct >= 70 ? 'rgba(52,211,153,0.55)' :
    s.loadPct >= 40 ? 'rgba(251,191,36,0.55)' :
                      'rgba(248,113,113,0.55)'
  );

  // Mark the two DXA scan dates
  const dxaDates = DXA_SCANS.map(scan => scan.date);
  const dxaLabels = Object.fromEntries(DXA_SCANS.map(scan => [scan.date, `DXA ${formatShortDate(scan.date)}`]));

  const chart = new Chart(el, {
    type: 'line',
    data: {
      labels: glycogenStates.map(s => s.date.slice(5)),
      datasets: [
        {
          label: 'Glycogen Load %',
          data: glycogenStates.map(s => s.loadPct),
          borderColor: 'rgba(192,132,252,0.9)',
          backgroundColor: loadColors,
          pointBackgroundColor: loadColors,
          pointRadius: glycogenStates.map(s => dxaDates.includes(s.date) ? 8 : 2),
          pointStyle: glycogenStates.map(s => dxaDates.includes(s.date) ? 'triangle' : 'circle'),
          tension: 0.4, fill: false, borderWidth: 2
        },
        // Shaded fill zone — draw a zero-opacity area so we can colour the background
        {
          label: '_fill',
          data: glycogenStates.map(() => 100),
          borderColor: 'transparent',
          backgroundColor: 'rgba(192,132,252,0.04)',
          pointRadius: 0, fill: '-1', tension: 0
        }
      ]
    },
    options: {
      ...chartDefaults(),
      plugins: {
        ...chartDefaults().plugins,
        rangeHighlights: vacationHighlightConfig(glycogenStates.map(s => s.date)),
        legend: { display: false },
        tooltip: { ...chartDefaults().plugins.tooltip, callbacks: {
          title: ctx => glycogenStates[ctx[0].dataIndex]?.date || '',
          label: ctx => {
            if (ctx.dataset.label === '_fill') return null;
            const s = glycogenStates[ctx.dataIndex];
            if (!s) return '';
            const lines = [
              ` Glycogen: ${s.loadPct}% loaded (${s.glycogenG}g)`,
              ` Bound water: ~${(s.waterG / 453.592).toFixed(2)} lbs`,
              ` Glyco+water mass: ~${s.massLbs} lbs`,
            ];
            if (s.drinkKcal > 0) lines.push(` 🍺 Alcohol: ~${s.drinkKcal} kcal — impaired synthesis + liver depletion applied`);
            if (dxaDates.includes(s.date)) lines.unshift(` 📍 ${dxaLabels[s.date]}`);
            return lines;
          }
        }}
      },
      scales: {
        x: { ...chartDefaults().scales.x, ticks: { ...TICK(), maxTicksLimit: 18 } },
        y: {
          ...chartDefaults().scales.y, min: 0, max: 100,
          ticks: { ...TICK(), stepSize: 20, callback: v => v + '%' },
          title: { display: true, text: 'Glycogen Load %', color: '#94a3b8', font: { size: 10 } }
        }
      }
    }
  });

  // Populate the summary card
  const latest = glycogenStates[glycogenStates.length - 1];
  const jan6   = glycogenByDate[DXA_SCAN_PREV.date];
  const apr8   = glycogenByDate[DXA_SCAN.date];
  const noteEl = document.getElementById('glycogenNote');
  if (noteEl && latest) {
    noteEl.textContent = `Current: ${latest.loadPct}% loaded (~${latest.massLbs} lbs glyco+water)`;
  }
  const compEl = document.getElementById('glycogenDxaCompare');
  if (compEl && jan6 && apr8) {
    const lbsDiff = (apr8.massLbs - jan6.massLbs).toFixed(2);
    const sign = lbsDiff > 0 ? '+' : '';
    compEl.innerHTML = `
      <span>Jan 6 DXA: <strong>${jan6.loadPct}%</strong> loaded (${jan6.massLbs} lbs glyco+water)</span>
      <span>Apr 8 DXA: <strong>${apr8.loadPct}%</strong> loaded (${apr8.massLbs} lbs glyco+water)</span>
      <span>Difference: <strong>${sign}${lbsDiff} lbs</strong> — estimated glycogen/water artifact between scans</span>
      <span style="color:var(--col-green)">Glycogen-corrected lean mass on Apr 8: ~<strong>${(DXA_SCAN.leanMass - parseFloat(lbsDiff)).toFixed(1)} lbs</strong></span>`;
  }
  return chart;
});

// =====================================================================
// CALORIES CHART (enhanced: goal line + rolling avg)
// =====================================================================
let calorieMode = persistedState.calorieMode || 'latest';
let chosenMonths = Array.isArray(persistedState.chosenMonths) ? persistedState.chosenMonths : [];

function monthLineChart(canvas) {
  const options = chartDefaults();
  options.scales.x.type = 'linear';
  options.scales.x.title = { display: true, text: 'Day of month', color: TICK().color, font: { size: 11 } };
  options.scales.x.ticks.precision = 0;
  options.scales.x.ticks.maxTicksLimit = isMobileChartViewport() ? 8 : 16;
  options.plugins.tooltip.callbacks.title = points => points[0]?.raw?.date || `Day ${points[0]?.parsed.x}`;
  options.onClick = (event, elements, chart) => {
    const point = elements[0];
    if (!point) return;
    const date = chart.data.datasets[point.datasetIndex].data[point.index]?.date;
    if (date) openPanel(date);
  };
  return new Chart(canvas, { type: 'line', data: { datasets: [] }, options });
}
registerChart('caloriesChart', monthLineChart);

// =====================================================================
// WATERFALL DEFICIT
// =====================================================================
// updateWaterfallChart fills the selected period from the same balance as Overview.

registerChart('waterfallChart', canvas => new Chart(canvas, {
  type: 'bar',
  data: {
    labels: [],
    datasets: [
      {
        label: 'Cumulative Deficit',
        data: [],
        borderRadius: 2, borderSkipped: false,
        yAxisID: 'y'
      },
      {
        label: 'Daily Deficit/Surplus',
        type: 'line',
        data: [],
        segment: { borderColor: ctx => { const v = ctx.p0.parsed.y; return v >= 0 ? 'rgba(52,211,153,0.9)' : 'rgba(248,113,113,0.9)'; } },
        backgroundColor: 'transparent',
        tension: 0.2, fill: false, borderWidth: 2,
        yAxisID: 'y2'
      }
    ]
  },
  options: {
    ...chartDefaults(),
    plugins: { ...chartDefaults().plugins,
      legend: { display: true, labels: { color:'#94a3b8', font:{size:11}, boxWidth:10, padding:14 } }
    },
    scales: {
      x: { ...chartDefaults().scales.x, ticks:{...TICK(),maxTicksLimit:20} },
      y: { ...chartDefaults().scales.y, position:'left', title:{display:true,text:`Cumulative (${energyUnit()})`,color:'#64748b',font:{size:10}}, ticks:{...TICK(),callback:v=>v.toLocaleString()} },
      y2: { ...chartDefaults().scales.y, position:'right', title:{display:true,text:`Daily (${energyUnit()})`,color:'#64748b',font:{size:10}}, ticks:{...TICK(),callback:v=>(v>0?'+':'')+v}, grid:{drawOnChartArea:false} }
    }
  }
}));

// =====================================================================
// COMBINED MACRO CHART (enhanced)
// =====================================================================
let currentMetric = ['protein', 'carbs', 'fat'].includes(persistedState.currentMetric) ? persistedState.currentMetric : 'protein';
let macroVisibility = Array.isArray(persistedState.macroVisibility) && persistedState.macroVisibility.length === ACTIVE_MONTHS.length ? persistedState.macroVisibility : Array(ACTIVE_MONTHS.length).fill(true);
const metricBounds = { protein:{min:80,max:250,step:20}, carbs:{min:40,max:310,step:30}, fat:{min:10,max:160,step:15} };

registerChart('macroChart', monthLineChart);

document.querySelectorAll('.mtab[data-metric]').forEach(btn => {
  btn.addEventListener('click', () => {
    currentMetric = btn.dataset.metric;
    updateMacroChart(nutritionMonths);
    syncControlsFromState();
    persistUiState();
  });
});

document.getElementById('calModes').addEventListener('click', event => {
  const btn = event.target.closest('button[data-mode]');
  if (!btn) return;
  calorieMode = btn.dataset.mode;
  updateCaloriesChart(nutritionMonths);
  persistUiState();
});

// =====================================================================
// MACRO COMPOSITION
// =====================================================================
function macroSplitForDay(day) {
  const proteinKcal = day.protein * 4;
  const carbsKcal = day.carbs * 4;
  const fatKcal = day.fat * 9;
  const totalKcal = proteinKcal + carbsKcal + fatKcal;
  if (!totalKcal) {
    return { proteinPct: 0, carbsPct: 0, fatPct: 0, proteinKcal, carbsKcal, fatKcal, totalKcal };
  }
  return {
    proteinPct: +(proteinKcal / totalKcal * 100).toFixed(1),
    carbsPct: +(carbsKcal / totalKcal * 100).toFixed(1),
    fatPct: +(fatKcal / totalKcal * 100).toFixed(1),
    proteinKcal,
    carbsKcal,
    fatKcal,
    totalKcal
  };
}

registerChart('macroStackedChart', canvas => {
  const macroSplitDays = allDays.map(macroSplitForDay);
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels: allDays.map(d => d.date.slice(5)),
      datasets: [
        { label:'Protein (%)', data: macroSplitDays.map(d => d.proteinPct), backgroundColor:'rgba(99,102,241,0.08)', borderColor:'#6366f1', fill:false, tension:0.3, pointRadius:0, borderWidth:3 },
        { label:'Carbs (%)', data: macroSplitDays.map(d => d.carbsPct), backgroundColor:'rgba(56,189,248,0.08)', borderColor:'#38bdf8', fill:false, tension:0.3, pointRadius:0, borderWidth:3 },
        { label:'Fat (%)', data: macroSplitDays.map(d => d.fatPct), backgroundColor:'rgba(249,115,22,0.08)', borderColor:'#f97316', fill:false, tension:0.3, pointRadius:0, borderWidth:3 },
      ]
    },
    options: {
      ...chartDefaults(),
      plugins: {
        ...chartDefaults().plugins,
        rangeHighlights: vacationHighlightConfig(macroTimelineDateKeys),
        legend: { display:true, labels:{color:'#94a3b8',font:{size:11},boxWidth:10,padding:14} },
        tooltip: {
          mode:'index',
          ...chartDefaults().plugins.tooltip,
          callbacks:{
            title: ctx => allDays[ctx[0].dataIndex]?.date || '',
            label: ctx => {
              const split = macroSplitDays[ctx.dataIndex];
              if (!split) return '';
              if (ctx.datasetIndex === 0) return ` Protein: ${split.proteinPct}% (${energyLabel(split.proteinKcal)})`;
              if (ctx.datasetIndex === 1) return ` Carbs: ${split.carbsPct}% (${energyLabel(split.carbsKcal)})`;
              return ` Fat: ${split.fatPct}% (${energyLabel(split.fatKcal)})`;
            },
            afterBody: ctx => {
              const split = macroSplitDays[ctx[0].dataIndex];
              return split ? [` Total from macros: ${energyLabel(split.totalKcal)}`] : [];
            }
          }
        }
      },
      scales: {
        x: { ...chartDefaults().scales.x, ticks:{...TICK(),maxTicksLimit:20} },
        y: { ...chartDefaults().scales.y, min:0, max:100, ticks:{...TICK(),stepSize:10,callback:v=>v+'%'} }
      }
    }
  });
});

// =====================================================================
// DONUT CHARTS
// =====================================================================
function prepareDonutCards(months) {
  const container = document.getElementById('donutChartsContainer');
  for (const month of ACTIVE_MONTHS) {
    const id = 'donut' + month.key;
    const visible = !!months[month.key]?.length;
    const existing = document.getElementById(id);
    if (existing) {
      existing.closest('.chart-card').hidden = !visible;
      continue;
    }
    if (!visible) continue;
    const card = document.createElement('div');
    card.className = 'chart-card';
    card.style.order = ACTIVE_MONTHS.indexOf(month);
    card.innerHTML = `<div class="card-header"><h3>${month.longLabel} — macro split</h3></div><div class="chart-wrapper medium"><canvas id="${id}"></canvas></div>`;
    container.appendChild(card);
    registerChart(id, canvas => new Chart(canvas, {
      type: 'doughnut',
      data: { labels: [], datasets: [{ data: [], backgroundColor: ['#6366f1','#38bdf8','#f97316'], borderWidth: 0, hoverOffset: 6 }] },
      options: { responsive: true, maintainAspectRatio: false, animation: false, cutout: '65%', plugins: {
        legend: { display: true, position: 'bottom', labels: { color: TICK().color, font: {size: 11}, padding: 10 } },
        tooltip: { callbacks: {} }
      }}
    }));
  }
}

// Dynamically generate month toggle buttons for calories + macro charts
(function initMonthToggles() {
  ['calToggles', 'macroToggles'].forEach((containerId, chartIdx) => {
    const chartName = chartIdx === 0 ? 'calories' : 'macro';
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';
    ACTIVE_MONTHS.forEach((m, idx) => {
      const btn = document.createElement('button');
      btn.className = 'mtoggle';
      btn.dataset.chart = chartName;
      btn.dataset.idx = idx;
      btn.textContent = m.label;
      btn.style.setProperty('--month-color', m.color);
      btn.addEventListener('click', () => {
        const selected = [...container.querySelectorAll('button[aria-pressed="true"]')];
        if (selected.length === 1 && selected[0] === btn) return;
        const next = new Set(selected.map(button => Number(button.dataset.idx)));
        if (next.has(idx)) next.delete(idx);
        else next.add(idx);
        if (chartName === 'calories') {
          calorieMode = 'custom';
          chosenMonths = Array.from(next, index => ACTIVE_MONTHS[index].key);
          updateCaloriesChart(nutritionMonths);
        } else {
          macroVisibility[idx] = next.has(idx);
          updateMacroChart(nutritionMonths);
        }
        persistUiState();
      });
      container.appendChild(btn);
    });
  });
})();

// =====================================================================
// LIFTING & DRINKS CHARTS
// =====================================================================
const activityMonthBuckets = calendarActivityMonthBuckets();
registerChart('liftingChart', canvas => new Chart(canvas, {
  type: 'bar',
  data: {
    labels: ACTIVE_MONTHS.map(m => m.longLabel),
    datasets: [{ data: ACTIVE_MONTHS.map(m => liftDayCount(activityMonthBuckets[m.key] || [])), backgroundColor: ACTIVE_MONTHS.map(m => m.color), borderRadius:6, borderSkipped:false }]
  },
  options: { ...chartDefaults(), plugins: { ...chartDefaults().plugins, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => ` ${ctx.parsed.y} lifting sessions` } } }, scales: { x: { ...chartDefaults().scales.x }, y: { ...chartDefaults().scales.y, beginAtZero:true, ticks:{...TICK(),stepSize:2} } } }
}));

registerChart('drinksChart', canvas => new Chart(canvas, {
  type: 'bar',
  data: {
    labels: ACTIVE_MONTHS.map(m => m.longLabel),
    datasets: [{ data: ACTIVE_MONTHS.map(m => drinkDayCount(activityMonthBuckets[m.key] || [])), backgroundColor: ACTIVE_MONTHS.map(m => m.color + '99'), borderRadius:6, borderSkipped:false }]
  },
  options: { ...chartDefaults(), plugins: { ...chartDefaults().plugins, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => ` ${ctx.parsed.y} drink days` } } }, scales: { x: { ...chartDefaults().scales.x }, y: { ...chartDefaults().scales.y, beginAtZero:true, ticks:{...TICK(),stepSize:1} } } }
}));

// LIFT VS REST DAY comparison — percent delta vs rest day
const liftDayMacros = allDays.filter(d => d.lifting === 'Y');
const restDayMacros = allDays.filter(d => d.lifting !== 'Y');

function liftRestDeltaRows(days) {
  const lift = days.filter(d => d.lifting === 'Y');
  const rest = days.filter(d => d.lifting !== 'Y');
  const metrics = [
    { key: 'calories', label: 'Calories', unit: energyUnit(), valueFn: v => energyValue(v) },
    { key: 'protein', label: 'Protein', unit: 'g', valueFn: v => +(v ?? 0).toFixed(0) },
    { key: 'carbs', label: 'Carbs', unit: 'g', valueFn: v => +(v ?? 0).toFixed(0) },
    { key: 'fat', label: 'Fat', unit: 'g', valueFn: v => +(v ?? 0).toFixed(0) }
  ];
  return metrics.map(metric => {
    const liftAvgRaw = avg(lift, metric.key);
    const restAvgRaw = avg(rest, metric.key);
    const deltaRaw = liftAvgRaw - restAvgRaw;
    const pctDelta = restAvgRaw ? (deltaRaw / restAvgRaw) * 100 : 0;
    return {
      label: metric.label,
      unit: metric.unit,
      liftAvgRaw,
      restAvgRaw,
      liftValue: metric.valueFn(liftAvgRaw),
      restValue: metric.valueFn(restAvgRaw),
      deltaRaw: metric.valueFn(deltaRaw),
      pctDelta: +pctDelta.toFixed(1)
    };
  });
}

function liftRestDisplayDelta(pctDelta) {
  if (!Number.isFinite(pctDelta)) return 0;
  if (pctDelta === 0) return 0.35;
  if (Math.abs(pctDelta) < 0.35) return Math.sign(pctDelta) * 0.35;
  return pctDelta;
}

registerChart('liftRestChart', canvas => new Chart(canvas, {
  type: 'bar',
  data: {
    labels: liftRestDeltaRows(allDays).map(r => r.label),
    datasets: [
      {
        label: `Lift vs Rest Delta`,
        data: liftRestDeltaRows(allDays).map(r => liftRestDisplayDelta(r.pctDelta)),
        backgroundColor: liftRestDeltaRows(allDays).map(r => r.pctDelta > 0 ? 'rgba(245,158,11,0.75)' : r.pctDelta < 0 ? 'rgba(248,113,113,0.75)' : 'rgba(148,163,184,0.7)'),
        borderRadius: 6,
        borderSkipped: false
      }
    ]
  },
  options: {
    ...chartDefaults(),
    indexAxis: 'y',
    plugins: {
      ...chartDefaults().plugins,
      legend: { display: false },
      tooltip: { ...chartDefaults().plugins.tooltip, callbacks: {
        label: ctx => {
          const row = liftRestDeltaRows(allDays)[ctx.dataIndex];
          return ` Lift vs rest: ${row.pctDelta > 0 ? '+' : ''}${row.pctDelta}%`;
        },
        afterBody: ctx => {
          const row = liftRestDeltaRows(allDays)[ctx[0].dataIndex];
          return [
            ` Lift days: ${row.liftValue.toLocaleString()} ${row.unit}`,
            ` Rest days: ${row.restValue.toLocaleString()} ${row.unit}`,
            ` Raw delta: ${row.deltaRaw > 0 ? '+' : ''}${row.deltaRaw.toLocaleString()} ${row.unit}`
          ];
        }
      }}
    },
    scales: {
      x: {
        ...chartDefaults().scales.x,
        ticks: { ...TICK(), callback: v => `${v}%` },
        suggestedMin: -20,
        suggestedMax: 20
      },
      y: { ...chartDefaults().scales.y, ticks: { ...TICK(), autoSkip: false } }
    }
  }
}));

// =====================================================================
// ROLLING ADHERENCE CHART
// =====================================================================
registerChart('adherenceChart', canvas => {
  const initAdherence = rollingAdherence(allDays);
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels: initAdherence ? initAdherence.labels : [],
      datasets: [
        {
          label: 'Calorie goal hit %',
          data: initAdherence ? initAdherence.calHit : [],
          borderColor: 'rgba(251,191,36,0.9)',
          backgroundColor: 'rgba(251,191,36,0.08)',
          fill: true,
          tension: 0.3,
          pointRadius: 0,
          borderWidth: 2
        },
        {
          label: 'Protein floor hit %',
          data: initAdherence ? initAdherence.proHit : [],
          borderColor: 'rgba(52,211,153,0.9)',
          backgroundColor: 'rgba(52,211,153,0.08)',
          fill: true,
          tension: 0.3,
          pointRadius: 0,
          borderWidth: 2
        }
      ]
    },
    options: {
      ...chartDefaults(),
      scales: {
        x: { ...chartDefaults().scales.x, ticks: { ...TICK(), maxTicksLimit: 12 } },
        y: { ...chartDefaults().scales.y, min: 0, max: 100, ticks: { ...TICK(), callback: v => v + '%' } }
      },
      plugins: {
        ...chartDefaults().plugins,
        rangeHighlights: vacationHighlightConfig(initAdherence ? initAdherence.dates : []),
        legend: { display: true, labels: { color: '#94a3b8', font: { size: 11 }, boxWidth: 10, padding: 14 } },
        tooltip: {
          ...chartDefaults().plugins.tooltip,
          callbacks: {
            label: ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y}%`
          }
        }
      }
    }
  });
});

// =====================================================================
// DAILY STEPS CHART
// =====================================================================
registerChart('stepsChart', canvas => {
  const initSteps = stepStats(allDays);
  const initStepSegments = initSteps
    ? initSteps.allDates.map((date, index) => stepBarSegments(date, initSteps.allSteps[index], initSteps.goalSteps))
    : [];
  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: initSteps ? initSteps.allLabels : [],
      datasets: [
        {
          label: 'Regular walking',
          data: initStepSegments.map(segment => segment.regularSteps),
          backgroundColor: initStepSegments.map(segment => segment.regularColor),
          borderRadius: ctx => Number.isFinite(ctx.chart.data.datasets[1].data[ctx.dataIndex])
            ? { topLeft: 0, topRight: 0, bottomLeft: 3, bottomRight: 3 }
            : 3,
          borderSkipped: false,
          stack: 'steps',
          order: 2
        },
        {
          label: 'UREVO · 12% incline',
          data: initStepSegments.map(segment => segment.urevoSteps),
          backgroundColor: STEP_BAR_COLORS.urevo,
          borderColor: STEP_BAR_COLORS.urevoBorder,
          borderWidth: 1.5,
          borderRadius: { topLeft: 3, topRight: 3, bottomLeft: 0, bottomRight: 0 },
          borderSkipped: false,
          stack: 'steps',
          order: 2
        },
        {
          label: '7-day avg',
          type: 'line',
          data: initSteps ? [...Array(6).fill(null), ...initSteps.rollingAvg] : [],
          borderColor: 'rgba(251,191,36,0.9)',
          backgroundColor: 'transparent',
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.3,
          stack: 'rollingAvg',
          order: 1
        },
        {
          label: '8k goal',
          type: 'line',
          data: initSteps ? initSteps.allLabels.map(() => 8000) : [],
          borderColor: 'rgba(148,163,184,0.35)',
          borderDash: [4, 4],
          backgroundColor: 'transparent',
          borderWidth: 1.5,
          pointRadius: 0,
          tension: 0,
          stack: 'goal',
          order: 0
        }
      ]
    },
    options: {
      ...chartDefaults(),
      scales: {
        x: { ...chartDefaults().scales.x, stacked: true, ticks: { ...TICK(), maxTicksLimit: 12 } },
        y: { ...chartDefaults().scales.y, stacked: true, min: 0, ticks: { ...TICK(), callback: v => (v / 1000).toFixed(0) + 'k' } }
      },
      plugins: {
        ...chartDefaults().plugins,
        rangeHighlights: vacationHighlightConfig(initSteps ? initSteps.allDates : []),
        legend: { display: true, labels: { color: '#94a3b8', font: { size: 11 }, boxWidth: 10, padding: 14 } },
        tooltip: {
          ...chartDefaults().plugins.tooltip,
          callbacks: {
            title: ctx => ctx[0]?.chart?.$stepDates?.[ctx[0].dataIndex] || ctx[0]?.label || '',
            label: ctx => {
              if (ctx.datasetIndex === 0) {
                const date = ctx.chart.$stepDates?.[ctx.dataIndex];
                const record = date ? getStepRecordForDate(date) : null;
                return record?.inclineSteps
                  ? [
                      ` Regular walking: ${(record.steps - record.inclineSteps).toLocaleString()} steps`,
                      ` UREVO: ${record.inclineSteps.toLocaleString()} steps at ${record.inclinePct}% incline`,
                      ` Incline add-on: ~${energyLabel(record.inclineExtraKcal)}`
                    ]
                  : ` Steps: ${ctx.parsed.y.toLocaleString()}`;
              }
              if (ctx.datasetIndex === 1) {
                const date = ctx.chart.$stepDates?.[ctx.dataIndex];
                const record = date ? getStepRecordForDate(date) : null;
                return [
                  ` Regular walking: ${Math.max(0, (record?.steps || 0) - (record?.inclineSteps || 0)).toLocaleString()} steps`,
                  ` UREVO: ${ctx.parsed.y.toLocaleString()} steps at ${record?.inclinePct ?? 12}% incline`,
                  ` Incline add-on: ~${energyLabel(record?.inclineExtraKcal || 0)}`
                ];
              }
              return ctx.datasetIndex === 2
                ? ` 7-day avg: ${ctx.parsed.y?.toLocaleString() ?? '–'}`
                : ` Goal: ${ctx.parsed.y?.toLocaleString() ?? '8,000'} steps`
            },
            footer: ctx => {
              const date = ctx[0]?.chart?.$stepDates?.[ctx[0].dataIndex];
              const record = date ? getStepRecordForDate(date) : null;
              return record?.inclineSteps ? `Total: ${record.steps.toLocaleString()} steps` : '';
            }
          }
        }
      }
    }
  });
});

// =====================================================================
// FOOD FREQUENCY CHART
// =====================================================================
registerChart('foodFreqChart', canvas => {
  const foodFreqs = foodFrequency().slice(0, 20);
  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: foodFreqs.map(f => f[0].length > 30 ? f[0].slice(0,28)+'…' : f[0]),
      datasets: [{
        data: foodFreqs.map(f => f[1]),
        backgroundColor: foodFreqs.map(f => isFoodProteinRich(f[0]) ? 'rgba(245,158,11,0.7)' : 'rgba(100,116,139,0.5)'),
        borderRadius: 4, borderSkipped: false
      }]
    },
    options: {
      ...chartDefaults(),
      indexAxis: 'y',
      plugins: { ...chartDefaults().plugins, legend: { display:true, labels:{ generateLabels: () => [
        { text:'Protein-rich', fillStyle:'rgba(245,158,11,0.7)', strokeStyle:'transparent', fontColor:'#94a3b8' },
        { text:'Other', fillStyle:'rgba(100,116,139,0.5)', strokeStyle:'transparent', fontColor:'#94a3b8' },
      ], color:'#94a3b8', font:{size:11}, boxWidth:10, padding:14 } }, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => ` ${ctx.parsed.x} times in ${allDays.length} days` } } },
      scales: {
        x: { ...chartDefaults().scales.x, beginAtZero:true, ticks:{...TICK()} },
        y: { ...chartDefaults().scales.y, ticks:{...TICK(), font:{size:10}, autoSkip:false} }
      }
    }
  });
});

// =====================================================================
// RECOVERY SCORE CHART
// =====================================================================
registerChart('recoveryChart', canvas => {
  const recoveryScores      = sleepData.map(d => recoveryScore(d));
  const whoopHrvData        = sleepData.map(d => recoveryByDate[d.date]?.hrv ?? null);
  const hrvBaselineData     = rollingAvgMin(whoopHrvData, 21, 7);
  const hasWhoopHrv         = whoopHrvData.some(v => v !== null);
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels: sleepData.map(d => d.date.slice(5)),
      datasets: [
        {
          label: 'Recovery Score',
          data: recoveryScores,
          borderColor: '#34d399',
          pointRadius: sleepData.map((d,i) => recoveryScores[i] < 30 || recoveryScores[i] > 75 ? 6 : 3),
          pointBackgroundColor: recoveryScores.map(s => perfColor(s)),
          tension: 0.3, fill: false, yAxisID: 'y'
        },
        {
          label: '7-day Avg',
          data: rollingAvg(recoveryScores, 7),
          borderColor: 'rgba(251,191,36,0.6)', borderDash:[6,3], pointRadius:0, tension:0.4, fill:false, borderWidth:2, yAxisID: 'y'
        },
        {
          label: 'HRV (ms)',
          data: whoopHrvData,
          borderColor: 'rgba(139,92,246,0.7)',
          pointRadius: 2, pointBackgroundColor: 'rgba(139,92,246,0.7)',
          tension: 0.3, fill: false, yAxisID: 'yHrv', spanGaps: true
        },
        {
          label: 'HRV 21d baseline',
          data: hrvBaselineData,
          borderColor: 'rgba(139,92,246,0.35)',
          borderDash: [5, 4],
          pointRadius: 0,
          tension: 0.25,
          fill: false,
          borderWidth: 2,
          yAxisID: 'yHrv',
          spanGaps: true
        }
      ]
    },
    options: {
      ...chartDefaults(),
      onClick: (evt, elements) => { if (elements.length) openPanel(sleepData[elements[0].index].date); },
      plugins: { ...chartDefaults().plugins, rangeHighlights: vacationHighlightConfig(sleepTimelineDateKeys), legend: { display:true, labels:{color:'#94a3b8',font:{size:11},boxWidth:10,padding:14} }, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: {
        title: ctx => sleepData[ctx[0].dataIndex].date,
        label: ctx => {
          if (ctx.datasetIndex === 1) return ` 7d avg: ${ctx.parsed.y.toFixed(0)}`;
          if (ctx.datasetIndex === 2) {
            const baseline = hrvBaselineData[ctx.dataIndex];
            const delta = baseline != null && ctx.parsed.y != null ? ctx.parsed.y - baseline : null;
            return delta == null
              ? ` HRV: ${ctx.parsed.y?.toFixed(1)} ms`
              : [` HRV: ${ctx.parsed.y.toFixed(1)} ms`, ` vs 21d baseline: ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} ms`];
          }
          if (ctx.datasetIndex === 3) return ` HRV 21d baseline: ${ctx.parsed.y?.toFixed(1)} ms`;
          const d = sleepData[ctx.dataIndex];
          const prev = prevDay(d.date);
          const source = recoveryByDate[d.date]?.recovery != null ? 'WHOOP' : 'Custom';
          return [` ${source} recovery: ${ctx.parsed.y}`, ` Sleep: ${d.perf}% perf, ${d.hours}h`, drinkDates.has(prev) ? ' 🍹 drank prev night' : ''];
        }
      }}},
      scales: {
        x:    { ...chartDefaults().scales.x, ticks:{...TICK(),maxTicksLimit:20} },
        y:    { ...chartDefaults().scales.y, min:0, max:100, ticks:{...TICK(),stepSize:10} },
        yHrv: {
          type: 'linear', position: 'right', display: hasWhoopHrv,
          grid: { drawOnChartArea: false },
          ticks: { ...TICK(), callback: v => v + ' ms' },
          title: { display: hasWhoopHrv, text: 'HRV (ms)', color: 'rgba(139,92,246,0.8)', font: { size: 11 } }
        }
      }
    }
  });
});

// =====================================================================
// SLEEP CHARTS
// =====================================================================
// Sleep Performance
registerChart('sleepPerfChart', canvas => new Chart(canvas, {
  type: 'bar',
  data: {
    labels: sleepData.map(d => d.date.slice(5)),
    datasets: [{
      data: sleepData.map(d => d.perf),
      backgroundColor: sleepData.map(d => perfColor(d.perf, 0.8)),
      borderRadius: 3, borderSkipped: false
    }]
  },
  options: {
    ...chartDefaults(),
    onClick: (evt, elements) => { if (elements.length) openPanel(sleepData[elements[0].index].date); },
    plugins: { ...chartDefaults().plugins, rangeHighlights: vacationHighlightConfig(sleepTimelineDateKeys), tooltip: { ...chartDefaults().plugins.tooltip, callbacks: {
      title: ctx => sleepData[ctx[0].dataIndex].date,
      label: ctx => {
        const d = sleepData[ctx.dataIndex];
        const prev = prevDay(d.date);
        const drank = drinkDates.has(prev) ? ' 🍹 prev night' : '';
        return [` Performance: ${d.perf}%`, ` Sleep: ${d.hours}h  Bedtime: ${d.bedtime}${drank}`];
      }
    }}},
    scales: { x: { ...chartDefaults().scales.x, ticks:{...TICK(),maxTicksLimit:20} }, y: { ...chartDefaults().scales.y, min:0, max:100, ticks:{...TICK(),stepSize:10,callback:v=>v+'%'} } }
  }
}));

// Sleep Duration
registerChart('sleepDurChart', canvas => new Chart(canvas, {
  type: 'line',
  data: {
    labels: sleepData.map(d => d.date.slice(5)),
    datasets: [{
      data: sleepData.map(d => d.hours),
      borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.08)',
      pointRadius: 3, pointHoverRadius: 6, tension: 0.3, fill: true,
      pointBackgroundColor: sleepData.map(d => perfColor(d.perf))
    }]
  },
  options: {
    ...chartDefaults(),
    onClick: (evt, elements) => { if (elements.length) openPanel(sleepData[elements[0].index].date); },
    plugins: { ...chartDefaults().plugins, rangeHighlights: vacationHighlightConfig(sleepTimelineDateKeys), tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => ` ${ctx.parsed.y.toFixed(1)}h sleep — ${sleepData[ctx.dataIndex].perf}% performance` } } },
    scales: { x: { ...chartDefaults().scales.x, ticks:{...TICK(),maxTicksLimit:16} }, y: { ...chartDefaults().scales.y, min:1, max:11, ticks:{...TICK(),stepSize:1,callback:v=>v+'h'} } }
  }
}));

// Sleep Stages
registerChart('sleepStagesChart', canvas => new Chart(canvas, {
  type: 'bar',
  data: {
    labels: sleepData.map(d => d.date.slice(5)),
    datasets: [
      { label:'Deep', data: sleepData.map(d=>d.deep), backgroundColor:'rgba(245,158,11,0.85)', stack:'s' },
      { label:'REM',  data: sleepData.map(d=>d.rem),  backgroundColor:'rgba(56,189,248,0.85)',  stack:'s' },
      { label:'Light',data: sleepData.map(d=>d.light),backgroundColor:'rgba(100,116,139,0.5)', stack:'s' },
    ]
  },
  options: {
    ...chartDefaults(),
    plugins: { ...chartDefaults().plugins, rangeHighlights: vacationHighlightConfig(sleepTimelineDateKeys), legend: { display:true, labels:{color:'#94a3b8',font:{size:11},boxWidth:10,padding:12} }, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y.toFixed(1)}h` } } },
    scales: { x: { ...chartDefaults().scales.x, ticks:{...TICK(),maxTicksLimit:16} }, y: { ...chartDefaults().scales.y, min:0, max:11, stacked:true, ticks:{...TICK(),stepSize:1,callback:v=>v+'h'} } }
  }
}));

// Sleep Debt
const sDebt = sleepDebt();
registerChart('sleepDebtChart', canvas => new Chart(canvas, {
  type: 'line',
  data: {
    labels: sDebt.map(d => d.date.slice(5)),
    datasets: [{
      data: sDebt.map(d => d.debt.toFixed(1)),
      borderColor: '#f87171', backgroundColor: 'rgba(248,113,113,0.1)',
      pointRadius: 2, tension: 0.3, fill: true
    }]
  },
  options: {
    ...chartDefaults(),
    plugins: { ...chartDefaults().plugins, rangeHighlights: vacationHighlightConfig(sDebt.map(d => d.date)), tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => ` Cumulative debt: ${ctx.parsed.y}h (vs ${goals.sleep}h target)` } } },
    scales: { x:{...chartDefaults().scales.x,ticks:{...TICK(),maxTicksLimit:20}}, y:{...chartDefaults().scales.y,ticks:{...TICK(),callback:v=>v+'h'}} }
  }
}));

// =====================================================================
// CROSS-INSIGHT CHARTS
// =====================================================================
// Drink vs Clean sleep
registerChart('drinkSleepChart', canvas => {
  const { afterDrink, afterClean } = drinkSleepCohorts(allDays, sleepData);
  const avgAfterDrink = afterDrink.length ? (afterDrink.reduce((a,b)=>a+b,0)/afterDrink.length).toFixed(1) : null;
  const avgAfterClean = afterClean.length ? (afterClean.reduce((a,b)=>a+b,0)/afterClean.length).toFixed(1) : null;
  return new Chart(canvas, {
    type: 'bar',
    data: { labels: [`After Drink (n=${afterDrink.length})`, `After Clean (n=${afterClean.length})`], datasets: [{ data:[avgAfterDrink,avgAfterClean], backgroundColor:['rgba(248,113,113,0.7)','rgba(52,211,153,0.7)'], borderRadius:8, borderSkipped:false }] },
    options: { ...chartDefaults(), plugins: { ...chartDefaults().plugins, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => ` ${ctx.parsed.y}% avg` } } }, scales: { x:{...chartDefaults().scales.x}, y:{...chartDefaults().scales.y,min:0,max:100,ticks:{...TICK(),stepSize:10,callback:v=>v+'%'}} } }
  });
});

// Day of week
const dowAvg = [59.0, 70.6, 69.4, 47.5, 56.4, 41.6, 43.8];
registerChart('dowChart', canvas => new Chart(canvas, {
  type: 'bar',
  data: { labels:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], datasets:[{data:dowAvg,backgroundColor:dowAvg.map(v=>perfColor(v,0.8)),borderRadius:6,borderSkipped:false}] },
  options: { ...chartDefaults(), plugins: { ...chartDefaults().plugins, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => ` ${ctx.parsed.y.toFixed(1)}%` } } }, scales: { x:{...chartDefaults().scales.x}, y:{...chartDefaults().scales.y,min:0,max:100,ticks:{...TICK(),stepSize:10,callback:v=>v+'%'}} } }
}));

// Bedtime scatter
const bedtimeScatterPoints = sleepData.map(d => { let bt = d.bedtime_hour > 12 ? d.bedtime_hour-24 : d.bedtime_hour; return {x:bt,y:d.perf,date:d.date,bedtime:d.bedtime}; });
registerChart('bedtimeSleepScatter', canvas => new Chart(canvas, {
  type: 'scatter',
  data: { datasets: [{ data:bedtimeScatterPoints.map(p=>({x:p.x,y:p.y})), backgroundColor:bedtimeScatterPoints.map(p=>perfColor(p.y,0.7)), pointRadius:6, pointHoverRadius:9 }] },
  options: {
    ...chartDefaults(),
    plugins: { ...chartDefaults().plugins, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => { const p = bedtimeScatterPoints[ctx.dataIndex]; return [` ${p.date}`,` Bedtime: ${p.bedtime}`,` Sleep: ${p.y}%`]; } } } },
    scales: { x:{...chartDefaults().scales.x,min:-3,max:8,title:{display:true,text:'Bedtime (hrs past midnight)',color:'#64748b',font:{size:11}},ticks:{...TICK(),callback:v=>v<0?`${Math.abs(v)}hr pre-12am`:`${v}am`}}, y:{...chartDefaults().scales.y,min:0,max:100,title:{display:true,text:'Sleep perf',color:'#64748b',font:{size:11}},ticks:{...TICK(),stepSize:10,callback:v=>v+'%'}} }
  }
}));

// Bedtime bucket
registerChart('bedtimeBucketChart', canvas => new Chart(canvas, {
  type: 'bar',
  data: { labels:['Before 2am\n(n=42)','2am–4am\n(n=22)','After 4am\n(n=13)'], datasets:[{data:[68.2,47.3,28.2],backgroundColor:['rgba(52,211,153,0.8)','rgba(251,191,36,0.8)','rgba(248,113,113,0.8)'],borderRadius:8,borderSkipped:false}] },
  options: { ...chartDefaults(), plugins: { ...chartDefaults().plugins, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => ` ${ctx.parsed.y}%` } } }, scales: { x:{...chartDefaults().scales.x}, y:{...chartDefaults().scales.y,min:0,max:100,ticks:{...TICK(),stepSize:10,callback:v=>v+'%'}} } }
}));

// Resp rate
registerChart('respRateChart', canvas => new Chart(canvas, {
  type: 'line',
  data: { labels:sleepData.map(d=>d.date.slice(5)), datasets:[{data:sleepData.map(d=>d.resp),borderColor:'#f97316',backgroundColor:'rgba(249,115,22,0.06)',pointRadius:3,pointHoverRadius:6,tension:0.3,fill:true,pointBackgroundColor:'#f97316'}] },
  options: { ...chartDefaults(), plugins:{...chartDefaults().plugins,rangeHighlights: vacationHighlightConfig(sleepTimelineDateKeys),tooltip:{...chartDefaults().plugins.tooltip,callbacks:{label:ctx=>` ${ctx.parsed.y} rpm`}}}, scales:{ x:{...chartDefaults().scales.x,ticks:{...TICK(),maxTicksLimit:16}}, y:{...chartDefaults().scales.y,min:13.5,max:19.5,ticks:{...TICK(),stepSize:0.5,callback:v=>v+' rpm'}} } }
}));

// Cal vs Sleep scatter
const scatterPoints = sleepIntakePairs(allDays, sleepData).map(p => ({ x: p.intake, y: p.perf, date: p.date }));
registerChart('calSleepScatterChart', canvas => new Chart(canvas, {
  type: 'scatter',
  data: { datasets: [{ data:scatterPoints.map(p=>({x:p.x,y:p.y})), backgroundColor:scatterPoints.map(p=>perfColor(p.y,0.7)), pointRadius:6, pointHoverRadius:9 }] },
  options: {
    ...chartDefaults(),
    plugins: { ...chartDefaults().plugins, tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { label: ctx => { const p=scatterPoints[ctx.dataIndex]; return [` ${p.date}`,` Cal: ${p.x}`,` Sleep: ${p.y}%`]; } } } },
    scales: { x:{...chartDefaults().scales.x,suggestedMin:1000,suggestedMax:3500,title:{display:true,text:'Food + alcohol (kcal)',color:'#64748b',font:{size:11}},ticks:{...TICK(),callback:v=>v.toLocaleString()}}, y:{...chartDefaults().scales.y,min:0,max:100,title:{display:true,text:'Sleep perf',color:'#64748b',font:{size:11}},ticks:{...TICK(),stepSize:10,callback:v=>v+'%'}} }
  }
}));

// Sleep annotated
registerChart('sleepAnnotatedChart', canvas => new Chart(canvas, {
  type: 'line',
  data: {
    labels: sleepData.map(d => d.date.slice(5)),
    datasets: [{
      label:'Sleep Performance',
      data: sleepData.map(d => d.perf),
      borderColor:'#f59e0b', backgroundColor:'rgba(245,158,11,0.07)',
      pointRadius: sleepData.map(d => { const prev=prevDay(d.date); return drinkDates.has(prev)||liftDates.has(prevDay(d.date))?7:3; }),
      pointStyle: sleepData.map(d => { const prev=prevDay(d.date); if(drinkDates.has(prev)) return 'triangle'; if(liftDates.has(prevDay(d.date))) return 'rectRot'; return 'circle'; }),
      pointBackgroundColor: sleepData.map(d => { const prev=prevDay(d.date); if(drinkDates.has(prev))return EVENT_COLORS.drink; if(liftDates.has(prevDay(d.date)))return EVENT_COLORS.lift; return EVENT_COLORS.normal; }),
      pointBorderColor:'rgba(15,17,23,0.85)', pointBorderWidth: 1.5, tension:0.3, fill:true
    }]
  },
  options: {
    ...chartDefaults(),
    plugins: { ...chartDefaults().plugins,
      rangeHighlights: vacationHighlightConfig(sleepTimelineDateKeys),
      legend: { display:true, labels: { generateLabels: () => [
        {text:'● Normal day',fillStyle:EVENT_COLORS.normal,strokeStyle:'transparent',fontColor:'#94a3b8'},
        {text:'▲ After drinking',fillStyle:EVENT_COLORS.drink,strokeStyle:'transparent',fontColor:'#94a3b8'},
        {text:'■ After lifting',fillStyle:EVENT_COLORS.lift,strokeStyle:'transparent',fontColor:'#94a3b8'},
      ], color:'#94a3b8', font:{size:11}, boxWidth:10, padding:14 } },
      tooltip: { ...chartDefaults().plugins.tooltip, callbacks: { title: ctx => sleepData[ctx[0].dataIndex].date, label: ctx => { const d=sleepData[ctx.dataIndex]; const prev=prevDay(d.date); const f=[]; if(drinkDates.has(prev))f.push('🍹 drank prev'); if(liftDates.has(prevDay(d.date)))f.push('🏋️ lifted previous day'); return [` Perf: ${d.perf}%  Sleep: ${d.hours}h`, ...f]; } } }
    },
    scales: { x:{...chartDefaults().scales.x,ticks:{...TICK(),maxTicksLimit:20}}, y:{...chartDefaults().scales.y,min:0,max:100,ticks:{...TICK(),stepSize:10,callback:v=>v+'%'}} }
  }
}));

// =====================================================================
// CORRELATION MATRIX
// =====================================================================
function renderCorrMatrix() {
  const canvas = document.getElementById('corrMatrix');
  const ctx = canvas.getContext('2d');
  const corrSleep = getFilteredSleep();
  // Build paired data
  const labels = ['Calories','Protein','Carbs','Fat','Sleep Perf','Sleep Hrs','Deep','REM','Efficiency','Resp Rate','Drink?','Lift?'];
  const paired = sleepDayPairs(getFilteredDays(), corrSleep, -1)
    .filter(({ day: m }) => Number.isFinite(m.calories) && m.calories > 0)
    .map(({ day: m, sleep: d }) => [m.calories, m.protein, m.carbs, m.fat, d.perf, d.hours, d.deep, d.rem, d.efficiency, d.resp, m.drinks?1:0, m.lifting === 'Y'?1:0]);

  const n = labels.length;
  const corr = [];
  for (let i = 0; i < n; i++) {
    corr[i] = [];
    for (let j = 0; j < n; j++) {
      corr[i][j] = pearson(paired.map(p=>p[i]), paired.map(p=>p[j]));
    }
  }

  // Draw
  const size = 34;
  const pad = 90;
  canvas.width = pad + n * size + 60;
  canvas.height = pad + n * size + 20;

  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg-card').trim();
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Labels
  ctx.font = '10px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-faint').trim();
  for (let i = 0; i < n; i++) {
    ctx.fillText(labels[i], pad - 4, pad + i * size + size/2 + 3);
  }
  ctx.save();
  for (let j = 0; j < n; j++) {
    ctx.save();
    ctx.translate(pad + j * size + size/2, pad - 4);
    ctx.rotate(-Math.PI/4);
    ctx.textAlign = 'left';
    ctx.fillText(labels[j], 0, 0);
    ctx.restore();
  }
  ctx.restore();

  // Cells
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = corr[i][j];
      const x = pad + j * size;
      const y = pad + i * size;
      // Color: blue negative, red positive
      const alpha = Math.abs(v) * 0.8;
      if (v >= 0) ctx.fillStyle = `rgba(52,211,153,${alpha})`;
      else ctx.fillStyle = `rgba(248,113,113,${alpha})`;
      ctx.fillRect(x+1, y+1, size-2, size-2);
      // Text
      if (Math.abs(v) > 0.15) {
        ctx.fillStyle = Math.abs(v) > 0.5 ? '#fff' : getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim();
        ctx.font = '9px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(v.toFixed(2), x + size/2, y + size/2 + 3);
      }
    }
  }

  // Color legend
  const ly = pad + n * size + 8;
  ctx.font = '9px -apple-system, sans-serif';
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-faint').trim();
  ctx.textAlign = 'left';
  ctx.fillText('−1.0', pad, ly);
  ctx.fillText('+1.0', pad + 120, ly);
  for (let k = 0; k < 20; k++) {
    const v = -1 + k * 0.1;
    const alpha = Math.abs(v) * 0.8;
    ctx.fillStyle = v >= 0 ? `rgba(52,211,153,${alpha})` : `rgba(248,113,113,${alpha})`;
    ctx.fillRect(pad + 30 + k * 4, ly - 8, 4, 8);
  }
}

function renderExploreDiagnostics() {
  const rangeDays = getRangeDays();
  const rangeSleep = getSleepForDaysUnfiltered(rangeDays);
  if (document.getElementById('exploreTrendModule').open) renderTrendDiagnostics(rangeDays, rangeSleep);
  if (document.getElementById('exploreAuditModule').open) renderDataAudit(rangeDays, rangeSleep);
  if (document.getElementById('exploreFoodModule').open) renderFoodAssociations(rangeDays);
}

function renderTrendDiagnostics(rangeDays, rangeSleep) {
  const decomp = trendDecomposition(rangeDays);
  const plateau = plateauNoiseAssessment(rangeDays, rangeSleep);
  const lag = getLagMetrics(rangeDays, rangeSleep);
  const baselineExclusions = baselineExclusionSummary(rangeDays);
  document.getElementById('exploreScopeNote').textContent = eventFilter === 'all'
    ? `Explore diagnostics use the full selected date range.${baselineExclusions ? ` Tagged diet-break / vacation days remain visible here, but baseline-cut maintenance cross-checks exclude ${baselineExclusions.text}.` : ''}`
    : `Explore diagnostics use the full selected date range before the "${filterLabel()}" filter so the math stays stable.${baselineExclusions ? ` Tagged diet-break / vacation days remain visible here, but baseline-cut maintenance cross-checks exclude ${baselineExclusions.text}.` : ''}`;

  if (decomp) {
    const posterior = plateau.posterior;
    const values = [decomp.scaleLoss, decomp.expectedLoss, decomp.fatLoss ?? 0, decomp.nonFatShift ?? 0];
    allCharts.trendDecompChart.data.datasets[0].data = values.map(v => +(v ?? 0).toFixed(2));
    allCharts.trendDecompChart.options.plugins.tooltip.callbacks.label = ctx => `${ctx.label}: ${formatSignedWeight(ctx.parsed.x || 0)}`;
    allCharts.trendDecompChart.options.scales.x.ticks.callback = v => `${v} ${weightUnit()}`;
    allCharts.trendDecompChart.update();

    const summary = [
      {
        cls: plateau.cls,
        title: plateau.title,
        text: plateau.text
      },
      {
        cls: posterior?.topState === 'plateau' ? 'bad' : posterior?.topState === 'noise' ? 'warn' : 'good',
        title: 'Probabilistic split',
        text: posterior
          ? `Water/noise ${Math.round((posterior.probabilities.noise || 0) * 100)}% · Plateau ${Math.round((posterior.probabilities.plateau || 0) * 100)}% · On-track ${Math.round((posterior.probabilities.on_track || 0) * 100)}% · Weak-signal ${Math.round((posterior.probabilities.small_signal || 0) * 100)}%.`
          : 'Need enough deficit and weigh-in signal before the posterior can separate plateau risk from water/noise.'
      },
      {
        cls: 'good',
        title: 'Observed scale trend',
        text: `${decomp.scaleLoss >= 0 ? 'Down' : 'Up'} ${weightLabel(Math.abs(decomp.scaleLoss))} on the filtered trend across ${decomp.weightSpan} weigh-ins over ${decomp.daySpan} days.`
      },
      {
        cls: Math.abs(decomp.modelGap ?? 0) <= 1 ? 'good' : 'warn',
        title: 'Logged deficit vs scale',
        text: decomp.expectedLoss != null
          ? `Maintenance-gap math implies ${weightLabel(Math.abs(decomp.expectedLoss))} of ${decomp.expectedLoss >= 0 ? 'loss' : 'gain'}. The filtered trend is ${decomp.modelGap >= 0 ? 'ahead by' : 'behind by'} ${weightLabel(Math.abs(decomp.modelGap || 0))}.`
          : 'Need logged calories across the range to compare deficit math with the scale.'
      },
      {
        cls: 'warn',
        title: 'DXA-anchored composition split',
        text: decomp.fatLoss != null && decomp.leanLoss != null
          ? `About ${weightLabel(Math.abs(decomp.fatLoss))} of the move looks like fat change, with ${weightLabel(Math.abs(decomp.leanLoss))} as estimated lean-mass movement.`
          : 'Need at least two weigh-ins in the selected range for the DXA-anchored split.'
      },
      {
        cls: Math.abs(decomp.residual ?? 0) <= 0.8 ? 'good' : 'bad',
        title: 'Residual water / glycogen noise',
        text: decomp.residual != null
          ? `${formatSignedWeight(decomp.residual)} after backing out the modeled lean-mass change. Larger residuals usually mean water, glycogen, or logging noise is still dominating part of the scale move.`
          : 'Residual non-fat movement will appear once the body-comp model has enough weigh-ins.'
      },
      {
        cls: Math.abs(lag.drinkSleepGap ?? 0) >= 10 || Math.abs(lag.liftNextDayWeightGap ?? 0) >= 0.35 ? 'warn' : 'good',
        title: 'Lag signals still present',
        text: `Drink-following mornings are ${lag.drinkSleepGap != null ? lag.drinkSleepGap.toFixed(1) : '—'} pts worse, and the next-day scale move after lift days is ${lag.liftNextDayWeightGap != null ? formatSignedWeight(lag.liftNextDayWeightGap) : '—'} versus rest days.`
      }
    ];
    document.getElementById('trendDecompSummary').innerHTML = summary.map(item => `
      <div class="audit-item ${item.cls}">
        <strong>${item.title}</strong>
        <p>${item.text}</p>
      </div>
    `).join('');
  } else {
    allCharts.trendDecompChart.data.datasets[0].data = [0, 0, 0, 0];
    allCharts.trendDecompChart.update();
    document.getElementById('trendDecompSummary').innerHTML = `
      <div class="audit-item warn">
        <strong>Need more weigh-ins in range</strong>
        <p>Trend decomposition needs at least two weigh-ins inside the selected date range.</p>
      </div>
    `;
  }
}

function renderDataAudit(rangeDays, rangeSleep) {
  const quality = qualityAudit(rangeDays, rangeSleep);
  document.getElementById('qualityAuditGrid').innerHTML = [
    { title: 'Sleep Coverage', value: `${Math.round(quality.sleepCoverage)}%`, sub: `${rangeSleep.length}/${rangeDays.length} days have sleep entries` },
    { title: 'Weigh-In Coverage', value: `${Math.round(quality.weightCoverage)}%`, sub: `${rangeDays.length - quality.missingWeight}/${rangeDays.length} days have weight` },
    { title: 'Macro Agreement', value: `${Math.round(quality.macroAgreement)}%`, sub: `${quality.mismatchFlagged.length} days flagged at >8% mismatch` },
    { title: 'Food-Note Coverage', value: `${Math.round(quality.noteCoverage)}%`, sub: `${rangeDays.length - quality.noteMissing}/${rangeDays.length} days have usable food notes` }
  ].map(card => `
    <div class="score-card">
      <div class="value">${card.value}</div>
      <div class="sub"><strong style="display:block;color:var(--text-primary);margin-bottom:4px;font-size:12px;">${card.title}</strong>${card.sub}</div>
    </div>
  `).join('');

  const qualityItems = [];
  if (quality.drinkReview.length) {
    const unresolved = quality.drinkReview.filter(day => day.unparsed.length).length;
    qualityItems.push({
      cls: 'warn',
      title: 'Alcohol estimates need review',
      text: `${quality.drinkReview.length} days use assumed quantities or generic servings; ${unresolved} contain unrecognized text with a provisional 140 kcal per entry. Dates include ${quality.drinkReview.slice(0, 4).map(day => formatShortDate(day.date)).join(', ')}.`
    });
  }
  if (quality.longestGap) {
    qualityItems.push({
      cls: quality.longestGap.days > 6 ? 'bad' : quality.longestGap.days > 4 ? 'warn' : 'good',
      title: 'Longest weigh-in gap',
      text: `${quality.longestGap.days} days between ${formatShortDate(quality.longestGap.start)} and ${formatShortDate(quality.longestGap.end)}.`
    });
  }
  if (quality.mismatchFlagged[0]) {
    const top = quality.mismatchFlagged[0];
    qualityItems.push({
      cls: Math.abs(top.gapPct) > 15 ? 'bad' : 'warn',
      title: 'Largest macro/log mismatch',
      text: `${formatShortDate(top.date)} logged ${energyLabel(top.logged)} but macros imply ${energyLabel(top.macroCalories)} (${formatSignedPct(top.gapPct)}).`
    });
  }
  if (quality.missingSleepDates.length) {
    qualityItems.push({
      cls: quality.missingSleepDates.length > Math.max(3, rangeDays.length * 0.1) ? 'warn' : 'good',
      title: 'Missing sleep entries',
      text: `${quality.missingSleepDates.length} day${quality.missingSleepDates.length === 1 ? '' : 's'} without sleep data${quality.missingSleepDates.length <= 4 ? `: ${quality.missingSleepDates.map(formatShortDate).join(', ')}` : `, including ${quality.missingSleepDates.slice(0, 4).map(formatShortDate).join(', ')}`}.`
    });
  }
  qualityItems.push({
    cls: quality.noteCoverage >= 70 ? 'good' : quality.noteCoverage >= 50 ? 'warn' : 'bad',
    title: 'Food logging depth',
    text: quality.noteCoverage >= 70
      ? 'Food-note coverage is strong enough to trust the association analysis.'
      : `Food notes are thin on ${quality.noteMissing} day${quality.noteMissing === 1 ? '' : 's'}, so food associations should be treated as directional only.`
  });
  document.getElementById('qualityAuditList').innerHTML = qualityItems.map(item => `
    <div class="audit-item ${item.cls}">
      <strong>${item.title}</strong>
      <p>${item.text}</p>
    </div>
  `).join('');
}

function renderFoodAssociations(rangeDays) {
  const foodPatterns = foodPatternSummary(rangeDays);
  const assocSets = [
    {
      cls: 'good',
      title: `Foods linked to on-target days`,
      sub: `${foodPatterns.onTrackCount} days meeting calorie and protein targets · Cut also requires no alcohol`,
      items: foodPatterns.onTrackFoods,
      empty: 'No food is meaningfully overrepresented on on-target days in this range.'
    },
    {
      cls: 'warn',
      title: `Foods linked to strong protein days`,
      sub: `${foodPatterns.strongProteinCount} days at the 90%-of-body-weight protein floor`,
      items: foodPatterns.strongProteinFoods,
      empty: 'No food stands out as especially linked to protein-floor days yet.'
    },
    {
      cls: 'bad',
      title: `Foods linked to high-calorie days`,
      sub: `${foodPatterns.overTargetCount} days over the calorie target`,
      items: foodPatterns.overTargetFoods,
      empty: 'No food is strongly overrepresented on high-calorie days in this range.'
    },
    {
      cls: 'neutral',
      title: `Foods before poor next-day sleep`,
      sub: `${foodPatterns.poorNextSleepCount} follow-up days below the sleep-performance target`,
      items: foodPatterns.poorNextSleepFoods,
      empty: 'No food stands out as especially associated with poorer next-day sleep.'
    }
  ];
  const maxLift = Math.max(12, ...assocSets.flatMap(set => set.items.map(item => item.liftPoints || 0)));
  document.getElementById('foodAssocNote').textContent = eventFilter === 'all'
    ? 'Foods are ranked by overrepresentation inside the selected date range, using repeated appearances rather than one-off entries.'
    : `Foods are ranked using the full selected date range before the "${filterLabel()}" filter so the associations stay stable.`;
  document.getElementById('foodAssociationGrid').innerHTML = assocSets.map(set => `
    <div class="food-assoc-card ${set.cls}">
      <h4>${set.title}</h4>
      <p>${set.sub}</p>
      ${
        set.items.length
          ? `<div class="food-assoc-list">${set.items.map(item => `
              <div class="food-assoc-row">
                <div class="food-assoc-copy">
                  <div class="food-assoc-name">${item.food}</div>
                  <div class="food-assoc-meta">${item.subsetCount}/${item.overallCount} appearances in this outcome vs full range</div>
                  <div class="food-assoc-bar"><div class="food-assoc-fill" style="width:${Math.max(16, (item.liftPoints / maxLift) * 100)}%"></div></div>
                </div>
                <div class="food-assoc-delta">+${item.liftPoints}pp</div>
              </div>
            `).join('')}</div>`
          : `<div class="food-empty">${set.empty}</div>`
      }
    </div>
  `).join('');
}

function setScenarioInputs(values) {
  const pairs = [
    ['whatifCal', values.calories],
    ['whatifCalSlider', values.calories],
    ['whatifWeeks', values.weeks],
    ['whatifWeeksSlider', values.weeks],
    ['whatifSleep', values.sleep],
    ['whatifDrinks', values.drinks],
    ['whatifDrinksSlider', values.drinks]
  ];
  if (values.targetBfPct != null) {
    pairs.push(['whatifGoalBf', values.targetBfPct], ['whatifGoalBfSlider', values.targetBfPct]);
  }
  pairs.forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el) el.value = value;
  });
}

function syncScenarioPresetButtons() {
  document.querySelectorAll('.scenario-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.preset === scenarioPreset));
}

function scenarioWeeks() {
  return Math.min(24, Math.max(1, parseInt(document.getElementById('whatifWeeks').value) || 4));
}

function runScenarioPlanner() {
  const rangeDays = getRangeDays();
  const rangeSleep = getSleepForDaysUnfiltered(rangeDays);
  const recentWindow = currentSetupWindow(rangeDays, rangeSleep, 7);
  const recentDays = recentWindow.days;
  const recentSleepDays = recentWindow.sleep;
  const foodInput = parseFloat(document.getElementById('whatifCal').value);
  const cal = Number.isFinite(foodInput) && foodInput >= 0 ? foodInput : goals.calories;
  const weeksInput = scenarioWeeks();
  document.getElementById('whatifWeeks').value = weeksInput;
  const sleepHours = parseFloat(document.getElementById('whatifSleep').value) || goals.sleep;
  const drinkNights = Math.max(0, Math.min(7, parseFloat(document.getElementById('whatifDrinks').value) || 0));
  const targetBfPct = parseFloat(document.getElementById('whatifGoalBf').value) || WORKING_BODY_FAT_PCT;
  const activeValues = { calories: cal, weeks: weeksInput, sleep: sleepHours, drinks: drinkNights, targetBfPct };
  const goalProjection = scenarioPlannerMode === 'goal'
    ? scenarioTimeToBodyFatGoal(activeValues, targetBfPct, rangeDays, rangeSleep)
    : null;
  const weeks = scenarioPlannerMode === 'goal'
    ? Math.max(4, Math.min(24, Math.ceil(((goalProjection?.daysToTarget ?? (weeksInput * 7)) / 7)) + 2))
    : weeksInput;
  const r = calculateWhatIf(cal, weeks, sleepHours, drinkNights, rangeDays, rangeSleep);
  const currentAvgCalories = avgFoodCalories(recentDays) ?? goals.calories;
  const currentAvgSleep = avgOrNull(recentSleepDays, 'hours') ?? goals.sleep;
  const currentDrinkNights = drinkNightsPerWeek(recentDays);
  const baseline = calculateWhatIf(currentAvgCalories, weeks, currentAvgSleep, currentDrinkNights, rangeDays, rangeSleep);
  const deltaVsBaseline = parseFloat(r.weightChange) - parseFloat(baseline.weightChange);
  const tissueChange = parseFloat(r.tissueWeightChange);
  const currentScenarioDate = latestWeightPointForScenario(rangeDays)?.date || YESTERDAY_ISO;
  const projectedStates = scenarioProjectedBodyComp(r.projectedWeightExact, rangeDays, r.projectedDate);
  const currentStates = scenarioProjectedBodyComp(r.currentWeight, rangeDays, currentScenarioDate);
  const scanState = currentStates.primaryState === 'fed';
  const scanOnly = currentStates.primaryState === 'scan';
  const projectedComp = scanState ? projectedStates.fedState : projectedStates.cutState;
  const projectedComparable = scanState ? projectedStates.cutState : projectedStates.fedState;
  const currentComp = scanState ? currentStates.fedState : currentStates.cutState;
  const stateLabel = bodyCompStateLabel(currentComp.anchorDate, scanState ? 'fed' : 'cut');
  const projectedFatChange = +(currentComp.fat - projectedComp.fat).toFixed(1);
  const projectedLeanChange = projectedComp.lean - currentComp.lean - r.creatineScaleDelta;
  const envelope = scenarioForecastEnvelope({ calories: cal, weeks, sleep: sleepHours, drinks: drinkNights }, rangeDays, rangeSleep);
  const cutLowEnd = envelope.cutLow[envelope.cutLow.length - 1];
  const cutHighEnd = envelope.cutHigh[envelope.cutHigh.length - 1];
  const reboundEnd = envelope.reboundSeries[envelope.reboundSeries.length - 1];
  const compositionPanel = document.getElementById('scenarioComposition');
  compositionPanel.hidden = scenarioPlannerMode !== 'horizon';
  if (!compositionPanel.hidden) {
    const cases = compositionCases(currentComp, projectedComp, weeks * 7, r.creatineScaleDelta);
    compositionPanel.innerHTML = `<div class="build-card"><div class="build-head"><h3>Composition at ${weightLabel(r.projectedWeightExact)}</h3>
      <span class="build-tag">Week ${weeks}</span></div>${buildCasesTable(cases)}
      <p>${buildCasesNote(r.creatineScaleDelta)}</p><div class="build-actions forecast-save"></div></div>`;
    addForecastButton(compositionPanel.querySelector('.forecast-save'), 'scenario', rangeDays, r.totalDailyIntake, weeks * 7);
  }

  let html = '';
  if (scenarioPlannerMode === 'goal') {
    if (!goalProjection?.achievable) {
      html += `<div><strong>${energyLabel(cal)}/day</strong> gives an effective ${r.effectiveDeficit >= 0 ? '+' : ''}<strong>${energyLabel(r.effectiveDeficit)}/day</strong>, which is not enough to project a reliable path to <strong>${targetBfPct.toFixed(1)}% BF</strong>.</div>`;
      html += `<div>This food and alcohol setup does not project enough tissue loss to reach the goal.</div>`;
    } else {
      html += `<div><strong>${energyLabel(cal)}/day</strong> food and <strong>${drinkNights.toFixed(1)}</strong> drink nights/week points to <strong>${targetBfPct.toFixed(1)}% BF</strong> in about <strong>${goalProjection.daysToTarget} days</strong> (${goalProjection.weeksToTarget} weeks).</div>`;
      html += scanOnly
        ? `<div>Target: <strong>${weightLabel(goalProjection.cutTargetWeight)}</strong> in scan-state terms.</div>`
        : scanState
        ? `<div>Target: <strong>${weightLabel(goalProjection.fedTargetWeight)}</strong> fed-state or <strong>${weightLabel(goalProjection.cutTargetWeight)}</strong> cut-state equivalent. Creatine is already included in the scan anchor.</div>`
        : `<div>Target: <strong>${weightLabel(goalProjection.cutTargetWeight)}</strong> ${stateLabel} or <strong>${weightLabel(goalProjection.fedTargetWeight)}</strong> fuller fed-state at the same BF.</div>`;
      html += `<div>Current pace under this setup is about <strong>${weightLabel(Math.abs(goalProjection.weeklyPace), 2)}/week</strong> with an effective ${goalProjection.effectiveDeficit >= 0 ? '+' : ''}<strong>${energyLabel(goalProjection.effectiveDeficit)}/day</strong>.</div>`;
      html += `<div>Vs last 7 days: <strong>${deltaVsBaseline >= 0 ? 'more' : 'less'} movement by ${weightLabel(Math.abs(deltaVsBaseline), 1)}</strong> over the first ${weeks}-week chart window.</div>`;
    }
  } else {
    html += `<div><strong>${buildBalance(-r.effectiveDeficit)}/day</strong> vs ${energyLabel(r.tdee)} maintenance · <strong>${weeks} week${weeks === 1 ? '' : 's'}</strong></div>`;
    html += `<div>Projected weight <strong>${weightLabel(r.projectedWeightExact)}</strong> · ${weightValue(cutLowEnd)}–${weightLabel(cutHighEnd)} with maintenance uncertainty.</div>`;
    if (!scanOnly) html += scanState
      ? `<div>Cut-state equivalent: <strong>${weightLabel(projectedComparable.weight)}</strong>; the ${weightLabel(Math.abs(reboundEnd), 1)} difference is modeled non-fat scale mass, not additional fat loss.</div>`
      : `<div>Fed-state comparable: <strong>${weightLabel(projectedComparable.weight)}</strong> at <strong>~${projectedComparable.bodyFatPct.toFixed(1)}%</strong> on the fuller Jan-like DXA bracket; the dashed path currently layers about <strong>+${weightLabel(reboundEnd, 1)}</strong> of rebound toward that state.</div>`;
    html += `<div>Projected difference from continuing your last 7 days · <strong>${formatSignedWeight(-deltaVsBaseline)}</strong></div>`;
  }
  const alcoholBasis = r.alcohol.source === 'logged'
    ? `${energyLabel(r.alcohol.caloriesPerNight)}/night from ${r.alcohol.sampleSize} logged non-vacation/non-break drink nights`
    : `No drink history in range; assumes one ${energyLabel(r.alcohol.caloriesPerNight)} drink per night`;
  html += `<div>Daily intake: ${energyLabel(cal)} food + ${energyLabel(r.alcohol.dailyAlcoholCalories)} alcohol = <strong>${energyLabel(r.totalDailyIntake)}</strong>. ${alcoholBasis}.</div>`;
  document.getElementById('whatifResult').innerHTML = html;

  const horizonCards = [
    {
      value: buildBalance(-r.effectiveDeficit),
      sub: `Daily energy balance including drinks vs ${energyLabel(r.tdee)} maintenance`
    },
    {
      value: formatSignedWeight(-tissueChange),
      sub: `Tissue change over ${weeks} week${weeks === 1 ? '' : 's'} before modeled water`
    },
    {
      value: formatSignedWeight(-projectedFatChange),
      sub: `Estimated fat change · lean ${formatSignedWeight(projectedLeanChange)}`
    },
    {
      value: `${weightLabel(cutLowEnd)}–${weightLabel(cutHighEnd)}`,
      sub: `${stateLabel} endpoint band from the active maintenance range`
    },
    {
      value: weightLabel(parseFloat(r.projectedWeight)),
      sub: `${stateLabel[0].toUpperCase()}${stateLabel.slice(1)} endpoint from current ${weightLabel(r.currentWeight)}`
    },
    {
      value: `~${projectedComp.bodyFatPct.toFixed(1)}%`,
      sub: `${stateLabel[0].toUpperCase()}${stateLabel.slice(1)} BF · model range ${projectedComp.bodyFatPctLow.toFixed(1)}%–${projectedComp.bodyFatPctHigh.toFixed(1)}% from ~${weightLabel(projectedComp.fat, 1)} fat and ~${weightLabel(projectedComp.lean, 1)} lean`
    },
    ...(!scanOnly ? [{
      value: weightLabel(projectedComparable.weight),
      sub: scanState
        ? `Cut-state equivalent endpoint · ${weightLabel(Math.abs(reboundEnd), 1)} modeled non-fat scale difference`
        : `Fed-state comparable endpoint on the fuller Jan-like DXA bracket · dashed line layers ~+${weightLabel(reboundEnd, 1)} toward it`
    }] : []),
    {
      value: r.drinkSleepPenalty ? `${Math.round(r.drinkSleepPenalty)} pts` : '—',
      sub: r.drinkSleepPenalty ? `Observed next-morning sleep difference; not a calorie adjustment` : 'No observed next-morning sleep gap in this range'
    }
  ];
  const goalCards = goalProjection?.achievable ? [
    {
      value: `${goalProjection.daysToTarget}`,
      sub: `Estimated days to ${targetBfPct.toFixed(1)}% BF at this setup`
    },
    {
      value: `${goalProjection.weeksToTarget}`,
      sub: `Weeks to target at ~${weightLabel(Math.abs(goalProjection.weeklyPace), 2)}/week`
    },
    {
      value: weightLabel(scanState ? goalProjection.fedTargetWeight : goalProjection.cutTargetWeight),
      sub: `Target weight in ${stateLabel} terms at ${targetBfPct.toFixed(1)}% BF`
    },
    ...(!scanOnly ? [{
      value: weightLabel(scanState ? goalProjection.cutTargetWeight : goalProjection.fedTargetWeight),
      sub: scanState
        ? `Cut-state equivalent at the same modeled fat mass`
        : `Creatine-adjusted fuller fed-state target weight at the same BF`
    }] : []),
    {
      value: `${currentBodyCompScan(rangeDays) ? '' : '~'}${goalProjection.currentBfPct.toFixed(1)}%`,
      sub: currentBodyCompScan(rangeDays) ? 'Measured DXA body fat'
        : `Current ${stateLabel} BF · model range ${currentComp.bodyFatPctLow.toFixed(1)}%–${currentComp.bodyFatPctHigh.toFixed(1)}%`
    },
    {
      value: `${goalProjection.effectiveDeficit >= 0 ? '+' : ''}${energyLabel(goalProjection.effectiveDeficit)}`,
      sub: `Effective daily deficit driving the goal timeline`
    },
    {
      value: weightLabel(Math.abs((scanState ? goalProjection.fedTargetWeight : goalProjection.cutTargetWeight) - goalProjection.currentWeight), 1),
      sub: `Scale distance in ${stateLabel} terms from current ${weightLabel(goalProjection.currentWeight)}`
    },
    ...(!scanOnly ? [{
      value: weightLabel(Math.abs(goalProjection.fedTargetWeight - goalProjection.cutTargetWeight), 1),
      sub: `Modeled fed-to-cut scale offset; non-fat mass, not extra fat loss`
    }] : [])
  ] : [{
      value: 'Need a cut',
      sub: `This setup does not create a reliable path to ${targetBfPct.toFixed(1)}% BF`
    }].concat(horizonCards.slice(0, 3));
  document.getElementById('scenarioResultGrid').innerHTML = (scenarioPlannerMode === 'goal' ? goalCards : horizonCards).map(card => `
    <div class="score-card">
      <div class="value">${card.value}</div>
      <div class="sub">${card.sub}</div>
    </div>
  `).join('');

  const defaults = getScenarioDefaults(rangeDays, rangeSleep);
  const compareRows = Object.keys(defaults).map(key => {
    if (scenarioPlannerMode === 'goal') {
      const goalSnap = scenarioTimeToBodyFatGoal({ ...defaults[key], targetBfPct }, targetBfPct, rangeDays, rangeSleep);
      return `
        <div class="compare-card${scenarioPreset === key ? ' active-scenario-compare' : ''}">
          <div class="eyebrow">${scenarioPresetLabel(key)}</div>
          <div class="delta">${goalSnap?.achievable ? `~${goalSnap.daysToTarget} days` : 'No path'}</div>
          <div class="tiny">${goalSnap?.achievable ? `${weightLabel(scanState ? goalSnap.fedTargetWeight : goalSnap.cutTargetWeight)} ${stateLabel}${scanOnly ? '' : scanState ? ` · ${weightLabel(goalSnap.cutTargetWeight)} cut eq.` : ` · ${weightLabel(goalSnap.fedTargetWeight)} fed`} · ${weightLabel(Math.abs(goalSnap.weeklyPace), 2)}/wk` : 'Current setup does not create a reliable downward pace to target.'}</div>
        </div>
      `;
    }
    const snapshot = scenarioComparisonSnapshot(scenarioPresetLabel(key), { ...defaults[key], weeks }, rangeDays, rangeSleep);
    const endpoint = scanState ? snapshot.fedState : snapshot.cutState;
    const low = endpoint.weight + cutLowEnd - r.projectedWeightExact;
    const high = endpoint.weight + cutHighEnd - r.projectedWeightExact;
    return `
      <div class="compare-card${scenarioPreset === key ? ' active-scenario-compare' : ''}">
        <div class="eyebrow">${snapshot.label}</div>
        <div class="delta">${weightLabel(endpoint.weight)} · ${endpoint.bodyFatPct.toFixed(1)}% BF</div>
        <div class="tiny">${energyLabel(snapshot.projection.totalDailyIntake)}/day incl. drinks · ${weeks} weeks</div>
        <div class="tiny">${weightValue(low)}–${weightLabel(high)} · ${endpoint.bodyFatPctLow.toFixed(1)}–${endpoint.bodyFatPctHigh.toFixed(1)}% BF</div>
      </div>
    `;
  }).join('');
  document.getElementById('scenarioCompareGrid').innerHTML = compareRows;

  updateScenarioForecastChart({ calories: cal, weeks, sleep: sleepHours, drinks: drinkNights, targetBfPct }, rangeDays, rangeSleep);
  const scenarioTdee = workingTDEEProfile(planningHistory(rangeDays));
  const scenarioBaselineExclusions = baselineExclusionSummary(rangeDays);
  const scenarioSourceText = scenarioTdee.source === 'bayesian_current' ? 'the current Bayesian maintenance estimate'
    : scenarioTdee.source === 'bayesian_timeline'
    ? `a rolling Bayesian, steps-aware maintenance estimate ending ${rangeDays[rangeDays.length - 1]?.date}`
    : scenarioTdee.source === 'bayesian'
      ? 'the full-range Bayesian maintenance posterior'
      : 'the weight trend and logged intake through the selected end date';
  const creatineAssumption = `Creatine is modeled as roughly ${creatineWaterRangeLabel(CREATINE_FULL_WATER_LBS)} of non-fat water at full saturation. The model includes the ${formatShortDate(CREATINE_PAUSE_DATE)} pause, a ${CREATINE_WASHOUT_DAYS}-day washout assumption, and reloading from the retained level beginning ${formatShortDate(CREATINE_RESTART_DATE)} over ${CREATINE_RAMP_DAYS} days; calculations subtract the modeled amount from tissue trend and add it back to lean/water scale weight.`;
  document.getElementById('scenarioAssumptions').textContent = scenarioPlannerMode === 'goal'
    ? `Assumptions: working maintenance ~${energyLabel(scenarioTdee.maintenance)} from ${scenarioSourceText}, time-to-goal uses the effective deficit from this setup, target BF is solved from the Apr 8 DXA cut-state anchor with the Jan 6 DXA as the fuller fed-state bracket, and the chart auto-extends far enough to show the goal path. ${creatineAssumption} Current Setup uses your last 7 ${recentWindow.source === 'non_vacation' ? 'non-vacation' : 'range'} days.${scenarioBaselineExclusions ? ` Vacation / diet-break tags stay visible in the selected range, but baseline-cut cross-checks exclude ${scenarioBaselineExclusions.text}.` : ''}`
    : `Assumptions: working maintenance ~${energyLabel(scenarioTdee.maintenance)} from ${scenarioSourceText}, forecast starts from the latest weigh-in inside the selected range, Current Setup uses your last 7 ${recentWindow.source === 'non_vacation' ? 'non-vacation' : 'range'} days, cut-state body fat uses the Apr 8 DXA anchor, fed-state comparable output uses the fuller Jan 6 DXA bracket, and the dashed line shows a scenario-sensitive rebound path toward that fuller state. ${creatineAssumption}${scenarioBaselineExclusions ? ` Vacation / diet-break tags stay visible in the selected range, but baseline-cut cross-checks exclude ${scenarioBaselineExclusions.text}.` : ''}`;
  const scenarioAnchor = bodyCompAnchorForDate(currentComp.anchorDate);
  if (scanState || scanOnly) {
    const split = bodyCompModelSharesForAnchor(rangeDays, scenarioAnchor).cutFatFreeShare;
    const basis = scanOnly
      ? 'The model uses changes in creatine water since the scan and no fed or cut adjustment.'
      : `The cut equivalent removes ${weightLabel(activeScaleStateGap(), 1)} of modeled non-fat mass.`;
    document.getElementById('scenarioAssumptions').textContent =
      `${formatShortDate(scenarioAnchor.date)} DXA · ${weightLabel(scenarioAnchor.totalMass)} ${scenarioAnchor.local ? "scan mass" : "home scale"} at ${scenarioAnchor.bodyFatPct.toFixed(1)}% reported BF. ${basis} For adjusted weight loss, the model assumes ${((1 - split) * 100).toFixed(1)}% fat and ${(split * 100).toFixed(1)}% fat-free mass. Working maintenance ~${energyLabel(scenarioTdee.maintenance)} from ${scenarioSourceText}.`;
  }
  document.getElementById('scenarioAssumptions').textContent += ` ${gainModelNote(scenarioAnchor, rangeDays)} Maingain uses the midpoint of 0–50 kcal/day above maintenance. Adjust food calories to test a different surplus. Alcohol is added once. ${alcoholBasis}. Sleep is context only. Weight ranges vary maintenance using a 3,500 kcal/lb approximation. Body fat ranges vary the split at the central weight.`;
  const forecastCopy = document.getElementById('scenarioForecastCopy');
  if (forecastCopy) {
    forecastCopy.textContent = scenarioPlannerMode === 'goal'
      ? `Auto-extends to show a plausible path toward ${targetBfPct.toFixed(1)}% BF, with your active setup compared against core preset timelines.`
      : currentBodyCompScan(rangeDays) ? `Starts from the ${formatShortDate(scenarioAnchor.date)} DXA measurement and same-day home weight, and compares your active scenario with current pace and core preset paths.`
      : scanOnly ? 'Starts from the same DXA-calibrated weight trend as Overview and compares your setup with the preset paths.'
      : 'Starts from the latest weigh-in inside the selected range and compares your active scenario with current pace and core preset paths.';
  }
}

// =====================================================================
// HEATMAP CALENDAR
// =====================================================================
let heatmapMetric = 'calories';
let heatmapYear = null;
const heatmapMonths = ACTIVE_MONTHS.filter(m => data[m.key].some(d => d.date <= YESTERDAY_ISO));

function renderHeatmapYears({ years, year, outsideRange }) {
  const controls = document.getElementById('heatmapYears');
  controls.hidden = !years.length;
  // Keep the same buttons mounted so keyboard focus survives a year change.
  if (!controls.childElementCount) {
    for (const value of years) {
      const item = document.createElement(years.length > 1 ? 'button' : 'span');
      item.textContent = value;
      if (years.length > 1) {
        item.type = 'button';
        item.className = 'mtab';
        item.dataset.year = value;
        item.setAttribute('aria-controls', 'heatmapGrid');
        item.addEventListener('click', () => {
          heatmapYear = value;
          renderHeatmap();
        });
      }
      controls.appendChild(item);
    }
  }
  for (const button of controls.querySelectorAll('button')) {
    const active = button.dataset.year === year;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const scope = document.getElementById('heatmapScope');
  scope.hidden = !outsideRange;
  scope.textContent = outsideRange ? `Showing all logged months in ${year}, outside the dashboard date range.` : '';
}

// Keep a fixed scale so the same quantity has the same shade across date ranges.
const drinkColors = [
  'var(--bg-toggle)', '#ffe6a3', '#ffd080', '#ffb363', '#ff9550', '#fa7641',
  '#ed593b', '#cd3934', '#b52739', '#971c3b', '#761535'
];

function shadeDrinkCount(cell, count) {
  cell.classList.add('drink-cell');
  if (count == null) {
    cell.classList.add('unknown-count');
    return;
  }
  // Fractions below one still need a light fill against the dark theme.
  const level = Math.min(count, drinkColors.length - 1);
  const lower = Math.floor(level);
  cell.style.background = level === lower ? drinkColors[level]
    : `color-mix(in srgb, ${lower ? drinkColors[lower] : '#fff4d6'}, ${drinkColors[lower + 1]} ${(level - lower) * 100}%)`;
  if (level > 0) cell.style.color = level < 6.5 ? '#240e05' : '#fff';
}

function renderDrinkLegend(legend) {
  legend.innerHTML = '<span>Drinks logged</span><div class="drink-scale"></div><span class="missing-key">No data</span>';
  const scale = legend.querySelector('.drink-scale');
  drinkColors.forEach((_, count) => {
    const swatch = document.createElement('div');
    shadeDrinkCount(swatch, count);
    swatch.textContent = count === drinkColors.length - 1 ? `${count}+` : count;
    scale.appendChild(swatch);
  });
}

const BUILD_SHADES = ['#357ad1', '#6bb7ea', '#1fa77c', '#edaa44', '#df6446'];

function phaseHeatmapReading(day, metric, date) {
  if (date < MAINTENANCE_START || !['calories', 'weight'].includes(metric)) return null;
  const maintaining = phaseOn(date) === 'maintenance';
  const label = maintaining ? `Maintenance${date === BUILD_BASELINE_DATE ? ' · DXA' : ''}` : 'Build';
  if (!day) return maintaining ? { value: null, text: `${label} · No completed log` } : null;
  const calories = metric === 'calories';
  if (maintaining && !calories) {
    return { value: day.weight ?? null, color: day.weight ? HERO_PHASES.maintenance.color : null,
      text: `${label} · ${day.weight ? weightLabel(day.weight) : 'No weigh-in'} · No pace score` };
  }
  const plan = buildPlanOn(date);
  const score = calories ? dayCalorieScore(day) : null;
  const value = calories ? score?.delta : buildWeightPace(day.date);
  if (value == null) return { value: null, text: calories ? 'Intake or target unavailable'
    : 'Weekly pace needs a weigh-in today and four readings in each of two full build weeks' };
  const low = calories ? -BUILD_TOLERANCE : plan.low;
  const high = calories ? BUILD_TOLERANCE : plan.high;
  const step = calories ? 150 : 0.2;
  const index = value < low - step ? 0 : value < low ? 1 : value <= high ? 2 : value <= high + step ? 3 : 4;
  const status = index === 2 ? 'In range' : index < 2 ? 'Below range' : 'Above range';
  const detail = calories
    ? `${energyLabel(score.intake)} incl. drinks · target ${energyLabel(score.target)} ± ${energyLabel(BUILD_TOLERANCE)}`
    : `${formatSignedWeight(value, 2)}/week · target ${weightValue(low, 2)}–${weightLabel(high, 2)}/week`;
  return { value, color: BUILD_SHADES[index], text: `${label} · ${status} · ${detail}` };
}

function renderHeatmap() {
  const grid = document.getElementById('heatmapGrid');
  const legend = document.getElementById('heatmapLegend');
  grid.innerHTML = '';
  legend.innerHTML = '';

  document.getElementById('hmTooltip').style.display = 'none';
  const { start, end } = getRangeState();
  const rangeStart = allDates[start] || allDates[0] || YESTERDAY_ISO;
  const rangeEnd = allDates[end] || YESTERDAY_ISO;
  const view = heatmapYearView(heatmapMonths, heatmapYear, rangeStart, rangeEnd);
  renderHeatmapYears(view);
  if (!view.year) return;
  const buildYear = view.year >= BUILD_START.slice(0, 4);
  const isCalendarDateInRange = dateStr => view.outsideRange || (dateStr >= rangeStart && dateStr <= rangeEnd);
  const hasMaintenance = view.months.some(m => m.key === monthKey(MAINTENANCE_START));
  const cutDays = heatmapMetric === 'calories' && !buildYear
    ? allDays.filter(d => d.date.startsWith(view.year) && d.date < MAINTENANCE_START) : [];
  const selectedCutDays = cutDays.filter(d => isCalendarDateInRange(d.date));
  const heatmapMaintenance = cutDays.length
    ? historicalTDEEProfile(selectedCutDays.length ? selectedCutDays : cutDays).maintenance : null;
  const daysInMonth = (year, monthNum) => new Date(Number(year), parseInt(monthNum, 10), 0).getDate();

  // Ranges for color scaling
  const ranges = {
    calories: { min: -900, max: 600, good: 'low' },
    protein: { min: 80, max: 250, good: 'high' },
    sleepPerf: { min: 0, max: 100, good: 'high' },
    weight: { min: -2, max: 2, good: 'low' }
  };
  const r = ranges[heatmapMetric];
  const heatmapStops = [
    'rgba(213,94,0,0.78)',
    'rgba(230,159,0,0.74)',
    'rgba(148,163,184,0.64)',
    'rgba(86,180,233,0.74)',
    'rgba(0,114,178,0.82)'
  ];

  function proteinGoodNorm(grams, date) {
    const floor = proteinGoalForDay(date);
    const bodyweightTarget = floor / PROTEIN_FLOOR_RATIO;
    const gramsPerLb = bodyweightTarget ? grams / bodyweightTarget : 0;
    if (gramsPerLb >= 1) return 0.9;
    if (gramsPerLb >= PROTEIN_FLOOR_RATIO) return 0.7 + ((gramsPerLb - PROTEIN_FLOOR_RATIO) / (1 - PROTEIN_FLOOR_RATIO)) * 0.19;
    if (gramsPerLb >= 0.75) return 0.35 + ((gramsPerLb - 0.75) / (PROTEIN_FLOOR_RATIO - 0.75)) * 0.3;
    if (gramsPerLb >= 0.6) return 0.12 + ((gramsPerLb - 0.6) / 0.15) * 0.18;
    return Math.max(0, gramsPerLb / 0.6 * 0.12);
  }

  function cellColor(val, date) {
    if (val == null) return null;
    const norm = heatmapMetric === 'protein'
      ? proteinGoodNorm(val, date)
      : Math.max(0, Math.min(1, (val - r.min) / (r.max - r.min)));
    const goodNorm = heatmapMetric === 'protein' ? norm : (r.good === 'high' ? norm : 1 - norm);
    if (goodNorm >= 0.85) return heatmapStops[4];
    if (goodNorm >= 0.65) return heatmapStops[3];
    if (goodNorm >= 0.4) return heatmapStops[2];
    if (goodNorm >= 0.2) return heatmapStops[1];
    return heatmapStops[0];
  }

  view.months.forEach(mo => {
    const row = document.createElement('div');
    row.className = 'heatmap-row';
    row.innerHTML = `<span class="row-label">${mo.shortLabel}</span>`;

    for (let dayNum = 1; dayNum <= daysInMonth(mo.year, mo.num); dayNum++) {
      const date = `${mo.key}-${String(dayNum).padStart(2, '0')}`;
      const d = macroByDate[date] || null;
      const sleep = sleepByDate[date] || null;
      const inferredVacation = !d && isVacationDate(date);
      const inRange = isCalendarDateInRange(date);
      const drinks = d && heatmapMetric === 'alcohol' ? parseDrinks(d.drinks) : null;
      const reading = phaseHeatmapReading(d, heatmapMetric, date);
      let val = null;
      if (reading) val = reading.value;
      else if (drinks) val = drinks.count;
      else if (d && heatmapMetric === 'calories') val = effectiveCalories(d) - heatmapMaintenance;
      else if (d && heatmapMetric === 'protein') val = d.protein;
      else if (heatmapMetric === 'sleepPerf') { if (sleep) val = sleep.perf; }
      else if (d && heatmapMetric === 'weight') {
        // Weight delta from previous logged weight
        const idx = allDays.indexOf(d);
        if (d.weight && idx > 0) {
          const prevW = allDays.slice(0, idx).reverse().find(dd => dd.weight);
          if (prevW) val = d.weight - prevW.weight;
        }
      }

      const cell = document.createElement('div');
      cell.className = 'heatmap-cell'
        + (reading && phaseOn(date) === 'maintenance' ? ' maintenance-day' : '')
        + (val == null && !drinks ? ' empty' : '')
        + (inRange ? '' : ' out-of-range')
        + (inferredVacation ? ' vacation-gap' : '');
      if (drinks) {
        shadeDrinkCount(cell, val);
        if (val !== 0) {
          cell.textContent = drinkCountLabel(drinks);
          if (cell.textContent.length > 3) cell.classList.add('compact-count');
        }
      } else {
        const bg = reading?.color || cellColor(val, date);
        if (bg) cell.style.background = bg;
      }
      const drinkLabel = drinks && drinkLogLabel(d.drinks, drinks);
      cell.title = `${date}: ${reading?.text ?? drinkLabel ?? val ?? (inferredVacation ? 'vacation' : 'no data')}`;
      cell.dataset.date = date;

      if (val != null || drinks || reading) {
        if (d) cell.addEventListener('click', () => openPanel(d.date));
        cell.addEventListener('mouseenter', (e) => {
          if (window.matchMedia('(hover: none)').matches) return;
          const tt = document.getElementById('hmTooltip');
          let label = '';
          if (reading) label = reading.text;
          else if (drinks) label = drinkLabel;
          else if (heatmapMetric === 'calories' && d) {
            const effective = effectiveCalories(d);
            const delta = effective - heatmapMaintenance;
            label = `${energyLabel(effective)} effective (${delta > 0 ? '+' : ''}${energyLabel(delta)} vs maint)`;
          }
          else if (heatmapMetric === 'protein' && d) {
            const floor = proteinGoalForDay(d.date);
            const bodyweightTarget = floor / PROTEIN_FLOOR_RATIO;
            const gramsPerLb = bodyweightTarget ? d.protein / bodyweightTarget : null;
            label = `${d.protein}g protein${gramsPerLb ? ` (${gramsPerLb.toFixed(2)}g/lb, floor ${floor}g)` : ''}`;
          }
          else if (heatmapMetric === 'sleepPerf') label = `${val}% sleep`;
          else if (heatmapMetric === 'weight') label = formatSignedWeight(val);
          if (inferredVacation && !d) label += `${label ? ' · ' : ''}Vacation day`;
          tt.textContent = `${date} — ${label}`;
          tt.style.display = 'block';
          tt.style.left = '0px';
          tt.style.left = Math.min(e.clientX + 12, window.innerWidth - tt.offsetWidth - 8) + 'px';
          tt.style.top = Math.max(8, e.clientY - tt.offsetHeight - 8) + 'px';
        });
        cell.addEventListener('mouseleave', () => { document.getElementById('hmTooltip').style.display = 'none'; });
      } else if (inferredVacation) {
        cell.addEventListener('mouseenter', (e) => {
          const tt = document.getElementById('hmTooltip');
          tt.textContent = `${date} — Vacation day (inferred across logging gap)`;
          tt.style.display = 'block';
          tt.style.left = e.clientX + 12 + 'px';
          tt.style.top = e.clientY - 30 + 'px';
        });
        cell.addEventListener('mouseleave', () => { document.getElementById('hmTooltip').style.display = 'none'; });
      }
      row.appendChild(cell);
    }
    grid.appendChild(row);
  });

  // Legend
  if (heatmapMetric === 'alcohol') {
    renderDrinkLegend(legend);
    return;
  }
  const phaseMetric = ['calories', 'weight'].includes(heatmapMetric);
  const key = color => `<i class="heatmap-legend-cell" style="background:${color}"></i>`;
  if (phaseMetric && buildYear) {
    legend.innerHTML = `<div class="phase-keys">
      <div><strong>Build</strong> Below ${BUILD_SHADES.slice(0,2).map(key).join('')} ${key(BUILD_SHADES[2])} In range ${BUILD_SHADES.slice(3).map(key).join('')} Above</div>
      <span>${heatmapMetric === 'calories' ? `Build includes drinks and uses ±${energyLabel(BUILD_TOLERANCE)} around each day's target.`
        : 'Build compares two 7-day averages after adjusting for creatine water. Blank days lack enough readings.'}</span></div>`;
    return;
  }
  const maintenanceLegend = phaseMetric && hasMaintenance
    ? `<div>${key(HERO_PHASES.maintenance.color)} <strong>Maintenance · Dec 29–31</strong> DXA Dec 31</div>
       <span>${heatmapMetric === 'calories'
         ? `Outlined days include drinks. Blue is below maintenance, green is within ±${energyLabel(BUILD_TOLERANCE)} and orange or red is above.`
         : 'Violet shows maintenance weigh-ins without a gain or loss score.'}</span>` : '';
  legend.innerHTML = `<div class="phase-keys"><div>${phaseMetric ? '<strong>Cut</strong>' : ''}
    Less favorable ${heatmapStops.map(key).join('')} More favorable</div>${maintenanceLegend}</div>`;
}

document.querySelectorAll('#heatmapTabs .mtab').forEach(btn => {
  btn.setAttribute('aria-pressed', String(btn.dataset.hm === heatmapMetric));
  btn.addEventListener('click', () => {
    document.querySelectorAll('#heatmapTabs .mtab').forEach(b => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-pressed', String(b === btn));
    });
    heatmapMetric = btn.dataset.hm;
    renderHeatmap();
  });
});
