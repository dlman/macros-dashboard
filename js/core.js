// =====================================================================
// DATA LAYER
// =====================================================================
const COLORS = { jan: '#f59e0b', feb: '#38bdf8', mar: '#34d399', apr: '#c084fc', may: '#f97316', jun: '#ec4899', jul: '#06b6d4', aug: '#a3e635', sep: '#fb923c', oct: '#e879f9', nov: '#2dd4bf', dec: '#fbbf24' };
const MONTH_STYLES = {
  '01': { label: 'Jan', longLabel: 'January', color: COLORS.jan, bg: 'rgba(245,158,11,0.1)' },
  '02': { label: 'Feb', longLabel: 'February', color: COLORS.feb, bg: 'rgba(56,189,248,0.1)' },
  '03': { label: 'Mar', longLabel: 'March', color: COLORS.mar, bg: 'rgba(52,211,153,0.1)' },
  '04': { label: 'Apr', longLabel: 'April', color: COLORS.apr, bg: 'rgba(192,132,252,0.1)' },
  '05': { label: 'May', longLabel: 'May', color: COLORS.may, bg: 'rgba(249,115,22,0.1)' },
  '06': { label: 'Jun', longLabel: 'June', color: COLORS.jun, bg: 'rgba(236,72,153,0.1)' },
  '07': { label: 'Jul', longLabel: 'July', color: COLORS.jul, bg: 'rgba(6,182,212,0.1)' },
  '08': { label: 'Aug', longLabel: 'August', color: COLORS.aug, bg: 'rgba(163,230,53,0.1)' },
  '09': { label: 'Sep', longLabel: 'September', color: COLORS.sep, bg: 'rgba(251,146,60,0.1)' },
  '10': { label: 'Oct', longLabel: 'October', color: COLORS.oct, bg: 'rgba(232,121,249,0.1)' },
  '11': { label: 'Nov', longLabel: 'November', color: COLORS.nov, bg: 'rgba(45,212,191,0.1)' },
  '12': { label: 'Dec', longLabel: 'December', color: COLORS.dec, bg: 'rgba(251,191,36,0.1)' },
};
const EVENT_COLORS = { normal: '#f59e0b', drink: '#ef4444', lift: '#06b6d4', supplement: '#a3e635' };
const supplementEvents = [
  { date: '2026-07-02', label: 'Creatine start', type: 'creatine' },
  { date: '2026-11-14', label: 'Creatine paused', type: 'creatine_pause' },
  { date: '2026-11-29', label: 'Creatine restarted', type: 'creatine_restart' }
];
const CREATINE_START_DATE = supplementEvents.find(event => event.type === 'creatine')?.date || '2026-07-02';
const CREATINE_PAUSE_DATE = supplementEvents.find(event => event.type === 'creatine_pause')?.date || null;
const CREATINE_RESTART_DATE = supplementEvents.find(event => event.type === 'creatine_restart')?.date || null;
const CREATINE_FULL_WATER_LBS = 1.8;
const CREATINE_WATER_RANGE_LOW_LBS = 1.5;
const CREATINE_WATER_RANGE_HIGH_LBS = 2.5;
const CREATINE_RAMP_DAYS = 21;
const CREATINE_WASHOUT_DAYS = 35;
const GRID = () => ({ color: getComputedStyle(document.documentElement).getPropertyValue('--grid-color').trim() || 'rgba(255,255,255,0.05)' });
const TICK = () => ({ color: getComputedStyle(document.documentElement).getPropertyValue('--tick-color').trim() || '#64748b', font: { size: 11 } });

// Goals (editable via settings)
const DEFAULT_BODY_FAT_DEADLINE = '2026-12-30';
const WORKING_BODY_FAT_PCT = 15.8;
const MAINTENANCE_START = '2026-12-29';
const BUILD_START = '2027-01-01';
const BUILD_TOLERANCE = 100;
const PHASE_LABELS = { cut: 'Cut', maintenance: 'Maintenance', build: 'Build' };

function phaseOn(date) {
  if (date >= BUILD_START) return 'build';
  return date >= MAINTENANCE_START ? 'maintenance' : 'cut';
}

// The current plan changes on the calendar even when the latest sync is behind.
// Historical selections and all scores still use the actual dates of the logs.
function overviewPhase(end, latest = getAnalyticsDays().at(-1)?.date, today = localDateISO()) {
  return phaseOn(end === latest ? today : end);
}

let goals = { deadline: DEFAULT_BODY_FAT_DEADLINE, calories: 2100, protein: null, carbs: 150, fat: 80, sleep: 7, sleepPerf: 70, bedtime: '12:30 AM' };
const STORAGE_KEY = 'macros_dashboard_v4_state';
const DEFAULT_RECOVERY_WEIGHTS = { sleep: 0.45, efficiency: 0.25, resp: 0.10, drink: 0.20 };
let recoveryWeights = { ...DEFAULT_RECOVERY_WEIGHTS };

// Units
let useMetric = false; // false = lbs/kcal, true = kg/kJ
let themePreference = 'system';
function convWeight(lbs) { return useMetric ? (lbs * 0.453592).toFixed(1) : lbs; }
function convEnergy(kcal) { return useMetric ? Math.round(kcal * 4.184) : kcal; }
function weightUnit() { return useMetric ? 'kg' : 'lbs'; }
function energyUnit() { return useMetric ? 'kJ' : 'kcal'; }
function energyLabel(v, digits = 0) {
  if (v == null || Number.isNaN(v)) return '—';
  const val = useMetric ? v * 4.184 : v;
  return `${Number(val.toFixed(digits)).toLocaleString()} ${energyUnit()}`;
}
function weightLabel(v, digits = 1) {
  if (v == null || Number.isNaN(v)) return '—';
  const val = useMetric ? v * 0.453592 : v;
  return `${Number(val.toFixed(digits)).toLocaleString()} ${weightUnit()}`;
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
  const clean = values.filter(v => v != null && Number.isFinite(v));
  if (!clean.length) return { min: 0, max: 10 };
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  if (min === max) return { min: min - padding, max: max + padding };
  return { min: min - padding, max: max + padding };
}
function ratioLabel(g, lbs) {
  if (!g || !lbs) return '—';
  const denom = useMetric ? lbs * 0.453592 : lbs;
  return `${(g / denom).toFixed(2)} g/${useMetric ? 'kg' : 'lb'}`;
}

// Annotations
let annotations = [
  { date: '2026-02-27', label: 'Diet Break begins' },
  { date: '2026-03-07', label: 'Diet Break ends' }
];

function loadPersistedState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (saved.goals) {
      const { protein, ...savedGoals } = saved.goals;
      goals = { ...goals, ...savedGoals };
    }
    if (goals.deadline !== '' && (typeof goals.deadline !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(goals.deadline) || !Number.isFinite(Date.parse(goals.deadline)))) {
      goals.deadline = DEFAULT_BODY_FAT_DEADLINE;
    }
    goals.protein = null;
    if (goals.calories < 1) goals.calories = 2100;
    if (goals.calories === 2050) goals.calories = 2100;
    if (Array.isArray(saved.annotations)) annotations = saved.annotations;
    if (typeof saved.useMetric === 'boolean') useMetric = saved.useMetric;
    if (saved.recoveryWeights) {
      const rw = saved.recoveryWeights;
      const isLegacyDefault = Math.abs((rw.sleep ?? 0) - 0.4) < 0.0001
        && Math.abs((rw.efficiency ?? 0) - 0.2) < 0.0001
        && Math.abs((rw.resp ?? 0) - 0.2) < 0.0001
        && Math.abs((rw.drink ?? 0) - 0.2) < 0.0001;
      recoveryWeights = isLegacyDefault ? { ...DEFAULT_RECOVERY_WEIGHTS } : rw;
    }
    if (typeof saved.themePreference === 'string') themePreference = saved.themePreference;
    else if (typeof saved.theme === 'string') themePreference = saved.theme;
    return saved;
  } catch {
    return {};
  }
}

function persistState(extra = {}) {
  try {
    const savedGoals = { ...goals };
    delete savedGoals.protein;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      goals: savedGoals,
      annotations,
      useMetric,
      recoveryWeights,
      ...extra
    }));
  } catch {}
}

const persistedState = loadPersistedState();
const systemThemeQuery = window.matchMedia('(prefers-color-scheme: light)');

function resolvedTheme(preference = themePreference) {
  if (preference === 'light' || preference === 'dark') return preference;
  return systemThemeQuery.matches ? 'light' : 'dark';
}

function applyTheme(preference = themePreference) {
  themePreference = preference;
  document.documentElement.setAttribute('data-theme', resolvedTheme(preference));
}

const { data: syncedMacros, sleepData, stepsData, recoveryData = [], vacationDates = [] } = window.dashboardData;
// A morning snapshot is still partial after midnight. Only a new macro sync
// can advance this date. Older builds recorded their cutoff in the full model.
const macrosCompleteThrough = window.dashboardData.macrosCompleteThrough
  ?? window.dashboardData.bayesian?.tdeePosterior?.date;
const data = Object.fromEntries(Object.entries(syncedMacros).map(([month, rows]) => [
  month, macrosCompleteThrough ? rows.filter(day => day.date <= macrosCompleteThrough) : rows
]));
const DATA_MONTH_KEYS = Object.keys(data)
  .filter(key => /^\d{4}-(?:0[1-9]|1[0-2])$/.test(key))
  .sort();
const DATA_YEARS = [...new Set(DATA_MONTH_KEYS.map(key => key.slice(0, 4)))];

function monthMetaForKey(key) {
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(key)) return null;
  const year = key.slice(0, 4);
  const num = key.slice(5, 7);
  const style = MONTH_STYLES[num];
  if (!style) return null;
  const includeYear = DATA_YEARS.length > 1;
  return {
    key,
    year,
    num,
    shortLabel: style.label,
    label: includeYear ? `${style.label} '${year.slice(2)}` : style.label,
    longLabel: includeYear ? `${style.longLabel} ${year}` : style.longLabel,
    color: style.color,
    bg: style.bg,
  };
}

const MONTH_REGISTRY = DATA_MONTH_KEYS.map(monthMetaForKey).filter(Boolean);
const ACTIVE_MONTHS = MONTH_REGISTRY.filter(m => data[m.key] && data[m.key].length > 0);



// =====================================================================
// COMPUTED DATA & HELPERS
// =====================================================================
// Flatten all days
const allDays = ACTIVE_MONTHS.flatMap(m => data[m.key]).sort((a, b) => a.date.localeCompare(b.date));
const allDates = allDays.map(d => d.date);
const allTrackedDates = [
  ...new Set([
    ...allDates,
    ...sleepData.map(d => d.date).filter(Boolean),
    ...stepsData.map(d => d.date).filter(Boolean),
    ...recoveryData.map(d => d.date).filter(Boolean)
  ])
].sort();
const BUILD_VERSION = (() => {
  const latest = allTrackedDates.at(-1);
  return latest ? latest.replace(/-/g, '.') : 'unknown';
})();

function localDateISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function calendarDayDistance(earlierDate, laterDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(earlierDate || '') || !/^\d{4}-\d{2}-\d{2}$/.test(laterDate || '')) return null;
  const toUtc = value => {
    const [year, month, day] = value.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.max(0, Math.round((toUtc(laterDate) - toUtc(earlierDate)) / 86400000));
}

function dataSourceFreshness(key, label, rows, referenceDate = localDateISO(), staleAfterDays = 2) {
  const latestDate = (rows || [])
    .map(row => row?.date)
    .filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date || ''))
    .sort()
    .at(-1) || null;
  const ageDays = latestDate ? calendarDayDistance(latestDate, referenceDate) : null;
  return {
    key,
    label,
    latestDate,
    ageDays,
    stale: latestDate == null || ageDays > staleAfterDays,
  };
}

function dashboardFreshnessStatuses(referenceDate = localDateISO()) {
  return [
    dataSourceFreshness('macros', 'Macros', allDays, referenceDate),
    dataSourceFreshness('sleep', 'Sleep', sleepData, referenceDate),
    dataSourceFreshness('steps', 'Steps', stepsData, referenceDate),
  ];
}
const LEGACY_DEFAULT_RANGE_END = '2026-03-18';
const macroByDate = {};
allDays.forEach(d => { macroByDate[d.date] = d; });
const sleepByDate = {};
sleepData.forEach(d => { sleepByDate[d.date] = d; });
const recoveryByDate = {};
recoveryData.forEach(d => { recoveryByDate[d.date] = d; });
const drinkDates = new Set(allDays.filter(d => d.drinks).map(d => d.date));
const liftDates = new Set(allDays.filter(d => d.lifting === 'Y').map(d => d.date));
const DIET_BREAK_FALLBACK_START = '2026-02-27';
const DIET_BREAK_FALLBACK_END = '2026-03-07';
const NOTE_TAG_PATTERNS = {
  diet_break: /\bdiet\s*break\b/i,
  vacation: /\bvacation\b/i
};

function prevDay(dateStr) { const d = new Date(dateStr + 'T12:00:00'); d.setDate(d.getDate()-1); return d.toISOString().slice(0,10); }
function nextDayStr(dateStr) { const d = new Date(dateStr + 'T12:00:00'); d.setDate(d.getDate()+1); return d.toISOString().slice(0,10); }
function dateKeysBetween(startDate, endDate) {
  if (!startDate || !endDate || startDate > endDate) return [];
  const keys = [];
  for (let cursor = startDate; cursor <= endDate; cursor = nextDayStr(cursor)) keys.push(cursor);
  return keys;
}

function daysBetweenDates(startDate, endDate) {
  const start = Date.parse(`${startDate}T12:00:00`);
  const end = Date.parse(`${endDate}T12:00:00`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86400000);
}

function creatineScaleRampProgressForDate(dateStr) {
  return CREATINE_FULL_WATER_LBS > 0
    ? clamp01(creatineScaleAdjustmentForDate(dateStr) / CREATINE_FULL_WATER_LBS)
    : 0;
}

function initialCreatineScaleAdjustment(dateStr) {
  if (!dateStr || dateStr < CREATINE_START_DATE) return 0;
  const daysSinceStart = daysBetweenDates(CREATINE_START_DATE, dateStr);
  if (daysSinceStart == null || daysSinceStart < 0) return 0;
  return CREATINE_FULL_WATER_LBS * clamp01((daysSinceStart + 1) / CREATINE_RAMP_DAYS);
}

function pausedCreatineScaleAdjustment(dateStr) {
  if (!CREATINE_PAUSE_DATE || dateStr < CREATINE_PAUSE_DATE) return initialCreatineScaleAdjustment(dateStr);
  const daysSincePause = daysBetweenDates(CREATINE_PAUSE_DATE, dateStr);
  if (daysSincePause == null || daysSincePause < 0) return initialCreatineScaleAdjustment(dateStr);
  return CREATINE_FULL_WATER_LBS * (1 - clamp01(daysSincePause / CREATINE_WASHOUT_DAYS));
}

function creatineScaleAdjustmentForDate(dateStr) {
  if (!dateStr || dateStr < CREATINE_START_DATE) return 0;
  if (!CREATINE_RESTART_DATE || dateStr < CREATINE_RESTART_DATE) {
    return +pausedCreatineScaleAdjustment(dateStr).toFixed(2);
  }
  const retainedAtRestart = pausedCreatineScaleAdjustment(prevDay(CREATINE_RESTART_DATE));
  const daysSinceRestart = daysBetweenDates(CREATINE_RESTART_DATE, dateStr);
  const reloadProgress = clamp01((daysSinceRestart + 1) / CREATINE_RAMP_DAYS);
  return +(retainedAtRestart + (CREATINE_FULL_WATER_LBS - retainedAtRestart) * reloadProgress).toFixed(2);
}

function creatineScaleAdjustmentRangeForDate(dateStr) {
  const rampProgress = creatineScaleRampProgressForDate(dateStr);
  return {
    low: +(CREATINE_WATER_RANGE_LOW_LBS * rampProgress).toFixed(2),
    mid: +(CREATINE_FULL_WATER_LBS * rampProgress).toFixed(2),
    high: +(CREATINE_WATER_RANGE_HIGH_LBS * rampProgress).toFixed(2)
  };
}

function latestCreatineScaleAdjustment(days = allDays) {
  const latestDate = latestWeightPointForScenario(days)?.date || YESTERDAY_ISO;
  return creatineScaleAdjustmentForDate(latestDate);
}

function latestCreatineScaleAdjustmentRange(days = allDays) {
  const latestDate = latestWeightPointForScenario(days)?.date || YESTERDAY_ISO;
  return creatineScaleAdjustmentRangeForDate(latestDate);
}

function creatineWaterRangeLabel(creatineWater = CREATINE_FULL_WATER_LBS, digits = 1) {
  const ratio = CREATINE_FULL_WATER_LBS > 0 ? Math.max(0, creatineWater || 0) / CREATINE_FULL_WATER_LBS : 0;
  const low = CREATINE_WATER_RANGE_LOW_LBS * ratio;
  const high = CREATINE_WATER_RANGE_HIGH_LBS * ratio;
  if (high <= 0.05) return weightLabel(0, digits);
  return `${weightValue(low, digits)}-${weightLabel(high, digits)}`;
}

function creatineAdjustedWeightRangeLabel(weight, creatineWater = CREATINE_FULL_WATER_LBS, digits = 1) {
  if (!Number.isFinite(weight)) return '—';
  const ratio = CREATINE_FULL_WATER_LBS > 0 ? Math.max(0, creatineWater || 0) / CREATINE_FULL_WATER_LBS : 0;
  const lowComparable = weight - (CREATINE_WATER_RANGE_HIGH_LBS * ratio);
  const highComparable = weight - (CREATINE_WATER_RANGE_LOW_LBS * ratio);
  return `${weightValue(lowComparable, digits)}-${weightLabel(highComparable, digits)}`;
}

function creatineScaleDeltaFromAnchor(anchorDate, futureDate) {
  return +(creatineScaleAdjustmentForDate(futureDate) - creatineScaleAdjustmentForDate(anchorDate)).toFixed(2);
}

function chartDateKeysFor(dates) {
  const sorted = [...new Set((dates || []).filter(Boolean))].sort();
  if (!sorted.length) return [];
  let chartStart = sorted[0];
  let chartEnd = sorted[sorted.length - 1];
  const cutoff = analyticsCutoffDate();
  let extendedForVacation = false;
  vacationDates.forEach(date => {
    if (!date || date < chartStart || date > cutoff) return;
    const daysAfterEnd = daysBetweenDates(chartEnd, date);
    if (date <= chartEnd || (daysAfterEnd != null && daysAfterEnd >= 0 && daysAfterEnd <= 14)) {
      if (date > chartEnd) {
        chartEnd = date;
        extendedForVacation = true;
      }
    }
  });
  if (extendedForVacation) chartEnd = nextDayStr(chartEnd);
  return dateKeysBetween(chartStart, chartEnd);
}
// Never include today — partial days skew every metric
function analyticsCutoffDate() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12).toISOString().slice(0, 10);
}
const YESTERDAY_ISO = analyticsCutoffDate();
function maxAnalyticsIndex() {
  const cutoff = analyticsCutoffDate();
  const idx = allDates.findLastIndex(d => d <= cutoff);
  return idx >= 0 ? idx : allDates.length - 1;
}
const MAX_ANALYTICS_IDX = maxAnalyticsIndex();

function defaultRangeEndIndex() {
  return maxAnalyticsIndex();
}

function rangeIndicesForPreset(preset, dates = allDates, endIndex = maxAnalyticsIndex()) {
  if (!dates.length) return { start: 0, end: 0 };
  const end = Math.max(0, Math.min(endIndex, dates.length - 1));
  const endDate = new Date(`${dates[end]}T12:00:00`);
  const startDate = new Date(endDate);
  if (/^\d+$/.test(String(preset))) {
    startDate.setDate(startDate.getDate() - (Math.max(1, Number(preset)) - 1));
  } else if (preset === 'month') {
    startDate.setDate(1);
  } else if (preset === 'ytd') {
    startDate.setMonth(0, 1);
  } else {
    return { start: 0, end };
  }
  const startIso = localDateISO(startDate);
  const foundStart = dates.findIndex(date => date >= startIso);
  return { start: foundStart < 0 ? 0 : Math.min(foundStart, end), end };
}
function dayLabel(d) { return d.date.slice(5); }
function avg(arr, key) { const vals = arr.filter(d => d[key] != null).map(d => d[key]); return vals.length ? vals.reduce((a,b)=>a+b,0)/vals.length : 0; }
function avgOrNull(arr, key) { const vals = arr.filter(d => d[key] != null).map(d => d[key]); return vals.length ? vals.reduce((a,b)=>a+b,0)/vals.length : null; }
function perfColor(p, alpha=1) {
  if (p >= 70) return `rgba(52,211,153,${alpha})`;
  if (p >= 50) return `rgba(251,191,36,${alpha})`;
  return `rgba(248,113,113,${alpha})`;
}

function monthKey(dateStr) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') ? dateStr.slice(0, 7) : ACTIVE_MONTHS[0]?.key || '';
}

function monthEntry(dateStr) {
  const key = monthKey(dateStr);
  return MONTH_REGISTRY.find(month => month.key === key) || monthMetaForKey(key);
}

function monthLabel(dateStr) {
  return monthEntry(dateStr)?.label || '';
}

function monthBuckets(days, months = ACTIVE_MONTHS) {
  const result = {};
  months.forEach(m => {
    result[m.key] = days.filter(d => d.date.startsWith(`${m.key}-`));
  });
  return result;
}

// The month keys include the year. Compare only adjacent calendar months
// with data in the selected range, even across a year boundary.
function calorieMonthView(months, mode = 'latest', chosen = []) {
  const available = Object.keys(months).filter(key => months[key]?.length).sort();
  const latest = available.at(-1);
  const previous = latest && new Date(Date.parse(latest + '-01') - 86400000).toISOString().slice(0, 7);
  const canCompare = available.includes(previous);
  let visible = [];
  if (mode === 'all') visible = available;
  if (mode === 'compare' && canCompare) visible = [previous, latest];
  if (mode === 'custom') visible = available.filter(key => chosen.includes(key));
  if (!visible.length) {
    mode = 'latest';
    visible = latest ? [latest] : [];
  }
  return { available, visible, mode, canCompare };
}

// The calendar can browse outside the dashboard range without moving its sliders.
function heatmapYearView(months, selected, start, end) {
  const years = [...new Set(months.map(m => m.year))];
  const endYear = end.slice(0, 4);
  const year = years.includes(selected) ? selected : years.includes(endYear) ? endYear : years.at(-1);
  return {
    years, year, months: months.filter(m => m.year === year),
    outsideRange: year < start.slice(0, 4) || year > endYear
  };
}

function calendarActivityMonthBuckets() {
  return monthBuckets(getAnalyticsDays(allDays));
}

function liftDayCount(days) {
  return days.filter(d => d.lifting === 'Y').length;
}

function drinkDayCount(days) {
  return days.filter(d => d.drinks).length;
}

function getAnalyticsDays(days = allDays) {
  const cutoff = analyticsCutoffDate();
  return days.filter(d => d.date <= cutoff);
}

const PROTEIN_FLOOR_RATIO = 0.9;
const DEFAULT_PROTEIN_FLOOR = 153;

// Reuse the same as-of weight across the many paths in the scenario chart.
const proteinFloorByDate = new Map();
let lastProteinFloor = DEFAULT_PROTEIN_FLOOR;
for (const day of allDays) {
  if (day.weight) lastProteinFloor = Math.round(day.weight * PROTEIN_FLOOR_RATIO);
  proteinFloorByDate.set(day.date, lastProteinFloor);
}

function proteinGoalForDay(dateStr) {
  return proteinFloorByDate.get(dateStr) ?? DEFAULT_PROTEIN_FLOOR;
}

function currentProteinGoal(days = getFilteredDays()) {
  const latestWeight = [...days].reverse().find(d => d.weight);
  return latestWeight ? Math.round(latestWeight.weight * PROTEIN_FLOOR_RATIO) : DEFAULT_PROTEIN_FLOOR;
}

function hitProteinFloor(day) {
  return (day.protein || 0) >= proteinGoalForDay(day.date);
}

function proteinGoalRangeLabel(days = getFilteredDays()) {
  const targets = days.map(d => proteinGoalForDay(d.date)).filter(Number.isFinite);
  if (!targets.length) return `${DEFAULT_PROTEIN_FLOOR}g`;
  const minGoal = Math.min(...targets);
  const maxGoal = Math.max(...targets);
  return minGoal === maxGoal ? `${minGoal}g` : `${minGoal}-${maxGoal}g`;
}

// Rolling average
function rollingAvg(arr, window) {
  return arr.map((v, i) => {
    const start = Math.max(0, i - window + 1);
    const slice = arr.slice(start, i + 1).filter(x => x != null);
    return slice.length ? slice.reduce((a,b)=>a+b,0)/slice.length : null;
  });
}

function rollingAvgMin(arr, window, minCount = 1) {
  return arr.map((v, i) => {
    const start = Math.max(0, i - window + 1);
    const slice = arr.slice(start, i + 1).filter(x => x != null);
    return slice.length >= minCount ? slice.reduce((a,b)=>a+b,0)/slice.length : null;
  });
}

// Recovery score: configurable weights
function recoveryScore(sleepDay) {
  if (!sleepDay || sleepDay.perf == null || sleepDay.efficiency == null) return null;
  // Prefer real WHOOP recovery score when available
  const whoopRec = recoveryByDate[sleepDay.date];
  if (whoopRec?.recovery != null) return whoopRec.recovery;
  // Fallback: compute from sleep metrics + drink penalty
  const prev = prevDay(sleepDay.date);
  const drinkPenalty = drinkDates.has(prev) ? 0 : 100;
  const resp = sleepDay.resp != null ? sleepDay.resp : 15;
  const respNorm = Math.max(0, Math.min(100, (20 - resp) / (20 - 13) * 100));
  return Math.round(recoveryWeights.sleep * sleepDay.perf + recoveryWeights.efficiency * sleepDay.efficiency + recoveryWeights.resp * respNorm + recoveryWeights.drink * drinkPenalty);
}

function recoveryBottleneck(sleepDay) {
  if (!sleepDay || sleepDay.perf == null || sleepDay.efficiency == null) return null;
  const prev = prevDay(sleepDay.date);
  const drinkPenalty = drinkDates.has(prev) ? 0 : 100;
  const resp = sleepDay.resp != null ? sleepDay.resp : 15;
  const respNorm = Math.max(0, Math.min(100, (20 - resp) / (20 - 13) * 100));
  const components = [
    { name: 'Sleep Perf', value: sleepDay.perf, weight: recoveryWeights.sleep, contribution: recoveryWeights.sleep * sleepDay.perf },
    { name: 'Efficiency', value: sleepDay.efficiency, weight: recoveryWeights.efficiency, contribution: recoveryWeights.efficiency * sleepDay.efficiency },
    { name: 'Resp Rate', value: respNorm, weight: recoveryWeights.resp, contribution: recoveryWeights.resp * respNorm },
    { name: 'No-Drink', value: drinkPenalty, weight: recoveryWeights.drink, contribution: recoveryWeights.drink * drinkPenalty }
  ];
  components.sort((a, b) => a.value - b.value);
  return components;
}

// Food parsing
function parseFoods(notes) {
  if (!notes) return [];
  const items = notes.split(/,\s*/).map(s => s.trim().toLowerCase()).filter(Boolean);
  return items;
}

function notesContainTag(notes, tag) {
  const pattern = NOTE_TAG_PATTERNS[tag];
  return !!(pattern && typeof notes === 'string' && pattern.test(notes));
}

function stripKnownNoteTags(text) {
  if (!text) return text;
  return text
    .replace(/^\s*diet\s*break\b[\s.:,-]*/i, '')
    .replace(/^\s*vacation\b[\s.:,-]*/i, '')
    .trim();
}

function isDietBreakDay(day) {
  if (!day) return false;
  return notesContainTag(day.notes, 'diet_break')
    || (day.date >= DIET_BREAK_FALLBACK_START && day.date <= DIET_BREAK_FALLBACK_END);
}

function hasExplicitVacationTag(day) {
  return !!day && notesContainTag(day.notes, 'vacation');
}

const inferredVacationDateSet = (() => {
  const dates = new Set(vacationDates);
  const sortedMacroDays = [...allDays].sort((a, b) => a.date.localeCompare(b.date));
  sortedMacroDays.forEach((day, idx) => {
    if (!hasExplicitVacationTag(day)) return;
    let spanEnd = day.date;
    const nextMacroDate = sortedMacroDays[idx + 1]?.date || null;
    if (nextMacroDate && nextMacroDate > nextDayStr(day.date)) {
      spanEnd = prevDay(nextMacroDate);
    }
    for (let cursor = day.date; cursor <= spanEnd; cursor = nextDayStr(cursor)) {
      dates.add(cursor);
    }
  });
  return dates;
})();

function isVacationDay(day) {
  return !!day && inferredVacationDateSet.has(day.date);
}

