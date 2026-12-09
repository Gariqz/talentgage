/// <reference types="vite/client" />
import { REGIONS, type RegionType } from '../data/constants';

export type LegendItem = { label: string; color: string };
export type Region = { id: string; name: string; path: string; color: string } &
  ({ value: number; display: string } | { value: null; display: string | null });
export type Snapshot = {
  title: string;
  period: string;
  unit: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  geographyLabel: string | null;
  geographyUrl: string | null;
  note: string | null;
  legend: LegendItem[];
  regions: Region[];
  viewBox: string;
};

export const indicators = {
  tpt: {
    label: 'TPT',
    title: 'Tingkat Pengangguran Terbuka di Jawa Barat',
    period: 'Agustus 2026',
    unit: 'persen',
    symbol: '%',
    url: '/data/worker-map.json',
    cacheKey: 'talentgage:worker-map:v1',
  },
  employed: {
    label: 'Penduduk bekerja',
    title: 'Penduduk bekerja di Jawa Barat',
    period: 'Agustus 2025',
    unit: 'orang',
    symbol: 'orang',
    url: '/data/worker-map-employed.json',
    cacheKey: 'talentgage:worker-map-employed:v1',
  },
} as const;

export type Indicator = keyof typeof indicators;
export type LoadState = { status: 'error' } | { status: 'ready'; snapshot: Snapshot; cached: boolean };

export type Box = { x: number; y: number; width: number; height: number };
export type Camera = { zoom: number; x: number; y: number };
export type Anchor = { x: number; y: number; span: number };

export const overview: Camera = { zoom: 1, x: .5, y: .5 };
export const missingValue = 'Data tidak tersedia';

const maxSnapshotSize = 2_000_000; // ponytail: Small static snapshot; stream and cap bytes if the source becomes a feed.
const REGION_TYPE_MAP = new Map<string, RegionType>(REGIONS.map(region => [region.id, region.type]));

const tptDiffFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

const employedDiffFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
  signDisplay: 'exceptZero',
});

const obj = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max && !!value.trim();
const optionalText = (value: unknown, max: number) => value === null || value === '' || text(value, max);
const color = (value: unknown) => typeof value === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value);
const url = (value: unknown) => {
  if (value === null || value === '') return true;
  if (!text(value, 2048)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
};

function validViewBox(value: unknown) {
  if (!text(value, 120)) return false;
  const parts = value.trim().split(/\s*,\s*|\s+/);
  return parts.length === 4 &&
    parts.every(part => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(part) && Math.abs(Number(part)) <= 1_000_000) &&
    Number(parts[2]) > 0 && Number(parts[3]) > 0;
}

function parseSnapshot(raw: string, indicator: Indicator): Snapshot {
  if (raw.length > maxSnapshotSize) throw new Error('Snapshot terlalu besar');
  const data: unknown = JSON.parse(raw);
  const { period, unit } = indicators[indicator];
  if (!obj(data) || !text(data.title, 200) || data.period !== period || data.unit !== unit ||
      !optionalText(data.sourceLabel, 300) || !url(data.sourceUrl) || !optionalText(data.geographyLabel, 300) ||
      !url(data.geographyUrl) || !optionalText(data.note, 2000) || !validViewBox(data.viewBox) ||
      !Array.isArray(data.legend) || !data.legend.length || data.legend.length > 16 ||
      !data.legend.every(item => obj(item) && text(item.label, 120) && color(item.color)) ||
      !Array.isArray(data.regions) || !data.regions.length || data.regions.length > 100 ||
      !data.regions.every(region => obj(region) && text(region.id, 64) && text(region.name, 150) &&
        text(region.path, 180_000) && /^[Mm][MmZzLlHhVvCcSsQqTtAaEe\d+.,\s-]+$/.test(region.path) && color(region.color) &&
        (region.value === null ? optionalText(region.display, 100) : typeof region.value === 'number' &&
          Number.isFinite(region.value) && region.value >= 0 && text(region.display, 100))) ||
      new Set(data.regions.map(region => region.id)).size !== data.regions.length) {
    throw new Error('Format snapshot tidak sesuai');
  }
  return data as Snapshot;
}

export const regionValue = (region: Region) => region.value === null ? missingValue : region.display;

export const matches = (region: Region, query: string) => query.toLocaleLowerCase('id').trim().split(/\s+/)
  .every(word => region.name.toLocaleLowerCase('id').includes(word));

export function regionTypeOf(region: Pick<Region, 'id' | 'name'>): RegionType {
  return REGION_TYPE_MAP.get(region.id) ?? (region.name.startsWith('Kota ') ? 'Kota' : 'Kabupaten');
}

export function formatComparisonDiff(indicator: Indicator, primary: Region, secondary: Region): string | null {
  if (primary.value === null || secondary.value === null) return null;
  const diff = primary.value - secondary.value;
  if (indicator === 'tpt') {
    const rounded = Math.round(diff * 100) / 100;
    return `${tptDiffFormatter.format(Object.is(rounded, -0) ? 0 : rounded)}% poin`;
  }
  const rounded = Math.round(diff);
  return `${employedDiffFormatter.format(Object.is(rounded, -0) ? 0 : rounded)} orang`;
}

export async function loadSnapshot(indicator: Indicator, signal: AbortSignal): Promise<LoadState> {
  const { url: snapshotUrl, cacheKey } = indicators[indicator];
  const response = await fetch(snapshotUrl, { signal, mode: 'same-origin' }).catch(() => null);
  if (!response) {
    if (signal.aborted) return { status: 'error' };
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) return { status: 'ready', snapshot: parseSnapshot(raw, indicator), cached: true };
    } catch { /* Storage is optional. */ }
    return { status: 'error' };
  }
  if (!response.ok || Number(response.headers.get('content-length')) > maxSnapshotSize) return { status: 'error' };
  const raw = await response.text();
  if (signal.aborted) return { status: 'error' };
  const snapshot = parseSnapshot(raw, indicator);
  try { localStorage.setItem(cacheKey, raw); } catch { /* Snapshot still works without storage. */ }
  return { status: 'ready', snapshot, cached: false };
}

