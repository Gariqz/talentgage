// Run: node --experimental-strip-types tests/test_frontend_api.ts
import assert from 'node:assert/strict';
import { analyze, initialSelection, validateAnalysis } from '../frontend/src/api.ts';
import type { Analysis } from '../frontend/src/api.ts';

const requestId = 'synthetic-request';
const invalidResponse = /Respons perhitungan tidak lengkap/;
function fixture(): Analysis {
  return {
    schema_version: 1,
    request_id: requestId,
    context: { ...initialSelection, indicator_label: 'Synthetic indicator', sex_label: 'Synthetic group', scope_label: 'Synthetic scope', year: 2025, statistic_label: 'Synthetic statistic', unit: 'Synthetic unit' },
    summary: [{ key: 'mean', label: 'Synthetic mean', value: 3, display: '3', full_precision: '3' }],
    steps: Array.from({ length: 5 }, (_, i) => ({ id: i + 1, title: `Step ${i + 1}`, text: 'Synthetic explanation' })),
    audit: { global: 'Synthetic audit', active: 'Synthetic context', delta: null, comparable: false },
    provenance: { source: 'Synthetic source', pages: '1', checksum: 'synthetic', dataset_checksum: 'synthetic-data', r_version: 'Synthetic R', method: 'Fixture only; no statistics calculated' },
    overview: { cutoff: '10.000', matching: '0', total: '1', percent: '0%', groups: [{ label: 'Synthetic group', matching: '0', total: '1', fraction: '0 dari 1', reversed: 'Undefined' }] },
    distributions: ['5.000', '10.000'].map(width => ({ width, grouped_mean: '3', histogram: { width: 16, bars: 'M0 26h16v1h-16z' }, table: structuredClone(table) })),
    draws: structuredClone(table),
    dispersion: { n: '0', n_minus_one: 'Undefined' },
    three_draws: { replacement: '0', no_replacement: '0' },
    simulations: ['50', '500'].map(repeats => ({ repeats, replacement: `0 dari ${repeats}`, no_replacement: `0 dari ${repeats}` })),
    values: [{ region: 'Synthetic region', value: 3, display: '3', above: false }],
    chart: { src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5xkAAAAASUVORK5CYII=', alt: 'Synthetic image' },
  };
}
const table = {
  caption: 'Synthetic table',
  columns: [{ key: 'label', label: 'Label', numeric: false }, { key: 'value', label: 'Value', numeric: true }],
  rows: [{ label: 'Synthetic region', value: '3', included: true, missing: null }],
};
const valid = fixture();
valid.steps[1].table = structuredClone(table);
valid.steps[4].value = null;
valid.steps[4].full_precision = null;
valid.summary.push({ key: 'sd', label: 'Synthetic undefined value', value: null, display: 'Undefined', full_precision: null });
assert.equal(validateAnalysis(valid, initialSelection, requestId), valid);
const minimal = fixture();
delete minimal.chart;
delete minimal.summary[0].full_precision;
delete minimal.provenance.dataset_checksum;
assert.equal(validateAnalysis(minimal, initialSelection, requestId), minimal);
const wrapped = fixture();
wrapped.chart!.src = wrapped.chart!.src.replace('AAAANS', '\r\nAAAANS');
validateAnalysis(wrapped, initialSelection, requestId);

let rejected = 0;
function reject(path: (string | number)[], replacement: unknown, remove = false) {
  const body = fixture();
  body.steps[1].table = structuredClone(table);
  let target: object = body;
  for (const key of path.slice(0, -1)) target = Reflect.get(target, key) as object;
  const key = path.at(-1)!;
  if (remove) Reflect.deleteProperty(target, key);
  else Reflect.set(target, key, replacement);
  assert.throws(() => validateAnalysis(body, initialSelection, requestId), invalidResponse, path.join('.'));
  rejected++;
}
for (const body of [null, [], true, 1, 'payload', {}]) {
  assert.throws(() => validateAnalysis(body, initialSelection, requestId), invalidResponse);
}
for (const key of ['schema_version', 'request_id', 'context', 'summary', 'steps', 'audit', 'provenance', 'values']) reject([key], undefined, true);
reject(['schema_version'], 2);
reject(['schema_version'], '1');
reject(['request_id'], 'stale-request');
for (const key of Object.keys(initialSelection)) {
  reject(['context', key], 'mismatch');
  reject(['context', key], undefined, true);
}
for (const key of ['indicator_label', 'sex_label', 'scope_label', 'statistic_label', 'unit']) reject(['context', key], {});
for (const year of ['2025', 2026, Infinity, null]) reject(['context', 'year'], year);
for (const key of ['summary', 'steps', 'values']) {
  reject([key], {});
  reject([key, 0], null);
}
for (const key of ['key', 'label', 'display']) reject(['summary', 0, key], {});
for (const value of [NaN, Infinity, -Infinity, '3', {}, undefined]) {
  reject(['summary', 0, 'value'], value);
  reject(['audit', 'delta'], value);
  reject(['steps', 4, 'value'], value);
  reject(['values', 0, 'value'], value);
  if (typeof value !== 'string') reject(['steps', 1, 'table', 'rows', 0, 'value'], value);
}
reject(['values', 0, 'value'], null);
reject(['values', 0, 'above'], 'true');
reject(['overview', 'matching'], 0);
reject(['overview', 'groups'], []);
reject(['overview', 'groups', 0, 'reversed'], null);
reject(['distributions', 0, 'table', 'rows'], {});
reject(['draws'], null);
reject(['values', 0, 'region'], []);
reject(['values', 0, 'display'], 3);
reject(['summary', 0, 'full_precision'], 3);
reject(['steps', 4, 'full_precision'], {});
reject(['steps'], fixture().steps.slice(1));
reject(['steps'], [...fixture().steps, fixture().steps[0]]);
reject(['steps', 4, 'id'], 1);
reject(['steps', 0, 'id'], '1');
reject(['steps', 0, 'title'], {});
reject(['steps', 0, 'text'], []);
reject(['steps', 1, 'table'], null);
reject(['steps', 1, 'table', 'caption'], {});
reject(['steps', 1, 'table', 'columns'], []);
reject(['steps', 1, 'table', 'columns'], {});
reject(['steps', 1, 'table', 'columns', 0], null);
reject(['steps', 1, 'table', 'columns', 0, 'key'], 'value');
reject(['steps', 1, 'table', 'columns', 0, 'key'], '');
reject(['steps', 1, 'table', 'columns', 0, 'label'], {});
reject(['steps', 1, 'table', 'columns', 0, 'numeric'], 'true');
reject(['steps', 1, 'table', 'rows'], {});
reject(['steps', 1, 'table', 'rows', 0], []);
reject(['steps', 1, 'table', 'rows', 0, 'value'], undefined, true);
reject(['steps', 1, 'table', 'rows', 0, 'extra'], {});
for (const key of ['global', 'active']) reject(['audit', key], {});
reject(['audit', 'comparable'], 'false');
for (const key of ['source', 'pages', 'checksum', 'dataset_checksum', 'r_version', 'method']) reject(['provenance', key], {});
reject(['chart'], null);
reject(['chart', 'alt'], {});
for (const src of ['https://example.test/chart.png', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,', 'data:image/png;base64,!!!!', 'data:image/png;base64,YQ=', 'data:image/png;base64,YQ== trailing']) reject(['chart', 'src'], src);

const originalFetch = globalThis.fetch;
try {
  const signal = new AbortController().signal;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/analysis');
    assert.equal(options?.signal, signal);
    assert.equal(options?.credentials, 'same-origin');
    assert.equal(options?.method, 'POST');
    assert.deepEqual(JSON.parse(String(options?.body)), { ...initialSelection, request_id: requestId });
    return Response.json(fixture());
  };
  assert.deepEqual(await analyze(initialSelection, requestId, signal), fixture());
  globalThis.fetch = async () => Response.json({ ...fixture(), request_id: 'stale' });
  await assert.rejects(analyze(initialSelection, requestId, signal), invalidResponse);
  globalThis.fetch = async () => new Response('not JSON');
  await assert.rejects(analyze(initialSelection, requestId, signal), invalidResponse);
  globalThis.fetch = async () => Response.json({ message: 'Server explanation' }, { status: 400 });
  await assert.rejects(analyze(initialSelection, requestId, signal), { message: 'Server explanation' });
  for (const message of [{ nested: true }, ['array message'], 42, null]) {
    globalThis.fetch = async () => Response.json({ message }, { status: 500 });
    await assert.rejects(analyze(initialSelection, requestId, signal), /Hasil belum bisa diperbarui/);
  }
  globalThis.fetch = async () => Response.json({ message: false }, { status: 401 });
  await assert.rejects(analyze(initialSelection, requestId, signal), /Sesi lokal berakhir/);
  const networkError = new Error('Network unavailable');
  globalThis.fetch = async () => { throw networkError; };
  await assert.rejects(analyze(initialSelection, requestId, signal), error => error === networkError);
} finally {
  globalThis.fetch = originalFetch;
}
console.log(`Frontend API checks passed (${rejected} malformed fixtures plus root, valid, and fetch checks).`);
