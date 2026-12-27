// Based on official AoE2 DE dataset (siegeengineers/aoc-reference-data)
// and AoE2ScenarioParser (datasets/terrains.py).
// Valid terrain IDs in DE range from 0 to 130.

import { reportUnknownId } from "./analytics";

export const TERRAIN_MINIMAP_COLORS: Record<number, string> = {
  0: "#00a900", // Grass 1
  1: "#305db6", // Water, Shallow
  2: "#f8c98a", // Beach
  3: "#f3aa5c", // Dirt 3
  4: "#5492b0", // Shallows
  5: "#00a900", // Underbrush
  6: "#f3aa5c", // Dirt 1
  7: "#8a8b57", // Farm 1
  8: "#8a8b57", // Farm 2 (Dead)
  9: "#00a900", // Grass 3
  10: "#257439", // Forest (Oak)
  11: "#f3aa5c", // Dirt 2
  12: "#00a900", // Grass 2
  13: "#257439", // Forest (Palm Desert)
  14: "#f8c98a", // Desert (Sand)
  15: "#305db6", // Water 2D Shoreless
  16: "#00a900", // Grass Other
  17: "#257439", // Forest (Jungle)
  18: "#257439", // Forest (Bamboo)
  19: "#257439", // Forest (Pine)
  20: "#257439", // Forest (Oak Bush)
  21: "#257439", // Forest (Pine Snow)
  22: "#004aa1", // Water, Deep
  23: "#004abb", // Water, Medium
  24: "#f3aa5c", // Road
  25: "#f3aa5c", // Road, Broken
  26: "#98c0f0", // Ice, Navigable
  27: "#f3aa5c", // Grass Foundation
  28: "#305db6", // Water 2D Bridge
  29: "#8a8b57", // Farm 0
  30: "#8a8b57", // Farm 33
  31: "#8a8b57", // Farm 67
  32: "#00a900", // Snow
  33: "#f3aa5c", // Obsolete Snow Dirt
  34: "#00a900", // Obsolete Snow Grass
  35: "#98c0f0", // Ice
  36: "#f3aa5c", // Snow Foundation
  37: "#98c0f0", // Beach, Ice
  38: "#f3aa5c", // Obsolete Road Snow
  39: "#f3aa5c", // Obsolete Road Fungus
  40: "#f3aa5c", // Rock 1
  41: "#f3aa5c", // Dirt Savannah
  42: "#f3aa5c", // Dirt 4
  43: "#f3aa5c", // Obsolete Road Desert
  44: "#00a900", // Obsolete Dirt Mud
  45: "#f8c98a", // Desert, Cracked
  46: "#f8c98a", // Desert, Quicksand
  47: "#1c1c1c", // Black
  48: "#257439", // Forest (Dragon Tree)
  49: "#257439", // Forest (Baobab)
  50: "#257439", // Forest (Acacia)
  51: "#f8c98a", // Beach (White Vegetation)
  52: "#f8c98a", // Beach (Vegetation)
  53: "#f8c98a", // Beach (White)
  54: "#5492b0", // Shallows (Mangrove)
  55: "#257439", // Forest (Mangrove)
  56: "#257439", // Forest (Rainforest)
  57: "#004aa1", // Water (Deep Ocean)
  58: "#0054b0", // Water (Azure)
  59: "#5492b0", // Shallows (Azure)
  60: "#00a900", // Grass (Jungle)
  61: "#f3aa5c", // Obsolete Road Jungle
  62: "#00a900", // Obsolete Underbrush Jungle
  63: "#8a8b57", // Rice Farm
  64: "#8a8b57", // Rice Farm (Dead)
  65: "#8a8b57", // Rice Farm 0
  66: "#8a8b57", // Rice Farm 33
  67: "#8a8b57", // Rice Farm 67
  68: "#00a900", // Reserved
  69: "#1c1c1c", // Corruption
  70: "#f8c98a", // Gravel Default
  71: "#00a900", // Underbrush (Leaves)
  72: "#00a900", // Underbrush (Snow)
  73: "#00a900", // Snow, Light
  74: "#00a900", // Snow, Strong
  75: "#f3aa5c", // Road (Fungus)
  76: "#f3aa5c", // Dirt Mud
  77: "#00a900", // Underbrush (Jungle)
  78: "#f3aa5c", // Road (Gravel)
  79: "#f8c98a", // Beach (Non-Navigable)
  80: "#f8c98a", // Beach (Non-Navigable Wet Sand)
  81: "#f8c98a", // Beach (Non-Navigable Wet Gravel)
  82: "#f8c98a", // Beach (Non-Navigable Wet Rock)
  83: "#00a900", // Grass (Jungle Rainforest)
  84: "#00a900", // Moddable Grass 1
  85: "#00a900", // Moddable Grass 2
  86: "#00a900", // Moddable Grass 3
  87: "#00a900", // Moddable Grass 4
  88: "#257439", // Forest (Mediterranean)
  89: "#257439", // Forest (Bush)
  90: "#5492b0", // Forest (Reeds Shallows)
  91: "#257439", // Forest (Reeds Beach)
  92: "#257439", // Forest (Reeds)
  93: "#5492b0", // Moddable Shallows 1
  94: "#5492b0", // Moddable Shallows 2
  95: "#305db6", // Water (Green)
  96: "#305db6", // Water (Brown)
  97: "#305db6", // Moddable Normal Water 1
  98: "#305db6", // Moddable Normal Water 2
  99: "#305db6", // Moddable Deep Water
  100: "#00a900", // Grass, Dry
  101: "#5492b0", // Swamp, Bogland
  102: "#f8c98a", // Gravel Desert
  103: "#f3aa5c", // Obsolete Road Gravel
  104: "#257439", // Forest (Autumn)
  105: "#257439", // Forest (Autumn Snow)
  106: "#257439", // Forest (Dead)
  107: "#f8c98a", // Beach, Wet
  108: "#f8c98a", // Beach, Wet Gravel
  109: "#f8c98a", // Beach, Wet Rock
  110: "#257439", // Forest (Birch)
  111: "#5492b0", // Swamp, Shallows
  112: "#257439", // Forest (Palm Grass)
  113: "#257439", // Forest (Lush Bamboo)
  114: "#305db6", // Water (Yellow Shallow)
  115: "#5492b0", // Shallows (Yellow)
  116: "#305db6", // Water (Yellow Deep)
  117: "#00a900", // Pasture
  118: "#8a8b57", // Pasture (Dead)
  119: "#00a900", // Pasture 0
  120: "#00a900", // Pasture 33
  121: "#00a900", // Pasture 67
  122: "#00a900", // Grass (Flowers 1)
  123: "#00a900", // Grass (Flowers 2)
  124: "#00a900", // Snow, Soft
  125: "#00a900", // Snow, Soft Light
  126: "#00a900", // Snow, Soft Strong
  127: "#98c0f0", // Ice, Soft
  128: "#257439", // Forest (Dry South American)
  129: "#1c1c1c", // Black (Walkable)
  130: "#305db6", // Water (Weeds)
  131: "#257439", // Forest (Spruce)
  132: "#257439", // Forest (Spruce Snow)
  133: "#257439", // Forest (Oak Green)
};