function isInDietBreak(dateStr) {
  const day = macroByDate[dateStr];
  return day ? isDietBreakDay(day) : (dateStr >= DIET_BREAK_FALLBACK_START && dateStr <= DIET_BREAK_FALLBACK_END);
}

function isVacationDate(dateStr) {
  return inferredVacationDateSet.has(dateStr);
}

function isBaselineExcludedDay(day) {
  return isDietBreakDay(day) || isVacationDay(day);
}

function baselineAnalyticsDays(days = getAnalyticsDays()) {
  return days.filter(d => !isBaselineExcludedDay(d));
}

function contiguousDateRanges(days) {
  if (!days.length) return [];
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const ranges = [];
  let current = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].date === nextDayStr(sorted[i - 1].date)) current.push(sorted[i]);
    else {
      ranges.push(current);
      current = [sorted[i]];
    }
  }
  ranges.push(current);
  return ranges;
}

function formatDateSpan(startDate, endDate) {
  return startDate === endDate ? formatShortDate(startDate) : `${formatShortDate(startDate)}–${formatShortDate(endDate)}`;
}

function taggedRangeSummary(days, predicate, label) {
  const taggedDays = days.filter(predicate);
  if (!taggedDays.length) return null;
  const taggedSleep = getSleepForDays(taggedDays);
  const summary = summarizeRange(taggedDays, taggedSleep);
  const spans = contiguousDateRanges(taggedDays).map(span => ({
    start: span[0].date,
    end: span[span.length - 1].date,
    days: span.length,
    label: formatDateSpan(span[0].date, span[span.length - 1].date)
  }));
  return {
    label,
    days: taggedDays.length,
    firstDate: taggedDays[0].date,
    lastDate: taggedDays[taggedDays.length - 1].date,
    spans,
    spanText: spans.map(span => span.label).join(', '),
    avgCalories: summary.avgCalories,
    avgSleepPerf: summary.avgSleepPerf,
    avgSleepHours: summary.avgSleepHours,
    drinkNights: summary.drinkNights,
    liftCount: summary.liftCount,
    weightChange: summary.weightChange
  };
}

function vacationRangeSummary(days = getRangeDays()) {
  return taggedRangeSummary(days, isVacationDay, 'Vacation');
}

function currentSetupWindow(days = allDays, sleep = sleepData, count = 7) {
  const baselineDays = days.filter(d => !isVacationDay(d));
  const activeDays = baselineDays.length >= Math.min(count, days.length) ? baselineDays : days;
  const recentDays = activeDays.slice(-Math.max(1, count));
  const recentDates = new Set(recentDays.map(d => d.date));
  return {
    days: recentDays,
    sleep: sleep.filter(d => recentDates.has(d.date)),
    source: activeDays === baselineDays ? 'non_vacation' : 'all_days'
  };
}

function baselineExclusionSummary(days = getAnalyticsDays()) {
  const excluded = days.filter(isBaselineExcludedDay);
  if (!excluded.length) return null;
  const dietBreakDays = excluded.filter(isDietBreakDay).length;
  const vacationDays = excluded.filter(isVacationDay).length;
  const spans = contiguousDateRanges(excluded).map(span => formatDateSpan(span[0].date, span[span.length - 1].date));
  const parts = [];
  if (dietBreakDays) parts.push(`${dietBreakDays} diet-break day${dietBreakDays === 1 ? '' : 's'}`);
  if (vacationDays) parts.push(`${vacationDays} vacation day${vacationDays === 1 ? '' : 's'}`);
  return {
    days: excluded.length,
    dietBreakDays,
    vacationDays,
    spanText: spans.join(', '),
    text: parts.join(' + ')
  };
}

const FOOD_REPLACEMENTS = [
  [/protein shake(?:s)?/g, 'protein shake'],
  [/greek yogurts?/g, 'greek yogurt'],
  [/rotisserie chicken breasts?/g, 'rotisserie chicken'],
  [/mexican steak bowls?/g, 'mexican steak bowl'],
  [/chipotle chicken bowls?/g, 'chipotle chicken bowl'],
  [/boiled eggs?/g, 'boiled eggs'],
  [/^(lunch\s+)?pho$/g, 'pho']
];

function normalizeFoodItem(item) {
  let norm = item.replace(/\d+x\s*/g,'').replace(/^\d+\s*/,'').replace(/\s*\d+x$/,'').trim();
  norm = stripKnownNoteTags(norm);
  FOOD_REPLACEMENTS.forEach(([pattern, value]) => { norm = norm.replace(pattern, value); });
  norm = norm.replace(/\s{2,}/g, ' ').trim();
  return norm.length >= 3 ? norm : null;
}

function foodsForDay(day) {
  return [...new Set(parseFoods(day.notes).map(normalizeFoodItem).filter(Boolean))];
}

function monthlyProgression(filtered) {
  const summaries = ACTIVE_MONTHS.map(m => {
    const d = filtered[m.key];
    if (!d || !d.length) return null;
    const avgCal = Math.round(avg(d, 'calories'));
    const avgPro = Math.round(avg(d, 'protein'));
    const liftRate = +(d.filter(dd => dd.lifting === 'Y').length / Math.max(d.length / 7, 1)).toFixed(1);
    const proteinHit = Math.round(d.filter(hitProteinFloor).length / d.length * 100);
    const drinkNights = d.filter(dd => dd.drinks).length;
    const wDays = d.filter(dd => dd.weight);
    const wChange = wDays.length >= 2 ? wDays[wDays.length - 1].weight - wDays[0].weight : null;
    const calCon = consistencyScore(d, 'calories');
    const buildScore = d.at(-1).date >= MAINTENANCE_START ? calorieAdherence(d) : null;
    return { label: m.label, avgCal, avgPro, liftRate, proteinHit, drinkNights, wChange, calCon, days: d.length, buildScore };
  }).filter(Boolean);
  if (summaries.length < 2) return null;

  const trends = [];
  for (let i = 1; i < summaries.length; i++) {
    const prev = summaries[i - 1], cur = summaries[i];
    const calDelta = cur.avgCal - prev.avgCal;
    const proDelta = cur.proteinHit - prev.proteinHit;

    const parts = [];
    if (cur.wChange != null) {
      parts.push({
        label: 'Scale',
        value: `${cur.wChange < 0 ? '↓' : cur.wChange > 0 ? '↑' : '→'} ${weightLabel(Math.abs(cur.wChange), 1)}`,
        direction: cur.buildScore ? 'neutral' : cur.wChange < 0 ? 'good' : 'warn'
      });
    }
    if (cur.buildScore) {
      const { count, total } = cur.buildScore;
      if (total) parts.push({ label: 'Intake in range', value: `${count}/${total} days`, direction: 'neutral' });
    } else if (Math.abs(calDelta) > 30) {
      parts.push({
        label: 'Intake',
        value: `${calDelta < 0 ? '↓' : '↑'} ${energyLabel(Math.abs(calDelta))}/day`,
        direction: calDelta < 0 ? 'good' : 'warn'
      });
    }
    if (Math.abs(proDelta) > 5) {
      parts.push({
        label: 'Protein',
        value: `${prev.proteinHit}→${cur.proteinHit}%`,
        direction: proDelta > 0 ? 'good' : 'warn'
      });
    }

    if (parts.length) {
      trends.push({
        from: prev.label,
        to: cur.label,
        parts
      });
    }
  }
  return trends.length ? trends : null;
}

function consistencyScore(days, key) {
  const vals = days.map(d => d[key]).filter(v => v != null && v > 0);
  if (vals.length < 3) return null;
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  if (!mean) return null;
  const stdDev = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
  const cv = stdDev / mean;
  return Math.round(Math.max(0, Math.min(100, (1 - cv) * 100)));
}

function dayOfWeekMacroAverages(days) {
  const DOW_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const buckets = [[], [], [], [], [], [], []];
  days.forEach(d => {
    const idx = (new Date(d.date + 'T12:00:00').getDay() + 6) % 7;
    buckets[idx].push(d);
  });
  return buckets.map((group, i) => ({
    day: DOW_LABELS[i],
    avgCal: group.length ? Math.round(avg(group, 'calories')) : null,
    avgPro: group.length ? Math.round(avg(group, 'protein')) : null,
    avgCarbs: group.length ? Math.round(avg(group, 'carbs')) : null,
    avgFat: group.length ? Math.round(avg(group, 'fat')) : null,
    drinkPct: group.length ? Math.round(group.filter(d => d.drinks).length / group.length * 100) : null,
    liftPct: group.length ? Math.round(group.filter(d => d.lifting === 'Y').length / group.length * 100) : null,
    count: group.length
  }));
}

// WHOOP dates are wake dates: offset 0 pairs waking-day food; -1 pairs prior-day behavior.
function sleepDayPairs(days, sleep, dayOffset = 0) {
  const byDate = new Map(getAnalyticsDays(days).map(day => [day.date, day]));
  return getAnalyticsDays(sleep).filter(night => Number.isFinite(night.perf)).flatMap(night => {
    const day = byDate.get(dayOffset === -1 ? prevDay(night.date) : night.date);
    return day ? [{ day, sleep: night }] : [];
  });
}

function sleepIntakePairs(days, sleep) {
  return sleepDayPairs(days, sleep).filter(({ day }) => Number.isFinite(day.calories) && day.calories > 0)
    .map(({ day, sleep: night }) => ({ date: night.date, perf: night.perf, intake: effectiveCalories(day) }));
}

function drinkSleepCohorts(days, sleep) {
  const afterDrink = [], afterClean = [];
  sleepDayPairs(days, sleep, -1).forEach(({ day, sleep: night }) => {
    if (isVacationDay(day)) return;
    if (day.drinks) afterDrink.push(night.perf);
    else if (Number.isFinite(day.calories) && day.calories > 0) afterClean.push(night.perf);
  });
  return { afterDrink, afterClean };
}

// Daytime macros -> the following night's sleep, dated by wake-up.
function macroSleepCorrelations(days, sleep) {
  const pairs = [];
  sleepDayPairs(days, sleep, -1).forEach(({ day: d, sleep: s }) => {
    if (!Number.isFinite(d.calories) || d.calories <= 0) return;
    if (![d.carbs, d.fat, d.protein].every(Number.isFinite)) return;
    pairs.push({
      carbPct: (d.carbs * 4) / d.calories,
      fatPct: (d.fat * 9) / d.calories,
      proteinPct: (d.protein * 4) / d.calories,
      calories: d.calories,
      perf: s.perf
    });
  });
  if (pairs.length < 5) return null;
  return {
    carbPctVsPerf: pearson(pairs.map(p => p.carbPct), pairs.map(p => p.perf)),
    fatPctVsPerf: pearson(pairs.map(p => p.fatPct), pairs.map(p => p.perf)),
    proteinPctVsPerf: pearson(pairs.map(p => p.proteinPct), pairs.map(p => p.perf)),
    caloriesVsPerf: pearson(pairs.map(p => p.calories), pairs.map(p => p.perf)),
    sampleSize: pairs.length,
    // Quartile analysis for carbs
    carbQuartiles: (() => {
      const sorted = [...pairs].sort((a, b) => a.carbPct - b.carbPct);
      const q = Math.floor(sorted.length / 4);
      return [
        { label: 'Low carb', range: `${Math.round(sorted[0].carbPct * 100)}–${Math.round(sorted[q - 1]?.carbPct * 100 || 0)}%`, avgPerf: Math.round(sorted.slice(0, q).reduce((s, p) => s + p.perf, 0) / q) },
        { label: 'High carb', range: `${Math.round(sorted[sorted.length - q]?.carbPct * 100 || 0)}–${Math.round(sorted[sorted.length - 1].carbPct * 100)}%`, avgPerf: Math.round(sorted.slice(-q).reduce((s, p) => s + p.perf, 0) / q) }
      ];
    })()
  };
}

// Multi-day alcohol rebound (calorie lag at day+1, +2, +3)
function alcoholRebound(days) {
  const drinkDayDates = days.filter(d => d.drinks).map(d => d.date);
  const cleanDayDates = days.filter(d => !d.drinks).map(d => d.date);
  if (!drinkDayDates.length || !cleanDayDates.length) return null;

  function lagCalories(sourceDates, lag) {
    const vals = sourceDates.map(date => {
      let d = date;
      for (let i = 0; i < lag; i++) d = nextDayStr(d);
      return macroByDate[d];
    }).filter(Boolean).map(d => effectiveCalories(d));
    return vals.length >= 2 ? { avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), n: vals.length } : null;
  }

  function lagSleep(sourceDates, lag) {
    const vals = sourceDates.map(date => {
      let d = date;
      for (let i = 0; i < lag; i++) d = nextDayStr(d);
      return sleepByDate[d];
    }).filter(Boolean).map(s => s.perf);
    return vals.length >= 2 ? { avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), n: vals.length } : null;
  }

  return [1, 2, 3].map(lag => {
    const drinkLag = lagCalories(drinkDayDates, lag);
    const cleanLag = lagCalories(cleanDayDates, lag);
    const drinkSleepLag = lagSleep(drinkDayDates, lag);
    const cleanSleepLag = lagSleep(cleanDayDates, lag);
    return {
      lag,
      drinkNextCal: drinkLag,
      cleanNextCal: cleanLag,
      calDelta: drinkLag && cleanLag ? drinkLag.avg - cleanLag.avg : null,
      drinkNextSleep: drinkSleepLag,
      cleanNextSleep: cleanSleepLag,
      sleepDelta: drinkSleepLag && cleanSleepLag ? drinkSleepLag.avg - cleanSleepLag.avg : null
    };
  });
}

// Bedtime quintile optimization
function bedtimeQuintileAnalysis(sleep) {
  if (sleep.length < 10) return null;
  // Normalize so PM hours (e.g. 22 = 10 PM) sort before AM hours (e.g. 2 AM)
  const normBedtime = h => h > 12 ? h - 24 : h; // 22→-2, 23→-1, 0→0, 1→1, 4→4
  const sorted = [...sleep].sort((a, b) => normBedtime(a.bedtime_hour) - normBedtime(b.bedtime_hour));
  const qSize = Math.floor(sorted.length / 4);
  if (qSize < 2) return null;
  const quartiles = [
    sorted.slice(0, qSize),
    sorted.slice(qSize, qSize * 2),
    sorted.slice(qSize * 2, qSize * 3),
    sorted.slice(qSize * 3)
  ];
  const formatHour = h => {
    const hr24 = Math.floor(h % 24);
    const min = Math.round((h % 1) * 60) % 60;
    const ampm = hr24 >= 12 ? 'PM' : 'AM';
    const hr12 = hr24 === 0 ? 12 : hr24 > 12 ? hr24 - 12 : hr24;
    return `${hr12}:${min.toString().padStart(2, '0')} ${ampm}`;
  };
  return quartiles.map((group, i) => {
    const hours = group.map(d => d.bedtime_hour > 12 ? d.bedtime_hour - 24 : d.bedtime_hour);
    return {
      quartile: i + 1,
      label: ['Earliest', 'Early-mid', 'Late-mid', 'Latest'][i],
      hourRange: `${formatHour(group[0].bedtime_hour)}–${formatHour(group[group.length - 1].bedtime_hour)}`,
      avgPerf: Math.round(group.reduce((s, d) => s + d.perf, 0) / group.length),
      avgHours: +(group.reduce((s, d) => s + d.hours, 0) / group.length).toFixed(1),
      count: group.length
    };
  });
}

// Adherence momentum — weekly trend within months
function adherenceMomentum(days) {
  if (days.length < 14) return null;
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) {
    const week = days.slice(i, i + 7);
    if (week.length < 3) continue;
    const calHitRate = calorieAdherence(week).rate;
    if (calHitRate == null) continue;
    weeks.push({
      weekNum: weeks.length + 1,
      startDate: week[0].date.slice(5),
      endDate: week[week.length - 1].date.slice(5),
      avgCal: Math.round(avg(week, 'calories')),
      calHitRate,
      proHitRate: Math.round(week.filter(hitProteinFloor).length / week.length * 100),
      consistency: consistencyScore(week, 'calories'),
      days: week.length
    });
  }
  if (weeks.length < 2) return null;
  const calHitSlope = weeks.length >= 3
    ? linearRegression(weeks.map((_, i) => i), weeks.map(w => w.calHitRate)).slope
    : weeks[weeks.length - 1].calHitRate - weeks[0].calHitRate;
  const proHitSlope = weeks.length >= 3
    ? linearRegression(weeks.map((_, i) => i), weeks.map(w => w.proHitRate)).slope
    : weeks[weeks.length - 1].proHitRate - weeks[0].proHitRate;
  return {
    weeks,
    calHitTrend: calHitSlope > 2 ? 'improving' : calHitSlope < -2 ? 'declining' : 'stable',
    proHitTrend: proHitSlope > 2 ? 'improving' : proHitSlope < -2 ? 'declining' : 'stable',
    calHitSlope: +calHitSlope.toFixed(1),
    proHitSlope: +proHitSlope.toFixed(1)
  };
}

// Deficit-to-scale lag: cross-correlate daily deficit with weight change at lags 1–7
function deficitToScaleLag(days) {
  const weightDays = days.filter(d => d.weight);
  if (weightDays.length < 10) return null;
  // Build a date→deficit map and date→weight-change map
  const deficitByDate = Object.fromEntries(energyBalanceSummary(days).daily.map(d => [d.date, d.delta]));
  const weightChangeByDate = {};
  for (let i = 1; i < weightDays.length; i++) {
    weightChangeByDate[weightDays[i].date] = weightDays[i].weight - weightDays[i - 1].weight;
  }
  const results = [];
  for (let lag = 1; lag <= 7; lag++) {
    const pairs = [];
    Object.entries(weightChangeByDate).forEach(([date, wChange]) => {
      // Find the deficit from `lag` days before this weigh-in
      let d = date;
      for (let i = 0; i < lag; i++) d = prevDay(d);
      if (deficitByDate[d] != null) {
        pairs.push({ deficit: deficitByDate[d], wChange });
      }
    });
    if (pairs.length >= 5) {
      const r = pearson(pairs.map(p => p.deficit), pairs.map(p => p.wChange));
      results.push({ lag, r: +r.toFixed(3), n: pairs.length });
    }
  }
  if (!results.length) return null;
  const strongest = results.reduce((a, b) => Math.abs(a.r) > Math.abs(b.r) ? a : b);
  return { lags: results, strongest };
}

// Rolling adherence rate: 7-day rolling % of days hitting calorie target
function rollingAdherence(days, window = 7) {
  if (days.length < window) return null;
  const calHit = [];
  const proHit = [];
  const labels = [];
  const dates = [];
  for (let i = window - 1; i < days.length; i++) {
    const slice = days.slice(i - window + 1, i + 1);
    calHit.push(calorieAdherence(slice).rate);
    proHit.push(Math.round(slice.filter(hitProteinFloor).length / slice.length * 100));
    labels.push(days[i].date.slice(5));
    dates.push(days[i].date);
  }
  return { labels, dates, calHit, proHit, window };
}

// ── STEP ANALYTICS ──────────────────────────────────────────────────────
const KCAL_PER_STEP = 0.04; // ~40 kcal per 1,000 steps — mid-range estimate
const STEP_BAR_COLORS = Object.freeze({
  belowGoal: 'rgba(100,116,139,0.45)',
  atGoal: 'rgba(52,211,153,0.65)',
  urevo: 'rgba(34,211,238,0.82)',
  urevoBorder: 'rgba(8,145,178,1)'
});

const stepRecordsByDate = (() => {
  const map = {};
  if (stepsData) stepsData.forEach(s => { map[s.date] = s; });
  return map;
})();

function getStepForDate(date) {
  return stepRecordsByDate[date]?.steps ?? null;
}

function getStepRecordForDate(date) {
  return stepRecordsByDate[date] ?? null;
}

function inclineExtraKcalForDate(date) {
  const value = getStepRecordForDate(date)?.inclineExtraKcal;
  return Number.isFinite(value) ? value : 0;
}

// Preserve raw steps for display while expressing incline work in the same units
// as the Bayesian model's step baseline.
function getActivityStepForDate(date) {
  const steps = getStepForDate(date);
  if (steps == null) return null;
  return steps + inclineExtraKcalForDate(date) / KCAL_PER_STEP;
}

function stepBarSegments(date, steps, goalSteps = 8000) {
  const inclineSteps = Math.min(steps, Math.max(0, getStepRecordForDate(date)?.inclineSteps || 0));
  return {
    regularSteps: steps - inclineSteps,
    urevoSteps: inclineSteps || null,
    regularColor: steps >= goalSteps ? STEP_BAR_COLORS.atGoal : STEP_BAR_COLORS.belowGoal
  };
}

function stepStats(days, goalSteps = 8000) {
  const daysWithSteps = days.map(d => ({ date: d.date, steps: getStepForDate(d.date) })).filter(d => d.steps != null);
  if (daysWithSteps.length < 3) return null;
  const allStepVals = daysWithSteps.map(d => d.steps);
  const avg = Math.round(allStepVals.reduce((a, b) => a + b, 0) / allStepVals.length);
  const max = Math.max(...allStepVals);
  const goalHit = Math.round(allStepVals.filter(s => s >= goalSteps).length / allStepVals.length * 100);
  // 7-day rolling average
  const rollingAvg = [];
  const rollingLabels = [];
  for (let i = 6; i < daysWithSteps.length; i++) {
    const slice = daysWithSteps.slice(i - 6, i + 1);
    rollingAvg.push(Math.round(slice.reduce((s, d) => s + d.steps, 0) / 7));
    rollingLabels.push(daysWithSteps[i].date.slice(5));
  }
  // Weekly trend in steps/week
  const reg = linearRegression(daysWithSteps.map((_, i) => i), allStepVals);
  const trendPerWeek = Math.round(reg.slope * 7);
  return {
    avg, max, goalHit,
    allSteps: allStepVals,
    allLabels: daysWithSteps.map(d => d.date.slice(5)),
    allDates: daysWithSteps.map(d => d.date),
    rollingAvg, rollingLabels,
    trendPerWeek,
    daysWithSteps,
    goalSteps
  };
}

// Step NEAT delta relative to a baseline (positive = walked more than avg → burned more)
function stepNEATDelta(date, avgSteps) {
  const s = getActivityStepForDate(date);
  if (s == null || avgSteps == null) return 0;
  return (s - avgSteps) * KCAL_PER_STEP;
}

// Step-adjusted effective calories: normalises each day's intake to "what if you walked avgSteps"
// Subtracting extra burn when steps > avg reduces noise in TDEE regression
function stepAdjustedCalories(day, avgSteps) {
  const base = effectiveCalories(day);
  const s = getActivityStepForDate(day.date);
  if (s == null || avgSteps == null) return base;
  return base - (s - avgSteps) * KCAL_PER_STEP;
}

function stepsCorrelations(days, sleep = sleepData) {
  const avgStepsVal = (() => {
    const vals = days.map(d => getStepForDate(d.date)).filter(s => s != null);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  })();

  // Steps vs same-night sleep performance
  const stepSleepPairs = [];
  sleepDayPairs(days, sleep, -1).forEach(({ day: d, sleep: sl }) => {
    const s = getStepForDate(d.date);
    if (s != null && sl?.perf != null) stepSleepPairs.push([s, sl.perf]);
  });

  // Steps vs next-day weight change (more steps → usually lower next-day weight)
  const weightDays = days.filter(d => d.weight);
  const stepWeightPairs = [];
  for (let i = 0; i < weightDays.length - 1; i++) {
    if (weightDays[i + 1].date !== nextDayStr(weightDays[i].date)) continue;
    const s = getStepForDate(weightDays[i].date);
    const wDelta = weightDays[i + 1].weight - weightDays[i].weight;
    if (s != null) stepWeightPairs.push([s, wDelta]);
  }

  // Steps vs calorie intake (high step days → eat more or less?)
  const stepCalPairs = [];
  days.forEach(d => {
    const s = getStepForDate(d.date);
    if (s != null && d.calories) stepCalPairs.push([s, effectiveCalories(d)]);
  });

  // High-step vs low-step sleep cohort
  const allStepVals = days.map(d => getStepForDate(d.date)).filter(s => s != null).sort((a, b) => a - b);
  const medianSteps = allStepVals.length ? allStepVals[Math.floor(allStepVals.length / 2)] : null;
  let highSleepAvg = null, lowSleepAvg = null;
  if (medianSteps != null) {
    const high = [], low = [];
    sleepDayPairs(days, sleep, -1).forEach(({ day: d, sleep: sl }) => {
      const s = getStepForDate(d.date);
      if (s != null && sl?.perf != null) {
        if (s >= medianSteps) high.push(sl.perf); else low.push(sl.perf);
      }
    });
    highSleepAvg = high.length ? Math.round(high.reduce((a, b) => a + b, 0) / high.length) : null;
    lowSleepAvg = low.length ? Math.round(low.reduce((a, b) => a + b, 0) / low.length) : null;
  }

  const r_sleep = stepSleepPairs.length >= 5 ? +pearson(stepSleepPairs.map(p => p[0]), stepSleepPairs.map(p => p[1])).toFixed(2) : null;
  const r_weight = stepWeightPairs.length >= 5 ? +pearson(stepWeightPairs.map(p => p[0]), stepWeightPairs.map(p => p[1])).toFixed(2) : null;
  const r_cal = stepCalPairs.length >= 5 ? +pearson(stepCalPairs.map(p => p[0]), stepCalPairs.map(p => p[1])).toFixed(2) : null;

  return {
    r_sleep, r_weight, r_cal,
    n_sleep: stepSleepPairs.length,
    n_weight: stepWeightPairs.length,
    n_cal: stepCalPairs.length,
    medianSteps, highSleepAvg, lowSleepAvg,
    avgSteps: avgStepsVal
  };
}

// Step-adjusted TDEE: returns the base TDEE ± step NEAT for a specific day
function stepAdjustedTDEE(baseTDEE, date) {
  if (!baseTDEE) return null;
  const s = getActivityStepForDate(date);
  if (s == null) return baseTDEE;
  const allStepVals = stepsData.map(d => getActivityStepForDate(d.date)).filter(Number.isFinite);
  const avg = allStepVals.reduce((a, b) => a + b, 0) / allStepVals.length;
  return Math.round(baseTDEE + (s - avg) * KCAL_PER_STEP);
}

function foodFrequency(days = allDays) {
  const freq = {};
  days.forEach(d => {
    foodsForDay(d).forEach(norm => {
      freq[norm] = (freq[norm] || 0) + 1;
    });
  });
  return Object.entries(freq).sort((a,b) => b[1]-a[1]);
}

// Protein foods detection
const proteinKeywords = ['protein shake','protein chips','protein bar','puff bar','protein popcorn','protein noodles','protein ramen','protein pretzels','greek yogurt','yogurt','chicken','steak','salmon','fish','eggs','pho','beef','pork','turkey','edamame','edamame snack'];

function isFoodProteinRich(food) {
  return proteinKeywords.some(k => food.includes(k));
}

// Correlation helper
function pearson(x, y) {
  const n = x.length;
  if (n < 3) return 0;
  const mx = x.reduce((a,b)=>a+b)/n, my = y.reduce((a,b)=>a+b)/n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (x[i]-mx)*(y[i]-my);
    dx += (x[i]-mx)**2;
    dy += (y[i]-my)**2;
  }
  return dx && dy ? num / Math.sqrt(dx*dy) : 0;
}

// =====================================================================
// GLYCOGEN STATE MODEL
// =====================================================================
// Estimates daily glycogen load (g) and associated water retention.
// Every gram of glycogen holds ~3.5g water, so a fully depleted vs.
// fully loaded state swings scale weight by 3–5 lbs with zero tissue change.
// This is key context for interpreting DXA scan differences over time.
//
// Model logic (daily loop):
//   1. Carbs consumed → partially oxidized for energy, remainder stored as glycogen
//   2. Caloric deficit → some glycogen mobilised to cover the shortfall (rest from fat)
//   3. Resistance training → extra ~35g glycogenolysis per session
//   4. Stores are clamped to [0, glycogenMaxG]
//
// TDEE used: Bayesian posterior if available, else 2 400 kcal fallback.
// glycogenMaxG: ~500g is a reasonable estimate for a lean, trained male.

const GLYCOGEN_MAX_G = 500;
const _bayesTDEE = window.dashboardData?.bayesian?.tdeePosterior?.mean || 2400;

