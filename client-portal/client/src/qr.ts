// Self-contained QR encoder (byte mode, error-correction level M,
// versions 1-5). No external dependency and no CDN: the slip QR must work
// offline in the webview and encode only the token / donation code.
//
// Implements the standard QR construction: Galois-field Reed-Solomon error
// correction, block interleaving, module placement, all 8 masks with
// penalty scoring, and BCH format information.

interface VersionSpec {
  totalCodewords: number;
  ecPerBlock: number;
  blocks: number;
  dataPerBlock: number;
  remainderBits: number;
  alignment: number[];
}

// EC level M parameters for versions 1..5.
const VERSIONS: VersionSpec[] = [
  { totalCodewords: 26, ecPerBlock: 10, blocks: 1, dataPerBlock: 16, remainderBits: 0, alignment: [] },
  { totalCodewords: 44, ecPerBlock: 16, blocks: 1, dataPerBlock: 28, remainderBits: 7, alignment: [6, 18] },
  { totalCodewords: 70, ecPerBlock: 26, blocks: 1, dataPerBlock: 44, remainderBits: 7, alignment: [6, 22] },
  { totalCodewords: 100, ecPerBlock: 18, blocks: 2, dataPerBlock: 32, remainderBits: 7, alignment: [6, 26] },
  { totalCodewords: 134, ecPerBlock: 24, blocks: 2, dataPerBlock: 43, remainderBits: 7, alignment: [6, 30] },
];

// GF(256) tables with primitive polynomial x^8+x^4+x^3+x^2+1 (0x11d).
const EXP = new Array<number>(512).fill(0);
const LOG = new Array<number>(256).fill(0);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255] ?? 0;
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[(LOG[a] ?? 0) + (LOG[b] ?? 0)] ?? 0;
}

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      const coeff = poly[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ gfMul(coeff, EXP[i] ?? 0);
      next[j + 1] = (next[j + 1] ?? 0) ^ coeff;
    }
    poly = next;
  }
  return poly; // coefficients, highest degree last
}

function rsRemainder(data: number[], ecLength: number): number[] {
  const gen = rsGenerator(ecLength);
  const result = new Array<number>(ecLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ (result.shift() ?? 0);
    result.push(0);
    if (factor !== 0) {
      // Generator coefficients are stored lowest-degree first; the shift
      // register consumes them highest-degree first (excluding x^ecLength).
      for (let i = 0; i < ecLength; i++) {
        result[i] = (result[i] ?? 0) ^ gfMul(gen[ecLength - 1 - i] ?? 0, factor);
      }
    }
  }
  return result;
}

class BitBuffer {
  bits: number[] = [];
  push(value: number, length: number) {
    for (let i = length - 1; i >= 0; i--) this.bits.push((value >> i) & 1);
  }
}

function buildDataCodewords(bytes: number[], spec: VersionSpec): number[] {
  const capacityBits = spec.dataPerBlock * spec.blocks * 8;
  const buffer = new BitBuffer();
  buffer.push(0b0100, 4); // byte mode
  buffer.push(bytes.length, 8); // length (versions 1-9)
  for (const byte of bytes) buffer.push(byte, 8);
  // Terminator and byte alignment.
  const terminator = Math.min(4, capacityBits - buffer.bits.length);
  buffer.push(0, terminator);
  while (buffer.bits.length % 8 !== 0) buffer.bits.push(0);
  // Pad bytes.
  const pads = [0xec, 0x11];
  let padIndex = 0;
  while (buffer.bits.length < capacityBits) {
    buffer.push(pads[padIndex % 2] ?? 0xec, 8);
    padIndex++;
  }
  const codewords: number[] = [];
  for (let i = 0; i < buffer.bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | (buffer.bits[i + j] ?? 0);
    codewords.push(byte);
  }
  return codewords;
}

function finalMessageBits(bytes: number[], spec: VersionSpec): number[] {
  const data = buildDataCodewords(bytes, spec);
  const blocks: { data: number[]; ec: number[] }[] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const blockData = data.slice(b * spec.dataPerBlock, (b + 1) * spec.dataPerBlock);
    blocks.push({ data: blockData, ec: rsRemainder(blockData, spec.ecPerBlock) });
  }
  const interleaved: number[] = [];
  for (let i = 0; i < spec.dataPerBlock; i++) {
    for (const block of blocks) interleaved.push(block.data[i] ?? 0);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const block of blocks) interleaved.push(block.ec[i] ?? 0);
  }
  const bits: number[] = [];
  for (const byte of interleaved) {
    for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);
  }
  for (let i = 0; i < spec.remainderBits; i++) bits.push(0);
  return bits;
}

type Module = boolean | null; // null = not yet placed

