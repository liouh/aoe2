"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Header } from "./components/Header";
import { Minimap } from "./components/Minimap";
import { GameTab } from "./components/GameTab";
import { StatsTab } from "./components/StatsTab";
import { TimelineTab } from "./components/TimelineTab";
import { Toggle } from "./components/Toggle";
import { extractCliffFacets } from "@/lib/realisticCliffs";
import { parse_rec } from "../aoe2rec-js/aoe2rec_js";
import {
  buildTimeline,
  determineDuration,
  extractPlayerStats,
  extractMatchInfo,
  normalizeReplay,
  summarizePlayers,
  type ChatEvent,
  type KingTrack,
  type MapResourceType,
  type MatchInfo,
  type TimelineEvent,
  type PlayerSummary,
  type PlayerStats,
} from "@/lib/replayProcessor";
import { SAMPLE_REPLAYS } from "@/lib/sampleReplays";
import { ensureUnzipped } from "@/lib/zipUtils";
import { sendGAEvent } from "@next/third-parties/google";

const PLAYER_COLORS_LEGACY = [
  "#0000FF",
  "#FF0000",
  "#00FF00",
  "#FFFF00",
  "#00FFFF",
  "#FF00FF",
  "#434343",
  "#FF8201",
];

const PLAYER_COLORS = [
  "#2a48df", // 1
  "#dc2626", // 2
  "#00ff00", // 3
  "#ffff00", // 4
  "#00ffff", // 5
  "#b030b0", // 6
  "#434343", // 7
  "#ff8201", // 8
];

const PLAYER_OUTLINES = [
  "#FFFFFF", // 1
  "#FFFFFF", // 2
  "#000000", // 3
  "#000000", // 4
  "#000000", // 5
  "#FFFFFF", // 6
  "#FFFFFF", // 7
  "#000000", // 8
];

const KEYBOARD_STEP_SECONDS = 1;
const KEYBOARD_STEP_SHIFT_SECONDS = 60;
const DEFAULT_PLAYBACK_SPEED = 30;

const formatClock = (seconds: number) => {
  const total = Math.max(seconds, 0);
  const mins = Math.floor(total / 60);
  const secs = Math.floor(total % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const waitForPaint = () =>
  new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });

interface LoadedReplayData {
  replay: any;
  matchInfo: MatchInfo | null;
  events: TimelineEvent[];
  chatEvents: ChatEvent[];
  kingTracks: KingTrack[];
  mapResources: Record<string, MapResourceType>;
  mapCliffs: Record<string, boolean>;
  cliffFacets: Record<number, number>;
  duration: number;
  players: PlayerSummary[];
  timelineStats: PlayerStats[];
}

