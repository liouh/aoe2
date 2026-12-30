"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type KingTrack, type MapResourceType, type MatchInfo, type TimelineEvent } from "@/lib/replayProcessor";
import { Select, type SelectOption } from "./Select";
import { Toggle } from "./Toggle";
import { getTerrainColor } from "@/lib/terrainMappings";
import { renderRealisticTerrain } from "@/lib/realisticTerrain";
import { REALISTIC_OBJECTS_TOP_PAD_TILES, renderRealisticObjects } from "@/lib/realisticScene";
import { ANIMAL_CLASSIC_COLORS, getAnimalBoxSize, getAnimalInfo, isAquaticAnimal } from "@/lib/animalMappings";
import {
  getBuildingFootprint,
  isFarmId,
  getBuildingName,
  getEntityName,
} from "@/lib/entityMappings";
import { getBuildingIcon } from "@/lib/buildingIcons";
import { DEBUG } from "@/lib/debug";

const LOADING_STEP_COUNT = 4;

const MINIMAP_ZOOM_FACTOR = 1.5;
const MINIMAP_MOUSE_ZOOM_FACTOR = 1.1;
const MINIMAP_ZOOM_MAX = 7;
const MINIMAP_ZOOM_MAX_MOBILE = 17;

const MINIMAP_ICON_SIZE_MIN_MOBILE = 16;
const MINIMAP_ICON_SIZE_MIN_DESKTOP = 24;
const MINIMAP_ICON_SCALE_FACTOR = 2.4;
const MINIMAP_LANDMARK_ICON_BORDER_WIDTH = 16;
const MINIMAP_LANDMARK_ICON_ANCHOR_Y = 0.8;
const MINIMAP_KING_ICON_SCALE = 0.85;

const MINIMAP_EMOJI_SCALE = 0.2;
const MINIMAP_EMOJI_ALPHA = 0.9;
const MINIMAP_EMOJI_FOOTPRINT_MIN_SIZE = 1.8;
const MINIMAP_EMOJI_ZOOM_THRESHOLD = 8;

const MINIMAP_BUILDING_ALPHA = 1;
const MINIMAP_BUILDING_OUTLINE_MIN_WIDTH = 1;
const MINIMAP_BUILDING_OUTLINE_SCALE = 0.1;
const MINIMAP_BUILDING_BORDER_OFFSET = 0.5;
const MINIMAP_BUILDING_HIGHLIGHT_PERCENT = 15;
const MINIMAP_BUILDING_SHADOW_PERCENT = -20;
const MINIMAP_BUILDING_FADE_IN_SECONDS = 30;
const MINIMAP_FARMS_ALPHA = 0.7;
const MINIMAP_FARMS_OUTLINE_WIDTH = 0.5;
const MINIMAP_FARMS_OUTLINE_ALPHA = 0.3;
const MINIMAP_BUILDING_HOVER_WIDTH = 3;

const MINIMAP_UNIT_ALPHA = 0.8;
const MINIMAP_UNIT_LINE_ALPHA = 0.2;
const MINIMAP_UNIT_RADIUS_MOBILE = 2;
const MINIMAP_UNIT_RADIUS_DESKTOP = 4;
const MINIMAP_UNIT_BORDER_WIDTH_MOBILE = 0.5;
const MINIMAP_UNIT_BORDER_WIDTH_DESKTOP = 1.5;
const MINIMAP_UNIT_FADE_SECONDS = 30;
const MINIMAP_ACTIVE_GATHERPOINT_FADE_SECONDS = 120;

const MINIMAP_FLARE_WIDTH = 2.5;
const MINIMAP_FLARE_OUTLINE_WIDTH = 5;
const MINIMAP_FLARE_SIZE = 6;
const MINIMAP_FLARE_FADE_SECONDS = 60;

const MINIMAP_TERRAIN_ELEVATION_STEP = 3;
const MINIMAP_TERRAIN_ELEVATION_TAPER = 0.7;
const MINIMAP_TERRAIN_ALPHA = 1;
const MINIMAP_TERRAIN_CONTOUR_WIDTH = 2.5;
const MINIMAP_TERRAIN_HIGHLIGHT_PERCENT = 15;
const MINIMAP_TERRAIN_SHADOW_PERCENT = -15;
const BASE_TERRAIN_SCALE = 48;

const MINIMAP_GRID_WIDTH = 0.5;
const MINIMAP_GRID_COLOR = "rgba(255, 255, 255, 0.15)";
const MINIMAP_DIAMOND_BG_COLOR = "#aaaaaa";

const MINIMAP_CLIFF_COLOR = "#713600";
const MINIMAP_CLIFF_HIGHLIGHT_PERCENT = 15;
const MINIMAP_CLIFF_SHADOW_PERCENT = -30;

const MINIMAP_RESOURCE_COLORS = {
  gold: "#ffd700",
  stone: "#91a1ad",
  forage: "#34d399",
  relic: "#ffffff",
  wood: "#195e2b",
} as const;
const MINIMAP_RESOURCE_HIGHLIGHT_PERCENT = 15;
const MINIMAP_RESOURCE_SHADOW_PERCENT = -30;

const DEFAULT_LAYERS = ["animals", "farms", "flares", "footprints", "gatherpoints", "icons", "kings", "landmark_icons", "moves", "relics", "resources", "terrain"];
// 0 means match the replay's actual game speed (e.g. 1.7x)
const PLAYBACK_SPEEDS = [0, 10, 30, 60, 120, 240] as const;

const VIEW_OPTIONS = [
  {
    id: "activity",
    label: "Activity view",
    realistic: false,
    layers: ["farms", "flares", "footprints", "gatherpoints", "kings", "landmark_icons", "moves"],
  },
  {
    id: "classic",
    label: "Classic view",
    realistic: false,
    layers: ["footprints", "icons", "kings", "relics", "resources", "terrain"],
  },
  {
    id: "default",
    label: "Default view",
    realistic: true,
    layers: DEFAULT_LAYERS,
  },
  {
    id: "map",
    label: "Map view",
    realistic: true,
    layers: ["animals", "relics", "resources", "terrain"],
  },
  {
    id: "zen",
    label: "Zen view",
    realistic: false,
    layers: ["farms", "footprints"],
  },
];

interface MinimapProps {
  replay: any;
  matchInfo: MatchInfo | null;
  events: TimelineEvent[];
  kingTracks?: KingTrack[];
  mapResources: Record<string, MapResourceType>;
  mapCliffs?: Record<string, boolean>;
  cliffFacets?: Record<number, number>;
  duration: number;
  selectedTime: number;
  setSelectedTime: (time: number | ((prev: number) => number)) => void;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean | ((prev: boolean) => boolean)) => void;
  playbackSpeed: number;
  setPlaybackSpeed: (speed: number) => void;
  gameSpeed: number;
  loading: boolean;
  loadingStep: number;
  error: string | null;
  players: any[];
  getPlayerColor: (playerId?: number) => string;
  getPlayerOutline: (playerId?: number) => string;
  formatClock: (seconds: number) => string;
  onOpenFile: (file: File) => void;
  onShowUrlInput: () => void;
  onCachedCanvasesReady: () => void | Promise<void>;
  theme?: "dark" | "light";
}

