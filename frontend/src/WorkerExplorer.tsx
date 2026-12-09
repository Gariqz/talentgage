/// <reference types="vite/client" />
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildWorkerUrl, type RegionType, type WorkerIndicator } from './data/constants';
import { useScrollRevealSections } from './motion/useMotion';
import { fetchCompanies, type EnrichedCompany } from './portal/catalog';
import {
  formatComparisonDiff,
  indicators,
  keepCenter,
  labelAnchor,
  loadSnapshot,
  mapLabels,
  matches,
  missingValue,
  overview,
  regionTypeOf,
  regionValue,
  type Anchor,
  type Indicator,
  type LoadState,
  type Region,
  type Snapshot,
} from './worker/mapData';
import './worker-explorer.css';

type PreviewMode = 'landing' | 'dashboard';
type SortMode = 'value' | 'name';

type ExplorerProps = {
  regionId?: string;
  indicator?: 'tpt' | 'employed';
  regionType?: '' | 'Kabupaten' | 'Kota';
  compareId?: string;
  navigate?: (url: string) => void;
};

type PreviewProps = {
  mode: PreviewMode;
  regionId?: string;
  onSearch?: (regionId: string, name: string) => void;
};

const INDICATOR_OPTION_LABELS: Record<Indicator, string> = {
  tpt: 'Tingkat Pengangguran (TPT)',
  employed: 'Penduduk bekerja',
};

const panControls = [
  { label: 'Geser peta ke kiri', icon: 'M14 4 6 12l8 8', x: -1, y: 0 },
  { label: 'Geser peta ke atas', icon: 'm4 14 8-8 8 8', x: 0, y: -1 },
  { label: 'Geser peta ke bawah', icon: 'm4 10 8 8 8-8', x: 0, y: 1 },
  { label: 'Geser peta ke kanan', icon: 'm10 4 8 8-8 8', x: 1, y: 0 },
];

function cleanGeographyLabel(raw: string | null): string | null {
  if (!raw) return null;
  if (/IDN\s+ADM2|WFP|OCHA\s+ROAP|CC\s+BY|geoBoundaries/i.test(raw)) {
    return 'Peta batas wilayah Indonesia (geoBoundaries)';
  }
  return raw;
}

function cleanSnapshotNote(raw: string | null): string | null {
  if (!raw) return null;
  return raw
    .replace(/\s*\(Sakernas\)/gi, '')
    .replace(/Estimasi\s+Sakernas\s+/gi, 'Estimasi survei tenaga kerja BPS ')
    .replace(/\bSakernas\b/gi, 'survei tenaga kerja BPS')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function Source({ label, href, fallback }: { label: string | null; href: string | null; fallback: string }) {
  return href ? <a href={href}>{label || fallback}</a> : label || 'Belum tercantum';
}

function sortRegions(regions: Region[], sortBy: SortMode) {
  return [...regions].sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name, 'id');
    if (a.value === null && b.value === null) return a.name.localeCompare(b.name, 'id');
    if (a.value === null) return 1;
    if (b.value === null) return -1;
    return b.value - a.value || a.name.localeCompare(b.name, 'id');
  });
}

type PinPlacement = {
  company: EnrichedCompany;
  x: number;
  y: number;
  extraCount: number;
};

function isInsideRegionPath(
  svg: SVGSVGElement | null,
  pathEl: SVGPathElement | undefined,
  x: number,
  y: number,
): boolean {
  if (!svg || !pathEl || typeof pathEl.isPointInFill !== 'function') return true;
  if (typeof svg.createSVGPoint === 'function') {
    const svgPt = svg.createSVGPoint();
    svgPt.x = x;
    svgPt.y = y;
    return pathEl.isPointInFill(svgPt);
  }
  if (typeof DOMPoint !== 'undefined') {
    return pathEl.isPointInFill(new DOMPoint(x, y));
  }
  return true;
}

function pointOverlapsBox(
  x: number,
  y: number,
  pad: number,
  box: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    x + pad > box.x &&
    x - pad < box.x + box.width &&
    y + pad > box.y &&
    y - pad < box.y + box.height
  );
}

