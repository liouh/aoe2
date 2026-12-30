#!/usr/bin/env node
/**
 * Extracts all realistic minimap assets from a local Age of Empires II: DE install
 * into public/terrain/, public/resources/, public/cliffs/, and public/obstacles/.
 *
 * Usage:
 *   node scripts/update-realistic-assets.mjs
 *   node scripts/update-realistic-assets.mjs --aoe2-dir "D:\SteamLibrary\steamapps\common\AoE2DE"
 *
 * Zero external dependencies (uses only Node built-ins: fs, path, zlib).
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { decodeBC7 } from "./bc7.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function findAoE2Dir() {
  const argIdx = process.argv.indexOf("--aoe2-dir");
  if (argIdx !== -1 && process.argv[argIdx + 1]) {
    return process.argv[argIdx + 1];
  }
  const candidates = [
    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\AoE2DE",
    "D:\\SteamLibrary\\steamapps\\common\\AoE2DE",
    "E:\\SteamLibrary\\steamapps\\common\\AoE2DE",
    "C:\\XboxGames\\Age of Empires II- Definitive Edition\\Content",
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "resources", "_common"))) return dir;
  }
  throw new Error(
    "Could not find AoE2DE install. Pass --aoe2-dir \"<path-to-AoE2DE>\"."
  );
}

const AOE2_DIR = findAoE2Dir();
const TERRAIN_SRC = path.join(AOE2_DIR, "resources", "_common", "terrain", "textures", "2x");
const GFX_SRC = path.join(AOE2_DIR, "resources", "_common", "drs", "graphics");

const ASSETS_OUT = path.join(ROOT, "public", "assets");
const TERRAIN_OUT = path.join(ASSETS_OUT, "terrain");
const RES_OUT = path.join(ASSETS_OUT, "resources");
const TREES_OUT = path.join(ASSETS_OUT, "trees");
const ANIMALS_OUT = path.join(ASSETS_OUT, "animals");
const CLIFF_OUT = path.join(ASSETS_OUT, "cliffs");
const OBS_OUT = path.join(ASSETS_OUT, "obstacles");

for (const dir of [TERRAIN_OUT, RES_OUT, TREES_OUT, ANIMALS_OUT, CLIFF_OUT, OBS_OUT]) {
  fs.mkdirSync(dir, { recursive: true });
}

// ── PNG / DXT / SLDX helpers ────────────────────────────────────────────────

function rgb565(c) {
  return [
    Math.round((((c >> 11) & 31) * 255) / 31),
    Math.round((((c >> 5) & 63) * 255) / 63),
    Math.round(((c & 31) * 255) / 31),
  ];
}

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, c]);
}

async function encodeWebP(rgba, w, h, quality = 90) {
  return sharp(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), {
    raw: { width: w, height: h, channels: 4 },
  })
    .webp({ quality, alphaQuality: 95 })
    .toBuffer();
}

function clearOldPngs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) clearOldPngs(full);
    else if (ent.name.toLowerCase().endsWith(".png")) fs.unlinkSync(full);
  }
}

function decodeDXT(buf, offset, w, h, isDXT5) {
  const rgba = new Uint8Array(w * h * 4);
  const bxCount = Math.max(1, w >> 2);
  const byCount = Math.max(1, h >> 2);
  let pos = offset;
  for (let by = 0; by < byCount; by++) {
    for (let bx = 0; bx < bxCount; bx++) {
      if (isDXT5) pos += 8;
      const c0 = buf.readUInt16LE(pos);
      const c1 = buf.readUInt16LE(pos + 2);
      const idxBits = buf.readUInt32LE(pos + 4);
      pos += 8;
      const p0 = rgb565(c0);
      const p1 = rgb565(c1);
      const pal = [
        [...p0, 255],
        [...p1, 255],
      ];
      if (isDXT5 || c0 > c1) {
        pal.push(
          [Math.round((2 * p0[0] + p1[0]) / 3), Math.round((2 * p0[1] + p1[1]) / 3), Math.round((2 * p0[2] + p1[2]) / 3), 255],
          [Math.round((p0[0] + 2 * p1[0]) / 3), Math.round((p0[1] + 2 * p1[1]) / 3), Math.round((p0[2] + 2 * p1[2]) / 3), 255]
        );
      } else {
        pal.push(
          [Math.round((p0[0] + p1[0]) / 2), Math.round((p0[1] + p1[1]) / 2), Math.round((p0[2] + p1[2]) / 2), 255],
          [0, 0, 0, 255]
        );
      }
      for (let py = 0; py < 4; py++) {
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          const y = by * 4 + py;
          if (x >= w || y >= h) continue;
          const ci = (idxBits >>> ((py * 4 + px) * 2)) & 3;
          const di = (y * w + x) * 4;
          rgba[di] = pal[ci][0];
          rgba[di + 1] = pal[ci][1];
          rgba[di + 2] = pal[ci][2];
          rgba[di + 3] = 255;
        }
      }
    }
  }
  return rgba;
}

function downsample(src, sw, sh, dw, dh) {
  const dst = new Uint8Array(dw * dh * 4);
  const fx = sw / dw;
  const fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const sy0 = Math.floor(y * fy);
    const sy1 = Math.max(sy0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < dw; x++) {
      const sx0 = Math.floor(x * fx);
      const sx1 = Math.max(sx0 + 1, Math.floor((x + 1) * fx));
      let r = 0, g = 0, b = 0, a = 0, cnt = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const si = (sy * sw + sx) * 4;
          if (src[si + 3] > 0) {
            r += src[si]; g += src[si + 1]; b += src[si + 2]; a += src[si + 3]; cnt++;
          }
        }
      }
      const di = (y * dw + x) * 4;
      if (cnt > 0) {
        dst[di] = Math.round(r / cnt);
        dst[di + 1] = Math.round(g / cnt);
        dst[di + 2] = Math.round(b / cnt);
        dst[di + 3] = Math.round(a / cnt);
      }
    }
  }
  return dst;
}

function decodeMainLayer(b, layerStart, layerEnd, cw, ch) {
  let pos = layerStart + 4;
  const bx0 = b.readUInt16LE(pos); pos += 2;
  const by0 = b.readUInt16LE(pos); pos += 2;
  const bx1 = b.readUInt16LE(pos); pos += 2;
  const by1 = b.readUInt16LE(pos); pos += 2;
  pos += 2; // flags
  const blocksX = Math.max(1, (bx1 - bx0) >> 2);
  const blocksY = Math.max(1, (by1 - by0) >> 2);
  const cmdCount = b.readUInt16LE(pos); pos += 2;
  const cmds = [];
  for (let i = 0; i < cmdCount; i++) {
    cmds.push([b.readUInt8(pos), b.readUInt8(pos + 1)]);
    pos += 2;
  }
  const rgba = new Uint8Array(cw * ch * 4);
  let blockIdx = 0;
  for (const [skip, draw] of cmds) {
    blockIdx += skip;
    for (let d = 0; d < draw; d++, blockIdx++) {
      if (pos + 8 > layerEnd) break;
      const c0 = b.readUInt16LE(pos);
      const c1 = b.readUInt16LE(pos + 2);
      const idxBits = b.readUInt32LE(pos + 4);
      pos += 8;
      const p0 = rgb565(c0);
      const p1 = rgb565(c1);
      const pal = [[...p0, 255], [...p1, 255]];
      if (c0 > c1) {
        pal.push(
          [Math.round((2 * p0[0] + p1[0]) / 3), Math.round((2 * p0[1] + p1[1]) / 3), Math.round((2 * p0[2] + p1[2]) / 3), 255],
          [Math.round((p0[0] + 2 * p1[0]) / 3), Math.round((p0[1] + 2 * p1[1]) / 3), Math.round((p0[2] + 2 * p1[2]) / 3), 255]
        );
      } else {
        pal.push(
          [Math.round((p0[0] + p1[0]) / 2), Math.round((p0[1] + p1[1]) / 2), Math.round((p0[2] + p1[2]) / 2), 255],
          [0, 0, 0, 0]
        );
      }
      const bx = blockIdx % blocksX;
      const by = Math.floor(blockIdx / blocksX);
      if (by >= blocksY) continue;
      for (let py = 0; py < 4; py++) {
        for (let px = 0; px < 4; px++) {
          const x = bx0 + bx * 4 + px;
          const y = by0 + by * 4 + py;
          if (x < 0 || y < 0 || x >= cw || y >= ch) continue;
          const ci = (idxBits >>> ((py * 4 + px) * 2)) & 3;
          const di = (y * cw + x) * 4;
          rgba[di] = pal[ci][0];
          rgba[di + 1] = pal[ci][1];
          rgba[di + 2] = pal[ci][2];
          rgba[di + 3] = pal[ci][3];
        }
      }
    }
  }
  return rgba;
}

function decodeSLD(filePath, targetCount = 0, scale = 1, specificFrame = -1) {
  const b = fs.readFileSync(filePath);
  if (b.toString("ascii", 0, 4) !== "SLDX") {
    throw new Error(`Not SLDX: ${filePath}`);
  }
  const numFrames = b.readUInt16LE(6);
  const step = targetCount ? Math.max(1, Math.floor(numFrames / targetCount)) : 1;
  const wanted = new Set();
  if (specificFrame >= 0) {
    wanted.add(Math.min(numFrames - 1, specificFrame));
  } else if (targetCount !== 1) {
    for (let i = 0; i < numFrames && (!targetCount || wanted.size < targetCount); i += step) {
      wanted.add(i);
    }
  }
  let pos = b.readUInt16LE(10); // header length (usually 16, occasionally 14)
  const out = [];
  for (let f = 0; f < numFrames; f++) {
    const cw = b.readUInt16LE(pos); pos += 2;
    const ch = b.readUInt16LE(pos); pos += 2;
    const hotX = b.readInt16LE(pos); pos += 2;
    const hotY = b.readInt16LE(pos); pos += 2;
    const mask = b.readUInt8(pos); pos += 2;
    pos += 2;
    let rgba = null;
    for (let bit = 0; bit < 5; bit++) {
      if (mask & (1 << bit)) {
        const len = b.readUInt32LE(pos);
        const wantThisFrame =
          specificFrame >= 0
            ? f === specificFrame
            : targetCount === 1
              ? out.length === 0
              : wanted.has(f);
        if (bit === 0 && wantThisFrame) {
          rgba = decodeMainLayer(b, pos, pos + len, cw, ch);
          if (targetCount === 1 || specificFrame >= 0) break;
        }
        pos += len;
        if (pos % 4 !== 0) pos += 4 - (pos % 4);
      }
    }
    if (rgba) {
      let minX = cw, minY = ch, maxX = -1, maxY = -1;
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          if (rgba[(y * cw + x) * 4 + 3] > 0) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
      const w = maxX >= minX ? maxX - minX + 1 : 1;
      const h = maxY >= minY ? maxY - minY + 1 : 1;
      const cropped = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        cropped.set(rgba.subarray(((minY + y) * cw + minX) * 4, ((minY + y) * cw + minX + w) * 4), y * w * 4);
      }
      let finalRgba = cropped, fw = w, fh = h;
      let ax = hotX - minX, ay = hotY - minY;
      if (scale !== 1) {
        fw = Math.max(1, Math.round(w * scale));
        fh = Math.max(1, Math.round(h * scale));
        finalRgba = downsample(cropped, w, h, fw, fh);
        ax *= scale;
        ay *= scale;
      }
      out.push({ w: fw, h: fh, anchorX: Math.round(ax * 10) / 10, anchorY: Math.round(ay * 10) / 10, rgba: finalRgba });
      if (targetCount && out.length >= targetCount) break;
    }
  }
  return out;
}

function shelfPack(items, atlasWidth = 2048, pad = 2) {
  const sorted = items.map((it, idx) => ({ ...it, idx })).sort((a, b) => b.h - a.h);
  let sx = 0, sy = 0, rowH = 0;
  const placed = new Array(items.length);
  for (const it of sorted) {
    if (sx + it.w + pad > atlasWidth) {
      sx = 0;
      sy += rowH + pad;
      rowH = 0;
    }
    placed[it.idx] = { x: sx, y: sy, w: it.w, h: it.h, anchorX: it.anchorX, anchorY: it.anchorY, rgba: it.rgba };
    sx += it.w + pad;
    rowH = Math.max(rowH, it.h);
  }
  const atlasHeight = sy + rowH + pad;
  const atlas = new Uint8Array(atlasWidth * atlasHeight * 4);
  const rects = placed.map((fr) => {
    for (let y = 0; y < fr.h; y++) {
      atlas.set(fr.rgba.subarray(y * fr.w * 4, (y + 1) * fr.w * 4), ((fr.y + y) * atlasWidth + fr.x) * 4);
    }
    return { x: fr.x, y: fr.y, w: fr.w, h: fr.h, anchorX: fr.anchorX, anchorY: fr.anchorY };
  });
  return { atlas, width: atlasWidth, height: atlasHeight, rects };
}

console.log(`Using AoE2DE directory: ${AOE2_DIR}\n`);

// ── 1. Terrain textures (512×512 WebP q82) ──────────────────────────────────
clearOldPngs(TERRAIN_OUT);
const tmCode = fs.readFileSync(path.join(ROOT, "src", "lib", "terrainMappings.ts"), "utf8");
const tmMatch = tmCode.match(/TERRAIN_TEXTURE_NAMES:\s*string\[\]\s*=\s*(\[[\s\S]*?\]);/);
if (!tmMatch) throw new Error("Could not parse TERRAIN_TEXTURE_NAMES from src/lib/terrainMappings.ts");
const uniqueTerrain = [...new Set(Array.from(tmMatch[1].matchAll(/"([^"]+)"/g), (m) => m[1]))].sort();

const TERRAIN_SIZE = 512;
let tCount = 0, tBytes = 0;
for (const name of uniqueTerrain) {
  const ddsPath = path.join(TERRAIN_SRC, `${name}.dds`);
  if (!fs.existsSync(ddsPath)) {
    console.warn(`  [terrain] missing ${name}.dds`);
    continue;
  }
  const buf = fs.readFileSync(ddsPath);
  const fourcc = buf.toString("ascii", 84, 88);
  const h = buf.readUInt32LE(12), w = buf.readUInt32LE(16), mips = Math.max(1, buf.readUInt32LE(28));
  let rgba, chosenW, chosenH;

  if (fourcc === "DXT1" || fourcc === "DXT5") {
    const isDXT5 = fourcc === "DXT5";
    let mw = w, mh = h, off = 128, chosen = { w, h, off };
    for (let m = 0; m < mips; m++) {
      if (mw >= TERRAIN_SIZE && mh >= TERRAIN_SIZE) chosen = { w: mw, h: mh, off };
      off += Math.max(1, mw >> 2) * Math.max(1, mh >> 2) * (isDXT5 ? 16 : 8);
      mw = Math.max(1, mw >> 1);
      mh = Math.max(1, mh >> 1);
    }
    rgba = decodeDXT(buf, chosen.off, chosen.w, chosen.h, isDXT5);
    chosenW = chosen.w;
    chosenH = chosen.h;
  } else if (fourcc === "DX10" && buf.readUInt32LE(128) === 98) {
    // BC7_UNORM (16 bytes per 4×4 block, DX10 header ends at byte 148)
    let mw = w, mh = h, off = 148, chosen = { w, h, off };
    for (let m = 0; m < mips; m++) {
      if (mw >= TERRAIN_SIZE && mh >= TERRAIN_SIZE) chosen = { w: mw, h: mh, off };
      off += Math.max(1, (mw + 3) >> 2) * Math.max(1, (mh + 3) >> 2) * 16;
      mw = Math.max(1, mw >> 1);
      mh = Math.max(1, mh >> 1);
    }
    rgba = decodeBC7(buf, chosen.off, chosen.w, chosen.h);
    chosenW = chosen.w;
    chosenH = chosen.h;
  } else if (buf.readUInt32LE(88) === 32 && buf.readUInt32LE(84) === 0) {
    // Uncompressed 32-bit RGBA/BGRA
    const rMask = buf.readUInt32LE(92);
    const isBGRA = rMask === 0x00ff0000;
    const raw = new Uint8Array(buf.subarray(128, 128 + w * h * 4));
    if (isBGRA) {
      for (let i = 0; i < raw.length; i += 4) {
        const tmp = raw[i]; raw[i] = raw[i + 2]; raw[i + 2] = tmp;
      }
    }
    rgba = raw;
    chosenW = w;
    chosenH = h;
  } else {
    console.warn(`  [terrain] skipping unsupported format ${fourcc} for ${name}.dds`);
    continue;
  }
  if (chosenW !== TERRAIN_SIZE || chosenH !== TERRAIN_SIZE) {
    rgba = downsample(rgba, chosenW, chosenH, TERRAIN_SIZE, TERRAIN_SIZE);
  }
  const webp = await encodeWebP(rgba, TERRAIN_SIZE, TERRAIN_SIZE, 82);
  fs.writeFileSync(path.join(TERRAIN_OUT, `${name}.webp`), webp);
  tCount++;
  tBytes += webp.length;
}
console.log(`Terrain: ${tCount} textures at ${TERRAIN_SIZE}×${TERRAIN_SIZE} WebP q82 (${(tBytes / 1024 / 1024).toFixed(2)} MB)`);

// ── 2. Resource & forage sprites (1× WebP q90) ──────────────────────────────
clearOldPngs(RES_OUT);
const resourceSpecs = {
  gold: "n_mine_gold_x1.sld",
  oysters: "n_oysters_x1.sld",
  stone: "n_mine_stone_x1.sld",
  forage: "n_forage_bush_x1.sld",
  forage_fruit: "n_forage_fruit_x1.sld",
  forage_papaya: "n_forage_papaya_x1.sld",
  forage_pineapple: "n_forage_pineapple_x1.sld",
  relic: "u_misc_relic_x1.sld",
};
const resManifest = {};
let resCount = 0;
let resBytes = 0;
for (const [key, fname] of Object.entries(resourceSpecs)) {
  const maxFrames = key === "relic" ? 1 : 999;
  const frames = decodeSLD(path.join(GFX_SRC, fname), maxFrames);
  const valid = frames.filter((fr) => !(fr.w <= 1 && fr.h <= 1 && fr.rgba[3] === 0));
  if (!valid.length) continue;
  if (valid.length === 1) {
    const fr = valid[0];
    const webp = await encodeWebP(fr.rgba, fr.w, fr.h, 90);
    fs.writeFileSync(path.join(RES_OUT, `${key}.webp`), webp);
    resManifest[key] = { w: fr.w, h: fr.h, anchorX: fr.anchorX, anchorY: fr.anchorY };
    resCount++;
    resBytes += webp.length;
  } else {
    const list = [];
    for (let idx = 0; idx < valid.length; idx++) {
      const fr = valid[idx];
      const file = `${key}_${idx}.webp`;
      const webp = await encodeWebP(fr.rgba, fr.w, fr.h, 90);
      fs.writeFileSync(path.join(RES_OUT, file), webp);
      list.push({ file, w: fr.w, h: fr.h, anchorX: fr.anchorX, anchorY: fr.anchorY });
      resCount++;
      resBytes += webp.length;
    }
    resManifest[key] = { frames: list };
  }
}
fs.writeFileSync(path.join(RES_OUT, "manifest.json"), JSON.stringify(resManifest, null, 2));
console.log(`Resources: ${Object.keys(resManifest).length} types, ${resCount} WebP sprites (${(resBytes / 1024).toFixed(0)} KB)`);

// ── 3. Tree species atlas (35 species × up to 4 frames at 0.75× scale) ──────
const treeSpecs = {
  tree_oak: "n_tree_oak_x1.sld",
  tree_green_oak: "n_tree_green_oak_x1.sld",
  tree_autumn_oak: "n_tree_autumn_oak_x1.sld",
  tree_snow_autumn_oak: "n_tree_snow_autumn_oak_x1.sld",
  tree_pine: "n_tree_pine_x1.sld",
  tree_snow_pine: "n_tree_snow_pine_x1.sld",
  tree_asian_pine: "n_tree_asian_pine_x1.sld",
  tree_italian_pine: "n_tree_italian_pine_x1.sld",
  tree_palm: "n_tree_palm_x1.sld",
  tree_wax_palm: "n_tree_wax_palm_x1.sld",
  tree_bamboo: "n_tree_bamboo_x1.sld",
  tree_lush_bamboo: "n_tree_lush_bamboo_x1.sld",
  tree_jungle: "n_tree_jungle_x1.sld",
  tree_rainforest: "n_tree_rainforest_x1.sld",
  tree_mangrove: "n_tree_mangrove_x1.sld",
  tree_acacia: "n_tree_acacia_x1.sld",
  tree_baobab: "n_tree_baobab_x1.sld",
  tree_dragon: "n_tree_dragon_x1.sld",
  tree_birch: "n_tree_birch_x1.sld",
  tree_cypress: "n_tree_cypress_x1.sld",
  tree_cypress_decorative: "n_tree_cypress_decorative_x1.sld",
  tree_olive: "n_tree_olive_x1.sld",
  tree_dead: "n_tree_dead_x1.sld",
  tree_spruce: "n_tree_spruce_x1.sld",
  tree_spruce_snow: "n_tree_spruce_snow_x1.sld",
  tree_willow: "n_tree_willow_x1.sld",
  tree_asian_maple_green: "n_tree_asian_maple_green_x1.sld",
  tree_asian_maple_autumn: "n_tree_asian_maple_autumn_x1.sld",
  tree_peach_blossom: "n_tree_peach_blossom_x1.sld",
  tree_brazilwood: "n_tree_brazilwood_x1.sld",
  tree_monkey_puzzle: "n_tree_monkey_puzzle_x1.sld",
  tree_reeds: "n_tree_reeds_x1.sld",
  tree_bush_a: "n_tree_bush_a_x1.sld",
  tree_bush_b: "n_tree_bush_b_x1.sld",
  tree_bush_c: "n_tree_bush_c_x1.sld",
  tree_felled_generic: "n_tree_felled_generic_x1.sld",
  tree_felled_bamboo: "n_tree_felled_bamboo_x1.sld",
  tree_felled_baobab: "n_tree_felled_baobab_x1.sld",
  tree_felled_lush_bamboo: "n_tree_felled_lush_bamboo_x1.sld",
  tree_scenario_a: "n_tree_scenario_a_x1.sld",
  tree_scenario_b: "n_tree_scenario_b_x1.sld",
  tree_scenario_c: "n_tree_scenario_c_x1.sld",
  tree_scenario_d: "n_tree_scenario_d_x1.sld",
  tree_scenario_e: "n_tree_scenario_e_x1.sld",
  tree_scenario_f: "n_tree_scenario_f_x1.sld",
  tree_scenario_g: "n_tree_scenario_g_x1.sld",
  tree_scenario_h: "n_tree_scenario_h_x1.sld",
  tree_scenario_i: "n_tree_scenario_i_x1.sld",
  tree_scenario_j: "n_tree_scenario_j_x1.sld",
  tree_scenario_k: "n_tree_scenario_k_x1.sld",
  tree_scenario_l: "n_tree_scenario_l_x1.sld",
  tree_bush_d: "n_tree_bush_d_x1.sld",
};

const treeItems = [];
const treeGroups = {};
const TREE_SCALE = 0.75;
fs.mkdirSync(TREES_OUT, { recursive: true });
// Clean up old monolithic atlas if present
for (const old of ["trees.png", "trees.json"]) {
  const p = path.join(RES_OUT, old);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}
const treeManifest = { scale: TREE_SCALE, groups: {} };
let treeBytes = 0;
for (const [key, fname] of Object.entries(treeSpecs)) {
  const full = path.join(GFX_SRC, fname);
  if (!fs.existsSync(full)) {
    console.warn(`  [tree] missing ${fname}`);
    continue;
  }
  const frames = decodeSLD(full, 999, TREE_SCALE);
  const isBushOrReed = key.startsWith("tree_bush_") || key.startsWith("tree_reeds") || key.startsWith("tree_felled_");
  treeManifest.groups[key] = [];
  for (let idx = 0; idx < frames.length; idx++) {
    const fr = frames[idx];
    // Skip empty 1×1 frames (e.g. blank tree_reeds animation slots)
    if (fr.w <= 1 && fr.h <= 1 && fr.rgba[3] === 0) continue;
    let anchorX = fr.anchorX;
    if (!isBushOrReed) {
      // Anchor tree sprites horizontally at their trunk base (bottom 6px centroid)
      // instead of raw SLD hotX, which can sit off-center on leaning palms/jungles.
      let sumX = 0, cnt = 0;
      const y0 = Math.max(0, fr.h - 6);
      for (let y = y0; y < fr.h; y++) {
        for (let x = 0; x < fr.w; x++) {
          if (fr.rgba[(y * fr.w + x) * 4 + 3] > 64) {
            sumX += x;
            cnt++;
          }
        }
      }
      if (cnt > 0) anchorX = Math.round((sumX / cnt) * 10) / 10;
    }
    const outName = `${key}_${treeManifest.groups[key].length}.webp`;
    const webp = await encodeWebP(fr.rgba, fr.w, fr.h, 90);
    fs.writeFileSync(path.join(TREES_OUT, outName), webp);
    treeManifest.groups[key].push({ file: outName, w: fr.w, h: fr.h, anchorX, anchorY: fr.anchorY });
    treeBytes += webp.length;
    treeItems.push(fr);
  }
  treeGroups[key] = treeManifest.groups[key];
}
fs.writeFileSync(path.join(TREES_OUT, "manifest.json"), JSON.stringify(treeManifest, null, 2));
console.log(`Trees: ${Object.keys(treeGroups).length} species, ${treeItems.length} individual WebPs (${(treeBytes / 1024 / 1024).toFixed(2)} MB)`);

// ── 4. Cliffs (6 tall + 4 short = 10 sheets at 1× WebP q90) ────────────────
clearOldPngs(CLIFF_OUT);
const cliffSpecs = {
  default: "n_cliff_default_x1.sld",
  sand: "n_cliff_sand_x1.sld",
  snow: "n_cliff_snow_x1.sld",
  limestone: "n_cliff_limestone_x1.sld",
  marble: "n_cliff_marble_x1.sld",
  terrace: "n_cliff_terrace_x1.sld",
  short_default: "n_short_all_cliff_x1.sld",
  short_sand: "n_short_sand_cliff_x1.sld",
  short_snow: "n_short_snow_cliff_x1.sld",
  short_marble: "n_short_marble_cliff_x1.sld",
};
const cliffManifest = {};
let cBytes = 0;
for (const [biome, fname] of Object.entries(cliffSpecs)) {
  const full = path.join(GFX_SRC, fname);
  if (!fs.existsSync(full)) {
    console.warn(`  [cliff] missing ${fname}`);
    continue;
  }
  const frames = decodeSLD(full, 0, 1);
  const maxW = Math.max(...frames.map((f) => f.w));
  const maxH = Math.max(...frames.map((f) => f.h));
  const pad = 2, cols = 6, rows = Math.ceil(frames.length / cols);
  const aw = cols * (maxW + pad), ah = rows * (maxH + pad);
  const atlas = new Uint8Array(aw * ah * 4);
  const entries = [];
  frames.forEach((fr, i) => {
    const ox = (i % cols) * (maxW + pad);
    const oy = Math.floor(i / cols) * (maxH + pad);
    for (let y = 0; y < fr.h; y++) {
      atlas.set(fr.rgba.subarray(y * fr.w * 4, (y + 1) * fr.w * 4), ((oy + y) * aw + ox) * 4);
    }
    entries.push({ x: ox, y: oy, w: fr.w, h: fr.h, anchorX: fr.anchorX, anchorY: fr.anchorY });
  });
  const webp = await encodeWebP(atlas, aw, ah, 90);
  fs.writeFileSync(path.join(CLIFF_OUT, `${biome}.webp`), webp);
  cliffManifest[biome] = entries;
  cBytes += webp.length;
}
fs.writeFileSync(path.join(CLIFF_OUT, "manifest.json"), JSON.stringify(cliffManifest, null, 2));
console.log(`Cliffs: ${Object.keys(cliffManifest).length} WebP sheets (${(cBytes / 1024 / 1024).toFixed(2)} MB)`);

// ── 5. Obstacles (individual WebPs at 0.75× q90) ────────────────────────────
clearOldPngs(OBS_OUT);
const obsSpecs = {
  mountain_01: "n_mountain_01_x1.sld",
  mountain_02: "n_mountain_02_x1.sld",
  mountain_03: "n_mountain_03_x1.sld",
  mountain_04: "n_mountain_04_x1.sld",
  mountain_05: "n_mountain_05_x1.sld",
  mountain_06: "n_mountain_06_x1.sld",
  mountain_07: "n_mountain_07_x1.sld",
  mountain_08: "n_mountain_08_x1.sld",
  mountain_09: "n_mountain_09_x1.sld",
  mountain_10: "n_mountain_10_x1.sld",
  mountain_11: "n_mountain_11_x1.sld",
  rock_1: "n_rock_rock1_x1.sld",
  rock_2: "n_rock_rock2_x1.sld",
  rock_3: "n_rock_rock3_x1.sld",
  rock_formation1: "n_rock_formation1_x1.sld",
  rock_formation2: "n_rock_formation2_x1.sld",
  rock_formation3: "n_rock_formation3_x1.sld",
  rock_beach: "n_rock_beach_x1.sld",
  rock_jungle: "n_rock_jungle_x1.sld",
  rock_mossy: "n_rock_mossy_x1.sld",
  rock_pillar: "n_rock_pillar_x1.sld",
  rock_limestone: "n_rock_limestone_x1.sld",
  rock_snow: "n_rock_snow_x1.sld",
  rock_sea1: "n_rock_sea1_x1.sld",
  rock_sea2: "n_rock_sea2_x1.sld",
  broken_cart: "s_cart_broken_x1.sld",
  well: "s_well_x1.sld",
  fountain: "s_fountain_x1.sld",
  pagoda_d: "s_pagoda_d_x1.sld",
  garden_pavilion: "s_garden_pavilion_x1.sld",
  asian_market_stalls: "s_asian_market_stalls_x1.sld",
  old_stone_head: "s_old_stone_head_x1.sld",
  roman_ruins: "s_roman_ruins_x1.sld",
  stelae_a: "s_stelae_a_x1.sld",
  stelae_b: "s_stelae_b_x1.sld",
  stelae_c: "s_stelae_c_x1.sld",
  trowulan_gate: "s_trowulan_gate_x1.sld",
  stupa: "s_stupa_x1.sld",
  pagoda_a: "s_pagoda_a_x1.sld",
  pagoda_b: "s_pagoda_b_x1.sld",
  pagoda_c: "s_pagoda_c_x1.sld",
  pagoda_e: "s_pagoda_e_x1.sld",
  paifang_gate: "s_paifang_gate_large_x1.sld",
  indian_ruins: "s_indian_ruins_x1.sld",
  svan_tower: "s_svan_tower_x1.sld",
  chapel: "s_chapel_x1.sld",
  castle_ruins: "s_castle_ruins_x1.sld",
  church_ruins: "s_church_ruins_x1.sld",
  burned_building_b: "s_burned_building_b_x1.sld",
  burned_building_c: "s_burned_building_c_x1.sld",
  burned_building_d: "s_burned_building_d_x1.sld",
  burned_building_e: "s_burned_building_e_x1.sld",
  burned_building_achaemenid: "s_burned_building_achaemenid_x1.sld",
  burned_building_greek: "s_burned_building_greek_x1.sld",
  burned_building_thracian: "s_burned_building_thracian_x1.sld",
  burned_building_puru: "s_burned_building_puru_x1.sld",
  huabiao_totem: "s_huabiao_totem_x1.sld",
  que_tower: "s_que_tower_x1.sld",
  mesopotamian_pillars: "s_mesopotamian_pillars_x1.sld",
  mesopotamian_garden: "s_mesopotamian_garden_x1.sld",
  archaic_fence: "s_archaic_fence_x1.sld",
  mesopotamian_ruins: "s_mesopotamian_ruins_x1.sld",
  tholos_shrine: "s_tholos_shrine_x1.sld",
  beached_whale: "s_beached_whale_x1.sld",
  puru_ruins: "s_puru_ruins_x1.sld",
  fountain_antiquity: "s_fountain_antiquity_x1.sld",
  theatre: "s_theatre_x1.sld",
  panda_rock: "s_panda_rock_x1.sld",
  haystack: "s_haystack_x1.sld",
  buddha_a: "s_statue_buddha_a_x1.sld",
  buddha_b: "s_statue_buddha_b_x1.sld",
  buddha_c: "s_statue_buddha_c_x1.sld",
  buddha_d: "s_statue_buddha_d_x1.sld",
  nubian_pyramid: "s_cushite_pyramid_x1.sld",
  temple_ruin: "s_ruins_x1.sld",
  rekhadeul_temple: "s_rekhadeul_temple_x1.sld",
  medi_ruins: "s_medi_ruins_x1.sld",
  medi_courtyard_wall: "s_medi_courtyard_wall_x1.sld",
  garden_hedge: "s_hedge_garden_x1.sld",
  howler_monkey: "s_howler_monkey_x1.sld",
};
const OBS_SCALE = 0.75;
// Clean up old monolithic atlas if present
for (const old of ["obstacles.png", "obstacles.json"]) {
  const p = path.join(OBS_OUT, old);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}
const obsManifest = { _scale: OBS_SCALE };
let obsCount = 0;
let obsBytes = 0;
for (const [key, fname] of Object.entries(obsSpecs)) {
  const full = path.join(GFX_SRC, fname);
  if (!fs.existsSync(full)) {
    console.warn(`  [obstacle] missing ${fname}`);
    continue;
  }
  const maxFrames = key.startsWith("rock_") || key.startsWith("mountain_") ? 999 : 1;
  const decoded = decodeSLD(full, maxFrames, OBS_SCALE);
  const valid = decoded.filter((fr) => !(fr.w <= 1 && fr.h <= 1 && fr.rgba[3] === 0));
  if (!valid.length) {
    console.warn(`  [obstacle] skipping empty frame ${fname}`);
    continue;
  }
  if (valid.length === 1) {
    const fr = valid[0];
    const webp = await encodeWebP(fr.rgba, fr.w, fr.h, 90);
    fs.writeFileSync(path.join(OBS_OUT, `${key}.webp`), webp);
    obsManifest[key] = { w: fr.w, h: fr.h, anchorX: fr.anchorX, anchorY: fr.anchorY };
    obsCount++;
    obsBytes += webp.length;
  } else {
    const list = [];
    for (let idx = 0; idx < valid.length; idx++) {
      const fr = valid[idx];
      const file = `${key}_${idx}.webp`;
      const webp = await encodeWebP(fr.rgba, fr.w, fr.h, 90);
      fs.writeFileSync(path.join(OBS_OUT, file), webp);
      list.push({ file, w: fr.w, h: fr.h, anchorX: fr.anchorX, anchorY: fr.anchorY });
      obsCount++;
      obsBytes += webp.length;
    }
    obsManifest[key] = { frames: list };
  }
}
fs.writeFileSync(path.join(OBS_OUT, "manifest.json"), JSON.stringify(obsManifest, null, 2));
console.log(`Obstacles: ${obsCount} individual WebPs (${(obsBytes / 1024 / 1024).toFixed(2)} MB)`);

// ── 6. Animals & fish (1 idle frame per species, 1× WebP q90) ───────────────
fs.mkdirSync(ANIMALS_OUT, { recursive: true });
clearOldPngs(ANIMALS_OUT);

const animalSpecs = {
  // Herdables
  herd_argali: "a_herd_argali_idleA_x1.sld",
  herd_buffalo: "a_herd_buffalo_idleA_x1.sld",
  herd_capybara: "a_herd_capybara_idleA_x1.sld",
  herd_chicken_black: "a_herd_chicken_black_idleA_x1.sld",
  herd_chicken_brown: "a_herd_chicken_brown_idleA_x1.sld",
  herd_chicken_white: "a_herd_chicken_white_idleA_x1.sld",
  herd_cow_bw: "a_herd_cow_blackandwhite_idleA_x1.sld",
  herd_cow_black: "a_herd_cow_black_idleA_x1.sld",
  herd_cow_brownw: "a_herd_cow_brownandwhite_idleA_x1.sld",
  herd_cow_brown: "a_herd_cow_brown_idleA_x1.sld",
  herd_goat: "a_herd_goat_idleA_x1.sld",
  herd_goose: "a_herd_goose_idleA_x1.sld",
  herd_llama: "a_herd_llama_idleA_x1.sld",
  herd_llama_white: "a_herd_llama_white_idleA_x1.sld",
  herd_pig: "a_herd_pig_idleA_x1.sld",
  herd_sheep: "a_herd_sheep_idleA_x1.sld",
  herd_turkey: "a_herd_turkey_idleA_x1.sld",
  // Huntables
  hunt_boar: "a_hunt_boar_idleA_x1.sld",
  hunt_chicken_brown: "a_hunt_chicken_B_idleA_x1.sld",
  hunt_chicken_white: "a_hunt_chicken_C_idleA_x1.sld",
  hunt_chicken_black: "a_hunt_chicken_A_idleA_x1.sld",
  hunt_deer: "a_hunt_deer_idleA_x1.sld",
  hunt_elephant: "a_hunt_elephant_idleA_x1.sld",
  hunt_elk: "a_hunt_elk_idleA_x1.sld",
  hunt_fox_arctic: "a_hunt_fox_arctic_idleA_x1.sld",
  hunt_fox_red: "a_hunt_fox_red_idleA_x1.sld",
  hunt_gazelle: "a_hunt_gazelle_idleA_x1.sld",
  hunt_guanaco: "a_hunt_guanaco_idleA_x1.sld",
  hunt_hare_arctic: "a_hunt_hare_arctic_idleA_x1.sld",
  hunt_hare_brown: "a_hunt_hare_brown_idleA_x1.sld",
  hunt_hare_grey: "a_hunt_hare_grey_idleA_x1.sld",
  hunt_ibex: "a_hunt_ibex_idleA_x1.sld",
  hunt_javelina: "a_hunt_javelina_idleA_x1.sld",
  hunt_mouflon: "a_hunt_mouflon_idleA_x1.sld",
  hunt_ostrich: "a_hunt_ostrich_idleA_x1.sld",
  hunt_peacock: "a_hunt_peacock_idleA_x1.sld",
  hunt_pheasant: "a_hunt_pheasant_idleA_x1.sld",
  hunt_rhea: "a_hunt_rhea_idleA_x1.sld",
  hunt_rhino: "a_hunt_rhino_idleA_x1.sld",
  hunt_seal: "a_hunt_seal_idleA_x1.sld",
  hunt_tapir: "a_hunt_tapir_idleA_x1.sld",
  hunt_walrus: "a_hunt_walrus_idleA_x1.sld",
  hunt_zebra: "a_hunt_zebra_idleA_x1.sld",
  // Predators
  pred_arabian_wolf: "a_pred_arabian_wolf_idleA_x1.sld",
  pred_bear_black: "a_pred_bear_black_idleA_x1.sld",
  pred_bear: "a_pred_bear_idleA_x1.sld",
  pred_bear_polar: "a_pred_bear_polar_idleA_x1.sld",
  pred_panther: "a_pred_black_panther_idleA_x1.sld",
  pred_caiman: "a_pred_caiman_idleA_x1.sld",
  pred_crocodile: "a_pred_crocodile_idleA_x1.sld",
  pred_jaguar: "a_pred_jaguar_idleA_x1.sld",
  pred_komodo: "a_pred_komodo_idleA_x1.sld",
  pred_lion: "a_pred_lion_idleA_x1.sld",
  pred_lynx: "a_pred_lynx_idleA_x1.sld",
  pred_snake: "a_pred_snake_ground_idleA_x1.sld",
  pred_snowleopard: "a_pred_snowleopard_idleA_x1.sld",
  pred_tiger: "a_pred_tiger_idleA_x1.sld",
  pred_wolf_arctic: "a_pred_wolf_arctic_idleA_x1.sld",
  pred_wolf: "a_pred_wolf_idleA_x1.sld",
  // Fish (use underwater silhouette sprites — surface splash frame 0 is only 1-6px!)
  fish_boxturtles: "a_fish_boxturtles_underwater_x1.sld",
  fish_dorado: "a_fish_dorado_underwater_x1.sld",
  fish_marlin: "a_fish_marlin1_underwater_x1.sld",
  fish_perch: "a_fish_perch_underwater_x1.sld",
  fish_salmon: "a_fish_salmon_underwater_x1.sld",
  fish_shore: "a_fish_shore_underwater_x1.sld",
  fish_snapper: "a_fish_snapper_underwater_x1.sld",
  fish_tuna: "a_fish_tuna_underwater_x1.sld",
  fish_dolphin: "a_fish_dolphin_underwater_x1.sld",
  fish_whale: "a_fish_whale_underwater_x1.sld",
  // Decorative animals (non-food, non-bird)
  dec_horse: "a_hors_horse_idleA_x1.sld",
  dec_horse_heavy: "a_hors_heavytypehorse_idleA_x1.sld",
  dec_horse_grey_black: "a_hors_horse_grey_black_hair_idleA_x1.sld",
  dec_horse_grey_brown: "a_hors_horse_grey_brown_hair_idleA_x1.sld",
  dec_horse_white_brown: "a_hors_horse_white_brown_idleA_x1.sld",
  dec_donkey: "a_hors_donkey_idleA_x1.sld",
  dec_camel: "a_hors_camel_idleA_x1.sld",
  dec_alpaca: "a_alpaca_idleA_x1.sld",
  dec_monkey: "a_monkeyboy_idleA_x1.sld",
  dec_penguin: "a_penguin_idleA_x1.sld",
};

const animalFrameOverrides = {
  fish_marlin: 45,  // frame 0 is an empty 8x8 block; frame 45 is the full 76x48 silhouette
  fish_dolphin: 0,  // clear side-profile dolphin (frame 53 is top-down)
  fish_whale: 114,  // largest underwater silhouette (88x48)
};

const animalManifest = {};
let aCount = 0;
let aBytes = 0;
for (const [key, fname] of Object.entries(animalSpecs)) {
  const full = path.join(GFX_SRC, fname);
  if (!fs.existsSync(full)) {
    console.warn(`  [animal] missing ${fname}`);
    continue;
  }
  const decoded = decodeSLD(full, 1, 1, animalFrameOverrides[key] ?? -1);
  if (!decoded.length) {
    console.warn(`  [animal] skipping empty frame ${fname}`);
    continue;
  }
  const fr = decoded[0];
  const webp = await encodeWebP(fr.rgba, fr.w, fr.h, 90);
  fs.writeFileSync(path.join(ANIMALS_OUT, `${key}.webp`), webp);
  animalManifest[key] = { w: fr.w, h: fr.h, anchorX: fr.anchorX, anchorY: fr.anchorY };
  aCount++;
  aBytes += webp.length;
}
fs.writeFileSync(path.join(ANIMALS_OUT, "manifest.json"), JSON.stringify(animalManifest, null, 2));
console.log(`Animals: ${aCount} individual WebPs (${(aBytes / 1024).toFixed(0)} KB)`);

// ── 7. Emit per-file SHA-256 content hashes for automatic cache busting ─────
const hashes = {};
function hashDir(absDir, urlPrefix) {
  for (const ent of fs.readdirSync(absDir, { withFileTypes: true })) {
    const full = path.join(absDir, ent.name);
    if (ent.isDirectory()) {
      hashDir(full, `${urlPrefix}/${ent.name}`);
    } else if (/\.(webp|png|json)$/i.test(ent.name)) {
      const digest = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex").slice(0, 8);
      hashes[`${urlPrefix}/${ent.name}`] = digest;
    }
  }
}
hashDir(TERRAIN_OUT, "assets/terrain");
hashDir(RES_OUT, "assets/resources");
hashDir(TREES_OUT, "assets/trees");
hashDir(ANIMALS_OUT, "assets/animals");
hashDir(CLIFF_OUT, "assets/cliffs");
hashDir(OBS_OUT, "assets/obstacles");

const hashEntries = Object.entries(hashes)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
  .join("\n");
const hashFile = `// Auto-generated by scripts/update-realistic-assets.mjs — do not edit manually.
export const REALISTIC_ASSET_HASHES: Record<string, string> = {
${hashEntries}
};

export function withAssetVersion(url: string): string {
  const rel = url.replace(/^\\/+/, "");
  const hash = REALISTIC_ASSET_HASHES[rel];
  return hash ? \`\${rel}?v=\${hash}\` : rel;
}
`;
fs.writeFileSync(path.join(ROOT, "src", "lib", "realisticAssetHashes.ts"), hashFile);
console.log(`Generated src/lib/realisticAssetHashes.ts (${Object.keys(hashes).length} hashed files)`);
console.log("\nDone!");
