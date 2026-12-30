export type AnimalGroup = "herdable" | "lurable" | "pushable" | "huntable" | "predator" | "fish" | "gold" | "decorative";

export interface AnimalInfo {
  key: string;
  group: AnimalGroup;
}

export const ANIMAL_CLASSIC_COLORS: Record<AnimalGroup, string> = {
  herdable: "#ffffff", // white
  lurable: "#713600",  // obstacle brown
  pushable: "#34d399", // forage green
  huntable: "#34d399", // forage green (non-pushable small huntables)
  predator: "#b91c1c", // deep red
  fish: "#67e8f9",     // bright aqua
  gold: "#ffd700",     // gold (whales, red foxes, arctic foxes)
  decorative: "#78716c", // muted stone
};

export function isAquaticAnimal(info: { key: string; group: AnimalGroup }): boolean {
  return info.group === "fish" || info.key === "fish_whale";
}

// Explicit object_type_id mapping for interactable AoE2:DE animals & fish.
// Excludes birds, ambient eye candy, military units, and hero animals.
export const ANIMAL_INFO_BY_ID: Record<number, AnimalInfo> = {
  // Herdables
  305: { key: "herd_llama", group: "herdable" },
  594: { key: "herd_sheep", group: "herdable" },
  705: { key: "herd_cow_bw", group: "herdable" },
  833: { key: "herd_turkey", group: "herdable" },
  1060: { key: "herd_goat", group: "herdable" },
  1142: { key: "herd_buffalo", group: "herdable" },
  1243: { key: "herd_goose", group: "herdable" },
  1245: { key: "herd_pig", group: "herdable" },
  1596: { key: "herd_cow_black", group: "herdable" },
  1598: { key: "herd_cow_brownw", group: "herdable" },
  1600: { key: "herd_cow_brown", group: "herdable" },
  1963: { key: "herd_llama_white", group: "herdable" },
  2083: { key: "herd_chicken_brown", group: "herdable" }, // Chicken A (brown)
  2085: { key: "herd_chicken_white", group: "herdable" }, // Chicken B (white)
  2087: { key: "herd_chicken_black", group: "herdable" }, // Chicken C (black)
  2381: { key: "herd_goat", group: "herdable" },
  2590: { key: "herd_capybara", group: "herdable" },

  // Lurable hunt (aggressive huntables that fight back)
  48: { key: "hunt_boar", group: "lurable" },
  810: { key: "hunt_boar", group: "lurable" },
  822: { key: "hunt_javelina", group: "lurable" },
  936: { key: "hunt_elephant", group: "lurable" },
  1139: { key: "hunt_rhino", group: "lurable" },
  1301: { key: "hunt_elephant", group: "lurable" },
  1924: { key: "hunt_walrus", group: "lurable" },
  2589: { key: "hunt_tapir", group: "lurable" },
  2737: { key: "hunt_elk", group: "lurable" },

  // Pushable hunt (passive huntables that flee)
  65: { key: "hunt_deer", group: "pushable" },
  1896: { key: "herd_argali", group: "pushable" },
  1019: { key: "hunt_zebra", group: "pushable" },
  1026: { key: "hunt_ostrich", group: "pushable" },
  1239: { key: "hunt_ibex", group: "pushable" },
  1796: { key: "hunt_gazelle", group: "pushable" },
  1955: { key: "hunt_fox_red", group: "gold" },
  1958: { key: "hunt_fox_arctic", group: "gold" },
  2084: { key: "hunt_chicken_brown", group: "huntable" }, // Wild Chicken A (brown)
  2086: { key: "hunt_chicken_white", group: "huntable" }, // Wild Chicken B (white)
  2088: { key: "hunt_chicken_black", group: "huntable" }, // Wild Chicken C (black)
  2098: { key: "hunt_hare_brown", group: "huntable" },
  2099: { key: "hunt_hare_grey", group: "huntable" },
  2100: { key: "hunt_hare_arctic", group: "huntable" },
  2340: { key: "hunt_mouflon", group: "pushable" },
  2537: { key: "hunt_peacock", group: "huntable" },
  2591: { key: "hunt_guanaco", group: "pushable" },
  2597: { key: "hunt_rhea", group: "pushable" },
  2735: { key: "hunt_seal", group: "pushable" },
  2739: { key: "hunt_pheasant", group: "huntable" },

  // Predators
  89: { key: "pred_wolf", group: "predator" },
  126: { key: "pred_wolf", group: "predator" },
  202: { key: "pred_wolf", group: "predator" },
  700: { key: "pred_wolf", group: "predator" },
  707: { key: "pred_wolf", group: "predator" },
  486: { key: "pred_bear", group: "predator" },
  812: { key: "pred_jaguar", group: "predator" },
  1029: { key: "pred_lion", group: "predator" },
  1031: { key: "pred_crocodile", group: "predator" },
  1135: { key: "pred_komodo", group: "predator" },
  1137: { key: "pred_tiger", group: "predator" },
  2048: { key: "pred_tiger", group: "predator" },
  1241: { key: "pred_snowleopard", group: "predator" },
  1965: { key: "pred_wolf_arctic", group: "predator" },
  2089: { key: "pred_bear_black", group: "predator" },
  2090: { key: "pred_bear_polar", group: "predator" },
  2091: { key: "pred_arabian_wolf", group: "predator" },
  2592: { key: "pred_snake", group: "predator" },
  2594: { key: "pred_caiman", group: "predator" },
  2595: { key: "pred_panther", group: "predator" },
  2736: { key: "pred_lynx", group: "predator" },

  // Fish
  53: { key: "fish_perch", group: "fish" },
  61: { key: "fish_dolphin", group: "fish" },
  69: { key: "fish_shore", group: "fish" },
  450: { key: "fish_marlin", group: "fish" },
  451: { key: "fish_marlin", group: "fish" },
  452: { key: "fish_dolphin", group: "fish" },
  455: { key: "fish_dorado", group: "fish" },
  456: { key: "fish_salmon", group: "fish" },
  457: { key: "fish_tuna", group: "fish" },
  458: { key: "fish_snapper", group: "fish" },
  1141: { key: "fish_boxturtles", group: "fish" },
  2625: { key: "fish_whale", group: "gold" },

  // Decorative animals (excluding birds in the air)
  639: { key: "dec_penguin", group: "decorative" },
  814: { key: "dec_horse", group: "decorative" },
  835: { key: "dec_horse", group: "decorative" },
  846: { key: "dec_donkey", group: "decorative" },
  884: { key: "dec_camel", group: "decorative" },
  1247: { key: "dec_camel", group: "decorative" },
  1356: { key: "dec_horse_heavy", group: "decorative" },
  1602: { key: "dec_horse_grey_black", group: "decorative" },
  1604: { key: "dec_horse_grey_brown", group: "decorative" },
  1606: { key: "dec_horse_white_brown", group: "decorative" },
  1869: { key: "dec_horse", group: "decorative" },
  2092: { key: "dec_horse_heavy", group: "decorative" },
  2093: { key: "dec_horse_grey_black", group: "decorative" },
  2094: { key: "dec_horse_grey_brown", group: "decorative" },
  2095: { key: "dec_horse_white_brown", group: "decorative" },
  2096: { key: "dec_monkey", group: "decorative" },
  2097: { key: "dec_penguin", group: "decorative" },
  2615: { key: "dec_alpaca", group: "decorative" },
};

export function getAnimalInfo(typeId?: number): AnimalInfo | undefined {
  if (typeId === undefined) return undefined;
  return ANIMAL_INFO_BY_ID[typeId];
}

// Grid shadow / hover box size in tiles.
// All deep-water fish are 2×2 in AoE2:DE (whales are 3×3); shore fish & box turtles are 1×1.
const FISH_BOX_SIZE: Record<string, number> = {
  fish_dolphin: 2,
  fish_dorado: 2,
  fish_marlin: 2,
  fish_perch: 2,
  fish_salmon: 2,
  fish_snapper: 2,
  fish_tuna: 2,
  fish_whale: 3,
};

export function getAnimalBoxSize(info: AnimalInfo): number {
  return isAquaticAnimal(info) ? (FISH_BOX_SIZE[info.key] ?? 1) : 1;
}