function glycogenStateModel(days, tdeeEst = _bayesTDEE, glycogenMaxG = GLYCOGEN_MAX_G) {
  const WATER_PER_G       = 3.5;   // g water bound per g glycogen
  const LIFT_EXTRA_G      = 35;    // extra glycogenolysis per resistance session
  const BASE_REPLETION_G  = 45;    // slow daily repletion even without aggressive carb loading
  const MAX_REPLETION_G   = 140;   // faster refill when depleted + eating enough carbs
  const BASE_DEPLETION_G  = 55;    // ordinary daily drawdown when in deficit
  const MAX_DEPLETION_G   = 125;   // deeper depletion on hard-cut / training-heavy days

  // Alcohol effects (three mechanisms):
  //   1. Drink calories don't convert to glycogen — exclude them from surplus calculation
  //   2. Alcohol impairs glycogen synthase → reduce synthesis efficiency on drink nights
  //   3. Liver mobilises glycogen to maintain blood glucose while processing ethanol
  const ALCOHOL_SYNTHESIS_PENALTY = 0.35; // 35 % reduction in glycogen synthesis efficiency
  const ALCOHOL_LIVER_DEPLETION_PER_100KCAL = 8; // ~8g liver glycogen per 100 kcal alcohol

  // Initialise at 75 % — typical for someone eating at maintenance before starting a cut
  let glycogen = glycogenMaxG * 0.75;
  const results = [];

  for (const day of days) {
    const drinkKcal = estimateDrinkCalories(day.drinks);   // 0 if no drinks logged
    const foodCals  = day.calories != null ? day.calories : tdeeEst;
    const totalCals = foodCals + drinkKcal;
    const carbs     = day.carbs != null ? day.carbs : Math.round(foodCals * 0.35 / 4);

    // TDEE comparison uses total effective calories (food + alcohol)
    const deficit      = Math.max(0, tdeeEst - totalCals);
    const deficitRatio = deficit / tdeeEst;

    // ── Carb disposal ─────────────────────────────────────────────────────────
    // The OLD model burned carbs × min(1, cals/TDEE) — so at maintenance,
    // 100% of carbs were oxidised and glycogen never recovered.
    //
    // Reality: when stores are depleted, glycogen synthase is upregulated and
    // the body preferentially routes dietary carbs INTO glycogen even at
    // maintenance (this is the supercompensation / diet-break spike mechanism).
    //
    // carbOxFraction: fraction of carbs that get burned (vs stored)
    // Tuned a bit more generously so moderate-carb dieting does not look
    // unrealistically close to keto-level depletion.
    //   - Full stores (depletionFactor=0): ~82% burned, 18% stored
    //   - Half-depleted (depletionFactor=0.5): ~66% burned, 34% stored
    //   - Fully empty (depletionFactor=1): ~50% burned, 50% stored
    //   - Deeper deficit still pushes fraction burned higher (energy needed now)
    const depletionFactor = 1 - (glycogen / glycogenMaxG);
    const carbOxFraction  = Math.max(0.5, Math.min(0.95,
      (0.82 - 0.32 * depletionFactor) + (deficitRatio * 0.22)
    ));
    let carbsToGlycogenG = Math.max(0, Math.min(
      carbs * (1 - carbOxFraction),
      glycogenMaxG - glycogen
    ));

    // Alcohol impairs glycogen synthase — reduce carb→glycogen conversion
    if (drinkKcal > 0) carbsToGlycogenG *= (1 - ALCOHOL_SYNTHESIS_PENALTY);

    // ── Deficit-driven mobilisation ───────────────────────────────────────────
    // Keep some deficit-driven glycogen use, but let the more generous carb
    // routing above do most of the work during moderate-carb dieting.
    const fillFraction = glycogen / glycogenMaxG;
    const mobilisedG   = Math.min((deficit * 0.18 * fillFraction) / 4, glycogen * 0.10);

    // ── Alcohol: extra liver glycogen mobilised to cover blood glucose ────────
    const liverDeplG = drinkKcal > 0
      ? Math.min((drinkKcal / 100) * ALCOHOL_LIVER_DEPLETION_PER_100KCAL, glycogen * 0.15)
      : 0;

    let delta = carbsToGlycogenG - mobilisedG - liverDeplG;
    if (day.lifting === 'Y') delta -= LIFT_EXTRA_G;

    // Replace the old flat 90 g/day cap with softer physiology-aware bounds:
    // depleted stores + higher carb intake permit faster repletion, while fuller
    // stores slow down; depletion can run faster on higher-deficit or lift days.
    const carbRepletionBoost = Math.max(0, carbs - 120) * 0.18;
    const deficitDepletionBoost = Math.min(30, deficit / 25);
    const liftDepletionBoost = day.lifting === 'Y' ? 12 : 0;
    const maxGain = Math.min(
      glycogenMaxG - glycogen,
      BASE_REPLETION_G + (depletionFactor * (MAX_REPLETION_G - BASE_REPLETION_G)) + carbRepletionBoost
    );
    const maxLoss = Math.min(
      glycogen,
      BASE_DEPLETION_G + (fillFraction * (MAX_DEPLETION_G - BASE_DEPLETION_G)) + deficitDepletionBoost + liftDepletionBoost
    );
    delta    = Math.max(-maxLoss, Math.min(maxGain, delta));
    glycogen = Math.max(0, Math.min(glycogenMaxG, glycogen + delta));

    const waterG  = glycogen * WATER_PER_G;
    const massLbs = (glycogen + waterG) / 453.592;
    const loadPct = +(glycogen / glycogenMaxG * 100).toFixed(1);

    results.push({ date: day.date, glycogenG: Math.round(glycogen), waterG: Math.round(waterG), loadPct, massLbs: +massLbs.toFixed(2), drinkKcal });
  }
  return results;
}

const glycogenStates   = glycogenStateModel(allDays);
const glycogenByDate   = {};
glycogenStates.forEach(s => { glycogenByDate[s.date] = s; });

// Reference glycogen level at the January DXA scan (for adjusted-weight calculation)
// Computed here so charts.js can use it without repeating the lookup
const _jan6Date        = '2026-01-06';
const glycogenRefState = glycogenByDate[_jan6Date] || glycogenStates[0] || { massLbs: 3.0, loadPct: 75 };

// Jan 6, 2026 baseline scan
const DXA_SCAN_PREV = {
  date: '2026-01-06',
  totalMass: 173.5,
  bodyFatPct: 25.1,
  leanMass: 123.8
};

// April remains the historical cut-state reference; newer scans re-anchor subsequent estimates.
const DXA_SCAN = {
  date: '2026-04-08',
  totalMass: 160.6,
  bodyFatPct: 21.2,
  leanMass: 120.6
};

const DXA_FAT_MASS = DXA_SCAN.totalMass * (DXA_SCAN.bodyFatPct / 100);
const DXA_BONE_MASS = Math.max(DXA_SCAN.totalMass - DXA_SCAN.leanMass - DXA_FAT_MASS, 0);
const DXA_FAT_FREE_MASS = DXA_SCAN.leanMass + DXA_BONE_MASS;
const DXA_PREV_FAT_MASS = DXA_SCAN_PREV.totalMass * (DXA_SCAN_PREV.bodyFatPct / 100);
const DXA_PREV_BONE_MASS = Math.max(DXA_SCAN_PREV.totalMass - DXA_SCAN_PREV.leanMass - DXA_PREV_FAT_MASS, 0);
const DXA_PREV_FAT_FREE_MASS = DXA_SCAN_PREV.leanMass + DXA_PREV_BONE_MASS;

const DXA_SCAN_SEPTEMBER = {
  date: '2026-09-23', totalMass: 155.5, bodyFatPct: 18.6,
  fatMass: 155.5 * 0.186, leanMass: 155.5 * (1 - 0.186) - 6.1, boneMass: 6.1,
  reportedTotalMass: 156.3, reportedFatMass: 29.0, reportedLeanMass: 121.2, reportedBoneMass: 6.1,
  visceralFat: 0.67, almi: 8.8, ffmi: 19.3, androidGynoidRatio: 1.11,
  tScore: 0.3, zScore: 0.6, state: 'fed', fedStateDelta: 1.3,
  prepBasis: 'Maintenance/surplus intake before the scan; the logged scale weight was 1.3 lbs above the preceding 7-day average. The 156.3-lb scanner mass is retained only as report provenance because clothing was included.',
  source: 'DexaFit report, September 23, 2026'
};
const DXA_SCAN_DECEMBER = {
  date: '2026-12-05', totalMass: 147.7, bodyFatPct: 18.0,
  fatMass: 147.7 * 0.18, leanMass: 147.7 * (1 - 0.18) - 6.0, boneMass: 6.0,
  reportedTotalMass: 148.6, reportedFatMass: 27, reportedLeanMass: 115.8, reportedBoneMass: 6.0,
  visceralFat: 0.69, almi: 8.1, ffmi: 18.5, androidGynoidRatio: 0.85,
  tScore: 0.3, zScore: 0.8, state: 'scan',
  context: 'Post-vacation; about 1.5 weeks of illness and recently restarted creatine (Nov 29).',
  source: 'DexaFit report, December 5, 2026'
};
const DXA_MODEL_BASELINE = { ...DXA_SCAN, fatMass: DXA_FAT_MASS, boneMass: DXA_BONE_MASS };
const BUILD_BASELINE_DATE = '2026-12-31';
const SCAN_STORAGE = 'macros_dashboard_local_scans_v1';

// Keep the report's lean mass (excluding bone) intact. The home scale is
// only used for the change in rolling weight after a scan.
function localDxaScan({ date, totalMass, bodyFatPct, leanMass } = {}) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      date < BUILD_BASELINE_DATE || date > localDateISO() ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
      ![totalMass, bodyFatPct, leanMass].every(Number.isFinite) ||
      totalMass <= 0 || bodyFatPct <= 0 || bodyFatPct >= 100 || leanMass <= 0) return null;
  const fatMass = totalMass * bodyFatPct / 100;
  const boneMass = totalMass - fatMass - leanMass;
  if (boneMass <= 0 || boneMass >= leanMass) return null;
  return { date, totalMass, bodyFatPct, leanMass, fatMass, boneMass, state: 'scan', local: true,
    context: 'Entered from DXA report. Bone mass is the remainder after fat and lean mass.' };
}

function readLocalScans() {
  try {
    const scans = JSON.parse(localStorage.getItem(SCAN_STORAGE) || '[]');
    return [...new Map(scans.map(localDxaScan).filter(Boolean).map(scan => [scan.date, scan])).values()];
  } catch { return []; }
}

const BUILT_IN_SCANS = [
  { ...DXA_SCAN_PREV, fatMass: 43.6, boneMass: 6.1, visceralFat: 2.39 },
  { ...DXA_SCAN, fatMass: 34.0, boneMass: 6.0, visceralFat: 1.31 },
  DXA_SCAN_SEPTEMBER,
  DXA_SCAN_DECEMBER
];
function dashboardScans() {
  return [...BUILT_IN_SCANS, ...readLocalScans().filter(s => !BUILT_IN_SCANS.some(scan => scan.date === s.date))]
    .sort((a, b) => a.date.localeCompare(b.date));
}
let DXA_SCANS = dashboardScans();

// Frozen Overview inputs from the last commit BEFORE each DXA was logged.
// The historical versions used different weight filters, creatine adjustments
// and cut splits. Recomputing with today's filters would change the question.
// The actual outcome is always read from DXA_SCANS, never from this table.
const DXA_FORECAST_HISTORY = {
  '2026-04-08': { revision: '3b1eeaa', asOf: '2026-04-06', weight: 160.386587835,
    tissueLoss: 13.613412165, predicted: 20.231938773, cutShare: 0.17546875 },
  '2026-09-23': { revision: '48dabd9', asOf: '2026-09-22', weight: 154.228571429,
    tissueLoss: 8.171428571, predicted: 17.737721454, cutShare: 0.18122449 },
  '2026-12-05': { revision: '002bdcc', asOf: '2026-12-04', weight: 151.458571429,
    tissueLoss: 3.531428571, predicted: 16.881278237, cutShare: 0.05 }
};

// A slope correction preserves the measured intercept and adds no drift
// when weight is stable. This is an effective forecast parameter, not a
// measurement of muscle loss. Fit once per scan, independent of UI filters.
function buildDxaCalibrations(scans, days, archived = DXA_FORECAST_HISTORY) {
  const profiles = new Map();
  const checks = [];
  // Shrink toward the midpoint of the app's earlier 16–24% range. The prior
  // carries the weight of one observation with a 5% adjusted weight change.
  let information = 5 ** 2;
  let numerator = 0.20 * information;
  let cutShare = 0.20;
  let squaredError = 0;
  let count = 0;
  for (let i = 1; i < scans.length; i++) {
    const anchor = scans[i - 1];
    const scan = scans[i];
    if (scan.date <= anchor.date) throw new Error('DXA scans must be in chronological order');
    const forecast = anchor.date >= BUILD_BASELINE_DATE ? null
      : archived[scan.date] || preScanForecast(anchor, scan.date, days, cutShare);
    if (forecast && forecast.asOf > anchor.date && forecast.asOf < scan.date &&
        forecast.weight > 0 && forecast.tissueLoss > 0 &&
        [forecast.predicted, forecast.weight, forecast.tissueLoss, forecast.cutShare, scan.bodyFatPct].every(Number.isFinite)) {
      // Switching the non-fat share from s to t changes BF by x * (t - s)
      // percentage points. Predict with earlier scans only, THEN fit this pair.
      const x = 100 * forecast.tissueLoss / forecast.weight;
      const predicted = forecast.predicted + x * (cutShare - forecast.cutShare);
      const error = scan.bodyFatPct - forecast.predicted;
      checks.push({ date: scan.date, asOf: forecast.asOf, actual: scan.bodyFatPct,
        original: forecast.predicted, predicted, cutShare, revision: forecast.revision });
      numerator += x * (error + x * forecast.cutShare);
      information += x * x;
      cutShare = Math.max(0.05, Math.min(0.40, numerator / information));
      squaredError += error * error;
      count++;
    } else {
      checks.push({ date: scan.date, actual: scan.bodyFatPct, skipped: true });
    }
    // Keep the size of the original misses as a conservative sensitivity
    // scale. Three checks cannot establish statistical coverage.
    const errorScale = count ? Math.sqrt(squaredError / count) : 0;
    profiles.set(scan.date, {
      count, cutShare, errorScale, shareSpread: errorScale / Math.sqrt(information), checks: checks.slice()
    });
  }
  return profiles;
}

function preScanForecast(anchor, scanDate, days, cutShare) {
  // Never ask currentBodyCompScan here. That would include the outcome.
  const rows = days.filter(day => day.date < scanDate && Number.isFinite(day.weight) && day.weight > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const recent = rows.filter(day => day.date > anchor.date && daysBetweenDates(day.date, scanDate) <= 7);
  if (new Set(recent.map(day => day.date)).size < 3) return null;
  const point = scanTrendWeight(anchor, rows, rows);
  const water = creatineScaleAdjustmentForDate(point.date);
  const tissueLoss = anchor.totalMass - creatineScaleAdjustmentForDate(anchor.date) - (point.weight - water);
  if (tissueLoss <= 0) return null;
  const predicted = bodyCompAtWeightForModel(point.weight,
    { cutFatFreeShare: cutShare, gainFatFreeShare: 0 }, water, anchor).bodyFatPct;
  return { asOf: point.date, weight: point.weight, tissueLoss, predicted, cutShare };
}

let DXA_CALIBRATIONS = buildDxaCalibrations(DXA_SCANS, allDays);

// Gain calibration is independent of the archived cuts. Small changes are
// noisy. Shrink the residual toward zero with a four-pound prior.
function buildGainCalibrations(scans, days) {
  const profiles = new Map();
  let numerator = 0, information = 4 ** 2, count = 0;
  for (let i = 0; i < scans.length; i++) {
    const scan = scans[i], prior = scans[i - 1];
    if (prior?.date >= BUILD_BASELINE_DATE && daysBetweenDates(prior.date, scan.date) >= 14) {
      const gain = scan.totalMass - prior.totalMass - creatineScaleDeltaFromAnchor(prior.date, scan.date);
      if (gain >= 1) {
        const rows = days.filter(day => day.date >= prior.date && day.date < scan.date);
        const expected = bodyCompModelShares(rows).gainFatFreeShare;
        const measured = clamp01(1 - (scan.fatMass - prior.fatMass) / gain);
        numerator += gain ** 2 * (measured - expected);
        information += gain ** 2;
        count++;
      }
    }
    profiles.set(scan.date, { count, adjustment: numerator / information });
  }
  return profiles;
}

let GAIN_CALIBRATIONS = buildGainCalibrations(DXA_SCANS, allDays);

function refreshScanModels() {
  DXA_SCANS = dashboardScans();
  DXA_CALIBRATIONS = buildDxaCalibrations(DXA_SCANS, allDays);
  GAIN_CALIBRATIONS = buildGainCalibrations(DXA_SCANS, allDays);
}

function dxaCalibrationForAnchor(anchor) {
  // Do not rewrite previously displayed estimates before the December scan.
  return anchor.date >= DXA_SCAN_DECEMBER.date ? DXA_CALIBRATIONS.get(anchor.date) : null;
}

function empiricalScaleState() {
  return window.dashboardData?.bayesian?.scaleState || null;
}

function scaleStatePositionLabel(offsetAboveCut, tolerance = 0.5) {
  if (!Number.isFinite(offsetAboveCut)) return 'Unknown';
  if (offsetAboveCut < -tolerance) return 'Below';
  if (offsetAboveCut > tolerance) return 'Above';
  return 'At';
}

function activeScaleStateGap() {
  const state = empiricalScaleState();
  return state?.usableForBodyComp && Number.isFinite(state.bodyCompGap)
    ? Math.max(0, state.bodyCompGap)
    : DXA_SCAN_SEPTEMBER.fedStateDelta;
}

function bodyCompAnchorForDate(date) {
  return DXA_SCANS.findLast(scan => scan.date >= DXA_SCAN_SEPTEMBER.date && scan.date <= date) || DXA_MODEL_BASELINE;
}

function currentBodyCompScan(days) {
  const end = days.at(-1)?.date;
  if (!end) return null;
  const today = localDateISO();
  const lastWeightDate = days.findLast(day => day.weight)?.date || '';
  const latestCompletedDate = allDays.findLast(day => day.date <= YESTERDAY_ISO)?.date;
  const scanLimit = end === latestCompletedDate ? today : end < today ? end : today;
  // Measured scans can appear today even when today's incomplete macros are excluded.
  return DXA_SCANS.findLast(scan => scan.date >= DXA_SCAN_SEPTEMBER.date &&
    scan.date <= scanLimit && scan.date >= lastWeightDate && scan.date >= days[0].date) || null;
}

function bodyCompFedDelta(anchor) {
  if (anchor.state === 'scan') return 0;
  return bodyCompAnchorIsFed(anchor)
    ? activeScaleStateGap()
    : Math.max(0, DXA_PREV_FAT_FREE_MASS - DXA_FAT_FREE_MASS);
}

function bodyCompAnchorIsFed(anchor) {
  return anchor?.state === 'fed';
}

function bodyCompStateLabel(date, state = null) {
  const anchor = bodyCompAnchorForDate(date);
  return `${anchor.state === 'scan' ? 'scan' : state || anchor.state || 'cut'}-state`;
}

function bodyCompCreatineNote(point) {
  if (point.anchorDate >= DXA_SCAN_SEPTEMBER.date) return `Only changes from the ${formatShortDate(point.anchorDate)} DXA's modeled creatine water are applied.`;
  return point.creatineWater ? `Creatine water adjustment: ~${creatineWaterRangeLabel(point.creatineWater)} lean/water modeled (midpoint ${weightLabel(point.creatineWater, 1)}), excluded from fat trend` : '';
}

function bodyCompTargetWeight(targetBfPct, shares, creatineWater, fedDelta = 0, anchor = DXA_MODEL_BASELINE) {
  if (!Number.isFinite(targetBfPct) || targetBfPct <= 0 || targetBfPct >= 100) return null;
  // Invert the same piecewise model used for displayed BF, including lean change.
  const bfAtWeight = weight => bodyCompAtWeightForModel(weight, shares, creatineWater, anchor).fat / (weight + fedDelta) * 100;
  let low = anchor.boneMass + creatineWater;
  let high = anchor.totalMass + creatineWater;
  while (bfAtWeight(high) < targetBfPct && high < 10000) high *= 2;
  if (bfAtWeight(high) < targetBfPct) return null;
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    if (bfAtWeight(mid) < targetBfPct) low = mid;
    else high = mid;
  }
  return (low + high) / 2 + fedDelta;
}

function bodyFatTargetWeightsFromCurrent(currentState, targetBfPct, days = allDays, targetDate = null) {
  if (!currentState || !Number.isFinite(currentState.weight) || !Number.isFinite(currentState.fat)) {
    return { cutStateTarget: null, fedStateTarget: null, scanStateGap: null };
  }
  const targetCreatineWater = targetDate ? creatineScaleAdjustmentForDate(targetDate)
    : Math.max(CREATINE_FULL_WATER_LBS, currentState.creatineWater || 0);
  const anchor = bodyCompAnchorForDate(currentState.anchorDate || latestWeightPointForScenario(days)?.date || YESTERDAY_ISO);
  const asOf = currentState.date || latestWeightPointForScenario(days)?.date || anchor.date;
  const shares = bodyCompModelSharesForAnchor(days, anchor, asOf);
  const origin = anchor.date >= BUILD_BASELINE_DATE ? projectionOrigin(currentState, asOf) : anchor;
  const fedDelta = bodyCompFedDelta(anchor);
  const anchorStateTarget = bodyCompTargetWeight(targetBfPct, shares, targetCreatineWater, 0, origin);
  if (!Number.isFinite(anchorStateTarget)) {
    return { cutStateTarget: null, fedStateTarget: null, scanStateGap: null };
  }
  const cutStateTarget = bodyCompAnchorIsFed(anchor)
    ? anchorStateTarget - fedDelta
    : anchorStateTarget;
  const fedStateTarget = bodyCompAnchorIsFed(anchor)
    ? anchorStateTarget
    : bodyCompTargetWeight(targetBfPct, shares, targetCreatineWater, fedDelta, origin);
  return {
    cutStateTarget,
    fedStateTarget,
    scanStateGap: Number.isFinite(cutStateTarget) && Number.isFinite(fedStateTarget)
      ? +(fedStateTarget - cutStateTarget).toFixed(2)
      : null
  };
}

function bodyCompModelShares(days = allDays) {
  const liftPerWeek = days.filter(d => d.lifting === 'Y').length / Math.max(days.length / 7, 1);
  const proteinHitRate = days.filter(hitProteinFloor).length / Math.max(days.length, 1);
  return {
    cutFatFreeShare: Math.max(0.16, Math.min(0.24, 0.24 - (Math.min(liftPerWeek, 4) * 0.015) - (proteinHitRate * 0.03))),
    // Scenario prior only. Lifting and protein can increase the modeled
    // fat-free share of gain, but neither input measures muscle growth.
    gainFatFreeShare: 0.20 + Math.min(liftPerWeek, 4) * 0.05 + proteinHitRate * 0.10
  };
}

function bodyCompModelSharesForAnchor(days = allDays, anchor = DXA_MODEL_BASELINE, asOf = days.at(-1)?.date) {
  // Once a build baseline exists, cut-era habits and later records must
  // not reassign the composition of an earlier gain.
  const sample = anchor.date >= BUILD_BASELINE_DATE
    ? planningHistory(days).filter(d => d.date >= BUILD_BASELINE_DATE && d.date <= asOf).slice(-28) : days;
  const shares = bodyCompModelShares(sample);
  const gain = GAIN_CALIBRATIONS.get(anchor.date);
  if (gain?.count) shares.gainFatFreeShare = Math.max(0.05, Math.min(0.70, shares.gainFatFreeShare + gain.adjustment));
  const calibration = dxaCalibrationForAnchor(anchor);
  if (calibration) return { ...shares, cutFatFreeShare: calibration.cutShare };
  if (anchor.date === DXA_SCAN_SEPTEMBER.date) return { ...shares, cutFatFreeShare: 0.05 };
  return shares;
}

function bodyCompConfidenceScore(days = allDays) {
  const weightDays = days.filter(d => d.weight);
  if (!weightDays.length) return 0.2;
  const spanDays = Math.max(1, Math.round((new Date(weightDays[weightDays.length - 1].date + 'T12:00:00') - new Date(weightDays[0].date + 'T12:00:00')) / 86400000));
  return Math.max(0.2, Math.min(0.95, (weightDays.length / 14) * 0.45 + (spanDays / 70) * 0.35 + 0.2));
}

function estimateBodyCompAtWeight(weight, days = allDays, dateStr = null, anchor = null) {
  const date = dateStr || latestWeightPointForScenario(days)?.date || YESTERDAY_ISO;
  const creatineWater = creatineScaleAdjustmentForDate(date);
  const modelAnchor = anchor || bodyCompAnchorForDate(date);
  return { ...bodyCompAtWeightForModel(weight, bodyCompModelSharesForAnchor(days, modelAnchor, date), creatineWater, modelAnchor), date };
}

function bodyCompAtWeightForModel(weight, { cutFatFreeShare, gainFatFreeShare }, creatineWater, anchor = DXA_MODEL_BASELINE) {
  const anchorWater = creatineScaleAdjustmentForDate(anchor.date);
  const tissueWeight = Math.max(weight - creatineWater, 0);
  const weightDelta = tissueWeight - (anchor.totalMass - anchorWater);
  const fatFreeShare = weightDelta < 0 ? cutFatFreeShare : gainFatFreeShare;
  const fatFreeMass = Math.max(anchor.totalMass - anchor.fatMass - anchorWater + (weightDelta * fatFreeShare), 0);
  const lean = Math.max(fatFreeMass - anchor.boneMass + creatineWater, 0);
  const fat = Math.max(tissueWeight - fatFreeMass, 0);
  return {
    weight,
    tissueWeight,
    creatineWater,
    anchorDate: anchor.date,
    anchorCreatineWater: anchorWater,
    bone: anchor.boneMass,
    lean,
    fat,
    fatFreeMass: fatFreeMass + creatineWater,
    fatFreeShare,
    bodyFatPct: weight ? (fat / weight) * 100 : 0
  };
}

function estimateBodyCompRangeAtWeight(weight, days = allDays, dateStr = null, modelAnchor = null, shares = null) {
  const base = shares ? bodyCompAtWeightForModel(weight, shares, creatineScaleAdjustmentForDate(dateStr), modelAnchor)
    : estimateBodyCompAtWeight(weight, days, dateStr, modelAnchor);
  const anchor = modelAnchor || bodyCompAnchorForDate(base.anchorDate);
  const calibration = dxaCalibrationForAnchor(anchor.scanDate ? { date: anchor.scanDate } : anchor);
  const confidenceScore = bodyCompConfidenceScore(days);
  const creatineWater = base.creatineWater || 0;
  const tissueWeight = base.tissueWeight ?? Math.max(weight - creatineWater, 0);
  const weightDelta = tissueWeight - (anchor.totalMass - base.anchorCreatineWater);
  const baseShare = base.fatFreeShare;
  const sharePad = weightDelta > 0 ? 0.20 : Math.max(0.018 + ((1 - confidenceScore) * 0.03),
    calibration?.shareSpread || 0);
  const shareOptions = [
    Math.max(calibration && weightDelta < 0 ? 0.05 : 0.02, baseShare - sharePad),
    baseShare,
    Math.min(weightDelta > 0 ? 0.90 : 0.4, baseShare + sharePad)
  ];
  const variants = shareOptions.map(fatFreeShare => {
    const fatFreeMass = Math.max(anchor.totalMass - anchor.fatMass - base.anchorCreatineWater + (weightDelta * fatFreeShare), 0);
    const lean = Math.max(fatFreeMass - anchor.boneMass + creatineWater, 0);
    const fat = Math.max(tissueWeight - fatFreeMass, 0);
    const bodyFatPct = weight ? (fat / weight) * 100 : 0;
    return { fatFreeShare, fatFreeMass: fatFreeMass + creatineWater, lean, fat, bodyFatPct };
  });
  const fatVals = variants.map(v => v.fat);
  const leanVals = variants.map(v => v.lean);
  const bfVals = variants.map(v => v.bodyFatPct);
  const minBfPad = Math.max(0.45 + ((1 - confidenceScore) * 0.55), calibration?.errorScale || 0);
  const bodyFatPctLow = Math.max(0, Math.min(Math.min(...bfVals), base.bodyFatPct - minBfPad));
  const bodyFatPctHigh = Math.min(100, Math.max(Math.max(...bfVals), base.bodyFatPct + minBfPad));
  const fatLowFromBf = weight * (bodyFatPctLow / 100);
  const fatHighFromBf = weight * (bodyFatPctHigh / 100);
  const leanLowFromBf = Math.max(weight - fatHighFromBf - anchor.boneMass, 0);
  const leanHighFromBf = Math.max(weight - fatLowFromBf - anchor.boneMass, 0);
  return {
    ...base,
    fatLow: Math.min(Math.min(...fatVals), fatLowFromBf),
    fatHigh: Math.max(Math.max(...fatVals), fatHighFromBf),
    leanLow: Math.min(Math.min(...leanVals), leanLowFromBf),
    leanHigh: Math.max(Math.max(...leanVals), leanHighFromBf),
    bodyFatPctLow,
    bodyFatPctHigh,
    confidence: projectionConfidence(confidenceScore),
    confidenceScore
  };
}