function computeRegionPins({
  svg,
  pathEl,
  anchor,
  companies,
  scale,
  pinR,
  expand,
  labelBox,
}: {
  svg: SVGSVGElement | null;
  pathEl: SVGPathElement | undefined;
  anchor: Anchor;
  companies: EnrichedCompany[];
  scale: number;
  pinR: number;
  expand: boolean;
  labelBox?: { x: number; y: number; width: number; height: number };
}): PinPlacement[] {
  if (!companies.length || !scale) return [];

  if (!expand || companies.length === 1) {
    let px = anchor.x;
    let py = anchor.y;
    if (labelBox && pointOverlapsBox(px, py, pinR + 2 / scale, labelBox)) {
      const candidates: [number, number][] = [
        [anchor.x, labelBox.y + labelBox.height + pinR + 4 / scale],
        [anchor.x, labelBox.y - pinR - 4 / scale],
        [anchor.x - 18 / scale, anchor.y],
        [anchor.x + 18 / scale, anchor.y],
      ];
      for (const [cx, cy] of candidates) {
        if (isInsideRegionPath(svg, pathEl, cx, cy)) {
          px = cx;
          py = cy;
          break;
        }
      }
    }
    return [
      {
        company: companies[0],
        x: px,
        y: py,
        extraCount: companies.length > 1 ? companies.length - 1 : 0,
      },
    ];
  }

  const visible = companies.slice(0, 4);
  const count = visible.length;
  const preferredAngles =
    count === 2
      ? [Math.PI, 0]
      : count === 3
        ? [(-Math.PI * 5) / 6, -Math.PI / 6, Math.PI / 2]
        : [(-Math.PI * 3) / 4, -Math.PI / 4, (Math.PI * 3) / 4, Math.PI / 4];

  const radii = [20 / scale, 14 / scale, 9 / scale, 5 / scale];
  const angleOffsets = [0, Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3, Math.PI / 2, -Math.PI / 2, (Math.PI * 2) / 3, (-Math.PI * 2) / 3, Math.PI];
  const minDistSq = Math.pow(pinR * 1.45, 2);
  const placed: { x: number; y: number }[] = [];

  for (let i = 0; i < count; i++) {
    const baseAngle = preferredAngles[i];
    let chosen: { x: number; y: number } | null = null;

    for (const r of radii) {
      for (const delta of angleOffsets) {
        const angle = baseAngle + delta;
        const cx = anchor.x + Math.cos(angle) * r;
        const cy = anchor.y + Math.sin(angle) * r;
        if (!isInsideRegionPath(svg, pathEl, cx, cy)) continue;
        const tooClose = placed.some(p => (p.x - cx) ** 2 + (p.y - cy) ** 2 < minDistSq);
        if (!tooClose) {
          chosen = { x: cx, y: cy };
          break;
        }
      }
      if (chosen) break;
    }

    if (!chosen) {
      for (const r of [14 / scale, 8 / scale, 4 / scale]) {
        for (const delta of angleOffsets) {
          const cx = anchor.x + Math.cos(baseAngle + delta) * r;
          const cy = anchor.y + Math.sin(baseAngle + delta) * r;
          if (isInsideRegionPath(svg, pathEl, cx, cy)) {
            chosen = { x: cx, y: cy };
            break;
          }
        }
        if (chosen) break;
      }
    }

    placed.push(chosen ?? { x: anchor.x, y: anchor.y });
  }

  const remaining = companies.length - count;
  return visible.map((company, index) => ({
    company,
    x: placed[index].x,
    y: placed[index].y,
    extraCount: index === count - 1 && remaining > 0 ? remaining : 0,
  }));
}

