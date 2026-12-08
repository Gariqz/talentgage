export type Statistic = 'mean' | 'median' | 'sd';
export type Selection = {
  dataset_id: 'jabar-2025';
  indicator: 'pencari_kerja' | 'lowongan' | 'penempatan';
  sex: 'L' | 'P' | 'Total';
  scope: 'Semua' | 'Kabupaten' | 'Kota';
  statistic: Statistic;
  denominator: 'n-1' | 'n';
};
export const initialSelection: Selection = {
  dataset_id: 'jabar-2025', indicator: 'pencari_kerja', sex: 'Total', scope: 'Semua', statistic: 'mean', denominator: 'n-1',
};
export type DataTable = {
  caption: string;
  columns: { key: string; label: string; numeric: boolean }[];
  rows: Record<string, string | number | boolean | null>[];
};
export type Step = { id: number; title: string; text: string; table?: DataTable; value?: number | null; full_precision?: string | null };
export type Analysis = {
  schema_version: number;
  request_id: string;
  context: Selection & { indicator_label: string; sex_label: string; scope_label: string; year: number; statistic_label: string; unit: string };
  summary: { key: string; label: string; value: number | null; display: string; full_precision?: string | null }[];
  steps: Step[];
  audit: { global: string; active: string; delta: number | null; comparable: boolean };
  provenance: { source: string; pages: string; checksum: string; dataset_checksum?: string; r_version: string; method: string };
  overview: { cutoff: string; matching: string; total: string; percent: string; groups: { label: string; matching: string; total: string; fraction: string; reversed: string }[] };
  distributions: { width: string; grouped_mean: string; histogram: { width: number; bars: string }; table: DataTable }[];
  draws: DataTable;
  dispersion: { n: string; n_minus_one: string };
  three_draws: { replacement: string; no_replacement: string };
  simulations: { repeats: string; replacement: string; no_replacement: string }[];
  values: { region: string; value: number; display: string; above: boolean }[];
  chart?: { src: string; alt: string };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function hasStrings(value: Record<string, unknown>, keys: string[]): boolean {
  return keys.every(key => typeof value[key] === 'string');
}
function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
function isNullableNumber(value: unknown): boolean {
  return value === null || isNumber(value);
}
function hasPrecision(value: Record<string, unknown>): boolean {
  return !('full_precision' in value) || value.full_precision === null || typeof value.full_precision === 'string';
}
function isTable(value: unknown): boolean {
  if (!isRecord(value) || typeof value.caption !== 'string' || !Array.isArray(value.columns) || !value.columns.length || !Array.isArray(value.rows)) return false;
  const keys: string[] = [];
  for (const column of value.columns) {
    if (!isRecord(column) || typeof column.key !== 'string' || !column.key || typeof column.label !== 'string' || typeof column.numeric !== 'boolean') return false;
    keys.push(column.key);
  }
  return new Set(keys).size === keys.length && value.rows.every(row => isRecord(row)
    && keys.every(key => Object.hasOwn(row, key))
    && Object.values(row).every(cell => cell === null || typeof cell === 'string' || typeof cell === 'boolean' || isNumber(cell)));
}
function isChart(value: unknown): boolean {
  if (!isRecord(value) || typeof value.src !== 'string' || typeof value.alt !== 'string' || !value.src.startsWith('data:image/png;base64,')) return false;
  // jsonlite::base64_enc wraps PNG bytes with line breaks.
  const bytes = value.src.slice('data:image/png;base64,'.length).replace(/[\r\n]/g, '');
  return bytes.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(bytes);
}

export function validateAnalysis(body: unknown, selection: Selection, requestId: string): Analysis {
  const context = isRecord(body) ? body.context : null;
  const valid = isRecord(body) && body.schema_version === 1 && typeof body.request_id === 'string' && body.request_id === requestId
    && isRecord(context)
    && hasStrings(context, ['dataset_id', 'indicator', 'sex', 'scope', 'statistic', 'denominator', 'indicator_label', 'sex_label', 'scope_label', 'statistic_label', 'unit'])
    && (['dataset_id', 'indicator', 'sex', 'scope', 'statistic', 'denominator'] as const).every(key => context[key] === selection[key])
    && context.year === 2025
    && Array.isArray(body.summary) && body.summary.every(item => isRecord(item)
      && hasStrings(item, ['key', 'label', 'display']) && isNullableNumber(item.value) && hasPrecision(item))
    && Array.isArray(body.steps) && body.steps.length === 5 && body.steps.every((step, index) => isRecord(step)
      && step.id === index + 1 && hasStrings(step, ['title', 'text'])
      && (!('table' in step) || isTable(step.table)) && (!('value' in step) || isNullableNumber(step.value)) && hasPrecision(step))
    && isRecord(body.audit) && hasStrings(body.audit, ['global', 'active'])
    && isNullableNumber(body.audit.delta) && typeof body.audit.comparable === 'boolean'
    && isRecord(body.provenance) && hasStrings(body.provenance, ['source', 'pages', 'checksum', 'r_version', 'method'])
    && (!('dataset_checksum' in body.provenance) || typeof body.provenance.dataset_checksum === 'string')
    && isRecord(body.overview) && hasStrings(body.overview, ['cutoff', 'matching', 'total', 'percent'])
    && Array.isArray(body.overview.groups) && body.overview.groups.length >= 1 && body.overview.groups.length <= 2
    && body.overview.groups.every(group => isRecord(group) && hasStrings(group, ['label', 'matching', 'total', 'fraction', 'reversed']))
    && Array.isArray(body.distributions) && body.distributions.length === 2
    && body.distributions.every(item => isRecord(item) && hasStrings(item, ['width', 'grouped_mean']) && isTable(item.table)
      && isRecord(item.histogram) && isNumber(item.histogram.width) && Number.isInteger(item.histogram.width)
      && item.histogram.width >= 16 && item.histogram.width <= 1024 && typeof item.histogram.bars === 'string'
      && item.histogram.bars.length <= 2048 && /^[Mhvz0-9 -]+$/.test(item.histogram.bars)) && isTable(body.draws)
    && isRecord(body.dispersion) && hasStrings(body.dispersion, ['n', 'n_minus_one'])
    && isRecord(body.three_draws) && hasStrings(body.three_draws, ['replacement', 'no_replacement'])
    && Array.isArray(body.simulations) && body.simulations.length === 2
    && body.simulations.every(item => isRecord(item) && hasStrings(item, ['repeats', 'replacement', 'no_replacement']))
    && Array.isArray(body.values) && body.values.every(item => isRecord(item)
      && hasStrings(item, ['region', 'display']) && isNumber(item.value) && typeof item.above === 'boolean')
    && (!('chart' in body) || isChart(body.chart));
  if (!valid) throw new Error('Respons perhitungan tidak lengkap. Hasil sebelumnya tidak diganti; coba lagi.');
  return body as Analysis;
}

export async function analyze(selection: Selection, requestId: string, signal: AbortSignal): Promise<Analysis> {
  const response = await fetch('/api/analysis', {
    method: 'POST', credentials: 'same-origin', signal,
    headers: { 'Content-Type': 'application/json', 'X-TalentGage-Request': '1' },
    body: JSON.stringify({ ...selection, request_id: requestId }),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = isRecord(body) && typeof body.message === 'string' ? body.message : '';
    throw new Error(detail || (response.status === 401 ? 'Sesi lokal berakhir. Muat ulang halaman untuk membuka sesi baru.' : 'Hasil belum bisa diperbarui. Pastikan layanan R masih berjalan, lalu coba lagi.'));
  }
  return validateAnalysis(body, selection, requestId);
}
