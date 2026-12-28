import { getBuildingFootprint, getEntity, getEntityName } from "./entityMappings";
import { getTerrainTextureName } from "./terrainMappings";

interface SpriteFrameMeta {
  x: number;
  y: number;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
}

type CliffBiome =
  | "default"
  | "sand"
  | "snow"
  | "limestone"
  | "marble"
  | "terrace"
  | "short_default"
  | "short_sand"
  | "short_snow"
  | "short_marble";

type CliffManifest = Record<CliffBiome, SpriteFrameMeta[]>;
type ObstacleManifest = Record<string, SpriteFrameMeta>;

// AoE2:DE x1 cliff and obstacle sprites are exported at full 1x scale (96px tile width).
const EXPORTED_TILE_WIDTH = 96;

const CLIFF_ID_RANGES: Array<[number, number]> = [
  [264, 272],   // Default
  [1849, 1857], // Desert
  [1858, 1866], // Snow
  [2069, 2077], // Limestone
  [2178, 2186], // Marble
  [2190, 2198], // Short Marble
  [2199, 2207], // Short Default
  [2208, 2216], // Short Sand
  [2217, 2225], // Short Snow
  [2651, 2659], // Terrace
];

function isCliffTypeId(typeId: number): boolean {
  for (const [start, end] of CLIFF_ID_RANGES) {
    if (typeId >= start && typeId <= end) return true;
  }
  return false;
}

const TREE_FACET_IDS = new Set([
  302, 348, 349, 350, 351, 399, 400, 401, 402, 403, 404, 405, 406, 407, 408,
  409, 410, 411, 413, 414, 768, 1051, 1052, 1053, 1054, 1063, 1144, 1146, 1248,
  1249, 1250, 1347, 1348, 1349, 1350, 1717, 1984, 2016, 2017, 2025, 2027, 2028,
  2529, 2567, 2570, 2580, 2583, 2731, 2732, 2733,
]);

const RESOURCE_AND_ROCK_FACET_IDS = new Set([
  // Gold, Stone, Oysters, Forage variants
  59, 66, 839, 841, 1059, 2170, 2599, 2650,
  // Mountains & Rocks
  310, 311, 389, 396, 623, 744, 745, 918, 1041, 1042, 1043, 1044, 1045, 1046,
  1047, 1048, 1049, 1050, 1148, 1149, 1323, 1967, 2008, 2009, 2515, 2734,
]);

const OBSTACLE_ID_TO_KEY: Record<number, string> = {
  // Mountains
  310: "mountain_01",
  311: "mountain_02",
  744: "mountain_03",
  745: "mountain_04",
  1041: "mountain_05",
  1042: "mountain_06",
  1043: "mountain_07",
  1044: "mountain_08",
  1045: "mountain_09",
  1046: "mountain_10",
  1047: "mountain_11",
  // Rocks
  389: "rock_sea1",
  396: "rock_sea2",
  623: "rock_1",
  918: "rock_2",
  1323: "rock_2",
  2515: "rock_3",
  1048: "rock_formation1",
  1049: "rock_formation2",
  1050: "rock_formation3",
  1148: "rock_beach",
  1149: "rock_jungle",
  1967: "rock_mossy",
  2008: "rock_pillar",
  2009: "rock_limestone",
  2734: "rock_snow",
  // Campaign / scenario props
  858: "broken_cart",
  1567: "well",
  1991: "fountain",
  2005: "pagoda_d",
  2007: "garden_pavilion",
  2024: "asian_market_stalls",
};

/**
 * Extracts each cliff object's exact sprite facet (frame index 0..23 inside
 * n_cliff_*_x1.sld / n_short_*_cliff_x1.sld) directly from the deflated
 * .aoe2record header.
 *
 * Initial object record layout:
 *   offset -18: uint8   object_kind (10 = static/gaia)
 *   offset -17: uint8   player_id   (0 = gaia)
 *   offset -16: uint16  object_type_id
 *   offset   0: uint32  object_id
 *   offset  +4: uint8   facet       (exact SLD frame index)
 *   offset  +5: float32 x
 *   offset  +9: float32 y
 *   offset +13: float32 z
 */
