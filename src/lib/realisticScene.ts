import { getBuildingFootprint, getEntity, getEntityName } from "./entityMappings";
import type { MapResourceType } from "./replayProcessor";
import { withAssetVersion } from "./realisticAssetHashes";
import { ANIMAL_CLASSIC_COLORS, getAnimalBoxSize, getAnimalInfo, isAquaticAnimal, type AnimalGroup } from "./animalMappings";
import { reportUnknownId } from "./analytics";

interface SpriteMeta {
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
}

interface AtlasFrameMeta extends SpriteMeta {
  x: number;
  y: number;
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

type CliffManifest = Record<CliffBiome, AtlasFrameMeta[]>;
type ResourceKey =
  | "gold"
  | "oysters"
  | "stone"
  | "forage"
  | "forage_fruit"
  | "forage_papaya"
  | "forage_pineapple"
  | "relic";

const RESOURCE_KEYS: ResourceKey[] = [
  "gold",
  "oysters",
  "stone",
  "forage",
  "forage_fruit",
  "forage_papaya",
  "forage_pineapple",
  "relic",
];

// AoE2:DE x1 sprites are authored at ~96px horizontal tile width.
const X1_TILE_WIDTH = 96;
const MAX_CANVAS_DIM = 5760;
// Extra headroom above the north corner (in tile widths) so tall canopies at
// the top edge of the map aren't clipped off the offscreen canvas.
export const REALISTIC_OBJECTS_TOP_PAD_TILES = 1.5;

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
  // Campaign & scenario props, ruins, monuments
  855: "old_stone_head",
  856: "roman_ruins",
  858: "broken_cart",
  1092: "stelae_a",
  1093: "stelae_b",
  1094: "stelae_c",
  1176: "trowulan_gate",
  1191: "stupa",
  1201: "pagoda_a",
  1202: "pagoda_b",
  1203: "pagoda_c",
  1562: "paifang_gate",
  1567: "well",
  1784: "indian_ruins",
  1807: "svan_tower",
  1836: "chapel",
  1837: "castle_ruins",
  1838: "church_ruins",
  1991: "fountain",
  2005: "pagoda_d",
  2006: "pagoda_e",
  2007: "garden_pavilion",
  2023: "burned_building_b",
  2024: "asian_market_stalls",
  2035: "burned_building_e",
  2058: "huabiao_totem",
  2059: "que_tower",
  2082: "panda_rock",
  2251: "mesopotamian_pillars",
  2252: "mesopotamian_garden",
  2274: "archaic_fence",
  2350: "mesopotamian_ruins",
  2351: "tholos_shrine",
  2457: "beached_whale",
  2504: "burned_building_achaemenid",
  2505: "burned_building_greek",
  2508: "burned_building_thracian",
  2509: "burned_building_puru",
  2514: "puru_ruins",
  2528: "fountain_antiquity",
  2530: "theatre",
  2606: "burned_building_c",
  2744: "burned_building_d",
  // Additional scenario props
  857: "haystack",
  1171: "buddha_a",
  1172: "buddha_b",
  1173: "buddha_c",
  1174: "buddha_d",
  1563: "nubian_pyramid",
  1566: "temple_ruin",
  1778: "rekhadeul_temple",
  2234: "medi_ruins",
  2235: "medi_courtyard_wall",
  2278: "garden_hedge",
  2292: "broken_cart",
  2585: "howler_monkey",
};

const TREE_ID_TO_SPECIES: Record<number, string> = {
  302: "tree_bush_a",
  348: "tree_bamboo",
  349: "tree_oak",
  350: "tree_pine",
  351: "tree_palm",
  399: "tree_scenario_a",
  400: "tree_scenario_b",
  401: "tree_scenario_c",
  402: "tree_scenario_d",
  403: "tree_scenario_e",
  404: "tree_scenario_f",
  405: "tree_scenario_g",
  406: "tree_scenario_h",
  407: "tree_scenario_i",
  408: "tree_scenario_j",
  409: "tree_scenario_k",
  410: "tree_scenario_l",
  411: "tree_oak",
  413: "tree_snow_pine",
  414: "tree_jungle",
  768: "tree_oak",
  1051: "tree_dragon",
  1052: "tree_baobab",
  1053: "tree_bush_b",
  1054: "tree_bush_c",
  1063: "tree_acacia",
  1144: "tree_mangrove",
  1146: "tree_rainforest",
  1248: "tree_autumn_oak",
  1249: "tree_snow_autumn_oak",
  1250: "tree_dead",
  1347: "tree_cypress",
  1348: "tree_italian_pine",
  1349: "tree_olive",
  1350: "tree_reeds",
  1539: "tree_felled_generic",
  1540: "tree_felled_bamboo",
  1541: "tree_felled_baobab",
  1542: "tree_felled_lush_bamboo",
  1717: "tree_birch",
  1984: "tree_lush_bamboo",
  2016: "tree_asian_pine",
  2017: "tree_peach_blossom",
  2025: "tree_willow",
  2027: "tree_asian_maple_green",
  2028: "tree_asian_maple_autumn",
  2529: "tree_cypress_decorative",
  2567: "tree_green_oak",
  2570: "tree_monkey_puzzle",
  2580: "tree_brazilwood",
  2583: "tree_wax_palm",
  2731: "tree_spruce",
  2732: "tree_spruce_snow",
  2733: "tree_bush_d",
};

