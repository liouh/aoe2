import type { MapResourceType } from "./replayProcessor";
import { getTerrainTextureName } from "./terrainMappings";

interface SpriteMeta {
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
}

interface LoadedSprite extends SpriteMeta {
  img: HTMLImageElement;
}

interface TreeFrameRect extends SpriteMeta {
  x: number;
  y: number;
}

interface TreeAtlas {
  img: HTMLImageElement;
  scale: number;
  groups: Record<string, number[]>;
  frames: TreeFrameRect[];
}

type ResourceKey =
  | "gold"
  | "stone"
  | "forage"
  | "forage_fruit"
  | "forage_papaya"
  | "forage_pineapple"
  | "relic";

const RESOURCE_KEYS: ResourceKey[] = [
  "gold",
  "stone",
  "forage",
  "forage_fruit",
  "forage_papaya",
  "forage_pineapple",
  "relic",
];

// Maps AoE2:DE object_type_id to exact tree species key in /resources/trees.json
const TREE_ID_TO_SPECIES: Record<number, string> = {
  302: "tree_bush_a",
  348: "tree_bamboo",
  349: "tree_oak",
  350: "tree_pine",
  351: "tree_palm",
  399: "tree_oak",
  400: "tree_oak",
  401: "tree_oak",
  402: "tree_oak",
  403: "tree_oak",
  404: "tree_oak",
  405: "tree_oak",
  406: "tree_oak",
  407: "tree_oak",
  408: "tree_oak",
  409: "tree_oak",
  410: "tree_oak",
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
  1717: "tree_birch",
  1984: "tree_lush_bamboo",
  2016: "tree_asian_pine",
  2017: "tree_peach_blossom",
  2025: "tree_willow",
  2027: "tree_asian_maple_green",
  2028: "tree_asian_maple_autumn",
  2529: "tree_cypress",
  2567: "tree_green_oak",
  2570: "tree_monkey_puzzle",
  2580: "tree_brazilwood",
  2583: "tree_wax_palm",
  2731: "tree_spruce",
  2732: "tree_spruce_snow",
  2733: "tree_bush_d",
};

// AoE2:DE x1 sprites are authored at ~96px horizontal tile width.
const X1_TILE_WIDTH = 96;
const MAX_CANVAS_DIM = 4096;

let spritePromise: Promise<Record<ResourceKey, LoadedSprite> | null> | null = null;
let treeAtlasPromise: Promise<TreeAtlas | null> | null = null;

function loadResourceSprites(): Promise<Record<ResourceKey, LoadedSprite> | null> {
  if (spritePromise) return spritePromise;

  spritePromise = (async () => {
    try {
      const res = await fetch("/resources/manifest.json");
      if (!res.ok) return null;
      const manifest = (await res.json()) as Record<ResourceKey, SpriteMeta>;

      const entries = await Promise.all(
        RESOURCE_KEYS.map(
          (key) =>
            new Promise<[ResourceKey, LoadedSprite] | null>((resolve) => {
              const meta = manifest[key];
              if (!meta) return resolve(null);
              const img = new Image();
              img.crossOrigin = "anonymous";
              img.onload = () => resolve([key, { ...meta, img }]);
              img.onerror = () => resolve(null);
              img.src = `/resources/${key}.png`;
            })
        )
      );

      const loaded = {} as Record<ResourceKey, LoadedSprite>;
      for (const entry of entries) {
        if (!entry) return null;
        loaded[entry[0]] = entry[1];
      }
      return loaded;
    } catch {
      return null;
    }
  })();

  return spritePromise;
}

function loadTreeAtlas(): Promise<TreeAtlas | null> {
  if (treeAtlasPromise) return treeAtlasPromise;

  treeAtlasPromise = (async () => {
    try {
      const res = await fetch("/resources/trees.json");
      if (!res.ok) return null;
      const data = (await res.json()) as {
        scale?: number;
        groups: Record<string, number[]>;
        frames: TreeFrameRect[];
      };

      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = "/resources/trees.png";
      });
      if (!img) return null;

      return { img, scale: data.scale ?? 0.75, groups: data.groups, frames: data.frames };
    } catch {
      return null;
    }
  })();

  return treeAtlasPromise;
}

function buildVariantMaps(replay: any): {
  forage: Map<string, ResourceKey>;
  trees: Map<string, string>;
} {
  const forage = new Map<string, ResourceKey>();
  const trees = new Map<string, string>();
  if (!replay) return { forage, trees };

  const zheader = replay?.zheader ?? replay?.chapters?.[0]?.zheader;
  const initialMap = zheader?.initial;
  const list =
    typeof initialMap?.get === "function"
      ? initialMap.get("initial_object_instances")
      : initialMap?.initial_object_instances;
  if (!Array.isArray(list)) return { forage, trees };

  for (const obj of list) {
    if (obj?.player_id !== 0) continue;
    if (typeof obj.x !== "number" || typeof obj.y !== "number") continue;
    const key = `${Math.floor(obj.x)},${Math.floor(obj.y)}`;
    const tid = obj.object_type_id;
    if (tid === 1059) forage.set(key, "forage_fruit");
    else if (tid === 2599) forage.set(key, "forage_papaya");
    else if (tid === 2650) forage.set(key, "forage_pineapple");
    else if (TREE_ID_TO_SPECIES[tid]) trees.set(key, TREE_ID_TO_SPECIES[tid]);
  }
  return { forage, trees };
}