export const getTerrainColor = (id?: number): string => {
  if (id === undefined) return "#cbb892";
  const color = TERRAIN_MINIMAP_COLORS[id];
  if (!color) {
    reportUnknownId("terrain", id);
    return "#cbb892";
  }
  return color;
};

// Maps terrain ID (0..130+) to AoE2:DE texture base name under /terrain/<name>.png.
// BC7 pasture textures and uncompressed corruption fall back to matching farm/black textures.
export const TERRAIN_TEXTURE_NAMES: string[] = [
  "g_grs", "g_wtr", "g_bch", "g_ds3", "g_sha", "g_for", "g_des", "g_fm1", "g_fm2", "g_gr3",
  "g_for", "g_ds2", "g_gr2", "g_pal", "g_pal", "g_wtr", "g_grs", "g_for", "g_for", "g_for",
  "g_for", "g_snf", "g_wt2", "g_wt3", "g_rd1", "g_rd2", "g_ic2", "g_ds2", "g_wtr", "g_fc1",
  "g_fc2", "g_fc3", "g_sno", "o_snd", "o_sng", "g_ice", "g_snd", "g_ice_beach", "o_sr1", "o_sr2",
  "g_rck", "g_gr5", "g_ds4", "o_rd3", "o_gr4", "g_pal1", "g_qs", "g_bla", "g_des", "g_ds4",
  "g_gr5", "g_bc4", "g_bc2", "g_bc3", "g_sh3", "g_sh3", "g_fo2", "g_wt4", "g_wt5", "g_sh2",
  "g_gr6", "o_rd4", "o_fo2", "g_rm1", "g_rm2", "g_rc1", "g_rc2", "g_rc3", "g_r01", "g_bla",
  "g_gravel_default", "g_underbrush_leaves", "g_snf", "g_sno", "g_sno", "g_sr2", "g_gr4", "g_fo2", "g_rd5", "g_bch",
  "g_beach_wet", "g_gravel_wet", "g_rock_wet", "g_gr6", "o_mod", "o_mod", "o_mod", "o_mod", "g_for", "g_for",
  "g_sha", "g_beach_wet", "g_for", "o_mod", "o_mod", "g_wt_green", "g_wt_brown", "o_mod", "o_mod", "o_mod",
  "g_gr7", "g_qs2", "g_ds5", "o_rd5", "g_for", "g_snf", "g_snf", "g_beach_wet", "g_gravel_wet", "g_rock_wet",
  "g_for", "g_sh4", "g_gr2", "g_fo2", "g_wt_yellow", "g_sh5", "g_wt_yellow2", "g_fm1", "g_fm2", "g_fc1",
  "g_fc2", "g_fc3", "g_gr8", "g_gr9", "g_sn2", "g_sn2", "g_sn2", "g_ic3", "g_for", "g_bla",
  "g_wtr", "g_for", "g_snf", "g_for",
];

export const getTerrainTextureName = (id?: number): string => {
  if (id === undefined || id < 0 || id >= TERRAIN_TEXTURE_NAMES.length) return "g_grs";
  return TERRAIN_TEXTURE_NAMES[id] ?? "g_grs";
};

export const getTerrainWaterDepth = (textureName: string): number => {
  if (/^g_wt/.test(textureName)) return 1.0;
  if (/^g_sh/.test(textureName)) return 0.55;
  return 0;
};
