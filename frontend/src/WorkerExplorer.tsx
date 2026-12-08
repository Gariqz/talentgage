/// <reference types="vite/client" />
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import './worker-explorer.css';

type LegendItem = { label: string; color: string };
type Region = { id: string; name: string; path: string; color: string } &
  ({ value: number; display: string } | { value: null; display: string | null });
type Snapshot = {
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

const indicators = {
  tpt: { label: 'TPT', title: 'Tingkat Pengangguran Terbuka di Jawa Barat', period: 'Agustus 2026', unit: 'persen', symbol: '%', url: '/data/worker-map.json', cacheKey: 'talentgage:worker-map:v1' },
  employed: { label: 'Penduduk bekerja', title: 'Penduduk bekerja di Jawa Barat', period: 'Agustus 2025', unit: 'orang', symbol: 'orang', url: '/data/worker-map-employed.json', cacheKey: 'talentgage:worker-map-employed:v1' },
} as const;
type Indicator = keyof typeof indicators;
type SnapshotRequest = { indicator: Indicator };
const maxSnapshotSize = 2_000_000; // ponytail: Small static snapshot; stream and cap bytes if the source becomes a feed.
const missingValue = 'Data tidak tersedia';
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
  return parts.length === 4 && parts.every(part => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(part) && Math.abs(Number(part)) <= 1_000_000) && Number(parts[2]) > 0 && Number(parts[3]) > 0;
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

const regionValue = (region: Region) => region.value === null ? missingValue : region.display;
const matches = (region: Region, query: string) => query.toLocaleLowerCase('id').trim().split(/\s+/)
  .every(word => region.name.toLocaleLowerCase('id').includes(word));

if (import.meta.env.DEV) {
  console.assert(validViewBox('0 0 800 450') && !validViewBox('0 0 0 450') && !url('javascript:alert(1)') &&
    regionValue({ id: 'a', name: 'A', path: 'M0 0Z', color: '#fff', value: null, display: '0' }) === missingValue,
  'Worker explorer snapshot regression');
}

type LoadState = { status: 'error' } | { status: 'ready'; snapshot: Snapshot; cached: boolean };

async function loadSnapshot(indicator: Indicator, signal: AbortSignal): Promise<LoadState> {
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

function Source({ label, href, fallback }: { label: string | null; href: string | null; fallback: string }) {
  return href ? <a href={href}>{label || fallback}</a> : label || 'Belum tercantum';
}

type Box = { x: number; y: number; width: number; height: number };
type Camera = { zoom: number; x: number; y: number };
type Anchor = { x: number; y: number; span: number };
const overview: Camera = { zoom: 1, x: .5, y: .5 };
const keepCenter = (position: number, zoom: number) => Math.max(.5 / zoom, Math.min(1 - .5 / zoom, position));
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function labelAnchor(path: SVGPathElement): Anchor {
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

function mapLabels(regions: Region[], anchors: Record<string, Anchor>, frame: Box, scale: number, zoom: number, selected?: Region, preview?: Region) {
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

if (import.meta.env.DEV) {
  console.assert(keepCenter(-1, 2) === .25 && keepCenter(3, 2) === .75 && keepCenter(.3, 1) === .5 &&
    !overlaps({ x: 0, y: 0, width: 2, height: 2 }, { x: 2, y: 0, width: 2, height: 2 }), 'Worker map viewport regression');
}

const panControls = [
  { label: 'Geser peta ke kiri', icon: 'M14 4 6 12l8 8', x: -1, y: 0 },
  { label: 'Geser peta ke atas', icon: 'm4 14 8-8 8 8', x: 0, y: -1 },
  { label: 'Geser peta ke bawah', icon: 'm4 10 8 8 8-8', x: 0, y: 1 },
  { label: 'Geser peta ke kanan', icon: 'm10 4 8 8-8 8', x: 1, y: 0 },
];

type PreviewMode = 'landing' | 'dashboard';
type PreviewProps = { mode: PreviewMode; regionId?: string; onSearch?: (regionId: string, name: string) => void };

function RegionViews({ snapshot, selectedId, onPick, mode, onSearch }: {
  snapshot: Snapshot; selectedId: string; onPick: (id: string) => void; mode?: PreviewMode; onSearch?: PreviewProps['onSearch'];
}) {
  const id = useId();
  const map = useRef<SVGSVGElement>(null);
  const regionPicker = useRef<HTMLSelectElement>(null);
  const [query, setQuery] = useState('');
  const [hovered, setHovered] = useState('');
  const [focused, setFocused] = useState('');
  const [mapTab, setMapTab] = useState('');
  const [camera, setCamera] = useState(overview);
  const [geometry, setGeometry] = useState<{ anchors: Record<string, Anchor>; width: number }>();
  const { regions, legend, viewBox, unit } = snapshot;
  const [mapX, mapY, mapWidth, mapHeight] = viewBox.trim().split(/\s*,\s*|\s+/).map(Number);
  const frame = {
    x: mapX + (camera.x - .5 / camera.zoom) * mapWidth, y: mapY + (camera.y - .5 / camera.zoom) * mapHeight,
    width: mapWidth / camera.zoom, height: mapHeight / camera.zoom,
  };
  const ordered = [...regions].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const filtered = ordered.filter(region => matches(region, query));
  const pinned = regions.find(region => region.id === selectedId);
  const selected = pinned?.id ?? '';
  const preview = regions.find(region => region.id === (hovered || focused));
  const shown = preview ?? pinned;
  const axisEnd = Math.max(0, ...regions.map(region => region.value ?? 0));
  const hasValues = regions.some(region => region.value !== null);
  const hasMissing = regions.some(region => region.value === null);
  const missingFill = `url(#${id}-missing)`;
  const tabId = mapTab || selected || ordered[0].id;
  const scale = (geometry?.width ?? 0) / frame.width;
  const labels = geometry ? mapLabels(ordered, geometry.anchors, frame, scale, camera.zoom, pinned, preview) : [];
  const focusRegion = (regionId: string) => {
    const anchor = geometry?.anchors[regionId];
    if (anchor && (anchor.x < frame.x || anchor.x > frame.x + frame.width || anchor.y < frame.y || anchor.y > frame.y + frame.height)) {
      setCamera(current => ({ ...current, x: keepCenter((anchor.x - mapX) / mapWidth, current.zoom), y: keepCenter((anchor.y - mapY) / mapHeight, current.zoom) }));
    }
  };

  useLayoutEffect(() => {
    const svg = map.current;
    if (!svg) return;
    const anchors = Object.fromEntries([...svg.querySelectorAll<SVGPathElement>('path[data-region-id]')]
      .map(path => [path.dataset.regionId!, labelAnchor(path)]));
    const resize = () => setGeometry({ anchors, width: svg.clientWidth });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [snapshot]);

  function pick(regionId: string) {
    setHovered('');
    setFocused('');
    onPick(regionId);
    if (regionId) {
      setMapTab(regionId);
      focusRegion(regionId);
    }
  }

  function zoomMap(direction: number) {
    setHovered('');
    const anchor = pinned && geometry?.anchors[pinned.id];
    setCamera(current => {
      const zoom = Math.max(1, Math.min(8, current.zoom * (direction > 0 ? 2 : .5)));
      return {
        zoom,
        x: keepCenter(anchor && current.zoom === 1 ? (anchor.x - mapX) / mapWidth : current.x, zoom),
        y: keepCenter(anchor && current.zoom === 1 ? (anchor.y - mapY) / mapHeight : current.y, zoom),
      };
    });
  }

  function panMap(x: number, y: number) {
    setHovered('');
    setCamera(current => ({ ...current, x: keepCenter(current.x + x * .3 / current.zoom, current.zoom), y: keepCenter(current.y + y * .3 / current.zoom, current.zoom) }));
  }

  const ReadingHeading = mode ? 'h4' : 'h3';

  return <>
    <div className={`tg-worker-tools${mode ? ' is-preview' : ''}`} role={mode ? undefined : 'search'} aria-label={mode ? undefined : 'Cari wilayah peta'}>
      {!mode && <label className="tg-field">Cari kabupaten atau kota
        <input type="search" value={query} placeholder="Misalnya Bandung" maxLength={100} onChange={event => setQuery(event.target.value)} />
      </label>}
      <label className="tg-field">Pilih wilayah
        <select ref={regionPicker} value={selected} onChange={event => pick(event.target.value)}>
          <option value="">{filtered.length ? 'Belum ada pilihan' : 'Wilayah tidak ditemukan'}</option>
          {pinned && !filtered.includes(pinned) && <option value={pinned.id}>{pinned.name} (pilihan saat ini)</option>}
          {filtered.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}
        </select>
      </label>
    </div>
    {query.trim() && <p className="tg-worker-match" role="status">{filtered.length ? `${filtered.length} wilayah cocok.` : 'Tidak ada wilayah yang cocok. Coba nama lain.'}</p>}
    <p className={`tg-worker-map-help${mode ? ' sr-only' : ''}`} id={`${id}-map-help`}>Pilih wilayah pada daftar atau peta. Pada peta, gunakan tombol panah untuk menelusuri wilayah dan Enter untuk memilih.</p>

    <div className="tg-worker-map-layout">
      <figure className="tg-worker-figure">
        {!mode && <div className="tg-worker-map-controls" role="group" aria-label="Kontrol tampilan peta">
          <div>
            <button type="button" aria-label="Perbesar peta" aria-disabled={camera.zoom === 8} onClick={() => { if (camera.zoom < 8) zoomMap(1); }}>+</button>
            <button type="button" aria-label="Perkecil peta" aria-disabled={camera.zoom === 1} onClick={() => { if (camera.zoom > 1) zoomMap(-1); }}>−</button>
            <button type="button" aria-disabled={camera.zoom === 1} onClick={() => { if (camera.zoom > 1) { setHovered(''); setCamera(overview); } }}>Atur ulang tampilan</button>
          </div>
          <span className="sr-only" role="status">Perbesaran peta {camera.zoom} kali.</span>
          {camera.zoom > 1 && <div>
            {panControls.map(({ label, icon, x, y }) => <button key={label} type="button" aria-label={label} onClick={() => panMap(x, y)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
            </button>)}
          </div>}
        </div>}
        <svg className="tg-worker-map" ref={map} viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`} role="group" aria-label="Peta kabupaten dan kota di Jawa Barat" aria-describedby={`${id}-map-help`}>
          {hasMissing && <defs><pattern id={`${id}-missing`} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill="#fff" /><path d="M0 6 6 0" stroke="#4f6268" />
          </pattern></defs>}
          {ordered.map((region, index) => <path key={region.id} data-region-id={region.id} d={region.path} fill={region.value === null ? missingFill : region.color} role="button"
            tabIndex={region.id === tabId ? 0 : -1} aria-label={`${region.name}: ${regionValue(region)}`}
            aria-pressed={region.id === selected} fillRule="evenodd" vectorEffect="non-scaling-stroke"
            onPointerEnter={event => { if (event.pointerType !== 'touch') setHovered(region.id); }}
            onPointerLeave={() => setHovered('')}
            onFocus={event => {
              setFocused(region.id);
              setMapTab(region.id);
              if (event.currentTarget.matches(':focus-visible')) focusRegion(region.id);
            }} onBlur={() => setFocused('')}
            onClick={() => pick(region.id === selected ? '' : region.id)}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (!event.repeat) pick(region.id === selected ? '' : region.id);
                return;
              }
              const move = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
              if (move) {
                event.preventDefault();
                setHovered('');
                map.current?.querySelectorAll<SVGPathElement>('path[role="button"]')[(index + move + ordered.length) % ordered.length]?.focus();
              }
            }} />)}
          {pinned && <path className="tg-worker-map-outline is-pinned" d={pinned.path} fill="none" vectorEffect="non-scaling-stroke" aria-hidden="true" />}
          {preview && preview.id !== selected && <path className="tg-worker-map-outline is-preview" d={preview.path} fill="none" vectorEffect="non-scaling-stroke" aria-hidden="true" />}
          <g className="tg-worker-map-labels" aria-hidden="true">
            {labels.map(({ id, name, anchor, box, active }) => <g key={id} className={active ? 'is-active' : undefined}>
              {active && <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={4 / scale} />}
              <text x={box.x + box.width / 2} y={box.y + box.height / 2} fontSize={(active ? 12 : 11) / scale}>
                {name}
              </text>
              {active && <circle cx={anchor.x} cy={anchor.y} r={2 / scale} />}
            </g>)}
          </g>
        </svg>
        <figcaption>
          <ul className="tg-worker-legend" aria-label="Legenda peta">
            {legend.map(({ label, color }, index) => <li key={index}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x=".5" y=".5" width="15" height="15" rx="2" fill={color} /></svg>
              {label}
            </li>)}
            {hasMissing && <li>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x=".5" y=".5" width="15" height="15" rx="2" fill={missingFill} /></svg>
              {missingValue}
            </li>}
          </ul>
        </figcaption>
      </figure>
      <div className="tg-worker-reading">
        <div>
          <p className="tg-worker-reading-label">{preview && preview.id !== selected ? 'Pratinjau wilayah' : pinned ? 'Wilayah terpilih' : 'Bacaan peta'}</p>
          <ReadingHeading>{shown?.name ?? 'Pilih wilayah pada peta'}</ReadingHeading>
          <p className={shown?.value != null ? 'tg-worker-value' : 'tg-worker-no-value'}>{shown ? regionValue(shown) : 'Gunakan peta atau daftar kabupaten dan kota.'}</p>
          {shown?.value != null && unit && <p className="tg-worker-reading-label">{unit}</p>}
        </div>
        {pinned && <div className="tg-worker-pinned">
          {preview && preview.id !== pinned.id && <p>Pilihan tetap: <strong>{pinned.name}</strong> · {regionValue(pinned)}</p>}
          {mode && <div className="tg-worker-actions">
            {onSearch && <button type="button" className="tg-worker-search" onClick={() => onSearch(pinned.id, pinned.name)}>Cari contoh lowongan</button>}
            <a className="tg-inline-link" href={`#/data-tenaga-kerja?${new URLSearchParams({ wilayah: pinned.id, indikator: 'tpt' })}`}>Lihat data {pinned.name}</a>
          </div>}
          <button type="button" className="tg-reset" onClick={() => {
            regionPicker.current?.focus({ preventScroll: true });
            pick('');
          }}>Hapus pilihan wilayah</button>
        </div>}
      </div>
    </div>
    <p className="sr-only" role="status">{pinned ? `Wilayah terpilih: ${pinned.name}. ${regionValue(pinned)}.` : 'Belum ada wilayah terpilih.'}</p>

    {!mode && <details className="tg-worker-table">
      <summary>{hasValues ? 'Lihat grafik dan tabel wilayah' : 'Lihat tabel wilayah'}</summary>
      <p>{hasValues ? 'Panjang batang membandingkan nilai dalam snapshot ini. ' : ''}Daftar mengikuti pencarian. Pilih nama wilayah untuk menandainya pada peta.</p>
      {filtered.length ? <table>
        <caption className="sr-only">{snapshot.title}{snapshot.period ? `, ${snapshot.period}` : ''}</caption>
        <thead><tr><th scope="col">Kabupaten atau kota</th><th scope="col">{unit ? `Nilai (${unit})` : 'Nilai'}</th></tr></thead>
        <tbody>{filtered.map(region => <tr key={region.id} data-selected={region.id === selected || undefined}>
          <th scope="row"><button className="tg-reset" type="button" aria-pressed={region.id === selected}
            onClick={() => pick(region.id === selected ? '' : region.id)}>{region.name}</button></th>
          <td>
            <span>{regionValue(region)}</span>
            {region.value !== null && axisEnd > 0 && <svg className="tg-worker-bar" width="100%" height="8" aria-hidden="true">
              <rect width={`${region.value / axisEnd * 100}%`} height="8" rx="2" fill={region.color} />
            </svg>}
          </td>
        </tr>)}</tbody>
      </table> : <p>Tidak ada wilayah yang cocok dengan pencarian.</p>}
    </details>}
  </>;
}

type ExplorerProps = { regionId?: string; indicator?: Indicator };

export default function WorkerExplorer({ regionId, indicator = 'tpt' }: ExplorerProps) {
  return <WorkerMap key={`${indicator}:${regionId ?? ''}`} regionId={regionId} initialIndicator={indicator} />;
}

export function WorkerMapPreview({ mode, regionId, onSearch }: PreviewProps) {
  return <WorkerMap key={regionId ?? ''} regionId={regionId} mode={mode} onSearch={onSearch} />;
}

function WorkerMap({ regionId, initialIndicator = 'tpt', mode, onSearch }: {
  regionId?: string; initialIndicator?: Indicator; mode?: PreviewMode; onSearch?: PreviewProps['onSearch'];
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const [request, setRequest] = useState<SnapshotRequest>({ indicator: initialIndicator });
  const [loaded, setLoaded] = useState<{ request: SnapshotRequest; state: LoadState }>();
  const [selected, setSelected] = useState(regionId ?? '');
  useEffect(() => {
    const controller = new AbortController();
    void loadSnapshot(request.indicator, controller.signal).catch((): LoadState => ({ status: 'error' })).then(state => {
      if (!controller.signal.aborted) setLoaded({ request, state });
    });
    return () => controller.abort();
  }, [request]);
  const state = loaded?.request === request ? loaded.state : undefined;
  const snapshot = state?.status === 'ready' ? state.snapshot : null;
  const indicator = indicators[request.indicator];

  const Heading = mode ? 'h3' : 'h2';
  const attribution = snapshot && <>
    <p className="tg-worker-attribution">
      <span><strong>Sumber data:</strong> <Source label={snapshot.sourceLabel} href={snapshot.sourceUrl} fallback="Buka sumber data" /></span>
      <span><strong>Batas wilayah:</strong> <Source label={snapshot.geographyLabel} href={snapshot.geographyUrl} fallback="Buka sumber batas wilayah" /></span>
    </p>
    {snapshot.note && <p className="tg-worker-note">{snapshot.note}</p>}
  </>;

  return <section className={`tg-worker-explorer${mode ? ` tg-worker-preview tg-worker-preview--${mode}` : ''}`} aria-labelledby={titleId}>
    <Heading id={titleId} tabIndex={-1} ref={heading}>{mode ? 'Peta pengangguran Jawa Barat (TPT)' : snapshot?.title ?? indicator.title}</Heading>
    {!mode && <label className="tg-field tg-worker-indicator">Indikator peta
      <select value={request.indicator} onChange={event => {
        const next = event.target.value;
        if ((next === 'tpt' || next === 'employed') && next !== request.indicator) setRequest({ indicator: next });
      }}>
        {Object.entries(indicators).map(([value, { label, symbol, period }]) =>
          <option key={value} value={value}>{label} ({symbol}) — {period}</option>)}
      </select>
    </label>}
    <p className="tg-worker-period"><strong>Periode data:</strong> {snapshot?.period ?? indicator.period} · <strong>Satuan:</strong> {snapshot?.unit ?? indicator.unit}</p>
    {!snapshot && <p role="status">{state?.status === 'error' ? `Peta ${indicator.label} tidak dapat dimuat.` : `Memuat peta ${indicator.label}…`}</p>}
    {state?.status === 'error' && <button type="button" className="tg-reset" onClick={() => {
      heading.current?.focus();
      setRequest({ indicator: request.indicator });
    }}>Muat ulang peta</button>}
    {snapshot && <>
      {state?.status === 'ready' && state.cached && <p>Menampilkan salinan tersimpan karena berkas lokal tidak dapat diakses.</p>}
      {!mode && attribution}
      <RegionViews key={request.indicator} snapshot={snapshot} selectedId={selected} onPick={setSelected} mode={mode} onSearch={onSearch} />
      {mode && attribution}
    </>}
  </section>;
}