function hashCoord(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function fallbackTreeSpecies(x: number, y: number, terrainType?: number): string {
  const tex = getTerrainTextureName(terrainType);
  const h = hashCoord(x, y);
  if (tex.startsWith("g_sn") || tex.startsWith("g_ic")) return "tree_snow_pine";
  if (tex === "g_pal" || tex === "g_pal1" || tex.startsWith("g_ds") || tex.startsWith("g_bc")) {
    return h % 4 === 0 ? "tree_acacia" : "tree_palm";
  }
  if (tex === "g_fo2") return h % 4 === 0 ? "tree_bamboo" : "tree_jungle";
  return h % 7 === 0 ? "tree_pine" : "tree_oak";
}

export async function renderRealisticResources(
  mapResources: Record<string, MapResourceType>,
  tiles: Array<{ terrain_type?: number }> | undefined,
  sizeX: number,
  sizeY: number,
  terrainScale: number,
  relicsOnly: boolean,
  isCancelled?: () => boolean,
  replay?: any
): Promise<HTMLCanvasElement | null> {
  if (typeof document === "undefined" || sizeX <= 0 || sizeY <= 0) return null;

  const [sprites, treeAtlas] = await Promise.all([
    loadResourceSprites(),
    relicsOnly ? Promise.resolve(null) : loadTreeAtlas(),
  ]);
  if (!sprites || isCancelled?.()) return null;

  const variants = relicsOnly
    ? { forage: new Map<string, ResourceKey>(), trees: new Map<string, string>() }
    : buildVariantMaps(replay);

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

  type DrawItem = {
    isTree: boolean;
    resourceKey?: ResourceKey;
    species?: string;
    variantSeed: number;
    sx: number;
    sy: number;
    depth: number;
    scale: number;
  };

  const items: DrawItem[] = [];
  const treeTileWidth = X1_TILE_WIDTH * (treeAtlas?.scale ?? 0.75);

  for (const [coord, type] of Object.entries(mapResources)) {
    const isRelic = type === "relic";
    if (relicsOnly !== isRelic) continue;
    const [xs, ys] = coord.split(",");
    const x = Number(xs);
    const y = Number(ys);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    const pos = toOffscreen(x + 0.5, y + 0.5);
    const seed = hashCoord(x, y);

    if (type === "relic" || type === "gold" || type === "stone" || type === "forage") {
      let resourceKey: ResourceKey = type;
      let spriteScale = effScale / X1_TILE_WIDTH;
      if (type === "relic") spriteScale *= 1.35;
      else if (type === "gold" || type === "stone") spriteScale *= 1.1;
      else {
        resourceKey = variants.forage.get(coord) ?? "forage";
        spriteScale *= 1.05;
      }

      items.push({
        isTree: false,
        resourceKey,
        variantSeed: seed,
        sx: pos.x,
        sy: pos.y,
        depth: pos.y,
        scale: spriteScale,
      });
    } else {
      const tile =
        tiles && x >= 0 && y >= 0 && x < sizeX && y < sizeY
          ? tiles[y * sizeX + x]
          : undefined;
      const species = variants.trees.get(coord) ?? fallbackTreeSpecies(x, y, tile?.terrain_type);
      items.push({
        isTree: true,
        species,
        variantSeed: seed,
        sx: pos.x,
        sy: pos.y,
        depth: pos.y,
        scale: (effScale / treeTileWidth) * 0.92,
      });
    }
  }

  items.sort((a, b) => a.depth - b.depth);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Depth-sorted sprites
  for (const item of items) {
    if (item.isTree && treeAtlas && item.species) {
      const group = treeAtlas.groups[item.species] ?? treeAtlas.groups.tree_oak;
      if (!group || group.length === 0) continue;
      const frameIdx = group[item.variantSeed % group.length];
      const fr = treeAtlas.frames[frameIdx];
      if (!fr) continue;
      const dw = fr.w * item.scale;
      const dh = fr.h * item.scale;
      const dx = item.sx - fr.anchorX * item.scale;
      const dy = item.sy - fr.anchorY * item.scale;
      ctx.drawImage(treeAtlas.img, fr.x, fr.y, fr.w, fr.h, dx, dy, dw, dh);
    } else if (item.resourceKey) {
      const sp = sprites[item.resourceKey];
      const dw = sp.w * item.scale;
      const dh = sp.h * item.scale;
      const dx = item.sx - sp.anchorX * item.scale;
      const dy = item.sy - sp.anchorY * item.scale;
      ctx.drawImage(sp.img, dx, dy, dw, dh);
    }
  }

  return canvas;
}