interface SpriteFileMeta extends SpriteMeta {
  file: string;
}

type ManifestEntry = SpriteMeta | { frames: SpriteFileMeta[] };

function resolveManifestFrame(
  entry: ManifestEntry | undefined,
  key: string,
  seed: number
): SpriteFileMeta | undefined {
  if (!entry) return undefined;
  if ("frames" in entry) {
    return entry.frames.length > 0 ? entry.frames[seed % entry.frames.length] : undefined;
  }
  return { file: `${key}.webp`, ...entry };
}

// Cached asset loaders (individual files loaded lazily per map with content-hash cache busting)
let cliffManifestPromise: Promise<CliffManifest | null> | null = null;
const cliffSheetCache = new Map<CliffBiome, Promise<HTMLImageElement | null>>();
let obstacleManifestPromise: Promise<{ scale: number; manifest: Record<string, ManifestEntry> } | null> | null = null;
const obstacleImageCache = new Map<string, Promise<HTMLImageElement | null>>();
let resourceManifestPromise: Promise<Partial<Record<ResourceKey, ManifestEntry>> | null> | null = null;
const resourceImageCache = new Map<string, Promise<HTMLImageElement | null>>();
let treeManifestPromise: Promise<{ scale: number; groups: Record<string, SpriteFileMeta[]> } | null> | null = null;
const treeImageCache = new Map<string, Promise<HTMLImageElement | null>>();
let animalManifestPromise: Promise<Record<string, SpriteMeta> | null> | null = null;
const animalImageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = withAssetVersion(src);
  });
}

function loadCliffManifest(): Promise<CliffManifest | null> {
  if (cliffManifestPromise) return cliffManifestPromise;
  cliffManifestPromise = fetch(withAssetVersion("assets/cliffs/manifest.json"))
    .then((r) => (r.ok ? (r.json() as Promise<CliffManifest>) : null))
    .catch(() => null);
  return cliffManifestPromise;
}

function loadCliffSheet(biome: CliffBiome): Promise<HTMLImageElement | null> {
  const existing = cliffSheetCache.get(biome);
  if (existing) return existing;
  const p = loadImage(`assets/cliffs/${biome}.webp`);
  cliffSheetCache.set(biome, p);
  return p;
}

function loadObstacleManifest() {
  if (obstacleManifestPromise) return obstacleManifestPromise;
  obstacleManifestPromise = (async () => {
    try {
      const res = await fetch(withAssetVersion("assets/obstacles/manifest.json"));
      if (!res.ok) return null;
      const raw = (await res.json()) as Record<string, ManifestEntry | number>;
      const scale = typeof raw._scale === "number" ? raw._scale : 0.75;
      const manifest: Record<string, ManifestEntry> = {};
      for (const [k, v] of Object.entries(raw)) {
        if (k !== "_scale" && typeof v === "object" && v !== null) manifest[k] = v;
      }
      return { scale, manifest };
    } catch {
      return null;
    }
  })();
  return obstacleManifestPromise;
}

function loadObstacleImage(file: string): Promise<HTMLImageElement | null> {
  const existing = obstacleImageCache.get(file);
  if (existing) return existing;
  const p = loadImage(`assets/obstacles/${file}`);
  obstacleImageCache.set(file, p);
  return p;
}

function loadResourceManifest(): Promise<Partial<Record<ResourceKey, ManifestEntry>> | null> {
  if (resourceManifestPromise) return resourceManifestPromise;
  resourceManifestPromise = fetch(withAssetVersion("assets/resources/manifest.json"))
    .then((r) => (r.ok ? (r.json() as Promise<Partial<Record<ResourceKey, ManifestEntry>>>) : null))
    .catch(() => null);
  return resourceManifestPromise;
}

function loadResourceImage(file: string): Promise<HTMLImageElement | null> {
  const existing = resourceImageCache.get(file);
  if (existing) return existing;
  const p = loadImage(`assets/resources/${file}`);
  resourceImageCache.set(file, p);
  return p;
}

