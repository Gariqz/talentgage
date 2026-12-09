import { useMemo } from 'react';

type BlockGroup = {
  count: number;
  dataCodewords: number;
  ecCodewords: number;
};

type VersionSpec = {
  version: number;
  totalCodewords: number;
  maxBytes: number;
  alignment: readonly number[];
  blocks: readonly BlockGroup[];
};

// ISO/IEC 18004 Error Correction Level L, Byte mode (8-bit length for Versions 2..9)
const VERSION_SPECS: readonly VersionSpec[] = [
  {
    version: 2,
    totalCodewords: 44,
    maxBytes: 32,
    alignment: [6, 18],
    blocks: [{ count: 1, dataCodewords: 34, ecCodewords: 10 }],
  },
  {
    version: 3,
    totalCodewords: 70,
    maxBytes: 53,
    alignment: [6, 22],
    blocks: [{ count: 1, dataCodewords: 55, ecCodewords: 15 }],
  },
  {
    version: 4,
    totalCodewords: 100,
    maxBytes: 78,
    alignment: [6, 26],
    blocks: [{ count: 1, dataCodewords: 80, ecCodewords: 20 }],
  },
  {
    version: 5,
    totalCodewords: 134,
    maxBytes: 106,
    alignment: [6, 30],
    blocks: [{ count: 1, dataCodewords: 108, ecCodewords: 26 }],
  },
  {
    version: 6,
    totalCodewords: 172,
    maxBytes: 134,
    alignment: [6, 34],
    blocks: [{ count: 2, dataCodewords: 68, ecCodewords: 18 }],
  },
  {
    version: 7,
    totalCodewords: 196,
    maxBytes: 154,
    alignment: [6, 22, 38],
    blocks: [{ count: 2, dataCodewords: 78, ecCodewords: 20 }],
  },
  {
    version: 8,
    totalCodewords: 242,
    maxBytes: 192,
    alignment: [6, 24, 42],
    blocks: [{ count: 2, dataCodewords: 97, ecCodewords: 24 }],
  },
  {
    version: 9,
    totalCodewords: 292,
    maxBytes: 230,
    alignment: [6, 26, 46],
    blocks: [{ count: 2, dataCodewords: 116, ecCodewords: 30 }],
  },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < ecCount; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j++) {
      rem[j] = rem[j + 1];
    }
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function encodeDataBytes(payload: Uint8Array, spec: VersionSpec): Uint8Array {
  const totalDataCodewords = spec.blocks.reduce(
    (sum, group) => sum + group.count * group.dataCodewords,
    0,
  );
  const totalDataBits = totalDataCodewords * 8;
  const bits: number[] = [];

  const pushBits = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) {
      bits.push((value >> i) & 1);
    }
  };

  // Mode 0100 (Byte), 8-bit character count indicator
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (let i = 0; i < payload.length; i++) {
    pushBits(payload[i], 8);
  }

  // Terminator (up to 4 zero bits)
  const terminatorLen = Math.min(4, totalDataBits - bits.length);
  for (let i = 0; i < terminatorLen; i++) {
    bits.push(0);
  }

  // Pad to byte boundary
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const out = new Uint8Array(totalDataCodewords);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let byteVal = 0;
    for (let b = 0; b < 8; b++) {
      byteVal = (byteVal << 1) | bits[i + b];
    }
    out[byteIdx++] = byteVal;
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < totalDataCodewords) {
    out[byteIdx++] = padBytes[padIdx % 2];
    padIdx++;
  }

  return out;
}

function buildCodewordBits(dataBytes: Uint8Array, spec: VersionSpec): number[] {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (const group of spec.blocks) {
    for (let i = 0; i < group.count; i++) {
      const slice = dataBytes.slice(offset, offset + group.dataCodewords);
      offset += group.dataCodewords;
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, group.ecCodewords));
    }
  }

  const maxDataLen = Math.max(...dataBlocks.map(b => b.length));
  const maxEcLen = Math.max(...ecBlocks.map(b => b.length));
  const bits: number[] = [];

  const appendByte = (val: number) => {
    for (let bit = 7; bit >= 0; bit--) {
      bits.push((val >> bit) & 1);
    }
  };

  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) appendByte(block[i]);
    }
  }
  for (let i = 0; i < maxEcLen; i++) {
    for (const block of ecBlocks) {
      if (i < block.length) appendByte(block[i]);
    }
  }

  return bits;
}

