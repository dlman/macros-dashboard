const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../js/charts.js'), 'utf8');
test('chart factories run once and only for visible sections of the requested tab', () => {
  const canvas = (id, closed = false) => ({ id, closed, closest() { return this.closed; } });
  const overview = canvas('summary');
  const nutrition = canvas('daily');
  const extra = canvas('more', true);
  const mounted = [];
  const context = vm.createContext({
    Chart: { register() {} },
    document: { querySelectorAll(selector) {
      if (selector === '[data-tab-section="overview"] canvas') return [overview];
      if (selector === '[data-tab-section="nutrition"] canvas') return [nutrition, extra];
      throw new Error(selector);
    } },
    mount: element => { mounted.push(element.id); return { canvas: element }; }
  });
  vm.runInContext(source.slice(0, source.indexOf('const macroTimelineDateKeys')), context);
  const run = code => vm.runInContext(code, context);
  run("['summary', 'daily', 'more'].forEach(id => registerChart(id, mount))");
  assert.deepEqual(mounted, []);
  run("mountTabCharts('overview')");
  assert.deepEqual(mounted, ['summary']);
  run("mountTabCharts('nutrition')");
  assert.deepEqual(mounted, ['summary', 'daily']);
  extra.closed = false;
  run("mountTabCharts('nutrition'); mountTabCharts('overview')");
  assert.deepEqual(mounted, ['summary', 'daily', 'more']);
});

const core = fs.readFileSync(path.join(__dirname, '../js/core.js'), 'utf8');
const { rangeHighlightPlugin: rangeHighlight, heroPhaseBands, heroPhasePlugin } = vm.runInNewContext(
  core.slice(core.indexOf('const MAINTENANCE_START'), core.indexOf('let goals =')) +
  source.slice(0, source.indexOf('const macroTimelineDateKeys')) +
    '\n;({ rangeHighlightPlugin, heroPhaseBands, heroPhasePlugin })',
  { Chart: { register() {} }, resolvedTheme: () => 'dark' }
);

function drawPhases(dates, getPixelForValue, width = 300) {
  const fills = [];
  const titles = [];
  const dividers = [];
  const chartArea = { left: 20, right: 20 + width, top: 32, bottom: 132 };
  const ctx = {
    save() {}, restore() {}, beginPath() {}, roundRect() {}, fill() {},
    setLineDash() {}, lineTo() {}, stroke() {},
    moveTo(x) { dividers.push(x); },
    measureText(text) { return { width: text.length * 6 }; },
    fillText(text, x, y) {
      assert.ok(y < chartArea.top);
      titles.push([text, x]);
    },
    fillRect(x, y, width, height) {
      assert.equal(height, chartArea.bottom - chartArea.top);
      assert.ok(this.globalAlpha >= 0.2);
      fills.push([this.fillStyle, x, width]);
    }
  };
  heroPhasePlugin.beforeDraw({
    ctx, chartArea, scales: { x: { getPixelForValue } }, data: { labels: dates }
  }, {}, { bands: heroPhaseBands(dates) });
  return { fills, titles, dividers };
}

const yearEnd = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
test('maintenance covers the DXA day and ends halfway between Dec 31 and Jan 1', () => {
  const { fills, titles, dividers } = drawPhases(yearEnd, i => 20 + i * 200, 600);
  assert.deepEqual(fills, [['#bd9bff', 20, 300], ['#ff955e', 320, 300]]);
  assert.deepEqual(titles, [
    ['2026 · Maintenance', 170], ['2027 · Maingain / lean bulk', 470], ['Jan 1', 320]
  ]);
  assert.deepEqual(dividers, [320]);
});

test('the chart changes from Cut to Maintenance on Dec 29, then Build on Jan 1', () => {
  const view = drawPhases(['2026-12-27','2026-12-28','2026-12-29', ...yearEnd], i => 20 + i * 200, 1200);
  assert.deepEqual(view.fills, [['#4ba3ff',20,300],['#bd9bff',320,600],['#ff955e',920,300]]);
  assert.deepEqual(view.dividers, [320,920]);
  assert.ok(view.titles.some(([text, x]) => text === 'Dec 29' && x === 320));
  assert.ok(view.titles.some(([text, x]) => text === 'Jan 1' && x === 920));
});

test('narrow phase headers shorten or omit text without moving the boundary', () => {
  const mobile = drawPhases(yearEnd, i => 20 + i * 70, 210);
  assert.deepEqual(mobile.titles, [['2026 · Maint.', 72.5], ['2027 · Maingain', 177.5]]);
  const sliver = drawPhases(yearEnd, i => 20 + i * 196);
  assert.deepEqual(sliver.titles, [['2026 · Maintenance', 167]]);
  assert.deepEqual(sliver.dividers, [314]);
});

test('hero shading clips to the visible dates after zooming and panning', () => {
  const maintenance = drawPhases(yearEnd, i => 20 + i * 300);
  const bulk = drawPhases(yearEnd, i => 20 + (i - 2) * 300);
  assert.deepEqual(maintenance.fills, [['#bd9bff', 20, 300]]);
  assert.deepEqual(bulk.fills, [['#ff955e', 20, 300]]);
  assert.deepEqual([...maintenance.dividers, ...bulk.dividers], []);
});

test('hero shading handles a single day and leaves unconfigured years blank', () => {
  assert.deepEqual(drawPhases(['2026-12-22']).fills, [['#4ba3ff', 20, 300]]);
  assert.deepEqual(drawPhases(['2028-01-01']).fills, []);
  assert.deepEqual(drawPhases([]).fills, []);
});

const dateKeys = Array.from({ length: 335 }, (_, i) =>
  new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10)
);
const ranges = [{ start: '2026-11-14', end: '2026-11-29', label: 'Vacation 16d' }];
const markers = [
  { date: '2026-11-14', label: 'Creatine paused', color: '#afa' },
  { date: '2026-11-29', label: 'Creatine restarted', color: '#afa' }
];

for (const width of [250, 760]) {
  test(`nearby chart annotations fit without overlap at ${width}px`, () => {
    const chartArea = { left: 52, right: 52 + width, top: 0, bottom: 200 };
    const getPixelForValue = i => chartArea.left + i * width / (dateKeys.length - 1);
    const labels = [];
    const markerXs = [];
    const noop = () => {};
    const ctx = {
      save: noop, restore: noop, fillRect: noop, beginPath: noop, lineTo: noop, stroke: noop,
      setLineDash(dash) { this.dashed = dash.length > 0; },
      moveTo(x) { if (this.dashed) markerXs.push(x); },
      measureText(label) { return { width: label.length * 6 }; },
      fillText(label, x, y, maxWidth) {
        assert.equal(this.textAlign, 'left');
        labels.push({ label, left: x, right: x + Math.min(maxWidth, this.measureText(label).width), y });
      }
    };
    rangeHighlight.beforeDatasetsDraw({
      ctx, chartArea, scales: { x: { getPixelForValue } },
      options: { plugins: { rangeHighlights: { enabled: true, dateKeys, ranges, markers } } }
    });

    assert.deepEqual(labels.map(item => item.label), [...ranges, ...markers].map(item => item.label));
    markerXs.forEach((x, i) => assert.ok(Math.abs(x - getPixelForValue(dateKeys.indexOf(markers[i].date))) < 1e-8));
    assert.equal(markerXs.length, markers.length);
    labels.forEach(({ left, right }) => assert.ok(left >= chartArea.left && right <= chartArea.right));
    assert.notEqual(labels[1].y, labels[2].y);
  });
}
