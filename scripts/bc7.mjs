/**
 * Pure-JS BC7 (DXGI_FORMAT_BC7_UNORM / 98) block decoder.
 * Implements the official Microsoft Direct3D BC7 format specification (modes 0–7).
 */

// 2-subset partition table (64 partitions × 16 texels, 1 bit per texel)
const P2 = [
  0xcccc, 0x8888, 0xeeee, 0xecc8, 0xc880, 0xfeec, 0xfec8, 0xec80,
  0xc800, 0xffec, 0xfe80, 0xe800, 0xffe8, 0xff00, 0xfff0, 0xf000,
  0xf710, 0x008e, 0x7100, 0x08ce, 0x008c, 0x7310, 0x3100, 0x8cce,
  0x088c, 0x3110, 0x6666, 0x366c, 0x17e8, 0x0ff0, 0x718e, 0x399c,
  0xaaaa, 0xf0f0, 0x5a5a, 0x33cc, 0x3c3c, 0x55aa, 0x9696, 0xa55a,
  0x73ce, 0x13c8, 0x324c, 0x3bdc, 0x6996, 0xc33c, 0x9966, 0x0660,
  0x0272, 0x04e4, 0x4e40, 0x2720, 0xc936, 0x936c, 0x39c6, 0x639c,
  0x9336, 0x9cc6, 0x817e, 0xe718, 0xccf0, 0x0fcc, 0x7744, 0xee22,
];

// 3-subset partition table (64 partitions × 16 texels, 2 bits per texel packed as BigInt-free pairs)
// Stored as 16-entry strings of '0','1','2' for readability and zero bit-shift bugs.
const P3 = [
  "0011001102212222", "0001001122112221", "0000200122112211", "0222002200110111",
  "0000000011221122", "0011001100220022", "0022002211111111", "0011001122112211",
  "0000000011112222", "0000111111112222", "0000111122222222", "0012001200120012",
  "0112011201120112", "0122012201220122", "0011011211221222", "0011201122012220",
  "0001001101121122", "0111001120012200", "0000001101121122", "0000001101221122",
  "0111011102220222", "0001000122212221", "0000001100112222", "0000110022112211",
  "0120012001200120", "0000111122220000", "0112011220112201", "0011011202212221",
  "0022012201120112", "0000111120112201", "0111001100012220", "0011001201122112",
  "0101010122222222", "0000222201010101", "0210021002100210", "0011221100112211",
  "0022112200221122", "0102010201020102", "0210210210210210", "0101121220200101",
  "0011220011220011", "0001001201221222", "0022001122001122", "0111001200022222",
  "0011001211221222", "0211022100210002", "0212021202120212", "0022002211221122",
  "0101212122210001", "0111211102220022", "0000000211121112", "0000222200011112",
  "0112011202222222", "0012001200122222", "0112211222112221", "0011011211222222",
  "0011001100112222", "0000111112222222", "0001001101111222", "0000000011111222",
  "0000001200120122", "0011001122002200", "0000000000111122", "0011011211221122",
];

// Second anchor index for 2-subset partitions
const A2 = [
  15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15,
  15,  2,  8,  2,  2,  8,  8, 15,  2,  8,  2,  2,  8,  8,  2,  2,
  15, 15,  6,  8,  2,  8, 15, 15,  2,  8,  2,  2,  2, 15, 15,  6,
   6,  2,  6,  8, 15, 15,  2,  2, 15, 15, 15, 15, 15,  2,  2, 15,
];

// Second and third anchor indices for 3-subset partitions
const A3A = [
   3,  3, 15, 15,  8,  3, 15, 15,  8,  8,  6,  6,  6,  5,  3,  3,
   3,  3,  8, 15,  3,  3,  6, 10,  5,  8,  8,  6,  8,  5, 15, 15,
   8, 15,  3,  5,  6, 10,  8, 15, 15,  3, 15,  5, 15, 15, 15, 15,
   3, 15,  5,  5,  5,  8,  5, 10,  5, 10,  8, 13, 15, 12,  3,  3,
];
const A3B = [
  15,  8,  8,  3, 15, 15,  3,  8, 15, 15, 15, 15, 15, 15, 15,  8,
  15,  8, 15,  3, 15,  8, 15,  8,  3, 15,  6, 10, 15, 15, 10,  8,
  15,  3, 15, 10,  8, 15,  3,  8,  3, 15,  8, 15, 15,  3, 15,  3,
   8,  3, 15, 10,  8, 15,  8, 15, 15,  3, 15, 10,  3, 15, 15,  8,
];

