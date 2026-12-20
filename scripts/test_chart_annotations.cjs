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

const [rangeHighlight] = vm.runInNewContext(
  source.slice(0, source.indexOf('const macroTimelineDateKeys')),
  { Chart: { register: (...plugins) => plugins } }
);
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