export async function extractCliffFacets(buffer: ArrayBuffer): Promise<Record<number, number>> {
  const facets: Record<number, number> = {};
  if (typeof DecompressionStream === "undefined" || buffer.byteLength < 16) return facets;

  try {
    const headerLen = new DataView(buffer).getUint32(0, true);
    if (headerLen <= 8 || headerLen > buffer.byteLength) return facets;

    const stream = new Blob([new Uint8Array(buffer, 8, headerLen - 8)])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
    const inflated = await new Response(stream).arrayBuffer();
    const view = new DataView(inflated);
    const len = view.byteLength - 20;

    for (let i = 18; i < len; i++) {
      if (view.getUint8(i - 18) !== 10) continue; // object_kind === 10
      if (view.getUint8(i - 17) !== 0) continue;  // player_id === 0 (gaia)
      const typeId = view.getUint16(i - 16, true);
      const isCliff = isCliffTypeId(typeId);
      if (!isCliff && !TREE_FACET_IDS.has(typeId) && !RESOURCE_AND_ROCK_FACET_IDS.has(typeId)) continue;

      const x = view.getFloat32(i + 5, true);
      const y = view.getFloat32(i + 9, true);
      const z = view.getFloat32(i + 13, true);
      if (!(x > 0 && x < 520 && y > 0 && y < 520 && z >= -1 && z < 12)) continue;

      const objectId = view.getUint32(i, true);
      const facet = view.getUint8(i + 4);
      if (facet < 64 && (isCliff || !(objectId in facets))) {
        facets[objectId] = facet;
      }
    }
  } catch (err) {
    console.warn("Failed to extract cliff facets from replay header:", err);
  }

  return facets;
}

let cliffManifestPromise: Promise<CliffManifest | null> | null = null;
const sheetCache = new Map<CliffBiome, Promise<HTMLImageElement | null>>();
let obstacleAtlasPromise: Promise<{ img: HTMLImageElement; manifest: ObstacleManifest } | null> | null = null;

function loadCliffManifest(): Promise<CliffManifest | null> {
  if (cliffManifestPromise) return cliffManifestPromise;
  cliffManifestPromise = fetch("/cliffs/manifest.json")
    .then((res) => (res.ok ? (res.json() as Promise<CliffManifest>) : null))
    .catch(() => null);
  return cliffManifestPromise;
}

function loadBiomeSheet(biome: CliffBiome): Promise<HTMLImageElement | null> {
  const existing = sheetCache.get(biome);
  if (existing) return existing;
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `/cliffs/${biome}.png`;
  });
  sheetCache.set(biome, promise);
  return promise;
}

function loadObstacleAtlas(): Promise<{ img: HTMLImageElement; manifest: ObstacleManifest } | null> {
  if (obstacleAtlasPromise) return obstacleAtlasPromise;
  obstacleAtlasPromise = (async () => {
    try {
      const res = await fetch("/obstacles/obstacles.json");
      if (!res.ok) return null;
      const manifest = (await res.json()) as ObstacleManifest;
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = "/obstacles/obstacles.png";
      });
      if (!img) return null;
      return { img, manifest };
    } catch {
      return null;
    }
  })();
  return obstacleAtlasPromise;
}

function pickCliffBiome(
  typeId: number,
  x: number,
  y: number,
  tiles: Array<{ terrain_type?: number }> | undefined,
  sizeX: number,
  sizeY: number
): CliffBiome {
  // Short cliffs use their own dedicated SLD sheets
  if (typeId >= 2190 && typeId <= 2198) return "short_marble";
  if (typeId >= 2199 && typeId <= 2207) return "short_default";
  if (typeId >= 2208 && typeId <= 2216) return "short_sand";
  if (typeId >= 2217 && typeId <= 2225) return "short_snow";

  // Tall cliffs
  if (typeId >= 1849 && typeId <= 1857) return "sand";
  if (typeId >= 1858 && typeId <= 1866) return "snow";
  if (typeId >= 2069 && typeId <= 2077) return "limestone";
  if (typeId >= 2178 && typeId <= 2186) return "marble";
  if (typeId >= 2651 && typeId <= 2659) return "terrace";

  const tx = Math.max(0, Math.min(sizeX - 1, Math.floor(x)));
  const ty = Math.max(0, Math.min(sizeY - 1, Math.floor(y)));
  const tex = getTerrainTextureName(tiles?.[ty * sizeX + tx]?.terrain_type);
  if (tex.startsWith("g_sn") || tex.startsWith("g_ic")) return "snow";
  if (tex.startsWith("g_ds") || tex.startsWith("g_bc") || tex.startsWith("g_pal")) return "sand";
  return "default";
}

