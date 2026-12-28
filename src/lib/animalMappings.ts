export type AnimalGroup = "herdable" | "huntable" | "predator" | "fish" | "other";

export interface AnimalInfo {
  key: string;
  group: AnimalGroup;
}

export const ANIMAL_CLASSIC_COLORS: Record<AnimalGroup, string> = {
  herdable: "#f5f5dc", // cream
  huntable: "#d9822b", // warm amber
  predator: "#c83232", // crimson
  fish: "#67e8f9",     // bright aqua
  other: "#a8a29e",    // warm gray (non-food ambient/pack animals)
};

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
  1896: { key: "herd_argali", group: "herdable" },
  1963: { key: "herd_llama_white", group: "herdable" },
  2083: { key: "herd_chicken_brown", group: "herdable" }, // Chicken A (brown)
  2085: { key: "herd_chicken_white", group: "herdable" }, // Chicken B (white)
  2087: { key: "herd_chicken_black", group: "herdable" }, // Chicken C (black)
  2381: { key: "herd_goat", group: "herdable" },
  2590: { key: "herd_capybara", group: "herdable" },

  // Other (non-herdable horses & donkeys)
  814: { key: "herd_horse", group: "other" },
  835: { key: "herd_horse", group: "other" },
  846: { key: "herd_donkey", group: "other" },
  1356: { key: "herd_horse", group: "other" },
  1602: { key: "herd_horse", group: "other" },
  1604: { key: "herd_horse", group: "other" },
  1606: { key: "herd_horse", group: "other" },
  1869: { key: "herd_horse", group: "other" },
  2092: { key: "herd_horse", group: "other" },
  2093: { key: "herd_horse", group: "other" },
  2094: { key: "herd_horse", group: "other" },
  2095: { key: "herd_horse", group: "other" },

  // Huntables
  48: { key: "hunt_boar", group: "huntable" },
  810: { key: "hunt_boar", group: "huntable" },
  65: { key: "hunt_deer", group: "huntable" },
  822: { key: "hunt_javelina", group: "huntable" },
  936: { key: "hunt_elephant", group: "huntable" },
  1019: { key: "hunt_zebra", group: "huntable" },
  1026: { key: "hunt_ostrich", group: "huntable" },
  1139: { key: "hunt_rhino", group: "huntable" },
  1239: { key: "hunt_ibex", group: "huntable" },
  1301: { key: "hunt_elephant", group: "huntable" },
  1796: { key: "hunt_gazelle", group: "huntable" },
  1924: { key: "hunt_walrus", group: "huntable" },
  1955: { key: "hunt_fox_red", group: "huntable" },
  1958: { key: "hunt_fox_arctic", group: "huntable" },
  2084: { key: "hunt_chicken_brown", group: "huntable" }, // Wild Chicken A (brown)
  2086: { key: "hunt_chicken_white", group: "huntable" }, // Wild Chicken B (white)
  2088: { key: "hunt_chicken_black", group: "huntable" }, // Wild Chicken C (black)
  2098: { key: "hunt_hare_brown", group: "huntable" },
  2099: { key: "hunt_hare_grey", group: "huntable" },
  2100: { key: "hunt_hare_arctic", group: "huntable" },
  2340: { key: "hunt_mouflon", group: "huntable" },
  2537: { key: "hunt_peacock", group: "huntable" },
  2589: { key: "hunt_tapir", group: "huntable" },
  2591: { key: "hunt_guanaco", group: "huntable" },
  2597: { key: "hunt_rhea", group: "huntable" },
  2735: { key: "hunt_seal", group: "huntable" },
  2737: { key: "hunt_elk", group: "huntable" },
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
  2625: { key: "fish_whale", group: "fish" },
};

export function getAnimalInfo(typeId?: number): AnimalInfo | undefined {
  if (typeId === undefined) return undefined;
  return ANIMAL_INFO_BY_ID[typeId];
}

// Grid shadow / hover box size in tiles.
// All deep-water fish are 2×2 in AoE2:DE; only shore fish & box turtles are 1×1.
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
  return info.group === "fish" ? (FISH_BOX_SIZE[info.key] ?? 1) : 1;
}