function shadeColor(hex: string, percent: number) {
  const num = parseInt(hex.replace("#", ""), 16);
  const factor = 1 + percent / 100;
  const R = Math.min(255, Math.max(0, Math.round(((num >> 16) & 0xff) * factor)));
  const G = Math.min(255, Math.max(0, Math.round(((num >> 8) & 0xff) * factor)));
  const B = Math.min(255, Math.max(0, Math.round((num & 0xff) * factor)));
  return "#" + ((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1);
}

/**
 * Calculates diminishing elevation shade percentage.
 * Higher step between 0 -> 1 and 1 -> 2, tapering off smoothly at higher elevations.
 * When elevation is 0, returns 0%.
 */
function getElevationShadePercent(elevation: number): number {
  if (elevation <= 0) return 0;
  if (MINIMAP_TERRAIN_ELEVATION_TAPER >= 1) {
    return elevation * MINIMAP_TERRAIN_ELEVATION_STEP;
  }
  const taper = Math.max(0.01, MINIMAP_TERRAIN_ELEVATION_TAPER);
  return (MINIMAP_TERRAIN_ELEVATION_STEP * (1 - Math.pow(taper, elevation))) / (1 - taper);
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

export function Minimap({
  replay,
  matchInfo,
  events,
  kingTracks = [],
  mapResources,
  mapCliffs,
  cliffFacets,
  duration,
  selectedTime,
  setSelectedTime,
  isPlaying,
  setIsPlaying,
  playbackSpeed,
  setPlaybackSpeed,
  gameSpeed,
  loading,
  loadingStep,
  error,
  players,
  getPlayerColor,
  getPlayerOutline,
  formatClock,
  onOpenFile,
  onShowUrlInput,
  onCachedCanvasesReady,
  theme = "dark",
}: MinimapProps) {
  const [minimapViewFilters, setMinimapViewFilters] = useState<string[]>(DEFAULT_LAYERS);
  const iconCheckReplayRef = useRef<any>(null);
  const checkedMissingBuildingIconsRef = useRef<Set<number>>(new Set());
  const [mapZoom, setMapZoom] = useState(1);
  const [mapPan, setMapPan] = useState({ x: 0, y: 0 });
  const [hoveredEntity, setHoveredEntity] = useState<{
    name: string;
    playerId?: number;
    type: "unit" | "building" | "animal";
    anchorKey?: string;
    color?: string;
    subtitle?: string;
  } | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const realisticTerrainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const realisticObjectsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const realisticObjectsKeyRef = useRef<string>("");
  const [realisticMode, setRealisticMode] = useState(true);
  const [smallTrees, setSmallTrees] = useState(false);
  const [playerFilter, setPlayerFilter] = useState<string[]>([]);
  const animalCanvasFilterRef = useRef<string>("all");
  const selectedPlayerIds = useMemo(
    () => (playerFilter.length === 0 ? null : playerFilter.map(Number)),
    [playerFilter]
  );
  const playerFilterKey = useMemo(
    () => (playerFilter.length === 0 ? "all" : [...playerFilter].sort().join(",")),
    [playerFilter]
  );
  const isVisiblePlayer = useCallback(
    (pid?: number) => selectedPlayerIds === null || pid === undefined || pid === 0 || selectedPlayerIds.includes(pid),
    [selectedPlayerIds]
  );
  const [realisticProgress, setRealisticProgress] = useState<number | null>(null);
  const [realisticLoaded, setRealisticLoaded] = useState(false);
  const [realisticTerrainVersion, setRealisticTerrainVersion] = useState(0);
  const obstacleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const resourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const relicCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const readyReplayRef = useRef<any>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const dragStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const iconCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const playButtonRef = useRef<HTMLButtonElement | null>(null);

  const mapZoomRef = useRef(mapZoom);
  const mapPanRef = useRef(mapPan);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    lastDistance: number;
    lastCenter: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    mapZoomRef.current = mapZoom;
  }, [mapZoom]);

  useEffect(() => {
    mapPanRef.current = mapPan;
  }, [mapPan]);

  const entityLookupRef = useRef<{
    tileToAnchor: Map<string, string>;
    buildings: Map<string, TimelineEvent>;
    kings: Array<{
      x: number;
      y: number;
      radius: number;
      playerId: number;
      label: string;
      anchorKey?: string;
    }>;
    isoScale: number;
    isoOriginX: number;
    isoOriginY: number;
    sizeX: number;
    sizeY: number;
  }>({
    tileToAnchor: new Map(),
    buildings: new Map(),
    kings: [],
    isoScale: 1,
    isoOriginX: 0,
    isoOriginY: 0,
    sizeX: 120,
    sizeY: 120,
  });

  const mapInfo = useMemo(() => (replay?.zheader ?? replay?.chapters?.[0]?.zheader)?.map_info ?? null, [replay]);

  const [isMobile, setIsMobile] = useState(false);
  const [resizeKey, setResizeKey] = useState(0);

  const hasKings = kingTracks.length > 0;

  const animalEntries = useMemo(() => {
    const zheader = replay?.zheader ?? replay?.chapters?.[0]?.zheader;
    const initMap = zheader?.initial;
    const initObjs =
      typeof initMap?.get === "function"
        ? initMap.get("initial_object_instances")
        : initMap?.initial_object_instances;
    if (!Array.isArray(initObjs)) return [];
    const list: Array<{
      x: number;
      y: number;
      startX: number;
      startY: number;
      size: number;
      centerX: number;
      centerY: number;
      name: string;
      color: string;
      group: string;
      playerId: number;
    }> = [];
    for (const obj of initObjs) {
      if (typeof obj?.x !== "number" || typeof obj?.y !== "number") continue;
      const info = getAnimalInfo(obj.object_type_id);
      if (!info) continue;
      const rawName = getEntityName(obj.object_type_id) ?? info.group;
      const groupLabel =
        info.group === "herdable" ? "Herdable animal"
          : info.group === "lurable" ? "Huntable animal (lure)"
            : info.group === "pushable" ? "Huntable animal (push)"
              : info.group === "huntable" ? "Huntable animal (small)"
                : info.group === "predator" ? "Predator animal"
                  : info.group === "fish" ? "Marine animal"
                    : info.group === "gold" ? "Gold source"
                      : "Decorative animal";
      const size = getAnimalBoxSize(info);
      const startX = size === 1 ? Math.floor(obj.x) : Math.floor(obj.x - size / 2);
      const startY = size === 1 ? Math.floor(obj.y) : Math.floor(obj.y - size / 2);
      list.push({
        x: obj.x,
        y: obj.y,
        startX,
        startY,
        size,
        centerX: startX + size / 2,
        centerY: startY + size / 2,
        name: rawName,
        color: obj.player_id > 0 ? getPlayerColor(obj.player_id) : ANIMAL_CLASSIC_COLORS[info.group],
        group: groupLabel,
        playerId: typeof obj.player_id === "number" ? obj.player_id : 0,
      });
    }
    return list;
  }, [replay, getPlayerColor]);

  const minimapViewOptions: SelectOption<string>[] = useMemo(() => {
    const opts: SelectOption<string>[] = [
      { id: "terrain", label: "Terrain" },
      { id: "resources", label: "Resources" },
      { id: "animals", label: "Animals" },
      { id: "relics", label: "Relics" },
    ];
    if (hasKings) {
      opts.push({ id: "kings", label: "Kings" });
    }
    opts.push(
      { id: "landmark_icons", label: "TC + castle markers" },
      { id: "footprints", label: "Buildings" },
      { id: "farms", label: "▸ Farms + fish traps" },
      { id: "icons", label: "▸ Building icons" },
      { id: "gatherpoints", label: "Gather points" },
      { id: "flares", label: "Flares" },
      { id: "moves", label: "Unit movements" },
    );
    return opts;
  }, [hasKings]);

  const currentViewId = useMemo(() => {
    const availableIds = new Set(minimapViewOptions.map(o => o.id));
    const activeFiltered = minimapViewFilters.filter(l => availableIds.has(l));
    const matched = VIEW_OPTIONS.find(p => {
      if (realisticMode !== p.realistic) return false;
      const viewFiltered = p.layers.filter(l => availableIds.has(l));
      return (
        viewFiltered.length === activeFiltered.length &&
        viewFiltered.every(layer => activeFiltered.includes(layer))
      );
    });
    return matched ? matched.id : "custom";
  }, [minimapViewFilters, minimapViewOptions, realisticMode]);

  const viewSelectOptions: SelectOption<string>[] = useMemo(() => {
    return VIEW_OPTIONS.map(p => ({
      id: p.id,
      label: p.label,
    }));
  }, []);

  const handleViewSelect = (id: string) => {
    const view = VIEW_OPTIONS.find(p => p.id === id);
    if (view) {
      setMinimapViewFilters(view.layers);
      setRealisticMode(view.realistic);
    }
  };

  const toggleFullscreen = (value?: boolean) => {
    const next = value ?? !isFullscreen;
    setIsFullscreen(next);
    setMapZoom(1);
    setMapPan({ x: 0, y: 0 });
    mapZoomRef.current = 1;
    mapPanRef.current = { x: 0, y: 0 };
    activePointersRef.current.clear();
    pinchStateRef.current = null;
  };

  const playerSelectOptions: SelectOption<string>[] = useMemo(() => {
    const opts: SelectOption<string>[] = [
      { id: "all", label: "All players", color: "#ffffff" },
    ];
    players.forEach((p, idx) => {
      opts.push({
        id: String(p.id),
        label: p.name,
        color: getPlayerColor(p.id),
        dividerAbove: idx === 0,
      });
    });
    return opts;
  }, [players, getPlayerColor]);

  const filters = useMemo(() => (
    <div className="flex flex-col items-start gap-2">
      <div className="flex items-center gap-2">
        <Select
          options={viewSelectOptions}
          selectedId={currentViewId}
          onSelect={(id) => handleViewSelect(id as string)}
          placeholder="Custom view"
          align="left"
          className="w-[120px]"
        />
        <Select
          options={minimapViewOptions}
          selectedId={minimapViewFilters}
          onSelect={(id) => {
            setMinimapViewFilters(prev => {
              const isAdding = !prev.includes(id as string);
              let next = isAdding ? [...prev, id as string] : prev.filter(f => f !== id);

              if (id === "footprints") {
                if (isAdding) {
                  if (!next.includes("farms")) next.push("farms");
                  if (!next.includes("icons")) next.push("icons");
                } else {
                  next = next.filter(f => f !== "farms" && f !== "icons");
                }
              } else if ((id === "farms" || id === "icons") && isAdding) {
                if (!next.includes("footprints")) next.push("footprints");
              }

              return next;
            });
          }}
          multi
          multiLabel="layers"
          placeholder="0 layers"
          align="left"
          className="w-[100px]"
        />
        {players.length > 0 && (
          <Select
            options={playerSelectOptions}
            selectedId={playerFilter.length === 0 ? ["all"] : playerFilter}
            onSelect={(id) => {
              const sid = String(id);
              if (sid === "all") {
                setPlayerFilter([]);
                return;
              }
              setPlayerFilter((prev) => {
                const next = prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid];
                return next.length === 0 || next.length >= players.length ? [] : next;
              });
            }}
            multi
            iconOnly
            align="left"
          />
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <Toggle
          label={realisticProgress !== null ? `Realistic map (${realisticProgress}% loaded)` : "Realistic map"}
          checked={realisticMode}
          onChange={setRealisticMode}
        />
        {realisticMode && realisticLoaded && minimapViewFilters.includes("resources") && (
          <Toggle
            label="Small trees"
            checked={smallTrees}
            onChange={setSmallTrees}
          />
        )}
      </div>
    </div>
  ), [minimapViewOptions, minimapViewFilters, viewSelectOptions, currentViewId, realisticMode, realisticProgress, realisticLoaded, smallTrees, players.length, playerSelectOptions, playerFilter]);

  const fullscreenButton = (extraClass = "") => (
    <button
      type="button"
      className={`flex h-9 w-9 items-center justify-center rounded-lg border border-[color:var(--btn-border)] bg-[color:var(--panel)]/90 text-[color:var(--foreground)] transition hover:bg-[color:var(--panel-strong)] select-none cursor-pointer backdrop-blur-md focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)] outline-none ${extraClass}`}
      onClick={(e) => {
        e.stopPropagation();
        toggleFullscreen();
      }}
      title={isFullscreen ? "Exit full screen" : "Full screen"}
    >
      {isFullscreen ? (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <line x1="3" y1="3" x2="13" y2="13" />
          <line x1="13" y1="3" x2="3" y2="13" />
        </svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 5.5V3a.5.5 0 0 1 .5-.5h2.5m5 0H13a.5.5 0 0 1 .5.5v2.5m0 5V13a.5.5 0 0 1-.5.5h-2.5m-5 0H3a.5.5 0 0 1-.5-.5v-2.5" />
        </svg>
      )}
    </button>
  );

  const showBuildingOutlines = minimapViewFilters.includes("footprints");
  const showBuildingIcons = minimapViewFilters.includes("icons");
  const showLandmarkIcons = minimapViewFilters.includes("landmark_icons");
  const showKings = hasKings && minimapViewFilters.includes("kings");
  const showFarms = minimapViewFilters.includes("farms");
  const showUnits = minimapViewFilters.includes("moves");
  const showGatherpoints = minimapViewFilters.includes("gatherpoints");
  const showResources = minimapViewFilters.includes("resources");
  const showRelics = minimapViewFilters.includes("relics");
  const showAnimals = minimapViewFilters.includes("animals");
  const showTerrain = minimapViewFilters.includes("terrain");
  const showObstacles = showTerrain;
  const showFlares = minimapViewFilters.includes("flares");
  const showBuildings = showBuildingOutlines || showBuildingIcons || showFarms || showLandmarkIcons;

  const updateHoveredEntity = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;
    const {
      tileToAnchor,
      buildings,
      kings,
      isoScale,
      isoOriginX,
      isoOriginY,
      sizeX,
    } = entityLookupRef.current;

    if (showKings && kings.length > 0) {
      let closestKing: (typeof kings)[number] | null = null;
      let closestDist = Infinity;
      for (const k of kings) {
        const d = Math.hypot(mouseX - k.x, mouseY - k.y);
        if (d <= k.radius && d < closestDist) {
          closestDist = d;
          closestKing = k;
        }
      }
      if (closestKing) {
        setHoveredEntity({
          name: closestKing.label,
          playerId: closestKing.playerId,
          type: "unit",
          anchorKey: closestKing.anchorKey,
        });
        setTooltipPos({ x: clientX, y: clientY });
        return;
      }
    }

    const relX = mouseX - isoOriginX;
    const relY = mouseY - isoOriginY;

    const rx = relX / isoScale + (2 * relY) / isoScale;
    const ry = (2 * relY) / isoScale - relX / isoScale;

    const gameY = rx;
    const gameX = sizeX - ry;

    const tx = Math.floor(gameX);
    const ty = Math.floor(gameY);
    const tileKey = `${tx},${ty}`;

    const anchorKey = tileToAnchor.get(tileKey);
    const building = anchorKey ? buildings.get(anchorKey) : null;
    const isVisibleBuilding = building && isVisiblePlayer(building.playerId) && (
      isFarmId(building.buildingTypeId) ? showFarms : showBuildingOutlines
    );
    if (isVisibleBuilding && building) {
      setHoveredEntity({
        name: getBuildingName(building.buildingTypeId),
        playerId: building.playerId,
        type: "building",
        anchorKey,
      });
      setTooltipPos({ x: clientX, y: clientY });
      return;
    }

    if (showAnimals && animalEntries.length > 0) {
      // Match the full shadow/outline tile box first, with a screen-space radius
      // fallback when zoomed far out so tiny dots remain easy to hover.
      const hitRadius = Math.max(0.5, 8 / isoScale);
      let closestBox: (typeof animalEntries)[number] | null = null;
      let closestBoxDist = Infinity;
      let closestRadius: (typeof animalEntries)[number] | null = null;
      let closestRadiusDist = hitRadius;
      for (const a of animalEntries) {
        if (!isVisiblePlayer(a.playerId)) continue;
        if (
          gameX >= a.startX &&
          gameX < a.startX + a.size &&
          gameY >= a.startY &&
          gameY < a.startY + a.size
        ) {
          const d = Math.hypot(gameX - a.centerX, gameY - a.centerY);
          if (d < closestBoxDist) {
            closestBoxDist = d;
            closestBox = a;
          }
          continue;
        }
        const d = Math.hypot(gameX - a.x, gameY - a.y);
        if (d < closestRadiusDist) {
          closestRadiusDist = d;
          closestRadius = a;
        }
      }
      const match = closestBox ?? closestRadius;
      if (match) {
        const ownerName = match.playerId > 0
          ? players.find((p) => p.id === match.playerId)?.name
          : undefined;
        setHoveredEntity({
          name: match.name,
          playerId: match.playerId,
          type: "animal",
          color: match.color,
          subtitle: ownerName ?? match.group,
        });
        setTooltipPos({ x: clientX, y: clientY });
        return;
      }
    }

    setHoveredEntity(null);
  }, [showFarms, showBuildingOutlines, showKings, showAnimals, animalEntries, players, isVisiblePlayer]);

  useEffect(() => {
    if (!hoveredEntity) return;
    const handleDocumentPointerDown = (e: PointerEvent) => {
      if (mapContainerRef.current && !mapContainerRef.current.contains(e.target as Node)) {
        setHoveredEntity(null);
      }
    };
    document.addEventListener("pointerdown", handleDocumentPointerDown);
    return () => {
      document.removeEventListener("pointerdown", handleDocumentPointerDown);
    };
  }, [hoveredEntity]);

  // Reset internal state when a new replay is loaded
  useEffect(() => {
    setMapZoom(1);
    setMapPan({ x: 0, y: 0 });
    mapZoomRef.current = 1;
    mapPanRef.current = { x: 0, y: 0 };
    activePointersRef.current.clear();
    pinchStateRef.current = null;
    setMinimapViewFilters(DEFAULT_LAYERS);
    setRealisticMode(true);
    setPlayerFilter([]);
    animalCanvasFilterRef.current = "all";
    setHoveredEntity(null);
    iconCacheRef.current.clear();
    terrainCanvasRef.current = null;
    realisticTerrainCanvasRef.current = null;
    realisticObjectsCanvasRef.current = null;
    realisticObjectsKeyRef.current = "";
    setRealisticLoaded(false);
    obstacleCanvasRef.current = null;
    resourceCanvasRef.current = null;
    relicCanvasRef.current = null;
    animalCanvasRef.current = null;
    readyReplayRef.current = null;
  }, [replay]);

  // Lazily render WebGL 2 realistic terrain + AoE2 resource/relic sprites when Realistic mode is toggled on
  useEffect(() => {
    if (!realisticMode) {
      setRealisticProgress(null);
      setRealisticLoaded(false);
      return;
    }
    const sizeX = mapInfo?.size_x;
    const sizeY = mapInfo?.size_y;
    const tiles = mapInfo?.tiles;
    if (!sizeX || !sizeY || !tiles || tiles.length < sizeX * sizeY) return;

    const needTerrain = !realisticTerrainCanvasRef.current;
    const baseObjectsKey = `${showObstacles ? 1 : 0}${showResources ? 1 : 0}${showRelics ? 1 : 0}${showAnimals ? 1 : 0}`;
    const objectsKey = `${baseObjectsKey}${smallTrees ? 1 : 0}`;
    const needObjects =
      (showObstacles || showResources || showRelics || showAnimals) &&
      (!realisticObjectsCanvasRef.current || realisticObjectsKeyRef.current !== objectsKey);
    if (!needTerrain && !needObjects) {
      setRealisticProgress(null);
      setRealisticLoaded(true);
      return;
    }

    // Only preload with small trees on initial load (no objects canvas yet);
    // subsequent layer toggles render the selected tree mode directly in one pass.
    const shouldPreloadSmall =
      needObjects &&
      !realisticObjectsCanvasRef.current &&
      !smallTrees &&
      showResources;
    const firstPassSmallTrees = smallTrees || shouldPreloadSmall;

    let cancelled = false;
    const terrainWidth = (sizeX + sizeY) * BASE_TERRAIN_SCALE * 0.5;
    const terrainHeight = (sizeX + sizeY) * BASE_TERRAIN_SCALE * 0.25;

    let pass = 1;
    const progress = {
      terrain: [0, 0] as [number, number],
      objects: [0, 0] as [number, number],
    };
    const reportProgress = () => {
      if (cancelled) return;
      const total = progress.terrain[1] + progress.objects[1];
      if (total > 0) {
        const loaded = progress.terrain[0] + progress.objects[0];
        const ratio = Math.min(1, loaded / total);
        const pct = shouldPreloadSmall
          ? Math.round((pass === 1 ? ratio : 1 + ratio) * 50)
          : Math.round(ratio * 100);
        setRealisticProgress(Math.min(100, pct));
      }
    };
    setRealisticProgress(0);

    const pending: Partial<{
      terrain: HTMLCanvasElement | null;
      objects: HTMLCanvasElement | null;
    }> = {};
    const tasks: Promise<void>[] = [];
    if (needTerrain) {
      tasks.push(
        renderRealisticTerrain(
          tiles,
          sizeX,
          sizeY,
          terrainWidth,
          terrainHeight,
          () => cancelled,
          (loaded, total) => {
            progress.terrain = [loaded, total];
            reportProgress();
          }
        )
          .then((canvas) => { pending.terrain = canvas; })
          .catch((err) => console.error("Failed to render realistic terrain:", err))
      );
    }
    if (needObjects) {
      tasks.push(
        renderRealisticObjects({
          replay,
          mapResources,
          tiles,
          sizeX,
          sizeY,
          terrainScale: BASE_TERRAIN_SCALE,
          cliffFacets,
          showObstacles,
          showResources,
          showRelics,
          showAnimals,
          smallTrees: firstPassSmallTrees,
          getPlayerColor,
          isCancelled: () => cancelled,
          onProgress: (loaded, total) => {
            progress.objects = [loaded, total];
            reportProgress();
          },
        })
          .then((canvas) => { pending.objects = canvas; })
          .catch((err) => console.error("Failed to render realistic objects:", err))
      );
    }

    // Commit realistic terrain and unified depth-sorted objects together in a single frame.
    void Promise.all(tasks).then(() => {
      if (cancelled) return;
      let changed = false;
      if (pending.terrain) { realisticTerrainCanvasRef.current = pending.terrain; changed = true; }
      if (needObjects) {
        realisticObjectsCanvasRef.current = pending.objects ?? null;
        realisticObjectsKeyRef.current = `${baseObjectsKey}${firstPassSmallTrees ? 1 : 0}`;
        changed = true;
      }
      if (changed) setRealisticTerrainVersion((v) => v + 1);

      if (!shouldPreloadSmall) {
        setRealisticProgress(null);
        setRealisticLoaded(true);
        return;
      }

      // Second pass: load full tree sprites in the background and swap them in.
      pass = 2;
      progress.terrain = [0, 0];
      progress.objects = [0, 0];
      setRealisticProgress(50);
      void renderRealisticObjects({
        replay,
        mapResources,
        tiles,
        sizeX,
        sizeY,
        terrainScale: BASE_TERRAIN_SCALE,
        cliffFacets,
        showObstacles,
        showResources,
        showRelics,
        showAnimals,
        smallTrees: false,
        getPlayerColor,
        isCancelled: () => cancelled,
        onProgress: (loaded, total) => {
          progress.objects = [loaded, total];
          reportProgress();
        },
      })
        .then((canvas) => {
          if (cancelled) return;
          realisticObjectsCanvasRef.current = canvas ?? null;
          realisticObjectsKeyRef.current = objectsKey;
          setRealisticProgress(null);
          setRealisticLoaded(true);
          setRealisticTerrainVersion((v) => v + 1);
        })
        .catch((err) => {
          if (cancelled) return;
          console.error("Failed to render full realistic trees:", err);
          setRealisticProgress(null);
        });
    });

    return () => {
      cancelled = true;
    };
  }, [realisticMode, replay, mapInfo, mapResources, cliffFacets, showObstacles, showResources, showRelics, showAnimals, smallTrees, getPlayerColor]);

  // Handle Escape key to exit fullscreen
  useEffect(() => {
    if (!isFullscreen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        toggleFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isFullscreen]);

  // Disable body scroll when full screen is active
  useEffect(() => {
    if (isFullscreen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isFullscreen]);

  const clampPan = useMemo(() => (pan: { x: number; y: number }, zoom?: number) => {
    const container = mapContainerRef.current;
    if (!container) return pan;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return pan;

    const z = zoom ?? mapZoomRef.current;
    const sizeX = mapInfo?.size_x ?? matchInfo?.mapSizeId ?? 120;
    const sizeY = mapInfo?.size_y ?? matchInfo?.mapSizeId ?? 120;
    const mapSpan = Math.max(sizeX, sizeY);

    const widthScale = (rect.width - 2) / mapSpan;
    const heightScale = rect.height / (mapSpan * 0.5);
    const isoScale = Math.max(1, Math.min(widthScale, heightScale) * z);

    const diamondWidth = mapSpan * isoScale;
    const diamondHeight = mapSpan * isoScale * 0.5;

    let minPanX, maxPanX;
    if (diamondWidth <= rect.width) {
      minPanX = 0;
      maxPanX = 0;
    } else {
      const limitX = (diamondWidth - rect.width) / 2;
      minPanX = -limitX;
      maxPanX = limitX;
    }

    let minPanY, maxPanY;
    const containerEffectiveHeight = rect.height;
    if (diamondHeight <= containerEffectiveHeight) {
      minPanY = 0;
      maxPanY = 0;
    } else {
      const baseOriginY = (rect.height - diamondHeight) / 2;
      const boundTop = -baseOriginY;
      const boundBottom = rect.height - diamondHeight - baseOriginY;
      minPanY = Math.min(boundTop, boundBottom);
      maxPanY = Math.max(boundTop, boundBottom);
    }

    return {
      x: clamp(pan.x, minPanX, maxPanX),
      y: clamp(pan.y, minPanY, maxPanY),
    };
  }, [mapInfo, matchInfo]);

  const canPan = useMemo(() => {
    const container = mapContainerRef.current;
    if (!container) return mapZoom > 1;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return mapZoom > 1;

    const sizeX = mapInfo?.size_x ?? matchInfo?.mapSizeId ?? 120;
    const sizeY = mapInfo?.size_y ?? matchInfo?.mapSizeId ?? 120;
    const mapSpan = Math.max(sizeX, sizeY);

    const widthScale = (rect.width - 2) / mapSpan;
    const heightScale = rect.height / (mapSpan * 0.5);
    const isoScale = Math.max(1, Math.min(widthScale, heightScale) * mapZoom);

    const diamondWidth = mapSpan * isoScale;
    const diamondHeight = mapSpan * isoScale * 0.5;

    const isOverflowing = diamondWidth > rect.width || diamondHeight > rect.height;
    return isOverflowing || mapPan.x !== 0 || mapPan.y !== 0;
  }, [mapZoom, mapInfo, matchInfo, mapPan, isFullscreen, resizeKey]);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
      setResizeKey((prev) => prev + 1);
      setHoveredEntity(null);
      setMapPan((prev) => {
        const next = clampPan(prev);
        mapPanRef.current = next;
        return next;
      });
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    const container = mapContainerRef.current;
    let observer: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        handleResize();
      });
      observer.observe(container);
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      observer?.disconnect();
    };
  }, [clampPan]);

  const handleZoom = useMemo(() => (targetX: number, targetY: number, zoomFactor: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const currentZoom = mapZoomRef.current;
    const currentPan = mapPanRef.current;

    const maxZoom = isMobile ? MINIMAP_ZOOM_MAX_MOBILE : MINIMAP_ZOOM_MAX;
    const nextZoom = clamp(currentZoom * zoomFactor, 1, maxZoom);
    if (nextZoom === currentZoom) return;

    const mapSpan = Math.max(mapInfo?.size_x ?? matchInfo?.mapSizeId ?? 120, mapInfo?.size_y ?? matchInfo?.mapSizeId ?? 120);
    const wScale = (rect.width - 2) / mapSpan;
    const hScale = rect.height / (mapSpan * 0.5);
    const baseScale = Math.min(wScale, hScale);

    const prevIsoScale = Math.max(1, baseScale * currentZoom);
    const nextIsoScale = Math.max(1, baseScale * nextZoom);

    const prevOriginX = rect.width * 0.5 + currentPan.x;
    const prevDiamondHeight = mapSpan * prevIsoScale * 0.5;
    const prevOriginY = (rect.height - prevDiamondHeight) / 2 + currentPan.y;

    const relX = targetX - prevOriginX;
    const relY = targetY - prevOriginY;
    const rx = relX / prevIsoScale + (2 * relY) / prevIsoScale;
    const ry = (2 * relY) / prevIsoScale - relX / prevIsoScale;

    const nextDiamondHeight = mapSpan * nextIsoScale * 0.5;
    const nextOriginY_noPan = (rect.height - nextDiamondHeight) / 2;
    const nextOriginX_noPan = rect.width * 0.5;

    const nextIsoX_noPan = (rx - ry) * nextIsoScale * 0.5 + nextOriginX_noPan;
    const nextIsoY_noPan = (rx + ry) * nextIsoScale * 0.25 + nextOriginY_noPan;

    const nextPan = clampPan(
      {
        x: targetX - nextIsoX_noPan,
        y: targetY - nextIsoY_noPan,
      },
      nextZoom
    );

    mapZoomRef.current = nextZoom;
    mapPanRef.current = nextPan;
    setMapZoom(nextZoom);
    setMapPan(nextPan);
  }, [isMobile, mapInfo, matchInfo, clampPan]);

  const handlePinchZoom = useMemo(() => (
    prevCenterScreen: { x: number; y: number },
    newCenterScreen: { x: number; y: number },
    zoomFactor: number
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const currentZoom = mapZoomRef.current;
    const currentPan = mapPanRef.current;

    const maxZoom = isMobile ? MINIMAP_ZOOM_MAX_MOBILE : MINIMAP_ZOOM_MAX;
    const nextZoom = clamp(currentZoom * zoomFactor, 1, maxZoom);

    const sizeX = mapInfo?.size_x ?? matchInfo?.mapSizeId ?? 120;
    const sizeY = mapInfo?.size_y ?? matchInfo?.mapSizeId ?? 120;
    const mapSpan = Math.max(sizeX, sizeY);

    const wScale = (rect.width - 2) / mapSpan;
    const hScale = rect.height / (mapSpan * 0.5);
    const baseScale = Math.min(wScale, hScale);

    const prevIsoScale = Math.max(1, baseScale * currentZoom);
    const nextIsoScale = Math.max(1, baseScale * nextZoom);

    const prevCenter = {
      x: prevCenterScreen.x - rect.left,
      y: prevCenterScreen.y - rect.top,
    };
    const newCenter = {
      x: newCenterScreen.x - rect.left,
      y: newCenterScreen.y - rect.top,
    };

    const prevOriginX = rect.width * 0.5 + currentPan.x;
    const prevDiamondHeight = mapSpan * prevIsoScale * 0.5;
    const prevOriginY = (rect.height - prevDiamondHeight) / 2 + currentPan.y;

    const relX = prevCenter.x - prevOriginX;
    const relY = prevCenter.y - prevOriginY;
    const rx = relX / prevIsoScale + (2 * relY) / prevIsoScale;
    const ry = (2 * relY) / prevIsoScale - relX / prevIsoScale;

    const nextDiamondHeight = mapSpan * nextIsoScale * 0.5;
    const nextOriginY_noPan = (rect.height - nextDiamondHeight) / 2;
    const nextOriginX_noPan = rect.width * 0.5;

    const nextIsoX_noPan = (rx - ry) * nextIsoScale * 0.5 + nextOriginX_noPan;
    const nextIsoY_noPan = (rx + ry) * nextIsoScale * 0.25 + nextOriginY_noPan;

    const rawPanX = newCenter.x - nextIsoX_noPan;
    const rawPanY = newCenter.y - nextIsoY_noPan;

    const nextPan = clampPan({ x: rawPanX, y: rawPanY }, nextZoom);

    mapZoomRef.current = nextZoom;
    mapPanRef.current = nextPan;
    setMapZoom(nextZoom);
    setMapPan(nextPan);
  }, [isMobile, mapInfo, matchInfo, clampPan]);

  // Focus play button when entering fullscreen
  useEffect(() => {
    if (isFullscreen) {
      playButtonRef.current?.focus();
    }
  }, [isFullscreen]);

  // Handle mouse wheel and trackpad pinch zoom with native listener to avoid "passive event" issues
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const handleWheel = (event: WheelEvent) => {
      if (!isFullscreen && !event.ctrlKey) return;
      event.preventDefault();

      const rect = container.getBoundingClientRect();
      const targetX = event.clientX - rect.left;
      const targetY = event.clientY - rect.top;

      let zoomFactor: number;
      if (event.ctrlKey && Math.abs(event.deltaY) < 40) {
        zoomFactor = clamp(Math.exp(-event.deltaY * 0.01), 1 / MINIMAP_MOUSE_ZOOM_FACTOR, MINIMAP_MOUSE_ZOOM_FACTOR);
      } else {
        zoomFactor = event.deltaY < 0 ? MINIMAP_MOUSE_ZOOM_FACTOR : 1 / MINIMAP_MOUSE_ZOOM_FACTOR;
      }
      handleZoom(targetX, targetY, zoomFactor);
    };

    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => container.removeEventListener("wheel", handleWheel);
  }, [isFullscreen, handleZoom]);

  // Prevent Safari viewport gestures while pinching on the minimap
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const preventGesture = (e: Event) => {
      e.preventDefault();
    };

    container.addEventListener("gesturestart", preventGesture);
    container.addEventListener("gesturechange", preventGesture);

    return () => {
      container.removeEventListener("gesturestart", preventGesture);
      container.removeEventListener("gesturechange", preventGesture);
    };
  }, []);

  // Single-pass partition of replay events into per-layer arrays (recomputed only when replay/map changes).
  const { buildEvents, allMoveEvents, allGatherpointEvents, allFlareEvents } = useMemo(() => {
    const sizeX = mapInfo?.size_x ?? 120;
    const sizeY = mapInfo?.size_y ?? 120;
    const builds: TimelineEvent[] = [];
    const moves: TimelineEvent[] = [];
    const gatherpoints: TimelineEvent[] = [];
    const flares: TimelineEvent[] = [];
    const lastSelectedByPlayer = new Map<number, number[]>();

    for (const event of events) {
      if (event.playerId !== undefined && event.unitIds && event.unitIds.length > 0 && (event.type === "Move" || event.type === "Interact")) {
        lastSelectedByPlayer.set(event.playerId, event.unitIds);
      }
      if (
        event.x === undefined ||
        event.y === undefined ||
        event.x < 0 ||
        event.y < 0 ||
        event.x > sizeX ||
        event.y > sizeY
      ) {
        continue;
      }
      switch (event.category) {
        case "build":
          builds.push(event);
          break;
        case "move":
          if (event.playerId === undefined) break;
          if ((!event.unitIds || event.unitIds.length === 0) && (event.raw as any)?.selected === -1) {
            const prev = lastSelectedByPlayer.get(event.playerId);
            moves.push(prev && prev.length > 0 ? { ...event, unitIds: prev } : event);
          } else {
            moves.push(event);
          }
          break;
        case "gatherpoint":
          if (event.playerId !== undefined) gatherpoints.push(event);
          break;
        case "flare":
          if (event.playerId !== undefined) flares.push(event);
          break;
      }
    }
    return {
      buildEvents: builds,
      allMoveEvents: moves,
      allGatherpointEvents: gatherpoints,
      allFlareEvents: flares,
    };
  }, [events, mapInfo]);

  useEffect(() => {
    if (!DEBUG) return;

    if (iconCheckReplayRef.current !== replay) {
      iconCheckReplayRef.current = replay;
      checkedMissingBuildingIconsRef.current.clear();
    }

    for (const event of buildEvents) {
      const buildingTypeId = event.buildingTypeId;
      if (buildingTypeId === undefined || checkedMissingBuildingIconsRef.current.has(buildingTypeId)) {
        continue;
      }

      const name = getBuildingName(buildingTypeId);
      if (getBuildingIcon(name) === "❓") {
        checkedMissingBuildingIconsRef.current.add(buildingTypeId);
        console.log(`No building icon mapping for ${buildingTypeId}: "${name}"`);
      }
    }
  }, [buildEvents, replay]);

  const moveEvents = useMemo(
    () => (selectedPlayerIds === null ? allMoveEvents : allMoveEvents.filter((event) => isVisiblePlayer(event.playerId))),
    [allMoveEvents, selectedPlayerIds, isVisiblePlayer]
  );

  const gatherpointEvents = useMemo(
    () => (selectedPlayerIds === null ? allGatherpointEvents : allGatherpointEvents.filter((event) => isVisiblePlayer(event.playerId))),
    [allGatherpointEvents, selectedPlayerIds, isVisiblePlayer]
  );

  const flareEvents = useMemo(
    () => (selectedPlayerIds === null ? allFlareEvents : allFlareEvents.filter((event) => isVisiblePlayer(event.playerId))),
    [allFlareEvents, selectedPlayerIds, isVisiblePlayer]
  );

  const countEventsUpTo = (list: TimelineEvent[], time: number) => {
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].time <= time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const activeGatherpointCount = countEventsUpTo(gatherpointEvents, selectedTime);
  const activeGatherpoints = useMemo(() => {
    const active = new Set<string>();
    const buildingToGatherpoint = new Map<number, string>();
    for (let i = 0; i < activeGatherpointCount; i++) {
      const event = gatherpointEvents[i];
      if (!event.unitIds) continue;
      for (const unitId of event.unitIds) {
        buildingToGatherpoint.set(unitId, event.id);
      }
    }
    for (const eventId of buildingToGatherpoint.values()) {
      active.add(eventId);
    }
    return active;
  }, [gatherpointEvents, activeGatherpointCount]);

  const activeBuildCount = countEventsUpTo(buildEvents, selectedTime);
  const buildingData = useMemo(() => {
    const sizeX = mapInfo?.size_x ?? 120;
    const sizeY = mapInfo?.size_y ?? 120;
    const tileToAnchor = new Map<string, string>();
    const anchorToEvent = new Map<string, TimelineEvent>();

    for (let i = 0; i < activeBuildCount; i++) {
      const event = buildEvents[i];
      if (event.x === undefined || event.y === undefined) continue;

      const anchorX = Math.max(0, Math.min(sizeX - 1, Math.floor(event.x)));
      const anchorY = Math.max(0, Math.min(sizeY - 1, Math.floor(event.y)));
      const footprint = getBuildingFootprint(event.buildingTypeId);
      const baseX = Math.max(0, anchorX - Math.floor(footprint.w / 2));
      const baseY = Math.max(0, anchorY - Math.floor(footprint.h / 2));
      const anchorKey = `${baseX},${baseY}`;

      anchorToEvent.set(anchorKey, event);
      const displacedAnchors = new Set<string>();
      for (let dx = 0; dx < footprint.w; dx += 1) {
        for (let dy = 0; dy < footprint.h; dy += 1) {
          const tileX = baseX + dx;
          const tileY = baseY + dy;
          if (tileX >= sizeX || tileY >= sizeY) continue;
          const tileKey = `${tileX},${tileY}`;
          const oldAnchor = tileToAnchor.get(tileKey);
          if (oldAnchor && oldAnchor !== anchorKey) {
            displacedAnchors.add(oldAnchor);
          }
          tileToAnchor.set(tileKey, anchorKey);
        }
      }
      for (const oldAnchor of displacedAnchors) {
        anchorToEvent.delete(oldAnchor);
      }
    }

    return { tileToAnchor, anchorToEvent };
  }, [buildEvents, activeBuildCount, mapInfo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = bounds.width * dpr;
    canvas.height = bounds.height * dpr;
    context.scale(dpr, dpr);

    context.clearRect(0, 0, bounds.width, bounds.height);

    const sizeX = mapInfo?.size_x ?? matchInfo?.mapSizeId ?? 120;
    const sizeY = mapInfo?.size_y ?? matchInfo?.mapSizeId ?? 120;
    const mapSpan = Math.max(sizeX, sizeY);
    const MINIMAP_TOP_MARGIN = isFullscreen
      ? Math.max(32, Math.round(bounds.height * 0.045))
      : 16;
    const widthScale = (bounds.width - 2) / mapSpan;
    const heightScale = (bounds.height - MINIMAP_TOP_MARGIN) / (mapSpan * 0.5);
    const isoScale = Math.max(
      1,
      Math.min(widthScale, heightScale) * mapZoom
    );
    const effectivePan = clampPan(mapPan);
    if (effectivePan.x !== mapPan.x || effectivePan.y !== mapPan.y) {
      setMapPan(effectivePan);
    }
    const isoOriginX = bounds.width * 0.5 + effectivePan.x;
    const diamondHeight = mapSpan * isoScale * 0.5;
    const isoOriginY =
      (bounds.height + MINIMAP_TOP_MARGIN - diamondHeight) / 2 + effectivePan.y;

    const toCanvas = (x: number, y: number) => {
      const rx = y;
      const ry = (sizeX ?? 120) - x;
      const isoX = (rx - ry) * isoScale * 0.5 + isoOriginX;
      const isoY = (rx + ry) * isoScale * 0.25 + isoOriginY;
      return { x: isoX, y: isoY };
    };

    const offScale = Math.min(BASE_TERRAIN_SCALE, 5760 / Math.max(1, (sizeX! + sizeY!) * 0.5));
    const terrainWidth = Math.max(1, Math.round((sizeX! + sizeY!) * offScale * 0.5));
    const terrainHeight = Math.max(1, Math.round((sizeX! + sizeY!) * offScale * 0.25));
    const offOriginX = sizeX! * offScale * 0.5;
    const offOriginY = 0;

    const toOffscreen = (x: number, y: number) => {
      const rx = y;
      const ry = sizeX! - x;
      const isoX = (rx - ry) * offScale * 0.5 + offOriginX;
      const isoY = (rx + ry) * offScale * 0.25 + offOriginY;
      return { x: isoX, y: isoY };
    };

    // High-resolution terrain cache
    if (!terrainCanvasRef.current) {
      terrainCanvasRef.current = document.createElement("canvas");
      const terrainCanvas = terrainCanvasRef.current!;
      terrainCanvas.width = terrainWidth;
      terrainCanvas.height = terrainHeight;
      const terrainContext = terrainCanvas.getContext("2d");
      if (terrainContext && sizeX && sizeY) {
        const top = toOffscreen(sizeX, 0);
        const right = toOffscreen(sizeX, sizeY);
        const bottom = toOffscreen(0, sizeY);
        const left = toOffscreen(0, 0);
        terrainContext.beginPath();
        terrainContext.moveTo(top.x, top.y);
        terrainContext.lineTo(right.x, right.y);
        terrainContext.lineTo(bottom.x, bottom.y);
        terrainContext.lineTo(left.x, left.y);
        terrainContext.closePath();
        terrainContext.fillStyle = MINIMAP_DIAMOND_BG_COLOR;
        terrainContext.fill();

        const tiles = mapInfo?.tiles;
        if (tiles && tiles.length >= sizeX * sizeY) {
          terrainContext.globalAlpha = MINIMAP_TERRAIN_ALPHA;
          terrainContext.strokeStyle = MINIMAP_GRID_COLOR;
          terrainContext.lineWidth = MINIMAP_GRID_WIDTH;
          for (let y = 0; y < sizeY; y += 1) {
            for (let x = 0; x < sizeX; x += 1) {
              const tile = tiles[y * sizeX + x] as { terrain_type?: number; elevation?: number };
              const terrainType = tile?.terrain_type ?? 14;
              let terrainColor = getTerrainColor(terrainType);

              if (tile?.elevation !== undefined) {
                terrainColor = shadeColor(terrainColor, getElevationShadePercent(tile.elevation));
              }

              const p1 = toOffscreen(x, y);
              const p2 = toOffscreen(x + 1, y);
              const p3 = toOffscreen(x + 1, y + 1);
              const p4 = toOffscreen(x, y + 1);
              terrainContext.fillStyle = terrainColor;
              terrainContext.beginPath();
              terrainContext.moveTo(p1.x, p1.y);
              terrainContext.lineTo(p2.x, p2.y);
              terrainContext.lineTo(p3.x, p3.y);
              terrainContext.lineTo(p4.x, p4.y);
              terrainContext.closePath();
              terrainContext.fill();
              terrainContext.stroke();
            }
          }

          const shadowSegmentsByColor: Record<string, number[]> = {};
          const highlightSegmentsByColor: Record<string, number[]> = {};

          for (let y = 0; y < sizeY; y += 1) {
            for (let x = 0; x < sizeX; x += 1) {
              const tile = tiles[y * sizeX + x] as { terrain_type?: number; elevation?: number };
              const e = tile?.elevation ?? 0;

              // Check East boundary (shared edge p2 -> p3)
              if (x + 1 < sizeX) {
                const neighbor = tiles[y * sizeX + (x + 1)] as { terrain_type?: number; elevation?: number };
                const eEast = neighbor?.elevation ?? e;
                if (e !== eEast) {
                  const higherTile = e >= eEast ? tile : neighbor;
                  const higherElev = higherTile?.elevation ?? 0;
                  const terType = higherTile?.terrain_type ?? 14;
                  const baseColor = getTerrainColor(terType);
                  const higherColor = shadeColor(baseColor, getElevationShadePercent(higherElev));
                  const isHighlight = e > eEast;
                  const lineColor = isHighlight
                    ? shadeColor(higherColor, MINIMAP_TERRAIN_HIGHLIGHT_PERCENT)
                    : shadeColor(higherColor, MINIMAP_TERRAIN_SHADOW_PERCENT);
                  const targetMap = isHighlight ? highlightSegmentsByColor : shadowSegmentsByColor;

                  if (!targetMap[lineColor]) targetMap[lineColor] = [];
                  const p2 = toOffscreen(x + 1, y);
                  const p3 = toOffscreen(x + 1, y + 1);
                  targetMap[lineColor].push(p2.x, p2.y, p3.x, p3.y);
                }
              }

              // Check South boundary (shared edge p4 -> p3)
              if (y + 1 < sizeY) {
                const neighbor = tiles[(y + 1) * sizeX + x] as { terrain_type?: number; elevation?: number };
                const eSouth = neighbor?.elevation ?? e;
                if (e !== eSouth) {
                  const higherTile = e >= eSouth ? tile : neighbor;
                  const higherElev = higherTile?.elevation ?? 0;
                  const terType = higherTile?.terrain_type ?? 14;
                  const baseColor = getTerrainColor(terType);
                  const higherColor = shadeColor(baseColor, getElevationShadePercent(higherElev));
                  const isHighlight = e < eSouth;
                  const lineColor = isHighlight
                    ? shadeColor(higherColor, MINIMAP_TERRAIN_HIGHLIGHT_PERCENT)
                    : shadeColor(higherColor, MINIMAP_TERRAIN_SHADOW_PERCENT);
                  const targetMap = isHighlight ? highlightSegmentsByColor : shadowSegmentsByColor;

                  if (!targetMap[lineColor]) targetMap[lineColor] = [];
                  const p4 = toOffscreen(x, y + 1);
                  const p3 = toOffscreen(x + 1, y + 1);
                  targetMap[lineColor].push(p4.x, p4.y, p3.x, p3.y);
                }
              }
            }
          }

          terrainContext.globalAlpha = MINIMAP_TERRAIN_ALPHA;
          terrainContext.lineWidth = MINIMAP_TERRAIN_CONTOUR_WIDTH;
          terrainContext.lineCap = "round";
          terrainContext.lineJoin = "round";

          // Draw darker shadow lines first
          for (const [lineColor, coords] of Object.entries(shadowSegmentsByColor)) {
            terrainContext.strokeStyle = lineColor;
            terrainContext.beginPath();
            for (let i = 0; i < coords.length; i += 4) {
              terrainContext.moveTo(coords[i], coords[i + 1]);
              terrainContext.lineTo(coords[i + 2], coords[i + 3]);
            }
            terrainContext.stroke();
          }

          // Draw bright highlight lines on top
          for (const [lineColor, coords] of Object.entries(highlightSegmentsByColor)) {
            terrainContext.strokeStyle = lineColor;
            terrainContext.beginPath();
            for (let i = 0; i < coords.length; i += 4) {
              terrainContext.moveTo(coords[i], coords[i + 1]);
              terrainContext.lineTo(coords[i + 2], coords[i + 3]);
            }
            terrainContext.stroke();
          }
        }
      }
    }

    const drawObstacleLayer = (target: HTMLCanvasElement) => {
      target.width = terrainWidth;
      target.height = terrainHeight;
      const obstacleContext = target.getContext("2d");
      if (!obstacleContext || !sizeX || !sizeY) return;

      const tiles = mapInfo?.tiles;
      const isCliffTile = (cx: number, cy: number) => {
        if (cx < 0 || cx >= sizeX || cy < 0 || cy >= sizeY) return false;
        const t = tiles?.[cy * sizeX + cx] as { isCliff?: boolean } | undefined;
        return Boolean(t?.isCliff || (mapCliffs && mapCliffs[`${cx},${cy}`]));
      };

      // 1. Fill cliff diamonds
      obstacleContext.globalAlpha = MINIMAP_TERRAIN_ALPHA;
      obstacleContext.fillStyle = MINIMAP_CLIFF_COLOR;
      obstacleContext.strokeStyle = shadeColor(MINIMAP_CLIFF_COLOR, MINIMAP_CLIFF_HIGHLIGHT_PERCENT);
      obstacleContext.lineWidth = MINIMAP_GRID_WIDTH;
      for (let y = 0; y < sizeY; y += 1) {
        for (let x = 0; x < sizeX; x += 1) {
          if (!isCliffTile(x, y)) continue;

          const p1 = toOffscreen(x, y);
          const p2 = toOffscreen(x + 1, y);
          const p3 = toOffscreen(x + 1, y + 1);
          const p4 = toOffscreen(x, y + 1);
          obstacleContext.beginPath();
          obstacleContext.moveTo(p1.x, p1.y);
          obstacleContext.lineTo(p2.x, p2.y);
          obstacleContext.lineTo(p3.x, p3.y);
          obstacleContext.lineTo(p4.x, p4.y);
          obstacleContext.closePath();
          obstacleContext.fill();
          obstacleContext.stroke();
        }
      }

      // 2. Draw cliff 3D directional highlight and shadow edges around each cliff set
      const cliffHighlightLines: number[] = [];
      const cliffShadowLines: number[] = [];
      const cliffHighlightColor = shadeColor(MINIMAP_CLIFF_COLOR, MINIMAP_CLIFF_HIGHLIGHT_PERCENT);
      const cliffShadowColor = shadeColor(MINIMAP_CLIFF_COLOR, MINIMAP_CLIFF_SHADOW_PERCENT);

      for (let y = 0; y < sizeY; y += 1) {
        for (let x = 0; x < sizeX; x += 1) {
          if (!isCliffTile(x, y)) continue;

          const p1 = toOffscreen(x, y);
          const p2 = toOffscreen(x + 1, y);
          const p3 = toOffscreen(x + 1, y + 1);
          const p4 = toOffscreen(x, y + 1);

          // NW edge (p1 -> p2): faces North-West sunward -> Highlight
          if (!isCliffTile(x, y - 1)) {
            cliffHighlightLines.push(p1.x, p1.y, p2.x, p2.y);
          }

          // NE edge (p2 -> p3): faces North-East sunward -> Highlight
          if (!isCliffTile(x + 1, y)) {
            cliffHighlightLines.push(p2.x, p2.y, p3.x, p3.y);
          }

          // SE edge (p3 -> p4): faces South-East leeward -> Shadow
          if (!isCliffTile(x, y + 1)) {
            cliffShadowLines.push(p3.x, p3.y, p4.x, p4.y);
          }

          // SW edge (p4 -> p1): faces South-West leeward -> Shadow
          if (!isCliffTile(x - 1, y)) {
            cliffShadowLines.push(p4.x, p4.y, p1.x, p1.y);
          }
        }
      }

      if (cliffShadowLines.length > 0 || cliffHighlightLines.length > 0) {
        obstacleContext.lineWidth = MINIMAP_TERRAIN_CONTOUR_WIDTH;
        obstacleContext.lineCap = "round";
        obstacleContext.lineJoin = "round";

        // 1. Cliff shadow lines first
        if (cliffShadowLines.length > 0) {
          obstacleContext.strokeStyle = cliffShadowColor;
          obstacleContext.beginPath();
          for (let i = 0; i < cliffShadowLines.length; i += 4) {
            obstacleContext.moveTo(cliffShadowLines[i], cliffShadowLines[i + 1]);
            obstacleContext.lineTo(cliffShadowLines[i + 2], cliffShadowLines[i + 3]);
          }
          obstacleContext.stroke();
        }

        // 2. Cliff highlight lines on top
        if (cliffHighlightLines.length > 0) {
          obstacleContext.strokeStyle = cliffHighlightColor;
          obstacleContext.beginPath();
          for (let i = 0; i < cliffHighlightLines.length; i += 4) {
            obstacleContext.moveTo(cliffHighlightLines[i], cliffHighlightLines[i + 1]);
            obstacleContext.lineTo(cliffHighlightLines[i + 2], cliffHighlightLines[i + 3]);
          }
          obstacleContext.stroke();
        }
      }
    };

    if (!obstacleCanvasRef.current) {
      obstacleCanvasRef.current = document.createElement("canvas");
      drawObstacleLayer(obstacleCanvasRef.current);
    }

    const drawResourceLayer = (target: HTMLCanvasElement, relicLayer: boolean) => {
      target.width = terrainWidth;
      target.height = terrainHeight;
      const resourceContext = target.getContext("2d");
      if (!resourceContext) return;
      // Draw resources above terrain and contour lines with 3D directional bevel outlines
      resourceContext.globalAlpha = 1.0;
      resourceContext.lineWidth = MINIMAP_GRID_WIDTH;
      const resourceShadowLinesByColor: Record<string, number[]> = {};
      const resourceHighlightLinesByColor: Record<string, number[]> = {};

      for (const [resourceKey, resource] of Object.entries(mapResources)) {
        const isVisible = (resource === "relic") === relicLayer;
        if (!isVisible) continue;

        const commaIdx = resourceKey.indexOf(",");
        if (commaIdx === -1) continue;
        const x = Number(resourceKey.slice(0, commaIdx));
        const y = Number(resourceKey.slice(commaIdx + 1));

        const p1 = toOffscreen(x, y);
        const p2 = toOffscreen(x + 1, y);
        const p3 = toOffscreen(x + 1, y + 1);
        const p4 = toOffscreen(x, y + 1);
        const baseColor = MINIMAP_RESOURCE_COLORS[resource];

        // Fill resource diamond
        resourceContext.fillStyle = baseColor;
        resourceContext.strokeStyle = shadeColor(baseColor, MINIMAP_RESOURCE_HIGHLIGHT_PERCENT);
        resourceContext.beginPath();
        resourceContext.moveTo(p1.x, p1.y);
        resourceContext.lineTo(p2.x, p2.y);
        resourceContext.lineTo(p3.x, p3.y);
        resourceContext.lineTo(p4.x, p4.y);
        resourceContext.closePath();
        resourceContext.fill();
        resourceContext.stroke();

        // Collect 3D directional outline edges on the outside of all resources
        const isResourceTile = (nx: number, ny: number) => {
          const nRes = mapResources[`${nx},${ny}`];
          if (!nRes) return false;
          return (nRes === "relic") === relicLayer;
        };

        const highlightColor = shadeColor(baseColor, MINIMAP_RESOURCE_HIGHLIGHT_PERCENT);
        const shadowColor = shadeColor(baseColor, MINIMAP_RESOURCE_SHADOW_PERCENT);

        // NW edge (p1 -> p2): faces North-West sunward -> Highlight
        if (!isResourceTile(x, y - 1)) {
          if (!resourceHighlightLinesByColor[highlightColor]) resourceHighlightLinesByColor[highlightColor] = [];
          resourceHighlightLinesByColor[highlightColor].push(p1.x, p1.y, p2.x, p2.y);
        }

        // NE edge (p2 -> p3): faces North-East sunward -> Highlight
        if (!isResourceTile(x + 1, y)) {
          if (!resourceHighlightLinesByColor[highlightColor]) resourceHighlightLinesByColor[highlightColor] = [];
          resourceHighlightLinesByColor[highlightColor].push(p2.x, p2.y, p3.x, p3.y);
        }

        // SE edge (p3 -> p4): faces South-East leeward -> Shadow
        if (!isResourceTile(x, y + 1)) {
          if (!resourceShadowLinesByColor[shadowColor]) resourceShadowLinesByColor[shadowColor] = [];
          resourceShadowLinesByColor[shadowColor].push(p3.x, p3.y, p4.x, p4.y);
        }

        // SW edge (p4 -> p1): faces South-West leeward -> Shadow
        if (!isResourceTile(x - 1, y)) {
          if (!resourceShadowLinesByColor[shadowColor]) resourceShadowLinesByColor[shadowColor] = [];
          resourceShadowLinesByColor[shadowColor].push(p4.x, p4.y, p1.x, p1.y);
        }
      }

      // Stroke 3D resource outline edges: darker lines first, bright highlights on top
      resourceContext.lineWidth = MINIMAP_TERRAIN_CONTOUR_WIDTH;
      resourceContext.lineCap = "round";
      resourceContext.lineJoin = "round";

      // 1. Shadow lines first
      for (const [lineColor, coords] of Object.entries(resourceShadowLinesByColor)) {
        resourceContext.strokeStyle = lineColor;
        resourceContext.beginPath();
        for (let i = 0; i < coords.length; i += 4) {
          resourceContext.moveTo(coords[i], coords[i + 1]);
          resourceContext.lineTo(coords[i + 2], coords[i + 3]);
        }
        resourceContext.stroke();
      }

      // 2. Bright highlight lines on top
      for (const [lineColor, coords] of Object.entries(resourceHighlightLinesByColor)) {
        resourceContext.strokeStyle = lineColor;
        resourceContext.beginPath();
        for (let i = 0; i < coords.length; i += 4) {
          resourceContext.moveTo(coords[i], coords[i + 1]);
          resourceContext.lineTo(coords[i + 2], coords[i + 3]);
        }
        resourceContext.stroke();
      }
    };
    if (!resourceCanvasRef.current) {
      resourceCanvasRef.current = document.createElement("canvas");
      drawResourceLayer(resourceCanvasRef.current, false);
    }
    if (!relicCanvasRef.current) {
      relicCanvasRef.current = document.createElement("canvas");
      drawResourceLayer(relicCanvasRef.current, true);
    }
    if (!animalCanvasRef.current || animalCanvasFilterRef.current !== playerFilterKey) {
      animalCanvasRef.current = document.createElement("canvas");
      animalCanvasFilterRef.current = playerFilterKey;
      const ac = animalCanvasRef.current;
      ac.width = terrainWidth;
      ac.height = terrainHeight;
      const actx = ac.getContext("2d");
      const zheader = replay?.zheader ?? replay?.chapters?.[0]?.zheader;
      const initMap = zheader?.initial;
      const initObjs = typeof initMap?.get === "function" ? initMap.get("initial_object_instances") : initMap?.initial_object_instances;
      if (actx && Array.isArray(initObjs)) {
        for (const obj of initObjs) {
          if (typeof obj?.x !== "number" || typeof obj?.y !== "number") continue;
          if (!isVisiblePlayer(obj.player_id)) continue;
          const info = getAnimalInfo(obj.object_type_id);
          if (!info) continue;
          const size = getAnimalBoxSize(info);
          const pt =
            isAquaticAnimal(info)
              ? toOffscreen(
                (size === 1 ? Math.floor(obj.x) : Math.floor(obj.x - size / 2)) + size / 2,
                (size === 1 ? Math.floor(obj.y) : Math.floor(obj.y - size / 2)) + size / 2
              )
              : toOffscreen(obj.x, obj.y);
          const rx = Math.max(1.8, offScale * 0.28);
          const ry = Math.max(1.2, offScale * 0.17);
          actx.beginPath();
          actx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
          actx.fillStyle = obj.player_id > 0 ? getPlayerColor(obj.player_id) : ANIMAL_CLASSIC_COLORS[info.group];
          actx.fill();
          actx.strokeStyle = "rgba(0,0,0,0.65)";
          actx.lineWidth = Math.max(0.75, offScale * 0.05);
          actx.stroke();
        }
      }
    }

    if (
      replay &&
      terrainCanvasRef.current &&
      obstacleCanvasRef.current &&
      resourceCanvasRef.current &&
      relicCanvasRef.current &&
      readyReplayRef.current !== replay
    ) {
      readyReplayRef.current = replay;
      void onCachedCanvasesReady();
    }

    const drawCachedCanvas = (
      cachedCanvas: HTMLCanvasElement | null,
      visible: boolean,
      logicalWidth?: number,
      logicalHeight?: number,
      topPadTiles = 0
    ) => {
      if (!visible || !cachedCanvas || !sizeX || !sizeY) return;
      try {
        const dx = isoOriginX - (offOriginX * isoScale / offScale);
        const dy = isoOriginY - topPadTiles * isoScale;
        const dw = (logicalWidth ?? cachedCanvas.width) * isoScale / offScale;
        const dh = (logicalHeight ?? cachedCanvas.height) * isoScale / offScale;

        context.drawImage(cachedCanvas, dx, dy, dw, dh);
      } catch (e) {
        console.error("Minimap cached canvas drawImage failed:", e);
      }
    };

    if (realisticMode && realisticTerrainCanvasRef.current) {
      drawCachedCanvas(realisticTerrainCanvasRef.current, showTerrain, terrainWidth, terrainHeight);
    } else {
      drawCachedCanvas(terrainCanvasRef.current, showTerrain);
    }
    if (realisticMode && realisticObjectsCanvasRef.current) {
      drawCachedCanvas(
        realisticObjectsCanvasRef.current,
        showObstacles || showResources || showRelics || showAnimals,
        terrainWidth,
        terrainHeight + REALISTIC_OBJECTS_TOP_PAD_TILES * offScale,
        REALISTIC_OBJECTS_TOP_PAD_TILES
      );
    } else {
      drawCachedCanvas(obstacleCanvasRef.current, showObstacles);
      drawCachedCanvas(resourceCanvasRef.current, showResources);
      drawCachedCanvas(relicCanvasRef.current, showRelics);
      drawCachedCanvas(animalCanvasRef.current, showAnimals);
    }

    const townCenterPath = new Path2D(
      "M35,80 V50 H10 V80 H25 V68 H35 V80 H65 V68 H75 V80 H90 V50 H65 V38 L50,23 L35,38 V50"
    );
    const castlePath = new Path2D(
      "M25,85 H75 V40 L85,40 V15 H70 V25 H60 V15 H40 V25 H30 V15 H15 V40 L25,40 Z"
    );
    const kingCrownPath = new Path2D(
      "M20,78 H80 L88,30 L65,54 L50,20 L35,54 L12,30 Z"
    );

    const getBuildingEmoji = (id?: number) => {
      const name = getBuildingName(id);
      return getBuildingIcon(name);
    };

    const isIconBuilding = (id?: number) => {
      const name = getBuildingName(id);
      const isLandmark = name.includes("Town Center") || name.includes("Castle");
      const hasEmoji = !!getBuildingEmoji(id);

      if (isLandmark) {
        return showLandmarkIcons || showBuildingIcons;
      }

      return showBuildingIcons && hasEmoji;
    };

    const { tileToAnchor, anchorToEvent } = buildingData;
    const iconBuildings: TimelineEvent[] = [];
    const minIconSize = isMobile ? MINIMAP_ICON_SIZE_MIN_MOBILE : MINIMAP_ICON_SIZE_MIN_DESKTOP;
    const buildingShadowLinesByColor: Record<string, number[]> = {};
    const buildingHighlightLinesByColor: Record<string, number[]> = {};
    const buildingLineWidth = Math.max(MINIMAP_BUILDING_OUTLINE_MIN_WIDTH, isoScale * MINIMAP_BUILDING_OUTLINE_SCALE);
    const buildingOffset = buildingLineWidth * MINIMAP_BUILDING_BORDER_OFFSET;

    const getBuildingFadeProgress = (event: TimelineEvent) => {
      if (event.raw?.isInitial || event.time === 0) return 1;
      const age = selectedTime - event.time;
      if (age >= MINIMAP_BUILDING_FADE_IN_SECONDS) return 1;
      if (age <= 0) return 0.05;
      return 0.05 + 0.95 * (age / MINIMAP_BUILDING_FADE_IN_SECONDS);
    };

    const drawBuilding = (event: TimelineEvent) => {
      if (!isVisiblePlayer(event.playerId)) return;
      const isFarm = isFarmId(event.buildingTypeId);
      const isVisible = isFarm ? showFarms : showBuildingOutlines;
      const canHaveIcon = isIconBuilding(event.buildingTypeId);

      if (!isVisible && !canHaveIcon) return;

      const fadeProgress = getBuildingFadeProgress(event);

      if (canHaveIcon && fadeProgress >= 1) {
        iconBuildings.push(event);
      }

      if (!isVisible) return;

      if (event.x === undefined || event.y === undefined) return;
      if (event.x < 0 || event.y < 0 || event.x > (sizeX ?? 120) || event.y > (sizeY ?? 120)) return;
      const anchorX = Math.max(0, Math.min((sizeX ?? 120) - 1, Math.floor(event.x)));
      const anchorY = Math.max(0, Math.min((sizeY ?? 120) - 1, Math.floor(event.y)));
      const footprint = getBuildingFootprint(event.buildingTypeId);
      const baseX = Math.max(0, anchorX - Math.floor(footprint.w / 2));
      const baseY = Math.max(0, anchorY - Math.floor(footprint.h / 2));

      // Draw the building footprint as a single diamond shape
      const p1 = toCanvas(baseX, baseY);
      const p2 = toCanvas(baseX + footprint.w, baseY);
      const p3 = toCanvas(baseX + footprint.w, baseY + footprint.h);
      const p4 = toCanvas(baseX, baseY + footprint.h);

      context.save();
      context.beginPath();
      context.moveTo(p1.x, p1.y);
      context.lineTo(p2.x, p2.y);
      context.lineTo(p3.x, p3.y);
      context.lineTo(p4.x, p4.y);
      context.closePath();

      // 1. Fill the shape with player's color
      const playerColor = getPlayerColor(event.playerId);
      context.save();
      context.globalAlpha = (isFarm ? MINIMAP_FARMS_ALPHA : MINIMAP_BUILDING_ALPHA) * fadeProgress;
      context.fillStyle = playerColor;
      context.fill();
      context.restore();

      // 2. Outlines
      if (isFarm) {
        // Farms and pastures are left unchanged
        if (isoScale >= MINIMAP_EMOJI_ZOOM_THRESHOLD) {
          context.globalAlpha = MINIMAP_FARMS_OUTLINE_ALPHA * fadeProgress;
          context.strokeStyle = getPlayerOutline(event.playerId);
          context.lineWidth = MINIMAP_FARMS_OUTLINE_WIDTH;
          context.stroke();
        }
      } else if (showBuildingOutlines && fadeProgress >= 1) {
        // Inset inside in all directions for non-farm buildings
        const insetY = Math.min((buildingOffset * Math.sqrt(5)) / 2, (p4.y - p2.y) * 0.4);
        const insetX = insetY * 2;
        const ip1 = { x: p1.x + insetX, y: p1.y };
        const ip2 = { x: p2.x, y: p2.y + insetY };
        const ip3 = { x: p3.x - insetX, y: p3.y };
        const ip4 = { x: p4.x, y: p4.y - insetY };

        // 3D directional bevel outline edges for non-farm buildings
        const highlightColor = shadeColor(playerColor, MINIMAP_BUILDING_HIGHLIGHT_PERCENT);
        const shadowColor = shadeColor(playerColor, MINIMAP_BUILDING_SHADOW_PERCENT);

        // NW & NE edges (ip1 -> ip2 -> ip3): faces sunward -> Highlight
        if (!buildingHighlightLinesByColor[highlightColor]) {
          buildingHighlightLinesByColor[highlightColor] = [];
        }
        buildingHighlightLinesByColor[highlightColor].push(
          ip1.x, ip1.y,
          ip2.x, ip2.y,
          ip3.x, ip3.y
        );

        // SE & SW edges (ip3 -> ip4 -> ip1): faces leeward -> Shadow
        if (!buildingShadowLinesByColor[shadowColor]) {
          buildingShadowLinesByColor[shadowColor] = [];
        }
        buildingShadowLinesByColor[shadowColor].push(
          ip3.x, ip3.y,
          ip4.x, ip4.y,
          ip1.x, ip1.y
        );
      }
      context.restore();

      if (isIconBuilding(event.buildingTypeId) && fadeProgress >= 1) {
        iconBuildings.push(event);
      }
    };

    if (showBuildings) {
      anchorToEvent.forEach((event) => {
        drawBuilding(event);
      });

      // Stroke 3D building outline edges: darker lines first, bright highlights on top
      if (showBuildingOutlines) {
        context.save();
        context.lineWidth = buildingLineWidth;
        context.lineCap = "round";
        context.lineJoin = "round";

        // 1. Darker shadow lines first
        for (const [lineColor, coords] of Object.entries(buildingShadowLinesByColor)) {
          context.strokeStyle = lineColor;
          context.beginPath();
          for (let i = 0; i < coords.length; i += 6) {
            context.moveTo(coords[i], coords[i + 1]);
            context.lineTo(coords[i + 2], coords[i + 3]);
            context.lineTo(coords[i + 4], coords[i + 5]);
          }
          context.stroke();
        }

        // 2. Bright highlight lines on top
        for (const [lineColor, coords] of Object.entries(buildingHighlightLinesByColor)) {
          context.strokeStyle = lineColor;
          context.beginPath();
          for (let i = 0; i < coords.length; i += 6) {
            context.moveTo(coords[i], coords[i + 1]);
            context.lineTo(coords[i + 2], coords[i + 3]);
            context.lineTo(coords[i + 4], coords[i + 5]);
          }
          context.stroke();
        }
        context.restore();
      }

      const hoveredBuilding = hoveredEntity?.type === "building" && hoveredEntity.anchorKey ? anchorToEvent.get(hoveredEntity.anchorKey) : null;
      const showHoverOutline = hoveredBuilding && (isFarmId(hoveredBuilding.buildingTypeId) ? showFarms : showBuildingOutlines);
      if (showHoverOutline && hoveredEntity?.anchorKey) {
        const anchorKey = hoveredEntity.anchorKey;
        const footprint = hoveredBuilding ? getBuildingFootprint(hoveredBuilding.buildingTypeId) : null;
        if (footprint) {
          const [ax, ay] = anchorKey.split(",").map(Number);
          const p1 = toCanvas(ax, ay);
          const p2 = toCanvas(ax + footprint.w, ay);
          const p3 = toCanvas(ax + footprint.w, ay + footprint.h);
          const p4 = toCanvas(ax, ay + footprint.h);

          context.save();
          context.strokeStyle = getPlayerOutline(hoveredEntity.playerId);
          context.lineWidth = MINIMAP_BUILDING_HOVER_WIDTH;
          context.lineCap = "round";
          context.lineJoin = "round";
          context.beginPath();
          context.moveTo(p1.x, p1.y);
          context.lineTo(p2.x, p2.y);
          context.lineTo(p3.x, p3.y);
          context.lineTo(p4.x, p4.y);
          context.closePath();
          context.stroke();
          context.restore();
        }
      }

      // First pass: Draw non-landmark (emoji) icons
      (isoScale >= MINIMAP_EMOJI_ZOOM_THRESHOLD) && iconBuildings.forEach((event) => {
        if (event.x === undefined || event.y === undefined) return;
        const name = getBuildingName(event.buildingTypeId);
        const emoji = getBuildingEmoji(event.buildingTypeId);

        if (emoji && showBuildingOutlines) {
          const isTC = name.includes("Town Center");
          const isCastle = name.includes("Castle");
          const isBigIconShown = (isTC || isCastle) && showLandmarkIcons;

          if (isBigIconShown) return;

          const anchorX = Math.max(0, Math.min((sizeX ?? 120) - 1, Math.floor(event.x)));
          const anchorY = Math.max(0, Math.min((sizeY ?? 120) - 1, Math.floor(event.y)));
          const footprint = getBuildingFootprint(event.buildingTypeId);
          const baseX = Math.max(0, anchorX - Math.floor(footprint.w / 2));
          const baseY = Math.max(0, anchorY - Math.floor(footprint.h / 2));
          const centerTileX = baseX + footprint.w / 2;
          const centerTileY = baseY + footprint.h / 2;
          const center = toCanvas(centerTileX, centerTileY);
          const footprintScale = Math.max(MINIMAP_EMOJI_FOOTPRINT_MIN_SIZE, Math.min(footprint.w, footprint.h)) / 2;
          const iconSize = Math.max(minIconSize, isoScale * MINIMAP_ICON_SCALE_FACTOR) * footprintScale;
          const color = getPlayerColor(event.playerId);
          const outline = getPlayerOutline(event.playerId);
          const emojiSize = iconSize * MINIMAP_EMOJI_SCALE;
          const cacheKey = `${emoji}-${color}-${outline}-${Math.round(emojiSize)}`;

          let cachedCanvas = iconCacheRef.current.get(cacheKey);

          if (!cachedCanvas) {
            cachedCanvas = document.createElement("canvas");
            const offCtx = cachedCanvas.getContext("2d");
            if (offCtx) {
              const canvasDim = emojiSize * 2;
              cachedCanvas.width = canvasDim;
              cachedCanvas.height = canvasDim;

              offCtx.font = `bold ${emojiSize}px sans-serif`;
              offCtx.textAlign = "center";
              offCtx.textBaseline = "middle";

              // 1. Draw mask
              offCtx.globalCompositeOperation = "source-over";
              offCtx.fillText(emoji, emojiSize, emojiSize);

              // 2. Tint with player outline color
              offCtx.globalCompositeOperation = "source-in";
              offCtx.fillStyle = outline;
              offCtx.fillRect(0, 0, canvasDim, canvasDim);

              iconCacheRef.current.set(cacheKey, cachedCanvas);
            }
          }

          if (cachedCanvas) {
            context.globalAlpha = MINIMAP_EMOJI_ALPHA;
            context.drawImage(
              cachedCanvas,
              center.x - emojiSize,
              center.y - emojiSize
            );
            context.globalAlpha = 1.0;
          }
        }
      });

      // Second pass: Draw landmark icons (Town Centers and Castles) on top
      // These show regardless of other building icons as long as their specific filters are enabled
      iconBuildings.forEach((event) => {
        if (event.x === undefined || event.y === undefined) return;
        const name = getBuildingName(event.buildingTypeId);
        const isLandmark = name.includes("Town Center") || name.includes("Castle");

        if (isLandmark) {
          if (showLandmarkIcons) {
            const anchorX = Math.max(0, Math.min((sizeX ?? 120) - 1, Math.floor(event.x)));
            const anchorY = Math.max(0, Math.min((sizeY ?? 120) - 1, Math.floor(event.y)));
            const footprint = getBuildingFootprint(event.buildingTypeId);
            const baseX = Math.max(0, anchorX - Math.floor(footprint.w / 2));
            const baseY = Math.max(0, anchorY - Math.floor(footprint.h / 2));
            const centerTileX = baseX + footprint.w / 2;
            const centerTileY = baseY + footprint.h / 2;
            const center = toCanvas(centerTileX, centerTileY);
            const iconSize = Math.max(minIconSize, isoScale * MINIMAP_ICON_SCALE_FACTOR);

            const iconPath = name.includes("Castle") ? castlePath : townCenterPath;
            const color = getPlayerColor(event.playerId);
            const outline = getPlayerOutline(event.playerId);
            context.save();
            context.translate(center.x - iconSize / 2, center.y - iconSize * MINIMAP_LANDMARK_ICON_ANCHOR_Y);
            context.scale(iconSize / 100, iconSize / 100);
            context.fillStyle = color;
            context.lineWidth = MINIMAP_LANDMARK_ICON_BORDER_WIDTH;
            context.lineJoin = "round";
            context.strokeStyle = outline;
            context.stroke(iconPath);
            context.fill(iconPath);
            context.restore();
          }
        }
      });
    }

    const radius = isMobile ? MINIMAP_UNIT_RADIUS_MOBILE : MINIMAP_UNIT_RADIUS_DESKTOP;
    const borderWidth = isMobile ? MINIMAP_UNIT_BORDER_WIDTH_MOBILE : MINIMAP_UNIT_BORDER_WIDTH_DESKTOP;

    if (showUnits) {
      const visibleMoves: Array<{
        event: (typeof moveEvents)[number];
        pos: { x: number; y: number };
        fade: number;
      }> = [];
      for (let i = moveEvents.length - 1; i >= 0; i--) {
        const event = moveEvents[i];
        if (event.time > selectedTime) continue;
        const age = selectedTime - event.time;
        if (age > MINIMAP_UNIT_FADE_SECONDS) break;
        if (event.x === undefined || event.y === undefined) continue;

        const progress = Math.min(1, age / MINIMAP_UNIT_FADE_SECONDS);
        const fade = Math.max(0, 1 - Math.pow(progress, 5));
        visibleMoves.push({ event, pos: toCanvas(event.x, event.y), fade });
      }
      visibleMoves.reverse();

      // Connect consecutive move dots that share any unit ID (handles splits & merges).
      const lastMoveByUnit = new Map<string, number>();
      const hasOutgoingEdge = new Set<number>();
      const baseLineWidth = radius * 2;
      context.lineCap = "round";
      for (let idx = 0; idx < visibleMoves.length; idx++) {
        const { event, pos, fade } = visibleMoves[idx];
        const unitIds = event.unitIds;
        if (!unitIds || unitIds.length === 0) continue;

        const pid = event.playerId ?? 0;
        const connectedFrom = new Map<number, number>();
        for (const uid of unitIds) {
          const key = `${pid}:${uid}`;
          const prevIdx = lastMoveByUnit.get(key);
          if (prevIdx !== undefined && prevIdx !== idx) {
            connectedFrom.set(prevIdx, (connectedFrom.get(prevIdx) ?? 0) + 1);
          }
          lastMoveByUnit.set(key, idx);
        }

        if (connectedFrom.size > 0) {
          context.strokeStyle = getPlayerColor(event.playerId);
          for (const [prevIdx, sharedCount] of connectedFrom) {
            const prev = visibleMoves[prevIdx];
            hasOutgoingEdge.add(prevIdx);
            if (Math.hypot(pos.x - prev.pos.x, pos.y - prev.pos.y) < 1) continue;
            context.lineWidth = baseLineWidth * (1 + Math.log10(sharedCount));
            context.globalAlpha = Math.min(prev.fade, fade) * MINIMAP_UNIT_LINE_ALPHA;
            context.beginPath();
            context.moveTo(prev.pos.x, prev.pos.y);
            context.lineTo(pos.x, pos.y);
            context.stroke();
          }
        }
      }

      for (let idx = 0; idx < visibleMoves.length; idx++) {
        if (hasOutgoingEdge.has(idx)) continue;
        const { event, pos, fade } = visibleMoves[idx];
        const numUnits = event.unitIds?.length || 1;
        const scaledRadius = radius * (1 + Math.log10(numUnits));

        context.globalAlpha = fade * MINIMAP_UNIT_ALPHA;
        context.beginPath();
        context.fillStyle = getPlayerColor(event.playerId);
        context.arc(pos.x, pos.y, scaledRadius, 0, Math.PI * 2);
        context.fill();
        context.lineWidth = borderWidth;
        context.strokeStyle = getPlayerOutline(event.playerId);
        context.stroke();
      }

      context.globalAlpha = 1;
    }

    if (showGatherpoints) {
      for (let i = gatherpointEvents.length - 1; i >= 0; i--) {
        const event = gatherpointEvents[i];
        if (event.time > selectedTime) continue;
        const isActive = activeGatherpoints.has(event.id);
        if (!isActive) continue;
        const age = selectedTime - event.time;
        const fadeSeconds = MINIMAP_ACTIVE_GATHERPOINT_FADE_SECONDS;
        if (age > fadeSeconds) continue;

        if (event.x === undefined || event.y === undefined) continue;

        const progress = Math.min(1, age / fadeSeconds);
        const alpha = Math.max(0, 1 - Math.pow(progress, 10));
        const pos = toCanvas(event.x, event.y);

        context.globalAlpha = alpha;

        const poleHeight = radius * 3.5;
        const flagWidth = radius * 2.5;
        const flagHeight = radius * 1.5;

        // Draw the pole
        context.beginPath();
        context.moveTo(pos.x, pos.y);
        context.lineTo(pos.x, pos.y - poleHeight);
        context.strokeStyle = getPlayerOutline(event.playerId);
        context.lineWidth = borderWidth;
        context.stroke();

        // Draw the flag
        context.beginPath();
        context.moveTo(pos.x, pos.y - poleHeight);
        context.lineTo(pos.x + flagWidth, pos.y - poleHeight + flagHeight / 2);
        context.lineTo(pos.x, pos.y - poleHeight + flagHeight);
        context.closePath();

        context.fillStyle = getPlayerColor(event.playerId);
        context.fill();
        context.stroke();
      }

      context.globalAlpha = 1;
    }

    if (showFlares) {
      for (let i = flareEvents.length - 1; i >= 0; i--) {
        const event = flareEvents[i];
        if (event.time > selectedTime) continue;
        const age = selectedTime - event.time;
        if (age > MINIMAP_FLARE_FADE_SECONDS) break;

        if (event.x === undefined || event.y === undefined) continue;

        const progress = Math.min(1, age / MINIMAP_FLARE_FADE_SECONDS);
        const alpha = Math.max(0, 1 - Math.pow(progress, 3));
        const pos = toCanvas(event.x, event.y);

        context.save();
        context.globalAlpha = alpha;
        context.lineCap = "round";

        context.beginPath();
        context.moveTo(pos.x - MINIMAP_FLARE_SIZE, pos.y - MINIMAP_FLARE_SIZE);
        context.lineTo(pos.x + MINIMAP_FLARE_SIZE, pos.y + MINIMAP_FLARE_SIZE);
        context.moveTo(pos.x + MINIMAP_FLARE_SIZE, pos.y - MINIMAP_FLARE_SIZE);
        context.lineTo(pos.x - MINIMAP_FLARE_SIZE, pos.y + MINIMAP_FLARE_SIZE);

        // Thicker outline/shadow matching player outline color
        context.strokeStyle = getPlayerOutline(event.playerId);
        context.lineWidth = MINIMAP_FLARE_OUTLINE_WIDTH;
        context.stroke();

        // Foreground X stroke
        context.strokeStyle = getPlayerColor(event.playerId);
        context.lineWidth = MINIMAP_FLARE_WIDTH;
        context.stroke();

        context.restore();
      }

      context.globalAlpha = 1;
    }

    const renderedKings: Array<{
      x: number;
      y: number;
      radius: number;
      playerId: number;
      label: string;
      anchorKey?: string;
    }> = [];

    if (showKings && kingTracks.length > 0) {
      const landmarkBaseSize = Math.max(minIconSize, isoScale * MINIMAP_ICON_SCALE_FACTOR);

      for (const track of kingTracks) {
        if (!isVisiblePlayer(track.playerId)) continue;
        if (track.eliminatedAt !== undefined && selectedTime >= track.eliminatedAt) {
          continue;
        }
        const segs = track.segments;
        if (!segs || segs.length === 0) continue;

        let seg = segs[segs.length - 1];
        if (selectedTime <= segs[0].startTime) {
          seg = segs[0];
        } else if (selectedTime < seg.endTime) {
          let lo = 0;
          let hi = segs.length - 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const candidate = segs[mid];
            if (selectedTime < candidate.startTime) {
              hi = mid - 1;
            } else if (selectedTime > candidate.endTime) {
              lo = mid + 1;
            } else {
              seg = candidate;
              break;
            }
          }
        }

        let kx: number;
        let ky: number;
        if (selectedTime <= seg.startTime) {
          kx = seg.x0;
          ky = seg.y0;
        } else if (selectedTime >= seg.endTime) {
          kx = seg.x1;
          ky = seg.y1;
        } else {
          const span = seg.endTime - seg.startTime;
          const t = span > 1e-6 ? (selectedTime - seg.startTime) / span : 1;
          kx = seg.x0 + (seg.x1 - seg.x0) * t;
          ky = seg.y0 + (seg.y1 - seg.y0) * t;
        }

        if (kx < 0 || ky < 0 || kx > (sizeX ?? 120) || ky > (sizeY ?? 120)) continue;

        const isGarrisoned = seg.garrisonedBuildingId !== undefined;
        let centerPos: { x: number; y: number };
        let kingIconSize: number;
        let label = "King";
        let matchedAnchorKey: string | undefined;

        if (isGarrisoned) {
          const tileKey = `${Math.floor(kx)},${Math.floor(ky)}`;
          matchedAnchorKey = tileToAnchor.get(tileKey);
          const liveBuilding = matchedAnchorKey ? anchorToEvent.get(matchedAnchorKey) : undefined;
          const bSourceX = liveBuilding?.x ?? kx;
          const bSourceY = liveBuilding?.y ?? ky;
          const bTypeId = liveBuilding?.buildingTypeId ?? seg.garrisonedBuildingTypeId;
          const bName = bTypeId !== undefined ? getBuildingName(bTypeId) : "";
          const isLandmark = bName.includes("Town Center") || bName.includes("Castle");

          if (bTypeId !== undefined) {
            const anchorX = Math.max(0, Math.min((sizeX ?? 120) - 1, Math.floor(bSourceX)));
            const anchorY = Math.max(0, Math.min((sizeY ?? 120) - 1, Math.floor(bSourceY)));
            const footprint = getBuildingFootprint(bTypeId);
            const baseX = Math.max(0, anchorX - Math.floor(footprint.w / 2));
            const baseY = Math.max(0, anchorY - Math.floor(footprint.h / 2));
            centerPos = toCanvas(baseX + footprint.w / 2, baseY + footprint.h / 2);
          } else {
            centerPos = toCanvas(kx, ky);
          }

          if (isLandmark) {
            centerPos = {
              x: centerPos.x,
              y: centerPos.y - landmarkBaseSize * (MINIMAP_LANDMARK_ICON_ANCHOR_Y - 0.6),
            };
          }

          kingIconSize = landmarkBaseSize * MINIMAP_KING_ICON_SCALE;
          label = bName && bName !== "Unknown Building" ? `King (${bName})` : "King (Garrisoned)";
        } else {
          centerPos = toCanvas(kx, ky);
          kingIconSize = landmarkBaseSize * MINIMAP_KING_ICON_SCALE;
        }

        const color = getPlayerColor(track.playerId);
        const outline = getPlayerOutline(track.playerId);

        context.save();
        context.translate(centerPos.x - kingIconSize / 2, centerPos.y - kingIconSize / 2);
        context.scale(kingIconSize / 100, kingIconSize / 100);
        context.fillStyle = color;
        context.lineWidth = MINIMAP_LANDMARK_ICON_BORDER_WIDTH;
        context.lineJoin = "round";
        context.strokeStyle = outline;
        context.stroke(kingCrownPath);
        context.fill(kingCrownPath);
        context.restore();

        renderedKings.push({
          x: centerPos.x,
          y: centerPos.y,
          radius: Math.max(8, kingIconSize * 0.45),
          playerId: track.playerId,
          label,
          anchorKey: matchedAnchorKey,
        });
      }
    }

    entityLookupRef.current = {
      tileToAnchor: tileToAnchor,
      buildings: anchorToEvent,
      kings: renderedKings,
      isoScale,
      isoOriginX,
      isoOriginY,
      sizeX: sizeX ?? 120,
      sizeY: sizeY ?? 120,
    };
  }, [
    buildingData,
    mapInfo,
    replay,
    mapPan,
    mapZoom,
    selectedTime,
    showBuildingOutlines,
    showBuildingIcons,
    showLandmarkIcons,
    showKings,
    kingTracks,
    showBuildings,
    showFarms,
    showUnits,
    showResources,
    showRelics,
    showAnimals,
    showTerrain,
    realisticMode,
    realisticTerrainVersion,
    showObstacles,
    mapCliffs,
    cliffFacets,
    showGatherpoints,
    showFlares,
    moveEvents,
    playerFilterKey,
    isVisiblePlayer,
    gatherpointEvents,
    flareEvents,
    activeGatherpoints,
    hoveredEntity,
    getPlayerColor,
    getPlayerOutline,
    isFullscreen,
    isMobile,
    resizeKey,
    onCachedCanvasesReady,
    error,
  ]);

  return (
    <section
      className={`panel-dark flex flex-col p-4 pb-6 gap-2 justify-center ${isFullscreen
        ? `fixed inset-0 z-[100] rounded-none`
        : "rounded-3xl"
        }`}
      style={isFullscreen ? { border: "none", outline: "none", boxShadow: "none" } : {}}
    >
      {(isFullscreen || (!loading && !error)) && (
        <div className="flex md:hidden items-start justify-between gap-2">
          {!error && (
            <div className="flex items-center gap-2">
              {filters}
            </div>
          )}
          {fullscreenButton("ml-auto")}
        </div>
      )}
      <div
        className={`minimap-canvas-viewport relative w-full ${isFullscreen ? "flex-1 min-h-0 mx-auto" : "box-content pt-4 aspect-[2/1]"
          }`}
        ref={mapContainerRef}
        style={{
          touchAction: isFullscreen || canPan ? "none" : "pan-y",
        }}
        onPointerDown={(event) => {
          activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

          const pointerCount = activePointersRef.current.size;

          if (pointerCount === 1) {
            const now = performance.now();
            const rect = event.currentTarget.getBoundingClientRect();
            const cursorX = event.clientX - rect.left;
            const cursorY = event.clientY - rect.top;

            if (lastTapRef.current && now - lastTapRef.current.time < 300) {
              const dx = cursorX - lastTapRef.current.x;
              const dy = cursorY - lastTapRef.current.y;
              if (Math.hypot(dx, dy) < 30) {
                handleZoom(cursorX, cursorY, MINIMAP_ZOOM_FACTOR);
                lastTapRef.current = null;
                setHoveredEntity(null);
                event.preventDefault();
                return;
              }
            }
            lastTapRef.current = { time: now, x: cursorX, y: cursorY };

            // Check building at pointer location immediately on tap/touch down
            updateHoveredEntity(event.clientX, event.clientY);

            if (isFullscreen || canPan) {
              try {
                (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
              } catch { }
            }
            isDraggingRef.current = false;
            dragStartPosRef.current = { x: event.clientX, y: event.clientY };
            lastPointerRef.current = { x: event.clientX, y: event.clientY };
          } else if (pointerCount >= 2) {
            lastTapRef.current = null;
            isDraggingRef.current = false;
            lastPointerRef.current = null;
            dragStartPosRef.current = null;
            setHoveredEntity(null);

            event.preventDefault();
            for (const pid of activePointersRef.current.keys()) {
              try {
                (event.currentTarget as HTMLElement).setPointerCapture(pid);
              } catch { }
            }

            const points = Array.from(activePointersRef.current.values());
            const p1 = points[0];
            const p2 = points[1];
            const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            const center = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
            pinchStateRef.current = { lastDistance: dist, lastCenter: center };
          }
        }}
        onPointerMove={(event) => {
          if (activePointersRef.current.has(event.pointerId)) {
            activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          }

          const pointerCount = activePointersRef.current.size;

          if (pointerCount >= 2 && pinchStateRef.current) {
            event.preventDefault();
            const points = Array.from(activePointersRef.current.values());
            const p1 = points[0];
            const p2 = points[1];
            const newDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            const newCenter = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

            if (pinchStateRef.current.lastDistance > 10 && newDist > 10) {
              const zoomFactor = newDist / pinchStateRef.current.lastDistance;
              handlePinchZoom(pinchStateRef.current.lastCenter, newCenter, zoomFactor);
              pinchStateRef.current = {
                lastDistance: newDist,
                lastCenter: newCenter,
              };
            }
            setHoveredEntity(null);
            return;
          }

          if ((isFullscreen || canPan) && dragStartPosRef.current && !isDraggingRef.current) {
            const totalDist = Math.hypot(
              event.clientX - dragStartPosRef.current.x,
              event.clientY - dragStartPosRef.current.y
            );
            if (totalDist > 6) {
              isDraggingRef.current = true;
              setHoveredEntity(null);
            }
          }

          if (isDraggingRef.current && lastPointerRef.current) {
            const dx = event.clientX - lastPointerRef.current.x;
            const dy = event.clientY - lastPointerRef.current.y;
            lastPointerRef.current = { x: event.clientX, y: event.clientY };
            const nextPan = clampPan({ x: mapPanRef.current.x + dx, y: mapPanRef.current.y + dy }, mapZoomRef.current);
            mapPanRef.current = nextPan;
            setMapPan(nextPan);
          }

          if (!isDraggingRef.current && pointerCount <= 1) {
            updateHoveredEntity(event.clientX, event.clientY);
          }
        }}
        onPointerUp={(event) => {
          activePointersRef.current.delete(event.pointerId);
          try {
            if ((event.currentTarget as HTMLElement).hasPointerCapture?.(event.pointerId)) {
              (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
            }
          } catch { }

          const remainingCount = activePointersRef.current.size;
          if (remainingCount === 0) {
            if (!isDraggingRef.current && dragStartPosRef.current) {
              const totalDist = Math.hypot(
                event.clientX - dragStartPosRef.current.x,
                event.clientY - dragStartPosRef.current.y
              );
              if (totalDist <= 10) {
                updateHoveredEntity(event.clientX, event.clientY);
              }
            }
            isDraggingRef.current = false;
            lastPointerRef.current = null;
            dragStartPosRef.current = null;
            pinchStateRef.current = null;
          } else if (remainingCount === 1) {
            pinchStateRef.current = null;
            const [remainingPointer] = Array.from(activePointersRef.current.values());
            lastPointerRef.current = { x: remainingPointer.x, y: remainingPointer.y };
            dragStartPosRef.current = { x: remainingPointer.x, y: remainingPointer.y };
            isDraggingRef.current = true;
          }
        }}
        onPointerCancel={(event) => {
          activePointersRef.current.delete(event.pointerId);
          try {
            if ((event.currentTarget as HTMLElement).hasPointerCapture?.(event.pointerId)) {
              (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
            }
          } catch { }

          const remainingCount = activePointersRef.current.size;
          if (remainingCount === 0) {
            isDraggingRef.current = false;
            lastPointerRef.current = null;
            dragStartPosRef.current = null;
            pinchStateRef.current = null;
          } else if (remainingCount === 1) {
            pinchStateRef.current = null;
            const [remainingPointer] = Array.from(activePointersRef.current.values());
            lastPointerRef.current = { x: remainingPointer.x, y: remainingPointer.y };
            dragStartPosRef.current = { x: remainingPointer.x, y: remainingPointer.y };
            isDraggingRef.current = true;
          }
        }}
        onPointerLeave={(event) => {
          try {
            if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) {
              activePointersRef.current.delete(event.pointerId);
              if (activePointersRef.current.size === 0) {
                isDraggingRef.current = false;
                lastPointerRef.current = null;
                dragStartPosRef.current = null;
                pinchStateRef.current = null;
              }
            }
          } catch {
            activePointersRef.current.delete(event.pointerId);
            if (activePointersRef.current.size === 0) {
              isDraggingRef.current = false;
              lastPointerRef.current = null;
              dragStartPosRef.current = null;
              pinchStateRef.current = null;
            }
          }
          if (event.pointerType !== "touch") {
            setHoveredEntity(null);
          }
        }}
      >
        {!error && (
          <div className={`absolute inset-0 overflow-hidden ${isFullscreen ? "rounded-xl" : "rounded-2xl"} ${loading ? "invisible" : ""}`}>
            <canvas ref={canvasRef} className="h-full w-full" />
          </div>
        )}

        {!loading && !error && (
          <div
            className="absolute hidden md:flex left-2 top-2 z-20 items-center gap-2"
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onPointerMove={(e) => {
              e.stopPropagation();
              setHoveredEntity(null);
            }}
          >
            {filters}
          </div>
        )}
        {!loading && (
          <div
            className="absolute hidden md:flex right-2 top-2 z-20 items-center gap-2"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerMove={(e) => {
              e.stopPropagation();
              setHoveredEntity(null);
            }}
          >
            {!error && fullscreenButton()}
          </div>
        )}
        {!loading && !error && replay && (
          <>
            <div
              className="absolute right-1 md:right-2 bottom-2 z-10 flex flex-col gap-2 w-9"
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onPointerMove={(e) => {
                e.stopPropagation();
                setHoveredEntity(null);
              }}
            >
              <div className="pointer-events-auto w-full select-none flex flex-col">
                <button
                  type="button"
                  className="minimap-zoom-btn flex h-9 items-center justify-center rounded-t-lg transition bg-[color:var(--panel)]/90 hover:bg-[color:var(--panel-strong)] text-[color:var(--foreground)] border border-[color:var(--btn-border)] backdrop-blur-md cursor-pointer outline-none"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    const canvas = canvasRef.current;
                    if (!canvas) return;
                    const rect = canvas.getBoundingClientRect();
                    handleZoom(rect.width / 2, rect.height / 2, MINIMAP_ZOOM_FACTOR);
                  }}
                  title="Zoom in"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round">
                    <line x1="8" y1="2.5" x2="8" y2="13.5" />
                    <line x1="2.5" y1="8" x2="13.5" y2="8" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="minimap-zoom-btn flex h-9 items-center justify-center rounded-b-lg transition bg-[color:var(--panel)]/90 hover:bg-[color:var(--panel-strong)] text-[color:var(--foreground)] border border-[color:var(--btn-border)] backdrop-blur-md cursor-pointer outline-none"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    const canvas = canvasRef.current;
                    if (!canvas) return;
                    const rect = canvas.getBoundingClientRect();
                    handleZoom(rect.width / 2, rect.height / 2, 1 / MINIMAP_ZOOM_FACTOR);
                  }}
                  title="Zoom out"
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round">
                    <line x1="2.5" y1="8" x2="13.5" y2="8" />
                  </svg>
                </button>
              </div>
            </div>
          </>
        )}

        {loading && (
          <div className="absolute inset-0 z-50 flex items-center justify-center rounded-2xl">
            <div className="flex w-full max-w-md flex-col gap-6 px-10">
              <div className="flex items-center justify-between text-sm font-semibold tracking-wide">
                <span className="text-[color:var(--accent)] uppercase">
                  Loading replay...
                </span>
                <span className="tabular-nums text-[color:var(--muted)]">
                  {Math.round(((loadingStep + 1) / LOADING_STEP_COUNT) * 100)}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5 ring-1 ring-white/5">
                <div
                  className="h-full bg-gradient-to-r from-[color:var(--accent)] to-amber-200"
                  style={{ width: `${((loadingStep + 1) / LOADING_STEP_COUNT) * 100}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl">
            <div className="w-full max-w-lg px-10 flex flex-col items-center gap-4 text-center">
              <div className="space-y-1">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[color:var(--accent)]">
                  Error loading replay
                </h3>
                <p className="text-base font-medium text-[color:var(--foreground)] opacity-90">
                  {error}
                </p>
              </div>
            </div>
          </div>
        )}

        {hoveredEntity && (
          <div
            className="pointer-events-none fixed z-[110] rounded-lg border border-[color:var(--panel-strong)] bg-[color:var(--panel)] p-2 text-xs shadow-xl animate-in fade-in zoom-in duration-100"
            style={{
              left: tooltipPos.x + 10,
              top: tooltipPos.y - 60,
            }}
          >
            <div className="flex items-center gap-2">
              {(hoveredEntity.color || hoveredEntity.playerId !== undefined) && (
                <span
                  className="h-2 w-2 rounded-full border border-black/30"
                  style={{ background: hoveredEntity.color ?? getPlayerColor(hoveredEntity.playerId) }}
                ></span>
              )}
              <span className="font-bold text-[color:var(--foreground)]">{hoveredEntity.name}</span>
            </div>
            <div className="mt-0.5 font-medium text-[color:var(--foreground)] opacity-80">
              {hoveredEntity.subtitle ?? (
                hoveredEntity.playerId !== undefined
                  ? (players.find((p) => p.id === hoveredEntity.playerId)?.name ?? (hoveredEntity.playerId === 0 ? "Gaia" : ""))
                  : ""
              )}
            </div>
          </div>
        )}
      </div>
      <div className={`flex items-center gap-4 ${isFullscreen ? "w-full max-w-7xl mx-auto" : ""}`}>
        <button
          ref={playButtonRef}
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[color:var(--btn-subtle-bg)] text-[color:var(--foreground)] transition hover:bg-[color:var(--btn-subtle-bg-hover)] hover:scale-105 active:scale-95 cursor-pointer"
          onClick={() => {
            if (selectedTime >= duration - 1) {
              setSelectedTime(0);
              setIsPlaying(true);
            } else {
              setIsPlaying(!isPlaying);
            }
          }}
          title={isPlaying ? "Pause" : "Play"}
        >
          {isPlaying ? (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
              <rect x="3" y="2" width="4" height="12" />
              <rect x="9" y="2" width="4" height="12" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
              <path d="M4 2v12l10-6z" />
            </svg>
          )}
        </button>
        <div className="flex-1 relative h-10 flex items-center group">
          <input
            id="time-scrubber"
            name="time-scrubber"
            type="range"
            min={0}
            max={duration}
            value={selectedTime}
            className="w-full cursor-pointer outline-none"
            style={{
              ["--progress" as string]: `${duration > 0 ? (selectedTime / duration) * 100 : 0}%`,
            }}
            tabIndex={-1}
            onChange={(event) => setSelectedTime(Number(event.target.value))}
          />
          <div className="absolute bottom-0 left-0 text-[10px] font-medium tabular-nums text-[color:var(--muted)] pointer-events-none translate-y-1.5">
            {formatClock(selectedTime)} / {formatClock(duration)}
          </div>
        </div>
        <Select
          options={PLAYBACK_SPEEDS.map((speed) => ({
            id: speed,
            label: speed === 0 ? `${Number(gameSpeed.toFixed(1))}x` : `${speed}x`,
          }))}
          selectedId={playbackSpeed}
          onSelect={(speed) => {
            if (typeof speed === "number") setPlaybackSpeed(speed);
          }}
          align="right"
          direction="up"
          className="w-[72px] shrink-0"
        />
      </div>
    </section>
  );
}