function getInitialInstances(replay: any): any[] {
  const zheader = replay?.zheader ?? replay?.chapters?.[0]?.zheader;
  const initialMap = zheader?.initial;
  if (!initialMap) return [];
  const list =
    typeof initialMap.get === "function"
      ? initialMap.get("initial_object_instances")
      : initialMap.initial_object_instances;
  return Array.isArray(list) ? list : [];
}

/**
 * Renders AoE2:DE cliffs (tall & short, using exact facet bytes from the replay
 * header) and natural obstacles (mountains, land rocks, sea rocks), with soft
 * ground shadows shifted left to match the 3 o'clock sun.
 */
export async function renderRealisticCliffs(
  replay: any,
  tiles: Array<{ terrain_type?: number; isCliff?: boolean }> | undefined,
  sizeX: number,
  sizeY: number,
  terrainScale: number,
  isCancelled?: () => boolean,
  cliffFacets?: Record<number, number>
): Promise<HTMLCanvasElement | null> {
  if (typeof document === "undefined" || !replay || sizeX <= 0 || sizeY <= 0) return null;

  const instances = getInitialInstances(replay);
  type CliffItem = {
    kind: "cliff";
    objectId: number;
    x: number;
    y: number;
    biome: CliffBiome;
  };
  type ObstacleItem = {
    kind: "obstacle";
    x: number;
    y: number;
    key: string;
  };

  type FallbackItem = {
    kind: "fallback";
    x: number;
    y: number;
    w: number;
    h: number;
  };

  const cliffObjs: CliffItem[] = [];
  const obsObjs: ObstacleItem[] = [];
  const fallbackObjs: FallbackItem[] = [];

  for (const obj of instances) {
    if (obj?.player_id !== 0) continue;
    if (typeof obj.x !== "number" || typeof obj.y !== "number") continue;
    const entity = getEntity(obj.object_type_id);
    if (entity?.class === 6) {
      cliffObjs.push({
        kind: "cliff",
        objectId: typeof obj.object_id === "number" ? obj.object_id : 0,
        x: obj.x,
        y: obj.y,
        biome: pickCliffBiome(obj.object_type_id, obj.x, obj.y, tiles, sizeX, sizeY),
      });
    } else if (OBSTACLE_ID_TO_KEY[obj.object_type_id]) {
      obsObjs.push({
        kind: "obstacle",
        x: obj.x,
        y: obj.y,
        key: OBSTACLE_ID_TO_KEY[obj.object_type_id],
      });
    } else if (entity?.class === 1) {
      const name = (getEntityName(obj.object_type_id) ?? "").toLowerCase();
      const isResourceOrBlocker =
        name.includes("blocker") ||
        name.includes("gold mine") ||
        name.includes("stone mine") ||
        name === "relic" ||
        name.includes("forage bush") ||
        name.includes("fruit bush") ||
        name.includes("pineapple bush") ||
        name.includes("papaya tree") ||
        name.includes("tree") ||
        name.includes("bush") ||
        name.includes("reeds");
      if (!isResourceOrBlocker) {
        const fp = getBuildingFootprint(obj.object_type_id);
        if (fp.w > 0 && fp.h > 0) {
          fallbackObjs.push({
            kind: "fallback",
            x: obj.x,
            y: obj.y,
            w: fp.w,
            h: fp.h,
          });
        }
      }
    }
  }

  if (cliffObjs.length === 0 && obsObjs.length === 0 && fallbackObjs.length === 0) return null;

  const [cliffManifest, obstacleAtlas] = await Promise.all([
    cliffObjs.length > 0 ? loadCliffManifest() : Promise.resolve(null),
    obsObjs.length > 0 ? loadObstacleAtlas() : Promise.resolve(null),
  ]);
  if (isCancelled?.()) return null;

  const sheets = new Map<CliffBiome, HTMLImageElement>();
  if (cliffObjs.length > 0 && cliffManifest) {
    const neededBiomes = [...new Set(cliffObjs.map((c) => c.biome))];
    const sheetEntries = await Promise.all(
      neededBiomes.map(async (b) => [b, await loadBiomeSheet(b)] as const)
    );
    if (isCancelled?.()) return null;
    for (const [b, img] of sheetEntries) {
      if (img) sheets.set(b, img);
    }
  }

  const MAX_CANVAS_DIM = 4096;
  const rawWidth = (sizeX + sizeY) * terrainScale * 0.5;
  const rawHeight = (sizeX + sizeY) * terrainScale * 0.25;
  const fit = Math.min(1, MAX_CANVAS_DIM / Math.max(1, rawWidth, rawHeight));
  const effScale = terrainScale * fit;
  const width = Math.max(1, Math.round(rawWidth * fit));
  const height = Math.max(1, Math.round(rawHeight * fit));
  const offOriginX = sizeX * effScale * 0.5;

  const toOffscreen = (x: number, y: number) => {
    const rx = y;
    const ry = sizeX - x;
    return {
      x: (rx - ry) * effScale * 0.5 + offOriginX,
      y: (rx + ry) * effScale * 0.25,
    };
  };

  const allItems: Array<(CliffItem | ObstacleItem | FallbackItem) & { depth: number; sx: number; sy: number }> = [
    ...cliffObjs.map((c) => {
      const p = toOffscreen(c.x, c.y);
      return { ...c, depth: p.y, sx: p.x, sy: p.y };
    }),
    ...obsObjs.map((o) => {
      const p = toOffscreen(o.x, o.y);
      return { ...o, depth: p.y, sx: p.x, sy: p.y };
    }),
    ...fallbackObjs.map((f) => {
      const p = toOffscreen(f.x, f.y);
      return { ...f, depth: p.y, sx: p.x, sy: p.y };
    }),
  ];
  allItems.sort((a, b) => a.depth - b.depth);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const scale = effScale / EXPORTED_TILE_WIDTH;

  // Depth-sorted cliffs & obstacles
  for (const item of allItems) {
    if (item.kind === "cliff") {
      if (!cliffManifest) continue;
      const sheet = sheets.get(item.biome) ?? sheets.get("default");
      const frames = cliffManifest[item.biome] ?? cliffManifest.default;
      if (!sheet || !frames) continue;

      const facet = cliffFacets?.[item.objectId] ?? 0;
      const fr = frames[facet % frames.length];
      if (!fr) continue;

      ctx.drawImage(
        sheet,
        fr.x,
        fr.y,
        fr.w,
        fr.h,
        item.sx - fr.anchorX * scale,
        item.sy - fr.anchorY * scale,
        fr.w * scale,
        fr.h * scale
      );
    } else if (item.kind === "fallback") {
      const startX = Math.floor(item.x - item.w / 2);
      const startY = Math.floor(item.y - item.h / 2);
      const p1 = toOffscreen(startX, startY);
      const p2 = toOffscreen(startX + item.w, startY);
      const p3 = toOffscreen(startX + item.w, startY + item.h);
      const p4 = toOffscreen(startX, startY + item.h);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
      ctx.fillStyle = "#713600";
      ctx.fill();
      ctx.strokeStyle = "#4d2500";
      ctx.lineWidth = Math.max(0.75, effScale * 0.05);
      ctx.stroke();
    } else if (obstacleAtlas) {
      const fr = obstacleAtlas.manifest[item.key];
      if (!fr) continue;
      ctx.drawImage(
        obstacleAtlas.img,
        fr.x,
        fr.y,
        fr.w,
        fr.h,
        item.sx - fr.anchorX * scale,
        item.sy - fr.anchorY * scale,
        fr.w * scale,
        fr.h * scale
      );
    }
  }

  return canvas;
}
