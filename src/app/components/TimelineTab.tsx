"use client";

import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { Select, type SelectOption } from "./Select";
import { Toggle } from "./Toggle";
import { PlayerHeader } from "./PlayerHeader";
import { getCivName } from "@/lib/civMappings";
import { getUnitName, getBuildingName, isEconomic } from "@/lib/entityMappings";
import { getTechName } from "@/lib/techMappings";
import { type TimelineEvent, type TimelineEventCategory, type PlayerSummary, type PlayerStats } from "@/lib/replayProcessor";
import {
  PRESET_BUILD_ORDERS,
  findPresetById,
} from "@/lib/presetBuildOrders";

const EARLY_MARKER_INTERVAL = 60;
const EARLY_MARKER_COUNT = 20;
const TIMELINE_MARKER_INTERVAL = 300;
const TIMELINE_PX_PER_SECOND = 2;
const TIMELINE_CONSOLIDATION_WINDOW_SECONDS = 6;

function consolidateEvents(events: TimelineEvent[], windowSeconds: number = TIMELINE_CONSOLIDATION_WINDOW_SECONDS) {
  if (events.length === 0) return [];

  const consolidated: (TimelineEvent & {
    count: number;
    hasMilitary?: boolean;
    hasMarket?: boolean;
    items: Map<string, { count: number; category: TimelineEventCategory }>;
    label?: string;
  })[] = [];

  const activeGroups = new Map<string, (typeof consolidated)[number]>();

  for (const event of events) {
    const identity =
      event.category === "market" || event.category === "research"
        ? "tech-market"
        : event.category;
    const current = activeGroups.get(identity);

    const amount = typeof event.raw?.amount === "number" && event.raw.amount > 0
      ? event.raw.amount
      : 1;

    let itemLabel = (event.raw?.label as string) || event.type || "Unknown Event";
    if (event.category === "build" && event.buildingTypeId !== undefined) {
      itemLabel = getBuildingName(event.buildingTypeId);
    } else if (event.category === "train" && event.unitTypeId !== undefined) {
      itemLabel = getUnitName(event.unitTypeId);
    } else if (event.category === "research" && event.techId !== undefined) {
      itemLabel = getTechName(event.techId);
    } else if (event.category === "market") {
      if (event.raw?.label && typeof event.raw.label === "string") {
        itemLabel = event.raw.label;
      } else {
        const resourceMap: Record<number, string> = {
          0: "Food",
          1: "Wood",
          2: "Stone",
        };
        const resourceId = typeof event.raw?.resourceId === "number" ? event.raw.resourceId : undefined;
        const resourceName = resourceId !== undefined ? (resourceMap[resourceId] ?? `Resource ${resourceId}`) : "Resource";
        const actionName =
          event.type?.toLowerCase() === "buy"
            ? "Buy"
            : event.type?.toLowerCase() === "sell"
              ? "Sell"
              : (event.type || "Market");
        itemLabel = `${actionName} ${resourceName}`;
      }
    }

    const isMil = event.category === "train" && !isEconomic(itemLabel);

    if (current && event.time - current.time <= windowSeconds) {
      current.count += amount;
      const existing = current.items.get(itemLabel);
      if (existing) {
        existing.count += amount;
      } else {
        current.items.set(itemLabel, { count: amount, category: event.category });
      }
      if (isMil) current.hasMilitary = true;
      if (event.category === "market") current.hasMarket = true;
    } else {
      const newGroup = {
        ...event,
        count: amount,
        hasMilitary: isMil,
        hasMarket: event.category === "market",
        items: new Map([[itemLabel, { count: amount, category: event.category }]]),
      };
      consolidated.push(newGroup);
      activeGroups.set(identity, newGroup);
    }
  }

  for (const group of consolidated) {
    const parts = Array.from(group.items.entries()).map(([name, item]) => {
      if (item.category === "market") {
        // If the preset label already has an amount (e.g. "Sell 100 Wood"), use it as is
        if (/\d+/.test(name)) {
          return item.count > 1 ? `${name} x${item.count}` : name;
        }
        const spaceIdx = name.indexOf(" ");
        const totalAmount = item.count >= 100 ? item.count : item.count * 100;
        if (spaceIdx !== -1) {
          const action = name.slice(0, spaceIdx);
          const resource = name.slice(spaceIdx + 1);
          return `${action} ${totalAmount} ${resource}`;
        }
        return `${name} ${totalAmount}`;
      }
      return (item.count > 1 && item.category !== "research") ? `${name} x${item.count}` : name;
    });
    group.label = parts.join(" + ");
  }

  return consolidated.sort((a, b) => a.time - b.time);
}