function RegionViews({
  snapshot,
  indicatorKey,
  selectedId,
  regionType,
  compareId,
  companies,
  onIndicatorChange,
  onRegionTypeChange,
  onPick,
  onCompareChange,
  navigate,
  mode,
  onSearch,
}: {
  snapshot: Snapshot;
  indicatorKey: Indicator;
  selectedId: string;
  regionType: RegionType | '';
  compareId: string;
  companies: EnrichedCompany[];
  onIndicatorChange: (next: Indicator) => void;
  onRegionTypeChange: (next: RegionType | '') => void;
  onPick: (id: string) => void;
  onCompareChange: (id: string) => void;
  navigate?: (url: string) => void;
  mode?: PreviewMode;
  onSearch?: PreviewProps['onSearch'];
}) {
  const id = useId();
  const map = useRef<SVGSVGElement>(null);
  const regionPicker = useRef<HTMLSelectElement>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortMode>('value');
  const [hovered, setHovered] = useState('');
  const [hoveredPinKey, setHoveredPinKey] = useState('');
  const [focused, setFocused] = useState('');
  const [mapTab, setMapTab] = useState('');
  const [showCompanyLogos, setShowCompanyLogos] = useState(true);
  const [camera, setCamera] = useState(overview);
  const [geometry, setGeometry] = useState<{
    anchors: Record<string, Anchor>;
    paths: Record<string, SVGPathElement>;
    width: number;
  }>();

  const { regions, legend, viewBox, unit } = snapshot;
  const [mapX, mapY, mapWidth, mapHeight] = viewBox.trim().split(/\s*,\s*|\s+/).map(Number);
  const frame = {
    x: mapX + (camera.x - .5 / camera.zoom) * mapWidth,
    y: mapY + (camera.y - .5 / camera.zoom) * mapHeight,
    width: mapWidth / camera.zoom,
    height: mapHeight / camera.zoom,
  };

  const ordered = [...regions].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const scoped = regionType ? ordered.filter(region => regionTypeOf(region) === regionType) : ordered;
  const filtered = scoped.filter(region => matches(region, query));
  const filteredSorted = sortRegions(filtered, sortBy);

  const pinned = regions.find(region => region.id === selectedId);
  const selected = pinned?.id ?? '';
  const compared = pinned && compareId && compareId !== pinned.id
    ? regions.find(region => region.id === compareId)
    : undefined;
  const focusedRegion = focused ? regions.find(region => region.id === focused) : undefined;
  const preview = regions.find(region => region.id === (hovered || focused));
  const shown = preview ?? pinned;
  const axisEnd = Math.max(0, ...regions.map(region => region.value ?? 0));
  const hasMissing = regions.some(region => region.value === null);
  const missingFill = `url(#${id}-missing)`;
  const tabId = mapTab || selected || ordered[0].id;
  const scale = (geometry?.width ?? 0) / frame.width;
  const labelPool = !mode && regionType ? scoped : ordered;
  const labels = geometry ? mapLabels(labelPool, geometry.anchors, frame, scale, camera.zoom, pinned, preview) : [];
  const labelBoxById = new Map(labels.map(label => [label.id, label.box]));
  const diffLabel = pinned && compared ? formatComparisonDiff(indicatorKey, pinned, compared) : null;
  const cleanedNote = cleanSnapshotNote(snapshot.note);
  const cleanedGeography = cleanGeographyLabel(snapshot.geographyLabel);

  const { companiesByRegion, totalActiveCompanies } = useMemo(() => {
    const grouped = new Map<string, EnrichedCompany[]>();
    for (const company of companies) {
      if (!company.regionId) continue;
      const bucket = grouped.get(company.regionId);
      if (bucket) {
        bucket.push(company);
      } else {
        grouped.set(company.regionId, [company]);
      }
    }
    const result = new Map<string, EnrichedCompany[]>();
    for (const [regionKey, list] of grouped) {
      const active = list.filter(company => company.jobCount > 0);
      const chosen = active.length > 0 ? active : list;
      result.set(
        regionKey,
        [...chosen].sort((a, b) => b.jobCount - a.jobCount || a.name.localeCompare(b.name, 'id')),
      );
    }
    const activeCount = companies.filter(company => company.jobCount > 0).length;
    return {
      companiesByRegion: result,
      totalActiveCompanies: activeCount > 0 ? activeCount : companies.length,
    };
  }, [companies]);

  const shownCompanies = shown ? companiesByRegion.get(shown.id) ?? [] : [];

  const focusRegion = (targetId: string) => {
    const anchor = geometry?.anchors[targetId];
    if (anchor && (anchor.x < frame.x || anchor.x > frame.x + frame.width || anchor.y < frame.y || anchor.y > frame.y + frame.height)) {
      setCamera(current => ({
        ...current,
        x: keepCenter((anchor.x - mapX) / mapWidth, current.zoom),
        y: keepCenter((anchor.y - mapY) / mapHeight, current.zoom),
      }));
    }
  };

  useLayoutEffect(() => {
    const svg = map.current;
    if (!svg) return;
    const pathEntries = [...svg.querySelectorAll<SVGPathElement>('path[data-region-id]')].map(
      path => [path.dataset.regionId!, path] as const,
    );
    const paths = Object.fromEntries(pathEntries);
    const anchors = Object.fromEntries(pathEntries.map(([regionKey, path]) => [regionKey, labelAnchor(path)]));
    const resize = () => setGeometry({ anchors, paths, width: svg.clientWidth });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [snapshot]);

  function pick(targetId: string) {
    setHovered('');
    setFocused('');
    onPick(targetId);
    if (targetId) {
      setMapTab(targetId);
      focusRegion(targetId);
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
    setCamera(current => ({
      ...current,
      x: keepCenter(current.x + x * .3 / current.zoom, current.zoom),
      y: keepCenter(current.y + y * .3 / current.zoom, current.zoom),
    }));
  }

  const ReadingHeading = mode ? 'h4' : 'h3';
  const CompaniesHeading = mode ? 'h5' : 'h4';

  return <>
    <div
      className={`tg-worker-tools${mode ? ' is-preview' : ''}`}
      role={mode ? undefined : 'search'}
      aria-label={mode ? undefined : 'Cari wilayah peta'}
    >
      {!mode && <>
        <label className="tg-field">Data yang ditampilkan
          <select value={indicatorKey} onChange={event => {
            const next = event.target.value;
            if ((next === 'tpt' || next === 'employed') && next !== indicatorKey) onIndicatorChange(next);
          }}>
            {Object.entries(indicators).map(([value, { label, period }]) =>
              <option key={value} value={value}>
                {INDICATOR_OPTION_LABELS[value as Indicator] ?? label} ({period})
              </option>)}
          </select>
        </label>
        <label className="tg-field">Jenis wilayah
          <select value={regionType} onChange={event => {
            const next = event.target.value;
            if (next === '' || next === 'Kabupaten' || next === 'Kota') onRegionTypeChange(next);
          }}>
            <option value="">Semua (27)</option>
            <option value="Kabupaten">Kabupaten (18)</option>
            <option value="Kota">Kota (9)</option>
          </select>
        </label>
        <label className="tg-field">Cari wilayah
          <input
            type="search"
            value={query}
            placeholder="Ketik nama kota atau kabupaten"
            maxLength={100}
            onChange={event => setQuery(event.target.value)}
          />
        </label>
      </>}
      <label className="tg-field">Pilih wilayah
        <select ref={regionPicker} value={selected} onChange={event => pick(event.target.value)}>
          <option value="">{filtered.length ? 'Pilih kabupaten/kota' : 'Wilayah tidak ditemukan'}</option>
          {pinned && !filtered.some(region => region.id === pinned.id) &&
            <option value={pinned.id}>{pinned.name} (dipilih)</option>}
          {filtered.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}
        </select>
      </label>
    </div>

    {!mode && query.trim() && (
      <p className="tg-worker-match" role="status">
        {filtered.length ? `${filtered.length} wilayah cocok.` : 'Tidak ada wilayah yang cocok. Coba nama lain.'}
      </p>
    )}

    <p className="tg-worker-map-help sr-only" id={`${id}-map-help`}>
      Pilih wilayah pada daftar atau peta. Pada peta, gunakan tombol panah untuk menelusuri wilayah dan Enter untuk memilih.
    </p>

    <div className="tg-worker-map-layout">
      <figure className="tg-worker-figure">
        {!mode && <div className="tg-worker-map-controls" role="group" aria-label="Kontrol tampilan peta">
          <div>
            <button type="button" aria-label="Perbesar peta" aria-disabled={camera.zoom === 8} onClick={() => { if (camera.zoom < 8) zoomMap(1); }}>+</button>
            <button type="button" aria-label="Perkecil peta" aria-disabled={camera.zoom === 1} onClick={() => { if (camera.zoom > 1) zoomMap(-1); }}>−</button>
            <button type="button" aria-disabled={camera.zoom === 1} onClick={() => { if (camera.zoom > 1) { setHovered(''); setCamera(overview); } }}>Atur ulang tampilan</button>
            <button
              type="button"
              className="tg-worker-logos-toggle"
              aria-pressed={showCompanyLogos}
              onClick={() => setShowCompanyLogos(current => !current)}
            >
              <span className="tg-worker-logos-dot" aria-hidden="true" />
              Logo perusahaan
            </button>
          </div>
          <span className="sr-only" role="status">Perbesaran peta {camera.zoom} kali.</span>
          {camera.zoom > 1 && <div>
            {panControls.map(({ label, icon, x, y }) => <button key={label} type="button" aria-label={label} onClick={() => panMap(x, y)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
            </button>)}
          </div>}
        </div>}

        <svg
          className="tg-worker-map"
          ref={map}
          viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`}
          role="group"
          aria-label="Peta kabupaten dan kota di Jawa Barat"
          aria-describedby={`${id}-map-help`}
        >
          {hasMissing && <defs><pattern id={`${id}-missing`} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill="#fff" /><path d="M0 6 6 0" stroke="#4f6268" />
          </pattern></defs>}
          {ordered.map((region, index) => {
            const dimmed = !mode && !!regionType && regionTypeOf(region) !== regionType;
            return (
              <path
                key={region.id}
                className={dimmed ? 'is-dimmed' : undefined}
                data-region-id={region.id}
                d={region.path}
                fill={region.value === null ? missingFill : region.color}
                role="button"
                tabIndex={region.id === tabId ? 0 : -1}
                aria-label={`${region.name}: ${regionValue(region)}`}
                aria-pressed={region.id === selected}
                fillRule="evenodd"
                vectorEffect="non-scaling-stroke"
                onPointerEnter={event => { if (event.pointerType !== 'touch') setHovered(region.id); }}
                onPointerLeave={() => setHovered('')}
                onFocus={event => {
                  setFocused(region.id);
                  setMapTab(region.id);
                  if (event.currentTarget.matches(':focus-visible')) focusRegion(region.id);
                }}
                onBlur={() => setFocused('')}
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
                }}
              />
            );
          })}
          {pinned && <path className="tg-worker-map-outline is-pinned" d={pinned.path} fill="none" vectorEffect="non-scaling-stroke" aria-hidden="true" />}
          {compared && !mode && <path className="tg-worker-map-outline is-compared" d={compared.path} fill="none" vectorEffect="non-scaling-stroke" aria-hidden="true" />}
          {preview && preview.id !== selected && preview.id !== focused && (
            <path className="tg-worker-map-outline is-preview" d={preview.path} fill="none" vectorEffect="non-scaling-stroke" aria-hidden="true" />
          )}
          {focusedRegion && (
            <path className="tg-worker-map-outline is-focused" d={focusedRegion.path} fill="none" vectorEffect="non-scaling-stroke" aria-hidden="true" />
          )}
          <g className="tg-worker-map-labels" aria-hidden="true">
            {labels.map(({ id: labelId, name, anchor, box, active }) => <g key={labelId} className={active ? 'is-active' : undefined}>
              {active && <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={4 / scale} />}
              <text x={box.x + box.width / 2} y={box.y + box.height / 2} fontSize={(active ? 12 : 11) / scale}>
                {name}
              </text>
              {active && <circle cx={anchor.x} cy={anchor.y} r={2 / scale} />}
            </g>)}
          </g>
          {showCompanyLogos && scale > 0 && geometry && (
            <g className="tg-worker-map-pins">
              {ordered.map(region => {
                const regionCompanies = companiesByRegion.get(region.id);
                const anchor = geometry.anchors[region.id];
                if (!regionCompanies?.length || !anchor) return null;
                if (
                  anchor.x < frame.x - 30 / scale ||
                  anchor.x > frame.x + frame.width + 30 / scale ||
                  anchor.y < frame.y - 30 / scale ||
                  anchor.y > frame.y + frame.height + 30 / scale
                ) {
                  return null;
                }

                const isSelected = region.id === selected;
                const isRegionHovered = region.id === hovered;
                const dimmed = !mode && !!regionType && regionTypeOf(region) !== regionType;
                const expand = camera.zoom >= 1.8 || (isSelected && camera.zoom >= 1.5);
                const pinR = (expand ? 11 : 10) / scale;
                const pins = computeRegionPins({
                  svg: map.current,
                  pathEl: geometry.paths[region.id],
                  anchor,
                  companies: regionCompanies,
                  scale,
                  pinR,
                  expand,
                  labelBox: labelBoxById.get(region.id),
                });

                return pins.map(({ company, x: px, y: py, extraCount }, pinIndex) => {
                  const pinKey = `${region.id}:${company.id}`;
                  const clipId = `${id}-pin-${region.id}-${pinIndex}`;
                  const isPinHovered = hoveredPinKey === pinKey || isRegionHovered;
                  const badgeText = extraCount > 0 ? `+${extraCount}` : '';
                  const badgeWidth = badgeText ? (badgeText.length * 5.2 + 7) / scale : 0;
                  const badgeHeight = 12 / scale;

                  return (
                    <g
                      key={pinKey}
                      className={`tg-map-company-pin${isSelected ? ' is-selected' : ''}${isPinHovered ? ' is-hovered' : ''}${dimmed ? ' is-dimmed' : ''}`}
                      transform={`translate(${px}, ${py})`}
                      onPointerEnter={event => {
                        if (event.pointerType !== 'touch') {
                          setHovered(region.id);
                          setHoveredPinKey(pinKey);
                        }
                      }}
                      onPointerLeave={() => {
                        setHovered('');
                        setHoveredPinKey('');
                      }}
                      onClick={event => {
                        event.stopPropagation();
                        if (isSelected && expand) {
                          if (navigate) {
                            navigate(`/perusahaan/${company.id}`);
                          } else {
                            window.location.hash = `#/perusahaan/${company.id}`;
                          }
                          return;
                        }
                        pick(region.id);
                      }}
                    >
                      <title>{`${company.name} (${company.jobCount} lowongan di ${region.name})`}</title>
                      <defs>
                        <clipPath id={clipId}>
                          <circle cx="0" cy="0" r={pinR} />
                        </clipPath>
                      </defs>
                      <circle
                        className="tg-map-pin-bg"
                        cx="0"
                        cy="0"
                        r={pinR}
                        strokeWidth={(isSelected || isPinHovered ? 1.8 : 1.3) / scale}
                      />
                      <image
                        href={company.logoUrl || '/brand/talentgage-symbol.svg'}
                        x={-pinR * 0.82}
                        y={-pinR * 0.82}
                        width={pinR * 1.64}
                        height={pinR * 1.64}
                        clipPath={`url(#${clipId})`}
                        preserveAspectRatio="xMidYMid meet"
                      />
                      {extraCount > 0 && (
                        <g
                          className="tg-map-pin-count"
                          transform={`translate(${pinR * 0.32}, ${pinR * 0.32})`}
                          pointerEvents="none"
                        >
                          <rect
                            x="0"
                            y="0"
                            width={badgeWidth}
                            height={badgeHeight}
                            rx={badgeHeight / 2}
                            strokeWidth={1 / scale}
                          />
                          <text x={badgeWidth / 2} y={badgeHeight / 2} fontSize={8.5 / scale}>
                            {badgeText}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                });
              })}
            </g>
          )}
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
          <p className="tg-worker-reading-label">{preview && preview.id !== selected ? 'Sorotan wilayah' : pinned ? 'Wilayah terpilih' : 'Info wilayah'}</p>
          <ReadingHeading>{shown?.name ?? 'Pilih wilayah pada peta'}</ReadingHeading>
          <p className={shown?.value != null ? 'tg-worker-value' : 'tg-worker-no-value'}>{shown ? regionValue(shown) : 'Gunakan peta atau daftar kabupaten dan kota.'}</p>
          {shown?.value != null && unit && <p className="tg-worker-reading-label">{unit}</p>}
          {!shown && totalActiveCompanies > 0 && (
            <p className="tg-worker-companies-summary">
              Tersedia {totalActiveCompanies} perusahaan aktif di 27 kabupaten dan kota Jawa Barat.
            </p>
          )}
        </div>
        {shown && (
          <div className="tg-worker-region-companies">
            <CompaniesHeading className="tg-worker-region-companies-heading">
              Perusahaan membuka lowongan di {shown.name} ({shownCompanies.length})
            </CompaniesHeading>
            {shownCompanies.length > 0 && (
              <ul className="tg-worker-company-list">
                {shownCompanies.slice(0, 5).map(company => (
                  <li key={company.id} className="tg-worker-company-item">
                    <img
                      className="tg-worker-company-logo"
                      src={company.logoUrl || '/brand/talentgage-symbol.svg'}
                      alt=""
                      width={32}
                      height={32}
                      loading="lazy"
                      onError={event => {
                        const img = event.currentTarget;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = '1';
                          img.src = '/brand/talentgage-symbol.svg';
                        }
                      }}
                    />
                    <div className="tg-worker-company-meta">
                      <a className="tg-worker-company-name" href={`#/perusahaan/${company.id}`}>
                        {company.name}
                      </a>
                      <span className="tg-worker-company-sector">{company.sector || company.industry || 'Umum'}</span>
                    </div>
                    <span className="tg-worker-company-badge">{company.jobCount} lowongan</span>
                  </li>
                ))}
              </ul>
            )}
            <a
              className="tg-worker-region-jobs-link"
              href={`#/lowongan?lokasi=${encodeURIComponent(shown.name)}`}
            >
              Lihat semua lowongan di {shown.name}
            </a>
          </div>
        )}
        {pinned && <div className="tg-worker-pinned">
          {preview && preview.id !== pinned.id && <p>Wilayah dipilih: <strong>{pinned.name}</strong> · {regionValue(pinned)}</p>}
          {!mode && <label className="tg-field tg-worker-compare-field">Bandingkan dengan
            <select value={compared?.id ?? ''} onChange={event => onCompareChange(event.target.value)}>
              <option value="">Pilih wilayah pembanding</option>
              {ordered.filter(region => region.id !== pinned.id).map(region => (
                <option key={region.id} value={region.id}>{region.name}</option>
              ))}
            </select>
          </label>}
          {mode && <div className="tg-worker-actions">
            {onSearch && <button type="button" className="tg-worker-search" onClick={() => onSearch(pinned.id, pinned.name)}>Cari lowongan di {pinned.name}</button>}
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

    {!mode && pinned && compared && (
      <section className="tg-worker-compare" aria-label="Perbandingan dua wilayah">
        <div className="tg-worker-compare-head">
          <h3>Perbandingan wilayah ({snapshot.period})</h3>
          <button type="button" className="tg-reset" onClick={() => onCompareChange('')}>Tutup perbandingan</button>
        </div>
        <div className="tg-worker-compare-grid">
          <div className="tg-worker-compare-item">
            <span className="tg-worker-compare-name">{pinned.name}</span>
            <strong className="tg-worker-compare-value">{regionValue(pinned)}</strong>
          </div>
          <div className="tg-worker-compare-item">
            <span className="tg-worker-compare-name">{compared.name}</span>
            <strong className="tg-worker-compare-value">{regionValue(compared)}</strong>
          </div>
          <div className="tg-worker-compare-diff">
            <span className="tg-worker-compare-name">{pinned.name} vs {compared.name}</span>
            <strong className="tg-worker-compare-value">Selisih: {diffLabel ?? missingValue}</strong>
          </div>
        </div>
      </section>
    )}

    {!mode && (
      <section className="tg-worker-ranking" aria-labelledby={`${id}-ranking-heading`}>
        <div className="tg-worker-ranking-head">
          <h3 id={`${id}-ranking-heading`}>Peringkat wilayah ({filteredSorted.length})</h3>
          <div className="tg-worker-sort" role="group" aria-label="Urutan peringkat">
            <button type="button" aria-pressed={sortBy === 'value'} onClick={() => setSortBy('value')}>Tertinggi</button>
            <button type="button" aria-pressed={sortBy === 'name'} onClick={() => setSortBy('name')}>A–Z</button>
          </div>
        </div>
        {filteredSorted.length ? <div className="tg-worker-table">
          <table>
            <caption className="sr-only">{snapshot.title}{snapshot.period ? `, ${snapshot.period}` : ''}</caption>
            <thead>
              <tr>
                <th scope="col">Kabupaten atau kota</th>
                <th scope="col">{unit ? `Nilai (${unit})` : 'Nilai'}</th>
                {pinned && <th scope="col">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {filteredSorted.map(region => {
                const isSelected = region.id === selected;
                const isCompared = region.id === compared?.id;
                return (
                  <tr key={region.id} data-selected={isSelected || undefined} data-compared={isCompared || undefined}>
                    <th scope="row">
                      <button
                        className="tg-reset"
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => pick(isSelected ? '' : region.id)}
                      >{region.name}</button>
                    </th>
                    <td>
                      <span>{regionValue(region)}</span>
                      {region.value !== null && axisEnd > 0 && (
                        <svg className="tg-worker-bar" width="100%" height="8" aria-hidden="true">
                          <rect
                            width="100%"
                            height="8"
                            rx="2"
                            fill={region.color}
                            style={{ transform: `scaleX(${Math.max(0, Math.min(1, region.value / axisEnd))})` }}
                          />
                        </svg>
                      )}
                    </td>
                    {pinned && (
                      <td className="tg-worker-row-action">
                        {isSelected ? (
                          <span className="tg-worker-row-badge">Terpilih</span>
                        ) : (
                          <button
                            type="button"
                            className="tg-worker-compare-btn"
                            aria-pressed={isCompared}
                            onClick={() => onCompareChange(isCompared ? '' : region.id)}
                          >{isCompared ? 'Dibandingkan' : 'Bandingkan'}</button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div> : <p className="tg-worker-ranking-empty">Tidak ada wilayah yang cocok dengan pencarian.</p>}
      </section>
    )}

    {!mode && (
      <details className="tg-worker-source-details">
        <summary>Sumber &amp; catatan data ({snapshot.period})</summary>
        <div className="tg-worker-source-body">
          <p className="tg-worker-attribution">
            <span><strong>Sumber data:</strong> <Source label={snapshot.sourceLabel} href={snapshot.sourceUrl} fallback="Buka sumber data" /></span>
            <span><strong>Batas wilayah:</strong> <Source label={cleanedGeography} href={snapshot.geographyUrl} fallback="Buka sumber batas wilayah" /></span>
          </p>
          {cleanedNote && <p className="tg-worker-note">{cleanedNote}</p>}
        </div>
      </details>
    )}
  </>;
}

export default function WorkerExplorer({
  regionId,
  indicator = 'tpt',
  regionType = '',
  compareId,
  navigate,
}: ExplorerProps) {
  return (
    <WorkerMap
      regionId={regionId}
      indicator={indicator}
      regionType={regionType}
      compareId={compareId}
      navigate={navigate}
    />
  );
}

export function WorkerMapPreview({ mode, regionId, onSearch }: PreviewProps) {
  return <WorkerMap regionId={regionId} mode={mode} onSearch={onSearch} />;
}

function WorkerMap({
  regionId,
  indicator: indicatorProp = 'tpt',
  regionType: regionTypeProp = '',
  compareId: compareIdProp,
  navigate,
  mode,
  onSearch,
}: {
  regionId?: string;
  indicator?: WorkerIndicator;
  regionType?: RegionType | '';
  compareId?: string;
  navigate?: (url: string) => void;
  mode?: PreviewMode;
  onSearch?: PreviewProps['onSearch'];
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const explorerRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const [request, setRequest] = useState<{ indicator: Indicator }>({ indicator: indicatorProp });
  const [loaded, setLoaded] = useState<{ request: { indicator: Indicator }; state: LoadState }>();
  const [companies, setCompanies] = useState<EnrichedCompany[]>([]);
  const [selected, setSelected] = useState(regionId ?? '');
  const [activeRegionType, setActiveRegionType] = useState<RegionType | ''>(regionTypeProp);
  const [activeCompareId, setActiveCompareId] = useState(
    compareIdProp && compareIdProp !== (regionId ?? '') ? compareIdProp : '',
  );

  useEffect(() => {
    setRequest(current => (current.indicator === indicatorProp ? current : { indicator: indicatorProp }));
  }, [indicatorProp]);

  useEffect(() => {
    setSelected(regionId ?? '');
  }, [regionId]);

  useEffect(() => {
    setActiveRegionType(regionTypeProp);
  }, [regionTypeProp]);

  useEffect(() => {
    setActiveCompareId(compareIdProp && compareIdProp !== (regionId ?? '') ? compareIdProp : '');
  }, [compareIdProp, regionId]);

  useEffect(() => {
    const controller = new AbortController();
    void loadSnapshot(request.indicator, controller.signal).catch((): LoadState => ({ status: 'error' })).then(state => {
      if (!controller.signal.aborted) setLoaded({ request, state });
    });
    return () => controller.abort();
  }, [request]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchCompanies(undefined, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setCompanies(data.companies);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCompanies([]);
      });
    return () => controller.abort();
  }, []);

  const state = loaded?.request === request ? loaded.state : undefined;
  const snapshot = state?.status === 'ready' ? state.snapshot : null;
  const activeIndicator = indicators[request.indicator];

  useScrollRevealSections(
    explorerRef,
    !mode && snapshot
      ? '.tg-worker-figure, .tg-worker-reading, .tg-worker-compare, .tg-worker-ranking, .tg-worker-source-details'
      : '',
    snapshot ? `${request.indicator}:${snapshot.period}:${activeCompareId}` : '',
  );

  function commit(patch: {
    indicator?: Indicator;
    selected?: string;
    regionType?: RegionType | '';
    compareId?: string;
  }) {
    const nextIndicator = patch.indicator ?? request.indicator;
    const nextSelected = patch.selected !== undefined ? patch.selected : selected;
    const nextRegionType = patch.regionType !== undefined ? patch.regionType : activeRegionType;
    const rawCompare = patch.compareId !== undefined ? patch.compareId : activeCompareId;
    const nextCompare = nextSelected && rawCompare && rawCompare !== nextSelected ? rawCompare : '';

    if (nextIndicator !== request.indicator) setRequest({ indicator: nextIndicator });
    setSelected(nextSelected);
    setActiveRegionType(nextRegionType);
    setActiveCompareId(nextCompare);

    if (!mode && navigate) {
      navigate(buildWorkerUrl({
        wilayah: nextSelected || undefined,
        indikator: nextIndicator,
        tipe: nextRegionType || undefined,
        banding: nextCompare || undefined,
      }));
    }
  }

  const Heading = mode ? 'h3' : 'h2';

  return (
    <section
      ref={explorerRef}
      className={`tg-worker-explorer${mode ? ` tg-worker-preview tg-worker-preview--${mode}` : ''}`}
      aria-labelledby={titleId}
    >
      <Heading id={titleId} tabIndex={-1} ref={heading}>
        {mode ? 'Peta Pengangguran Terbuka (TPT) Jawa Barat' : snapshot?.title ?? activeIndicator.title}
      </Heading>
      {!mode && (
        <p className="tg-worker-period">
          Data {snapshot?.period ?? activeIndicator.period} ({snapshot?.unit ?? activeIndicator.unit})
        </p>
      )}

      {!snapshot && !mode && (
        <div className="tg-worker-tools">
          <label className="tg-field">Data yang ditampilkan
            <select value={request.indicator} onChange={event => {
              const next = event.target.value;
              if ((next === 'tpt' || next === 'employed') && next !== request.indicator) {
                commit({ indicator: next });
              }
            }}>
              {Object.entries(indicators).map(([value, { label, period }]) =>
                <option key={value} value={value}>
                  {INDICATOR_OPTION_LABELS[value as Indicator] ?? label} ({period})
                </option>)}
            </select>
          </label>
        </div>
      )}

      {!snapshot && (
        <p role="status">
          {state?.status === 'error' ? `Peta ${activeIndicator.label} tidak dapat dimuat.` : `Memuat peta ${activeIndicator.label}…`}
        </p>
      )}
      {state?.status === 'error' && (
        <button type="button" className="tg-reset" onClick={() => {
          heading.current?.focus();
          setRequest({ indicator: request.indicator });
        }}>Muat ulang peta</button>
      )}

      {snapshot && <>
        {state?.status === 'ready' && state.cached && (
          <p className="tg-worker-cached">Menampilkan data peta terakhir yang tersimpan karena koneksi sedang bermasalah.</p>
        )}
        <RegionViews
          snapshot={snapshot}
          indicatorKey={request.indicator}
          selectedId={selected}
          regionType={activeRegionType}
          compareId={activeCompareId}
          companies={companies}
          onIndicatorChange={next => commit({ indicator: next })}
          onRegionTypeChange={next => commit({ regionType: next })}
          onPick={next => commit({ selected: next })}
          onCompareChange={next => commit({ compareId: next })}
          navigate={navigate}
          mode={mode}
          onSearch={onSearch}
        />
        {mode && (
          <p className="tg-worker-preview-source">
            Sumber:{' '}
            {snapshot.sourceUrl ? (
              <a href={snapshot.sourceUrl}>BPS Jawa Barat ({snapshot.period})</a>
            ) : (
              `BPS Jawa Barat (${snapshot.period})`
            )}
          </p>
        )}
      </>}
    </section>
  );
}