// Interpolation weights
const W2 = [0, 21, 43, 64];
const W3 = [0, 9, 18, 27, 37, 46, 55, 64];
const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
const WEIGHTS = [null, null, W2, W3, W4];

// Mode parameters: [numSubsets, partitionBits, rotationBits, idxSelBits, colorBits, alphaBits, epPBits, spPBits, idxBits, idxBits2]
const MODES = [
  [3, 4, 0, 0, 4, 0, 1, 0, 3, 0], // mode 0
  [2, 6, 0, 0, 6, 0, 0, 1, 3, 0], // mode 1
  [3, 6, 0, 0, 5, 0, 0, 0, 2, 0], // mode 2
  [2, 6, 0, 0, 7, 0, 1, 0, 2, 0], // mode 3
  [1, 0, 2, 1, 5, 6, 0, 0, 2, 3], // mode 4
  [1, 0, 2, 0, 7, 8, 0, 0, 2, 2], // mode 5
  [1, 0, 0, 0, 7, 7, 1, 0, 4, 0], // mode 6
  [2, 6, 0, 0, 5, 5, 1, 0, 2, 0], // mode 7
];

class BitReader {
  constructor(buf, off) {
    this.buf = buf;
    this.off = off;
    this.bit = 0;
  }
  read(n) {
    let val = 0;
    for (let i = 0; i < n; i++) {
      const byte = this.buf[this.off + (this.bit >> 3)];
      val |= ((byte >> (this.bit & 7)) & 1) << i;
      this.bit++;
    }
    return val;
  }
}

function unquantize(v, bits) {
  if (bits >= 8) return v;
  const shifted = v << (8 - bits);
  return shifted | (shifted >> bits);
}

function interp(e0, e1, w) {
  return ((64 - w) * e0 + w * e1 + 32) >> 6;
}