function baseMatrix(version: number, spec: VersionSpec): Module[][] {
  const size = version * 4 + 17;
  const modules: Module[][] = Array.from({ length: size }, () =>
    new Array<Module>(size).fill(null),
  );
  const set = (x: number, y: number, value: boolean) => {
    if (x >= 0 && x < size && y >= 0 && y < size) {
      const row = modules[y];
      if (row) row[x] = value;
    }
  };

  const finder = (x0: number, y0: number) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const inPattern = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        if (!inPattern) {
          set(x0 + dx, y0 + dy, false); // separator
        } else {
          const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
          set(x0 + dx, y0 + dy, ring !== 2);
        }
      }
    }
  };
  finder(0, 0);
  finder(size - 7, 0);
  finder(0, size - 7);

  // Timing patterns.
  for (let i = 8; i < size - 8; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }

  // Alignment patterns.
  for (const cy of spec.alignment) {
    for (const cx of spec.alignment) {
      // Skip positions overlapping finder patterns.
      const overlapsFinder =
        (cx <= 8 && cy <= 8) || (cx >= size - 9 && cy <= 8) || (cx <= 8 && cy >= size - 9);
      if (overlapsFinder) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const ring = Math.max(Math.abs(dx), Math.abs(dy));
          set(cx + dx, cy + dy, ring !== 1);
        }
      }
    }
  }

  // Reserve format information areas (filled after mask choice).
  for (let i = 0; i < 9; i++) {
    if (modules[8]?.[i] === null) set(i, 8, false);
    if (modules[i]?.[8] === null) set(8, i, false);
  }
  for (let i = 0; i < 8; i++) {
    set(size - 1 - i, 8, false);
    set(8, size - 1 - i, false);
  }
  // Dark module.
  set(8, size - 8, true);
  return modules;
}

function formatBits(mask: number): number {
  // EC level M indicator bits = 00.
  const data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
  }
  return (((data << 10) | (rem & 0x3ff)) ^ 0x5412) & 0x7fff;
}

function placeFormat(modules: Module[][], mask: number) {
  const size = modules.length;
  const bits = formatBits(mask);
  const bit = (i: number) => ((bits >> i) & 1) === 1;
  const set = (x: number, y: number, value: boolean) => {
    const row = modules[y];
    if (row) row[x] = value;
  };
  // Standard placement: bit i (LSB first) at successive positions.
  // First copy, around the top-left finder.
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  // Second copy, split along the other finders.
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true); // dark module
}

function maskApplies(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return false;
  }
}

function penaltyScore(modules: boolean[][]): number {
  const size = modules.length;
  let score = 0;
  const lines: boolean[][] = [];
  for (let y = 0; y < size; y++) lines.push(modules[y] ?? []);
  for (let x = 0; x < size; x++) lines.push(modules.map((row) => row[x] ?? false));

  // Rule 1: runs of 5+ same-colour modules.
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
  }
  // Rule 2: 2x2 blocks.
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const v = modules[y]?.[x];
      if (v === modules[y]?.[x + 1] && v === modules[y + 1]?.[x] && v === modules[y + 1]?.[x + 1]) {
        score += 3;
      }
    }
  }
  // Rule 3: finder-like patterns with 4-module light space.
  const patternA = [true, false, true, true, true, false, true, false, false, false, false];
  const patternB = [false, false, false, false, true, false, true, true, true, false, true];
  for (const line of lines) {
    for (let i = 0; i + 11 <= size; i++) {
      const slice = line.slice(i, i + 11);
      if (
        slice.every((v, j) => v === patternA[j]) ||
        slice.every((v, j) => v === patternB[j])
      ) {
        score += 40;
      }
    }
  }
  // Rule 4: proportion of dark modules.
  const dark = modules.flat().filter(Boolean).length;
  const percent = (dark * 100) / (size * size);
  const lower = Math.floor(percent / 5) * 5;
  const upper = lower + 5;
  score += Math.min(Math.abs(lower - 50) / 5, Math.abs(upper - 50) / 5) * 10;
  return score;
}

/**
 * Encode text as a QR module matrix (true = dark). Throws if the text is
 * longer than version 5-M byte capacity (84 bytes) — tokens and donation
 * codes are far below that.
 */
export function encodeQr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 0;
  let spec: VersionSpec | undefined;
  for (let v = 1; v <= VERSIONS.length; v++) {
    const candidate = VERSIONS[v - 1];
    if (!candidate) continue;
    const capacityBytes = Math.floor((candidate.dataPerBlock * candidate.blocks * 8 - 12) / 8);
    if (bytes.length <= capacityBytes) {
      version = v;
      spec = candidate;
      break;
    }
  }
  if (!spec) throw new Error("QR text too long");

  const dataBits = finalMessageBits(bytes, spec);
  const size = version * 4 + 17;

  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const modules = baseMatrix(version, spec);
    // Place data bits in the zigzag, applying the mask to data modules.
    let bitIndex = 0;
    let upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        const y = upward ? size - 1 - vert : vert;
        for (const x of [right, right - 1]) {
          if (modules[y]?.[x] === null) {
            let value = bitIndex < dataBits.length ? dataBits[bitIndex] === 1 : false;
            bitIndex++;
            if (maskApplies(mask, x, y)) value = !value;
            const row = modules[y];
            if (row) row[x] = value;
          }
        }
      }
      upward = !upward;
    }
    placeFormat(modules, mask);
    const filled = modules.map((row) => row.map((cell) => cell === true));
    const score = penaltyScore(filled);
    if (score < bestScore) {
      bestScore = score;
      best = filled;
    }
  }
  if (!best) throw new Error("QR encoding failed");
  return best;
}