export default function Home() {
  const [theme, setTheme] = useState<"dark" | "light">("light");

  useEffect(() => {
    if (typeof document !== "undefined") {
      const isLight =
        document.documentElement.classList.contains("light") ||
        (!document.documentElement.classList.contains("dark") &&
          window.matchMedia("(prefers-color-scheme: light)").matches);
      if (isLight) {
        setTheme("light");
        document.documentElement.classList.add("light");
        document.documentElement.classList.remove("dark");
      } else {
        setTheme("dark");
        document.documentElement.classList.add("dark");
        document.documentElement.classList.remove("light");
      }
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      if (next === "light") {
        document.documentElement.classList.add("light");
        document.documentElement.classList.remove("dark");
      } else {
        document.documentElement.classList.remove("light");
        document.documentElement.classList.add("dark");
      }
      return next;
    });
  }, []);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(DEFAULT_PLAYBACK_SPEED);
  const [replayData, setReplayData] = useState<LoadedReplayData | null>(null);
  const replay = replayData?.replay ?? null;
  const matchInfo = replayData?.matchInfo ?? null;
  const events = useMemo(() => replayData?.events ?? [], [replayData?.events]);
  const chatEvents = useMemo(() => replayData?.chatEvents ?? [], [replayData?.chatEvents]);
  const kingTracks = useMemo(() => replayData?.kingTracks ?? [], [replayData?.kingTracks]);
  const mapResources = useMemo(() => replayData?.mapResources ?? {}, [replayData?.mapResources]);
  const mapCliffs = useMemo(() => replayData?.mapCliffs ?? {}, [replayData?.mapCliffs]);
  const cliffFacets = useMemo(() => replayData?.cliffFacets ?? {}, [replayData?.cliffFacets]);
  const duration = replayData?.duration ?? 0;
  const players = useMemo(() => replayData?.players ?? [], [replayData?.players]);
  const timelineStats = useMemo(() => replayData?.timelineStats ?? [], [replayData?.timelineStats]);
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(new Set(["game"]));

  const [selectedTime, setSelectedTime] = useState(0);
  const selectedTimeRef = useRef(selectedTime);
  useEffect(() => {
    selectedTimeRef.current = selectedTime;
  }, [selectedTime]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingStep, setLoadingStep] = useState(0);
  const [activeTab, setActiveTab] = useState<"game" | "stats" | "timeline">("game");
  const [timelinePlayerRequest, setTimelinePlayerRequest] = useState<{ id: number; key: number } | null>(null);
  const [replayUrl, setReplayUrl] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const handleCachedCanvasesReady = useCallback(async () => {
    setLoadingStep(3);
    await waitForPaint();
    setLoading(false);
  }, []);

  const handleTabChange = (tab: "game" | "stats" | "timeline", playerId?: number) => {
    if (tab === "timeline" && playerId !== undefined) {
      setTimelinePlayerRequest((prev) => ({ id: playerId, key: (prev?.key ?? 0) + 1 }));
    }
    setActiveTab(tab);
    setVisitedTabs((prev) => (prev.has(tab) ? prev : new Set(prev).add(tab)));
  };

  const unloadReplay = () => {
    setReplayData(null);
    setVisitedTabs(new Set(["game"]));
    setTimelinePlayerRequest(null);
    resetGameState();
  };

  const resetGameState = () => {
    setIsPlaying(false);
    setSelectedTime(0);
    setActiveTab("game");
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  const lastKeyTimeRef = useRef(0);

  const playerIdToColorId = useMemo(() => {
    const map = new Map<number, number>();
    players.forEach((p) => {
      if (p.id !== undefined && p.colorId !== undefined) {
        map.set(p.id, p.colorId);
      }
    });
    return map;
  }, [players]);

  const getPlayerColor = (playerId?: number) => {
    if (playerId === undefined) return "#000000";
    if (playerId === 0) return "#dddddd";
    const colorId = playerIdToColorId.get(playerId);
    if (colorId === undefined || colorId < 0) return "#000000";
    return PLAYER_COLORS[(colorId) % PLAYER_COLORS.length];
  };

  const getPlayerOutline = (playerId?: number) => {
    if (playerId === undefined) return "#ffffff";
    if (playerId === 0) return "#000000";
    const colorId = playerIdToColorId.get(playerId);
    if (colorId === undefined || colorId < 0) return "#ffffff";
    return PLAYER_OUTLINES[(colorId) % PLAYER_OUTLINES.length];
  };


  const gameSpeed = matchInfo?.speed && matchInfo.speed > 0 ? matchInfo.speed : 1.7;

  // Manage the playback timer: advances selectedTime using wall-clock delta via rAF
  useEffect(() => {
    if (!isPlaying) return;
    // playbackSpeed === 0 means match the replay's actual game speed (e.g. 1.7x)
    const effectiveSpeed = playbackSpeed === 0 ? gameSpeed : playbackSpeed;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      // Cap frame delta so returning to a backgrounded tab doesn't jump ahead.
      const dtSeconds = Math.min((now - lastTime) / 1000, 0.25);
      lastTime = now;
      if (dtSeconds > 0) {
        setSelectedTime((prev) => Math.min(prev + effectiveSpeed * dtSeconds, duration));
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackSpeed, gameSpeed, duration]);

  // Handle playback auto-stop when reaching the end
  useEffect(() => {
    if (isPlaying && selectedTime >= duration) {
      setIsPlaying(false);
    }
  }, [selectedTime, duration, isPlaying]);

  const loadReplayData = async (buffer: ArrayBuffer, filename: string, sourceUrl?: string, isDefault: boolean = false) => {
    setLoading(true);
    setError(null);
    setLoadingStep(0);
    await waitForPaint();

    if (!isDefault && process.env.NEXT_PUBLIC_GA_ID) {
      try {
        sendGAEvent("event", "upload_replay", {
          replay_name: filename,
          ...(sourceUrl ? { source_url: sourceUrl } : {})
        });
      } catch {
        // Silently ignore GA failures if blocked or uninitialized
      }
    }

    try {
      setLoadingStep(1);
      await waitForPaint();

      const [parsedRaw, cliffFacets] = await Promise.all([
        Promise.resolve().then(() => parse_rec(buffer)),
        extractCliffFacets(buffer),
      ]);
      const parsed = normalizeReplay(parsedRaw);
      if (!parsed?.chapters || parsed.chapters.length === 0) {
        throw new Error("Invalid or unsupported replay file");
      }

      if (typeof window !== "undefined") {
        (window as any).__aoe2rec = parsed;
      }

      const timeline = buildTimeline(parsed);
      const players = timeline.players ?? summarizePlayers(parsed);
      const gameDuration = determineDuration(parsed, timeline.events);
      const extractedInfo = extractMatchInfo(parsed, filename, sourceUrl);
      const timelineStats = extractPlayerStats(timeline.events, gameDuration, players, timeline.chatEvents, parsed);

      setLoadingStep(2);
      await waitForPaint();

      setReplayData({
        replay: parsed,
        matchInfo: extractedInfo,
        events: timeline.events,
        chatEvents: timeline.chatEvents,
        kingTracks: timeline.kingTracks,
        mapResources: timeline.mapResources,
        mapCliffs: timeline.mapCliffs,
        cliffFacets,
        duration: gameDuration,
        players,
        timelineStats,
      });

      resetGameState();
    } catch (err) {
      setError(err instanceof Error && err.message ? `${err.message}: ${filename}` : filename);
      setLoading(false);
    }
  };

  const handleFile = (file: File) => {
    unloadReplay();

    const reader = new FileReader();
    reader.addEventListener("loadend", async () => {
      try {
        let buffer = reader.result as ArrayBuffer;
        let filename = file.name;

        const unzipped = await ensureUnzipped(buffer, filename);
        buffer = unzipped.buffer;
        filename = unzipped.filename;

        await loadReplayData(buffer, filename);
      } catch (err) {
        setError(err instanceof Error && err.message ? `${err.message}: ${file.name}` : file.name);
        setLoading(false);
      }
    });
    reader.readAsArrayBuffer(file);
  };

  const handleUrlLoad = async () => {
    const trimmedUrl = replayUrl.trim();
    if (!trimmedUrl) {
      setReplayUrl("");
      return;
    }

    setShowUrlInput(false);
    unloadReplay();

    const lowerUrl = trimmedUrl.toLowerCase();
    const isAllowed =
      lowerUrl.includes("api.ageofempires.com") ||
      lowerUrl.includes("aoe.ms");

    if (!isAllowed) {
      setError("Only https://api.ageofempires.com/ and https://aoe.ms/ links are supported.");
      return;
    }

    let targetUrl = trimmedUrl;
    if (trimmedUrl.includes("aoe.ms/replay")) {
      try {
        const url = new URL(trimmedUrl);
        const gameId = url.searchParams.get("gameId");
        const profileId = url.searchParams.get("profileId");
        if (gameId && profileId) {
          targetUrl = `https://api.ageofempires.com/api/GameStats/AgeII/GetMatchReplay/?matchId=${gameId}&profileId=${profileId}`;
        }
      } catch (e) {
        // Fallback to original URL if parsing fails
      }
    }

    setLoading(true);
    setError(null);
    setLoadingStep(0);
    let replayUrlOrName = trimmedUrl;

    try {
      const response = await fetch(targetUrl);
      if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
      }
      let buffer = await response.arrayBuffer();

      const unzipped = await ensureUnzipped(buffer, replayUrlOrName);
      buffer = unzipped.buffer;
      replayUrlOrName = unzipped.filename;

      await loadReplayData(buffer, replayUrlOrName, trimmedUrl);
    } catch (err: any) {
      setError(`${err.message}: ${replayUrlOrName}`);
      setLoading(false);
    }
  };

  // Load a random sample replay on initial component mount
  useEffect(() => {
    const loadDefault = async () => {
      const randomFile = SAMPLE_REPLAYS[Math.floor(Math.random() * SAMPLE_REPLAYS.length)];
      const response = await fetch(randomFile);
      if (!response.ok) {
        setLoading(false);
        return;
      }
      let buffer = await response.arrayBuffer();
      let filename = randomFile;

      const unzipped = await ensureUnzipped(buffer, filename);
      buffer = unzipped.buffer;
      filename = unzipped.filename;

      await loadReplayData(buffer, filename, undefined, true);
    };
    loadDefault();
  }, []);

  // Global keyboard listener for seeking (Left/Right arrows) and play/pause (Space)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.code !== "Space") return;
      const target = event.target as HTMLElement;

      if (event.code === "Space") {
        if (
          (target?.tagName === "INPUT" && (target as HTMLInputElement).type !== "range") ||
          target?.tagName === "TEXTAREA" ||
          target?.tagName === "BUTTON" ||
          target?.tagName === "SELECT" ||
          target?.isContentEditable
        ) {
          return;
        }
        event.preventDefault();
        if (selectedTimeRef.current >= duration - 1) {
          setSelectedTime(0);
          setIsPlaying(true);
        } else {
          setIsPlaying((prev) => !prev);
        }
        return;
      }

      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (
          (target?.tagName === "INPUT" && (target as HTMLInputElement).type !== "range") ||
          target?.tagName === "TEXTAREA" ||
          target?.isContentEditable
        ) {
          return;
        }
        event.preventDefault();
      }

      const now = performance.now();
      if (now - lastKeyTimeRef.current < 16) return;
      lastKeyTimeRef.current = now;
      const step = event.shiftKey ? KEYBOARD_STEP_SHIFT_SECONDS : KEYBOARD_STEP_SECONDS;
      if (event.key === "ArrowLeft") {
        setIsPlaying(false);
      }
      requestAnimationFrame(() => {
        setSelectedTime((prev) => {
          const next =
            event.key === "ArrowRight" ? prev + step : prev - step;
          return clamp(next, 0, Math.max(duration, 1));
        });
      });
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [duration]);

  return (
    <div className="min-h-screen">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-6 py-6 lg:px-12">
        <Header
          showUrlInput={showUrlInput}
          setShowUrlInput={setShowUrlInput}
          setIsPlaying={setIsPlaying}
          replayUrl={replayUrl}
          setReplayUrl={setReplayUrl}
          handleFile={handleFile}
          handleUrlLoad={handleUrlLoad}
        />

        <main className="flex flex-col gap-6">
          <Minimap
            replay={replay}
            matchInfo={matchInfo}
            events={events}
            kingTracks={kingTracks}
            mapResources={mapResources}
            mapCliffs={mapCliffs}
            cliffFacets={cliffFacets}
            duration={duration}
            selectedTime={selectedTime}
            setSelectedTime={setSelectedTime}
            isPlaying={isPlaying}
            setIsPlaying={setIsPlaying}
            playbackSpeed={playbackSpeed}
            setPlaybackSpeed={setPlaybackSpeed}
            gameSpeed={gameSpeed}
            loading={loading}
            loadingStep={loadingStep}
            error={error}
            players={players}
            getPlayerColor={getPlayerColor}
            getPlayerOutline={getPlayerOutline}
            formatClock={formatClock}
            onOpenFile={handleFile}
            onShowUrlInput={() => {
              setIsPlaying(false);
              setShowUrlInput(true);
              setReplayUrl("");
            }}
            onCachedCanvasesReady={handleCachedCanvasesReady}
            theme={theme}
          />

          {replay && (
            <div className="flex flex-col gap-5">
              <div className="flex border-b border-[color:var(--border-subtle)]">
                <button
                  className={`px-6 py-3 text-sm font-bold uppercase tracking-widest transition-all cursor-pointer ${activeTab === "game"
                    ? "border-b-2 border-[color:var(--accent)] text-[color:var(--foreground)]"
                    : "border-b-2 border-transparent text-[color:var(--muted)] hover:text-[color:var(--foreground)]"
                    }`}
                  onClick={() => handleTabChange("game")}
                >
                  Game
                </button>
                <button
                  className={`px-6 py-3 text-sm font-bold uppercase tracking-widest transition-all cursor-pointer ${activeTab === "stats"
                    ? "border-b-2 border-[color:var(--accent)] text-[color:var(--foreground)]"
                    : "border-b-2 border-transparent text-[color:var(--muted)] hover:text-[color:var(--foreground)]"
                    }`}
                  onClick={() => handleTabChange("stats")}
                >
                  Stats
                </button>
                <button
                  className={`px-6 py-3 text-sm font-bold uppercase tracking-widest transition-all cursor-pointer ${activeTab === "timeline"
                    ? "border-b-2 border-[color:var(--accent)] text-[color:var(--foreground)]"
                    : "border-b-2 border-transparent text-[color:var(--muted)] hover:text-[color:var(--foreground)]"
                    }`}
                  onClick={() => handleTabChange("timeline")}
                >
                  Timeline
                </button>
              </div>

              <div className={activeTab === "game" ? "block" : "hidden"}>
                <GameTab
                  players={players}
                  timelineStats={timelineStats}
                  matchInfo={matchInfo}
                  chatEvents={chatEvents}
                  getPlayerColor={getPlayerColor}
                  getPlayerOutline={getPlayerOutline}
                  selectedTime={selectedTime}
                  formatClock={formatClock}
                  duration={duration}
                  onSeek={(seconds) => {
                    setIsPlaying(false);
                    setSelectedTime(clamp(seconds, 0, duration));
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  onSwitchTab={handleTabChange}
                />
              </div>

              {visitedTabs.has("stats") && (
                <div className={activeTab === "stats" ? "block" : "hidden"}>
                  <StatsTab
                    players={players}
                    timelineStats={timelineStats}
                    events={events}
                    getPlayerColor={getPlayerColor}
                    getPlayerOutline={getPlayerOutline}
                    formatClock={formatClock}
                  />
                </div>
              )}

              {visitedTabs.has("timeline") && (
                <div className={activeTab === "timeline" ? "block" : "hidden"}>
                  <TimelineTab
                    players={players}
                    events={events}
                    duration={duration}
                    timelineStats={timelineStats}
                    selectedTime={selectedTime}
                    getPlayerColor={getPlayerColor}
                    formatClock={formatClock}
                    focusPlayerRequest={timelinePlayerRequest}
                  />
                </div>
              )}
            </div>
          )}
        </main>
        <footer className="flex flex-wrap items-center justify-between gap-4 px-4 pb-6 text-xs text-[color:var(--muted)]">
          <Toggle
            label="Dark mode"
            checked={theme === "dark"}
            onChange={toggleTheme}
          />
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              Designed by
              <a href="https://liouh.com/home/" className="hover:text-[color:var(--foreground)] hover:underline">
                Henry Liou
              </a>
            </span>
            <span>·</span>
            <a href="https://github.com/liouh/aoe2/issues" target="_blank" className="hover:text-[color:var(--foreground)] hover:underline">
              Report a bug
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