interface TimelineTabProps {
  players: PlayerSummary[];
  events: TimelineEvent[];
  duration: number;
  timelineStats: PlayerStats[];
  selectedTime: number;
  getPlayerColor: (playerId?: number) => string;
  formatClock: (seconds: number) => string;
  focusPlayerRequest?: { id: number; key: number } | null;
}

export function TimelineTab({
  players,
  events,
  duration,
  timelineStats,
  selectedTime,
  getPlayerColor,
  formatClock,
  focusPlayerRequest,
}: TimelineTabProps) {
  const defaultLeft = useMemo(() => {
    if (players.length > 0) return `player-${players[0].id}`;
    return null;
  }, [players]);

  const defaultRight = useMemo(() => {
    if (players.length > 1) return `player-${players[1].id}`;
    if (PRESET_BUILD_ORDERS.length > 0) return PRESET_BUILD_ORDERS[0].id;
    return null;
  }, [players]);

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [selectedRight, setSelectedRight] = useState<string | null>(null);
  const [timelineShowBuildings, setTimelineShowBuildings] = useState(true);
  const [timelineShowUnits, setTimelineShowUnits] = useState(true);
  const [timelineShowResearch, setTimelineShowResearch] = useState(true);

  // Validate or fall back to default if selection is not explicitly set or no longer valid
  const leftSelection = useMemo(() => {
    if (selectedLeft) {
      if (selectedLeft.startsWith("preset-")) {
        if (findPresetById(selectedLeft)) return selectedLeft;
      } else {
        const pId = Number(selectedLeft.replace("player-", ""));
        if (players.some((p) => p.id === pId)) return selectedLeft;
      }
    }
    return defaultLeft;
  }, [selectedLeft, defaultLeft, players]);

  const rightSelection = useMemo(() => {
    if (selectedRight) {
      if (selectedRight.startsWith("preset-")) {
        if (findPresetById(selectedRight)) return selectedRight;
      } else {
        const pId = Number(selectedRight.replace("player-", ""));
        if (players.some((p) => p.id === pId)) return selectedRight;
      }
    }
    return defaultRight;
  }, [selectedRight, defaultRight, players]);

  // Unified select options: players from replay + preset build orders
  const selectOptions: SelectOption<string>[] = useMemo(() => {
    const playerOptions: SelectOption<string>[] = players.map((p, index) => ({
      id: `player-${p.id}`,
      label: p.name,
      color: getPlayerColor(p.id),
      dividerLabel: index === 0 ? "PLAYERS" : undefined,
    }));

    const presetOptions: SelectOption<string>[] = PRESET_BUILD_ORDERS.map((preset, index) => ({
      id: preset.id,
      label: preset.name,
      icon: "📋",
      dividerAbove: index === 0 && playerOptions.length > 0,
      dividerLabel: index === 0 && playerOptions.length > 0 ? "PRESET BUILD ORDERS" : undefined,
    }));

    return [...playerOptions, ...presetOptions];
  }, [players, getPlayerColor]);

  const selectLeft = useCallback((value: string) => {
    setSelectedLeft(value);
    if (value === rightSelection && selectOptions.length > 1) {
      const alternate = selectOptions.find((o) => o.id !== value)?.id ?? value;
      setSelectedRight(alternate);
    }
  }, [rightSelection, selectOptions]);

  const lastFocusKeyRef = useRef<number | null>(null);
  useEffect(() => {
    if (!focusPlayerRequest || lastFocusKeyRef.current === focusPlayerRequest.key) return;
    lastFocusKeyRef.current = focusPlayerRequest.key;
    const target = `player-${focusPlayerRequest.id}`;
    if (!players.some((p) => p.id === focusPlayerRequest.id)) return;
    selectLeft(target);
  }, [focusPlayerRequest, players, selectLeft]);

  // Compute maximum timestamp for currently selected presets and duration so timeline scales seamlessly
  const timelineDuration = useMemo(() => {
    let maxTime = duration;
    const selectedPresetIds = [leftSelection, rightSelection].filter(
      (id): id is string => typeof id === "string" && id.startsWith("preset-")
    );

    for (const presetId of selectedPresetIds) {
      const preset = findPresetById(presetId);
      if (preset && preset.maxTime > maxTime) {
        maxTime = preset.maxTime;
      }
    }
    return maxTime;
  }, [duration, leftSelection, rightSelection]);

  const timelineHeight = useMemo(() => timelineDuration * TIMELINE_PX_PER_SECOND, [timelineDuration]);

  const timelineMarkers = useMemo(() => {
    const markers: number[] = [];
    const earlyDurationSeconds = EARLY_MARKER_INTERVAL * EARLY_MARKER_COUNT;
    const earlyLimit = Math.min(timelineDuration, earlyDurationSeconds);

    for (let t = EARLY_MARKER_INTERVAL; t <= earlyLimit; t += EARLY_MARKER_INTERVAL) {
      markers.push(t);
    }

    const startLater =
      Math.floor(earlyDurationSeconds / TIMELINE_MARKER_INTERVAL) * TIMELINE_MARKER_INTERVAL +
      TIMELINE_MARKER_INTERVAL;
    for (let t = startLater; t <= timelineDuration; t += TIMELINE_MARKER_INTERVAL) {
      markers.push(t);
    }

    return markers;
  }, [timelineDuration]);

  // Memoize event filtering and consolidation for both columns
  const columnData = useMemo(() => {
    const filterAndConsolidate = (pe: TimelineEvent[]) => ({
      research: consolidateEvents(pe.filter((e) => (e.category === "research" || e.category === "market") && timelineShowResearch)),
      builds: consolidateEvents(pe.filter((e) => e.category === "build" && timelineShowBuildings && !e.raw?.isInitial)),
      trains: consolidateEvents(pe.filter((e) => e.category === "train" && timelineShowUnits && !e.raw?.isInitial)),
    });

    const getData = (selectionId: string | null) => {
      if (!selectionId) return null;

      // Preset Build Order
      if (selectionId.startsWith("preset-")) {
        const preset = findPresetById(selectionId);
        if (!preset) return null;

        const feudalTime = preset.ageTimings.Feudal;
        const castleTime = preset.ageTimings.Castle;
        const darkAgeEnd = feudalTime !== undefined ? Math.max(0, feudalTime - 130) : undefined;
        const presetSpans: { start: number; end: number; label: string; footer?: string }[] = [];
        let villCount = 3;
        if (darkAgeEnd !== undefined && darkAgeEnd > 0) {
          let prevEnd = 0;
          const FOOD_TYPES = new Set(["sheep", "boar", "hunt", "berries", "chickens", "fish", "farm", "farms"]);
          const WOOD_TYPES = new Set(["wood", "straggler trees"]);
          const darkResourceCounts = new Map<string, number>([["food", 3]]);
          for (const ev of preset.events) {
            if (ev.time > darkAgeEnd + 1) break;
            const rawLabel = String(ev.raw?.label ?? ev.type ?? "");
            const isVill = ev.category === "train" && rawLabel.toLowerCase().includes("villager");
            const isLoom = ev.category === "research" && rawLabel.toLowerCase() === "loom";
            if (!isVill && !isLoom) continue;
            const amount = typeof ev.raw?.amount === "number" && ev.raw.amount > 0 ? ev.raw.amount : 1;
            if (isVill) {
              const parenMatch = rawLabel.match(/\(([^)]+)\)/);
              if (parenMatch) {
                const parts = parenMatch[1].split("→").map((p) => p.trim().toLowerCase());
                const rawDest = parts[parts.length - 1];
                const dest = FOOD_TYPES.has(rawDest) ? "food" : WOOD_TYPES.has(rawDest) ? "wood" : rawDest;
                if (dest) darkResourceCounts.set(dest, (darkResourceCounts.get(dest) ?? 0) + amount);
              }
            }
            for (let k = 0; k < amount; k++) {
              const start = Math.max(ev.time, prevEnd);
              const end = Math.min(start + 25, darkAgeEnd);
              if (end > start) {
                let spanLabel: string;
                if (isLoom) {
                  spanLabel = "Loom";
                } else if (rawLabel.includes("#")) {
                  spanLabel = rawLabel;
                } else {
                  villCount++;
                  spanLabel = `Villager #${villCount}`;
                }
                presetSpans.push({
                  start,
                  end,
                  label: spanLabel,
                });
                prevEnd = end;
              }
            }
          }
          if (feudalTime !== undefined && feudalTime > darkAgeEnd) {
            const order = ["wood", "food", "gold", "stone"];
            const summaryLines = Array.from(darkResourceCounts.entries())
              .filter(([, count]) => count > 0)
              .sort(([a], [b]) => {
                const ia = order.indexOf(a);
                const ib = order.indexOf(b);
                return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
              })
              .map(([res, count]) => `${count} on ${res}`);
            const feudalFooter =
              summaryLines.length > 0
                ? `${summaryLines.join("\n")}\n${villCount} total villagers at start of Feudal`
                : undefined;
            presetSpans.push({
              start: darkAgeEnd,
              end: feudalTime,
              label: "Feudal Age",
              footer: feudalFooter,
            });
          }
        }

        if (feudalTime !== undefined) {
          const castleResearchStart =
            castleTime !== undefined ? Math.max(feudalTime, castleTime - 160) : Infinity;
          let prevEnd = feudalTime;
          for (const ev of preset.events) {
            if (ev.time < feudalTime - 1) continue;
            if (ev.time > castleResearchStart + 1) break;
            const rawLabel = String(ev.raw?.label ?? ev.type ?? "");
            const lower = rawLabel.toLowerCase();
            const isVill = ev.category === "train" && lower.includes("villager");
            const isLoom = ev.category === "research" && lower === "loom";
            const isTownWatch = ev.category === "research" && lower === "town watch";
            const isWheelbarrow = ev.category === "research" && lower === "wheelbarrow";
            if (!isVill && !isLoom && !isTownWatch && !isWheelbarrow) continue;
            const durationSec = isWheelbarrow ? 75 : 25;
            const amount = typeof ev.raw?.amount === "number" && ev.raw.amount > 0 ? ev.raw.amount : 1;
            for (let k = 0; k < amount; k++) {
              const start = Math.max(ev.time, prevEnd);
              const end =
                castleTime !== undefined
                  ? Math.min(start + durationSec, castleResearchStart)
                  : start + durationSec;
              if (end > start) {
                let spanLabel: string;
                if (isLoom || isTownWatch || isWheelbarrow) {
                  spanLabel = rawLabel;
                } else if (rawLabel.includes("#")) {
                  spanLabel = rawLabel;
                } else {
                  villCount++;
                  spanLabel = `Villager #${villCount}`;
                }
                presetSpans.push({
                  start,
                  end,
                  label: spanLabel,
                });
                prevEnd = end;
              }
            }
          }
          if (castleTime !== undefined && castleTime > castleResearchStart) {
            presetSpans.push({
              start: castleResearchStart,
              end: castleTime,
              label: "Castle Age",
              footer: `${villCount} total villagers at start of Castle`,
            });
          }
        }

        return {
          name: preset.name,
          color: undefined,
          civ: preset.description,
          ageTimings: preset.ageTimings,
          tcBusySpans: presetSpans,
          tcIdleEnd: undefined as number | undefined,
          resignTime: undefined as number | undefined,
          ...filterAndConsolidate(preset.events),
        };
      }

      // Replay Player
      const playerId = Number(selectionId.replace("player-", ""));
      const player = players.find((p) => p.id === playerId);
      if (!player) return null;

      const pe = events.filter((e) => e.playerId === playerId);
      const stats = timelineStats.find((s) => s.playerId === playerId);

      return {
        name: player.name,
        color: getPlayerColor(player.id),
        civ: getCivName(player.civId),
        ageTimings: stats?.ageTimings ?? {},
        tcBusySpans: stats?.tcBusySpans ?? [],
        tcIdleEnd: stats?.tcIdleEnd,
        resignTime: stats?.resignTime,
        ...filterAndConsolidate(pe),
      };
    };

    return [getData(leftSelection), getData(rightSelection)];
  }, [
    events,
    players,
    leftSelection,
    rightSelection,
    timelineStats,
    getPlayerColor,
    timelineShowResearch,
    timelineShowBuildings,
    timelineShowUnits,
  ]);

  const renderColumn = (selectionId: string | null, index: number) => {
    if (!selectionId) return null;
    const col = columnData[index];
    if (!col) return null;

    const { research, builds, trains, name, color, civ, ageTimings, tcBusySpans, tcIdleEnd, resignTime } = col;
    const displaySpans = (tcBusySpans ?? []).flatMap((span, i, arr) => {
      const prevEnd = i === 0 ? 0 : arr[i - 1].end;
      const idleGap = span.start - prevEnd;
      return idleGap >= 5
        ? [
          {
            start: prevEnd,
            end: span.start,
            label: `Idle for ${Math.round(idleGap)}s`,
            idle: true,
          },
          { ...span, idle: false },
        ]
        : [{ ...span, idle: false }];
    });
    if (tcIdleEnd !== undefined) {
      const lastEnd = tcBusySpans && tcBusySpans.length > 0 ? tcBusySpans[tcBusySpans.length - 1].end : 0;
      const trailingIdle = tcIdleEnd - lastEnd;
      if (trailingIdle >= 5) {
        displaySpans.push({
          start: lastEnd,
          end: tcIdleEnd,
          label: `Idle for ${Math.round(trailingIdle)}s`,
          idle: true,
        });
      }
    }

    const renderRow = (
      event: TimelineEvent & { label?: string; hasMilitary?: boolean; hasMarket?: boolean },
      zIndex: string,
      lineWidthClass: string,
      icon: React.ReactNode
    ) => {
      const tooltip = `${event.label} @ ${formatClock(event.time)}`;
      return (
        <div
          key={event.id}
          className={`group absolute left-8 right-1 -translate-y-1/2 flex items-center hover:z-30 pointer-events-none ${zIndex}`}
          style={{ top: `${(event.time / Math.max(timelineDuration, 1)) * 100}%` }}
          title={tooltip}
        >
          <span
            className="absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[12px] transition-transform group-hover:scale-200 select-none pointer-events-auto"
            title={tooltip}
          >
            {icon}
          </span>
          <div className={`h-[1px] bg-white/10 shrink-0 ${lineWidthClass}`} />
          <span
            className="truncate min-w-0 px-1.5 py-0.5 rounded text-[10px] text-[color:var(--muted)] pointer-events-auto transition-colors border border-transparent group-hover:bg-[color:var(--panel-strong)] group-hover:border-[color:var(--border-subtle)] group-hover:text-[color:var(--foreground)]"
            title={tooltip}
          >
            {event.label}
          </span>
        </div>
      );
    };

    return (
      <div key={`column-${index}`} className={`bg-[color:var(--panel)] border border-[color:var(--border-subtle)] ${index === 1 ? 'hidden md:block' : ''}`}>
        <div className="sticky top-0 z-30 p-4 bg-[color:var(--panel-dark)] border-b border-[color:var(--border-subtle)]">
          <PlayerHeader
            name={name}
            color={color}
            civ={civ}
            action={
              <Select
                options={selectOptions}
                selectedId={selectionId}
                iconOnly
                onSelect={(value) => {
                  if (index === 0) {
                    selectLeft(value);
                  } else {
                    setSelectedRight(value);
                    if (value === leftSelection && selectOptions.length > 1) {
                      const alternate = selectOptions.find((o) => o.id !== value)?.id ?? value;
                      setSelectedLeft(alternate);
                    }
                  }
                }}
              />
            }
          />
        </div>
        <div className="pt-4">
          <div
            className="relative w-full"
            style={{ height: timelineHeight }}
          >
            {displaySpans.map((span, spanIdx) => (
              <div
                key={`tc-busy-${spanIdx}`}
                className={`absolute inset-x-0 ${span.idle ? "" : color ? "bg-sky-400/[0.07]" : "bg-emerald-500/[0.07]"} flex items-start justify-end gap-1.5 pr-1.5 overflow-hidden pointer-events-none`}
                style={{
                  top: `${(span.start / Math.max(timelineDuration, 1)) * 100}%`,
                  height: `${((span.end - span.start) / Math.max(timelineDuration, 1)) * 100}%`,
                }}
              >
                <div className="h-full flex flex-col items-end justify-between text-[10px] leading-tight text-[color:var(--muted)] opacity-45 select-none text-right">
                  <span className="truncate max-w-full">{span.label}</span>
                  {"footer" in span && span.footer && (
                    <span className="whitespace-pre-line pb-1.5">{span.footer}</span>
                  )}
                </div>
                <div className="h-full flex flex-col items-center text-[color:var(--muted)] opacity-35 shrink-0 py-px">
                  <div className="w-1.5 h-px bg-current shrink-0" />
                  <div className="w-px flex-1 bg-current" />
                  <svg
                    className="w-2 h-1.5 shrink-0 -mt-px"
                    viewBox="0 0 8 6"
                    fill="none"
                  >
                    <path
                      d="M1 1L4 5L7 1"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </div>
            ))}
            {timelineMarkers.map((markerTime) => (
              <div
                key={`marker-${markerTime}`}
                className="absolute left-0 w-full border-t border-dotted border-white/10 pointer-events-none"
                style={{ top: `${(markerTime / Math.max(timelineDuration, 1)) * 100}%` }}
              >
                <span className="absolute left-[3px] text-[10px] tabular-nums text-[color:var(--muted-foreground)] opacity-30">
                  {markerTime / 60 + "'"}
                </span>
              </div>
            ))}
            <div className="absolute left-8 top-0 h-full w-[2px] bg-white/10 pointer-events-none"></div>

            {research.map((event) => renderRow(event, "z-23", "w-4", event.hasMarket ? "⚖️" : "🧪"))}
            {builds.map((event) => renderRow(event, "z-22", "w-[25%]", "🏛️"))}
            {trains.map((event) => renderRow(event, "z-21", "w-[50%]", event.hasMilitary ? "🫡" : "😐"))}

            {/* Age Up Markers */}
            {Object.entries(ageTimings).map(([ageName, time]) => {
              const ageNumeral = ageName === "Feudal" ? "II" : ageName === "Castle" ? "III" : ageName === "Imperial" ? "IV" : "";
              if (!ageNumeral) return null;
              return (
                <div
                  key={`age-${selectionId}-${ageName}`}
                  className="absolute left-0 w-full flex items-center -translate-y-1/2 pointer-events-none z-10"
                  style={{ top: `${(time / Math.max(timelineDuration, 1)) * 100}%` }}
                >
                  <div className="absolute left-0 top-1/2 w-full border-t border-dashed border-[color:var(--accent)]" />
                  <div
                    className="relative -translate-x-full bg-[color:var(--accent)] text-[color:var(--panel)] w-6 h-6 flex items-center justify-center rounded-sm font-serif font-black text-xs shadow-sm ring-2 ring-[color:var(--panel)] pointer-events-auto"
                    title={`${ageName} Age reached @ ${formatClock(time)}`}
                  >
                    {ageNumeral}
                  </div>
                </div>
              );
            })}

            {/* Resign Marker */}
            {resignTime !== undefined && (
              <div
                key={`resign-${selectionId}`}
                className="absolute left-0 w-full flex items-center -translate-y-1/2 pointer-events-none z-10"
                style={{ top: `${(resignTime / Math.max(timelineDuration, 1)) * 100}%` }}
              >
                <div className="absolute left-0 top-1/2 w-full border-t border-dashed border-red-500/60" />
                <div
                  className="relative -translate-x-full bg-red-500/90 text-white w-6 h-6 flex items-center justify-center rounded-sm text-xs shadow-sm ring-2 ring-[color:var(--panel)] pointer-events-auto"
                  title={`Resigned @ ${formatClock(resignTime)}`}
                >
                  💀
                </div>
              </div>
            )}

            <div
              className="absolute left-0 w-full pointer-events-none z-20"
              style={{ top: `${(selectedTime / Math.max(timelineDuration, 1)) * 100}%` }}
            >
              <div className="absolute left-0 top-0 w-full h-[2px] -translate-y-1/2 bg-[color:var(--foreground)]" />
              {index === 0 && (
                <div className="absolute left-0 top-0 -translate-y-1/2 -translate-x-full z-10 flex">
                  <span className="inline-flex items-center justify-center rounded bg-[color:var(--foreground)] p-1 text-[11px] font-bold tabular-nums leading-none text-[color:var(--panel)] shadow-sm">
                    {formatClock(selectedTime)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="w-full">
      <div className="tab-section flex flex-col gap-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="headline text-2xl font-semibold">Timeline</h2>
          <div className="flex flex-wrap items-center gap-4">
            <Toggle
              label="Tech + market"
              checked={timelineShowResearch}
              onChange={setTimelineShowResearch}
            />
            <Toggle
              label="Buildings"
              checked={timelineShowBuildings}
              onChange={setTimelineShowBuildings}
            />
            <Toggle
              label="Units"
              checked={timelineShowUnits}
              onChange={setTimelineShowUnits}
            />
          </div>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          {renderColumn(leftSelection, 0)}
          {(players.length > 1 || PRESET_BUILD_ORDERS.length > 0) && renderColumn(rightSelection, 1)}
        </div>
      </div>
    </section>
  );
}