function loadTreeManifest() {
  if (treeManifestPromise) return treeManifestPromise;
  treeManifestPromise = (async () => {
    try {
      const res = await fetch(withAssetVersion("assets/trees/manifest.json"));
      if (!res.ok) return null;
      const data = (await res.json()) as {
        scale?: number;
        groups: Record<string, SpriteFileMeta[]>;
      };
      return { scale: data.scale ?? 0.75, groups: data.groups };
    } catch {
      return null;
    }
  })();
  return treeManifestPromise;
}

function loadTreeImage(file: string): Promise<HTMLImageElement | null> {
  const existing = treeImageCache.get(file);
  if (existing) return existing;
  const p = loadImage(`assets/trees/${file}`);
  treeImageCache.set(file, p);
  return p;
}

function loadAnimalManifest(): Promise<Record<string, SpriteMeta> | null> {
  if (animalManifestPromise) return animalManifestPromise;
  animalManifestPromise = fetch(withAssetVersion("assets/animals/manifest.json"))
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, SpriteMeta>>) : null))
    .catch(() => null);
  return animalManifestPromise;
}

function loadAnimalImage(key: string): Promise<HTMLImageElement | null> {
  const existing = animalImageCache.get(key);
  if (existing) return existing;
  const p = loadImage(`assets/animals/${key}.webp`);
  animalImageCache.set(key, p);
  return p;
}

function pickCliffBiome(typeId: number): CliffBiome {
  if (typeId >= 2190 && typeId <= 2198) return "short_marble";
  if (typeId >= 2199 && typeId <= 2207) return "short_default";
  if (typeId >= 2208 && typeId <= 2216) return "short_sand";
  if (typeId >= 2217 && typeId <= 2225) return "short_snow";

  if (typeId >= 1849 && typeId <= 1857) return "sand";
  if (typeId >= 1858 && typeId <= 1866) return "snow";
  if (typeId >= 2069 && typeId <= 2077) return "limestone";
  if (typeId >= 2178 && typeId <= 2186) return "marble";
  if (typeId >= 2651 && typeId <= 2659) return "terrace";

  return "default";
}

