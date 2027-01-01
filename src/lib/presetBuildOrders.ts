import { type TimelineEvent, type TimelineEventCategory } from "./replayProcessor";

/**
 * Single step / action within an author-friendly raw build order.
 */
export interface RawPresetBuildOrderEvent {
  /**
   * Timestamp in seconds (e.g. 580) or "MM:SS" / "M:SS" string (e.g. "09:40", "2:15").
   */
  time: number | string;
  /**
   * Category of event matching the timeline filters and icons:
   * - "build": buildings (e.g. Barracks, Stable, Mill)
   * - "train": units (e.g. Villager, Scout Cavalry, Archer)
   * - "research": technologies / age upgrades (e.g. Loom, Feudal Age, Double-Bit Axe)
   * - "market": market buy / sell actions
   */
  category: TimelineEventCategory;
  /**
   * Display name shown in the timeline (e.g. "Barracks", "Double-Bit Axe", "Scout Cavalry").
   */
  label: string;
  /**
   * Optional quantity (default 1). For example, 2 for 2 Houses or 3 for 3 Scouts.
   */
  count?: number;
}

/**
 * Raw definition of a hard-coded preset build order for convenient authoring.
 */
export interface RawPresetBuildOrder {
  /** User-friendly name displayed in dropdown and header */
  name: string;
  /** Civilization or archetype description (e.g. "Generic", "FC into unique units") */
  description?: string;
  /**
   * Target Age reached timings in seconds (number) or "MM:SS" strings.
   * Renders the distinctive II, III, IV banners across the timeline.
   */
  ageTimings?: {
    Feudal?: number | string;
    Castle?: number | string;
    Imperial?: number | string;
  };
  /**
   * Ordered or unordered list of events with customizable timestamps.
   */
  events: RawPresetBuildOrderEvent[];
}

/**
 * Processed, ready-to-use preset build order consumed directly by TimelineTab.
 */
export interface PresetBuildOrder {
  /** Unique identifier (e.g. "preset-0") */
  id: string;
  /** User-friendly display name */
  name: string;
  /** Civilization or archetype description */
  description: string;
  /** Normalized age timings in numeric seconds */
  ageTimings: Record<string, number>;
  /** Sorted timeline events ready for rendering/consolidation */
  events: TimelineEvent[];
  /** Maximum timestamp across all events and age upgrades */
  maxTime: number;
}

/**
 * Converts timestamps like "09:40" or 580 into seconds as a number.
 */
function parseTimestamp(time: number | string): number {
  if (typeof time === "number") return time;
  if (!time) return 0;

  const parts = time.trim().split(":").map(Number);
  if (parts.some(isNaN)) return 0;

  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  } else if (parts.length === 1) {
    return parts[0];
  }
  return 0;
}

/**
 * Converts a raw build order into a fully processed PresetBuildOrder.
 */
function processPresetBuildOrder(raw: RawPresetBuildOrder, index: number): PresetBuildOrder {
  const id = `preset-${index}`;
  let maxTime = 0;

  // Process age timings
  const ageTimings: Record<string, number> = {};
  if (raw.ageTimings) {
    for (const [age, val] of Object.entries(raw.ageTimings)) {
      if (val !== undefined) {
        const timeSec = parseTimestamp(val);
        ageTimings[age] = timeSec;
        if (timeSec > maxTime) maxTime = timeSec;
      }
    }
  }

  // Process timeline events
  const events: TimelineEvent[] = raw.events
    .map((event, eventIdx) => {
      const timeInSeconds = parseTimestamp(event.time);
      if (timeInSeconds > maxTime) maxTime = timeInSeconds;
      const amount = event.count && event.count > 0 ? event.count : 1;

      return {
        id: `${id}-event-${eventIdx}`,
        time: timeInSeconds,
        type: event.label,
        category: event.category,
        raw: {
          label: event.label,
          amount,
          count: amount,
          isInitial: false,
        },
      };
    })
    .sort((a, b) => a.time - b.time);

  return {
    id,
    name: raw.name,
    description: raw.description || "Preset build order",
    ageTimings,
    events,
    maxTime,
  };
}

