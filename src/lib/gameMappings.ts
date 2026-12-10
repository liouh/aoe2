// Based on https://github.com/happyleavesaoc/aoc-mgz/blob/master/mgz/enums.py

import { reportUnknownId } from "./analytics";

export const GAME_TYPES: Record<number, string> = {
  0: "Random Map",
  1: "Regicide",
  2: "Death Match",
  3: "Scenario",
  4: "Campaign",
  5: "King of the Hill",
  6: "Wonder Race",
  7: "Defend the Wonder",
  8: "Turbo Random Map",
  10: "Capture the Relic",
  11: "Sudden Death",
  12: "Battle Royale",
  13: "Empire Wars",
  15: "Co-op Campaign",
};

export const getGameTypeName = (id?: number) => {
  if (id === undefined) return undefined;
  const name = GAME_TYPES[id];
  if (!name) reportUnknownId("game_type", id);
  return name;
};

export const VICTORY_TYPES: Record<number, string> = {
  0: "Standard",
  1: "Conquest",
  7: "Time Limit",
  8: "Score",
  9: "Standard",
  11: "Last Man Standing",
};

export const getVictoryTypeName = (id?: number) => {
  if (id === undefined) return undefined;
  const name = VICTORY_TYPES[id];
  if (!name) reportUnknownId("victory_type", id);
  return name;
};

export const STARTING_RESOURCES: Record<number, string> = {
  0: "Standard",
  1: "Low",
  2: "Medium",
  3: "High",
  4: "Ultra High",
  5: "Infinite",
  6: "Random",
};

export const getStartingResourcesName = (id?: number) => {
  if (id === undefined) return undefined;
  const name = STARTING_RESOURCES[id];
  if (!name) {
    reportUnknownId("starting_resources", id);
    return `Resources ${id}`;
  }
  return name;
};

export const AGES: Record<number, string> = {
  2: "Dark Age",
  3: "Feudal Age",
  4: "Castle Age",
  5: "Imperial Age",
  6: "Post-Imperial Age",
};

export const getAgeName = (id?: number, type: "starting" | "ending" = "starting", gameTypeId?: number) => {
  if (id === undefined) return undefined;
  if (id === 0) {
    if (gameTypeId === 2 || gameTypeId === 7 || gameTypeId === 12) return "Post-Imperial Age";
    if (type === "ending") return "Imperial Age";
    if (gameTypeId === 10 || gameTypeId === 13) return "Feudal Age";
    return "Dark Age";
  }
  const name = AGES[id];
  if (!name) {
    reportUnknownId("age", id);
    return `Age ${id}`;
  }
  return name;
};

// Game modes that support ranked matchmaking in AoE2 DE (Random Map, Death Match, Empire Wars)
export const RANKABLE_GAME_TYPES = new Set<number>([0, 2, 13]);

export const canBeRanked = (gameTypeId?: number) => gameTypeId !== undefined && RANKABLE_GAME_TYPES.has(gameTypeId);

export const getGameSpeedName = (speed?: number): string | undefined => {
  if (speed === undefined) return undefined;
  if (Math.abs(speed - 1.0) < 0.05) return "Slow (1.0x)";
  if (Math.abs(speed - 1.5) < 0.05) return "Casual (1.5x)";
  if (Math.abs(speed - 1.7) < 0.05) return "Normal (1.7x)";
  if (Math.abs(speed - 2.0) < 0.05) return "Fast (2.0x)";
  return `${speed.toFixed(2)}x`;
};

export const MAP_SIZES: Record<number, string> = {
  // Map dimensions
  120: "Tiny (2 player)",
  144: "Small (3 player)",
  168: "Medium (4 player)",
  200: "Normal (6 player)",
  220: "Large (8 player)",
  240: "Giant",
  255: "Maximum",
  480: "Ludicrous",
};

export const getMapSizeName = (id?: number) => {
  if (id === undefined) return undefined;
  const name = MAP_SIZES[id];
  if (!name) reportUnknownId("map_size", id);
  return name;
};