export const keepCenter = (position: number, zoom: number) => Math.max(.5 / zoom, Math.min(1 - .5 / zoom, position));
export const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export function labelAnchor(path: SVGPathElement): Anchor {
  const { x, y, width, height } = path.getBBox();
  const cx = x + width / 2, cy = y + height / 2;
  if (!path.isPointInFill || path.isPointInFill(new DOMPoint(cx, cy))) return { x: cx, y: cy, span: width };
  // ponytail: Sample the drawn path, not administrative coordinates. Use precomputed interior anchors if geometry grows substantially.
  for (const radius of [.1, .2, .3, .4]) {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = cx + width * dx * radius, py = cy + height * dy * radius;
      if (path.isPointInFill(new DOMPoint(px, py))) return { x: px, y: py, span: width };
    }
  }
  return { x: cx, y: cy, span: width };
}

export function mapLabels(regions: Region[], anchors: Record<string, Anchor>, frame: Box, scale: number, zoom: number, selected?: Region, preview?: Region) {
  const printed: { id: string; name: string; anchor: Anchor; box: Box; active: boolean }[] = [];
  if (!scale) return printed;
  const lead = preview?.id === selected?.id ? [selected] : [selected, preview];
  for (const region of [...lead, ...regions]) {
    if (!region || printed.some(label => label.id === region.id)) continue;
    const anchor = anchors[region.id];
    if (!anchor || anchor.x < frame.x || anchor.x > frame.x + frame.width || anchor.y < frame.y || anchor.y > frame.y + frame.height) continue;
    const active = lead.includes(region);
    const name = active || zoom > 1 ? region.name : region.name.replace(/^Kabupaten /, '');
    const width = (name.length * (active ? 7.2 : 6.2) + 14) / scale, height = 21 / scale;
    if (width > frame.width || height > frame.height || (!active && width > anchor.span * 1.15)) continue;
    const x = Math.max(frame.x, Math.min(frame.x + frame.width - width, anchor.x - width / 2));
    const labelTop = active ? (anchor.y - height - 5 / scale >= frame.y ? anchor.y - height - 5 / scale : anchor.y + 5 / scale) : anchor.y - height / 2;
    const y = Math.max(frame.y, Math.min(frame.y + frame.height - height, labelTop));
    const box = { x, y, width, height };
    if (!printed.some(label => overlaps(label.box, box))) printed.push({ id: region.id, name, anchor, box, active });
  }
  return printed;
}

if (import.meta.env?.DEV) {
  console.assert(validViewBox('0 0 800 450') && !validViewBox('0 0 0 450') && !url('javascript:alert(1)') &&
    regionValue({ id: 'a', name: 'A', path: 'M0 0Z', color: '#fff', value: null, display: '0' }) === missingValue,
  'Worker explorer snapshot regression');
  console.assert(keepCenter(-1, 2) === .25 && keepCenter(3, 2) === .75 && keepCenter(.3, 1) === .5 &&
    !overlaps({ x: 0, y: 0, width: 2, height: 2 }, { x: 2, y: 0, width: 2, height: 2 }), 'Worker map viewport regression');
}