function decodeBlock(buf, off, outBlock) {
  const br = new BitReader(buf, off);
  let mode = 0;
  while (mode < 8 && br.read(1) === 0) mode++;
  if (mode >= 8) {
    outBlock.fill(0);
    return;
  }

  const [ns, pBits, rotBits, idxSelBits, cBits, aBits, epP, spP, ib1, ib2] = MODES[mode];
  const partition = pBits > 0 ? br.read(pBits) : 0;
  const rotation = rotBits > 0 ? br.read(rotBits) : 0;
  const idxSel = idxSelBits > 0 ? br.read(idxSelBits) : 0;

  const numEp = ns * 2;
  const ep = Array.from({ length: numEp }, () => [0, 0, 0, 255]);

  // Read color channels (R, G, B)
  for (let ch = 0; ch < 3; ch++) {
    for (let i = 0; i < numEp; i++) ep[i][ch] = br.read(cBits);
  }
  // Read alpha channel if present
  if (aBits > 0) {
    for (let i = 0; i < numEp; i++) ep[i][3] = br.read(aBits);
  }

  // Read P-bits
  if (epP) {
    const tCBits = cBits + 1;
    const tABits = aBits > 0 ? aBits + 1 : 0;
    for (let i = 0; i < numEp; i++) {
      const p = br.read(1);
      ep[i][0] = (ep[i][0] << 1) | p;
      ep[i][1] = (ep[i][1] << 1) | p;
      ep[i][2] = (ep[i][2] << 1) | p;
      if (tABits) ep[i][3] = (ep[i][3] << 1) | p;
    }
    for (let i = 0; i < numEp; i++) {
      ep[i][0] = unquantize(ep[i][0], tCBits);
      ep[i][1] = unquantize(ep[i][1], tCBits);
      ep[i][2] = unquantize(ep[i][2], tCBits);
      if (tABits) ep[i][3] = unquantize(ep[i][3], tABits);
    }
  } else if (spP) {
    const tCBits = cBits + 1;
    for (let s = 0; s < ns; s++) {
      const p = br.read(1);
      for (let k = 0; k < 2; k++) {
        const i = s * 2 + k;
        ep[i][0] = unquantize((ep[i][0] << 1) | p, tCBits);
        ep[i][1] = unquantize((ep[i][1] << 1) | p, tCBits);
        ep[i][2] = unquantize((ep[i][2] << 1) | p, tCBits);
      }
    }
  } else {
    for (let i = 0; i < numEp; i++) {
      ep[i][0] = unquantize(ep[i][0], cBits);
      ep[i][1] = unquantize(ep[i][1], cBits);
      ep[i][2] = unquantize(ep[i][2], cBits);
      if (aBits > 0) ep[i][3] = unquantize(ep[i][3], aBits);
    }
  }

  // Subset index lookup per texel
  const subsets = new Uint8Array(16);
  const anchors = new Uint8Array(16);
  anchors[0] = 1;
  if (ns === 2) {
    const mask = P2[partition];
    for (let i = 0; i < 16; i++) subsets[i] = (mask >> i) & 1;
    anchors[A2[partition]] = 1;
  } else if (ns === 3) {
    const pat = P3[partition];
    for (let i = 0; i < 16; i++) subsets[i] = pat.charCodeAt(i) - 48;
    anchors[A3A[partition]] = 1;
    anchors[A3B[partition]] = 1;
  }

  // Read primary indices
  const idx1 = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    idx1[i] = br.read(anchors[i] ? ib1 - 1 : ib1);
  }
  // Read secondary indices (modes 4 & 5)
  const idx2 = new Uint8Array(16);
  if (ib2 > 0) {
    for (let i = 0; i < 16; i++) {
      idx2[i] = br.read(i === 0 ? ib2 - 1 : ib2);
    }
  }

  const w1 = WEIGHTS[ib1];
  const w2 = ib2 > 0 ? WEIGHTS[ib2] : null;

  for (let i = 0; i < 16; i++) {
    const s = subsets[i];
    const e0 = ep[s * 2];
    const e1 = ep[s * 2 + 1];

    let wc, wa;
    if (ib2 > 0) {
      if (idxSel === 0) {
        wc = w1[idx1[i]];
        wa = w2[idx2[i]];
      } else {
        wc = w2[idx2[i]];
        wa = w1[idx1[i]];
      }
    } else {
      wc = w1[idx1[i]];
      wa = wc;
    }

    let r = interp(e0[0], e1[0], wc);
    let g = interp(e0[1], e1[1], wc);
    let b = interp(e0[2], e1[2], wc);
    let a = aBits > 0 ? interp(e0[3], e1[3], wa) : 255;

    // Channel rotation (modes 4 & 5)
    if (rotation === 1) { const t = r; r = a; a = t; }
    else if (rotation === 2) { const t = g; g = a; a = t; }
    else if (rotation === 3) { const t = b; b = a; a = t; }

    const o = i * 4;
    outBlock[o] = r;
    outBlock[o + 1] = g;
    outBlock[o + 2] = b;
    outBlock[o + 3] = a;
  }
}

export function decodeBC7(buf, offset, width, height) {
  const rgba = new Uint8Array(width * height * 4);
  const bxCount = Math.ceil(width / 4);
  const byCount = Math.ceil(height / 4);
  const block = new Uint8Array(64);
  let pos = offset;

  for (let by = 0; by < byCount; by++) {
    for (let bx = 0; bx < bxCount; bx++) {
      decodeBlock(buf, pos, block);
      pos += 16;
      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const src = (py * 4 + px) * 4;
          const dst = (y * width + x) * 4;
          rgba[dst] = block[src];
          rgba[dst + 1] = block[src + 1];
          rgba[dst + 2] = block[src + 2];
          rgba[dst + 3] = block[src + 3];
        }
      }
    }
  }
  return rgba;
}