// Need a better mapping for map names

export const MAP_TYPES: Record<number, string> = {
  0: "Custom Scenario",
  [-3]: "Campaign",
  [-2]: "Custom Scenario",
  [-1]: "Custom Map",
  4294967293: "Campaign",
  4294967294: "Custom Scenario",
  4294967295: "Custom Map",
  1: "Unassigned",
  2: "Unassigned",
  3: "Unassigned",
  4: "Unassigned",
  5: "Unassigned",
  6: "Unassigned",
  7: "Unassigned",
  8: "Unassigned",
  9: "Arabia",
  10: "Archipelago",
  11: "Baltic",
  12: "Black Forest",
  13: "Coastal",
  14: "Continental",
  15: "Crater Lake",
  16: "Fortress",
  17: "Gold Rush",
  18: "Highland",
  19: "Islands",
  20: "Mediterranean",
  21: "Migration",
  22: "Rivers",
  23: "Team Islands",
  24: "Full Random",
  25: "Scandinavia",
  26: "Mongolia",
  27: "Yucatan",
  28: "Salt Marsh",
  29: "Arena",
  30: "King of the Hill",
  31: "Oasis",
  32: "Ghost Lake",
  33: "Nomad",
  34: "Canals",
  35: "Capricious",
  36: "Dingos",
  37: "Graveyards",
  38: "Metropolis",
  39: "Moats",
  40: "Paradise Island",
  41: "Pilgrims",
  42: "Prairie",
  43: "Seasons",
  44: "Sherwood Forest",
  45: "Unassigned",
  46: "Shipwreck",
  47: "Team Glaciers",
  48: "Unassigned",
  49: "Iberia",
  50: "Britain",
  51: "Mideast",
  52: "Texas",
  53: "Italy",
  54: "Central America",
  55: "France",
  56: "Norse Lands",
  57: "Sea of Japan (East Sea)",
  58: "Byzantium",
  59: "Custom Map",
  60: "Random Land Map",
  61: "Unassigned",
  62: "Random Real World Map",
  63: "Blind Random",
  64: "Unassigned",
  65: "Random Special Map",
  66: "Random Special Map",
  67: "Acropolis",
  68: "Budapest",
  69: "Cenotes",
  70: "City of Lakes",
  71: "Golden Pit",
  72: "Hideout",
  73: "Hill Fort",
  74: "Lombardia",
  75: "Steppe",
  76: "Valley",
  77: "MegaRandom",
  78: "Hamburger",
  79: "CtR Random",
  80: "CtR Monsoon",
  81: "CtR Pyramid Descent",
  82: "CtR Spiral",
  83: "Kilimanjaro",
  84: "Mountain Pass",
  85: "Nile Delta",
  86: "Serengeti",
  87: "Socotra",
  88: "Amazon",
  89: "China",
  90: "Horn of Africa",
  91: "India",
  92: "Madagascar",
  93: "West Africa",
  94: "Bohemia",
  95: "Earth",
  96: "Canyons",
  97: "Enemy Archipelago",
  98: "Enemy Islands",
  99: "Far Out",
  100: "Front Line",
  101: "Inner Circle",
  102: "Motherland",
  103: "Open Plains",
  104: "Ring of Water",
  105: "Snakepit",
  106: "The Eye",
  107: "Australia",
  108: "Indochina",
  109: "Indonesia",
  110: "Strait of Malacca",
  111: "Philippines",
  112: "Bog Islands",
  113: "Mangrove Jungle",
  114: "Pacific Islands",
  115: "Sandbank",
  116: "Water Nomad",
  117: "Jungle Islands",
  118: "Holy Line",
  119: "Border Stones",
  120: "Yin Yang",
  121: "Jungle Lanes",
  122: "Alpine Lakes",
  123: "Bogland",
  124: "Mountain Ridge",
  125: "Ravines",
  126: "Wolf Hill",
  127: "Swirling River",
  128: "Twin Forests",
  129: "Journey South",
  130: "Snake Forest",
  131: "Sprawling Streams",
  132: "Antarctica",
  133: "Aral Sea",
  134: "Black Sea",
  135: "Caucasus",
  136: "Siberia",
  137: "Custom Map Pool",
  138: "Unassigned",
  139: "Golden Swamp",
  140: "Four Lakes",
  141: "Land Nomad",
  142: "Battle on Ice",
  143: "El Dorado",
  144: "Fall of Axum",
  145: "Fall of Rome",
  146: "Majapahit Empire",
  147: "Amazon Tunnel",
  148: "Coastal Forest",
  149: "African Clearing",
  150: "Atacama",
  151: "Seize the Mountain",
  152: "Crater",
  153: "Crossroads",
  154: "Michi",
  155: "Team Moats",
  156: "Volcanic Island",
  157: "Acclivity",
  158: "Eruption",
  159: "Frigid Lake",
  160: "Greenland",
  161: "Lowland",
  162: "Marketplace",
  163: "Meadow",
  164: "Mountain Range",
  165: "Northern Isles",
  166: "Ring Fortress",
  167: "Runestones",
  168: "Aftermath",
  169: "Enclosed",
  170: "Haboob",
  171: "Kawasan",
  172: "Land Madness",
  173: "Sacred Springs",
  174: "Wade",
  175: "Morass",
  176: "Shoals",
  177: "Cliffbound",
  178: "Isthmus",
  179: "Dunesprings",
  180: "Golden Stream",
  181: "Mountain Dunes",
  182: "River Divide",
  183: "Sandrift",
  184: "Shrubland",
  185: "The Passage",
  186: "Hollow Woodlands",
  187: "Karsts",
  188: "Glade",
  189: "Fortified Clearing",
  190: "QS Arabia",
  191: "QS Fortified Clearing",
  192: "QS Glade",
  193: "QS Nomad",
  194: "QS Runestones",
  195: "QS Arena",
  196: "QS Black Forest",
  197: "Great Wall",
  198: "Border Dispute",
  199: "Graupel",
  200: "Stranded",
  201: "Sardis",
  202: "Aquarena",
  203: "Forest Breach",
  204: "Chaos Pit",
  205: "Mired",
  206: "Murkwood",
  207: "Crownwood",
  208: "Dorothea Quarry",
  209: "Glacis",
  210: "Hengehold",
  211: "Loch Ness",
  212: "Rampart",
  213: "Stonefront",
  214: "Thames",
  215: "Vulpine",
  216: "Arabian Desert",
};