/* =========================================================================
 * RAW BUILD ORDER DEFINITIONS
 * Author new build orders here
 * ========================================================================= */

const RAW_PRESET_BUILD_ORDERS: RawPresetBuildOrder[] = [
  {
    name: "1-Stable Scouts (18 vils)",
    description: "Fast Feudal scout rush (Hera)",
    ageTimings: {
      Feudal: "8:50",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (sheep → wood)" },
      { time: "1:15", category: "train", label: "Villager (wood)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "1:45", category: "build", label: "Lumber Camp" },
      { time: "2:05", category: "train", label: "Villager (boar → wood)" },
      { time: "2:30", category: "train", label: "Villager (berries)" },
      { time: "2:55", category: "train", label: "Villager (hunt → wood)" },
      { time: "3:00", category: "build", label: "House" },
      { time: "3:00", category: "build", label: "Mill" },
      { time: "3:20", category: "train", label: "Villager (hunt → wood)" },
      { time: "3:45", category: "train", label: "Villager (hunt → berries)" },
      { time: "4:10", category: "train", label: "Villager (hunt → berries)" },
      { time: "4:35", category: "train", label: "Villager (hunt → berries)" },
      { time: "5:00", category: "train", label: "Villager (hunt → berries)" },
      { time: "5:25", category: "train", label: "Villager (wood)" },
      { time: "5:50", category: "train", label: "Villager (wood)" },
      { time: "6:15", category: "research", label: "Loom" },
      { time: "6:40", category: "research", label: "Feudal Age" },
      { time: "7:30", category: "build", label: "Barracks" },
      { time: "7:30", category: "build", label: "House" },
      { time: "8:55", category: "build", label: "Stable" },
      { time: "9:00", category: "research", label: "Double-Bit Axe" },
      { time: "9:00", category: "research", label: "Horse Collar" },
      { time: "9:35", category: "train", label: "Scout Cavalry", count: 3 },
    ],
  },
  {
    name: "Fast Chickens Dark Age (18 vils)",
    description: "Flexible Chicken Arabia opening (Hera)",
    ageTimings: {
      Feudal: "8:50",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (chickens)" },
      { time: "1:15", category: "train", label: "Villager (chickens)" },
      { time: "1:20", category: "build", label: "Mill" },
      { time: "1:40", category: "train", label: "Villager (chickens)" },
      { time: "2:05", category: "train", label: "Villager (sheep)" },
      { time: "2:30", category: "train", label: "Villager (boar)" },
      { time: "2:55", category: "train", label: "Villager (straggler trees → wood)" },
      { time: "3:20", category: "train", label: "Villager (straggler trees → wood)" },
      { time: "3:25", category: "build", label: "House" },
      { time: "3:45", category: "train", label: "Villager (straggler trees → wood)" },
      { time: "4:10", category: "train", label: "Villager (straggler trees → wood)" },
      { time: "4:35", category: "train", label: "Villager (boar)" },
      { time: "5:00", category: "train", label: "Villager (hunt)" },
      { time: "5:05", category: "build", label: "Lumber Camp" },
      { time: "5:25", category: "train", label: "Villager (hunt)" },
      { time: "5:50", category: "train", label: "Villager (hunt)" },
      { time: "6:15", category: "research", label: "Loom" },
      { time: "6:40", category: "research", label: "Feudal Age" },
    ],
  },
  {
    name: "Feudal Drush (18 vils)",
    description: "2-militia drush hitting on Feudal (Hera)",
    ageTimings: {
      Feudal: "8:50",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (sheep)" },
      { time: "1:15", category: "train", label: "Villager (wood)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "1:45", category: "build", label: "Lumber Camp" },
      { time: "2:05", category: "train", label: "Villager (wood)" },
      { time: "2:30", category: "train", label: "Villager (boar)" },
      { time: "2:55", category: "train", label: "Villager (hunt → wood)" },
      { time: "3:20", category: "train", label: "Villager (hunt → wood)" },
      { time: "3:25", category: "build", label: "House" },
      { time: "3:45", category: "train", label: "Villager (hunt → wood)" },
      { time: "4:10", category: "train", label: "Villager (hunt → wood)" },
      { time: "4:35", category: "train", label: "Villager (hunt → berries)" },
      { time: "5:00", category: "train", label: "Villager (hunt)" },
      { time: "5:25", category: "train", label: "Villager (hunt)" },
      { time: "5:30", category: "build", label: "Barracks" },
      { time: "5:30", category: "build", label: "House" },
      { time: "5:50", category: "train", label: "Villager (wood)" },
      { time: "6:15", category: "research", label: "Loom" },
      { time: "6:40", category: "research", label: "Feudal Age" },
      { time: "6:50", category: "train", label: "Militia", count: 2 },
      { time: "7:00", category: "build", label: "Mill" },
      { time: "9:00", category: "research", label: "Double-Bit Axe" },
    ],
  },
  {
    name: "Generic Modern MaA Rush (18 vils)",
    description: "3-man-at-arms rush into archers (Hera)",
    ageTimings: {
      Feudal: "8:50",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (sheep)" },
      { time: "1:15", category: "train", label: "Villager (wood)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "1:45", category: "build", label: "Lumber Camp" },
      { time: "1:45", category: "build", label: "House" },
      { time: "2:05", category: "train", label: "Villager (wood)" },
      { time: "2:30", category: "train", label: "Villager (boar)" },
      { time: "2:55", category: "train", label: "Villager (hunt → wood)" },
      { time: "3:20", category: "train", label: "Villager (hunt → wood)" },
      { time: "3:45", category: "train", label: "Villager (hunt → wood)" },
      { time: "4:10", category: "train", label: "Villager (hunt → wood)" },
      { time: "4:35", category: "train", label: "Villager (hunt → wood)" },
      { time: "5:00", category: "train", label: "Villager (hunt → gold)" },
      { time: "5:25", category: "train", label: "Villager (hunt → gold)" },
      { time: "5:30", category: "build", label: "Barracks" },
      { time: "5:30", category: "build", label: "House" },
      { time: "5:50", category: "train", label: "Villager (hunt → berries)" },
      { time: "6:15", category: "research", label: "Loom" },
      { time: "6:40", category: "research", label: "Feudal Age" },
      { time: "6:50", category: "build", label: "Mining Camp" },
      { time: "7:00", category: "train", label: "Militia", count: 3 },
      { time: "7:10", category: "build", label: "House" },
      { time: "7:10", category: "build", label: "Mill" },
      { time: "8:50", category: "train", label: "Villager (berries)" },
      { time: "9:00", category: "research", label: "Man-at-Arms" },
      { time: "9:00", category: "research", label: "Double-Bit Axe" },
      { time: "9:15", category: "train", label: "Villager (berries)" },
      { time: "9:40", category: "train", label: "Villager (berries)" },
      { time: "10:00", category: "build", label: "Archery Range" },
      { time: "10:05", category: "train", label: "Villager (berries)" },
      { time: "10:30", category: "train", label: "Villager (berries)" },
      { time: "10:55", category: "train", label: "Villager (gold)" },
      { time: "11:20", category: "train", label: "Villager (gold)" },
      { time: "11:30", category: "build", label: "Blacksmith" },
      { time: "12:10", category: "research", label: "Fletching" },
    ],
  },
  {
    name: "1-Range Archers (19 vils)",
    description: "Fast Feudal 1-range archers (Hera)",
    ageTimings: {
      Feudal: "9:15",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep → wood)" },
      { time: "0:50", category: "train", label: "Villager (sheep → wood)" },
      { time: "1:15", category: "train", label: "Villager (wood)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "1:45", category: "build", label: "Lumber Camp" },
      { time: "2:05", category: "train", label: "Villager (wood)" },
      { time: "2:30", category: "train", label: "Villager (boar → wood)" },
      { time: "2:55", category: "train", label: "Villager (berries)" },
      { time: "3:20", category: "train", label: "Villager (hunt → wood)" },
      { time: "3:25", category: "build", label: "House" },
      { time: "3:25", category: "build", label: "Mill" },
      { time: "3:45", category: "train", label: "Villager (hunt → wood)" },
      { time: "4:10", category: "train", label: "Villager (hunt → straggler trees)" },
      { time: "4:35", category: "train", label: "Villager (hunt → straggler trees)" },
      { time: "5:00", category: "train", label: "Villager (hunt → gold)" },
      { time: "5:25", category: "train", label: "Villager (hunt → gold)" },
      { time: "5:50", category: "train", label: "Villager (wood)" },
      { time: "6:15", category: "train", label: "Villager (wood)" },
      { time: "6:40", category: "research", label: "Loom" },
      { time: "7:05", category: "research", label: "Feudal Age" },
      { time: "7:15", category: "build", label: "Lumber Camp" },
      { time: "7:55", category: "build", label: "House" },
      { time: "7:55", category: "build", label: "Barracks" },
      { time: "8:05", category: "build", label: "Mining Camp" },
      { time: "9:15", category: "train", label: "Villager (gold)" },
      { time: "9:20", category: "build", label: "Archery Range" },
      { time: "9:25", category: "research", label: "Double-Bit Axe" },
      { time: "9:40", category: "train", label: "Villager (gold)" },
      { time: "10:10", category: "train", label: "Archer", count: 3 },
      { time: "10:20", category: "build", label: "Blacksmith" },
      { time: "11:00", category: "research", label: "Fletching" },
    ],
  },
  {
    name: "Fishing Ship Build (19 vils + 3 ships)",
    description: "Hybrid/water opening with 3 fishing ships (Hera)",
    ageTimings: {
      Feudal: "9:15",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (sheep)" },
      { time: "1:15", category: "train", label: "Villager (wood)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "1:45", category: "build", label: "Lumber Camp" },
      { time: "2:05", category: "train", label: "Villager (wood)" },
      { time: "2:30", category: "train", label: "Villager (wood)" },
      { time: "2:55", category: "train", label: "Villager (wood)" },
      { time: "3:20", category: "train", label: "Villager (boar → wood)" },
      { time: "3:45", category: "train", label: "Villager (fish)" },
      { time: "4:10", category: "train", label: "Villager (hunt → wood)" },
      { time: "4:15", category: "build", label: "House" },
      { time: "4:15", category: "build", label: "Dock" },
      { time: "4:35", category: "train", label: "Villager (boar → wood)" },
      { time: "5:00", category: "train", label: "Villager (hunt → wood)" },
      { time: "5:25", category: "train", label: "Villager (hunt → wood)" },
      { time: "5:35", category: "train", label: "Fishing Ship", count: 3 },
      { time: "5:50", category: "train", label: "Villager (hunt → wood)" },
      { time: "6:00", category: "build", label: "House" },
      { time: "6:15", category: "train", label: "Villager (hunt → wood)" },
      { time: "6:40", category: "research", label: "Loom" },
      { time: "7:05", category: "research", label: "Feudal Age" },
      { time: "7:15", category: "build", label: "Lumber Camp" },
    ],
  },
  {
    name: "Phosphoru Rush (22+2 vils)",
    description: "FC into Castle and unique units (Red Phosphoru)",
    ageTimings: {
      Feudal: "10:30",
      Castle: "14:00",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (sheep)" },
      { time: "1:15", category: "train", label: "Villager (boar → berries)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "2:05", category: "train", label: "Villager (wood)" },
      { time: "2:10", category: "build", label: "Lumber Camp" },
      { time: "2:30", category: "train", label: "Villager (wood)" },
      { time: "2:35", category: "build", label: "House", count: 2 },
      { time: "2:55", category: "train", label: "Villager (wood)" },
      { time: "3:20", category: "train", label: "Villager (hunt → berries)" },
      { time: "3:45", category: "train", label: "Villager (hunt → berries)" },
      { time: "4:10", category: "train", label: "Villager (hunt → berries)" },
      { time: "4:35", category: "train", label: "Villager (hunt → stone)" },
      { time: "5:00", category: "train", label: "Villager (hunt → stone)" },
      { time: "5:25", category: "train", label: "Villager (berries)" },
      { time: "5:50", category: "train", label: "Villager (berries)" },
      { time: "5:55", category: "build", label: "Mill" },
      { time: "6:15", category: "train", label: "Villager (stone)" },
      { time: "6:40", category: "train", label: "Villager (stone)" },
      { time: "6:45", category: "build", label: "Mining Camp" },
      { time: "7:05", category: "train", label: "Villager (stone)" },
      { time: "7:30", category: "train", label: "Villager (stone)" },
      { time: "7:55", category: "research", label: "Loom" },
      { time: "8:20", category: "research", label: "Feudal Age" },
      { time: "10:30", category: "train", label: "Villager" },
      { time: "10:35", category: "build", label: "Market" },
      { time: "10:35", category: "build", label: "Blacksmith" },
      { time: "10:55", category: "train", label: "Villager" },
      { time: "11:20", category: "market", label: "Sell 100 Wood" },
      { time: "11:20", category: "market", label: "Sell 100 Stone" },
      { time: "11:20", category: "research", label: "Castle Age" },
      { time: "14:00", category: "build", label: "Castle" },
    ],
  },
  {
    name: "Fast Castle Boom (23+2 vils)",
    description: "FC into 3-TC boom (Hera)",
    ageTimings: {
      Feudal: "10:30",
      Castle: "14:00",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (sheep)" },
      { time: "1:15", category: "train", label: "Villager (wood)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "1:45", category: "build", label: "Lumber Camp" },
      { time: "2:05", category: "train", label: "Villager (wood)" },
      { time: "2:30", category: "train", label: "Villager (boar)" },
      { time: "2:55", category: "train", label: "Villager (berries)" },
      { time: "3:20", category: "train", label: "Villager (hunt)" },
      { time: "3:25", category: "build", label: "House" },
      { time: "3:25", category: "build", label: "Mill" },
      { time: "3:45", category: "train", label: "Villager (hunt)" },
      { time: "4:10", category: "train", label: "Villager (berries)" },
      { time: "4:35", category: "train", label: "Villager (berries)" },
      { time: "5:00", category: "train", label: "Villager (berries)" },
      { time: "5:25", category: "train", label: "Villager (berries)" },
      { time: "5:30", category: "build", label: "House" },
      { time: "5:50", category: "train", label: "Villager (wood)" },
      { time: "5:55", category: "build", label: "Farm", count: 4 },
      { time: "6:15", category: "train", label: "Villager (wood)" },
      { time: "6:40", category: "train", label: "Villager (wood)" },
      { time: "7:05", category: "train", label: "Villager (wood)" },
      { time: "7:30", category: "train", label: "Villager (gold)" },
      { time: "7:35", category: "build", label: "House" },
      { time: "7:55", category: "train", label: "Villager (gold)" },
      { time: "8:00", category: "build", label: "Mining Camp" },
      { time: "8:20", category: "research", label: "Feudal Age" },
      { time: "10:30", category: "train", label: "Villager (wood)" },
      { time: "10:35", category: "build", label: "Blacksmith" },
      { time: "10:35", category: "build", label: "Market" },
      { time: "10:55", category: "train", label: "Villager (wood)" },
      { time: "11:20", category: "research", label: "Castle Age" },
      { time: "11:30", category: "research", label: "Double-Bit Axe" },
      { time: "11:30", category: "research", label: "Horse Collar" },
      { time: "14:00", category: "build", label: "Town Center", count: 2 },
      { time: "14:10", category: "research", label: "Bow Saw" },
    ],
  },
  {
    name: "Fast Castle into Unique Unit (25+2 vils)",
    description: "FC into Castle and unique units (Hera)",
    ageTimings: {
      Feudal: "11:20",
      Castle: "14:50",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (sheep)" },
      { time: "1:15", category: "train", label: "Villager (wood)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "1:45", category: "build", label: "Lumber Camp" },
      { time: "2:05", category: "train", label: "Villager (wood)" },
      { time: "2:30", category: "train", label: "Villager (boar → stone)" },
      { time: "2:55", category: "train", label: "Villager (berries)" },
      { time: "3:20", category: "train", label: "Villager (hunt → stone)" },
      { time: "3:25", category: "build", label: "House" },
      { time: "3:25", category: "build", label: "Mill" },
      { time: "3:45", category: "train", label: "Villager (hunt → stone)" },
      { time: "4:10", category: "train", label: "Villager (hunt → stone)" },
      { time: "4:35", category: "train", label: "Villager (berries)" },
      { time: "5:00", category: "train", label: "Villager (berries)" },
      { time: "5:25", category: "train", label: "Villager (berries)" },
      { time: "5:30", category: "build", label: "House" },
      { time: "5:50", category: "train", label: "Villager (berries)" },
      { time: "5:55", category: "build", label: "Farm", count: 3 },
      { time: "6:15", category: "train", label: "Villager (wood)" },
      { time: "6:40", category: "train", label: "Villager (wood)" },
      { time: "7:05", category: "train", label: "Villager (wood)" },
      { time: "7:30", category: "train", label: "Villager (wood)" },
      { time: "7:35", category: "build", label: "House" },
      { time: "7:55", category: "train", label: "Villager (wood)" },
      { time: "8:20", category: "train", label: "Villager (gold)" },
      { time: "8:45", category: "train", label: "Villager (gold)" },
      { time: "8:50", category: "build", label: "Mining Camp" },
      { time: "9:10", category: "research", label: "Feudal Age" },
      { time: "9:20", category: "build", label: "Mining Camp" },
      { time: "11:20", category: "train", label: "Villager (stone)" },
      { time: "11:25", category: "build", label: "Blacksmith" },
      { time: "11:25", category: "build", label: "Market" },
      { time: "11:45", category: "train", label: "Villager (stone)" },
      { time: "12:10", category: "research", label: "Castle Age" },
      { time: "12:20", category: "research", label: "Double-Bit Axe" },
      { time: "12:20", category: "research", label: "Horse Collar" },
      { time: "14:50", category: "build", label: "Castle" },
      { time: "15:00", category: "research", label: "Bow Saw" },
    ],
  },
  {
    name: "Fast Castle Relic Control (25+2 vils)",
    description: "FC into monks and light cav for relics (Hera)",
    ageTimings: {
      Feudal: "11:20",
      Castle: "14:50",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (sheep)" },
      { time: "1:15", category: "train", label: "Villager (wood)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "1:45", category: "build", label: "Lumber Camp" },
      { time: "2:05", category: "train", label: "Villager (wood)" },
      { time: "2:30", category: "train", label: "Villager (boar)" },
      { time: "2:55", category: "train", label: "Villager (berries)" },
      { time: "3:20", category: "train", label: "Villager (hunt)" },
      { time: "3:25", category: "build", label: "House" },
      { time: "3:25", category: "build", label: "Mill" },
      { time: "3:45", category: "train", label: "Villager (hunt)" },
      { time: "4:10", category: "train", label: "Villager (hunt)" },
      { time: "4:35", category: "train", label: "Villager (berries)" },
      { time: "5:00", category: "train", label: "Villager (berries)" },
      { time: "5:25", category: "train", label: "Villager (berries)" },
      { time: "5:30", category: "build", label: "House" },
      { time: "5:50", category: "train", label: "Villager (berries)" },
      { time: "5:55", category: "build", label: "Farm", count: 3 },
      { time: "6:15", category: "train", label: "Villager (wood)" },
      { time: "6:40", category: "train", label: "Villager (wood)" },
      { time: "7:05", category: "train", label: "Villager (wood)" },
      { time: "7:30", category: "train", label: "Villager (wood)" },
      { time: "7:35", category: "build", label: "House" },
      { time: "7:55", category: "train", label: "Villager (wood)" },
      { time: "8:20", category: "train", label: "Villager (gold)" },
      { time: "8:45", category: "train", label: "Villager (gold)" },
      { time: "8:50", category: "build", label: "Mining Camp" },
      { time: "9:10", category: "research", label: "Feudal Age" },
      { time: "10:20", category: "build", label: "Barracks" },
      { time: "11:20", category: "train", label: "Villager (wood)" },
      { time: "11:25", category: "build", label: "Stable" },
      { time: "11:25", category: "build", label: "Market" },
      { time: "11:45", category: "train", label: "Villager (wood)" },
      { time: "12:10", category: "research", label: "Castle Age" },
      { time: "12:20", category: "research", label: "Double-Bit Axe" },
      { time: "12:20", category: "research", label: "Horse Collar" },
      { time: "12:30", category: "train", label: "Scout Cavalry", count: 2 },
      { time: "14:50", category: "build", label: "Monastery" },
      { time: "15:00", category: "research", label: "Bow Saw" },
      { time: "15:10", category: "build", label: "Town Center" },
    ],
  },
  {
    name: "Beginner Knight Rush (25+4 vils)",
    description: "FC into 2-stable knights (Hera)",
    ageTimings: {
      Feudal: "11:45",
      Castle: "16:05",
    },
    events: [
      { time: "0:00", category: "train", label: "Villager (sheep)" },
      { time: "0:05", category: "build", label: "House", count: 2 },
      { time: "0:25", category: "train", label: "Villager (sheep)" },
      { time: "0:50", category: "train", label: "Villager (sheep)" },
      { time: "1:15", category: "train", label: "Villager (wood)" },
      { time: "1:40", category: "train", label: "Villager (wood)" },
      { time: "1:45", category: "build", label: "Lumber Camp" },
      { time: "2:05", category: "train", label: "Villager (wood)" },
      { time: "2:30", category: "train", label: "Villager (boar)" },
      { time: "2:55", category: "train", label: "Villager (berries)" },
      { time: "3:20", category: "train", label: "Villager (hunt)" },
      { time: "3:25", category: "build", label: "House", count: 2 },
      { time: "3:25", category: "build", label: "Mill" },
      { time: "3:45", category: "train", label: "Villager (boar)" },
      { time: "4:10", category: "train", label: "Villager (berries)" },
      { time: "4:35", category: "train", label: "Villager (berries)" },
      { time: "5:00", category: "train", label: "Villager (berries)" },
      { time: "5:25", category: "train", label: "Villager (berries)" },
      { time: "5:50", category: "train", label: "Villager (wood)" },
      { time: "6:15", category: "train", label: "Villager (wood)" },
      { time: "6:40", category: "train", label: "Villager (wood)" },
      { time: "7:05", category: "train", label: "Villager (wood)" },
      { time: "7:30", category: "train", label: "Villager (wood)" },
      { time: "7:35", category: "build", label: "House" },
      { time: "7:55", category: "train", label: "Villager (gold)" },
      { time: "8:20", category: "train", label: "Villager (gold)" },
      { time: "8:25", category: "build", label: "Mining Camp" },
      { time: "8:45", category: "train", label: "Villager (gold)" },
      { time: "9:10", category: "research", label: "Loom" },
      { time: "9:35", category: "research", label: "Feudal Age" },
      { time: "10:25", category: "build", label: "Barracks" },
      { time: "10:25", category: "build", label: "House" },
      { time: "11:45", category: "train", label: "Villager (gold)" },
      { time: "11:50", category: "build", label: "Stable" },
      { time: "11:50", category: "build", label: "Market" },
      { time: "12:10", category: "train", label: "Villager (gold)" },
      { time: "12:35", category: "train", label: "Villager (gold)" },
      { time: "13:00", category: "train", label: "Villager (gold)" },
      { time: "13:25", category: "research", label: "Castle Age" },
      { time: "13:35", category: "research", label: "Double-Bit Axe" },
      { time: "13:35", category: "research", label: "Horse Collar" },
      { time: "14:30", category: "build", label: "Stable" },
      { time: "16:05", category: "train", label: "Knight", count: 2 },
      { time: "16:15", category: "research", label: "Bow Saw" },
    ],
  },
];

/* =========================================================================
 * PROCESSED EXPORTS
 * Fully normalized and ready for immediate timeline consumption.
 * ========================================================================= */

export const PRESET_BUILD_ORDERS: PresetBuildOrder[] = RAW_PRESET_BUILD_ORDERS.map(processPresetBuildOrder);

const PRESET_MAP = new Map<string, PresetBuildOrder>(
  PRESET_BUILD_ORDERS.map((preset) => [preset.id, preset])
);

/**
 * Finds a pre-processed preset build order by ID (e.g. "preset-0").
 */
export function findPresetById(id: string): PresetBuildOrder | undefined {
  return PRESET_MAP.get(id);
}