function computeFormatBits(mask: number): number {
  // Error correction level L = 01
  const data = (0b01 << 3) | (mask & 0x7);
  let rem = data << 10;
  for (let i = 4; i >= 0; i--) {
    if ((rem >> (i + 10)) & 1) {
      rem ^= 0x537 << i;
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 5; i >= 0; i--) {
    if ((rem >> (i + 12)) & 1) {
      rem ^= 0x1f25 << i;
    }
  }
  return (version << 12) | rem;
}

function createBoolGrid(size: number): boolean[][] {
  return Array.from({ length: size }, () => Array<boolean>(size).fill(false));
}

function placeFinder(
  modules: boolean[][],
  isFunc: boolean[][],
  topRow: number,
  leftCol: number,
  size: number,
) {
  for (let dr = -1; dr <= 7; dr++) {
    const r = topRow + dr;
    if (r < 0 || r >= size) continue;
    for (let dc = -1; dc <= 7; dc++) {
      const c = leftCol + dc;
      if (c < 0 || c >= size) continue;
      isFunc[r][c] = true;
      if (dr === -1 || dr === 7 || dc === -1 || dc === 7) {
        modules[r][c] = false;
      } else {
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        modules[r][c] = isBorder || isCenter;
      }
    }
  }
}

function placeAlignment(
  modules: boolean[][],
  isFunc: boolean[][],
  centerRow: number,
  centerCol: number,
) {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const r = centerRow + dr;
      const c = centerCol + dc;
      isFunc[r][c] = true;
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      modules[r][c] = dist === 2 || dist === 0;
    }
  }
}

function writeFormatInfo(modules: boolean[][], size: number, mask: number) {
  const format = computeFormatBits(mask);
  for (let i = 0; i <= 14; i++) {
    const bit = ((format >> i) & 1) === 1;

    // Copy 1: top-left finder perimeter
    if (i < 6) {
      modules[8][i] = bit;
    } else if (i === 6) {
      modules[8][7] = bit;
    } else if (i === 7) {
      modules[8][8] = bit;
    } else if (i === 8) {
      modules[7][8] = bit;
    } else {
      modules[14 - i][8] = bit;
    }

    // Copy 2: bottom-left and top-right perimeters
    if (i < 8) {
      modules[size - 1 - i][8] = bit;
    } else {
      modules[8][size - 15 + i] = bit;
    }
  }
}