export const getMapName = (id?: number) => {
  if (id === undefined) return undefined;
  const name = MAP_TYPES[id];
  if (!name) reportUnknownId("map", id);
  return name;
};

export const CHEAT_ID_TO_NAME: Record<number, string> = {
  // All confirmed via marker-tagged replay parsing (v101.103.54800.0)
  100: "natural wonders",
  101: "lumberjack",
  102: "cheese steak jimmy's",
  103: "robin hood",
  104: "rock on",
  105: "black death",
  106: "torpedo1",
  107: "torpedo2",
  108: "torpedo3",
  109: "torpedo4",
  110: "torpedo5",
  111: "torpedo6",
  112: "torpedo7",
  113: "torpedo8",
  114: "i r winner",
  115: "wimpywimpywimpy",
  116: "resign",
  117: "marco",
  118: "polo",
  119: "aegis",
  120: "how do you turn this on",
  121: "i love the monkey head",
  122: "to smithereens",
  123: "furious the monkey boy",
  124: "woof woof",
  125: "i don't exist",
  126: "alpaca simulator",
  127: "catzor",
  128: "photon man",
  129: "tech tech one two free",
  130: "going above and beyond",
  // 131: unknown
  132: "put on your capes",
};

export const getCheatName = (cheatId: number): string => {
  const name = CHEAT_ID_TO_NAME[cheatId];
  if (!name) {
    reportUnknownId("cheat", cheatId);
    return `unknown cheat (${cheatId})`;
  }
  return name;
};