function scanAnchoredBodyCompRange(weight, fatFreeMass, boneMass, confidenceScore = bodyCompConfidenceScore(allDays), creatineWater = 0) {
  const creatineAdjustment = Math.max(0, creatineWater || 0);
  const tissueWeight = Math.max(weight - creatineAdjustment, 0);
  const fat = Math.max(tissueWeight - fatFreeMass, 0);
  const lean = Math.max(fatFreeMass - boneMass + creatineAdjustment, 0);
  const bodyFatPct = weight ? (fat / weight) * 100 : 0;
  const minBfPad = 0.45 + ((1 - confidenceScore) * 0.55);
  const bodyFatPctLow = Math.max(0, bodyFatPct - minBfPad);
  const bodyFatPctHigh = Math.min(100, bodyFatPct + minBfPad);
  const fatLow = weight * (bodyFatPctLow / 100);
  const fatHigh = weight * (bodyFatPctHigh / 100);
  const leanLow = Math.max(weight - fatHigh - boneMass, 0);
  const leanHigh = Math.max(weight - fatLow - boneMass, 0);
  return {
    weight,
    tissueWeight,
    creatineWater: creatineAdjustment,
    lean,
    fat,
    fatFreeMass: fatFreeMass + creatineAdjustment,
    fatLow,
    fatHigh,
    leanLow,
    leanHigh,
    bodyFatPct,
    bodyFatPctLow,
    bodyFatPctHigh,
    confidence: projectionConfidence(confidenceScore),
    confidenceScore
  };
}

function glycogenComparableDelta(dateStr) {
  const state = glycogenByDate[dateStr];
  return state ? +(glycogenRefState.massLbs - state.massLbs).toFixed(2) : 0;
}

function applyBodyCompState(point, state = 'cut') {
  if (point?.measured) return { ...point, displayState: 'scan', stateDelta: 0, comparableWeight: point.weight };
  const anchor = bodyCompAnchorForDate(point?.anchorDate);
  if (anchor.state === 'scan') return { ...point, displayState: 'scan', stateDelta: 0, comparableWeight: point.weight };
  if (bodyCompAnchorIsFed(anchor)) {
    if (state === 'fed') return { ...point, displayState: 'fed', stateDelta: 0, comparableWeight: point.weight };
    return applyBodyCompStateDelta(point, -bodyCompFedDelta(anchor), 'cut');
  }
  if (!point || state !== 'fed') return { ...point, displayState: 'cut', stateDelta: 0, comparableWeight: point?.weight ?? null };
  const stateDelta = glycogenComparableDelta(point.date);
  if (!stateDelta) return { ...point, displayState: 'fed', stateDelta: 0, comparableWeight: point.weight };
  return applyBodyCompStateDelta(point, stateDelta, 'fed');
}

function applyBodyCompStateDelta(point, stateDelta = 0, displayState = 'fed') {
  if (!point || !stateDelta) return { ...point, displayState, stateDelta: stateDelta || 0, comparableWeight: point?.weight ?? null };
  const weight = point.weight + stateDelta;
  const lean = point.lean + stateDelta;
  const leanLow = point.leanLow + stateDelta;
  const leanHigh = point.leanHigh + stateDelta;
  const fat = point.fat;
  const fatLow = point.fatLow;
  const fatHigh = point.fatHigh;
  return {
    ...point,
    weight,
    lean,
    leanLow,
    leanHigh,
    fatFreeMass: weight - fat,
    tissueWeight: weight - (point.creatineWater || 0),
    fat,
    fatLow,
    fatHigh,
    bodyFatPct: weight ? (fat / weight) * 100 : 0,
    bodyFatPctLow: weight ? (fatLow / weight) * 100 : 0,
    bodyFatPctHigh: weight ? (fatHigh / weight) * 100 : 0,
    displayState,
    stateDelta,
    comparableWeight: weight
  };
}

// Historical estimates retain their earlier anchor; scan measurements never receive water corrections.
function bodyCompEstimate(days = allDays, state = 'cut') {
  const { start, end } = getRangeState();
  const rangeStart = allDates[start] || '2026-01-01';
  const endDate = allDates[end] || YESTERDAY_ISO;
  const scanDate = currentBodyCompScan(days)?.date;
  const rangeEnd = scanDate > endDate ? scanDate : endDate;
  const scans = DXA_SCANS.filter(scan => scan.date >= rangeStart && scan.date <= rangeEnd);
  const scanDates = new Set(scans.map(scan => scan.date));
  const points = days.filter(day => day.weight && !scanDates.has(day.date))
    .map(day => ({ date: day.date, ...estimateBodyCompRangeAtWeight(day.weight, days, day.date) }));
  scans.forEach(scan => points.push({
    date: scan.date, weight: scan.totalMass, lean: scan.leanMass, fat: scan.fatMass,
    bone: scan.boneMass, bodyFatPct: scan.bodyFatPct, fatFreeMass: scan.totalMass - scan.fatMass,
    fatLow: scan.fatMass, fatHigh: scan.fatMass, leanLow: scan.leanMass, leanHigh: scan.leanMass,
    context: scan.context,
    bodyFatPctLow: scan.bodyFatPct, bodyFatPctHigh: scan.bodyFatPct,
    confidence: { cls: 'measured', label: 'DXA measurement' }, measured: true,
    scanLabel: formatShortDate(scan.date) + ', ' + scan.date.slice(0, 4)
  }));
  return points.sort((a, b) => a.date.localeCompare(b.date)).map(point => applyBodyCompState(point, state));
}

function adjustedWeightReality(days) {
  const weightDays = days.filter(d => d.weight);
  if (weightDays.length < 2) return null;
  const first = weightDays[0];
  const last = weightDays[weightDays.length - 1];
  const firstAdjusted = first.weight + glycogenComparableDelta(first.date);
  const lastAdjusted = last.weight + glycogenComparableDelta(last.date);
  return {
    firstDate: first.date,
    lastDate: last.date,
    firstAdjusted,
    lastAdjusted,
    adjustedLoss: +(firstAdjusted - lastAdjusted).toFixed(2),
    latestDelta: glycogenComparableDelta(last.date)
  };
}

// Sleep debt
function sleepDebt(days = sleepData) {
  let cumDebt = 0;
  return days.filter(d => d.hours != null).map(d => {
    cumDebt += (d.hours - goals.sleep);
    return { date: d.date, debt: cumDebt };
  });
}