function maskPredicate(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function scoreLineRuns(line: boolean[]): number {
  let penalty = 0;
  let runLen = 1;
  for (let i = 1; i < line.length; i++) {
    if (line[i] === line[i - 1]) {
      runLen++;
    } else {
      if (runLen >= 5) penalty += 3 + (runLen - 5);
      runLen = 1;
    }
  }
  if (runLen >= 5) penalty += 3 + (runLen - 5);

  for (let i = 0; i <= line.length - 11; i++) {
    const matchesA =
      line[i] &&
      !line[i + 1] &&
      line[i + 2] &&
      line[i + 3] &&
      line[i + 4] &&
      !line[i + 5] &&
      line[i + 6] &&
      !line[i + 7] &&
      !line[i + 8] &&
      !line[i + 9] &&
      !line[i + 10];
    const matchesB =
      !line[i] &&
      !line[i + 1] &&
      !line[i + 2] &&
      !line[i + 3] &&
      line[i + 4] &&
      !line[i + 5] &&
      line[i + 6] &&
      line[i + 7] &&
      line[i + 8] &&
      !line[i + 9] &&
      line[i + 10];
    if (matchesA || matchesB) penalty += 40;
  }
  return penalty;
}

function evaluatePenalty(modules: boolean[][]): number {
  const size = modules.length;
  let penalty = 0;

  for (let r = 0; r < size; r++) {
    penalty += scoreLineRuns(modules[r]);
  }
  for (let c = 0; c < size; c++) {
    const col: boolean[] = [];
    for (let r = 0; r < size; r++) col.push(modules[r][c]);
    penalty += scoreLineRuns(col);
  }

  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  let darkCount = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) darkCount++;
    }
  }
  const percent = (darkCount * 100) / (size * size);
  const k = Math.floor(Math.abs(percent - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export function encodeQrMatrix(text: string): boolean[][] {
  if (!text.trim()) return [];

  const payload = new TextEncoder().encode(text);
  const spec = VERSION_SPECS.find(candidate => payload.length <= candidate.maxBytes);
  if (!spec) return [];

  const size = 4 * spec.version + 17;
  const modules = createBoolGrid(size);
  const isFunc = createBoolGrid(size);

  // Finder patterns and separators
  placeFinder(modules, isFunc, 0, 0, size);
  placeFinder(modules, isFunc, 0, size - 7, size);
  placeFinder(modules, isFunc, size - 7, 0, size);

  // Timing patterns
  for (let i = 8; i <= size - 9; i++) {
    const dark = i % 2 === 0;
    isFunc[6][i] = true;
    modules[6][i] = dark;
    isFunc[i][6] = true;
    modules[i][6] = dark;
  }

  // Alignment patterns
  for (const cy of spec.alignment) {
    for (const cx of spec.alignment) {
      const overlapsFinder =
        (cy <= 8 && cx <= 8) ||
        (cy <= 8 && cx >= size - 9) ||
        (cy >= size - 9 && cx <= 8);
      if (!overlapsFinder) {
        placeAlignment(modules, isFunc, cy, cx);
      }
    }
  }

  // Dark module at (4*V + 9, 8)
  modules[4 * spec.version + 9][8] = true;
  isFunc[4 * spec.version + 9][8] = true;

  // Reserve format info cells
  for (let i = 0; i <= 8; i++) {
    isFunc[8][i] = true;
    isFunc[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8][size - 1 - i] = true;
    if (i < 7) {
      isFunc[size - 1 - i][8] = true;
    }
  }

  // Version info for Versions >= 7
  if (spec.version >= 7) {
    const versionBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const bit = ((versionBits >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = i % 3;
      modules[a][size - 11 + b] = bit;
      isFunc[a][size - 11 + b] = true;
      modules[size - 11 + b][a] = bit;
      isFunc[size - 11 + b][a] = true;
    }
  }

  // Data and Reed-Solomon ECC zig-zag placement
  const dataBytes = encodeDataBytes(payload, spec);
  const bits = buildCodewordBits(dataBytes, spec);

  let bitIdx = 0;
  let col = size - 1;
  let upward = true;
  while (col > 0) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!isFunc[r][c]) {
          modules[r][c] = bitIdx < bits.length ? bits[bitIdx++] === 1 : false;
        }
      }
    }
    col -= 2;
    upward = !upward;
  }

  // Choose the mask pattern (0..7) with the lowest penalty score
  let bestScore = Number.POSITIVE_INFINITY;
  let bestGrid = modules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (isFunc[r][c] ? val : val !== maskPredicate(mask, r, c))),
    );
    writeFormatInfo(candidate, size, mask);
    const score = evaluatePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }

  return bestGrid;
}

function matrixToPath(matrix: boolean[][], margin: number): string {
  const size = matrix.length;
  const segments: string[] = [];

  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!matrix[r][c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < size && matrix[r][c]) {
        c++;
      }
      const width = c - start;
      segments.push(`M${start + margin},${r + margin}h${width}v1h-${width}z`);
    }
  }

  return segments.join('');
}

export type QrMatrixProps = {
  value: string;
  size?: number;
  margin?: number;
  label?: string;
  className?: string;
};

export function QrMatrix({
  value,
  size = 196,
  margin = 2,
  label = 'Kode QR pembayaran',
  className,
}: QrMatrixProps) {
  const { totalSize, pathData } = useMemo(() => {
    const matrix = encodeQrMatrix(value);
    if (matrix.length === 0) {
      return { totalSize: 0, pathData: '' };
    }
    const safeMargin = Math.max(0, Math.floor(margin));
    return {
      totalSize: matrix.length + safeMargin * 2,
      pathData: matrixToPath(matrix, safeMargin),
    };
  }, [value, margin]);

  if (totalSize === 0 || !pathData) {
    return (
      <div
        className={className}
        role="img"
        aria-label={label}
        style={{
          width: size,
          height: size,
          display: 'grid',
          placeItems: 'center',
          padding: '1rem',
          textAlign: 'center',
          borderRadius: '12px',
          backgroundColor: '#f8fafc',
          border: '1px dashed #cbd5e1',
          color: '#475569',
          fontSize: '0.8rem',
          lineHeight: 1.4,
        }}
      >
        <span>Kode QR belum tersedia</span>
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${totalSize} ${totalSize}`}
      role="img"
      aria-label={label}
      className={className}
      shapeRendering="crispEdges"
    >
      <rect width={totalSize} height={totalSize} fill="#ffffff" />
      <path d={pathData} fill="#111827" />
    </svg>
  );
}