function hashCoord(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return (h ^ (h >>> 16)) >>> 0;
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
 * Renders cliffs, obstacles (mountains, rocks, ruins, monuments, campaign props,
 * and #713600 fallbacks), trees, gold, stone, forage variants, and relics in ONE
 * unified back-to-front depth-sorted pass so trees behind tall cliffs/mountains
 * are properly occluded.
 */
export async function renderRealisticObjects(opts: {
  replay: any;
  mapResources: Record<string, MapResourceType>;
  tiles: Array<{ terrain_type?: number; isCliff?: boolean }> | undefined;
  sizeX: number;
  sizeY: number;
  terrainScale: number;
  cliffFacets?: Record<number, number>;
  showObstacles: boolean;
  showResources: boolean;
  showRelics: boolean;
  showAnimals: boolean;
  smallTrees?: boolean;
  getPlayerColor?: (playerId?: number) => string;
  isCancelled?: () => boolean;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<HTMLCanvasElement | null> {
  const {
    replay,
    mapResources,
    tiles,
    sizeX,
    sizeY,
    terrainScale,
    cliffFacets,
    showObstacles,
    showResources,
    showRelics,
    showAnimals,
    smallTrees = false,
    getPlayerColor,
    isCancelled,
    onProgress,
  } = opts;

  if (typeof document === "undefined" || sizeX <= 0 || sizeY <= 0) return null;
  if (!showObstacles && !showResources && !showRelics && !showAnimals) return null;

  const instances = getInitialInstances(replay);

  type DrawItem =
    | { kind: "cliff"; x: number; y: number; sx: number; sy: number; depth: number; objectId: number; typeId: number; biome: CliffBiome }
    | { kind: "obstacle"; x: number; y: number; sx: number; sy: number; depth: number; typeId: number; key: string; seed: number }
    | { kind: "fallback"; x: number; y: number; sx: number; sy: number; depth: number; w: number; h: number }
    | { kind: "tree"; x: number; y: number; sx: number; sy: number; depth: number; species?: string; seed: number }
    | { kind: "resource"; x: number; y: number; sx: number; sy: number; depth: number; key: ResourceKey; scaleMul: number; seed: number }
    | { kind: "animal"; x: number; y: number; sx: number; sy: number; depth: number; key: string; group: AnimalGroup; playerId: number };

  const rawWidth = (sizeX + sizeY) * terrainScale * 0.5;
  const rawHeight = (sizeX + sizeY) * terrainScale * 0.25;
  const rawTopPad = terrainScale * REALISTIC_OBJECTS_TOP_PAD_TILES;
  const fit = Math.min(1, MAX_CANVAS_DIM / Math.max(1, rawWidth, rawHeight + rawTopPad));
  const effScale = terrainScale * fit;
  const topPad = Math.round(effScale * REALISTIC_OBJECTS_TOP_PAD_TILES);
  const width = Math.max(1, Math.round(rawWidth * fit));
  const height = Math.max(1, Math.round(rawHeight * fit) + topPad);
  const offOriginX = sizeX * effScale * 0.5;

  const toOffscreen = (x: number, y: number) => {
    const rx = y;
    const ry = sizeX - x;
    return {
      x: (rx - ry) * effScale * 0.5 + offOriginX,
      y: (rx + ry) * effScale * 0.25 + topPad,
    };
  };

  const resourceVariants = new Map<string, ResourceKey>();
  const treeSpeciesByCoord = new Map<string, string>();
  const treeTypeIdByCoord = new Map<string, number>();
  const treeObjectIdByCoord = new Map<string, number>();
  const items: DrawItem[] = [];

  for (const obj of instances) {
    if (typeof obj?.x !== "number" || typeof obj?.y !== "number") continue;
    const tid = obj.object_type_id;

    if (showAnimals) {
      const animal = getAnimalInfo(tid);
      if (animal) {
        const pid = typeof obj.player_id === "number" ? obj.player_id : 0;
        const p = toOffscreen(obj.x, obj.y);
        items.push({
          kind: "animal",
          x: obj.x,
          y: obj.y,
          sx: p.x,
          sy: p.y,
          depth: p.y,
          key: animal.key,
          group: animal.group,
          playerId: pid,
        });
        continue;
      }
    }

    if (obj.player_id !== 0) continue;
    const coord = `${Math.floor(obj.x)},${Math.floor(obj.y)}`;

    if (showResources) {
      if (tid === 1059) resourceVariants.set(coord, "forage_fruit");
      else if (tid === 2170) resourceVariants.set(coord, "oysters");
      else if (tid === 2599) resourceVariants.set(coord, "forage_papaya");
      else if (tid === 2650) resourceVariants.set(coord, "forage_pineapple");
      else if (TREE_ID_TO_SPECIES[tid]) treeSpeciesByCoord.set(coord, TREE_ID_TO_SPECIES[tid]);
      else treeTypeIdByCoord.set(coord, tid);
      if (typeof obj.object_id === "number") treeObjectIdByCoord.set(coord, obj.object_id);
    }

    if (!showObstacles) continue;
    const entity = getEntity(tid);
    if (entity?.class === 6) {
      const p = toOffscreen(obj.x, obj.y);
      items.push({
        kind: "cliff",
        x: obj.x,
        y: obj.y,
        sx: p.x,
        sy: p.y,
        depth: p.y,
        objectId: typeof obj.object_id === "number" ? obj.object_id : 0,
        typeId: tid,
        biome: pickCliffBiome(tid),
      });
    } else if (OBSTACLE_ID_TO_KEY[tid]) {
      const p = toOffscreen(obj.x, obj.y);
      const oid = typeof obj.object_id === "number" ? obj.object_id : undefined;
      const seed = (oid !== undefined && cliffFacets?.[oid] !== undefined)
        ? cliffFacets[oid]
        : hashCoord(Math.floor(obj.x), Math.floor(obj.y));
      items.push({
        kind: "obstacle",
        x: obj.x,
        y: obj.y,
        sx: p.x,
        sy: p.y,
        depth: p.y,
        typeId: tid,
        key: OBSTACLE_ID_TO_KEY[tid],
        seed,
      });
    } else if (entity?.class === 1) {
      const name = (getEntityName(tid) ?? "").toLowerCase();
      const isResourceOrBlocker =
        name.includes("blocker") ||
        name.includes("gold mine") ||
        name.includes("oysters") ||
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
        const fp = getBuildingFootprint(tid);
        if (fp.w > 0 && fp.h > 0) {
          reportUnknownId("realistic_obstacle", tid);
          const p = toOffscreen(obj.x, obj.y);
          items.push({ kind: "fallback", x: obj.x, y: obj.y, sx: p.x, sy: p.y, depth: p.y, w: fp.w, h: fp.h });
        }
      }
    }
  }

  for (const [coord, type] of Object.entries(mapResources)) {
    const isRelic = type === "relic";
    if (isRelic && !showRelics) continue;
    if (!isRelic && !showResources) continue;
    const [xs, ys] = coord.split(",");
    const x = Number(xs);
    const y = Number(ys);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const p = toOffscreen(x + 0.5, y + 0.5);

    if (type === "relic" || type === "gold" || type === "stone" || type === "forage") {
      const key: ResourceKey =
        type === "forage" || type === "gold" ? (resourceVariants.get(coord) ?? type) : type;
      const scaleMul = type === "relic" ? 1.35 : type === "forage" ? 1.05 : key === "oysters" ? 1.15 : 1.1;
      const resObjId = treeObjectIdByCoord.get(coord);
      const seed = (resObjId !== undefined && cliffFacets?.[resObjId] !== undefined)
        ? cliffFacets[resObjId]
        : hashCoord(x, y);
      items.push({ kind: "resource", x, y, sx: p.x, sy: p.y, depth: p.y, key, scaleMul, seed });
    } else {
      const species = treeSpeciesByCoord.get(coord);
      if (!species) {
        const unmappedTid = treeTypeIdByCoord.get(coord);
        if (unmappedTid !== undefined) reportUnknownId("realistic_tree", unmappedTid);
      }
      const treeObjId = treeObjectIdByCoord.get(coord);
      const seed = (treeObjId !== undefined && cliffFacets?.[treeObjId] !== undefined)
        ? cliffFacets[treeObjId]
        : hashCoord(x, y);
      items.push({ kind: "tree", x, y, sx: p.x, sy: p.y, depth: p.y, species, seed });
    }
  }

  if (items.length === 0) return null;

  const needCliffs = items.some((i) => i.kind === "cliff");
  const needObs = items.some((i) => i.kind === "obstacle");
  const needRes = items.some((i) => i.kind === "resource");
  const needTrees = items.some((i) => i.kind === "tree");
  const needAnimals = items.some((i) => i.kind === "animal");

  const [cliffManifest, obstacleManifest, resourceManifest, treeManifest, animalManifest] = await Promise.all([
    needCliffs ? loadCliffManifest() : Promise.resolve(null),
    needObs ? loadObstacleManifest() : Promise.resolve(null),
    needRes ? loadResourceManifest() : Promise.resolve(null),
    needTrees ? loadTreeManifest() : Promise.resolve(null),
    needAnimals ? loadAnimalManifest() : Promise.resolve(null),
  ]);
  if (isCancelled?.()) return null;

  // Collect ONLY the cliff sheets, obstacle WebPs, resource WebPs, tree WebPs, and animal WebPs actually used on this map
  const resFiles = new Set<string>();
  if (needRes && resourceManifest) {
    for (const item of items) {
      if (item.kind !== "resource") continue;
      const fr = resolveManifestFrame(resourceManifest[item.key], item.key, item.seed);
      if (fr) resFiles.add(fr.file);
    }
  }
  const biomes = needCliffs && cliffManifest
    ? [...new Set(items.flatMap((i) => (i.kind === "cliff" ? [i.biome] : [])))]
    : [];
  const obsFiles = new Set<string>();
  if (needObs && obstacleManifest) {
    for (const item of items) {
      if (item.kind !== "obstacle") continue;
      const fr = resolveManifestFrame(obstacleManifest.manifest[item.key], item.key, item.seed);
      if (fr) obsFiles.add(fr.file);
    }
  }
  const SMALL_TREE_SPECIES = "tree_pine";
  const SMALL_TREE_FRAME_INDEX = 3;
  const SMALL_TREE_SCALE = 0.55;
  const getTreeFrame = (species: string | undefined, seed: number) => {
    if (!treeManifest) return undefined;
    if (smallTrees) {
      return treeManifest.groups[SMALL_TREE_SPECIES]?.[SMALL_TREE_FRAME_INDEX];
    }
    if (!species) return undefined;
    const group = treeManifest.groups[species];
    return group && group.length > 0 ? group[seed % group.length] : undefined;
  };

  const treeFiles = new Set<string>();
  if (needTrees && treeManifest) {
    for (const item of items) {
      if (item.kind !== "tree") continue;
      const fr = getTreeFrame(item.species, item.seed);
      if (fr) treeFiles.add(fr.file);
    }
  }
  const animalKeys = needAnimals && animalManifest
    ? [...new Set(items.flatMap((i) => (i.kind === "animal" ? [i.key] : [])))].filter((k) => Boolean(animalManifest[k]))
    : [];

  const totalAssets = resFiles.size + biomes.length + obsFiles.size + treeFiles.size + animalKeys.length;
  let loadedAssets = 0;
  onProgress?.(0, totalAssets);
  const track = <T,>(p: Promise<T>): Promise<T> =>
    p.then((val) => {
      loadedAssets++;
      if (!isCancelled?.()) onProgress?.(loadedAssets, totalAssets);
      return val;
    });

  const cliffSheets = new Map<CliffBiome, HTMLImageElement>();
  const obsImages = new Map<string, HTMLImageElement>();
  const resImages = new Map<string, HTMLImageElement>();
  const treeImages = new Map<string, HTMLImageElement>();
  const animalImages = new Map<string, HTMLImageElement>();

  const loadTasks: Promise<void>[] = [];
  if (resFiles.size > 0) {
    loadTasks.push(
      Promise.all([...resFiles].map(async (file) => {
        const img = await track(loadResourceImage(file));
        if (img) resImages.set(file, img);
      })).then(() => { })
    );
  }
  if (biomes.length > 0) {
    loadTasks.push(
      Promise.all(biomes.map(async (b) => {
        const img = await track(loadCliffSheet(b));
        if (img) cliffSheets.set(b, img);
      })).then(() => { })
    );
  }
  if (obsFiles.size > 0) {
    loadTasks.push(
      Promise.all([...obsFiles].map(async (file) => {
        const img = await track(loadObstacleImage(file));
        if (img) obsImages.set(file, img);
      })).then(() => { })
    );
  }
  if (treeFiles.size > 0) {
    loadTasks.push(
      Promise.all([...treeFiles].map(async (file) => {
        const img = await track(loadTreeImage(file));
        if (img) treeImages.set(file, img);
      })).then(() => { })
    );
  }
  if (animalKeys.length > 0) {
    loadTasks.push(
      Promise.all(animalKeys.map(async (key) => {
        const img = await track(loadAnimalImage(key));
        if (img) animalImages.set(key, img);
      })).then(() => { })
    );
  }
  await Promise.all(loadTasks);
  if (isCancelled?.()) return null;

  // Unified back-to-front depth sort across ALL object categories
  items.sort((a, b) => a.depth - b.depth);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const cliffScale = effScale / X1_TILE_WIDTH;
  const obsScale = effScale / (X1_TILE_WIDTH * (obstacleManifest?.scale ?? 0.75));
  const treeScale = (effScale / (X1_TILE_WIDTH * (treeManifest?.scale ?? 0.75))) * 0.92;

  const drawTileBlock = (cx: number, cy: number, w: number, h: number, fill: string, stroke?: string) => {
    const startX = Math.floor(cx - w / 2);
    const startY = Math.floor(cy - h / 2);
    const p1 = toOffscreen(startX, startY);
    const p2 = toOffscreen(startX + w, startY);
    const p3 = toOffscreen(startX + w, startY + h);
    const p4 = toOffscreen(startX, startY + h);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.lineTo(p4.x, p4.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(0.75, effScale * 0.05);
      ctx.stroke();
    }
  };

  const drawFallbackObstacle = (x: number, y: number, typeId: number) => {
    const fp = getBuildingFootprint(typeId);
    if (fp.w > 0 && fp.h > 0) drawTileBlock(x, y, fp.w, fp.h, "#713600", "rgba(0,0,0,0.35)");
  };

  const RESOURCE_FALLBACK_COLORS: Record<ResourceKey, string> = {
    gold: "#ffd700",
    oysters: "#ffd700",
    stone: "#91a1ad",
    forage: "#34d399",
    forage_fruit: "#34d399",
    forage_papaya: "#34d399",
    forage_pineapple: "#34d399",
    relic: "#ffffff",
  };

  // Pre-bake a single 1:1 sprite containing the small tree + its translucent grid-tile shadow
  // so rendering thousands of small trees is a single drawImage blit per tree with no path fill.
  let bakedSmallTree: { canvas: HTMLCanvasElement; anchorX: number; anchorY: number } | null = null;
  if (smallTrees && needTrees && treeManifest) {
    const fr = treeManifest.groups[SMALL_TREE_SPECIES]?.[SMALL_TREE_FRAME_INDEX];
    const img = fr && treeImages.get(fr.file);
    if (fr && img) {
      const s = treeScale * SMALL_TREE_SCALE;
      const halfW = effScale * 0.5;
      const halfH = effScale * 0.25;
      const minX = Math.min(-halfW, -fr.anchorX * s);
      const maxX = Math.max(halfW, (fr.w - fr.anchorX) * s);
      const minY = Math.min(-halfH, -fr.anchorY * s);
      const maxY = Math.max(halfH, (fr.h - fr.anchorY) * s);
      const bCanvas = document.createElement("canvas");
      bCanvas.width = Math.max(1, Math.ceil(maxX - minX));
      bCanvas.height = Math.max(1, Math.ceil(maxY - minY));
      const bCtx = bCanvas.getContext("2d");
      if (bCtx) {
        const ax = -minX;
        const ay = -minY;
        bCtx.save();
        bCtx.globalAlpha = 0.2;
        bCtx.fillStyle = "#000000";
        bCtx.beginPath();
        bCtx.moveTo(ax, ay - halfH);
        bCtx.lineTo(ax + halfW, ay);
        bCtx.lineTo(ax, ay + halfH);
        bCtx.lineTo(ax - halfW, ay);
        bCtx.closePath();
        bCtx.fill();
        bCtx.restore();
        bCtx.drawImage(img, ax - fr.anchorX * s, ay - fr.anchorY * s, fr.w * s, fr.h * s);
        bakedSmallTree = { canvas: bCanvas, anchorX: ax, anchorY: ay };
      }
    }
  }

  // Color-coded grid-tile shadows beneath land animals (player color if owned, else group color).
  const getAnimalDrawColor = (item: { group: AnimalGroup; playerId: number }) =>
    item.playerId > 0 && getPlayerColor ? getPlayerColor(item.playerId) : ANIMAL_CLASSIC_COLORS[item.group];
  const landColors = new Set<string>();
  for (const item of items) {
    if (item.kind === "animal" && !isAquaticAnimal(item)) landColors.add(getAnimalDrawColor(item));
  }
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (const color of landColors) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const item of items) {
      if (item.kind !== "animal" || isAquaticAnimal(item)) continue;
      if (getAnimalDrawColor(item) !== color) continue;
      const tx = Math.floor(item.x);
      const ty = Math.floor(item.y);
      const p1 = toOffscreen(tx, ty);
      const p2 = toOffscreen(tx + 1, ty);
      const p3 = toOffscreen(tx + 1, ty + 1);
      const p4 = toOffscreen(tx, ty + 1);
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
    }
    ctx.fill();
  }
  ctx.restore();

  // Solid white grid-tile shadows beneath relics.
  ctx.fillStyle = "rgba(255, 255, 255, 1)";
  ctx.beginPath();
  for (const item of items) {
    if (item.kind !== "resource" || item.key !== "relic") continue;
    const tx = Math.floor(item.x);
    const ty = Math.floor(item.y);
    const p1 = toOffscreen(tx, ty);
    const p2 = toOffscreen(tx + 1, ty);
    const p3 = toOffscreen(tx + 1, ty + 1);
    const p4 = toOffscreen(tx, ty + 1);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.lineTo(p4.x, p4.y);
    ctx.closePath();
  }
  ctx.fill();

  // Faint rounded-corner outlines beneath fish (white for fish, yellow for whales).
  ctx.lineWidth = Math.max(1.5, effScale * 0.07);
  ctx.lineJoin = "round";
  const cornerInset = 0.14;
  const lerpPt = (a: { x: number; y: number }, b: { x: number; y: number }, f: number) => ({
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
  });
  for (const pass of [
    { isWhale: false, stroke: "rgba(255, 255, 255, 0.5)" },
    { isWhale: true, stroke: "rgba(255, 215, 0, 0.5)" },
  ]) {
    ctx.strokeStyle = pass.stroke;
    ctx.beginPath();
    for (const item of items) {
      if (item.kind !== "animal" || !isAquaticAnimal(item)) continue;
      if ((item.key === "fish_whale") !== pass.isWhale) continue;
      const size = getAnimalBoxSize(item);
      const startX = size === 1 ? Math.floor(item.x) : Math.floor(item.x - size / 2);
      const startY = size === 1 ? Math.floor(item.y) : Math.floor(item.y - size / 2);
      const p1 = toOffscreen(startX, startY);
      const p2 = toOffscreen(startX + size, startY);
      const p3 = toOffscreen(startX + size, startY + size);
      const p4 = toOffscreen(startX, startY + size);
      const p1a = lerpPt(p1, p4, cornerInset);
      const p1b = lerpPt(p1, p2, cornerInset);
      const p2a = lerpPt(p2, p1, cornerInset);
      const p2b = lerpPt(p2, p3, cornerInset);
      const p3a = lerpPt(p3, p2, cornerInset);
      const p3b = lerpPt(p3, p4, cornerInset);
      const p4a = lerpPt(p4, p3, cornerInset);
      const p4b = lerpPt(p4, p1, cornerInset);
      ctx.moveTo(p1b.x, p1b.y);
      ctx.lineTo(p2a.x, p2a.y);
      ctx.quadraticCurveTo(p2.x, p2.y, p2b.x, p2b.y);
      ctx.lineTo(p3a.x, p3a.y);
      ctx.quadraticCurveTo(p3.x, p3.y, p3b.x, p3b.y);
      ctx.lineTo(p4a.x, p4a.y);
      ctx.quadraticCurveTo(p4.x, p4.y, p4b.x, p4b.y);
      ctx.lineTo(p1a.x, p1a.y);
      ctx.quadraticCurveTo(p1.x, p1.y, p1b.x, p1b.y);
      ctx.closePath();
    }
    ctx.stroke();
  }

  for (const item of items) {
    if (item.kind === "cliff") {
      const sheet = cliffSheets.get(item.biome) ?? cliffSheets.get("default");
      const frames = cliffManifest?.[item.biome] ?? cliffManifest?.default;
      const fr = frames && frames.length > 0
        ? frames[Math.min(cliffFacets?.[item.objectId] ?? 0, frames.length - 1)]
        : undefined;
      if (!sheet || !fr) {
        drawFallbackObstacle(item.x, item.y, item.typeId);
        continue;
      }
      ctx.drawImage(
        sheet,
        fr.x, fr.y, fr.w, fr.h,
        item.sx - fr.anchorX * cliffScale,
        item.sy - fr.anchorY * cliffScale,
        fr.w * cliffScale,
        fr.h * cliffScale
      );
    } else if (item.kind === "obstacle") {
      const fr = resolveManifestFrame(obstacleManifest?.manifest[item.key], item.key, item.seed);
      const img = fr && obsImages.get(fr.file);
      if (!fr || !img) {
        drawFallbackObstacle(item.x, item.y, item.typeId);
        continue;
      }
      ctx.drawImage(
        img,
        item.sx - fr.anchorX * obsScale,
        item.sy - fr.anchorY * obsScale,
        fr.w * obsScale,
        fr.h * obsScale
      );
    } else if (item.kind === "fallback") {
      drawTileBlock(item.x, item.y, item.w, item.h, "#713600", "rgba(0,0,0,0.35)");
    } else if (item.kind === "tree") {
      if (smallTrees && bakedSmallTree) {
        ctx.drawImage(
          bakedSmallTree.canvas,
          item.sx - bakedSmallTree.anchorX,
          item.sy - bakedSmallTree.anchorY
        );
        continue;
      }
      const fr = getTreeFrame(item.species, item.seed);
      const img = fr && treeImages.get(fr.file);
      if (!fr || !img) {
        drawTileBlock(item.x + 0.5, item.y + 0.5, 1, 1, "#195e2b", "rgba(0,0,0,0.35)");
        continue;
      }
      const s = smallTrees ? treeScale * SMALL_TREE_SCALE : treeScale;
      ctx.drawImage(
        img,
        item.sx - fr.anchorX * s,
        item.sy - fr.anchorY * s,
        fr.w * s,
        fr.h * s
      );
    } else if (item.kind === "resource") {
      const sp = resolveManifestFrame(resourceManifest?.[item.key], item.key, item.seed);
      const img = sp && resImages.get(sp.file);
      if (!sp || !img) {
        drawTileBlock(item.x + 0.5, item.y + 0.5, 1, 1, RESOURCE_FALLBACK_COLORS[item.key], "rgba(0,0,0,0.35)");
        continue;
      }
      const s = cliffScale * item.scaleMul;
      ctx.drawImage(img, item.sx - sp.anchorX * s, item.sy - sp.anchorY * s, sp.w * s, sp.h * s);
    } else if (item.kind === "animal") {
      const fr = animalManifest?.[item.key];
      const img = animalImages.get(item.key);
      if (!fr || !img) {
        const rx = Math.max(2.2, effScale * 0.28);
        const ry = Math.max(1.4, effScale * 0.17);
        ctx.beginPath();
        ctx.ellipse(item.sx, item.sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = getAnimalDrawColor(item);
        ctx.fill();
        ctx.strokeStyle = "rgba(0,0,0,0.6)";
        ctx.lineWidth = Math.max(0.75, effScale * 0.06);
        ctx.stroke();
        continue;
      }
      const s = cliffScale * (item.key === "fish_whale" ? 2.0 : isAquaticAnimal(item) ? 1.15 : 1.25);
      if (isAquaticAnimal(item)) {
        // Underwater fish SLDs orbit their tile center across the animation, so raw
        // frame anchors can sit far off-center. Center the sprite inside its shadow.
        const size = getAnimalBoxSize(item);
        const startX = size === 1 ? Math.floor(item.x) : Math.floor(item.x - size / 2);
        const startY = size === 1 ? Math.floor(item.y) : Math.floor(item.y - size / 2);
        const c = toOffscreen(startX + size / 2, startY + size / 2);
        ctx.drawImage(img, c.x - (fr.w * s) / 2, c.y - (fr.h * s) / 2, fr.w * s, fr.h * s);
      } else {
        const c = toOffscreen(Math.floor(item.x) + 0.5, Math.floor(item.y) + 0.5);
        ctx.drawImage(img, c.x - fr.anchorX * s, c.y - fr.anchorY * s, fr.w * s, fr.h * s);
      }
    }
  }

  return canvas;
}