// Keep serving rules and parsing behavior in sync with update_bayes.py; shared fixtures enforce parity.
function parseDrinks(drinks) {
  const result = { count: 0, calories: 0, needsReview: false, assumptions: [], unparsed: [] };
  const text = String(drinks ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  const counts = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5 };
  const rules = [
    [/^(?:jamesons?|whiskeys?|whiskies)$/, 110],
    [/^tequilas?$/, 100], [/^beers?$/, 150], [/^wines?$/, 125], [/^champagnes?$/, 125],
    [/^sake(?:'s)?(?: shots?)?$/, 135], [/^white claws?$/, 100],
    [/^old fashioneds?$/, 170], [/^(?:whiskey )?highballs?$/, 130], [/^negronis?$/, 180],
    [/^soju bottles?$/, 540], [/^soju$/, 270, 'soju_half_bottle'],
    [/^(?:drinks?|cocktails?)$/, 140, 'generic_serving']
  ];
  const noAlcohol = /^(?:0|none|no|n\/a|no (?:alcohol|drinks?)|zero (?:alcohol|drinks?))$/;
  if (!text || noAlcohol.test(text)) return result;
  for (const part of text.split(/\s*(?:[,;+&]|\band\b)\s*/).filter(Boolean)) {
    if (noAlcohol.test(part)) continue;
    const bareCount = part.match(/^(\d+(?:\.\d+)?|\.\d+)$/);
    const match = part.match(/^(\d+\/\d+|\d+(?:\.\d+)?|\.\d+|half|one|two|three|four|five|six|seven|eight|nine|ten|an?)(?:\s+(?:a|an))?\s+(.+)$/);
    let count = 1, name = part;
    if (bareCount) {
      count = Number(bareCount[1]);
      name = 'drinks';
    } else if (match) {
      name = match[2];
      const token = match[1];
      count = token in counts ? counts[token] : token.includes('/')
        ? Number(token.split('/')[0]) / Number(token.split('/')[1]) : Number(token);
    }
    const rule = rules.find(([pattern]) => pattern.test(name));
    if (!rule || !Number.isFinite(count) || count < 0 || count > 100) {
      // Preserve a visible provisional estimate instead of silently dropping unknown text.
      result.calories += 140;
      result.unparsed.push(part);
      continue;
    }
    result.count += count;
    result.calories += count * rule[1];
    if (count > 0) {
      if (!match && !bareCount) result.assumptions.push('quantity_one');
      if (rule[2]) result.assumptions.push(rule[2]);
    }
  }
  // A provisional calorie estimate doesn't tell us how many drinks were logged.
  if (result.unparsed.length) result.count = null;
  result.calories = Math.round(result.calories);
  result.assumptions = [...new Set(result.assumptions)];
  result.needsReview = !!(result.assumptions.length || result.unparsed.length);
  return result;
}

function drinkCountLabel(estimate) {
  if (estimate.count == null) return '?';
  const approximate = estimate.assumptions.includes('quantity_one');
  return (approximate ? '~' : '') + Number(estimate.count.toFixed(2));
}

function drinkLogLabel(drinks, estimate) {
  if (estimate.count === 0) return 'No drinks logged';
  const raw = String(drinks).trim();
  const total = estimate.count == null ? 'Unknown quantity'
    : `${drinkCountLabel(estimate)} ${estimate.count === 1 ? 'drink' : 'drinks'}`;
  return raw === String(estimate.count) || raw.toLowerCase() === total ? total : `${total} · ${raw}`;
}

function estimateDrinkCalories(drinks) {
  return parseDrinks(drinks).calories;
}

function effectiveCalories(day) {
  return (day?.calories || 0) + estimateDrinkCalories(day?.drinks);
}

function avgEffectiveCalories(days) {
  return days.length ? days.reduce((sum, day) => sum + effectiveCalories(day), 0) / days.length : null;
}

function avgFoodCalories(days) {
  return avgOrNull(days, 'calories');
}

function drinkNightsPerWeek(days) {
  return days.length ? +(days.filter(d => d.drinks).length / Math.max(days.length / 7, 1)).toFixed(1) : 0;
}

function scenarioRecentWindow(days = allDays, sleep = sleepData, count = 7) {
  const recentDays = days.slice(-Math.max(1, count));
  const recentDates = new Set(recentDays.map(d => d.date));
  return {
    days: recentDays,
    sleep: sleep.filter(d => recentDates.has(d.date))
  };
}

function latestWeightPointForScenario(days = allDays) {
  const scan = currentBodyCompScan(days);
  if (scan) return { date: scan.date, weight: scan.totalMass, measured: true };
  const weightDays = days.filter(d => d.weight);
  if (weightDays.length) return weightDays[weightDays.length - 1];
  const end = days.at(-1)?.date ?? YESTERDAY_ISO;
  return allDays.findLast(d => d.date <= end && d.weight) || null;
}

function latestWeightForScenario(days = allDays) {
  return latestWeightPointForScenario(days)?.weight ?? 162;
}

function currentFedStateDelta(days = allDays) {
  const latestGlycogenDay = [...days].reverse().find(d => glycogenByDate[d.date]) || null;
  const currentGlycogenState = latestGlycogenDay ? glycogenByDate[latestGlycogenDay.date] : null;
  return {
    latestGlycogenDay,
    currentGlycogenState,
    delta: currentGlycogenState ? +(glycogenRefState.massLbs - currentGlycogenState.massLbs).toFixed(2) : 0
  };
}

function scenarioProjectedBodyComp(weight, days = allDays, dateStr = null) {
  const asOf = latestWeightPointForScenario(days)?.date || dateStr || YESTERDAY_ISO;
  const anchor = bodyCompAnchorForDate(dateStr && dateStr < asOf ? dateStr : asOf);
  const delta = bodyCompFedDelta(anchor);
  const fedAnchor = bodyCompAnchorIsFed(anchor);
  const scaleState = empiricalScaleState();
  const currentOffset = scaleState?.usableForBodyComp
    && dateStr === scaleState.current?.date
    && Number.isFinite(scaleState.current?.offsetAboveCut)
      ? scaleState.current.offsetAboveCut
      : null;
  const scanComparableWeight = fedAnchor && currentOffset != null
    ? weight + delta - currentOffset
    : weight;
  let anchorState;
  // A surplus after a cut adds tissue to today's composition, even when
  // the projected weight is still below the last DXA weight.
  if (dateStr > asOf) {
    const start = scenarioStartingPoint(days);
    if (start && (anchor.date >= BUILD_BASELINE_DATE ||
        weight - start.weight - creatineScaleDeltaFromAnchor(asOf, dateStr) > 1e-8)) {
      const current = estimateBodyCompAtWeight(start.weight, days, asOf, anchor);
      const origin = projectionOrigin(current, asOf);
      anchorState = estimateBodyCompRangeAtWeight(weight, days, dateStr, origin, bodyCompModelSharesForAnchor(days, anchor, asOf));
      anchorState.anchorDate = anchor.date;
    }
  }
  anchorState ??= estimateBodyCompRangeAtWeight(scanComparableWeight, days, dateStr, anchor);
  if (anchor.state === 'scan') {
    const scanState = { ...anchorState, displayState: 'scan', stateDelta: 0, comparableWeight: anchorState.weight };
    return { cutState: scanState, fedState: scanState, fedDelta: 0, primaryState: 'scan' };
  }
  const cutState = fedAnchor
    ? applyBodyCompStateDelta(anchorState, -delta, 'cut')
    : { ...anchorState, displayState: 'cut', stateDelta: 0, comparableWeight: anchorState.weight };
  const fedState = fedAnchor
    ? { ...anchorState, displayState: 'fed', stateDelta: 0, comparableWeight: anchorState.weight }
    : applyBodyCompStateDelta(anchorState, delta, 'fed');
  const { latestGlycogenDay, currentGlycogenState } = currentFedStateDelta(days);
  return {
    cutState,
    fedState,
    fedDelta: delta,
    primaryState: fedAnchor ? 'fed' : 'cut',
    latestGlycogenDay,
    currentGlycogenState
  };
}

function addDaysToDate(dateStr, daysToAdd) {
  const date = new Date(`${dateStr}T12:00:00`);
  date.setDate(date.getDate() + daysToAdd);
  return date.toISOString().slice(0, 10);
}

function scenarioAlcoholCalories(drinkNightsPerWeekValue = 0, days = allDays) {
  const drinkCalories = baselineAnalyticsDays(getAnalyticsDays(days))
    .filter(day => day.drinks).map(day => estimateDrinkCalories(day.drinks));
  const caloriesPerNight = drinkCalories.length
    ? drinkCalories.reduce((sum, value) => sum + value, 0) / drinkCalories.length
    : estimateDrinkCalories('1 drink');
  const nightsPerWeek = Number.isFinite(drinkNightsPerWeekValue) ? Math.max(0, Math.min(7, drinkNightsPerWeekValue)) : 0;
  return {
    caloriesPerNight,
    nightsPerWeek,
    dailyAlcoholCalories: caloriesPerNight * nightsPerWeek / 7,
    sampleSize: drinkCalories.length,
    source: drinkCalories.length ? 'logged' : 'assumed_one_drink'
  };
}

// Use all available records through the picker end for maintenance and the
// rolling start, while keeping food and drink behavior specific to the range.
// Standalone simulations may supply records from a different data source.
function planningHistory(days) {
  const last = days.at(-1);
  return last && macroByDate[last.date] === last
    ? allDays.filter(day => day.date <= last.date) : days;
}

function scenarioEnergyBalance(foodCalories, drinkNightsPerWeekValue = 0, days = allDays) {
  const tdee = workingTDEEProfile(planningHistory(days)).maintenance;
  const alcohol = scenarioAlcoholCalories(drinkNightsPerWeekValue, days);
  const totalDailyIntake = foodCalories + alcohol.dailyAlcoholCalories;
  return { tdee, foodCalories, alcohol, totalDailyIntake, effectiveDeficit: tdee - totalDailyIntake };
}

// Keep the scenario starting weight on the same basis as Overview. The
// daily chart still shows individual readings, including the latest raw one.
function scenarioStartingPoint(days) {
  const latest = latestWeightPointForScenario(days);
  if (!latest || latest.measured || latest.date <= DXA_SCAN_DECEMBER.date) return latest;
  return bodyCompWeightAnchor(planningHistory(days)) || latest;
}

// What-if calculation
function calculateWhatIf(dailyCal, weeks, avgSleep, drinkNightsPerWeek = 0, days = allDays, sleep = sleepData) {
  const latestWeightPoint = scenarioStartingPoint(days);
  const currentWeight = latestWeightPoint?.weight ?? 162;
  const anchorDate = latestWeightPoint?.date || allDays[allDays.length - 1]?.date || YESTERDAY_ISO;
  const projectedDate = addDaysToDate(anchorDate, Math.round(weeks * 7));
  const creatineScaleDelta = creatineScaleDeltaFromAnchor(anchorDate, projectedDate);
  const energy = scenarioEnergyBalance(dailyCal, drinkNightsPerWeek, days);
  const { effectiveDeficit } = energy;
  const { drinkSleepPenalty } = historicalDrinkEffects(days, sleep);
  const totalDeficit = effectiveDeficit * weeks * 7;
  const tissueWeightChange = totalDeficit / 3500;
  const projectedWeight = currentWeight - tissueWeightChange + creatineScaleDelta;
  const scaleChange = currentWeight - projectedWeight;
  return {
    ...energy,
    currentWeight,
    projectedWeight: projectedWeight.toFixed(1),
    projectedWeightExact: projectedWeight,
    weightChange: scaleChange.toFixed(1),
    tissueWeightChange: tissueWeightChange.toFixed(1),
    creatineScaleDelta,
    projectedDate,
    totalDeficit,
    drinkSleepPenalty,
  };
}

function projectionOrigin(point, date) {
  return { date, scanDate: point.anchorDate, totalMass: point.weight, fatMass: point.fat, boneMass: point.bone, state: 'scan' };
}

function bodyFatGoalTimeline(currentWeight, currentDate, dailyTissueLoss, targetBfPct, days = allDays, weightOffset = 0, maxDays = 3650) {
  const unavailable = { achievable: false, alreadyThere: false, daysToTarget: null, projectedDate: null, projectedWeight: null, bodyComp: null };
  if (!Number.isFinite(currentWeight) || currentWeight <= 0 || !Number.isFinite(targetBfPct)
    || targetBfPct <= 0 || targetBfPct >= 100 || !Number.isFinite(weightOffset)
    || !Number.isFinite(Date.parse(`${currentDate}T12:00:00`))) return unavailable;
  const anchor = bodyCompAnchorForDate(currentDate);
  const shares = bodyCompModelSharesForAnchor(days, anchor, currentDate);
  const origin = anchor.date >= BUILD_BASELINE_DATE
    ? projectionOrigin(estimateBodyCompAtWeight(currentWeight, days, currentDate, anchor), currentDate) : anchor;
  const pointAt = day => {
    const date = addDaysToDate(currentDate, day);
    const weight = currentWeight + weightOffset - (day === 0 ? 0 : dailyTissueLoss * day)
      + creatineScaleDeltaFromAnchor(currentDate, date);
    return { date, weight, comp: bodyCompAtWeightForModel(weight, shares, creatineScaleAdjustmentForDate(date), origin) };
  };
  const result = (point, day) => ({ achievable: true, alreadyThere: day === 0, daysToTarget: day,
    projectedDate: point.date, projectedWeight: point.weight, bodyComp: point.comp });
  const current = pointAt(0);
  if (current.comp.bodyFatPct <= targetBfPct + 1e-10) return result(current, 0);
  if (!Number.isFinite(dailyTissueLoss) || dailyTissueLoss <= 0) return unavailable;
  // Evaluate the dated scale path, not a gap to a fully-loaded future weight.
  for (let day = 1; day <= maxDays; day++) {
    const point = pointAt(day);
    if (point.comp.bodyFatPct <= targetBfPct + 1e-10) return result(point, day);
  }
  return unavailable;
}

function creatineAdjustedWeightDays(days) {
  return days.map(day => Number.isFinite(day.weight) && day.weight > 0
    ? { ...day, weight: day.weight - creatineScaleAdjustmentForDate(day.date) } : day);
}

function scenarioTimeToBodyFatGoal(values, targetBfPct = 18, days = allDays, sleep = sleepData) {
  const scenario = calculateWhatIf(values.calories, 1, values.sleep, values.drinks, days, sleep);
  const currentWeight = scenario.currentWeight;
  const currentDate = latestWeightPointForScenario(days)?.date || YESTERDAY_ISO;
  const currentStates = scenarioProjectedBodyComp(currentWeight, days, currentDate);
  const currentState = currentStates.primaryState === 'fed' ? currentStates.fedState : currentStates.cutState;
  const dailyPace = scenario.effectiveDeficit / 3500;
  const timeline = bodyFatGoalTimeline(currentWeight, currentDate, dailyPace, targetBfPct, days);
  const targetWeights = bodyFatTargetWeightsFromCurrent(currentState, targetBfPct, days, timeline.projectedDate);
  const cutTargetWeight = targetWeights.cutStateTarget;
  const fedTargetWeight = targetWeights.fedStateTarget;
  const targetStates = timeline.achievable
    ? scenarioProjectedBodyComp(timeline.projectedWeight, days, timeline.projectedDate) : null;
  if (!Number.isFinite(cutTargetWeight) || !Number.isFinite(fedTargetWeight)) return null;
  return {
    ...timeline,
    targetBfPct,
    currentWeight,
    currentBfPct: currentState.bodyFatPct,
    currentFedBfPct: currentStates.fedState.bodyFatPct,
    cutTargetWeight,
    fedTargetWeight,
    weeksToTarget: timeline.daysToTarget == null ? null : +(timeline.daysToTarget / 7).toFixed(1),
    dailyPace,
    weeklyPace: dailyPace * 7,
    effectiveDeficit: scenario.effectiveDeficit,
    currentStates,
    targetStates
  };
}

function scenarioComparisonSnapshot(label, values, days = allDays, sleep = sleepData) {
  const projection = calculateWhatIf(values.calories, values.weeks, values.sleep, values.drinks, days, sleep);
  const currentDate = latestWeightPointForScenario(days)?.date || YESTERDAY_ISO;
  const projectedStates = scenarioProjectedBodyComp(projection.projectedWeightExact, days, projection.projectedDate);
  const currentStates = scenarioProjectedBodyComp(projection.currentWeight, days, currentDate);
  return {
    label,
    values,
    projection,
    cutState: projectedStates.cutState,
    fedState: projectedStates.fedState,
    fedDelta: projectedStates.fedDelta,
    scaleChange: parseFloat(projection.weightChange),
    fatChange: +(currentStates.cutState.fat - projectedStates.cutState.fat).toFixed(1),
    leanChange: +(projectedStates.cutState.lean - currentStates.cutState.lean).toFixed(1)
  };
}

function scenarioForecastEnvelope(values, days = allDays, sleep = sleepData) {
  const weeks = Math.max(1, values.weeks);
  const latestWeightPoint = scenarioStartingPoint(days);
  const currentWeight = latestWeightPoint?.weight ?? 162;
  const anchorDate = latestWeightPoint?.date || allDays[allDays.length - 1]?.date || YESTERDAY_ISO;
  const anchor = bodyCompAnchorForDate(anchorDate);
  const primaryState = anchor.state || 'cut';
  const tdeeProfile = workingTDEEProfile(planningHistory(days));
  const energy = scenarioEnergyBalance(values.calories, values.drinks, days);
  const effectiveDeficitMid = energy.effectiveDeficit;
  const lowTdee = Number.isFinite(tdeeProfile.rangeLow) ? tdeeProfile.rangeLow : (tdeeProfile.maintenance - 150);
  const highTdee = Number.isFinite(tdeeProfile.rangeHigh) ? tdeeProfile.rangeHigh : (tdeeProfile.maintenance + 150);
  const effectiveDeficitLow = lowTdee - energy.totalDailyIntake;
  const effectiveDeficitHigh = highTdee - energy.totalDailyIntake;
  const sampleFedDelta = scenarioProjectedBodyComp(currentWeight, days, anchorDate).fedDelta;
  const scaleState = empiricalScaleState();
  const latestScaleOffset = primaryState !== 'scan' && scaleState?.usableForBodyComp
    && scaleState.current?.date === anchorDate
    && Number.isFinite(scaleState.current?.offsetAboveCut)
      ? scaleState.current.offsetAboveCut
      : (primaryState === 'fed' ? sampleFedDelta : 0);
  const reboundFactor = sampleFedDelta > 0 ? clamp01((520 - effectiveDeficitMid) / 520) : 0;
  const reboundSeries = Array.from({ length: weeks + 1 }, (_, week) => {
    const day = week * 7;
    const date = addDaysToDate(anchorDate, day);
    const fullFedGap = bodyCompFedDelta(anchor);
    const targetOffset = fullFedGap * reboundFactor;
    return +(targetOffset + ((latestScaleOffset - targetOffset) * Math.exp(-(day / 5.5)))).toFixed(2);
  });
  const cutMid = Array.from({ length: weeks + 1 }, (_, week) => {
    const date = addDaysToDate(anchorDate, week * 7);
    return +(currentWeight - ((effectiveDeficitMid * 7 * week) / 3500) + creatineScaleDeltaFromAnchor(anchorDate, date)).toFixed(2);
  });
  const cutLow = Array.from({ length: weeks + 1 }, (_, week) => {
    const date = addDaysToDate(anchorDate, week * 7);
    return +(currentWeight - ((effectiveDeficitHigh * 7 * week) / 3500) + creatineScaleDeltaFromAnchor(anchorDate, date)).toFixed(2);
  });
  const cutHigh = Array.from({ length: weeks + 1 }, (_, week) => {
    const date = addDaysToDate(anchorDate, week * 7);
    return +(currentWeight - ((effectiveDeficitLow * 7 * week) / 3500) + creatineScaleDeltaFromAnchor(anchorDate, date)).toFixed(2);
  });
  const stateComparable = cutMid.map((weight, idx) => +(weight + (primaryState === 'fed' ? -reboundSeries[idx] : reboundSeries[idx])).toFixed(2));
  return {
    cutMid,
    cutLow,
    cutHigh,
    fedComparable: primaryState === 'fed' ? cutMid : stateComparable,
    stateComparable,
    primaryState,
    comparableLabel: primaryState === 'fed' ? 'Cut-state equivalent' : 'Fed-state comparable',
    reboundSeries,
    tdeeProfile,
    effectiveDeficitMid,
    effectiveDeficitLow,
    effectiveDeficitHigh,
    fedDelta: sampleFedDelta,
    reboundFactor
  };
}

function scenarioForecastSeries(label, values, days, sleep) {
  const projection = calculateWhatIf(values.calories, values.weeks, values.sleep, values.drinks, days, sleep);
  const weeks = Math.max(1, values.weeks);
  const anchorDate = latestWeightPointForScenario(days)?.date || allDays[allDays.length - 1]?.date || DXA_SCAN.date;
  const dates = Array.from({ length: weeks + 1 }, (_, week) => addDaysToDate(anchorDate, week * 7));
  const weights = Array.from({ length: weeks + 1 }, (_, week) => {
    const projected = projection.currentWeight - ((projection.effectiveDeficit * 7 * week) / 3500) + creatineScaleDeltaFromAnchor(anchorDate, dates[week]);
    return projected;
  });
  const bodyComp = weights.map((weight, index) => {
    const states = scenarioProjectedBodyComp(weight, days, dates[index]);
    return states.primaryState === 'fed' ? states.fedState : states.cutState;
  });
  return {
    label,
    values,
    projection,
    dates,
    bodyComp,
    data: weights.map(weight => weightValue(weight)),
    envelope: scenarioForecastEnvelope(values, days, sleep)
  };
}

// Weekly report
// The selection limits the review itself. Its comparison can precede the picker.
function weeklyReviewPeriods(days) {
  const lastDays = days.slice(-7);
  const prior = lastDays.length === 7
    ? allDays.filter(day => day.date < lastDays[0].date && matchesDayEvent(day)).slice(-7)
    : [];
  const prevWeek = prior.length === 7 ? prior : [];
  // Keep wake dates inside each block, even when a night is missing.
  const nights = block => block.length ? getSleepForDays(allDays.filter(day =>
    day.date >= block[0].date && day.date <= block.at(-1).date
  )).slice(-7) : [];
  return { lastDays, prevWeek, lastSleep: nights(lastDays), prevSleep: nights(prevWeek) };
}

// The week being scored should never set its own maintenance threshold.
function intakeMaintenanceComparison(days) {
  const end = days.at(-1)?.date;
  const model = window.dashboardData.bayesian;
  if (!end || !model) return null;
  const usable = point => point?.date && point.date <= end && Number.isFinite(point.mean) && point.mean > 0;
  const rolling = model.tdeeTimeline?.findLast(point => usable(point) && point.nObs >= 5);
  const current = model.currentTDEE;
  const useCurrent = usable(current) && (!rolling || current.date >= rolling.date);
  const estimate = useCurrent ? current : rolling;
  if (!estimate) return null;
  return {
    date: estimate.date,
    source: useCurrent ? 'Bayesian' : 'Rolling Bayesian',
    maintenance: estimate.mean,
    count: days.filter(day => effectiveCalories(day) <= estimate.mean).length
  };
}

function generateWeeklyReport() {
  const { lastDays, lastSleep, prevWeek, prevSleep } = weeklyReviewPeriods(getFilteredDays());
  if (!lastDays.length) {
    return {
      text: 'No data in the selected range.',
      avgCal: 0,
      avgPro: 0,
      liftCount: 0,
      drinkCount: 0,
      avgSleepPerf: 0,
      hiProDays: 0,
      lastDays: [],
      lastSleep: [],
      prevWeek: [],
      prevSleep: [],
      currentSummary: null,
      previousSummary: null,
      avgSleepHrs: null,
      rangeStr: '',
      weightChange: null,
      prevWeightChange: null
    };
  }
  const currentSummary = summarizeRange(lastDays, lastSleep);
  const previousSummary = prevWeek.length ? summarizeRange(prevWeek, prevSleep) : null;
  const avgCal = currentSummary.avgCalories;
  const avgPro = Math.round(currentSummary.avgProtein);
  const { liftCount, drinkNights: drinkCount } = currentSummary;
  const avgSleepPerf = currentSummary.avgSleepPerf == null ? null : Math.round(currentSummary.avgSleepPerf);
  const avgSleepHrs = currentSummary.avgSleepHours == null ? null : +currentSummary.avgSleepHours.toFixed(1);
  const sleepText = avgSleepPerf != null && avgSleepHrs != null
    ? `Sleep averaged ${avgSleepHrs}h with ${avgSleepPerf}% performance.` : 'No sleep data available.';
  const calDelta = avgCal != null && previousSummary?.avgCalories != null
    ? avgCal - previousSummary.avgCalories : null;
  const comparison = calDelta == null ? 'no complete comparison available'
    : `${calDelta > 0 ? '↑' : calDelta < 0 ? '↓' : '→'}${energyLabel(Math.abs(calDelta))} vs prior 7 logged days`;

  const startDate = new Date(lastDays[0].date + 'T12:00:00');
  const endDate = new Date(lastDays[lastDays.length-1].date + 'T12:00:00');
  const rangeStr = `${startDate.toLocaleDateString('en-US',{month:'short',day:'numeric'})} – ${endDate.toLocaleDateString('en-US',{month:'short',day:'numeric'})}`;

  const hiProDays = lastDays.filter(hitProteinFloor).length;
  const proteinFloorLabel = proteinGoalRangeLabel(lastDays);
  const score = currentSummary.calorieScore;
  const targets = lastDays.at(-1).date >= MAINTENANCE_START && score.total
    ? ` You hit ${score.count}/${score.total} daily calorie targets. Maintenance and Build days include drinks.` : '';
  const text = `${rangeStr} · Food averaged ${energyLabel(avgCal)}/day (${comparison}).${targets} You met your protein floor (${proteinFloorLabel}) on ${hiProDays}/${lastDays.length} days, lifted ${liftCount} time${liftCount === 1 ? '' : 's'} and drank on ${drinkCount} night${drinkCount === 1 ? '' : 's'}. ${sleepText}`;

  return {
    text,
    avgCal,
    avgPro,
    liftCount,
    drinkCount,
    avgSleepPerf,
    hiProDays,
    lastDays,
    lastSleep,
    prevWeek,
    prevSleep,
    currentSummary,
    previousSummary,
    avgSleepHrs,
    rangeStr,
    weightChange: currentSummary.weightChange,
    prevWeightChange: previousSummary?.weightChange ?? null
  };
}

function generateWeeklyMarkdown(r = generateWeeklyReport()) {
  if (!r.lastDays.length) return 'No data in the selected range.';
  const current = r.currentSummary;
  const previous = r.previousSummary;
  const wc = r.weightChange;
  const lines = [
    `# Weekly Review — ${r.rangeStr}`,
    '',
    `## Overview`,
    r.text,
    '',
    `## Key Metrics`,
    `- Average Food Intake: ${energyLabel(r.avgCal)}`,
    `- Protein Floor: ${r.hiProDays}/${r.lastDays.length} days`,
    `- Lift Sessions: ${r.liftCount}x`,
    `- Drink Nights: ${r.drinkCount}`,
    r.avgSleepPerf != null && r.avgSleepHrs != null ? `- Sleep: ${r.avgSleepPerf}% perf / ${r.avgSleepHrs}h avg` : '- Sleep: No data',
    wc != null ? `- Weight Change: ${wc > 0 ? '+' : ''}${weightLabel(wc, 1)} (first to last weigh-in)` : '',
    '',
    `## Comparison vs Prior Week`,
    current && previous ? [
      `- Calories: ${energyLabel(current.avgCalories)} vs ${energyLabel(previous.avgCalories)}`,
      `- Protein Hit Rate: ${Math.round(current.proteinHitRate)}% vs ${Math.round(previous.proteinHitRate)}%`,
      current.avgSleepPerf != null && previous.avgSleepPerf != null ? `- Sleep Perf: ${Math.round(current.avgSleepPerf)}% vs ${Math.round(previous.avgSleepPerf)}%` : '',
    ].filter(Boolean).join('\n') : 'Not enough data for comparison.',
    '',
    `## Day-by-Day`,
    ...r.lastDays.map(d => {
      const s = sleepByDate[d.date];
      return `- **${d.date}**: ${energyLabel(d.calories)} · ${d.protein}g pro · ${d.lifting === 'Y' ? 'Lifted' : 'Rest'}${d.drinks ? ' · 🍹 ' + d.drinks : ''}${d.weight ? ' · ' + weightLabel(d.weight) : ''}${s ? ' · ' + s.perf + '% sleep' : ''}`;
    }),
    ''
  ];
  return lines.filter(l => l !== undefined).join('\n');
}

// Date range state
let rangeStartIdx = 0;
let rangeEndIdx = defaultRangeEndIndex();
const RANGE_PRESET_VALUES = new Set(['7', '14', '28', '90', 'month', 'ytd']);
let activeRangePreset = RANGE_PRESET_VALUES.has(persistedState.rangePreset) ? persistedState.rangePreset : null;
let compareMode = persistedState.compareMode || 'equal_span';
let eventFilter = persistedState.eventFilter || 'all';
let activeTab = persistedState.activeTab || 'overview';
let scenarioPreset = 'current';
let scenarioPlannerMode = 'horizon';
let scenarioFormInitialized = false;
let suppressEventFilter = false;

const TAB_CHROME = {
  overview: {
    title: 'Overview',
    summary: 'Start here for the fastest read on trend, forecast, and the current range.',
    jumps: [
      { label: 'Hero', selector: '.hero-stage[data-tab-section="overview"]' },
      { label: 'Summary', selector: '#overviewSummarySection' },
      { label: 'Latest Week', selector: '#weeklyReportShell' }
    ]
  },
  progress: {
    title: 'Progress',
    summary: 'Outcome-first view: scale trend, body composition, and monthly progress signals.',
    jumps: [
      { label: 'Heatmap', selector: '#progressHeatmapSection' },
      { label: 'Accuracy', selector: '#forecastAccuracy' },
      { label: 'Weight', selector: '#weightChart' },
      { label: 'Body Comp', selector: '#bodyCompChart' }
    ]
  },
  nutrition: {
    title: 'Nutrition & Behavior',
    summary: 'See how intake, training and food patterns line up with your goals for each phase.',
    jumps: [
      { label: 'Calories', selector: '#caloriesChart' },
      { label: 'Deficit', selector: '#waterfallChart' },
      { label: 'Food', selector: '#nutritionFoodSection' }
    ]
  },
  sleep: {
    title: 'Sleep & Recovery',
    summary: 'This tab isolates the previous-night behaviors and next-day effects driving recovery.',
    jumps: [
      { label: 'Core Sleep', selector: '#sleepCoreSection' },
      { label: 'Insights', selector: '#sleepInsightSection' },
      { label: 'Overlay', selector: '#sleepAnnotatedChart' }
    ]
  },
  explore: {
    title: 'Explore',
    summary: 'Diagnostic tools live here: correlations, decomposition, data quality, and scenario planning.',
    jumps: [
      { label: 'Correlations', selector: '#exploreCorrSection' },
      { label: 'Trend', selector: '#exploreTrendSection' },
      { label: 'Food', selector: '#exploreFoodSection' },
      { label: 'Audit', selector: '#exploreAuditSection' },
      { label: 'Scenario', selector: '#exploreScenarioSection' },
      { label: 'This Week', selector: '#personalPlanningSection' },
      { label: 'Successful Weeks', selector: '#successfulWeeksSection' }
    ]
  }
};

function getRangeState() {
  const startEl = document.getElementById('rangeStart');
  const endEl = document.getElementById('rangeEnd');
  const start = Math.min(parseInt(startEl?.value ?? rangeStartIdx), parseInt(endEl?.value ?? rangeEndIdx));
  const end = Math.max(parseInt(startEl?.value ?? rangeStartIdx), parseInt(endEl?.value ?? rangeEndIdx));
  rangeStartIdx = start;
  rangeEndIdx = end;
  return { start, end };
}

function isDateInRange(dateStr) {
  const idx = allDates.indexOf(dateStr);
  if (idx < 0) return false;
  const { start, end } = getRangeState();
  return idx >= start && idx <= end;
}

function isWeekendDate(dateStr) {
  const weekday = new Date(dateStr + 'T12:00:00').getDay();
  return weekday === 0 || weekday === 6;
}

function filterLabel() {
  return ({
    all: 'all days',
    lift_days: 'lift days',
    alcohol: 'alcohol-affected days',
    weekends: 'weekends',
    clean_days: 'clean days',
    vacation: 'vacation-tagged days'
  })[eventFilter] || 'all days';
}

function compareModeLabel() {
  return ({
    equal_span: 'the previous equal-length span',
    prior_7: 'the previous 7 days',
    prior_28: 'the previous 28 days',
    prior_month: 'the previous month with the same day-count'
  })[compareMode] || 'the previous equal-length span';
}

function matchesDayEvent(day) {
  if (suppressEventFilter) return true;
  switch (eventFilter) {
    case 'lift_days': return day.lifting === 'Y';
    case 'alcohol': return !!day.drinks;
    case 'weekends': return isWeekendDate(day.date);
    case 'clean_days': return !day.drinks;
    case 'vacation': return isVacationDay(day);
    default: return true;
  }
}

function matchesSleepEvent(day) {
  if (suppressEventFilter) return true;
  switch (eventFilter) {
    case 'lift_days': return liftDates.has(day.date);
    case 'alcohol': return drinkDates.has(prevDay(day.date));
    case 'weekends': return isWeekendDate(day.date);
    case 'clean_days': return !drinkDates.has(prevDay(day.date));
    case 'vacation': return isVacationDate(day.date);
    default: return true;
  }
}

function getRangeDays() {
  const { start, end } = getRangeState();
  return allDays.slice(start, end + 1);
}

function getFilteredDays() {
  return getRangeDays().filter(matchesDayEvent);
}

function getFilteredSleep() {
  const dateSet = new Set(getRangeDays().map(d => d.date));
  return sleepData.filter(d => dateSet.has(d.date) && matchesSleepEvent(d));
}

function currentRangeLabel() {
  const days = getRangeDays();
  if (!days.length) return 'No range selected';
  const first = new Date(days[0].date + 'T12:00:00');
  const last = new Date(days[days.length - 1].date + 'T12:00:00');
  return `${first.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${last.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

function daysLeftInYearLabel() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const nextYear = new Date(now.getFullYear() + 1, 0, 1);
  const daysLeft = Math.max(0, Math.round((nextYear - today) / 86400000) - 1);
  return `${daysLeft} day${daysLeft === 1 ? '' : 's'} left in ${now.getFullYear()}`;
}

function formatShortDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function labelForDays(days) {
  if (!days.length) return 'No data';
  return `${formatShortDate(days[0].date)} - ${formatShortDate(days[days.length - 1].date)}`;
}

function getComparisonCurrentBaseDays() {
  const rangeDays = getRangeDays();
  if (!rangeDays.length) return [];
  if (compareMode === 'prior_7') return rangeDays.slice(-7);
  if (compareMode === 'prior_28') return rangeDays.slice(-28);
  if (compareMode === 'prior_month') {
    const endDate = new Date(rangeDays[rangeDays.length - 1].date + 'T12:00:00');
    return rangeDays.filter(d => {
      const dt = new Date(d.date + 'T12:00:00');
      return dt.getFullYear() === endDate.getFullYear() && dt.getMonth() === endDate.getMonth() && dt <= endDate;
    });
  }
  return rangeDays;
}

function getComparisonCurrentDays() {
  return getComparisonCurrentBaseDays().filter(matchesDayEvent);
}

function getPreviousPeriodBaseDays() {
  const currentBaseDays = getComparisonCurrentBaseDays();
  if (!currentBaseDays.length) return [];
  const currentStartIdx = allDates.indexOf(currentBaseDays[0].date);
  const currentLen = currentBaseDays.length;
  if (compareMode === 'prior_month') {
    const currentEnd = new Date(currentBaseDays[currentBaseDays.length - 1].date + 'T12:00:00');
    const prevMonthStart = new Date(currentEnd.getFullYear(), currentEnd.getMonth() - 1, 1, 12);
    const prevMonthEnd = new Date(prevMonthStart);
    prevMonthEnd.setDate(prevMonthEnd.getDate() + currentLen - 1);
    return allDays.filter(d => {
      const dt = new Date(d.date + 'T12:00:00');
      return dt >= prevMonthStart && dt <= prevMonthEnd;
    });
  }
  return allDays.slice(Math.max(0, currentStartIdx - currentLen), currentStartIdx);
}

function getPreviousPeriodDays() {
  return getPreviousPeriodBaseDays().filter(matchesDayEvent);
}

function getSleepForDays(days) {
  const dateSet = new Set(days.map(d => d.date));
  return sleepData.filter(d => dateSet.has(d.date) && matchesSleepEvent(d));
}

function getSleepForDaysUnfiltered(days) {
  const dateSet = new Set(days.map(d => d.date));
  return sleepData.filter(d => dateSet.has(d.date));
}

function pct(part, total) {
  return total ? (part / total) * 100 : 0;
}

function bedtimeGoalHour() {
  const m = goals.bedtime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return 0.5;
  let hour = parseInt(m[1], 10) % 12;
  const minute = parseInt(m[2], 10) / 60;
  if (m[3].toUpperCase() === 'PM') hour += 12;
  return hour >= 12 ? hour - 24 + minute : hour + minute;
}

function normalizedBedtimeHour(sleepDay) {
  return sleepDay.bedtime_hour > 12 ? sleepDay.bedtime_hour - 24 : sleepDay.bedtime_hour;
}

function topFoodsForDays(days, limit = 3) {
  return foodFrequency(days).slice(0, limit).map(([name, count]) => `${name} (${count})`);
}

function currentStreak(items, predicate) {
  let streak = 0;
  for (let i = items.length - 1; i >= 0; i--) {
    if (!predicate(items[i])) break;
    streak++;
  }
  return streak;
}

function bestStreak(items, predicate) {
  let best = 0;
  let current = 0;
  items.forEach(item => {
    if (predicate(item)) {
      current++;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  });
  return best;
}

function latestWeighInDelta(days) {
  const weightDays = days.filter(d => d.weight);
  if (weightDays.length < 2) return null;
  const latest = weightDays[weightDays.length - 1];
  const prior = weightDays[weightDays.length - 2];
  return { latest, prior, delta: latest.weight - prior.weight };
}

// Score on the date of the log. The Overview preview never changes a phase.
function dayCalorieScore(day) {
  if (!day || !Number.isFinite(day.calories) || day.calories <= 0) return null;
  const phase = phaseOn(day.date);
  const includesDrinks = phase !== 'cut';
  const target = includesDrinks ? phaseCalorieBand(day.date).target : goals.calories;
  if (!Number.isFinite(target)) return null;
  const intake = includesDrinks ? effectiveCalories(day) : day.calories;
  const delta = intake - target;
  const above = delta > (includesDrinks ? BUILD_TOLERANCE : 0);
  const below = includesDrinks && delta < -BUILD_TOLERANCE;
  return { phase, includesDrinks, target, intake, delta, above, below, hit: !above && !below };
}

function calorieAdherence(days) {
  const scores = days.map(dayCalorieScore).filter(Boolean);
  const count = scores.filter(s => s.hit).length;
  return { count, total: scores.length, rate: scores.length ? Math.round(100 * count / scores.length) : null };
}

function overallOnTrack(day) {
  const score = dayCalorieScore(day);
  return !!score?.hit && hitProteinFloor(day) && (score.includesDrinks || !day.drinks);
}

function compareDelta(current, previous, betterDirection = 'up', formatter = v => v.toString(), suffix = '') {
  if (current == null) return { text: '—', cls: 'neutral', detail: 'No current data', available: false };
  if (previous == null || Number.isNaN(previous)) return { text: '—', cls: 'neutral', detail: 'No prior period available', available: false };
  const delta = current - previous;
  const better = delta === 0 ? null : ((betterDirection === 'up' && delta > 0) || (betterDirection === 'down' && delta < 0));
  return {
    text: `${delta > 0 ? '+' : ''}${formatter(delta)}${suffix}`,
    cls: delta === 0 ? 'neutral' : (better ? 'good' : 'bad'),
    detail: `${formatter(current)} vs ${formatter(previous)}`,
    available: true
  };
}

function summarizeRange(days, sleep) {
  const weightDays = days.filter(d => d.weight);
  const lastWeight = weightDays.length ? weightDays[weightDays.length - 1].weight : null;
  const firstWeight = weightDays.length ? weightDays[0].weight : null;
  const avgCalories = avgOrNull(days, 'calories');
  const avgAdjustedCalories = avgEffectiveCalories(days);
  const avgProtein = avgOrNull(days, 'protein');
  const avgSleepPerf = avgOrNull(sleep, 'perf');
  const avgSleepHours = avgOrNull(sleep, 'hours');
  const proteinHits = days.filter(hitProteinFloor).length;
  const calorieScore = calorieAdherence(days);
  const sleepHits = sleep.filter(d => d.perf >= goals.sleepPerf).length;
  const bedtimeHits = sleep.filter(d => normalizedBedtimeHour(d) <= bedtimeGoalHour()).length;
  const drinkNights = days.filter(d => d.drinks).length;
  const lifts = days.filter(d => d.lifting === 'Y').length;
  const weekends = days.filter(d => {
    const weekday = new Date(d.date + 'T12:00:00').getDay();
    return weekday === 0 || weekday === 6;
  });
  const weekdays = days.filter(d => {
    const weekday = new Date(d.date + 'T12:00:00').getDay();
    return weekday > 0 && weekday < 6;
  });
  const avgWeekendSleep = avgOrNull(getSleepForDays(weekends), 'perf');
  const avgWeekdaySleep = avgOrNull(getSleepForDays(weekdays), 'perf');
  return {
    daysCount: days.length,
    sleepCount: sleep.length,
    firstWeight,
    lastWeight,
    weightChange: weightDays.length >= 2 ? lastWeight - firstWeight : null,
    avgCalories,
    avgAdjustedCalories,
    avgProtein,
    avgSleepPerf,
    avgSleepHours,
    proteinHitRate: pct(proteinHits, days.length),
    calorieHitRate: calorieScore.rate, calorieScore,
    sleepHitRate: pct(sleepHits, sleep.length),
    bedtimeHitRate: pct(bedtimeHits, sleep.length),
    drinkNights,
    liftCount: lifts,
    cleanRate: pct(days.length - drinkNights, days.length),
    avgWeekendSleep,
    avgWeekdaySleep,
    topFoods: topFoodsForDays(days)
  };
}

function actualWeightLoss(days) {
  const weightDays = days.filter(d => d.weight);
  if (weightDays.length < 2) return null;
  return weightDays[0].weight - weightDays[weightDays.length - 1].weight;
}

function projectionConfidence(level) {
  if (level >= 0.75) return { label: 'High confidence', cls: 'high' };
  if (level >= 0.45) return { label: 'Medium confidence', cls: 'medium' };
  return { label: 'Low confidence', cls: 'low' };
}

function projectionFreshness() {
  const latestMacro = allDays[allDays.length - 1]?.date || null;
  const latestSleep = sleepData[sleepData.length - 1]?.date || null;
  const latestWeight = [...allDays].reverse().find(d => d.weight)?.date || null;
  return { latestMacro, latestSleep, latestWeight };
}

function energyBalanceSummary(days, tdee = null) {
  const profile = Number.isFinite(tdee) ? null : historicalTDEEProfile(days);
  const activeTdee = Number.isFinite(tdee) ? tdee : profile?.maintenance;
  if (!days.length || !Number.isFinite(activeTdee)) return null;
  let totalIntake = 0;
  const daily = days.map((day, index) => {
    const totalCalories = effectiveCalories(day);
    totalIntake += totalCalories;
    return {
      date: day.date, totalCalories, delta: activeTdee - totalCalories,
      cum: activeTdee * (index + 1) - totalIntake
    };
  });
  const totalMaintenance = activeTdee * days.length;
  const totalDeficit = daily.at(-1).cum;
  return {
    daily,
    totalIntake,
    totalMaintenance,
    totalDeficit,
    avgDailyDeficit: totalDeficit / Math.max(days.length, 1),
    weeklyPace: (totalDeficit / Math.max(days.length, 1)) * 7,
    fatEquivalent: totalDeficit / 3500,
    maintenance: activeTdee,
    rangeLow: profile?.rangeLow,
    rangeHigh: profile?.rangeHigh,
    tdeeSource: Number.isFinite(tdee) ? 'override' : profile?.source
  };
}

function adjustedNetLabel(balance) {
  if (!balance) return '—';
  const rounded = Math.round(balance.avgDailyDeficit);
  if (rounded === 0) return '0 kcal/day';
  return `${energyLabel(Math.abs(rounded))} ${rounded > 0 ? 'deficit' : 'surplus'}/day`;
}

function adjustedNetDirection(balance) {
  if (!balance) return 'neutral';
  const daily = balance.avgDailyDeficit;
  if (Math.abs(daily) < 50) return 'neutral';
  return daily > 0 ? 'deficit' : 'surplus';
}

function expectedWeightLoss(days) {
  return energyBalanceSummary(days)?.fatEquivalent ?? null;
}

function expectedWeightBandSeries(days, dateKeys = null, horizonDays = 30) {
  const weightDays = days.filter(d => d.weight);
  if (weightDays.length < 2) return null;
  const latestWeightDate = weightDays[weightDays.length - 1].date;
  const startFloorDate = (() => {
    const d = new Date(`${latestWeightDate}T12:00:00`);
    d.setDate(d.getDate() - Math.max(7, horizonDays - 1));
    return d.toISOString().slice(0, 10);
  })();
  const recentDays = days.filter(d => d.date >= startFloorDate && d.date <= latestWeightDate);
  const profile = workingTDEEProfile(recentDays.length >= 14 ? recentDays : days);
  if (!profile || !Number.isFinite(profile.rangeLow) || !Number.isFinite(profile.rangeHigh)) return null;
  const keys = dateKeys?.length ? dateKeys : chartDateKeysFor(weightDays.map(d => d.date));
  const rolling = rollingAvg(weightDays.map(d => d.weight), 7);
  let anchorIndex = weightDays.findIndex((d, index) => d.date >= startFloorDate && rolling[index] != null);
  if (anchorIndex < 0) anchorIndex = weightDays.findIndex(d => d.date >= startFloorDate);
  if (anchorIndex < 0) anchorIndex = Math.max(0, weightDays.length - 1);
  const startWeight = rolling[anchorIndex] ?? weightDays[anchorIndex].weight;
  const startDate = weightDays[anchorIndex].date;
  const macroByRangeDate = Object.fromEntries(days.map(d => [d.date, d]));
  const recentProjection = observedWeightProjection(recentDays.length >= 7 ? recentDays : days, 0);
  const noisePadding = 1.25 + Math.min(0.85, Math.max(0, recentProjection?.residualStdDev || 0) * 0.45);
  const lanePadding = +(Math.max(1.45, Math.min(2.25, noisePadding)).toFixed(1));
  let cumulativeDeficit = 0;
  const low = [];
  const high = [];
  const mid = [];
  const byDate = {};

  keys.forEach(date => {
    if (date < startDate) {
      low.push(null);
      high.push(null);
      mid.push(null);
      return;
    }
    if (date > startDate) {
      const priorDay = macroByRangeDate[prevDay(date)];
      if (priorDay) cumulativeDeficit += profile.maintenance - effectiveCalories(priorDay);
    }
    const expectedMid = startWeight - (cumulativeDeficit / 3500);
    const expectedLow = expectedMid - lanePadding;
    const expectedHigh = expectedMid + lanePadding;
    const point = {
      date,
      low: +expectedLow.toFixed(2),
      high: +expectedHigh.toFixed(2),
      mid: +expectedMid.toFixed(2)
    };
    byDate[date] = point;
    low.push(weightValue(point.low));
    high.push(weightValue(point.high));
    mid.push(weightValue(point.mid));
  });

  const latestDate = weightDays[weightDays.length - 1].date;
  const latest = byDate[latestDate] || null;
  return {
    profile,
    lanePadding,
    horizonDays,
    startDate,
    startWeight,
    low,
    high,
    mid,
    byDate,
    latest,
    latestDate
  };
}

function weightTrendReality(days) {
  const expectedLoss = expectedWeightLoss(days);
  const projection = observedWeightProjection(days, 0);
  const actualLoss = projection ? (projection.startTrendWeight - projection.latestTrendWeight) : actualWeightLoss(days);
  const gap = expectedLoss != null && actualLoss != null ? actualLoss - expectedLoss : null;
  const efficiency = expectedLoss && actualLoss != null ? (actualLoss / expectedLoss) * 100 : null;
  return {
    expectedLoss,
    actualLoss,
    gap,
    efficiency,
    observedTrend: projection
  };
}

function recentContiguousBaselineDays(days, maxCalendarDays = 28, endDate = null) {
  const eligible = baselineAnalyticsDays(getAnalyticsDays(days))
    .filter(day => day?.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!eligible.length) return [];

  const byDate = new Map(eligible.map(day => [day.date, day]));
  const contextDays = [];
  let cursor = endDate || eligible[eligible.length - 1].date;
  for (let offset = 0; offset < Math.max(1, maxCalendarDays); offset += 1) {
    const day = byDate.get(cursor);
    if (!day) break;
    contextDays.unshift(day);
    cursor = prevDay(cursor);
  }
  return contextDays;
}

function recentScaleContext(days, maxCalendarDays = 28, maintenanceOverride = null) {
  const eligible = baselineAnalyticsDays(getAnalyticsDays(days))
    .filter(day => day?.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latestWeightDay = [...eligible].reverse().find(day => Number.isFinite(day.weight));
  if (!latestWeightDay) return null;
  const contextDays = recentContiguousBaselineDays(eligible, maxCalendarDays, latestWeightDay.date);

  const weightDays = contextDays.filter(day => Number.isFinite(day.weight));
  if (contextDays.length < 2 || weightDays.length < 2) return null;
  const firstWeightDate = weightDays[0].date;
  const lastWeightDate = weightDays[weightDays.length - 1].date;
  const comparisonDays = contextDays.filter(day => day.date >= firstWeightDate && day.date <= lastWeightDate);
  // A morning weigh-in can only reflect intake through the preceding day.
  const intakeDays = comparisonDays.filter(day => day.date < lastWeightDate);
  if (!intakeDays.length) return null;

  const profile = Number.isFinite(maintenanceOverride)
    ? { maintenance: maintenanceOverride, source: 'override' }
    : workingTDEEProfile(comparisonDays);
  if (!Number.isFinite(profile?.maintenance)) return null;
  const projection = observedWeightProjection(comparisonDays, 0);
  if (!projection) return null;

  const expectedLoss = intakeDays.reduce(
    (sum, day) => sum + (profile.maintenance - effectiveCalories(day)),
    0
  ) / 3500;
  const actualLoss = projection.startTrendWeight - projection.latestTrendWeight;
  const spanDays = Math.max(1, Math.round(
    (new Date(`${lastWeightDate}T12:00:00`) - new Date(`${firstWeightDate}T12:00:00`)) / 86400000
  ));
  return {
    expectedLoss,
    actualLoss,
    gap: actualLoss - expectedLoss,
    startDate: firstWeightDate,
    endDate: lastWeightDate,
    spanDays,
    intakeDays: intakeDays.length,
    maintenance: profile.maintenance,
    tdeeSource: profile.source,
    observedTrend: projection,
    comparisonDays
  };
}

function formatSignedWeight(v, digits = 1) {
  if (v == null || Number.isNaN(v)) return '—';
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${weightLabel(Math.abs(v), digits)}`;
}

function formatSignedPct(v, digits = 0) {
  if (v == null || Number.isNaN(v)) return '—';
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}%`;
}

function trendDecomposition(days) {
  const weightDays = days.filter(d => d.weight);
  if (weightDays.length < 2) return null;
  const observedTrend = observedWeightProjection(days, 0);
  const scaleLoss = observedTrend ? (observedTrend.startTrendWeight - observedTrend.latestTrendWeight) : (weightDays[0].weight - weightDays[weightDays.length - 1].weight);
  const expectedLoss = expectedWeightLoss(days);
  const compPoints = bodyCompEstimate(days).filter(p => !p.measured);
  const firstComp = compPoints[0] || null;
  const lastComp = compPoints[compPoints.length - 1] || null;
  const fatLoss = firstComp && lastComp ? firstComp.fat - lastComp.fat : null;
  const leanLoss = firstComp && lastComp ? firstComp.lean - lastComp.lean : null;
  const nonFatShift = scaleLoss != null && fatLoss != null ? scaleLoss - fatLoss : null;
  const residual = nonFatShift != null && leanLoss != null ? nonFatShift - leanLoss : null;
  const modelGap = scaleLoss != null && expectedLoss != null ? scaleLoss - expectedLoss : null;
  return {
    scaleLoss,
    expectedLoss,
    fatLoss,
    leanLoss,
    nonFatShift,
    residual,
    modelGap,
    weightSpan: weightDays.length,
    daySpan: Math.max(1, Math.round((new Date(weightDays[weightDays.length - 1].date + 'T12:00:00') - new Date(weightDays[0].date + 'T12:00:00')) / 86400000)),
    observedTrend
  };
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function softmaxFromLogScores(scoreMap) {
  const entries = Object.entries(scoreMap);
  const maxLog = Math.max(...entries.map(([, score]) => score));
  const shifted = entries.map(([key, score]) => [key, Math.exp(score - maxLog)]);
  const total = shifted.reduce((sum, [, value]) => sum + value, 0) || 1;
  return Object.fromEntries(shifted.map(([key, value]) => [key, value / total]));
}

function entropyConfidence(probabilities) {
  const vals = Object.values(probabilities).filter(v => v > 0);
  if (!vals.length) return projectionConfidence(0.2);
  const entropy = -vals.reduce((sum, p) => sum + (p * Math.log(p)), 0) / Math.log(vals.length);
  const maxProb = Math.max(...vals);
  const confidenceScore = clamp01((maxProb * 0.7) + ((1 - entropy) * 0.3));
  return projectionConfidence(0.25 + (confidenceScore * 0.7));
}

function plateauWaterPosterior(days, sleep) {
  const alignedContext = recentScaleContext(days, 28);
  const analysisDays = alignedContext?.comparisonDays || days;
  const analysisSleep = alignedContext
    ? sleep.filter(day => day.date >= alignedContext.startDate && day.date <= alignedContext.endDate)
    : sleep;
  const baseTrend = weightTrendReality(analysisDays);
  const trend = alignedContext && baseTrend
    ? {
        ...baseTrend,
        expectedLoss: alignedContext.expectedLoss,
        actualLoss: alignedContext.actualLoss,
        gap: alignedContext.gap,
        efficiency: alignedContext.expectedLoss
          ? (alignedContext.actualLoss / alignedContext.expectedLoss) * 100
          : null,
        observedTrend: alignedContext.observedTrend
      }
    : baseTrend;
  const baseDecomp = trendDecomposition(analysisDays);
  const decomp = alignedContext && baseDecomp
    ? {
        ...baseDecomp,
        scaleLoss: alignedContext.actualLoss,
        expectedLoss: alignedContext.expectedLoss,
        modelGap: alignedContext.gap,
        observedTrend: alignedContext.observedTrend
      }
    : baseDecomp;
  const lag = getLagMetrics(analysisDays, analysisSleep);
  if (!trend || trend.expectedLoss == null || trend.actualLoss == null || !decomp) return null;

  const expectedLoss = Math.max(0, trend.expectedLoss || 0);
  const actualLoss = trend.actualLoss || 0;
  const shortfall = Math.max(0, expectedLoss - actualLoss);
  const signalScale = Math.max(0.6, Math.abs(expectedLoss), Math.abs(actualLoss), Math.abs(decomp.scaleLoss || 0));
  const shortfallRatio = shortfall / signalScale;
  const residualRatio = Math.abs(decomp.residual ?? 0) / signalScale;
  const modelGapRatio = Math.abs(decomp.modelGap ?? 0) / signalScale;
  const scaleNoiseRatio = Math.min(2.5, Math.abs(trend.observedTrend?.residualStdDev ?? 0) / 1.35);
  const drinkSignal = Math.min(2.5, Math.max(0, lag.drinkSleepGap ?? 0) / 12);
  const liftSignal = Math.min(2.5, Math.max(0, Math.abs(lag.liftNextDayWeightGap ?? 0)) / 0.35);
  const sleepSignal = Math.min(2.5, Math.max(0, (goals.sleepPerf - (avgOrNull(analysisSleep, 'perf') ?? goals.sleepPerf))) / 18);
  const weighInCoverage = clamp01((decomp.weightSpan || 0) / 8);
  const durationCoverage = clamp01((decomp.daySpan || 0) / 21);
  const signalStrength = Math.min(2.5, expectedLoss / 1.2);
  const closeness = clamp01(1 - modelGapRatio);
  const noiseDrivers = residualRatio + drinkSignal + liftSignal + scaleNoiseRatio + (sleepSignal * 0.7);

  const logScores = {
    small_signal:
      Math.log(0.18) +
      ((1 - signalStrength) * 1.4) +
      ((1 - weighInCoverage) * 0.5) +
      ((1 - durationCoverage) * 0.45),
    on_track:
      Math.log(0.28) +
      (closeness * 1.7) +
      ((1 - Math.min(2, shortfallRatio)) * 0.7) +
      (weighInCoverage * 0.25) +
      (durationCoverage * 0.2) -
      (Math.max(0, residualRatio - 1) * 0.3),
    noise:
      Math.log(0.34) +
      (Math.min(2.5, shortfallRatio) * 0.45) +
      (Math.min(3, noiseDrivers) * 0.9) +
      ((1 - closeness) * 0.2),
    plateau:
      Math.log(0.20) +
      (Math.min(2.5, shortfallRatio) * 1.35) +
      (Math.min(2.5, signalStrength) * 0.45) +
      (weighInCoverage * 0.2) +
      (durationCoverage * 0.15) -
      (Math.min(2.5, residualRatio) * 1.05) -
      (drinkSignal * 0.55) -
      (liftSignal * 0.45) -
      (scaleNoiseRatio * 0.35)
  };

  const probabilities = softmaxFromLogScores(logScores);
  const sorted = Object.entries(probabilities).sort((a, b) => b[1] - a[1]);
  const [topState, topProb] = sorted[0];
  const secondProb = sorted[1]?.[1] ?? 0;
  const confidence = entropyConfidence(probabilities);

  return {
    trend,
    decomp,
    lag,
    expectedLoss,
    actualLoss,
    shortfall,
    shortfallRatio,
    residualAbs: Math.abs(decomp.residual ?? 0),
    residualRatio,
    signalStrength,
    probabilities,
    topState,
    topProb,
    margin: topProb - secondProb,
    confidence,
    alignedContext,
    features: {
      scaleNoise: trend.observedTrend?.residualStdDev ?? null,
      residual: decomp.residual ?? null,
      drinkGap: lag.drinkSleepGap ?? null,
      liftGap: lag.liftNextDayWeightGap ?? null,
      shortfall
    }
  };
}

function historicalDrinkEffects(days, sleep) {
  const drinkDays = days.filter(d => d.drinks);
  const cleanDays = days.filter(d => !d.drinks);
  const avgDrinkCalories = avgEffectiveCalories(drinkDays);
  const avgCleanCalories = avgEffectiveCalories(cleanDays);
  const calorieDelta = avgDrinkCalories != null && avgCleanCalories != null ? Math.max(0, avgDrinkCalories - avgCleanCalories) : 0;

  const { afterDrink, afterClean } = drinkSleepCohorts(days, sleep);
  const drinkSleepPenalty = afterDrink.length && afterClean.length
    ? Math.max(0, avgOrNull(afterClean.map(v => ({ v })), 'v') - avgOrNull(afterDrink.map(v => ({ v })), 'v'))
    : 0;

  return { calorieDelta, drinkSleepPenalty };
}

const SURPLUS_PRESETS = {
  maingain: { label: 'Maingain', offset: 25 },
  small_surplus: { label: 'Small surplus', offset: 100 },
  moderate_surplus: { label: 'Moderate surplus', offset: 200 },
  higher_surplus: { label: 'Higher surplus', offset: 300 }
};

function getScenarioDefaults(days, sleep) {
  const recentWindow = currentSetupWindow(days, sleep, 7);
  const recentDays = recentWindow.days;
  const recentSleep = recentWindow.sleep;
  const avgCalories = avgFoodCalories(recentDays) ?? goals.calories;
  const avgSleep = avgOrNull(recentSleep, 'hours') ?? goals.sleep;
  const drinkPerWeek = drinkNightsPerWeek(recentDays);
  const rangeTdee = workingTDEEProfile(planningHistory(days)).maintenance;
  const alcohol = scenarioAlcoholCalories(drinkPerWeek, days);
  const maintenanceFoodCalories = Math.max(0, rangeTdee - alcohol.dailyAlcoholCalories);
  const maintain = { calories: +maintenanceFoodCalories.toFixed(2), weeks: 4, sleep: +avgSleep.toFixed(1), drinks: drinkPerWeek };
  return {
    current: { calories: Math.round(avgCalories / 25) * 25, weeks: 4, sleep: +avgSleep.toFixed(1), drinks: drinkPerWeek },
    maintain,
    ...Object.fromEntries(Object.entries(SURPLUS_PRESETS).map(([key, { offset }]) =>
      [key, { ...maintain, calories: maintain.calories + offset }])),
    mild_cut: { calories: Math.round(Math.max(1000, maintenanceFoodCalories - 300) / 25) * 25, weeks: 4, sleep: +avgSleep.toFixed(1), drinks: drinkPerWeek },
    aggressive_cut: { calories: Math.round(Math.max(1000, maintenanceFoodCalories - 575) / 25) * 25, weeks: 4, sleep: +avgSleep.toFixed(1), drinks: drinkPerWeek },
    better_sleep: { calories: Math.round(avgCalories / 25) * 25, weeks: 4, sleep: +avgSleep.toFixed(1), drinks: Math.max(0, +(drinkPerWeek - 0.5).toFixed(1)) },
    no_drinks: { calories: Math.round(avgCalories / 25) * 25, weeks: 4, sleep: +avgSleep.toFixed(1), drinks: 0 }
  };
}

function scenarioPresetLabel(key) {
  const labels = {
    current: 'Current setup',
    maintain: 'True maintenance',
    mild_cut: 'Lean cut',
    aggressive_cut: 'Aggressive cut',
    better_sleep: 'Fewer drink nights',
    no_drinks: 'Dry cut'
  };
  return SURPLUS_PRESETS[key]?.label || labels[key] || 'Active scenario';
}

function updateScenarioForecastChart(activeValues, days, sleep) {
  const chart = allCharts.scenarioForecastChart;
  const weeks = Math.max(1, activeValues.weeks);
  const targetBfPct = activeValues.targetBfPct ?? 18;
  const recentWindow = currentSetupWindow(days, sleep, 7);
  const avgCalories = avgFoodCalories(recentWindow.days) ?? goals.calories;
  const avgSleep = avgOrNull(recentWindow.sleep, 'hours') ?? goals.sleep;
  const avgDrinks = drinkNightsPerWeek(recentWindow.days);
  const defaults = getScenarioDefaults(days, sleep);
  const activeLabel = scenarioPreset ? scenarioPresetLabel(scenarioPreset) : 'Active scenario';
  const activeSeries = scenarioForecastSeries(activeLabel, { ...activeValues, weeks }, days, sleep);
  const goalProjection = scenarioPlannerMode === 'goal'
    ? scenarioTimeToBodyFatGoal({ ...activeValues, weeks }, targetBfPct, days, sleep)
    : null;
  const currentSeries = scenarioForecastSeries('Current pace', { calories: avgCalories, weeks, sleep: avgSleep, drinks: avgDrinks }, days, sleep);
  const gaining = scenarioPlannerMode === 'horizon' && activeSeries.projection.effectiveDeficit <= 0.01;
  const comparisonKeys = (gaining ? ['maintain', 'maingain', 'small_surplus', 'moderate_surplus', 'higher_surplus']
    : ['maintain', 'mild_cut', 'aggressive_cut']).filter(key => key !== scenarioPreset);
  const isCurrentEquivalent =
    Math.abs(activeValues.calories - avgCalories) < 1 &&
    Math.abs(activeValues.sleep - avgSleep) < 0.11 &&
    Math.abs(activeValues.drinks - avgDrinks) < 0.11;
  const colorMap = {
    current: '#60a5fa',
    active: '#fbbf24',
    maintain: '#94a3b8',
    maingain: '#2dd4bf',
    small_surplus: '#c084fc',
    moderate_surplus: '#fb923c',
    higher_surplus: '#fb7185',
    mild_cut: '#2dd4bf',
    aggressive_cut: '#c084fc'
  };

  chart.data.labels = activeSeries.dates.map(formatShortDate);
  chart.data.datasets = [
    ...(!isCurrentEquivalent ? [{
      label: currentSeries.label,
      data: currentSeries.data,
      bodyFatPcts: currentSeries.bodyComp.map(point => point.bodyFatPct),
      bodyFatRanges: currentSeries.bodyComp.map(point => [point.bodyFatPctLow, point.bodyFatPctHigh]),
      borderColor: colorMap.current,
      backgroundColor: 'transparent',
      borderDash: [6, 5],
      pointStyle: 'circle',
      pointRadius: 0,
      borderWidth: 2
    }] : [{
      label: currentSeries.label,
      data: currentSeries.data,
      bodyFatPcts: currentSeries.bodyComp.map(point => point.bodyFatPct),
      bodyFatRanges: currentSeries.bodyComp.map(point => [point.bodyFatPctLow, point.bodyFatPctHigh]),
      borderColor: colorMap.active,
      backgroundColor: 'transparent',
      pointStyle: 'circle',
      pointRadius: 0,
      borderWidth: 3
    }]),
    ...[{
      label: 'Maintenance range',
      data: activeSeries.envelope.cutHigh.map(weight => weightValue(weight)),
      borderColor: 'transparent',
      backgroundColor: 'transparent',
      pointRadius: 0,
      pointHoverRadius: 0,
      borderWidth: 0,
      fill: false,
      legendHidden: true,
      tooltipHidden: true
    }, {
      label: 'Maintenance range',
      data: activeSeries.envelope.cutLow.map(weight => weightValue(weight)),
      borderColor: 'rgba(251,191,36,0.4)',
      backgroundColor: 'rgba(251,191,36,0.12)',
      pointRadius: 0,
      pointHoverRadius: 0,
      borderWidth: 0,
      fill: '-1',
      legendHidden: false,
      tooltipHidden: true
    }, {
      label: activeSeries.envelope.comparableLabel,
      hidden: activeSeries.envelope.fedDelta === 0,
      legendHidden: activeSeries.envelope.primaryState === 'scan',
      data: activeSeries.envelope.stateComparable.map(weight => weightValue(weight)),
      borderColor: 'rgba(45,212,191,0.95)',
      backgroundColor: 'transparent',
      borderDash: [7, 5],
      pointRadius: 0,
      borderWidth: 2.2,
      fill: false
    }],
    ...comparisonKeys.map(key => {
      const values = { ...defaults[key], weeks };
      const series = scenarioForecastSeries(scenarioPresetLabel(key), values, days, sleep);
      return {
        label: scenarioPresetLabel(key),
        data: series.data,
        bodyFatPcts: series.bodyComp.map(point => point.bodyFatPct),
        bodyFatRanges: series.bodyComp.map(point => [point.bodyFatPctLow, point.bodyFatPctHigh]),
        borderColor: colorMap[key],
        backgroundColor: 'transparent',
        pointRadius: 0,
        borderWidth: 1.8,
        borderDash: [3, 4]
      };
    }),
    ...(!isCurrentEquivalent ? [{
      label: activeSeries.label,
      data: activeSeries.data,
      bodyFatPcts: activeSeries.bodyComp.map(point => point.bodyFatPct),
      bodyFatRanges: activeSeries.bodyComp.map(point => [point.bodyFatPctLow, point.bodyFatPctHigh]),
      borderColor: colorMap.active,
      backgroundColor: 'rgba(251,191,36,0.08)',
      pointStyle: 'rectRounded',
      pointRadius: 0,
      borderWidth: 3,
      fill: false
    }] : [])
  ];

  const allValues = chart.data.datasets.flatMap(ds => ds.data).filter(v => Number.isFinite(v));
  const bounds = calcAxisBounds(allValues, useMetric ? 0.6 : 1.2);
  chart.options.scales.y.min = Math.floor(bounds.min);
  chart.options.scales.y.max = Math.ceil(bounds.max);
  chart.options.scales.y.ticks.callback = v => `${v} ${weightUnit()}`;
  chart.options.plugins.legend.labels.filter = item => !chart.data.datasets[item.datasetIndex]?.legendHidden;
  const compactTooltip = typeof isMobileChartViewport === 'function' && isMobileChartViewport();
  chart.options.plugins.tooltip.filter = ctx => {
    if (ctx.dataset.tooltipHidden) return false;
    if (!compactTooltip) return true;
    return [currentSeries.label, activeSeries.label, activeSeries.envelope.comparableLabel].includes(ctx.dataset.label);
  };
  chart.options.plugins.scenarioGoalMarker = scenarioPlannerMode === 'goal' && goalProjection?.achievable
    ? {
        enabled: true,
        targetWeek: (goalProjection.daysToTarget || 0) / 7,
        targetDate: addDaysToDate(activeSeries.dates[0], goalProjection.daysToTarget || 0),
        targetWeight: weightValue(goalProjection.projectedWeight),
        targetBfPct
      }
    : { enabled: false };
  chart.options.plugins.tooltip.callbacks.label = ctx => {
    const bfPct = ctx.dataset.bodyFatPcts?.[ctx.dataIndex];
    const bfRange = ctx.dataset.bodyFatRanges?.[ctx.dataIndex];
    const bfText = Number.isFinite(bfPct) ? (compactTooltip ? ` · ${bfPct.toFixed(1)}% BF` : ` · ~${bfPct.toFixed(1)}% BF`) : '';
    const bfRangeText = Array.isArray(bfRange) && Number.isFinite(bfRange[0]) && Number.isFinite(bfRange[1]) ? ` (${bfRange[0].toFixed(1)}%–${bfRange[1].toFixed(1)}%)` : '';
    return `${ctx.dataset.label}: ${ctx.parsed.y} ${weightUnit()}${bfText}${compactTooltip ? '' : bfRangeText}`;
  };
  chart.options.plugins.tooltip.callbacks.footer = items => {
    if (compactTooltip) return '';
    const point = items[0];
    if (!point) return '';
    if (point.dataIndex === 0) return 'Latest weigh-in in selected range';
    if (point.dataset.label === activeSeries.envelope.comparableLabel) {
      return activeSeries.envelope.primaryState === 'fed'
        ? `Equivalent scale weight with the modeled ${weightLabel(activeSeries.envelope.fedDelta, 1)} fed-state load removed.`
        : 'Includes a glycogen/water rebound toward the Jan 6 reference.';
    }
    if (scenarioPlannerMode === 'goal' && goalProjection?.achievable) {
      const goalWeek = (goalProjection.daysToTarget || 0) / 7;
      const pointWeek = point.dataIndex;
      if (Math.abs(pointWeek - goalWeek) < 0.6) {
        const goalDate = addDaysToDate(activeSeries.dates[0], goalProjection.daysToTarget || 0);
        return `Goal marker: ~${goalProjection.daysToTarget} days to ${targetBfPct.toFixed(1)}% BF (${goalDate})`;
      }
    }
    return `Projected ${point.label.toLowerCase()} path using the DXA-anchored body-comp model`;
  };
  chart.update();
}

function qualityAudit(days, sleep) {
  const sleepCoverage = pct(sleep.length, days.length);
  const weightDays = days.filter(d => d.weight);
  const weightCoverage = pct(weightDays.length, days.length);
  const noteDays = days.filter(d => foodsForDay(d).length);
  const noteCoverage = pct(noteDays.length, days.length);
  const mismatchDays = days.map(d => {
    const macroCalories = d.protein * 4 + d.carbs * 4 + d.fat * 9;
    const gapPct = d.calories ? ((macroCalories - d.calories) / d.calories) * 100 : 0;
    return { date: d.date, logged: d.calories, macroCalories, gapPct };
  }).filter(d => d.logged > 0);
  const mismatchFlagged = mismatchDays.filter(d => Math.abs(d.gapPct) > 8).sort((a, b) => Math.abs(b.gapPct) - Math.abs(a.gapPct));
  const macroAgreement = mismatchDays.length ? 100 - (mismatchFlagged.length / mismatchDays.length) * 100 : 100;
  const missingSleepDates = days.filter(d => !sleepByDate[d.date]).map(d => d.date);
  let longestGap = null;
  for (let i = 1; i < weightDays.length; i++) {
    const prev = weightDays[i - 1];
    const curr = weightDays[i];
    const gapDays = Math.round((new Date(curr.date + 'T12:00:00') - new Date(prev.date + 'T12:00:00')) / 86400000);
    if (!longestGap || gapDays > longestGap.days) longestGap = { days: gapDays, start: prev.date, end: curr.date };
  }
  return {
    sleepCoverage,
    weightCoverage,
    noteCoverage,
    macroAgreement,
    mismatchFlagged,
    drinkReview: days.map(day => ({ date: day.date, ...parseDrinks(day.drinks) })).filter(day => day.needsReview),
    missingSleepDates,
    longestGap,
    noteMissing: days.length - noteDays.length,
    missingWeight: days.length - weightDays.length
  };
}

function linearRegression(xArr, yArr) {
  const n = xArr.length;
  if (n < 2) return { slope: 0, intercept: yArr[0] || 0 };
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += xArr[i]; sumY += yArr[i];
    sumXY += xArr[i] * yArr[i]; sumX2 += xArr[i] * xArr[i];
  }
  const denom = n * sumX2 - sumX * sumX;
  if (!denom) return { slope: 0, intercept: sumY / n };
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { slope, intercept };
}

function weightedLinearRegression(xArr, yArr, weights) {
  const n = xArr.length;
  if (n < 2) return { slope: 0, intercept: yArr[0] || 0 };
  const safeWeights = weights?.length === n ? weights : Array.from({ length: n }, () => 1);
  const weightSum = safeWeights.reduce((sum, weight) => sum + weight, 0) || 1;
  const meanX = safeWeights.reduce((sum, weight, idx) => sum + (weight * xArr[idx]), 0) / weightSum;
  const meanY = safeWeights.reduce((sum, weight, idx) => sum + (weight * yArr[idx]), 0) / weightSum;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = xArr[i] - meanX;
    num += safeWeights[i] * dx * (yArr[i] - meanY);
    den += safeWeights[i] * dx * dx;
  }
  const slope = den ? num / den : 0;
  const intercept = meanY - (slope * meanX);
  return { slope, intercept };
}

function weightedAverage(values, weights) {
  if (!values.length) return null;
  const safeWeights = weights?.length === values.length ? weights : Array.from({ length: values.length }, () => 1);
  const weightSum = safeWeights.reduce((sum, weight) => sum + weight, 0);
  if (!weightSum) return null;
  return values.reduce((sum, value, idx) => sum + (value * safeWeights[idx]), 0) / weightSum;
}

function recencyWeights(length, start = 0.8, end = 1.3) {
  if (!length) return [];
  if (length === 1) return [end];
  return Array.from({ length }, (_, idx) => start + (((end - start) * idx) / (length - 1)));
}

function regressionFitStats(xArr, yArr, reg, weights) {
  const safeWeights = weights?.length === xArr.length ? weights : Array.from({ length: xArr.length }, () => 1);
  const preds = xArr.map(x => reg.intercept + (reg.slope * x));
  const meanY = weightedAverage(yArr, safeWeights) ?? 0;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < yArr.length; i++) {
    ssRes += safeWeights[i] * ((yArr[i] - preds[i]) ** 2);
    ssTot += safeWeights[i] * ((yArr[i] - meanY) ** 2);
  }
  const residualStdDev = Math.sqrt(ssRes / Math.max(1, yArr.length - 1));
  const r2 = ssTot ? Math.max(0, 1 - (ssRes / ssTot)) : 0;
  return { residualStdDev, r2 };
}

const weightStateCache = new Map();
const tdeeProfileCache = new Map();

function clearAnalyticsCaches() {
  weightStateCache.clear();
  tdeeProfileCache.clear();
}

function daysSignature(days) {
  return days.map(d => d.date).join('|');
}

function stateSpaceMaintenanceSeed(days, weightedIntake) {
  const weightDays = days.filter(d => d.weight);
  if (weightDays.length < 2 || weightedIntake == null) return Math.round(weightedIntake ?? goals.calories);
  const first = weightDays[0];
  const last = weightDays[weightDays.length - 1];
  const spanDays = Math.max(1, Math.round((new Date(last.date + 'T12:00:00') - new Date(first.date + 'T12:00:00')) / 86400000));
  const dailySlope = (last.weight - first.weight) / spanDays;
  return Math.round(weightedIntake + ((-dailySlope) * 3500));
}

function stateSpaceWeightTrendPoints(days, maintenanceGuess = null) {
  const valuesKey = JSON.stringify(days.map(d => [d.weight, d.calories, d.drinks]));
  const key = `${daysSignature(days)}::${valuesKey}::${maintenanceGuess == null ? 'auto' : Math.round(maintenanceGuess)}`;
  if (weightStateCache.has(key)) return weightStateCache.get(key);

  const weightDays = days.filter(d => d.weight);
  if (weightDays.length < 2) {
    const sparse = weightDays.map((day, idx) => ({
      date: day.date,
      rawWeight: day.weight,
      trendWeight: day.weight,
      trendVelocity: 0,
      predictedWeight: day.weight,
      innovation: 0,
      variance: 0.6 ** 2,
      dayOffset: idx ? Math.round((new Date(day.date + 'T12:00:00') - new Date(weightDays[0].date + 'T12:00:00')) / 86400000) : 0
    }));
    weightStateCache.set(key, sparse);
    return sparse;
  }

  const intakeDays = days.filter(d => Number.isFinite(effectiveCalories(d)));
  const intakeValues = intakeDays.map(day => effectiveCalories(day));
  const intakeWeights = recencyWeights(intakeValues.length, 0.85, 1.35);
  const weightedIntake = weightedAverage(intakeValues, intakeWeights) ?? goals.calories;
  const firstTime = new Date(weightDays[0].date + 'T12:00:00').getTime();
  const rawDiffs = [];
  for (let i = 1; i < weightDays.length; i++) rawDiffs.push(Math.abs(weightDays[i].weight - weightDays[i - 1].weight));
  const medianDiff = rawDiffs.length ? rawDiffs.slice().sort((a, b) => a - b)[Math.floor(rawDiffs.length / 2)] : 0.9;
  const measurementVar = Math.max(0.3, Math.min(2.4, medianDiff || 0.9)) ** 2;
  const baseMaintenance = maintenanceGuess ?? stateSpaceMaintenanceSeed(days, weightedIntake);
  const first = weightDays[0];
  const second = weightDays[1];
  const initialSpan = Math.max(1, Math.round((new Date(second.date + 'T12:00:00') - new Date(first.date + 'T12:00:00')) / 86400000));
  const initialVelocity = (second.weight - first.weight) / initialSpan;

  let stateWeight = first.weight;
  let stateVelocity = initialVelocity;
  let p00 = 0.8 ** 2;
  let p01 = 0;
  let p11 = 0.11 ** 2;
  const points = [{
    date: first.date,
    rawWeight: first.weight,
    trendWeight: first.weight,
    trendVelocity: initialVelocity,
    predictedWeight: first.weight,
    innovation: 0,
    variance: p00,
    maintenanceSeed: baseMaintenance,
    dayOffset: 0
  }];

  for (let i = 1; i < weightDays.length; i++) {
    const prevPoint = weightDays[i - 1];
    const currentPoint = weightDays[i];
    const dt = Math.max(1, Math.round((new Date(currentPoint.date + 'T12:00:00') - new Date(prevPoint.date + 'T12:00:00')) / 86400000));

    const predictedWeight = stateWeight + (stateVelocity * dt);
    const predictedVelocity = stateVelocity * 0.985;

    const processWeight = 0.08 * dt;
    const processVelocity = 0.004 * dt;
    const predP00 = p00 + (dt * (2 * p01 + (dt * p11))) + processWeight;
    const predP01 = p01 + (dt * p11);
    const predP11 = p11 + processVelocity;

    const innovation = currentPoint.weight - predictedWeight;
    const innovationVar = predP00 + measurementVar;
    const k0 = innovationVar ? predP00 / innovationVar : 0;
    const k1 = innovationVar ? predP01 / innovationVar : 0;

    stateWeight = predictedWeight + (k0 * innovation);
    stateVelocity = predictedVelocity + (k1 * innovation);
    p00 = Math.max(0.01, (1 - k0) * predP00);
    p01 = (1 - k0) * predP01;
    p11 = Math.max(0.00005, predP11 - (k1 * predP01));

    points.push({
      date: currentPoint.date,
      rawWeight: currentPoint.weight,
      trendWeight: stateWeight,
      trendVelocity: stateVelocity,
      predictedWeight,
      innovation,
      variance: p00,
      maintenanceSeed: baseMaintenance,
      dayOffset: (new Date(currentPoint.date + 'T12:00:00').getTime() - firstTime) / 86400000
    });
  }

  weightStateCache.set(key, points);
  return points;
}

function smoothedWeightTrendPoints(days, window = 5) {
  return stateSpaceWeightTrendPoints(days);
}

function estimateTDEEProfile(days = allDays) {
  const signature = daysSignature(days);
  if (tdeeProfileCache.has(signature)) return tdeeProfileCache.get(signature);

  const intakeDays = days.filter(d => Number.isFinite(effectiveCalories(d)));
  const intakeValues = intakeDays.map(day => effectiveCalories(day));
  const intakeWeights = recencyWeights(intakeValues.length, 0.85, 1.35);
  const weightedIntake = weightedAverage(intakeValues, intakeWeights);
  const weightPoints = stateSpaceWeightTrendPoints(days);
  if (weightPoints.length < 3 || weightedIntake == null) {
    const fallback = Math.round(weightedIntake ?? goals.calories);
    const profile = {
      maintenance: fallback,
      weightedIntake: fallback,
      dailySlope: 0,
      weeklyLoss: 0,
      sampleSize: weightPoints.length,
      spanDays: 0,
      residualStdDev: null,
      r2: 0,
      scaleNoise: null,
      confidence: projectionConfidence(0.25),
      confidenceScore: 0.25,
      rangeLow: Math.max(0, fallback - 220),
      rangeHigh: fallback + 220,
      method: 'Fallback from average effective intake because the filtered weight trend is too sparse.'
    };
    tdeeProfileCache.set(signature, profile);
    return profile;
  }

  const weights = recencyWeights(weightPoints.length, 0.85, 1.45);
  const recentVelocities = weightPoints.slice(1).map(point => point.trendVelocity);
  const recentWeights = weights.slice(1);
  const dailySlope = weightedAverage(recentVelocities, recentWeights) ?? weightPoints[weightPoints.length - 1].trendVelocity ?? 0;
  const weeklyLoss = -dailySlope * 7;
  const maintenance = Math.round(weightedIntake + ((-dailySlope) * 3500));
  const spanDays = Math.max(1, Math.round(weightPoints[weightPoints.length - 1].dayOffset));
  const innovations = weightPoints.slice(1).map(point => point.innovation).filter(v => Number.isFinite(v));
  const residualStdDev = innovations.length
    ? Math.sqrt(innovations.reduce((sum, value) => sum + (value ** 2), 0) / innovations.length)
    : null;
  const xArr = weightPoints.map(point => point.dayOffset);
  const yArr = weightPoints.map(point => point.trendWeight);
  const reg = weightedLinearRegression(xArr, yArr, weights);
  const fit = regressionFitStats(xArr, yArr, reg, weights);
  const scaleNoise = residualStdDev ?? fit.residualStdDev;
  const noisePenalty = scaleNoise != null ? Math.max(0, 1 - (scaleNoise / 2.2)) : 0.45;
  const confidenceScore = Math.max(
    0.24,
    Math.min(
      0.97,
      (Math.min(weightPoints.length, 14) / 14) * 0.32 +
      (Math.min(spanDays, 70) / 70) * 0.28 +
      noisePenalty * 0.22 +
      (fit.r2 || 0) * 0.18
    )
  );
  const uncertainty = Math.round(Math.max(110, 255 - (confidenceScore * 120) + ((scaleNoise || 0) * 65)));
  const profile = {
    maintenance,
    weightedIntake,
    dailySlope,
    weeklyLoss,
    sampleSize: weightPoints.length,
    spanDays,
    residualStdDev,
    r2: fit.r2,
    scaleNoise,
    confidence: projectionConfidence(confidenceScore),
    confidenceScore,
    rangeLow: Math.max(0, maintenance - uncertainty),
    rangeHigh: maintenance + uncertainty,
    method: 'Estimated from recency-weighted effective intake plus a state-space filtered weight trend.'
  };
  tdeeProfileCache.set(signature, profile);
  return profile;
}

function endpointTDEEProfile(days = allDays) {
  const weightDays = days.filter(d => d.weight);
  const intakeDays = days.filter(d => Number.isFinite(effectiveCalories(d)));
  const intakeValues = intakeDays.map(day => effectiveCalories(day));
  const intakeWeights = recencyWeights(intakeValues.length, 0.85, 1.35);
  const weightedIntake = weightedAverage(intakeValues, intakeWeights);
  if (weightDays.length < 2 || weightedIntake == null) {
    const fallback = Math.round(weightedIntake ?? goals.calories);
    return {
      maintenance: fallback,
      weightedIntake: fallback,
      dailySlope: 0,
      weeklyLoss: 0,
      sampleSize: weightDays.length,
      spanDays: 0,
      confidence: projectionConfidence(0.25),
      confidenceScore: 0.25,
      rangeLow: Math.max(0, fallback - 250),
      rangeHigh: fallback + 250,
      method: 'Fallback from average effective intake because endpoint weigh-ins are too sparse.'
    };
  }
  const first = weightDays[0];
  const last = weightDays[weightDays.length - 1];
  const spanDays = Math.max(1, Math.round((new Date(last.date + 'T12:00:00') - new Date(first.date + 'T12:00:00')) / 86400000));
  const dailySlope = (last.weight - first.weight) / spanDays;
  const weeklyLoss = -dailySlope * 7;
  const maintenance = Math.round(weightedIntake + ((-dailySlope) * 3500));
  const confidenceScore = Math.max(
    0.3,
    Math.min(
      0.78,
      (Math.min(weightDays.length, 12) / 12) * 0.4 +
      (Math.min(spanDays, 84) / 84) * 0.35 +
      0.1
    )
  );
  const uncertainty = Math.round(Math.max(140, 310 - (confidenceScore * 140)));
  return {
    maintenance,
    weightedIntake,
    dailySlope,
    weeklyLoss,
    sampleSize: weightDays.length,
    spanDays,
    confidence: projectionConfidence(confidenceScore),
    confidenceScore,
    rangeLow: Math.max(0, maintenance - uncertainty),
    rangeHigh: maintenance + uncertainty,
    method: 'Estimated from recency-weighted effective intake plus endpoint scale change across the full span.'
  };
}

function tdeeEnsembleProfile(days = allDays, recentWindow = 28) {
  const filtered = estimateTDEEProfile(days);
  const endpoint = endpointTDEEProfile(days);
  const recentSlice = days.slice(-Math.min(recentWindow, days.length));
  const recent = recentSlice.length >= 10 ? estimateTDEEProfile(recentSlice) : filtered;
  const candidates = [filtered, endpoint, recent].filter(Boolean);
  const low = Math.round(Math.min(...candidates.map(profile => profile.maintenance)));
  const high = Math.round(Math.max(...candidates.map(profile => profile.maintenance)));
  const working = Math.round((filtered.maintenance * 0.5) + (endpoint.maintenance * 0.3) + (recent.maintenance * 0.2));
  return {
    working,
    rangeLow: low,
    rangeHigh: high,
    filtered,
    endpoint,
    recent
  };
}

function latestHistoricalBayesDate() {
  const timeline = window.dashboardData?.bayesian?.tdeeTimeline;
  return Array.isArray(timeline) && timeline.length ? timeline[timeline.length - 1].date : null;
}

function bayesianTimelinePointForDate(dateStr) {
  const timeline = window.dashboardData?.bayesian?.tdeeTimeline;
  if (!Array.isArray(timeline) || !timeline.length || !dateStr) return null;
  let point = null;
  for (const candidate of timeline) {
    if (candidate.date <= dateStr) point = candidate;
    else break;
  }
  return point;
}

function tdeeStabilityProfile() {
  const timeline = window.dashboardData?.bayesian?.tdeeTimeline;
  const fullPosterior = window.dashboardData?.bayesian?.tdeePosterior;
  if (!Array.isArray(timeline) || timeline.length < 3 || !fullPosterior) return null;
  const recent = timeline.slice(-7);
  const means = recent.map(point => point.mean).filter(Number.isFinite);
  if (means.length < 3) return null;
  const avg = means.reduce((sum, value) => sum + value, 0) / means.length;
  const sd = Math.sqrt(means.reduce((sum, value) => sum + ((value - avg) ** 2), 0) / means.length);
  const latest = recent[recent.length - 1];
  const drift = latest.mean - recent[0].mean;
  const fullGap = latest.mean - fullPosterior.mean;
  const stabilityScore = clamp01(1 - (sd / 140) - (Math.abs(fullGap) / 260));
  const status = stabilityScore >= 0.7 ? 'stable' : stabilityScore >= 0.45 ? 'settling' : 'volatile';
  return {
    status,
    score: stabilityScore,
    confidence: projectionConfidence(0.25 + (stabilityScore * 0.7)),
    recentSd: sd,
    recentMean: avg,
    drift,
    fullGap,
    latest,
    points: recent.length
  };
}

function tdeeShiftSummary(days = getAnalyticsDays()) {
  const timeline = window.dashboardData?.bayesian?.tdeeTimeline;
  if (!Array.isArray(timeline) || timeline.length < 2 || !days.length) return null;
  const latestDate = days[days.length - 1]?.date;
  const latestPoint = bayesianTimelinePointForDate(latestDate);
  if (!latestPoint || latestPoint.date !== latestDate) return null;
  const compareIdx = Math.max(0, timeline.findIndex(point => point.date === latestPoint.date) - 7);
  const previousPoint = timeline[compareIdx];
  if (!previousPoint || previousPoint.date === latestPoint.date) return null;
  const delta = latestPoint.mean - previousPoint.mean;
  const direction = Math.abs(delta) < 25 ? 'flat' : delta > 0 ? 'up' : 'down';
  return {
    latest: latestPoint,
    previous: previousPoint,
    delta,
    direction,
    daysApart: Math.max(1, Math.round((new Date(`${latestPoint.date}T00:00:00`).getTime() - new Date(`${previousPoint.date}T00:00:00`).getTime()) / 86400000))
  };
}

function tdeeActivityTerms(days = getAnalyticsDays()) {
  const fullPosterior = freshBayesianPosterior(getAnalyticsDays());
  if (fullPosterior?.activityTerms && fullPosterior.activityTerms.confidence !== 'low') return fullPosterior.activityTerms;
  const timelinePoint = freshBayesianTimelinePoint(days);
  return timelinePoint?.activityTerms && timelinePoint.activityTerms.confidence !== 'low'
    ? timelinePoint.activityTerms
    : null;
}

function isWholeAnalyticsRange(days = allDays) {
  const analyticsDays = getAnalyticsDays();
  if (!analyticsDays.length || days.length !== analyticsDays.length) return false;
  return days[0]?.date === analyticsDays[0]?.date && days[days.length - 1]?.date === analyticsDays[analyticsDays.length - 1]?.date;
}

function freshBayesianPosterior(days = allDays) {
  if (!isWholeAnalyticsRange(days)) return null;
  const posterior = window.dashboardData?.bayesian?.tdeePosterior;
  const latestBayesDate = latestHistoricalBayesDate();
  const latestAnalyticsDate = getAnalyticsDays().at(-1)?.date || null;
  if (!posterior || !latestBayesDate || !latestAnalyticsDate || latestBayesDate < latestAnalyticsDate) return null;
  return posterior;
}

function freshCurrentTDEE(days = allDays) {
  if (!isWholeAnalyticsRange(days)) return null;
  const current = window.dashboardData?.bayesian?.currentTDEE;
  const latestBayesDate = latestHistoricalBayesDate();
  const latestAnalyticsDate = getAnalyticsDays().at(-1)?.date || null;
  if (!current || !latestBayesDate || !latestAnalyticsDate || latestBayesDate < latestAnalyticsDate) return null;
  return current;
}

function freshBayesianTimelinePoint(days = allDays) {
  const latestBayesDate = latestHistoricalBayesDate();
  const latestAnalyticsDate = getAnalyticsDays().at(-1)?.date || null;
  if (!latestBayesDate || !latestAnalyticsDate || latestBayesDate < latestAnalyticsDate || !days.length) return null;
  const endDate = days[days.length - 1]?.date;
  const point = bayesianTimelinePointForDate(endDate);
  if (!point || point.date !== endDate) return null;
  return point;
}

function workingTDEEProfile(days = allDays) {
  const current = freshCurrentTDEE(days);
  if (current) {
    return {
      maintenance: current.mean,
      weightedIntake: null,
      dailySlope: null,
      weeklyLoss: null,
      sampleSize: null,
      spanDays: current.recentWindowDays,
      confidence: projectionConfidence(0.7),
      confidenceScore: 0.7,
      rangeLow: current.ci68Low,
      rangeHigh: current.ci68High,
      method: current.method,
      source: 'bayesian_current',
      posterior: current
    };
  }
  const bayes = freshBayesianPosterior(days);
  if (bayes) {
    const segmentMethod = bayes.segmentCount > 1
      ? ` across ${bayes.segmentCount} clean segments, excluding ${bayes.excludedDays || 0} vacation/diet-break days`
      : '';
    return {
      maintenance: bayes.mean,
      weightedIntake: null,
      dailySlope: null,
      weeklyLoss: null,
      sampleSize: bayes.nObs,
      spanDays: getAnalyticsDays(days).length,
      confidence: projectionConfidence(0.82),
      confidenceScore: 0.82,
      rangeLow: bayes.ci68Low,
      rangeHigh: bayes.ci68High,
      method: `Bayesian posterior from full-range weight-change intervals and step-adjusted intake${segmentMethod}.`,
      source: 'bayesian',
      posterior: bayes
    };
  }
  const timelinePoint = freshBayesianTimelinePoint(days);
  // update_bayes.py checks the training window's span. A 7D display can
  // still have a full rolling model ending on the selected day.
  if (Number.isFinite(timelinePoint?.mean) && timelinePoint.nObs >= 5) {
    const confidenceScore = clamp01(0.35 + Math.min(0.45, (timelinePoint.nObs || 0) / 24) + Math.max(0, 0.18 - ((timelinePoint.sigma || 180) - 150) / 700));
    return {
      maintenance: timelinePoint.mean,
      weightedIntake: null,
      dailySlope: null,
      weeklyLoss: null,
      sampleSize: timelinePoint.nObs,
      spanDays: timelinePoint.spanDays ?? days.length,
      confidence: projectionConfidence(confidenceScore),
      confidenceScore,
      rangeLow: timelinePoint.ci68Low,
      rangeHigh: timelinePoint.ci68High,
      method: `Rolling Bayesian posterior from a ${timelinePoint.windowDays || 35}-day step-aware window ending ${timelinePoint.date}${timelinePoint.segmentCount > 1 ? `, split into ${timelinePoint.segmentCount} clean segments around vacation/diet-break dates` : ''}.`,
      source: 'bayesian_timeline',
      posterior: timelinePoint
    };
  }
  const endpoint = endpointTDEEProfile(days);
  return { ...endpoint, source: 'endpoint' };
}

function historicalTDEEProfile(days = allDays) {
  const posterior = freshBayesianPosterior(days);
  if (!posterior) return workingTDEEProfile(days);
  const segmentMethod = posterior.segmentCount > 1
    ? ` across ${posterior.segmentCount} clean segments, excluding ${posterior.excludedDays || 0} vacation/diet-break days`
    : '';
  return {
    maintenance: posterior.mean,
    weightedIntake: null,
    dailySlope: null,
    weeklyLoss: null,
    sampleSize: posterior.nObs,
    spanDays: getAnalyticsDays(days).length,
    confidence: projectionConfidence(0.82),
    confidenceScore: 0.82,
    rangeLow: posterior.ci68Low,
    rangeHigh: posterior.ci68High,
    method: `Historical Bayesian posterior from full-range weight-change intervals and step-adjusted intake${segmentMethod}.`,
    source: 'bayesian_historical',
    posterior
  };
}

function observedWeightProjection(days, horizonDays = 30) {
  const weightDays = days.filter(d => d.weight);
  const trendPoints = stateSpaceWeightTrendPoints(days);
  if (trendPoints.length < 2) return null;
  const latestPoint = trendPoints[trendPoints.length - 1];
  const startPoint = trendPoints[0];
  const spanDays = Math.max(1, Math.round(latestPoint.dayOffset));
  const recentVelocity = weightedAverage(
    trendPoints.slice(1).map(point => point.trendVelocity),
    recencyWeights(Math.max(trendPoints.length - 1, 1), 0.85, 1.45)
  ) ?? latestPoint.trendVelocity ?? 0;
  const innovations = trendPoints.slice(1).map(point => point.innovation).filter(v => Number.isFinite(v));
  const residualStdDev = innovations.length
    ? Math.sqrt(innovations.reduce((sum, value) => sum + (value ** 2), 0) / innovations.length)
    : null;
  const xArr = trendPoints.map(point => point.dayOffset);
  const yArr = trendPoints.map(point => point.trendWeight);
  const weights = recencyWeights(trendPoints.length, 0.85, 1.45);
  const reg = weightedLinearRegression(xArr, yArr, weights);
  const fit = regressionFitStats(xArr, yArr, reg, weights);
  const confidenceScore = Math.max(
    0.24,
    Math.min(
      0.97,
      (Math.min(trendPoints.length, 12) / 12) * 0.34 +
      (Math.min(spanDays, 56) / 56) * 0.28 +
      Math.max(0, 1 - ((residualStdDev || fit.residualStdDev || 0) / 2.1)) * 0.22 +
      (fit.r2 || 0) * 0.16
    )
  );
  return {
    latestWeight: weightDays[weightDays.length - 1]?.weight ?? latestPoint.rawWeight,
    latestFitted: latestPoint.trendWeight,
    latestTrendWeight: latestPoint.trendWeight,
    startTrendWeight: startPoint.trendWeight,
    dailySlope: recentVelocity,
    spanDays,
    sampleSize: trendPoints.length,
    residualStdDev: residualStdDev ?? fit.residualStdDev,
    confidence: projectionConfidence(confidenceScore),
    confidenceScore,
    projectedDelta: recentVelocity * horizonDays,
    projectedWeight: latestPoint.trendWeight + (recentVelocity * horizonDays)
  };
}

function latestRollingWeightAnchor(days = allDays, window = 7) {
  const weightDays = days.filter(d => d.weight);
  if (!weightDays.length) return null;
  const rolling = rollingAvg(weightDays.map(d => d.weight), window);
  const latestIndex = rolling.length - 1;
  const latestRolling = rolling[latestIndex];
  const latestPoint = weightDays[latestIndex];
  if (latestRolling == null || !latestPoint) return null;
  return {
    date: latestPoint.date,
    weight: latestRolling,
    sampleSize: weightDays.slice(Math.max(0, latestIndex - window + 1), latestIndex + 1).filter(d => d.weight != null).length,
    window
  };
}

function bodyFatProjectionRange(targetWeight, fedTargetWeight, currentWeight, dailySlope, confidence, residualStdDev, currentDate, targetBfPct, days) {
  const confidencePadding = confidence?.cls === 'high' ? 1.1 : confidence?.cls === 'medium' ? 1.7 : 2.4;
  const residualPadding = Math.min(0.9, Math.max(0, residualStdDev || 0) * 0.35);
  const anchor = bodyCompAnchorForDate(currentDate);
  const calibration = dxaCalibrationForAnchor(anchor);
  // On the loss branch, d(BF%)/d(weight) = (fat share in % - BF%) / weight.
  // Convert the scan error to a weight margin for both target and ETA bands.
  // The two sources of error can overlap, so use the wider margin.
  const sensitivity = calibration && 100 * (1 - calibration.cutShare) - targetBfPct;
  const scanPadding = targetBfPct < anchor.bodyFatPct && sensitivity > 0
    ? calibration.errorScale * targetWeight / sensitivity : 0;
  const weightPadding = +Math.max(confidencePadding + residualPadding, scanPadding).toFixed(1);
  const cutLow = targetWeight - weightPadding;
  const cutHigh = targetWeight + weightPadding;
  const fedLow = fedTargetWeight - weightPadding;
  const fedHigh = fedTargetWeight + weightPadding;
  const slopeAbs = dailySlope < 0 ? -dailySlope : 0;
  const slopeUncertainty = confidence?.cls === 'high' ? 0.22 : confidence?.cls === 'medium' ? 0.34 : 0.48;
  const fastSlope = slopeAbs * (1 + slopeUncertainty);
  const slowSlope = slopeAbs * Math.max(0.25, 1 - slopeUncertainty);
  const central = bodyFatGoalTimeline(currentWeight, currentDate, slopeAbs, targetBfPct, days);
  const low = bodyFatGoalTimeline(currentWeight, currentDate, fastSlope, targetBfPct, days, -weightPadding);
  const high = bodyFatGoalTimeline(currentWeight, currentDate, slowSlope, targetBfPct, days, weightPadding);
  const daysLow = central.alreadyThere ? 0 : slopeAbs && low.daysToTarget != null ? Math.max(1, low.daysToTarget) : null;
  const daysHigh = central.alreadyThere ? 0 : slopeAbs ? high.daysToTarget : null;
  return {
    weightPadding,
    cutLow: +cutLow.toFixed(1),
    cutHigh: +cutHigh.toFixed(1),
    fedLow: +fedLow.toFixed(1),
    fedHigh: +fedHigh.toFixed(1),
    daysLow,
    daysHigh
  };
}

function scanTrendWeight(modelAnchor, weightDays, history) {
  const latest = weightDays.at(-1);
  // Compare averages after putting each reading on the same creatine-water basis.
  const homeWeight = { date: modelAnchor.date, weight: (modelAnchor.local && history.find(day => day.date === modelAnchor.date)?.weight) || modelAnchor.totalMass };
  const before = [...history.filter(day => day.weight && day.date < modelAnchor.date), homeWeight].slice(-7);
  const recent = [...before, ...weightDays.filter(day => day.date > modelAnchor.date)].slice(-7);
  const baseline = avg(creatineAdjustedWeightDays(before), 'weight');
  const current = avg(creatineAdjustedWeightDays(recent), 'weight');
  return {
    date: latest.date,
    weight: modelAnchor.totalMass + current - baseline + creatineScaleDeltaFromAnchor(modelAnchor.date, latest.date),
    rawWeight: avg(recent, 'weight'),
    sampleSize: recent.length,
    window: recent.length,
    source: 'DXA-calibrated 7-day average'
  };
}

function bodyCompWeightAnchor(days) {
  const scan = currentBodyCompScan(days);
  if (scan) return { date: scan.date, weight: scan.totalMass, sampleSize: 1, source: 'DXA measurement' };

  const weightDays = days.filter(day => day.weight).sort((a, b) => a.date.localeCompare(b.date));
  const latest = weightDays[weightDays.length - 1];
  const modelAnchor = bodyCompAnchorForDate(latest?.date);
  if (modelAnchor.state === 'scan' && latest.date > modelAnchor.date) {
    return scanTrendWeight(modelAnchor, weightDays, allDays);
  }
  const scanDayIndex = weightDays.findIndex(day => day.date === DXA_SCAN_SEPTEMBER.date);
  if (scanDayIndex >= 0 && latest?.date > DXA_SCAN_SEPTEMBER.date) {
    const currentWindow = weightDays.slice(-7);
    const currentAverage = avg(currentWindow, 'weight');
    const scaleState = empiricalScaleState();
    const dynamicStateAvailable = scaleState?.usableForBodyComp
      && scaleState.current?.date === latest.date
      && Number.isFinite(scaleState.current?.rollingOffsetAboveCut)
      && Number.isFinite(scaleState.bodyCompGap);
    if (dynamicStateAvailable && Number.isFinite(currentAverage)) {
      const stateAdjustment = scaleState.bodyCompGap - scaleState.current.rollingOffsetAboveCut;
      return {
        date: latest.date,
        weight: currentAverage + stateAdjustment,
        rawWeight: currentAverage,
        scaleStateAdjustment: stateAdjustment,
        scaleStateOffset: scaleState.current.rollingOffsetAboveCut,
        sampleSize: currentWindow.length,
        window: currentWindow.length,
        source: 'scale-state-adjusted 7-day average'
      };
    }
    const baselineWindow = weightDays.slice(Math.max(0, scanDayIndex - 6), scanDayIndex + 1);
    const baselineAverage = avg(baselineWindow, 'weight');
    if (Number.isFinite(baselineAverage) && Number.isFinite(currentAverage)) {
      return {
        date: latest.date,
        weight: DXA_SCAN_SEPTEMBER.totalMass + (currentAverage - baselineAverage),
        rawWeight: currentAverage,
        sampleSize: currentWindow.length,
        window: currentWindow.length,
        source: 'DXA-calibrated 7-day average'
      };
    }
  }

  return latestRollingWeightAnchor(days, 7);
}

function bodyFatTargetProjection(days, targetBfPct = 18) {
  const wp = observedWeightProjection(creatineAdjustedWeightDays(days), 1);
  const rollingAnchor = bodyCompWeightAnchor(days);
  if (!rollingAnchor) return null;
  const currentWeight = rollingAnchor.weight;
  const currentDate = latestWeightPointForScenario(days)?.date || YESTERDAY_ISO;
  const current = estimateBodyCompRangeAtWeight(currentWeight, days, currentDate);
  const latestGlycogenDay = [...days].reverse().find(d => glycogenByDate[d.date]) || null;
  const currentGlycogenState = latestGlycogenDay ? glycogenByDate[latestGlycogenDay.date] : null;
  const fedStateDelta = currentGlycogenState ? +(glycogenRefState.massLbs - currentGlycogenState.massLbs).toFixed(2) : 0;
  const dailySlope = wp?.dailySlope ?? null;
  const timeline = bodyFatGoalTimeline(currentWeight, currentDate, dailySlope == null ? null : -dailySlope, targetBfPct, days);
  const targetWeights = bodyFatTargetWeightsFromCurrent(current, targetBfPct, days, timeline.projectedDate);
  const cutStateTarget = targetWeights.cutStateTarget;
  const fedStateTarget = targetWeights.fedStateTarget;
  if (!Number.isFinite(cutStateTarget) || !Number.isFinite(fedStateTarget)) return null;
  const targetWeight = bodyCompAnchorIsFed(bodyCompAnchorForDate(current.anchorDate))
    ? fedStateTarget
    : cutStateTarget;
  const fedStateTargetWeight = fedStateTarget;
  const confidence = wp?.confidence ?? projectionConfidence(0.2);
  const range = bodyFatProjectionRange(cutStateTarget, fedStateTargetWeight, currentWeight, dailySlope, confidence, wp?.residualStdDev, currentDate, targetBfPct, days);
  return {
    ...timeline,
    targetWeight,
    cutStateTargetWeight: +cutStateTarget.toFixed(1),
    fedStateTargetWeight: +fedStateTargetWeight.toFixed(1),
    targetRange: range,
    currentBfPct: current.bodyFatPct,
    currentBfLow: rollingAnchor.source === 'DXA measurement' ? current.bodyFatPct : current.bodyFatPctLow,
    currentBfHigh: rollingAnchor.source === 'DXA measurement' ? current.bodyFatPct : current.bodyFatPctHigh,
    targetBfPct,
    currentWeight,
    currentWeightAnchor: rollingAnchor.source || '7-day average',
    anchorDate: current.anchorDate,
    currentWeightAnchorDate: rollingAnchor?.date || currentDate,
    currentWeightAnchorSampleSize: rollingAnchor?.sampleSize || null,
    currentGlycogenState,
    fedStateDelta: current.anchorDate >= DXA_SCAN_SEPTEMBER.date
      ? bodyCompFedDelta(bodyCompAnchorForDate(current.anchorDate))
      : fedStateDelta,
    creatineWater: current.creatineWater || 0,
    fullCreatineWater: CREATINE_FULL_WATER_LBS,
    scanStateGap: targetWeights.scanStateGap,
    dailySlope,
    confidence
  };
}

function rollingAverageWeightPace(days = getAnalyticsDays(), lookbackDays = 28, window = 7) {
  const weightDays = days.filter(d => d.weight).sort((a, b) => a.date.localeCompare(b.date));
  if (weightDays.length < window * 2) return null;
  const latestWindow = weightDays.slice(-window);
  const latestDate = latestWindow[latestWindow.length - 1].date;
  const comparisonDate = addDaysToDate(latestDate, -lookbackDays);
  const priorWindow = weightDays.filter(d => d.date <= comparisonDate).slice(-window);
  if (priorWindow.length < window) return null;
  const currentWeight = avg(latestWindow, 'weight');
  const priorWeight = avg(priorWindow, 'weight');
  const priorDate = priorWindow[priorWindow.length - 1].date;
  const spanDays = Math.max(1, daysBetweenDates(priorDate, latestDate));
  return {
    currentWeight,
    priorWeight,
    latestDate,
    priorDate,
    spanDays,
    weeklyLoss: ((priorWeight - currentWeight) / spanDays) * 7
  };
}

function yearEndBodyFatRunway(days = getAnalyticsDays(), targetBfPct = WORKING_BODY_FAT_PCT, deadline = DEFAULT_BODY_FAT_DEADLINE, finalDeadline = deadline === DEFAULT_BODY_FAT_DEADLINE ? '2026-12-31' : deadline) {
  const analyticsDays = baselineAnalyticsDays(getAnalyticsDays(days));
  const rollingAnchor = bodyCompWeightAnchor(analyticsDays);
  const latestWeightPoint = latestWeightPointForScenario(analyticsDays);
  if (!rollingAnchor || !latestWeightPoint) return null;

  const currentDate = latestWeightPoint.date;
  const current = estimateBodyCompAtWeight(rollingAnchor.weight, analyticsDays, currentDate);
  const targetWeights = bodyFatTargetWeightsFromCurrent(current, targetBfPct, analyticsDays, deadline);
  const targetWeight = bodyCompAnchorIsFed(bodyCompAnchorForDate(current.anchorDate))
    ? targetWeights.fedStateTarget
    : targetWeights.cutStateTarget;
  if (!Number.isFinite(targetWeight)) return null;

  const daysRemaining = Math.max(0, daysBetweenDates(currentDate, deadline));
  const weightRemaining = Math.max(0, rollingAnchor.weight - targetWeight);
  const alreadyThere = current.bodyFatPct <= targetBfPct + 1e-10;
  const tissueWeightRemaining = alreadyThere ? 0 : Math.max(0,
    current.tissueWeight - (targetWeight - creatineScaleAdjustmentForDate(deadline)));
  const requiredWeeklyLoss = daysRemaining > 0 ? (tissueWeightRemaining / daysRemaining) * 7 : null;
  const requiredDailyDeficit = daysRemaining > 0 ? (tissueWeightRemaining * 3500) / daysRemaining : null;
  const pace = rollingAverageWeightPace(creatineAdjustedWeightDays(analyticsDays), 28, 7);
  const actualWeeklyLoss = pace?.weeklyLoss ?? null;
  const actualDailyDeficit = Number.isFinite(actualWeeklyLoss) ? actualWeeklyLoss * 500 : null;
  const timeline = bodyFatGoalTimeline(rollingAnchor.weight, currentDate, actualWeeklyLoss == null ? null : actualWeeklyLoss / 7, targetBfPct, analyticsDays);
  const projectedDate = timeline.projectedDate;
  const bufferDays = projectedDate ? daysBetweenDates(projectedDate, deadline) : null;
  const currentTdee = freshCurrentTDEE(getAnalyticsDays());
  const tdeeProfile = currentTdee
    ? { maintenance: currentTdee.mean, rangeLow: currentTdee.ci68Low, rangeHigh: currentTdee.ci68High }
    : workingTDEEProfile(analyticsDays);
  const effectiveCalorieTarget = Number.isFinite(requiredDailyDeficit)
    ? Math.round(tdeeProfile.maintenance - requiredDailyDeficit)
    : null;
  const dailyAdjustment = Number.isFinite(requiredDailyDeficit) && Number.isFinite(actualDailyDeficit)
    ? Math.max(0, Math.round(requiredDailyDeficit - actualDailyDeficit))
    : null;

  let status = 'adjustment';
  if (alreadyThere) status = 'achieved';
  else if (actualWeeklyLoss != null && requiredWeeklyLoss != null && actualWeeklyLoss >= requiredWeeklyLoss * 1.15) status = 'on-track';
  else if (actualWeeklyLoss != null && requiredWeeklyLoss != null && actualWeeklyLoss >= requiredWeeklyLoss * 0.85) status = 'narrow';

  return {
    targetBfPct,
    deadline,
    finalDeadline,
    finalBufferDays: Math.max(0, daysBetweenDates(deadline, finalDeadline)),
    status,
    currentBfPct: current.bodyFatPct,
    currentWeight: rollingAnchor.weight,
    currentWeightDate: rollingAnchor.date,
    anchorDate: current.anchorDate,
    targetWeight: +targetWeight.toFixed(1),
    targetCutWeight: Number.isFinite(targetWeights.cutStateTarget) ? +targetWeights.cutStateTarget.toFixed(1) : null,
    targetFedWeight: Number.isFinite(targetWeights.fedStateTarget) ? +targetWeights.fedStateTarget.toFixed(1) : null,
    daysRemaining,
    weightRemaining,
    tissueWeightRemaining,
    requiredWeeklyLoss,
    actualWeeklyLoss,
    requiredDailyDeficit,
    effectiveCalorieTarget,
    maintenance: tdeeProfile.maintenance,
    dailyAdjustment,
    projectedDate,
    daysToTarget: timeline.daysToTarget,
    bufferDays,
    paceSpanDays: pace?.spanDays ?? null,
    creatineWater: current.creatineWater || 0
  };
}

function scaleNoiseAssessment(days = allDays, sleep = sleepData) {
  const weightDays = days.filter(d => d.weight);
  if (!weightDays.length) return null;

  const latestWeightDay = weightDays[weightDays.length - 1];
  const date = latestWeightDay.date;
  const priorDate = prevDay(date);
  const latestSleep = sleepByDate[date] || sleep.find(d => d.date === date) || null;
  const latestRecovery = recoveryByDate[date] || null;
  const latestRolling = latestRollingWeightAnchor(days, 7);
  const rollingWeight = latestRolling?.weight ?? null;
  const deltaVsRolling = rollingWeight == null ? null : latestWeightDay.weight - rollingWeight;
  const glycogen = glycogenByDate[date] || null;
  const priorGlycogen = glycogenByDate[priorDate] || null;
  const glycogenDelta = glycogen && priorGlycogen ? +(glycogen.massLbs - priorGlycogen.massLbs).toFixed(2) : 0;
  const creatineWater = creatineScaleAdjustmentForDate(date);
  const priorCreatineWater = creatineScaleAdjustmentForDate(priorDate);
  const creatineDelta = +(creatineWater - priorCreatineWater).toFixed(2);
  const priorMacro = macroByDate[priorDate] || null;
  const latestMacro = macroByDate[date] || latestWeightDay || null;
  const drivers = [];
  let noiseScore = 0;

  function addDriver(label, detail, points) {
    if (!points || points <= 0) return;
    noiseScore += points;
    drivers.push({ label, detail, points });
  }

  if (Math.abs(deltaVsRolling ?? 0) >= 1.25) {
    addDriver(
      'Scale jump',
      `${deltaVsRolling > 0 ? '+' : ''}${weightLabel(deltaVsRolling)} vs 7d avg`,
      Math.min(18, 8 + Math.abs(deltaVsRolling) * 4)
    );
  }
  if (Math.abs(glycogenDelta) >= 0.35) {
    addDriver(
      'Glycogen/water',
      `${glycogenDelta > 0 ? '+' : ''}${weightLabel(glycogenDelta, 2)} since prior day`,
      Math.min(18, 7 + Math.abs(glycogenDelta) * 10)
    );
  }
  if (creatineDelta > 0.03) {
    addDriver('Creatine ramp', `+${weightLabel(creatineDelta, 2)} modeled today`, 12);
  }
  if (priorMacro?.drinks) {
    addDriver('Alcohol', 'previous night', 20);
  }
  if (latestSleep?.perf != null && latestSleep.perf < 55) {
    addDriver('Poor recovery', `${Math.round(latestSleep.perf)}% sleep score`, latestSleep.perf < 40 ? 16 : 11);
  } else if (latestRecovery?.recovery != null && latestRecovery.recovery < 40) {
    addDriver('Poor recovery', `${Math.round(latestRecovery.recovery)}% WHOOP recovery`, 12);
  }
  if (latestSleep?.hours != null && latestSleep.hours < 5.5) {
    addDriver('Short sleep', `${latestSleep.hours.toFixed(1)}h`, 8);
  }
  if (priorMacro?.lifting === 'Y') {
    addDriver('Training load', 'lift day before weigh-in', 7);
  }
  if (vacationDates.includes(date) || vacationDates.includes(priorDate)) {
    addDriver('Vacation tag', 'range marked as atypical', 14);
  }
  if ((priorMacro?.carbs ?? 0) >= 190) {
    addDriver('Higher carbs', `${Math.round(priorMacro.carbs)}g prior day`, 7);
  }

  noiseScore = Math.round(Math.min(100, Math.max(0, noiseScore)));
  const trustScore = Math.round(100 - noiseScore);
  const cls = trustScore >= 72 ? 'high' : trustScore >= 52 ? 'medium' : 'low';
  const noiseLabel = noiseScore < 22
    ? 'Quiet'
    : noiseScore < 45
      ? 'Some noise'
      : noiseScore < 68
        ? 'Noisy'
        : 'Very noisy';
  const trustLabel = cls === 'high' ? 'High trust' : cls === 'medium' ? 'Moderate trust' : 'Low trust';
  const topDrivers = drivers.sort((a, b) => b.points - a.points).slice(0, 4);

  return {
    date,
    latestWeight: latestWeightDay.weight,
    rollingWeight,
    deltaVsRolling,
    noiseScore,
    trustScore,
    cls,
    noiseLabel,
    trustLabel,
    topDrivers,
    creatineWater,
    glycogenLoadPct: glycogen?.loadPct ?? null,
    latestMacro
  };
}

function directionalSignal(value, threshold = 0.25) {
  if (!Number.isFinite(value)) return 'unknown';
  if (value > threshold) return 'down';
  if (value < -threshold) return 'up';
  return 'flat';
}

function modelAgreementSummary(days, sleep) {
  const trendReality = weightTrendReality(days);
  const adjustedReality = adjustedWeightReality(days);
  const activeTdee = historicalTDEEProfile(days);
  const fullBayes = freshBayesianPosterior(getAnalyticsDays());
  const stability = tdeeStabilityProfile();
  const signals = [
    { label: 'Deficit math', value: trendReality?.expectedLoss ?? null },
    { label: 'Filtered trend', value: trendReality?.actualLoss ?? null },
    { label: 'Fed-state trend', value: adjustedReality?.adjustedLoss ?? null }
  ].map(signal => ({ ...signal, direction: directionalSignal(signal.value) }))
   .filter(signal => signal.direction !== 'unknown');

  if (signals.length < 2) {
    return {
      cls: 'warn',
      value: 'Need more data',
      sub: 'Need at least two weigh-ins before the models can be compared.',
      tiny: 'Agreement uses deficit-implied loss, filtered trend, fed-state comparable trend, and the active TDEE anchor.'
    };
  }

  const counts = signals.reduce((acc, signal) => {
    acc[signal.direction] = (acc[signal.direction] || 0) + 1;
    return acc;
  }, {});
  const majorityDirection = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  const aligned = signals.filter(signal => signal.direction === majorityDirection).length;
  const fullGap = fullBayes ? activeTdee.maintenance - fullBayes.mean : null;
  const tdeeAligned = !fullBayes || Math.abs(fullGap) <= 180 || activeTdee.source === 'bayesian';

  let cls = 'warn';
  let value = 'Mixed';
  if (aligned === signals.length && tdeeAligned) {
    cls = 'good';
    value = majorityDirection === 'down' ? 'Strongly aligned' : majorityDirection === 'flat' ? 'Broadly flat' : 'Aligned upward';
  } else if (aligned <= 1 || (!tdeeAligned && aligned === 2 && signals.length === 2)) {
    cls = 'bad';
    value = 'Divergent';
  }

  const directionCopy = majorityDirection === 'down'
    ? 'cut is still trending down'
    : majorityDirection === 'flat'
      ? 'range looks mostly flat'
      : 'recent range is drifting up';
  const signalLine = signals.map(signal => `${signal.label}: ${signal.direction}`).join(' · ');
  const tdeeLine = fullBayes
    ? `Active TDEE ${energyLabel(activeTdee.maintenance)} vs full-range Bayes ${fullGap >= 0 ? '+' : '−'}${energyLabel(Math.abs(fullGap))}`
    : `Active TDEE source: ${activeTdee.source}`;

  return {
    cls,
    value,
    sub: `${directionCopy}; ${aligned}/${signals.length} core signals point the same way.`,
    tiny: `${signalLine} · ${tdeeLine}${stability ? ` · ${stability.status}` : ''}`
  };
}

function deficitProjection(days, horizonDays = 30) {
  if (!days.length) return null;
  const paceDays = recentContiguousBaselineDays(days, 28);
  if (!paceDays.length) return null;
  const latestAnalyticsDate = getAnalyticsDays().at(-1)?.date || null;
  const paceEndDate = paceDays.at(-1)?.date || null;
  const profile = paceEndDate && paceEndDate === latestAnalyticsDate
    ? workingTDEEProfile(getAnalyticsDays())
    : workingTDEEProfile(paceDays);
  const rangeTdee = profile.maintenance;
  const avgIntake = avgEffectiveCalories(paceDays);
  const avgDeficit = avgIntake == null ? null : rangeTdee - avgIntake;
  if (avgDeficit == null) return null;
  return {
    avgDeficit,
    avgIntake,
    maintenance: rangeTdee,
    intakeDays: paceDays.length,
    startDate: paceDays[0].date,
    endDate: paceDays.at(-1).date,
    confidence: projectionConfidence(Math.min(1, paceDays.length / 28)),
    projectedLoss: (avgDeficit * horizonDays) / 3500,
    tdeeSource: profile.source
  };
}

function sleepTargetProjection(sleep, horizonNights = 14) {
  if (!sleep.length) return null;
  const hitRate = pct(sleep.filter(d => d.perf >= goals.sleepPerf).length, sleep.length);
  return {
    avgPerf: avgOrNull(sleep, 'perf'),
    hitRate,
    horizonNights,
    confidence: projectionConfidence(Math.min(1, sleep.length / 21)),
    expectedHits: Math.round((hitRate / 100) * horizonNights)
  };
}

function topAssociatedFoods(days, predicate, limit = 3) {
  if (!days.length) return [];
  const subset = days.filter(predicate);
  if (!subset.length) return [];
  const overallCounts = new Map();
  const subsetCounts = new Map();
  days.forEach(day => {
    foodsForDay(day).forEach(food => overallCounts.set(food, (overallCounts.get(food) || 0) + 1));
  });
  subset.forEach(day => {
    foodsForDay(day).forEach(food => subsetCounts.set(food, (subsetCounts.get(food) || 0) + 1));
  });
  return [...subsetCounts.entries()]
    .map(([food, subsetCount]) => {
      const overallCount = overallCounts.get(food) || 0;
      const subsetRate = subsetCount / subset.length;
      const overallRate = overallCount / days.length;
      return { food, subsetCount, overallCount, lift: subsetRate - overallRate, subsetRate, overallRate };
    })
    .filter(item => item.subsetCount >= 2 && item.lift > 0)
    .sort((a, b) => (b.lift - a.lift) || (b.subsetCount - a.subsetCount))
    .slice(0, limit)
    .map(item => ({
      ...item,
      liftPoints: Math.round(item.lift * 100)
    }));
}

function formatFoodAssoc(item) {
  return `${item.food} (+${item.liftPoints}pp, n=${item.subsetCount})`;
}

function foodPatternSummary(days) {
  const onTrack = days.filter(overallOnTrack);
  const overTarget = days.filter(d => dayCalorieScore(d)?.above);
  const poorNextSleepDays = days.filter(d => {
    const nextSleep = sleepByDate[nextDayStr(d.date)];
    return nextSleep && nextSleep.perf < goals.sleepPerf;
  });
  const strongProteinDays = days.filter(d => hitProteinFloor(d));
  return {
    onTrackFoods: topAssociatedFoods(days, d => onTrack.includes(d)),
    overTargetFoods: topAssociatedFoods(days, d => overTarget.includes(d)),
    poorNextSleepFoods: topAssociatedFoods(days, d => poorNextSleepDays.includes(d)),
    strongProteinFoods: topAssociatedFoods(days, d => strongProteinDays.includes(d)),
    stapleFoods: topFoodsForDays(days),
    onTrackCount: onTrack.length,
    overTargetCount: overTarget.length,
    poorNextSleepCount: poorNextSleepDays.length,
    strongProteinCount: strongProteinDays.length
  };
}

function getLagMetrics(days, sleep) {
  const { afterDrink, afterClean } = drinkSleepCohorts(days, sleep);
  const afterDrinkAvg = avgOrNull(afterDrink.map(v => ({ v })), 'v');
  const afterCleanAvg = avgOrNull(afterClean.map(v => ({ v })), 'v');
  const poorSleepPairs = sleepIntakePairs(days, sleep);
  const poorSleepDays = poorSleepPairs.filter(pair => pair.perf < goals.sleepPerf);
  const goodSleepDays = poorSleepPairs.filter(pair => pair.perf >= goals.sleepPerf);
  const poorSleepNextDayAvg = avgOrNull(poorSleepDays.map(pair => ({ v: pair.intake })), 'v');
  const goodSleepNextDayAvg = avgOrNull(goodSleepDays.map(pair => ({ v: pair.intake })), 'v');
  const nextDayCalCorr = pearson(poorSleepPairs.map(pair => pair.perf), poorSleepPairs.map(pair => pair.intake));
  const bedtimeCorr = pearson(sleep.map(normalizedBedtimeHour), sleep.map(day => day.perf));
  const nextDayWeightMoves = days.map((day, idx) => {
    if (idx >= days.length - 1 || day.weight == null || days[idx + 1].weight == null) return null;
    if (days[idx + 1].date !== nextDayStr(day.date)) return null;
    return { lift: day.lifting === 'Y', delta: days[idx + 1].weight - day.weight };
  }).filter(Boolean);
  const liftFollowUps = nextDayWeightMoves.filter(move => move.lift).map(move => move.delta);
  const restFollowUps = nextDayWeightMoves.filter(move => !move.lift).map(move => move.delta);
  const liftNextDayWeightAvg = avgOrNull(liftFollowUps.map(v => ({ v })), 'v');
  const restNextDayWeightAvg = avgOrNull(restFollowUps.map(v => ({ v })), 'v');
  return {
    afterDrinkCount: afterDrink.length,
    afterCleanCount: afterClean.length,
    afterDrinkAvg,
    afterCleanAvg,
    drinkSleepGap: afterDrinkAvg != null && afterCleanAvg != null ? afterCleanAvg - afterDrinkAvg : null,
    bedtimeCorr,
    nextDayCalCorr,
    poorSleepNextDayAvg,
    goodSleepNextDayAvg,
    poorSleepNextDayGap: poorSleepNextDayAvg != null && goodSleepNextDayAvg != null ? poorSleepNextDayAvg - goodSleepNextDayAvg : null,
    nextDayCalSample: poorSleepPairs.length,
    liftNextDayWeightAvg,
    restNextDayWeightAvg,
    liftNextDayWeightGap: liftNextDayWeightAvg != null && restNextDayWeightAvg != null ? liftNextDayWeightAvg - restNextDayWeightAvg : null,
    liftWeightSample: nextDayWeightMoves.length
  };
}

function plateauNoiseAssessment(days, sleep) {
  const posterior = plateauWaterPosterior(days, sleep);
  if (!posterior) {
    return {
      status: 'unclear',
      cls: 'warn',
      title: 'Not enough weight signal yet',
      text: 'Need at least two weigh-ins in this range before the dashboard can separate true plateau risk from normal water noise.'
    };
  }
  const alignedContext = posterior.alignedContext || recentScaleContext(days, 28);
  const expectedLoss = alignedContext?.expectedLoss ?? posterior.expectedLoss;
  const actualLoss = alignedContext?.actualLoss ?? posterior.actualLoss;
  const shortfall = Math.max(0, expectedLoss - actualLoss);
  const { residualAbs, probabilities, topState, confidence } = posterior;
  const posteriorLine = `Posterior split: ${Math.round((probabilities.noise || 0) * 100)}% water/noise, ${Math.round((probabilities.plateau || 0) * 100)}% plateau, ${Math.round((probabilities.on_track || 0) * 100)}% on-track, ${Math.round((probabilities.small_signal || 0) * 100)}% weak-signal.`;
  const alignedLine = alignedContext
    ? `Across the same ${alignedContext.spanDays}-day aligned window used by Scale Context, deficit math implies ${weightLabel(Math.abs(expectedLoss))} ${expectedLoss >= 0 ? 'of loss' : 'of gain'} while the filtered trend shows ${weightLabel(Math.abs(actualLoss))} ${actualLoss >= 0 ? 'of loss' : 'of gain'}.`
    : '';
  if (alignedContext && alignedContext.gap > 0.35) {
    return {
      status: 'on_track',
      cls: 'good',
      title: 'The recent scale trend is ahead of the deficit path',
      text: `${alignedLine} The extra ${weightLabel(alignedContext.gap)} may include favorable water/noise, so it is not counted as confirmed additional fat loss.`,
      confidence,
      posterior,
      alignedContext
    };
  }
  if (topState === 'small_signal' || expectedLoss <= 0.5) {
    return {
      status: 'small_signal',
      cls: 'warn',
      title: 'The deficit signal is still small',
      text: `${alignedLine || `The logged deficit only implies about ${weightLabel(Math.abs(expectedLoss))} of movement in this range.`} Flat scale action can still be normal noise. ${posteriorLine}`,
      confidence,
      posterior,
      alignedContext
    };
  }
  if (topState === 'on_track') {
    return {
      status: 'on_track',
      cls: 'good',
      title: 'This does not look like a real plateau',
      text: `${alignedLine || `The filtered scale trend is showing ${weightLabel(Math.abs(actualLoss))} of loss versus ${weightLabel(Math.abs(expectedLoss))} implied by the logged deficit.`} The two are close enough to be on-track. ${posteriorLine}`,
      confidence,
      posterior,
      alignedContext
    };
  }
  if (topState === 'noise') {
    return {
      status: 'noise',
      cls: 'warn',
      title: 'This looks more like noise than a true stall',
      text: `${alignedLine || `The scale is lagging the logged deficit by ${weightLabel(Math.abs(shortfall))}.`} The aligned shortfall is ${weightLabel(shortfall)}, while residual non-fat movement is ${weightLabel(residualAbs)}. Recovery and training noise may be masking part of the fat-loss signal. ${posteriorLine}`,
      confidence,
      posterior,
      alignedContext
    };
  }
  return {
    status: 'plateau',
    cls: 'bad',
    title: 'This may be a real plateau signal',
    text: `${alignedLine || `The logged deficit implies about ${weightLabel(Math.abs(expectedLoss))} of loss, but the filtered trend only shows ${weightLabel(Math.abs(actualLoss))}.`} There is not much residual noise left to explain the ${weightLabel(shortfall)} shortfall. ${posteriorLine}`,
    confidence,
    posterior,
    alignedContext
  };
}

function getDriverRanking(days, sleep) {
  const lag = getLagMetrics(days, sleep);
  const liftDays = days.filter(d => d.lifting === 'Y');
  const restDays = days.filter(d => d.lifting !== 'Y');
  const liftProteinDiff = (avgOrNull(liftDays, 'protein') ?? 0) - (avgOrNull(restDays, 'protein') ?? 0);
  return [
    {
      title: 'Alcohol has the biggest direct sleep penalty',
      score: Math.abs(lag.drinkSleepGap ?? 0),
      text: `${lag.afterDrinkAvg?.toFixed(1) ?? '—'}% on drink-following mornings vs ${lag.afterCleanAvg?.toFixed(1) ?? '—'}% after clean nights`,
      sample: `n=${lag.afterDrinkCount} drink-following mornings / ${lag.afterCleanCount} clean mornings`
    },
    {
      title: 'Later bedtimes strongly drag sleep quality',
      score: Math.abs(lag.bedtimeCorr),
      text: `r=${lag.bedtimeCorr.toFixed(2)} between normalized bedtime and same-night sleep performance`,
      sample: `n=${sleep.length}`
    },
    {
      title: 'Sleep and waking-day intake',
      score: Math.abs(lag.poorSleepNextDayGap ?? lag.nextDayCalCorr ?? 0),
      text: lag.poorSleepNextDayGap != null
        ? `${energyLabel(lag.poorSleepNextDayAvg)} after poor sleep vs ${energyLabel(lag.goodSleepNextDayAvg)} after good sleep`
        : `r=${lag.nextDayCalCorr.toFixed(2)} between sleep performance and waking-day calorie intake`,
      sample: `n=${lag.nextDayCalSample}`
    },
    {
      title: 'Lift days change fueling behavior',
      score: Math.abs(liftProteinDiff),
      text: `${liftProteinDiff >= 0 ? '+' : ''}${liftProteinDiff.toFixed(0)}g protein on lift days vs rest days`,
      sample: `n=${liftDays.length} lift / ${restDays.length} rest`
    }
  ].sort((a, b) => b.score - a.score);
}

function getOutliers(days, sleep) {
  const highCal = days.reduce((a, b) => (a.calories > b.calories ? a : b));
  const lowSleep = sleep.length ? sleep.reduce((a, b) => (a.perf < b.perf ? a : b)) : null;
  const highProtein = days.reduce((a, b) => (a.protein > b.protein ? a : b));
  const biggestWeightDrop = days.filter(d => d.weight).map((d, idx, arr) => {
    if (!idx) return null;
    return { date: d.date, delta: d.weight - arr[idx - 1].weight };
  }).filter(Boolean).sort((a, b) => a.delta - b.delta)[0];
  return { highCal, lowSleep, highProtein, biggestWeightDrop };
}

function getWeekdayPatternText(sleep) {
  const averages = dayOfWeekAverages(sleep);
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const best = averages.indexOf(Math.max(...averages));
  const valid = averages.map((v, i) => ({ v, i })).filter(x => x.v > 0);
  const worst = valid.length ? valid.sort((a, b) => a.v - b.v)[0].i : 0;
  return `${labels[best]} is strongest at ${averages[best].toFixed(1)}%; ${labels[worst]} is weakest at ${averages[worst].toFixed(1)}%.`;
}

function recommendationList(current, previous, days, sleep) {
  const recs = [];
  const phase = overviewPhase(days.at(-1)?.date);
  if (phase === 'maintenance') {
    return [{ title: 'Maintenance through Dec 31', text: 'The cut ended Dec 29. The Dec 31 DXA is the planned baseline for the January Build phase.' }];
  }
  if (phase === 'build') {
    const scores = days.filter(d => d.date >= BUILD_START).map(dayCalorieScore).filter(Boolean);
    const count = key => scores.filter(s => s[key]).length;
    return [{ title: 'Build calorie targets', text: scores.length
      ? `${count('hit')} days in range, ${count('below')} below and ${count('above')} above, including drinks. Review weekly weight pace before adjusting the plan.`
      : 'Waiting for complete intake logs and a maintenance estimate.' }];
  }
  const lag = getLagMetrics(days, sleep);
  const drinkGap = lag.drinkSleepGap ?? 0;
  const trendReality = weightTrendReality(days);
  const plateau = plateauNoiseAssessment(days, sleep);
  if (drinkGap > 15 && current.drinkNights > 0) recs.push({ title: 'Cut drink nights first', text: `They are costing roughly ${drinkGap.toFixed(1)} sleep-performance points the next morning.` });
  if (current.bedtimeHitRate < 45) recs.push({ title: 'Move bedtime earlier', text: `Bedtime goal hit rate is only ${current.bedtimeHitRate.toFixed(0)}%, which is likely suppressing recovery more than calories are.` });
  if (current.proteinHitRate < 70) recs.push({ title: 'Protect protein before cutting calories harder', text: `Protein goal hit rate is ${current.proteinHitRate.toFixed(0)}%; fixing that will make the cut more stable.` });
  if ((current.avgCalories ?? 0) <= goals.calories && (current.weightChange ?? 0) >= 0 && previous?.daysCount) recs.push({ title: 'Do not cut deeper yet', text: 'The range is light on weight signal despite decent calorie adherence. Keep the plan stable and reduce noise first.' });
  if ((current.avgSleepPerf ?? 0) < goals.sleepPerf && current.avgCalories && current.avgCalories > goals.calories) recs.push({ title: 'Treat sleep as an intake-control lever', text: 'Poor sleep and calorie creep are showing up together. Sleep is not secondary here.' });
  if ((trendReality.expectedLoss ?? 0) > 1 && (trendReality.actualLoss ?? 0) < ((trendReality.expectedLoss ?? 0) * 0.5)) recs.push({ title: 'The scale is lagging the math', text: `Expected loss is about ${weightValue(trendReality.expectedLoss)} ${weightUnit()} but the scale only shows ${weightValue(trendReality.actualLoss || 0)} ${weightUnit()}. Keep the plan stable and reduce water-weight noise.` });
  if (plateau.status === 'plateau') recs.push({ title: 'Sanity-check maintenance and intake accuracy', text: 'The filtered scale trend is underperforming the logged deficit without much residual noise left. This is the point to recheck maintenance and calorie logging, not just cut harder automatically.' });
  if (!recs.length) recs.push({ title: 'Stay consistent with the current setup', text: 'The range looks broadly on-track. Keep alcohol low, protein high, and bedtime steady.' });
  return recs.slice(0, 4);
}
