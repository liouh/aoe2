export type TimelineEventCategory = "build" | "move" | "research" | "train" | "autoscout" | "market" | "gatherpoint" | "flare" | "other";

export type TimelineEvent = {
  id: string;
  time: number;
  playerId?: number;
  type: string;
  category: TimelineEventCategory;
  x?: number;
  y?: number;
  unitId?: string | number;
  unitIds?: number[];
  unitTypeId?: number;
  buildingTypeId?: number;
  techId?: number;
  raw: Record<string, unknown>;
};

export type MapResourceType = "gold" | "stone" | "forage" | "relic" | "wood";

export type ChatEvent = {
  id: string;
  time: number;
  playerId?: number;
  playerName?: string;
  teamId?: number;
  isAi: boolean;
  message: string;
  rawMessage: string;
  tauntNumber?: number;
  channel?: number;
  scope?: "all" | "team" | "direct";
  recipientPlayerId?: number;
  recipientName?: string;
  isSystem: boolean;
  raw: Record<string, unknown>;
};

import {
  getEntity,
  getEntityName,
  getBuildingName,
  getUnitName,
  isEconomic,
  getBuildingFootprint,
  isBuildingId,
} from "./entityMappings";
import { CHEAT_ID_TO_NAME, getCheatName } from "./gameMappings";
export { CHEAT_ID_TO_NAME, getCheatName };

import { DEBUG } from "./debug";

export const normalizeReplay = (rec: any): any => {
  if (!rec || typeof rec !== "object") return rec;
  const chapters = Array.isArray(rec.chapters) ? rec.chapters : undefined;
  const zheader = rec.zheader ?? chapters?.[0]?.zheader;
  const operations = rec.operations ?? chapters?.flatMap((c: any) => c.operations ?? []) ?? [];
  const meta = rec.meta ?? operations.find((op: any) => op && typeof op === "object" && "Pregame" in op)?.Pregame;
  let postgame = rec.postgame;
  if (!postgame && operations.length > 0) {
    for (let i = operations.length - 1; i >= Math.max(0, operations.length - 50); i--) {
      if (operations[i]?.PostGame) {
        postgame = operations[i].PostGame;
        break;
      }
    }
  }
  return {
    ...rec,
    zheader,
    operations,
    meta,
    postgame,
  };
};

export type PlayerSummary = {
  id: number;
  slotId?: number;
  ai: boolean;
  name: string;
  colorId?: number;
  civId?: number;
  teamId?: number;
  won?: boolean;
  handicap?: number;
  elo?: number;
  rank?: number;
  teamElo?: number;
  teamRank?: number;
};

export type MarketUsage = {
  bought: { food: number; wood: number; stone: number };
  sold: { food: number; wood: number; stone: number };
};

export type TimeSeriesPoint = {
  minute: number;
  value: number;
};

export type PlayerStats = {
  playerId: number;
  apm: number;
  peakApm: number;
  apmHistory: { minute: number; apm: number }[];
  resourcesHistory?: TimeSeriesPoint[];
  objectsHistory?: TimeSeriesPoint[];
  ageTimings?: Record<string, number>;
  darkAgeIdleTc?: number;
  feudalAgeIdleTc?: number;
  tcBusySpans?: { start: number; end: number; label: string }[];
  tcIdleEnd?: number;
  resignTime?: number;
  autoscoutUsage?: number;
  marketUsage?: MarketUsage;
  opening?: string;
};

const classifyEvent = (type: string): TimelineEventCategory => {
  switch (type) {
    case "Research":
      return "research";
    case "AiQueue":
    case "DeQueue":
      return "train";
    case "Build":
    case "Wall":
      return "build";
    case "Gatherpoint":
    case "MultiGatherpoint":
    case "Unknown45":
      return "gatherpoint";
    case "AiMove":
    case "Move":
    case "AiInteract":
    case "Interact":
    case "AttackGround":
    case "DeAttackMove":
    case "Patrol":
      return "move";
    case "Autoscout":
      return "autoscout";
    case "Buy":
    case "Sell":
      return "market";
    case "Flare":
      return "flare";
  }
  return "other";
};

const pickNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

// Structs from https://github.com/aoe2ct/aoe2rec/blob/main/patterns/aoe2operations.hexpat
const parseActionData = (type: string, data: number[] | Uint8Array) => {
  const bytes = data instanceof Uint8Array ? data : Uint8Array.from(data);
  if (bytes.length === 0) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const extractUnitIds = (selected: number, minOffset: number) => {
    if (selected <= 0) return undefined;
    const offset = bytes.length - selected * 4;
    if (offset < minOffset) return undefined;
    const unitIds: number[] = [];
    for (let i = 0; i < selected; i++) {
      unitIds.push(view.getUint32(offset + i * 4, true));
    }
    return unitIds;
  };

  try {
    switch (type) {
      case "Interact":
      case "Move": {
        if (bytes.length < 20) return undefined;
        const x = view.getFloat32(4, true);
        const y = view.getFloat32(8, true);
        const selected = view.getInt16(12, true);
        return { x, y, unitIds: extractUnitIds(selected, 20) };
      }
      case "Stop": {
        if (bytes.length < 4) return undefined;
        const selected = view.getUint32(0, true);
        return { unitIds: extractUnitIds(selected, 4) };
      }
      case "Stance":
      case "Guard":
      case "Follow":
      case "Formation": {
        if (bytes.length < 8) return undefined;
        const selected = view.getUint32(0, true);
        return { unitIds: extractUnitIds(selected, 8) };
      }
      case "Repair": {
        if (bytes.length < 12) return undefined;
        const selected = view.getUint32(0, true);
        return { unitIds: extractUnitIds(selected, 12) };
      }
      case "Ungarrison":
      case "Release": {
        if (bytes.length < 16) return undefined;
        const selected = view.getUint32(0, true);
        const x = view.getFloat32(4, true);
        const y = view.getFloat32(8, true);
        return { x, y, unitIds: extractUnitIds(selected, 16) };
      }
      case "Order": {
        if (bytes.length < 29) return undefined;
        const selected = view.getUint32(0, true);
        const x = view.getFloat32(8, true);
        const y = view.getFloat32(12, true);
        return { x, y, unitIds: extractUnitIds(selected, 29) };
      }
      case "Gatherpoint": {
        if (bytes.length < 21) return undefined;
        const selected = view.getUint32(0, true);
        const x = view.getFloat32(4, true);
        const y = view.getFloat32(8, true);
        return { x, y, unitIds: extractUnitIds(selected, 21) };
      }
      case "Multiqueue": {
        if (bytes.length < 4) return undefined;
        const selected = view.getUint8(2);
        return { unitIds: extractUnitIds(selected, 4) };
      }
      case "AiInteract": {
        if (bytes.length < 20) return undefined;
        const x = view.getFloat32(4, true);
        const y = view.getFloat32(8, true);
        const selected = view.getInt32(12, true);
        return { x, y, unitIds: extractUnitIds(selected, 20) };
      }
      case "Unknown44": {
        if (bytes.length < 21) return undefined;
        const selected = view.getUint32(0, true);
        const x = view.getFloat32(8, true);
        const y = view.getFloat32(12, true);
        return { x, y, unitIds: extractUnitIds(selected, 21) };
      }
      case "MultiGatherpoint":
      case "Unknown45": {
        if (bytes.length < 20) return undefined;
        const x = view.getFloat32(4, true);
        const y = view.getFloat32(8, true);
        const selected = view.getUint16(12, true);
        return { x, y, unitIds: extractUnitIds(selected, 20) };
      }
      case "AiMove": {
        if (bytes.length < 40) return undefined;
        const selected = view.getInt32(0, true);
        const x = view.getFloat32(20, true);
        const y = view.getFloat32(24, true);

        let unitIds: number[] | undefined = undefined;
        if (selected === 1) {
          const entityId = view.getUint32(4, true);
          if (entityId > 0) unitIds = [entityId];
        } else if (selected > 1) {
          unitIds = extractUnitIds(selected, 40);
        }
        return { x, y, unitIds };
      }
      case "Patrol":
      case "DeAttackMove": {
        if (bytes.length < 88) return undefined;
        const selected = view.getUint32(0, true);
        const x = view.getFloat32(8, true);
        const y = view.getFloat32(48, true);
        return { x, y, unitIds: extractUnitIds(selected, 88) };
      }
      case "Build": {
        if (bytes.length < 28) return undefined;
        const selected = view.getInt32(0, true);
        const x = view.getFloat32(4, true);
        const y = view.getFloat32(8, true);
        const buildingTypeId = view.getUint32(12, true);
        return { x, y, buildingTypeId, unitIds: extractUnitIds(selected, 28) };
      }
      case "Wall": {
        if (bytes.length < 24) return undefined;
        const selected = view.getInt32(0, true);
        const x1 = view.getInt16(4, true);
        const y1 = view.getInt16(6, true);
        const x2 = view.getInt16(8, true);
        const y2 = view.getInt16(10, true);
        const buildingTypeId = view.getInt32(12, true);
        // Prefer straight or diagonal lines with a max of one bend
        const tiles: { x: number; y: number }[] = [];
        const dx = x2 - x1, dy = y2 - y1;
        const adx = Math.abs(dx), ady = Math.abs(dy);
        const sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1;

        const diagLen = Math.min(adx, ady);
        const straightLen = Math.max(adx, ady) - diagLen;

        let x_curr = x1, y_curr = y1;
        if (straightLen > diagLen) {
          // Straight segment is longest, so it comes first
          if (adx > ady) {
            // Horizontal first
            for (let i = 0; i < straightLen; i++) {
              tiles.push({ x: x_curr, y: y_curr });
              x_curr += sx;
            }
          } else {
            // Vertical first
            for (let i = 0; i < straightLen; i++) {
              tiles.push({ x: x_curr, y: y_curr });
              y_curr += sy;
            }
          }
          // Followed by diagonal
          for (let i = 0; i <= diagLen; i++) {
            tiles.push({ x: x_curr, y: y_curr });
            x_curr += sx;
            y_curr += sy;
          }
        } else {
          // Diagonal segment is longest (or equal), so it comes first
          for (let i = 0; i < diagLen; i++) {
            tiles.push({ x: x_curr, y: y_curr });
            x_curr += sx;
            y_curr += sy;
          }
          // Followed by straight
          if (adx > ady) {
            // Horizontal last
            for (let i = 0; i <= straightLen; i++) {
              tiles.push({ x: x_curr, y: y_curr });
              x_curr += sx;
            }
          } else {
            // Vertical last
            for (let i = 0; i <= straightLen; i++) {
              tiles.push({ x: x_curr, y: y_curr });
              y_curr += sy;
            }
          }
        }
        return { tiles, buildingTypeId, unitIds: extractUnitIds(selected, 24) };
      }
      case "Research": {
        return {};  // handled by parser
      }
      case "DeQueue": {
        if (bytes.length < 12) return undefined;
        const selected = view.getUint16(0, true);
        return { unitIds: extractUnitIds(selected, 12) };
      }
      case "AiQueue": {
        if (bytes.length < 12) return undefined;
        const unitTypeId = view.getInt32(8, true);
        return { unitTypeId };
      }
      case "Sell":
      case "Buy": {
        if (bytes.length < 8) return undefined;
        const resourceId = view.getUint16(0, true);
        const amount = view.getUint16(2, true);
        return { resourceId, amount };
      }
      case "Autoscout": {
        return {};
      }
      case "AttackGround": {
        if (bytes.length < 16) return undefined;
        const selected = view.getInt32(0, true);
        const x = view.getFloat32(4, true);
        const y = view.getFloat32(8, true);
        return { x, y, unitIds: extractUnitIds(selected, 16) };
      }
      case "Flare": {
        if (bytes.length < 12) return undefined;
        const x = view.getFloat32(4, true);
        const y = view.getFloat32(8, true);
        return { x, y };
      }
    }
  } catch (e) {
    console.error(`Error parsing action data for ${type}:`, e);
  }
  return undefined;
};

export const buildPlayerMapping = (
  _operations: Record<string, unknown>[],
  players: PlayerSummary[]
): Map<number, number> => {
  const isSharedControl = (() => {
    const slots = players.map((p) => p.slotId).filter((s): s is number => s !== undefined);
    return new Set(slots).size < slots.length;
  })();

  const potentialIds = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8]);
  players.forEach((p) => {
    potentialIds.add(p.id);
    if (p.slotId !== undefined) potentialIds.add(p.slotId);
  });

  const playerMapping = new Map<number, number>();
  for (const eid of potentialIds) {
    const player = isSharedControl
      ? (players.find((p) => p.id === eid) ?? players.find((p) => (p.slotId ?? p.id) === eid))
      : (players.find((p) => (p.slotId ?? p.id) === eid) ?? players.find((p) => p.id === eid));
    playerMapping.set(eid, player ? player.id : eid);
  }

  return playerMapping;
};

export const summarizePlayers = (
  replayOrSummary?: any,
  legacyReplay?: any
): PlayerSummary[] => {
  const normReplay = normalizeReplay(
    replayOrSummary?.operations || replayOrSummary?.chapters || replayOrSummary?.zheader
      ? replayOrSummary
      : legacyReplay
  );
  const summary = replayOrSummary?.teams ? replayOrSummary : legacyReplay?.teams ? legacyReplay : undefined;
  const players: PlayerSummary[] = [];

  const postGameOp = normReplay?.postgame ?? (() => {
    const ops = normReplay?.operations;
    if (!ops || !Array.isArray(ops)) return undefined;
    for (let i = ops.length - 1; i >= Math.max(0, ops.length - 50); i--) {
      if (ops[i]?.PostGame) return ops[i].PostGame;
    }
    return undefined;
  })();
  const leaderboardsBlock = postGameOp?.blocks?.find((b: any) => b?.Leaderboards)?.Leaderboards;
  const leaderboards = leaderboardsBlock?.leaderboards || [];
  const rm1v1Lb = leaderboards.find((l: any) => l.id === 3);
  const teamRmLb = leaderboards.find((l: any) => l.id === 4);
  const eloMap = new Map<number, { elo?: number; rank?: number; teamElo?: number; teamRank?: number }>();
  if (rm1v1Lb?.players) {
    rm1v1Lb.players.forEach((p: any) => {
      const existing = eloMap.get(p.player_number) || {};
      eloMap.set(p.player_number, {
        ...existing,
        elo: typeof p.elo === "number" && p.elo > 0 ? p.elo : undefined,
        rank: typeof p.rank === "number" && p.rank > 0 ? p.rank : undefined,
      });
    });
  }
  if (teamRmLb?.players) {
    teamRmLb.players.forEach((p: any) => {
      const existing = eloMap.get(p.player_number) || {};
      eloMap.set(p.player_number, {
        ...existing,
        teamElo: typeof p.elo === "number" && p.elo > 0 ? p.elo : undefined,
        teamRank: typeof p.rank === "number" && p.rank > 0 ? p.rank : undefined,
      });
    });
  }

  const operations = Array.isArray(normReplay?.operations)
    ? (normReplay.operations as Record<string, unknown>[])
    : null;

  const summaryTeams = summary?.teams ?? [];
  let playerCounter = 1;
  summaryTeams.forEach((team: any, teamIndex: number) => {
    (team?.players ?? []).forEach((p: any) => {
      const eloInfo = eloMap.get(p.player_number - 1);
      players.push({
        id: playerCounter++,
        slotId: p.player_number,
        ai: p.player_type === 4,
        name: p.name,
        colorId: p.color_id,
        civId: p.civ_id,
        teamId: teamIndex + 1,
        won: team.winner,
        elo: eloInfo?.elo,
        rank: eloInfo?.rank,
        teamElo: eloInfo?.teamElo,
        teamRank: eloInfo?.teamRank,
      });
    });
  });

  const source = normReplay || summary;
  const gameSettings = source?.zheader?.game_settings || source?.header?.game_settings || source?.game_settings;

  // In AoE2 DE, resolved_team_id > 1 denotes an actual team (2 = Team 1, 3 = Team 2, etc.)
  // Value 1 (or unset) denotes No Team / FFA / Solo.
  const getPlayerTeamKey = (p: any, idx: number): string => {
    if (typeof p.resolved_team_id === "number" && p.resolved_team_id > 1) {
      return `team_${p.resolved_team_id - 1}`;
    }
    return `solo_${p.player_number ?? idx + 1}`;
  };

  const gsTeamMap = new Map<string, number>();
  if (gameSettings?.players) {
    const rawKeys: string[] = [];
    gameSettings.players.forEach((p: any, idx: number) => {
      const key = getPlayerTeamKey(p, idx);
      if (!rawKeys.includes(key)) {
        rawKeys.push(key);
      }
    });
    rawKeys.forEach((key, i) => {
      gsTeamMap.set(key, i + 1);
    });
  }

  if (gameSettings?.players) {
    const matchedPlayers = new Set<PlayerSummary>();
    gameSettings.players.forEach((p: any, idx: number) => {
      let player = players.find(sp => !matchedPlayers.has(sp) && (sp.slotId ?? sp.id) === p.player_number && (sp.name === p.name || !sp.name))
        ?? players.find(sp => !matchedPlayers.has(sp) && (sp.slotId ?? sp.id) === p.player_number);

      const gsPlayerKey = getPlayerTeamKey(p, idx);
      const defaultTeamId = gsTeamMap.get(gsPlayerKey) ?? 1;

      const eloInfo = eloMap.get(p.player_number - 1);
      if (!player) {
        const basePlayer = players.find(sp => (sp.slotId ?? sp.id) === p.player_number);
        player = {
          id: playerCounter++,
          slotId: p.player_number,
          colorId: p.color_id ?? basePlayer?.colorId,
          civId: p.civ_id ?? basePlayer?.civId,
          teamId: basePlayer?.teamId ?? defaultTeamId,
          ai: p.player_type === 4,
          name: p.name,
          elo: eloInfo?.elo,
          rank: eloInfo?.rank,
          teamElo: eloInfo?.teamElo,
          teamRank: eloInfo?.teamRank,
        };
        players.push(player);
      } else if (player.teamId === undefined) {
        player.teamId = defaultTeamId;
      }
      matchedPlayers.add(player);

      if (p.color_id !== undefined && player.colorId === undefined) {
        player.colorId = p.color_id;
      }
      if (p.civ_id !== undefined && player.civId === undefined) {
        player.civId = p.civ_id;
      }
      if (eloInfo?.elo && player.elo === undefined) {
        player.elo = eloInfo.elo;
      }
      if (eloInfo?.rank && player.rank === undefined) {
        player.rank = eloInfo.rank;
      }
      if (eloInfo?.teamElo && player.teamElo === undefined) {
        player.teamElo = eloInfo.teamElo;
      }
      if (eloInfo?.teamRank && player.teamRank === undefined) {
        player.teamRank = eloInfo.teamRank;
      }

      const aiName = p.ai_name;
      const displayName = aiName && aiName.length > 0 ? aiName : (p.name && p.name.length > 0 ? p.name : (player.name && player.name.length > 0 ? player.name : `Player ${p.player_number}`));

      player.name = displayName;
      player.handicap = p.handicap;
    });
  }

  // Fast scan for resign actions from operations with their earliest timestamp
  const resignTimeByPlayerId = new Map<number, number>();
  if (operations && players.length > 0) {
    const playerMapping = buildPlayerMapping(operations, players);
    const len = operations.length;
    for (let i = 0; i < len; i++) {
      const action = (operations[i] as any).Action;
      if (!action) continue;
      const ad = action.action_data;
      if (!ad) continue;
      const resign = ad.Resign;
      if (resign && typeof resign.player_id === "number" && resign.player_id > 0) {
        const mappedPid = playerMapping.get(resign.player_id) ?? resign.player_id;
        if (!resignTimeByPlayerId.has(mappedPid)) {
          resignTimeByPlayerId.set(mappedPid, action.world_time ?? 0);
        }
      }
    }
  }

  // Derive won flag from resignations if not already populated by summary or if all teams were marked defeated
  if (players.length > 0) {
    const hasKnownWinner = players.some((p) => p.won === true);
    if (hasKnownWinner) {
      players.forEach((p) => {
        if (p.won === undefined) p.won = false;
      });
    } else {
      const teamMembers = new Map<number, PlayerSummary[]>();
      players.forEach((p) => {
        const tid = p.teamId ?? 1;
        const list = teamMembers.get(tid) || [];
        list.push(p);
        teamMembers.set(tid, list);
      });

      const hasAnyResigns = resignTimeByPlayerId.size > 0;
      if (!hasAnyResigns) {
        players.forEach((p) => {
          if (p.won === undefined) p.won = true;
        });
      } else {
        // Calculate each team's resignation time (when all members of that team resigned)
        const survivingTeamIds: number[] = [];
        const teamResignTime = new Map<number, number>();
        let maxResignTime = -1;
        let latestResigningTeamId: number | null = null;

        teamMembers.forEach((members, tid) => {
          const allResigned = members.length > 0 && members.every((m) => resignTimeByPlayerId.has(m.id));
          if (allResigned) {
            const teamTime = Math.max(...members.map((m) => resignTimeByPlayerId.get(m.id) ?? 0));
            teamResignTime.set(tid, teamTime);
            if (teamTime > maxResignTime) {
              maxResignTime = teamTime;
              latestResigningTeamId = tid;
            }
          } else {
            survivingTeamIds.push(tid);
            teamResignTime.set(tid, Infinity);
          }
        });

        if (survivingTeamIds.length === 1) {
          // Exactly one team survived while all other teams resigned -> that team won!
          const winningTeamId = survivingTeamIds[0];
          players.forEach((p) => {
            p.won = (p.teamId ?? 1) === winningTeamId;
          });
        } else if (survivingTeamIds.length === 0) {
          // Every team resigned -> the last team to resign won
          players.forEach((p) => {
            p.won = (p.teamId ?? 1) === latestResigningTeamId;
          });
        } else {
          // Multiple teams survived (e.g. FFA or multi-team game where only some players resigned):
          // Resigned players lost, but surviving players cannot be determined as winners yet.
          players.forEach((p) => {
            p.won = false;
          });
        }
      }
    }
  }

  players.sort((a, b) => {
    const teamA = a.teamId ?? 1;
    const teamB = b.teamId ?? 1;
    if (teamA !== teamB) return teamA - teamB;

    const slotA = a.slotId ?? a.id;
    const slotB = b.slotId ?? b.id;
    if (slotA !== slotB) return slotA - slotB;
    return a.id - b.id;
  });

  return players;
};

export const AGE_PATTERNS: Array<{
  age: "Feudal" | "Castle" | "Imperial";
  pattern: RegExp;
}> = [
    {
      age: "Feudal",
      pattern: /feudal|f[eé]odal|феодальн|封建|領主|봉건|phong ki[eế]n|सामंती/i,
    },
    {
      age: "Castle",
      pattern: /castle|ritterzeit|castillos|ch[aâ]teaux|castelli|castelos|zamk|замк|城堡|城主|성주|kale|l[aâ]u đ[aà]i|महल/i,
    },
    {
      age: "Imperial",
      pattern: /imperial|imp[eé]rial|imperiale|имперск|帝王|왕정|imparatorluk|đ[eế] qu[oố]c|शाही/i,
    },
  ];

export const detectAgeAdvance = (
  rawMessage?: string,
  formattedMessage?: string,
  playerName?: string
): "Feudal" | "Castle" | "Imperial" | null => {
  // Prefer rawMessage since in DE replays it contains <player_id, X> instead of the actual player username
  let text = (rawMessage || formattedMessage || "").trim();

  // Strip player_id tags e.g. <player_id, 1> or @<player_id, 1>
  text = text.replace(/@?<player_id,\s*\d+[^>]*>/gi, "").trim();

  // If playerName is provided and message still has it at the start (e.g. "@Player " or "Player: "), strip it
  if (playerName) {
    const escapedName = playerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(`^@?${escapedName}\\s*[:\\-]?\\s*`, "i"), "").trim();
  }

  // Remove leading "@" or ":" that might remain
  text = text.replace(/^[@:]\s*/, "").trim();

  for (const group of AGE_PATTERNS) {
    if (group.pattern.test(text)) {
      return group.age;
    }
  }

  return null;
};

const NINJALUI_SEQUENCE = Array.from({ length: 40 }, (_, i) => [102, 101, 103, 104][i % 4]);

export const extractChatEvents = (
  replay: unknown,
  summary?: any,
  providedPlayers?: PlayerSummary[],
  providedPlayerMapping?: Map<number, number>
): ChatEvent[] => {
  if (!replay) return [];
  const replayRecord = normalizeReplay(replay) as Record<string, unknown>;
  const operations = Array.isArray(replayRecord.operations)
    ? (replayRecord.operations as Record<string, unknown>[])
    : null;
  if (!operations) return [];

  const players = providedPlayers ?? summarizePlayers(summary, replayRecord);
  const playerById = new Map<number, PlayerSummary>(players.map((p) => [p.id, p]));
  const playerBySlotId = new Map<number, PlayerSummary>();
  players.forEach((p) => {
    if (p.slotId !== undefined && !playerBySlotId.has(p.slotId)) playerBySlotId.set(p.slotId, p);
  });
  const playerMapping = providedPlayerMapping ?? buildPlayerMapping(operations, players);
  const isTeamGame = players.length > 2 || (() => {
    const teamCounts = new Map<number, number>();
    players.forEach((p) => {
      if (p.teamId !== undefined && p.teamId > 0) {
        teamCounts.set(p.teamId, (teamCounts.get(p.teamId) || 0) + 1);
      }
    });
    return Array.from(teamCounts.values()).some((count) => count > 1);
  })();

  const chatEvents: ChatEvent[] = [];
  const resignedPlayerIds = new Set<number>();
  const consumedCheatOpIndices = new Set<number>();
  let currentTime = 0;

  operations.forEach((op, index) => {
    const action = op.Action as Record<string, unknown> | undefined;
    if (action?.world_time !== undefined) {
      currentTime = (pickNumber(action.world_time) ?? 0) / 1000;
    }

    if (consumedCheatOpIndices.has(index)) {
      return;
    }

    const actionData = action?.action_data as Record<string, unknown> | undefined;
    if (actionData?.Resign) {
      const resignData = actionData.Resign as Record<string, unknown>;
      const rawPid = pickNumber(resignData?.player_id);
      const pid = rawPid !== undefined ? (playerMapping.get(rawPid) ?? rawPid) : undefined;
      if (pid !== undefined && !resignedPlayerIds.has(pid)) {
        resignedPlayerIds.add(pid);
        const resignedPlayer = playerById.get(pid);
        const playerName = resignedPlayer?.name || `Player ${pid}`;

        chatEvents.push({
          id: `chat-resign-${index}`,
          time: Math.round(currentTime * 10) / 10,
          playerId: pid,
          playerName,
          teamId: resignedPlayer?.teamId,
          isAi: !!resignedPlayer?.ai,
          message: `${playerName} resigned.`,
          rawMessage: `${playerName} resigned.`,
          isSystem: true,
          raw: { ...resignData, type: "Resign" },
        });
      }
      return;
    }

    if (actionData?.Game) {
      const gameData = actionData.Game as Record<string, unknown>;
      const gameCommand = gameData?.game_command as Record<string, unknown> | undefined;
      if (gameCommand?.Cheat) {
        const cheatData = gameCommand.Cheat as Record<string, unknown>;
        const cheatId = pickNumber(cheatData?.cheat_id);
        if (cheatId !== undefined) {
          const rawPid = pickNumber(gameData?.player_id);
          const pid = rawPid !== undefined ? (playerMapping.get(rawPid) ?? rawPid) : undefined;
          const cheatPlayer = pid !== undefined ? playerById.get(pid) : undefined;
          const playerName = cheatPlayer?.name || (pid !== undefined ? `Player ${pid}` : "Unknown Player");

          let cheatName = getCheatName(cheatId);

          // "ninjaconnor", "ninjalui", and "rowshep" cheat codes expand into sequential calls of:
          // 102 ("cheese steak jimmy's"), 101 ("lumberjack"), 103 ("robin hood"), 104 ("rock on") repeated 10x in quick succession.
          if (cheatId === NINJALUI_SEQUENCE[0]) {
            const matchedIndices: number[] = [];
            let expectedIdx = 1;
            for (let j = index + 1; j < operations.length && expectedIdx < NINJALUI_SEQUENCE.length; j++) {
              const nextAction = operations[j]?.Action as Record<string, unknown> | undefined;
              if (!nextAction) continue;
              const nextTime = (pickNumber(nextAction.world_time) ?? (currentTime * 1000)) / 1000;
              if (nextTime - currentTime > 2) break;
              const nextGameData = (nextAction.action_data as Record<string, unknown> | undefined)?.Game as Record<string, unknown> | undefined;
              const nextGameCmd = nextGameData?.game_command as Record<string, unknown> | undefined;
              const nextCheat = nextGameCmd?.Cheat as Record<string, unknown> | undefined;
              if (!nextCheat) continue;
              const nextRawPid = pickNumber(nextGameData?.player_id);
              const nextPid = nextRawPid !== undefined ? (playerMapping.get(nextRawPid) ?? nextRawPid) : undefined;
              if (nextPid !== pid) continue;
              if (pickNumber(nextCheat.cheat_id) === NINJALUI_SEQUENCE[expectedIdx]) {
                matchedIndices.push(j);
                expectedIdx++;
              } else {
                break;
              }
            }
            if (expectedIdx === NINJALUI_SEQUENCE.length) {
              matchedIndices.forEach((idx) => consumedCheatOpIndices.add(idx));
              cheatName = "ninjaconnor / ninjalui / rowshep";
            }
          }

          chatEvents.push({
            id: `chat-cheat-${index}`,
            time: Math.round(currentTime * 10) / 10,
            playerId: pid,
            playerName,
            teamId: cheatPlayer?.teamId,
            isAi: !!cheatPlayer?.ai,
            message: `${playerName} used a cheat: ${cheatName}`,
            rawMessage: `${playerName} used a cheat: ${cheatName}`,
            isSystem: true,
            raw: cheatName === "ninjaconnor / ninjalui / rowshep"
              ? { type: "Cheat", cheatName }
              : { ...cheatData, type: "Cheat", cheatName },
          });
        }
      }
      return;
    }

    const chatOp = op.Chat as { padding?: number[]; text?: string } | undefined;
    if (!chatOp || typeof chatOp.text !== "string") return;

    let payload: Record<string, any> = {};
    try {
      payload = JSON.parse(chatOp.text);
    } catch {
      payload = { message: chatOp.text };
    }

    const rawPlayerId = pickNumber(payload.player);
    const playerId = rawPlayerId !== undefined ? (playerMapping.get(rawPlayerId) ?? rawPlayerId) : undefined;
    const player = playerId !== undefined ? playerById.get(playerId) : undefined;
    const rawMessage = typeof payload.message === "string" ? payload.message : (chatOp.text ?? "");
    const tauntNumber = pickNumber(payload.tauntNumber);
    const channel = pickNumber(payload.channel);
    const tagMatch = rawMessage.match(/<player_id,\s*(\d+)[^>]*>/i);
    const tagPlayerId = tagMatch ? pickNumber(parseInt(tagMatch[1], 10)) : undefined;
    const tagPlayer = tagPlayerId !== undefined ? (playerBySlotId.get(tagPlayerId) ?? playerById.get(tagPlayerId)) : undefined;

    const hasPlayerIdTag = tagMatch !== null;
    const isCandidateSystem = hasPlayerIdTag || playerId === 0 || playerId === undefined;
    const detectedAge = isCandidateSystem ? detectAgeAdvance(rawMessage, undefined, (tagPlayer ?? player)?.name) : null;
    const isAgeAdvance = detectedAge !== null;
    const isSystem = hasPlayerIdTag || isAgeAdvance || playerId === 0 || playerId === undefined;

    // Extract speaker name from messageAGP when available (e.g. "@#30  <platform_icon_world>  wR.Sebastian: chandalar").
    // In custom lobbies, players/hosts may switch slots or move to spectator before launch, so payload.player at t=0
    // holds the lobby slot rather than the final in-game player ID.
    let agpSenderName: string | undefined;
    if (
      !isSystem &&
      typeof payload.messageAGP === "string" &&
      payload.messageAGP !== "" &&
      payload.messageAGP.endsWith(`: ${rawMessage}`)
    ) {
      const prefix = payload.messageAGP.slice(0, payload.messageAGP.length - rawMessage.length - 2);
      const stripped = prefix
        .replace(/^@#\d+(?:<[^>]+>)?\d*\s*/i, "")
        .replace(/<[^>]+>/g, "")
        .trim();
      if (stripped.length > 0) {
        agpSenderName = stripped;
      }
    }

    let resolvedPlayerId = (playerId !== undefined && playerId !== 0)
      ? playerId
      : tagPlayer?.id ?? tagPlayerId;
    let resolvedPlayer = resolvedPlayerId !== undefined ? playerById.get(resolvedPlayerId) : player;
    let resolvedPlayerName = resolvedPlayer?.name;

    if (currentTime === 0 && agpSenderName) {
      const matchedByName = players.find((p) => p.name === agpSenderName);
      if (matchedByName) {
        resolvedPlayer = matchedByName;
        resolvedPlayerId = matchedByName.id;
        resolvedPlayerName = matchedByName.name;
      } else {
        // Lobby speaker is not one of the active players in the match (e.g. tournament host/spectator)
        resolvedPlayer = undefined;
        resolvedPlayerId = undefined;
        resolvedPlayerName = agpSenderName;
      }
    }

    const isAi = !!resolvedPlayer?.ai;

    // Filter out internal AI diagnostic noise / engine triggers:
    // Authentic player messages always have destinationMap defined.
    // System notifications (like age advancement) do not have destinationMap, but have isSystem = true.
    // Authentic AI broadcast messages (like resignation dialogue or chat taunts) have a non-empty messageAGP.
    const isPlayerChat =
      payload.destinationMap !== undefined ||
      (isAi && typeof payload.messageAGP === "string" && payload.messageAGP.length > 0);
    if (!isPlayerChat && !isSystem) {
      return;
    }

    // In DE replays, empty messageAGP on system or human packets indicates internal engine triggers or stale
    // ring-buffer leftovers (only AI in-game team taunts legitimately emit empty messageAGP), and non-empty
    // messageAGP that does not contain rawMessage indicates a stale buffer carried over from a prior lobby/match.
    if (typeof payload.messageAGP === "string") {
      if (payload.messageAGP === "" && (!isAi || currentTime === 0)) {
        return;
      }
      if (payload.messageAGP !== "" && !payload.messageAGP.includes(rawMessage)) {
        return;
      }
    }

    // For lobby chats (t = 0), only include verifiable non-system messages with a non-empty messageAGP.
    if (currentTime === 0 && (isSystem || typeof payload.messageAGP !== "string")) {
      return;
    }

    // Non-system in-game chat from a player slot that does not exist in the match is stale lobby/buffer noise
    if (!isSystem && !resolvedPlayer && !(currentTime === 0 && resolvedPlayerName)) {
      return;
    }

    let formattedMessage = rawMessage.replace(/<player_id,\s*(\d+)[^>]*>/gi, (_, pidStr) => {
      const targetPid = parseInt(pidStr, 10);
      const targetPlayer = players.find((p) => (p.slotId ?? p.id) === targetPid);
      return targetPlayer?.name || `Player ${targetPid}`;
    });

    if (isAi || /No resources to build:\s*\d+/i.test(formattedMessage)) {
      formattedMessage = formattedMessage.replace(/No resources to build:\s*(\d+)/gi, (match, idStr) => {
        const buildingId = parseInt(idStr, 10);
        const name = getBuildingName(buildingId);
        return name && name !== "Unknown Building" ? `${match} (${name})` : match;
      });
    }

    const rawDestMap = pickNumber(payload.destinationMap);

    // Drop all spectator broadcast / spectator chats (destinationMap: 1)
    if (rawDestMap === 1) {
      return;
    }

    let scope: "all" | "team" | "direct" | undefined = undefined;
    let recipientPlayerId: number | undefined = undefined;
    let recipientName: string | undefined = undefined;

    if (!isSystem) {
      if (!isTeamGame || channel === 1) {
        scope = "all";
      } else if (rawDestMap !== undefined) {
        const recipientPlayers = players.filter((p) => (rawDestMap & (1 << (p.id + 1))) !== 0);
        if (recipientPlayers.length >= players.length || (rawDestMap & 1020) === 1020) {
          scope = "all";
        } else {
          const otherRecipients = recipientPlayers.filter((p) => p.id !== resolvedPlayerId);
          if (otherRecipients.length === 1) {
            const recipient = otherRecipients[0];
            const isTeammate =
              resolvedPlayer?.teamId !== undefined &&
              resolvedPlayer.teamId > 0 &&
              recipient.teamId !== undefined &&
              recipient.teamId > 0 &&
              recipient.teamId === resolvedPlayer.teamId;
            const senderTeammates = players.filter(
              (p) => p.id !== resolvedPlayerId && p.teamId !== undefined && p.teamId > 0 && p.teamId === resolvedPlayer?.teamId
            );

            // Direct message if sent to an opponent/non-teammate, or singled out from multiple teammates
            if (!isTeammate || senderTeammates.length > 1) {
              scope = "direct";
              recipientPlayerId = recipient.id;
              recipientName = recipient.name;
            } else {
              scope = "team";
            }
          } else {
            scope = "team";
          }
        }
      } else {
        scope = "team";
      }
    }

    chatEvents.push({
      id: `chat-${index}`,
      time: Math.round(currentTime * 10) / 10,
      playerId: resolvedPlayerId,
      playerName: resolvedPlayerName,
      teamId: resolvedPlayer?.teamId,
      isAi,
      message: formattedMessage,
      rawMessage,
      tauntNumber: tauntNumber !== undefined && tauntNumber > 0 ? tauntNumber : undefined,
      channel,
      scope,
      recipientPlayerId,
      recipientName,
      isSystem,
      raw: { ...payload, padding: chatOp.padding },
    });
  });

  return chatEvents.sort((a, b) => a.time - b.time);
};

export type KingSegment = {
  startTime: number;
  endTime: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  garrisonedBuildingId?: number;
  garrisonedBuildingTypeId?: number;
};

export type KingTrack = {
  kingId: number;
  playerId: number;
  segments: KingSegment[];
  eliminatedAt?: number;
};

export type TimelineResult = {
  events: TimelineEvent[];
  mapResources: Record<string, MapResourceType>;
  mapCliffs: Record<string, boolean>;
  chatEvents: ChatEvent[];
  kingTracks: KingTrack[];
  players?: PlayerSummary[];
};

const KING_UNIT_TYPE_ID = 434;
const KING_SPEED_TILES_PER_SECOND = 1.32;

const isGarrisonableBuildingType = (typeId?: number): boolean => {
  if (typeId === undefined) return false;
  const name = getBuildingName(typeId).toLowerCase();
  return (
    name.includes("town center") ||
    name.includes("castle") ||
    name.includes("watch tower") ||
    name.includes("guard tower") ||
    name.includes("keep") ||
    name.includes("donjon") ||
    name.includes("krepost") ||
    name.includes("fortified church") ||
    name.includes("harbor") ||
    name.includes("fortress")
  );
};

export const extractKingTracks = (
  initialInstances: any[] | undefined,
  operations: Record<string, unknown>[] | null,
  players: PlayerSummary[],
  playerMapping: Map<number, number>
): KingTrack[] => {
  if (!initialInstances || initialInstances.length === 0) return [];

  const initialKings = initialInstances.filter(
    (obj) =>
      obj &&
      obj.object_type_id === KING_UNIT_TYPE_ID &&
      typeof obj.player_id === "number" &&
      obj.player_id > 0 &&
      typeof obj.object_id === "number" &&
      typeof obj.x === "number" &&
      typeof obj.y === "number"
  );

  if (initialKings.length === 0) return [];

  const resolveMappedPlayerId = (rawPid: number): number => {
    const bySlot = players.find((p) => (p.slotId ?? p.id) === rawPid);
    if (bySlot) return bySlot.id;
    return playerMapping.get(rawPid) ?? rawPid;
  };

  type BuildingInfo = { x: number; y: number; playerId?: number; buildingTypeId?: number };
  const buildingInfoById = new Map<number, BuildingInfo>();
  const initialGarrisonables: Array<BuildingInfo & { objectId: number }> = [];

  for (const obj of initialInstances) {
    if (
      !obj ||
      typeof obj.object_id !== "number" ||
      typeof obj.x !== "number" ||
      typeof obj.y !== "number" ||
      !isBuildingId(obj.object_type_id)
    ) {
      continue;
    }
    const mappedPid = typeof obj.player_id === "number" && obj.player_id > 0
      ? resolveMappedPlayerId(obj.player_id)
      : obj.player_id;
    const info: BuildingInfo = {
      x: obj.x,
      y: obj.y,
      playerId: mappedPid,
      buildingTypeId: obj.object_type_id,
    };
    buildingInfoById.set(obj.object_id, info);
    if (isGarrisonableBuildingType(obj.object_type_id)) {
      const isDuplicateTcPiece =
        getBuildingName(obj.object_type_id).includes("Town Center") && obj.object_type_id !== 109;
      if (!isDuplicateTcPiece) {
        initialGarrisonables.push({ ...info, objectId: obj.object_id });
      }
    }
  }

  const builtGarrisonables: Array<{
    time: number;
    playerId: number;
    x: number;
    y: number;
    buildingTypeId: number;
  }> = [];
  const rawInteractHints = new Map<number, { x: number; y: number; time: number }>();
  const firstGatherpointByBuilding = new Map<number, { x: number; y: number; time: number; playerId: number }>();
  const eliminatedTimeByPlayerId = new Map<number, number>();

  if (operations) {
    let lastTime = 0;
    for (let i = 0; i < operations.length; i++) {
      const op = operations[i] as any;
      if (op?.Sync?.checksum) {
        const sync = op.Sync.checksum;
        if (typeof sync.current_time_ms === "number" && Array.isArray(sync.player_stats)) {
          const syncTime = sync.current_time_ms / 1000;
          if (syncTime > 5) {
            for (const stat of sync.player_stats) {
              if (
                typeof stat.player_id === "number" &&
                stat.player_id > 0 &&
                typeof stat.total_objects === "number" &&
                stat.total_objects === 0
              ) {
                const pid = resolveMappedPlayerId(stat.player_id);
                const prev = eliminatedTimeByPlayerId.get(pid);
                if (prev === undefined || syncTime < prev) {
                  eliminatedTimeByPlayerId.set(pid, syncTime);
                }
              }
            }
          }
        }
        continue;
      }

      const action = op?.Action as Record<string, unknown> | undefined;
      if (!action) continue;
      if (action.world_time !== undefined) {
        lastTime = (pickNumber(action.world_time) ?? 0) / 1000;
      }
      const actionData = action.action_data as Record<string, unknown> | undefined;
      if (!actionData) continue;
      const actionType = Object.keys(actionData)[0];
      if (!actionType) continue;
      const payload = actionData[actionType] as Record<string, any>;

      if (actionType === "Resign") {
        const rawPid = pickNumber(payload?.player_id);
        if (rawPid !== undefined && rawPid > 0) {
          const pid = resolveMappedPlayerId(rawPid);
          const prev = eliminatedTimeByPlayerId.get(pid);
          if (prev === undefined || lastTime < prev) {
            eliminatedTimeByPlayerId.set(pid, lastTime);
          }
        }
        continue;
      }

      const rawPid = pickNumber(payload?.player_id);
      if (!rawPid) continue;
      const pid = resolveMappedPlayerId(rawPid);

      if (actionType === "Build" && Array.isArray(payload.data) && payload.data.length >= 28) {
        const parsed = parseActionData("Build", payload.data);
        if (
          parsed &&
          "x" in parsed &&
          typeof parsed.x === "number" &&
          typeof parsed.y === "number" &&
          "buildingTypeId" in parsed &&
          isGarrisonableBuildingType(parsed.buildingTypeId)
        ) {
          builtGarrisonables.push({
            time: lastTime,
            playerId: pid,
            x: parsed.x,
            y: parsed.y,
            buildingTypeId: parsed.buildingTypeId!,
          });
        }
      } else if (
        actionType === "Interact" &&
        typeof payload.target_id === "number" &&
        payload.target_id > 0 &&
        typeof payload.x === "number" &&
        typeof payload.y === "number" &&
        payload.x >= 0 &&
        payload.y >= 0
      ) {
        if (!rawInteractHints.has(payload.target_id)) {
          rawInteractHints.set(payload.target_id, { x: payload.x, y: payload.y, time: lastTime });
        }
      } else if (actionType === "Gatherpoint" && Array.isArray(payload.data) && payload.data.length >= 25) {
        const bytes = Uint8Array.from(payload.data);
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const sel = view.getUint32(0, true);
        const gx = view.getFloat32(4, true);
        const gy = view.getFloat32(8, true);
        const targetId = view.getInt32(12, true);
        if (sel === 1 && bytes.byteLength >= 25 && gx >= 0 && gy >= 0) {
          const bId = view.getUint32(bytes.byteLength - 4, true);
          if (targetId === bId) {
            rawInteractHints.set(bId, { x: gx, y: gy, time: lastTime });
          } else if (!firstGatherpointByBuilding.has(bId)) {
            firstGatherpointByBuilding.set(bId, { x: gx, y: gy, time: lastTime, playerId: pid });
          }
        }
      }
    }
  }

  const resolveBuildingInfo = (
    bId: number,
    playerId: number,
    nowT: number,
    fallbackPos: { x: number; y: number }
  ): BuildingInfo | undefined => {
    const existing = buildingInfoById.get(bId);
    if (existing) return existing;

    const candidates = builtGarrisonables.filter((b) => b.playerId === playerId && b.time <= nowT + 1);

    const hint = rawInteractHints.get(bId);
    if (hint) {
      let bestMatch: (typeof builtGarrisonables)[number] | undefined;
      let bestDist = Infinity;
      for (const c of candidates) {
        const d = Math.hypot(c.x - hint.x, c.y - hint.y);
        if (d < bestDist) {
          bestDist = d;
          bestMatch = c;
        }
      }
      const resolved: BuildingInfo =
        bestMatch && bestDist <= 3.5
          ? { x: bestMatch.x, y: bestMatch.y, playerId, buildingTypeId: bestMatch.buildingTypeId }
          : { x: hint.x, y: hint.y, playerId };
      buildingInfoById.set(bId, resolved);
      return resolved;
    }

    const gp = firstGatherpointByBuilding.get(bId);
    if (gp && candidates.length > 0) {
      let bestMatch: (typeof builtGarrisonables)[number] | undefined;
      let bestDist = Infinity;
      for (const c of candidates) {
        if (c.time > gp.time + 1) continue;
        const d = Math.hypot(c.x - gp.x, c.y - gp.y);
        if (d < bestDist) {
          bestDist = d;
          bestMatch = c;
        }
      }
      if (bestMatch && bestDist <= 20) {
        const resolved: BuildingInfo = {
          x: bestMatch.x,
          y: bestMatch.y,
          playerId,
          buildingTypeId: bestMatch.buildingTypeId,
        };
        buildingInfoById.set(bId, resolved);
        return resolved;
      }
    }

    if (candidates.length > 0) {
      let bestMatch: (typeof builtGarrisonables)[number] | undefined;
      let bestDist = Infinity;
      for (const c of candidates) {
        const d = Math.hypot(c.x - fallbackPos.x, c.y - fallbackPos.y);
        if (d < bestDist) {
          bestDist = d;
          bestMatch = c;
        }
      }
      if (bestMatch) {
        return {
          x: bestMatch.x,
          y: bestMatch.y,
          playerId,
          buildingTypeId: bestMatch.buildingTypeId,
        };
      }
    }

    return undefined;
  };

  type Waypoint = {
    x: number;
    y: number;
    garrisonBuildingId?: number;
    garrisonBuildingTypeId?: number;
  };

  type KingSimState = {
    kingId: number;
    playerId: number;
    x: number;
    y: number;
    t: number;
    waypoints: Waypoint[];
    garrisonedBuildingId?: number;
    garrisonedBuildingTypeId?: number;
    segments: KingSegment[];
  };

  const stateByKingId = new Map<number, KingSimState>();
  for (const k of initialKings) {
    const pid = resolveMappedPlayerId(k.player_id);
    const preGarrisoned = initialGarrisonables.find(
      (b) => b.playerId === pid && Math.hypot(b.x - k.x, b.y - k.y) < 0.6
    );
    const player = players.find((p) => p.id === pid);
    const waypoints: Waypoint[] = [];
    if (!preGarrisoned && player?.ai) {
      // AoE2:DE AI Kings walk to their starting Castle (or TC / Tower if none) inside
      // the deterministic simulation without emitting a replay Move/Order packet.
      const owned = initialGarrisonables.filter((b) => b.playerId === pid);
      const nearest = (list: typeof owned) =>
        list.reduce<(typeof owned)[number] | undefined>((best, b) => {
          if (!best) return b;
          return Math.hypot(b.x - k.x, b.y - k.y) < Math.hypot(best.x - k.x, best.y - k.y) ? b : best;
        }, undefined);
      const castles = owned.filter((b) => getBuildingName(b.buildingTypeId).toLowerCase().includes("castle"));
      const tcs = owned.filter((b) => getBuildingName(b.buildingTypeId).toLowerCase().includes("town center"));
      const towers = owned.filter((b) => {
        const n = getBuildingName(b.buildingTypeId).toLowerCase();
        return n.includes("watch tower") || n.includes("guard tower") || n.includes("keep") || n.includes("donjon");
      });
      const target = nearest(castles) ?? nearest(tcs) ?? nearest(towers);
      if (target) {
        waypoints.push({
          x: target.x,
          y: target.y,
          garrisonBuildingId: target.objectId,
          garrisonBuildingTypeId: target.buildingTypeId,
        });
      }
    }
    stateByKingId.set(k.object_id, {
      kingId: k.object_id,
      playerId: pid,
      x: preGarrisoned ? preGarrisoned.x : k.x,
      y: preGarrisoned ? preGarrisoned.y : k.y,
      t: 0,
      waypoints,
      garrisonedBuildingId: preGarrisoned?.objectId,
      garrisonedBuildingTypeId: preGarrisoned?.buildingTypeId,
      segments: [],
    });
  }

  const pushSegment = (st: KingSimState, seg: KingSegment) => {
    if (seg.endTime - seg.startTime <= 1e-6) return;
    const prev = st.segments[st.segments.length - 1];
    if (
      prev &&
      Math.abs(prev.endTime - seg.startTime) <= 1e-6 &&
      prev.x0 === prev.x1 &&
      prev.y0 === prev.y1 &&
      seg.x0 === seg.x1 &&
      seg.y0 === seg.y1 &&
      prev.x1 === seg.x0 &&
      prev.y1 === seg.y0 &&
      prev.garrisonedBuildingId === seg.garrisonedBuildingId &&
      prev.garrisonedBuildingTypeId === seg.garrisonedBuildingTypeId
    ) {
      prev.endTime = seg.endTime;
      return;
    }
    st.segments.push(seg);
  };

  const advanceKingTo = (st: KingSimState, targetT: number) => {
    let dt = targetT - st.t;
    if (dt <= 0) return;

    while (dt > 1e-6 && st.waypoints.length > 0) {
      const wp = st.waypoints[0];
      const dx = wp.x - st.x;
      const dy = wp.y - st.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= 1e-4) {
        st.x = wp.x;
        st.y = wp.y;
        if (wp.garrisonBuildingId !== undefined) {
          st.garrisonedBuildingId = wp.garrisonBuildingId;
          st.garrisonedBuildingTypeId = wp.garrisonBuildingTypeId;
          st.waypoints = [];
          break;
        }
        st.waypoints.shift();
        continue;
      }

      const travelTime = dist / KING_SPEED_TILES_PER_SECOND;
      if (travelTime <= dt) {
        pushSegment(st, {
          startTime: st.t,
          endTime: st.t + travelTime,
          x0: st.x,
          y0: st.y,
          x1: wp.x,
          y1: wp.y,
        });
        st.x = wp.x;
        st.y = wp.y;
        st.t += travelTime;
        dt -= travelTime;
        if (wp.garrisonBuildingId !== undefined) {
          st.garrisonedBuildingId = wp.garrisonBuildingId;
          st.garrisonedBuildingTypeId = wp.garrisonBuildingTypeId;
          st.waypoints = [];
          break;
        }
        st.waypoints.shift();
      } else {
        const ratio = dt / travelTime;
        const nx = st.x + dx * ratio;
        const ny = st.y + dy * ratio;
        pushSegment(st, {
          startTime: st.t,
          endTime: targetT,
          x0: st.x,
          y0: st.y,
          x1: nx,
          y1: ny,
        });
        st.x = nx;
        st.y = ny;
        st.t = targetT;
        dt = 0;
      }
    }

    if (st.t < targetT) {
      pushSegment(st, {
        startTime: st.t,
        endTime: targetT,
        x0: st.x,
        y0: st.y,
        x1: st.x,
        y1: st.y,
        garrisonedBuildingId: st.garrisonedBuildingId,
        garrisonedBuildingTypeId: st.garrisonedBuildingTypeId,
      });
      st.t = targetT;
    }
  };

  let maxActionTime = 0;
  if (operations) {
    const lastSelectedByPlayer = new Map<number, number[]>();
    const activeGatherpointByBuilding = new Map<number, { x: number; y: number }>();

    for (let i = 0; i < operations.length; i++) {
      const action = (operations[i] as any)?.Action as Record<string, unknown> | undefined;
      if (!action) continue;
      const t = (pickNumber(action.world_time) ?? 0) / 1000;
      if (t > maxActionTime) maxActionTime = t;

      const actionData = action.action_data as Record<string, unknown> | undefined;
      if (!actionData) continue;
      const actionType = Object.keys(actionData)[0];
      if (!actionType) continue;
      const payload = actionData[actionType] as Record<string, any>;
      const rawPid = pickNumber(payload?.player_id);
      if (!rawPid) continue;
      const pid = resolveMappedPlayerId(rawPid);

      if (actionType === "Gatherpoint" && Array.isArray(payload.data) && payload.data.length >= 25) {
        const parsed = parseActionData("Gatherpoint", payload.data);
        if (parsed && "x" in parsed && typeof parsed.x === "number" && typeof parsed.y === "number" && parsed.x >= 0 && parsed.y >= 0 && Array.isArray(parsed.unitIds)) {
          for (const bId of parsed.unitIds) {
            activeGatherpointByBuilding.set(bId, { x: parsed.x, y: parsed.y });
          }
        }
      }

      // Ground-truth coordinate re-sync when any unit right-clicks/interacts with a King
      if (
        actionType === "Interact" &&
        typeof payload.target_id === "number" &&
        stateByKingId.has(payload.target_id) &&
        typeof payload.x === "number" &&
        typeof payload.y === "number" &&
        payload.x >= 0 &&
        payload.y >= 0
      ) {
        const targetKing = stateByKingId.get(payload.target_id)!;
        advanceKingTo(targetKing, t);
        // A unit can only be targeted directly by Interact while outside a building,
        // so clear any stale garrison state (e.g. damage-driven AI auto-eject).
        targetKing.garrisonedBuildingId = undefined;
        targetKing.garrisonedBuildingTypeId = undefined;
        targetKing.waypoints = [];
        targetKing.x = payload.x;
        targetKing.y = payload.y;
      }

      // Handle Ungarrison / Release
      if (
        (actionType === "Release" || actionType === "Ungarrison") &&
        Array.isArray(payload.data) &&
        payload.data.length >= 25
      ) {
        const bytes = Uint8Array.from(payload.data);
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const sel = view.getUint32(0, true);
        const rx = view.getFloat32(4, true);
        const ry = view.getFloat32(8, true);
        const targetUnitId = view.getInt32(12, true);
        const bIds: number[] = [];
        for (let k = 0; k < sel; k++) {
          const off = bytes.byteLength - (sel - k) * 4;
          if (off >= 21) bIds.push(view.getUint32(off, true));
        }
        for (const st of stateByKingId.values()) {
          if (st.garrisonedBuildingId !== undefined && bIds.includes(st.garrisonedBuildingId)) {
            if (targetUnitId === -1 || targetUnitId === st.kingId) {
              advanceKingTo(st, t);
              const prevBuildingId = st.garrisonedBuildingId;
              st.garrisonedBuildingId = undefined;
              st.garrisonedBuildingTypeId = undefined;
              const dest =
                rx >= 0 && ry >= 0
                  ? { x: rx, y: ry }
                  : activeGatherpointByBuilding.get(prevBuildingId);
              if (dest) {
                st.waypoints = [{ x: dest.x, y: dest.y }];
              }
            }
          }
        }
      }

      // Handle building deletion while a King is garrisoned inside
      if (actionType === "Delete") {
        let deletedId = pickNumber(payload.object_id) ?? pickNumber(payload.unit_id);
        if (deletedId === undefined && Array.isArray(payload.data) && payload.data.length >= 4) {
          const bytes = Uint8Array.from(payload.data);
          const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          deletedId = view.getUint32(0, true);
        }
        if (deletedId !== undefined) {
          for (const st of stateByKingId.values()) {
            if (st.garrisonedBuildingId === deletedId) {
              advanceKingTo(st, t);
              st.garrisonedBuildingId = undefined;
              st.garrisonedBuildingTypeId = undefined;
            }
          }
        }
      }

      const parsedData = Array.isArray(payload.data) ? parseActionData(actionType, payload.data) : undefined;

      // If a new building is placed overlapping a King's garrisoned building, the
      // garrisoned building might have been destroyed — un-garrison the King so it
      // doesn't falsely appear inside the newly built structure.
      if (
        actionType === "Build" &&
        parsedData &&
        "x" in parsedData &&
        typeof parsedData.x === "number" &&
        typeof parsedData.y === "number" &&
        "buildingTypeId" in parsedData &&
        typeof parsedData.buildingTypeId === "number"
      ) {
        const { w: bw, h: bh } = getBuildingFootprint(parsedData.buildingTypeId);
        if (bw > 0 && bh > 0) {
          for (const st of stateByKingId.values()) {
            if (st.garrisonedBuildingId === undefined) continue;
            const { w: gw, h: gh } =
              st.garrisonedBuildingTypeId !== undefined
                ? getBuildingFootprint(st.garrisonedBuildingTypeId)
                : { w: 1, h: 1 };
            const overlapX = Math.abs(parsedData.x - st.x) < (bw + Math.max(1, gw)) * 0.5;
            const overlapY = Math.abs(parsedData.y - st.y) < (bh + Math.max(1, gh)) * 0.5;
            if (overlapX && overlapY) {
              advanceKingTo(st, t);
              st.garrisonedBuildingId = undefined;
              st.garrisonedBuildingTypeId = undefined;
            }
          }
        }
      }
      let unitIds: number[] | undefined;
      if (parsedData && "unitIds" in parsedData && Array.isArray(parsedData.unitIds) && parsedData.unitIds.length > 0) {
        unitIds = parsedData.unitIds;
      } else if (Array.isArray(payload.unit_ids) && payload.unit_ids.length > 0) {
        unitIds = payload.unit_ids;
      } else if (Array.isArray(payload.object_ids) && payload.object_ids.length > 0) {
        unitIds = payload.object_ids;
      } else if (payload.selected === -1) {
        unitIds = lastSelectedByPlayer.get(pid);
      }

      if (unitIds && unitIds.length > 0 && (actionType === "Move" || actionType === "Interact")) {
        lastSelectedByPlayer.set(pid, unitIds);
      }

      if (!unitIds || unitIds.length === 0) continue;

      const isShift =
        payload.unknown2 === 256 ||
        payload.multiple === 1 ||
        payload.multiple === 256;

      // Also move King if garrisoned inside a moving Transport Ship
      for (const st of stateByKingId.values()) {
        const isKingSelected = unitIds.includes(st.kingId);
        const isCarrierSelected =
          !isKingSelected &&
          st.garrisonedBuildingId !== undefined &&
          unitIds.includes(st.garrisonedBuildingId);

        if (!isKingSelected && !isCarrierSelected) continue;

        advanceKingTo(st, t);

        if (
          actionType === "Move" ||
          actionType === "Interact" ||
          actionType === "Patrol" ||
          actionType === "DeAttackMove" ||
          actionType === "AiMove" ||
          actionType === "AiInteract"
        ) {
          let tx = pickNumber(payload.x);
          let ty = pickNumber(payload.y);
          if ((tx === undefined || ty === undefined) && parsedData && "x" in parsedData && "y" in parsedData) {
            tx = pickNumber(parsedData.x);
            ty = pickNumber(parsedData.y);
          }
          if (tx !== undefined && ty !== undefined && tx >= 0 && ty >= 0) {
            if (isKingSelected) {
              st.garrisonedBuildingId = undefined;
              st.garrisonedBuildingTypeId = undefined;
            }
            if (isShift) {
              st.waypoints.push({ x: tx, y: ty });
            } else {
              st.waypoints = [{ x: tx, y: ty }];
            }
          }
        } else if (
          isKingSelected &&
          actionType === "Order" &&
          payload.order_type === "UnknownOrder5" &&
          typeof payload.building_id === "number" &&
          payload.building_id > 0
        ) {
          const bInfo = resolveBuildingInfo(payload.building_id, st.playerId, t, { x: st.x, y: st.y });
          if (bInfo) {
            const wp: Waypoint = {
              x: bInfo.x,
              y: bInfo.y,
              garrisonBuildingId: payload.building_id,
              garrisonBuildingTypeId: bInfo.buildingTypeId,
            };
            if (isShift) {
              st.waypoints.push(wp);
            } else {
              st.garrisonedBuildingId = undefined;
              st.garrisonedBuildingTypeId = undefined;
              st.waypoints = [wp];
            }
          } else {
            // Unknown mobile container (e.g. Transport Ship without prior static hint): mark garrisoned at current location
            st.garrisonedBuildingId = payload.building_id;
            st.garrisonedBuildingTypeId = undefined;
            st.waypoints = [];
          }
        } else if (actionType === "Stop" || actionType === "Follow") {
          if (!isShift) {
            st.waypoints = [];
          }
        }
      }
    }
  }

  const finalHorizon = Math.max(maxActionTime + 60, 1);
  const tracks: KingTrack[] = [];
  for (const st of stateByKingId.values()) {
    const elimTime = eliminatedTimeByPlayerId.get(st.playerId);
    advanceKingTo(st, elimTime !== undefined ? Math.min(elimTime, finalHorizon) : finalHorizon);
    if (st.segments.length === 0) {
      st.segments.push({
        startTime: 0,
        endTime: elimTime ?? finalHorizon,
        x0: st.x,
        y0: st.y,
        x1: st.x,
        y1: st.y,
        garrisonedBuildingId: st.garrisonedBuildingId,
        garrisonedBuildingTypeId: st.garrisonedBuildingTypeId,
      });
    }
    tracks.push({
      kingId: st.kingId,
      playerId: st.playerId,
      segments: st.segments,
      eliminatedAt: elimTime,
    });
  }

  return tracks;
};

export const buildTimeline = (
  replay: unknown,
  summary?: any
): TimelineResult => {
  if (!replay) return { events: [], mapResources: {}, mapCliffs: {}, chatEvents: [], kingTracks: [] };
  const replayRecord = normalizeReplay(replay) as Record<string, unknown>;
  const operations = Array.isArray(replayRecord.operations)
    ? (replayRecord.operations as Record<string, unknown>[])
    : null;
  const events: TimelineEvent[] = [];
  const players = summarizePlayers(replayRecord, summary);
  const playerById = new Map<number, PlayerSummary>(players.map((p) => [p.id, p]));
  const playerMapping = buildPlayerMapping(operations ?? [], players);
  const chatEvents = extractChatEvents(replayRecord, summary, players, playerMapping);

  // Process initial object instances if available
  const zheader = replayRecord.zheader as any;
  const initialMap = zheader?.initial;
  // Account for both Map and plain object access
  const initialInstances = (typeof initialMap?.get === "function"
    ? initialMap.get("initial_object_instances")
    : (initialMap as any)?.initial_object_instances) as any[];

  const mapResources: Record<string, MapResourceType> = {};
  const mapCliffs: Record<string, boolean> = {};

  if (initialInstances) {
    const gaiaCombinations: Record<string, number> = {};

    initialInstances.forEach((obj, idx) => {
      // Process Gaia (player 0) objects for analysis
      if (obj.player_id === 0) {
        const entity = getEntity(obj.object_type_id);
        const entityName = getEntityName(obj.object_type_id) ?? `Unknown (${obj.object_type_id})`;

        if (DEBUG) {
          const comboKey = `${entityName} (Type ${obj.object_type_id}, Kind ${obj.object_kind})`;
          gaiaCombinations[comboKey] = (gaiaCombinations[comboKey] || 0) + 1;
        }

        // Track resource locations
        if (entityName.includes("Gold Mine") || obj.object_type_id === 2170) {
          mapResources[`${Math.floor(obj.x)},${Math.floor(obj.y)}`] = "gold";
        } else if (entityName.includes("Stone Mine")) {
          mapResources[`${Math.floor(obj.x)},${Math.floor(obj.y)}`] = "stone";
        } else if (entityName === "Relic") {
          mapResources[`${Math.floor(obj.x)},${Math.floor(obj.y)}`] = "relic";
        } else if (
          entityName.includes("Forage Bush") ||
          entityName.includes("Fruit Bush") ||
          entityName.includes("Pineapple Bush") ||
          entityName.includes("Papaya Tree")
        ) {
          mapResources[`${Math.floor(obj.x)},${Math.floor(obj.y)}`] = "forage";
        } else if (
          entityName.toLowerCase().includes("tree") ||
          entityName.toLowerCase().includes("bush") ||
          entityName.toLowerCase().includes("reeds")
        ) {
          mapResources[`${Math.floor(obj.x)},${Math.floor(obj.y)}`] = "wood";
        } else if (
          (entity?.class === 1 || entity?.class === 6) &&
          obj.x !== undefined && obj.y !== undefined &&
          !entityName.toLowerCase().includes("blocker")
        ) {
          const footprint = getBuildingFootprint(obj.object_type_id);
          const w = footprint.w;
          const h = footprint.h;
          const startX = Math.floor(obj.x - w / 2);
          const startY = Math.floor(obj.y - h / 2);
          for (let dy = 0; dy < h; dy++) {
            for (let dx = 0; dx < w; dx++) {
              mapCliffs[`${startX + dx},${startY + dy}`] = true;
            }
          }
        } else if (
          isBuildingId(obj.object_type_id) &&
          obj.x !== undefined &&
          obj.y !== undefined
        ) {
          const footprint = getBuildingFootprint(obj.object_type_id);
          if (footprint && footprint.w > 0 && footprint.h > 0) {
            // Deduplicate: There are 4 pieces for the starting Town Center.
            // If we already added an event for this specific Town Center, skip the duplicates.
            const isTC = getBuildingName(obj.object_type_id).includes("Town Center");
            if (isTC && obj.object_type_id !== 109) return;

            events.push({
              id: `initial-gaia-${obj.object_id ?? idx}`,
              time: 0,
              playerId: 0,
              type: "Build",
              category: "build",
              x: obj.x,
              y: obj.y,
              buildingTypeId: obj.object_type_id,
              raw: { ...obj, isInitial: true },
            });
          }
        }
        return;
      }

      const isBuilding = isBuildingId(obj.object_type_id);
      if (!isBuilding) {
        const initialPlayer = players.find((p) => (p.slotId ?? p.id) === obj.player_id);
        const entity = getEntity(obj.object_type_id);
        if (
          initialPlayer &&
          entity &&
          entity.type === 5 &&
          !entity.name.toLowerCase().includes("annex")
        ) {
          events.push({
            id: `initial-unit-${obj.object_id ?? idx}`,
            time: 0,
            playerId: initialPlayer.id,
            type: "Train",
            category: "train",
            unitTypeId: obj.object_type_id,
            raw: { ...obj, isInitial: true },
          });
        }
        return;
      }

      // Deduplicate: There are 4 pieces for the starting Town Center.
      // If we already added an event for this specific Town Center, skip the duplicates.
      const isTC = getBuildingName(obj.object_type_id).includes("Town Center");
      if (isTC && obj.object_type_id !== 109) return;

      const initialPlayer = players.find((p) => (p.slotId ?? p.id) === obj.player_id);
      events.push({
        id: `initial-${obj.object_id ?? idx}`,
        time: 0,
        playerId: initialPlayer ? initialPlayer.id : obj.player_id,
        type: "Build",
        category: "build",
        x: obj.x,
        y: obj.y,
        buildingTypeId: obj.object_type_id,
        raw: { ...obj, isInitial: true },
      });
    });

    if (DEBUG) {
      console.log("Gaia resources:", gaiaCombinations);
    }
  }

  if (operations) {
    const actionTypeCounts: Record<string, number> = {};

    const lastUnitIds = new Map<number, number[]>();

    operations.forEach((op, index) => {
      const action = op.Action as Record<string, unknown> | undefined;
      if (!action) return;

      const time = (pickNumber(action.world_time) ?? 0) / 1000;
      const actionData = action.action_data as Record<string, unknown> | undefined;
      if (!actionData) return;

      const actionType = Object.keys(actionData)[0];
      if (!actionType) return;

      if (DEBUG) {
        actionTypeCounts[actionType] = (actionTypeCounts[actionType] || 0) + 1;
      }

      const payload = actionData[actionType] as Record<string, unknown>;
      const rawPlayerId = pickNumber(payload?.player_id);
      if (!rawPlayerId) return;

      // Adjust player ID based on mapping
      const playerId = playerMapping.get(rawPlayerId) ?? rawPlayerId;

      const player = playerById.get(playerId);
      const civId = player?.civId;
      const category = classifyEvent(actionType);
      const data = Array.isArray(payload?.data) ? parseActionData(actionType, payload.data as number[]) : undefined;

      let position: { x: number; y: number } | undefined;
      if (typeof payload.x === "number" && typeof payload.y === "number") {
        position = { x: payload.x, y: payload.y };
      } else if (data && "x" in data && typeof data.x === "number" && "y" in data && typeof data.y === "number") {
        position = { x: data.x, y: data.y };
      }

      let unitId: string | number | undefined;
      let unitIds: number[] | undefined;
      if (data && "unitIds" in data && Array.isArray(data.unitIds) && data.unitIds.length > 0) {
        unitIds = data.unitIds as number[];
        unitId = unitIds[0];
      } else if (data && "unitId" in data) {
        unitId = data.unitId as string | number;
      } else if (Array.isArray(payload?.unit_ids) && payload.unit_ids.length > 0) {
        unitIds = payload.unit_ids as number[];
        unitId = unitIds[0];
      }

      if (!unitIds && payload.selected === -1) {
        unitIds = lastUnitIds.get(playerId);
        if (unitIds && unitIds.length > 0) {
          unitId = unitIds[0];
        }
      }

      if (unitIds && unitIds.length > 0) {
        lastUnitIds.set(playerId, unitIds);
      }

      const unitTypeId = (data && "unitTypeId" in data)
        ? pickNumber(data.unitTypeId)
        : pickNumber(payload?.unit_id);

      let buildingTypeId = (data && "buildingTypeId" in data)
        ? pickNumber(data.buildingTypeId)
        : undefined;

      // Handle Polish Folwark (replaces Mill)
      const buildingName = getBuildingName(buildingTypeId);
      if (civId === 38 && buildingName.includes("Mill")) {
        buildingTypeId = 1711;
      }

      const techId = pickNumber(payload?.technology_type);

      // Expand wall commands into per-tile events
      if (actionType === "Wall" && data && "tiles" in data) {
        const wall = data as { tiles: { x: number; y: number }[]; buildingTypeId: number };
        wall.tiles.forEach((tile, tileIdx) => {
          const tileId = `${actionType}-${playerId}-${index}-${tileIdx}`;
          events.push({
            id: tileId,
            time,
            playerId,
            type: actionType,
            category,
            x: tile.x,
            y: tile.y,
            unitId,
            unitTypeId,
            buildingTypeId: wall.buildingTypeId,
            techId,
            raw: { ...(payload ?? {}), ...data },
          });
        });
        return;
      }

      // Expand horizontal/vertical gate foundations into 4 discrete tiles
      const horizontalGateFoundations = [800, 665, 666];
      const verticalGateFoundations = [804, 673, 674];

      const gateFoundationsToOpen: Record<number, number> = {
        800: 798, // Palisade Horizontal
        804: 802, // Palisade Vertical
        665: 661, // Stone Horizontal
        673: 669, // Stone Vertical
        666: 662, // Fortified Horizontal
        674: 670, // Fortified Vertical
      };

      if (actionType === "Build" && position && buildingTypeId && (horizontalGateFoundations.includes(buildingTypeId) || verticalGateFoundations.includes(buildingTypeId))) {
        const isHorizontal = horizontalGateFoundations.includes(buildingTypeId);
        const offsets = isHorizontal
          ? [[-2, -1], [-1, 0], [0, 1], [1, 2]]
          : [[-2, 1], [-1, 0], [0, -1], [1, -2]];

        // 1. First Outer Foundation
        events.push({
          id: `${actionType}-${playerId}-${index}-0`,
          time,
          playerId,
          type: actionType,
          category,
          x: position!.x + offsets[0][0],
          y: position!.y + offsets[0][1],
          unitId,
          unitTypeId,
          buildingTypeId,
          techId,
          raw: { ...(payload ?? {}), ...data },
        });

        // 2. Middle Open Gate (one building for segments 1 and 2)
        const openId = gateFoundationsToOpen[buildingTypeId];
        events.push({
          id: `${actionType}-${playerId}-${index}-middle`,
          time,
          playerId,
          type: actionType,
          category,
          x: position!.x,
          y: isHorizontal ? position!.y + 1 : position!.y,
          unitId,
          unitTypeId,
          buildingTypeId: openId,
          techId,
          raw: { ...(payload ?? {}), ...data },
        });

        // 3. Second Outer Foundation
        events.push({
          id: `${actionType}-${playerId}-${index}-3`,
          time,
          playerId,
          type: actionType,
          category,
          x: position!.x + offsets[3][0],
          y: position!.y + offsets[3][1],
          unitId,
          unitTypeId,
          buildingTypeId,
          techId,
          raw: { ...(payload ?? {}), ...data },
        });

        return;
      }

      const raw: Record<string, unknown> = { ...(payload ?? {}), ...data };
      if (category === "market" && (pickNumber(raw.amount) ?? 0) <= 0) {
        return;
      }

      const id = `${actionType}-${playerId}-${index}`;
      events.push({
        id,
        time,
        playerId,
        type: actionType,
        category,
        x: position?.x,
        y: position?.y,
        unitId,
        unitIds: category === "move" || category === "gatherpoint" ? unitIds : undefined,
        unitTypeId,
        buildingTypeId,
        techId,
        raw,
      });
    });

    if (DEBUG) {
      console.log("Action types:", actionTypeCounts);
    }
  }

  const kingTracks = extractKingTracks(initialInstances, operations, players, playerMapping);

  return {
    events: events.sort((a, b) => a.time - b.time),
    mapResources,
    mapCliffs,
    chatEvents,
    kingTracks,
    players,
  };
};

/**
 * Determines the player's opening strategy based on the military unit
 * they made the most of out of their first 5 trained military units.
 * Returns undefined if there are no military units built or if there is a tie for the most.
 */
export const determineOpening = (events: TimelineEvent[]): string | undefined => {
  const firstFiveMilitaryUnits: string[] = [];

  for (const event of events) {
    if (event.category !== "train" || event.raw?.isInitial) continue;
    if (event.unitTypeId === undefined) continue;

    const unitName = getUnitName(event.unitTypeId);
    if (!unitName || unitName === "Unknown Unit" || isEconomic(unitName)) continue;

    const rawAmount = event.raw?.amount;
    const amount = typeof rawAmount === "number" && rawAmount > 0 ? rawAmount : 1;

    for (let i = 0; i < amount && firstFiveMilitaryUnits.length < 5; i++) {
      firstFiveMilitaryUnits.push(unitName);
    }

    if (firstFiveMilitaryUnits.length >= 5) break;
  }

  if (firstFiveMilitaryUnits.length === 0) {
    return undefined;
  }

  const counts = new Map<string, number>();
  for (const unit of firstFiveMilitaryUnits) {
    counts.set(unit, (counts.get(unit) || 0) + 1);
  }

  let maxCount = 0;
  let topUnit: string | undefined;
  let isTie = false;

  for (const [unit, count] of counts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      topUnit = unit;
      isTie = false;
    } else if (count === maxCount) {
      isTie = true;
    }
  }

  if (isTie || !topUnit) {
    return undefined;
  }

  return topUnit;
};

export const extractPlayerStats = (
  events: TimelineEvent[],
  durationSeconds: number | undefined,
  players?: PlayerSummary[],
  chatEvents?: ChatEvent[],
  rawReplayOrOps?: any
): PlayerStats[] => {
  const ops: Record<string, unknown>[] = Array.isArray(rawReplayOrOps)
    ? rawReplayOrOps
    : Array.isArray(rawReplayOrOps?.operations)
      ? rawReplayOrOps.operations
      : Array.isArray(rawReplayOrOps?.chapters?.[0]?.operations)
        ? rawReplayOrOps.chapters[0].operations
        : [];

  const playerById = new Map<number, PlayerSummary>(players?.map((p) => [p.id, p]) ?? []);
  const playersBySlot = new Map<number, PlayerSummary[]>();
  players?.forEach((p) => {
    const slot = p.slotId ?? p.id;
    if (slot !== undefined) {
      const list = playersBySlot.get(slot) ?? [];
      list.push(p);
      playersBySlot.set(slot, list);
    }
  });

  // Pre-collect sync checksum player stats across the match
  const rawResourcesByPlayer = new Map<number, TimeSeriesPoint[]>();
  const rawObjectsByPlayer = new Map<number, TimeSeriesPoint[]>();

  if (ops.length > 0) {
    for (let i = 0; i < ops.length; i++) {
      const syncChecksum = (ops[i] as any)?.Sync?.checksum;
      if (
        syncChecksum &&
        Array.isArray(syncChecksum.player_stats) &&
        typeof syncChecksum.current_time_ms === "number"
      ) {
        const minute = Math.round((syncChecksum.current_time_ms / 60000) * 100) / 100;
        for (const stat of syncChecksum.player_stats) {
          if (typeof stat.player_id === "number" && stat.player_id > 0) {
            const slot = stat.player_id;
            const targetPlayers = playersBySlot.get(slot) ?? (playerById.has(slot) ? [playerById.get(slot)!] : []);

            if (targetPlayers.length > 0) {
              for (const p of targetPlayers) {
                if (!rawResourcesByPlayer.has(p.id)) rawResourcesByPlayer.set(p.id, []);
                if (!rawObjectsByPlayer.has(p.id)) rawObjectsByPlayer.set(p.id, []);

                if (typeof stat.total_resources === "number") {
                  rawResourcesByPlayer.get(p.id)!.push({ minute, value: stat.total_resources });
                }
                if (typeof stat.total_objects === "number") {
                  rawObjectsByPlayer.get(p.id)!.push({ minute, value: stat.total_objects });
                }
              }
            } else {
              if (!rawResourcesByPlayer.has(slot)) rawResourcesByPlayer.set(slot, []);
              if (!rawObjectsByPlayer.has(slot)) rawObjectsByPlayer.set(slot, []);

              if (typeof stat.total_resources === "number") {
                rawResourcesByPlayer.get(slot)!.push({ minute, value: stat.total_resources });
              }
              if (typeof stat.total_objects === "number") {
                rawObjectsByPlayer.get(slot)!.push({ minute, value: stat.total_objects });
              }
            }
          }
        }
      }
    }
  }

  const maxGameMinute = events.length > 0 ? Math.floor(events[events.length - 1].time / 60) : 0;
  const eventsByPlayer = new Map<number, TimelineEvent[]>();
  const playerBySlotId = new Map<number, PlayerSummary>();
  players?.forEach((player) => {
    eventsByPlayer.set(player.id, []);
    if (player.slotId !== undefined) playerBySlotId.set(player.slotId, player);
  });
  events.forEach((event) => {
    if (event.playerId === undefined || event.playerId === 0) return;
    const list = eventsByPlayer.get(event.playerId);
    if (!list) return;
    list.push(event);
  });

  // Pre-calculate age advancements from system chat notifications
  const ageTimingsByPlayerId = new Map<number, Record<string, number>>();
  const playersBySlotId = new Map<number, PlayerSummary[]>();
  players?.forEach((p) => {
    if (p.slotId !== undefined) {
      const list = playersBySlotId.get(p.slotId) ?? [];
      list.push(p);
      playersBySlotId.set(p.slotId, list);
    }
  });

  if (chatEvents && chatEvents.length > 0) {
    chatEvents.forEach((chat) => {
      if (chat.time > 0 && chat.isSystem) {
        const age = detectAgeAdvance(chat.rawMessage, chat.message, chat.playerName);
        if (age) {
          const chatPlayer = chat.playerId !== undefined ? playerById.get(chat.playerId) : undefined;
          const matchedPlayers = new Set<PlayerSummary>();
          if (chatPlayer) {
            matchedPlayers.add(chatPlayer);
          }
          const slot = chatPlayer?.slotId ?? chat.playerId;
          if (slot !== undefined) {
            const slotPlayers = playersBySlotId.get(slot);
            if (slotPlayers) {
              slotPlayers.forEach((sp) => matchedPlayers.add(sp));
            }
          }

          matchedPlayers.forEach((p) => {
            let timings = ageTimingsByPlayerId.get(p.id);
            if (!timings) {
              timings = {};
              ageTimingsByPlayerId.set(p.id, timings);
            }
            if (!timings[age]) {
              timings[age] = chat.time;
            }
          });
        }
      }
    });
  }

  const settings = !Array.isArray(rawReplayOrOps)
    ? (rawReplayOrOps?.zheader?.game_settings || rawReplayOrOps?.header?.game_settings || rawReplayOrOps?.game_settings)
    : undefined;
  const gameTypeId = pickNumber(settings?.game_type);
  const startingAgeId = pickNumber(settings?.starting_age_id);
  const teamBonusDisabled = Boolean(settings?.team_bonus_disabled);

  const anyFeudalAdvance = Array.from(ageTimingsByPlayerId.values()).some((t) => t.Feudal !== undefined)
    || events.some((e) => e.category === "research" && e.techId === 101);
  const anyLaterAgeWithoutFeudal = !anyFeudalAdvance && (
    Array.from(ageTimingsByPlayerId.values()).some((t) => t.Castle !== undefined || t.Imperial !== undefined)
    || events.some((e) => e.category === "research" && (e.techId === 102 || e.techId === 103))
  );
  const anyMultiStartingTc = Array.from(eventsByPlayer.values()).some(
    (pe) => pe.filter((e) => e.raw?.isInitial && e.category === "build" && e.buildingTypeId === 109).length > 1
  );
  const matchHadDarkAge =
    gameTypeId !== 10 &&
    gameTypeId !== 13 &&
    (startingAgeId === undefined || startingAgeId <= 2) &&
    !anyLaterAgeWithoutFeudal &&
    !anyMultiStartingTc;

  const stats: PlayerStats[] = [];
  eventsByPlayer.forEach((playerEvents, playerId) => {
    const resignChat = chatEvents?.find(
      (c) => c.playerId === playerId && (c.raw as any)?.type === "Resign"
    );
    const resignTime = resignChat ? resignChat.time : undefined;

    const playerDurationSeconds = resignTime !== undefined
      ? Math.min(resignTime, durationSeconds ?? resignTime)
      : (durationSeconds ?? (playerEvents.length > 0 ? playerEvents[playerEvents.length - 1].time : 0));
    const playerDurationMinutes = Math.max(playerDurationSeconds, 1) / 60;

    const activePlayerEvents = resignTime !== undefined
      ? playerEvents.filter((e) => e.time <= resignTime && !e.raw?.isInitial)
      : playerEvents.filter((e) => !e.raw?.isInitial);

    const apm = Math.round(activePlayerEvents.length / playerDurationMinutes);
    const player = playerById.get(playerId);
    const ageTimings: Record<string, number> = { ...(ageTimingsByPlayerId.get(playerId) ?? {}) };

    let autoscoutUsage = 0;
    const marketUsage: MarketUsage = {
      bought: { food: 0, wood: 0, stone: 0 },
      sold: { food: 0, wood: 0, stone: 0 },
    };

    const minuteBuckets = new Map<number, number>();
    activePlayerEvents.forEach((event) => {
      const minute = Math.floor(event.time / 60);
      minuteBuckets.set(minute, (minuteBuckets.get(minute) ?? 0) + 1);

      if (event.category === "autoscout") autoscoutUsage++;

      if (event.category === "market") {
        const resourceId = pickNumber(event.raw?.resourceId);
        const amount = (pickNumber(event.raw?.amount) ?? 0) * 100;

        const resourceMap: Record<number, keyof MarketUsage["bought"]> = {
          0: "food",
          1: "wood",
          2: "stone",
        };
        const resource = resourceId !== undefined ? resourceMap[resourceId] : undefined;
        if (resource && amount > 0) {
          if (event.type === "Buy") {
            marketUsage.bought[resource] += amount;
          } else if (event.type === "Sell") {
            marketUsage.sold[resource] += amount;
          }
        }
      }
    });

    const playerMaxMinute = resignTime !== undefined
      ? Math.floor(playerDurationSeconds / 60)
      : maxGameMinute;

    for (let m = 0; m <= playerMaxMinute; m++) {
      if (!minuteBuckets.has(m)) {
        minuteBuckets.set(m, 0);
      }
    }

    let peakApm = minuteBuckets.size > 0 ? Math.max(...Array.from(minuteBuckets.values())) : 0;
    const apmHistory = Array.from(minuteBuckets.entries())
      .map(([minute, count]) => ({ minute, apm: count }))
      .sort((a, b) => a.minute - b.minute);

    if (apmHistory.length === 1) {
      const normalizedApm = apm;
      apmHistory[0].apm = normalizedApm;
      const endMinute = Math.max(Math.round((playerDurationSeconds / 60) * 100) / 100, 0.05);
      apmHistory.push({ minute: endMinute, apm: normalizedApm });
      peakApm = Math.max(peakApm, normalizedApm);
    } else if (apmHistory.length > 1) {
      let lastApmPt = apmHistory[apmHistory.length - 1];
      const elapsedInLastBucket = playerDurationSeconds - lastApmPt.minute * 60;
      if (elapsedInLastBucket <= 0 && lastApmPt.apm === 0) {
        apmHistory.pop();
        lastApmPt = apmHistory[apmHistory.length - 1];
      } else if (elapsedInLastBucket > 0 && elapsedInLastBucket < 60) {
        lastApmPt.apm = Math.round((lastApmPt.apm * 60) / Math.max(elapsedInLastBucket, 5));
      }
      const endMinute = Math.round((playerDurationSeconds / 60) * 100) / 100;
      if (endMinute > lastApmPt.minute) {
        apmHistory.push({ minute: endMinute, apm: lastApmPt.apm });
      }
      peakApm = Math.max(...apmHistory.map((p) => p.apm), 0);
    }

    const opening = determineOpening(activePlayerEvents);

    const rawRes = rawResourcesByPlayer.get(playerId) || [];
    let resourcesHistory: TimeSeriesPoint[] | undefined = undefined;
    if (rawRes.length > 0) {
      const filtered = resignTime !== undefined
        ? rawRes.filter((p) => p.minute <= playerDurationMinutes)
        : rawRes;
      if (filtered.length > 0) {
        if (filtered[0].minute > 0 && filtered[0].minute <= 1) {
          resourcesHistory = [{ minute: 0, value: filtered[0].value }, ...filtered];
        } else {
          resourcesHistory = [...filtered];
        }
      }
    }

    const rawObj = rawObjectsByPlayer.get(playerId) || [];
    let objectsHistory: TimeSeriesPoint[] | undefined = undefined;
    if (rawObj.length > 0) {
      const filtered = resignTime !== undefined
        ? rawObj.filter((p) => p.minute <= playerDurationMinutes)
        : rawObj;
      if (filtered.length > 0) {
        if (filtered[0].minute > 0 && filtered[0].minute <= 1) {
          objectsHistory = [{ minute: 0, value: filtered[0].value }, ...filtered];
        } else {
          objectsHistory = [...filtered];
        }
      }
    }

    let darkAgeIdleTc: number | undefined = undefined;
    let feudalAgeIdleTc: number | undefined = undefined;
    let tcBusySpans: { start: number; end: number; label: string }[] | undefined = undefined;
    let tcIdleEnd: number | undefined = undefined;
    if (matchHadDarkAge && activePlayerEvents.length > 0) {
      const civId = player?.civId;
      const handicapMult = player?.handicap && player.handicap > 0 ? player.handicap / 100 : 1;
      // Persians (civId 8) have +5% Town Center work rate in Dark Age
      const tcWorkRate = (civId === 8 ? 1.05 : 1.0) * handicapMult;
      // Portuguese (civId 24) team bonus: technologies (excluding Age up) research 25% faster
      const hasPortugueseTeamBonus = !teamBonusDisabled && (
        civId === 24 ||
        Boolean(
          player?.teamId &&
          player.teamId > 0 &&
          players?.some((teammate) => teammate.teamId === player.teamId && teammate.civId === 24)
        )
      );

      const villTrainTime = 25 / tcWorkRate;
      // Goths (civId 3) research Loom instantly (0s)
      const loomResearchTime = civId === 3
        ? 0
        : 25 / (tcWorkRate * (hasPortugueseTeamBonus ? 1.25 : 1.0));
      // Malay (civId 29) advance to the next age 66% faster
      const feudalResearchTime = (civId === 29 ? 130 / 1.66 : 130) / tcWorkRate;

      const feudalChatStart = ageTimings.Feudal !== undefined
        ? Math.max(0, ageTimings.Feudal - feudalResearchTime)
        : undefined;
      const feudalClicks = activePlayerEvents.filter(
        (e) =>
          e.category === "research" &&
          e.techId === 101 &&
          (feudalChatStart === undefined || e.time <= feudalChatStart + 5)
      );
      const feudalClickTime = feudalClicks.length > 0
        ? feudalClicks[feudalClicks.length - 1].time
        : undefined;

      const actionCutoff = feudalClickTime ?? feudalChatStart ?? (
        ageTimings.Castle === undefined &&
          ageTimings.Imperial === undefined &&
          playerDurationSeconds > 0
          ? playerDurationSeconds
          : undefined
      );

      if (actionCutoff !== undefined && actionCutoff > 0) {
        type TcAction = { t: number; kind: "VILL" | "LOOM" | "UNQUEUE"; slotIndex?: number; count?: number };
        const tcActions: TcAction[] = [];
        const tcBuildingIds = new Set<number>();
        const loomResearchedAfterDarkAge = activePlayerEvents.some(
          (ev) => ev.time > actionCutoff + 0.5 && ev.category === "research" && ev.techId === 22
        );

        for (const ev of activePlayerEvents) {
          if (ev.time > actionCutoff + 0.5) break;
          if (ev.category === "train" && (ev.unitTypeId === 83 || ev.unitTypeId === 293)) {
            const bIds = (ev.raw as any)?.building_ids;
            if (Array.isArray(bIds)) bIds.forEach((id: number) => tcBuildingIds.add(id));
            const rawAmt = pickNumber(ev.raw?.amount);
            const amount = rawAmt !== undefined && rawAmt > 0 ? rawAmt : 1;
            for (let k = 0; k < amount; k++) {
              tcActions.push({ t: ev.time, kind: "VILL" });
            }
          } else if (ev.category === "research" && (ev.techId === 22 || ev.techId === 101)) {
            const bIds = (ev.raw as any)?.building_ids;
            if (Array.isArray(bIds)) bIds.forEach((id: number) => tcBuildingIds.add(id));
            if (ev.techId === 22) {
              tcActions.push({ t: ev.time, kind: "LOOM" });
            }
          } else if (ev.type === "Order" && (ev.raw as any)?.order_type === "Unqueue") {
            const objIds = (ev.raw as any)?.object_ids;
            const isTcUnqueue =
              tcBuildingIds.size === 0 ||
              !Array.isArray(objIds) ||
              objIds.length === 0 ||
              objIds.some((id: number) => tcBuildingIds.has(id));
            if (isTcUnqueue) {
              tcActions.push({
                t: ev.time,
                kind: "UNQUEUE",
                slotIndex: pickNumber((ev.raw as any)?.unknown5),
                count: pickNumber((ev.raw as any)?.multiple) ? 5 : 1,
              });
            }
          }
        }

        if (tcBuildingIds.size <= 1) {
          type QueuedItem = { kind: "VILL" | "LOOM"; t: number; duration: number; start: number; end: number };
          const rawQueue: QueuedItem[] = [];
          const recomputeFrom = (startIdx: number) => {
            for (let q = startIdx; q < rawQueue.length; q++) {
              const prevEnd = q > 0 ? rawQueue[q - 1].end : 0;
              rawQueue[q].start = Math.max(rawQueue[q].t, prevEnd);
              rawQueue[q].end = rawQueue[q].start + rawQueue[q].duration;
            }
          };

          for (let i = 0; i < tcActions.length; i++) {
            const act = tcActions[i];
            if (act.kind === "UNQUEUE") {
              const activeIndices: number[] = [];
              for (let q = 0; q < rawQueue.length; q++) {
                if (rawQueue[q].end > act.t) activeIndices.push(q);
              }
              if (activeIndices.length > 0) {
                const hasLaterLoom =
                  loomResearchedAfterDarkAge ||
                  tcActions.slice(i + 1).some((a) => a.kind === "LOOM" && a.t - act.t > 1.0);
                const activeLoomIdx = activeIndices.find((idx) => rawQueue[idx].kind === "LOOM");
                let removeIdx =
                  act.slotIndex !== undefined &&
                    act.slotIndex >= 0 &&
                    act.slotIndex < activeIndices.length
                    ? activeIndices[act.slotIndex]
                    : activeIndices[activeIndices.length - 1];
                if (hasLaterLoom && activeLoomIdx !== undefined) {
                  removeIdx = activeLoomIdx;
                } else if (!hasLaterLoom && rawQueue[removeIdx].kind === "LOOM") {
                  const lastVillIdx = [...activeIndices].reverse().find((idx) => rawQueue[idx].kind === "VILL");
                  if (lastVillIdx !== undefined) {
                    removeIdx = lastVillIdx;
                  }
                }
                const targetKind = rawQueue[removeIdx].kind;
                const toRemove = [removeIdx];
                const maxRemove = act.count ?? 1;
                if (maxRemove > 1) {
                  for (let k = activeIndices.length - 1; k >= 0 && toRemove.length < maxRemove; k--) {
                    const idx = activeIndices[k];
                    if (idx !== removeIdx && rawQueue[idx].kind === targetKind) toRemove.push(idx);
                  }
                }
                toRemove.sort((a, b) => b - a);
                for (const idx of toRemove) rawQueue.splice(idx, 1);
                recomputeFrom(toRemove[toRemove.length - 1]);
              }
              continue;
            }

            if (act.kind === "LOOM") {
              const existingLoomIdx = rawQueue.findIndex((item) => item.kind === "LOOM");
              if (existingLoomIdx !== -1) {
                if (act.t - rawQueue[existingLoomIdx].t <= 1.0) continue;
                rawQueue.splice(existingLoomIdx, 1);
                recomputeFrom(existingLoomIdx);
              }
              const prevEnd = rawQueue.length > 0 ? rawQueue[rawQueue.length - 1].end : 0;
              const start = Math.max(act.t, prevEnd);
              const end = start + loomResearchTime;
              rawQueue.push({ kind: "LOOM", t: act.t, duration: loomResearchTime, start, end });
            } else {
              const prevEnd = rawQueue.length > 0 ? rawQueue[rawQueue.length - 1].end : 0;
              const start = Math.max(act.t, prevEnd);
              const end = start + villTrainTime;
              rawQueue.push({ kind: "VILL", t: act.t, duration: villTrainTime, start, end });
            }
          }

          if (loomResearchedAfterDarkAge) {
            const remainingLoomIdx = rawQueue.findIndex((item) => item.kind === "LOOM");
            if (remainingLoomIdx !== -1) {
              rawQueue.splice(remainingLoomIdx, 1);
              recomputeFrom(remainingLoomIdx);
            }
          }

          const maxAllowedEnd = (feudalChatStart ?? actionCutoff) + 2.5;
          while (rawQueue.length > 0 && rawQueue[rawQueue.length - 1].end > maxAllowedEnd) {
            let runStart = rawQueue.length - 1;
            while (runStart > 0 && rawQueue[runStart].start <= rawQueue[runStart - 1].end + 1e-6) {
              runStart--;
            }
            let removeIdx = -1;
            let minDt = Infinity;
            for (let q = runStart + 1; q < rawQueue.length; q++) {
              if (rawQueue[q].kind !== "VILL") continue;
              let preservesContiguity = true;
              for (let k = q + 1; k < rawQueue.length; k++) {
                if (rawQueue[k].start - rawQueue[k].t < villTrainTime - 1e-6) {
                  preservesContiguity = false;
                  break;
                }
              }
              if (!preservesContiguity) continue;
              const dt = rawQueue[q].t - rawQueue[q - 1].t;
              if (dt <= minDt) {
                minDt = dt;
                removeIdx = q;
              }
            }
            if (removeIdx === -1) {
              for (let q = rawQueue.length - 1; q >= 0; q--) {
                if (rawQueue[q].kind === "VILL") {
                  removeIdx = q;
                  break;
                }
              }
            }
            if (removeIdx === -1) {
              removeIdx = rawQueue.length - 1;
            }
            rawQueue.splice(removeIdx, 1);
            recomputeFrom(removeIdx);
          }
          const queue = rawQueue;
          const queueEnd = queue.length > 0 ? queue[queue.length - 1].end : 0;
          const darkAgeEnd = feudalClickTime !== undefined
            ? Math.max(feudalClickTime, queueEnd)
            : (feudalChatStart ?? actionCutoff);
          tcIdleEnd = darkAgeEnd;

          const totalWork = queue.reduce((sum, item) => sum + item.duration, 0);
          darkAgeIdleTc = Math.max(0, Math.round(darkAgeEnd - totalWork));

          const initialVillCount = playerEvents.filter(
            (e) => e.raw?.isInitial && (e.unitTypeId === 83 || e.unitTypeId === 293)
          ).length;
          const defaultInitialVills = civId === 27 ? 6 : civId === 2 ? 4 : 3;
          let villCount = initialVillCount > 0 ? initialVillCount : defaultInitialVills;
          const spans: { start: number; end: number; label: string }[] = queue
            .filter((item) => item.duration > 0 && item.end > item.start)
            .map((item) => {
              let label: string;
              if (item.kind === "LOOM") {
                label = "Loom";
              } else {
                villCount++;
                label = `Villager #${villCount}`;
              }
              return {
                start: item.start,
                end: Math.min(item.end, darkAgeEnd),
                label,
              };
            });

          if (ageTimings.Feudal !== undefined && ageTimings.Feudal > darkAgeEnd) {
            spans.push({
              start: darkAgeEnd,
              end: ageTimings.Feudal,
              label: "Feudal Age",
            });
          } else if (feudalClickTime !== undefined) {
            spans.push({
              start: darkAgeEnd,
              end: Math.min(darkAgeEnd + feudalResearchTime, playerDurationSeconds),
              label: "Feudal Age",
            });
          }

          // Best-effort Feudal Age TC idle time (single TC only; housed pauses are unrecorded)
          const feudalStart =
            ageTimings.Feudal !== undefined && ageTimings.Feudal > darkAgeEnd
              ? ageTimings.Feudal
              : feudalClickTime !== undefined
                ? darkAgeEnd + feudalResearchTime
                : undefined;
          if (feudalStart !== undefined && feudalStart > 0 && feudalStart < playerDurationSeconds) {
            // Persians (civId 8) have +10% Town Center work rate in Feudal Age
            const feudalTcWorkRate = (civId === 8 ? 1.1 : 1.0) * handicapMult;
            const feudalVillTime = 25 / feudalTcWorkRate;
            const feudalTechRate = feudalTcWorkRate * (hasPortugueseTeamBonus ? 1.25 : 1.0);
            const feudalLoomTime = civId === 3 ? 0 : 25 / feudalTechRate;
            const feudalTownWatchTime = 25 / feudalTechRate;
            const feudalWheelbarrowTime = 75 / feudalTechRate;
            const castleResearchTime = (civId === 29 ? 160 / 1.66 : 160) / feudalTcWorkRate;

            const castleChatStart = ageTimings.Castle !== undefined
              ? Math.max(feudalStart, ageTimings.Castle - castleResearchTime)
              : undefined;
            const castleClicks = activePlayerEvents.filter(
              (e) =>
                e.time >= feudalStart - 0.5 &&
                e.category === "research" &&
                e.techId === 102 &&
                (castleChatStart === undefined || e.time <= castleChatStart + 5)
            );
            const castleClickTime = castleClicks.length > 0
              ? castleClicks[castleClicks.length - 1].time
              : undefined;

            const feudalCutoff = castleClickTime ?? castleChatStart ?? (
              ageTimings.Imperial === undefined && playerDurationSeconds > feudalStart
                ? playerDurationSeconds
                : undefined
            );

            if (feudalCutoff !== undefined && feudalCutoff > feudalStart) {
              type FeudalTcKind = "VILL" | "LOOM" | "TOWN_WATCH" | "WHEELBARROW";
              type FeudalTcAction = { t: number; kind: FeudalTcKind | "UNQUEUE"; slotIndex?: number; count?: number };
              const feudalActions: FeudalTcAction[] = [];
              const feudalTcIds = new Set<number>(tcBuildingIds);
              const loomAlreadyDone = queue.some((item) => item.kind === "LOOM");
              const researchedAfterFeudal = new Set<FeudalTcKind>();

              // Players can queue Villagers (and Loom) behind Feudal Age research,
              // so scan starting right after the Feudal click; their start time is
              // clamped to feudalStart when building the queue below.
              const feudalActionStart = feudalClickTime !== undefined ? feudalClickTime + 0.05 : feudalStart - 0.5;
              for (const ev of activePlayerEvents) {
                if (ev.time < feudalActionStart) continue;
                if (ev.time > feudalCutoff + 0.5) {
                  if (ev.category === "research") {
                    if (ev.techId === 22) researchedAfterFeudal.add("LOOM");
                    else if (ev.techId === 8) researchedAfterFeudal.add("TOWN_WATCH");
                    else if (ev.techId === 213) researchedAfterFeudal.add("WHEELBARROW");
                  }
                  continue;
                }
                if (ev.category === "train" && (ev.unitTypeId === 83 || ev.unitTypeId === 293)) {
                  const bIds = (ev.raw as any)?.building_ids;
                  if (Array.isArray(bIds)) bIds.forEach((id: number) => feudalTcIds.add(id));
                  const rawAmt = pickNumber(ev.raw?.amount);
                  const amount = rawAmt !== undefined && rawAmt > 0 ? rawAmt : 1;
                  for (let k = 0; k < amount; k++) {
                    feudalActions.push({ t: ev.time, kind: "VILL" });
                  }
                } else if (ev.category === "research" && (ev.techId === 22 || ev.techId === 8 || ev.techId === 213 || ev.techId === 102)) {
                  const bIds = (ev.raw as any)?.building_ids;
                  if (Array.isArray(bIds)) bIds.forEach((id: number) => feudalTcIds.add(id));
                  if (ev.techId === 22 && !loomAlreadyDone) {
                    feudalActions.push({ t: ev.time, kind: "LOOM" });
                  } else if (ev.techId === 8) {
                    feudalActions.push({ t: ev.time, kind: "TOWN_WATCH" });
                  } else if (ev.techId === 213) {
                    feudalActions.push({ t: ev.time, kind: "WHEELBARROW" });
                  }
                } else if (ev.type === "Order" && (ev.raw as any)?.order_type === "Unqueue") {
                  const objIds = (ev.raw as any)?.object_ids;
                  const isTcUnqueue =
                    feudalTcIds.size === 0 ||
                    !Array.isArray(objIds) ||
                    objIds.length === 0 ||
                    objIds.some((id: number) => feudalTcIds.has(id));
                  if (isTcUnqueue) {
                    feudalActions.push({
                      t: ev.time,
                      kind: "UNQUEUE",
                      slotIndex: pickNumber((ev.raw as any)?.unknown5),
                      count: pickNumber((ev.raw as any)?.multiple) ? 5 : 1,
                    });
                  }
                }
              }

              // Skip multi-TC Feudal (e.g. Cumans) or rebuilt TCs where a single queue isn't valid
              if (feudalTcIds.size <= 1) {
                type FeudalItem = { kind: FeudalTcKind; t: number; duration: number; start: number; end: number };
                const fQueue: FeudalItem[] = [];
                const recomputeFeudalFrom = (startIdx: number) => {
                  for (let q = startIdx; q < fQueue.length; q++) {
                    const prevEnd = q > 0 ? fQueue[q - 1].end : feudalStart;
                    fQueue[q].start = Math.max(fQueue[q].t, prevEnd);
                    fQueue[q].end = fQueue[q].start + fQueue[q].duration;
                  }
                };
                const durationFor = (kind: FeudalTcKind) =>
                  kind === "VILL" ? feudalVillTime
                    : kind === "LOOM" ? feudalLoomTime
                      : kind === "TOWN_WATCH" ? feudalTownWatchTime
                        : feudalWheelbarrowTime;

                for (const act of feudalActions) {
                  if (act.kind === "UNQUEUE") {
                    const activeIndices: number[] = [];
                    for (let q = 0; q < fQueue.length; q++) {
                      if (fQueue[q].end > act.t) activeIndices.push(q);
                    }
                    if (activeIndices.length > 0) {
                      // While Feudal Age is still researching, it occupies slot 0 in the TC queue.
                      const adjustedSlot =
                        act.slotIndex !== undefined && act.t < feudalStart
                          ? act.slotIndex - 1
                          : act.slotIndex;
                      let removeIdx =
                        adjustedSlot !== undefined &&
                          adjustedSlot >= 0 &&
                          adjustedSlot < activeIndices.length
                          ? activeIndices[adjustedSlot]
                          : activeIndices[activeIndices.length - 1];
                      const canceledTechIdx = activeIndices.find((idx) => researchedAfterFeudal.has(fQueue[idx].kind));
                      if (canceledTechIdx !== undefined) {
                        removeIdx = canceledTechIdx;
                      } else if (fQueue[removeIdx].kind !== "VILL" && !researchedAfterFeudal.has(fQueue[removeIdx].kind)) {
                        const lastVillIdx = [...activeIndices].reverse().find((idx) => fQueue[idx].kind === "VILL");
                        if (lastVillIdx !== undefined) removeIdx = lastVillIdx;
                      }
                      const targetKind = fQueue[removeIdx].kind;
                      const toRemove = [removeIdx];
                      const maxRemove = act.count ?? 1;
                      if (maxRemove > 1) {
                        for (let k = activeIndices.length - 1; k >= 0 && toRemove.length < maxRemove; k--) {
                          const idx = activeIndices[k];
                          if (idx !== removeIdx && fQueue[idx].kind === targetKind) toRemove.push(idx);
                        }
                      }
                      toRemove.sort((a, b) => b - a);
                      for (const idx of toRemove) fQueue.splice(idx, 1);
                      recomputeFeudalFrom(toRemove[toRemove.length - 1]);
                    }
                    continue;
                  }

                  if (act.kind !== "VILL") {
                    const existingIdx = fQueue.findIndex((item) => item.kind === act.kind);
                    if (existingIdx !== -1) {
                      if (act.t - fQueue[existingIdx].t <= 1.0) continue;
                      fQueue.splice(existingIdx, 1);
                      recomputeFeudalFrom(existingIdx);
                    }
                  }
                  const dur = durationFor(act.kind);
                  const prevEnd = fQueue.length > 0 ? fQueue[fQueue.length - 1].end : feudalStart;
                  const start = Math.max(act.t, prevEnd);
                  fQueue.push({ kind: act.kind, t: act.t, duration: dur, start, end: start + dur });
                }

                for (const tech of researchedAfterFeudal) {
                  const idx = fQueue.findIndex((item) => item.kind === tech);
                  if (idx !== -1) {
                    fQueue.splice(idx, 1);
                    recomputeFeudalFrom(idx);
                  }
                }

                const maxFeudalEnd = (castleChatStart ?? feudalCutoff) + 2.5;
                while (fQueue.length > 0 && fQueue[fQueue.length - 1].end > maxFeudalEnd) {
                  let runStart = fQueue.length - 1;
                  while (runStart > 0 && fQueue[runStart].start <= fQueue[runStart - 1].end + 1e-6) {
                    runStart--;
                  }
                  let removeIdx = -1;
                  let minDt = Infinity;
                  for (let q = runStart + 1; q < fQueue.length; q++) {
                    if (fQueue[q].kind !== "VILL") continue;
                    let preservesContiguity = true;
                    for (let k = q + 1; k < fQueue.length; k++) {
                      if (fQueue[k].start - fQueue[k].t < feudalVillTime - 1e-6) {
                        preservesContiguity = false;
                        break;
                      }
                    }
                    if (!preservesContiguity) continue;
                    const dt = fQueue[q].t - fQueue[q - 1].t;
                    if (dt <= minDt) {
                      minDt = dt;
                      removeIdx = q;
                    }
                  }
                  if (removeIdx === -1) {
                    for (let q = fQueue.length - 1; q >= 0; q--) {
                      if (fQueue[q].kind === "VILL") {
                        removeIdx = q;
                        break;
                      }
                    }
                  }
                  if (removeIdx === -1) removeIdx = fQueue.length - 1;
                  fQueue.splice(removeIdx, 1);
                  recomputeFeudalFrom(removeIdx);
                }

                const fQueueEnd = fQueue.length > 0 ? fQueue[fQueue.length - 1].end : feudalStart;
                const feudalEnd = castleClickTime !== undefined
                  ? Math.max(castleClickTime, fQueueEnd)
                  : (castleChatStart ?? feudalCutoff);
                tcIdleEnd = feudalEnd;
                const feudalWork = fQueue.reduce((sum, item) => sum + item.duration, 0);
                feudalAgeIdleTc = Math.max(0, Math.round((feudalEnd - feudalStart) - feudalWork));

                for (const item of fQueue) {
                  if (item.duration <= 0 || item.end <= item.start) continue;
                  let label: string;
                  if (item.kind === "LOOM") label = "Loom";
                  else if (item.kind === "TOWN_WATCH") label = "Town Watch";
                  else if (item.kind === "WHEELBARROW") label = "Wheelbarrow";
                  else {
                    villCount++;
                    label = `Villager #${villCount}`;
                  }
                  spans.push({
                    start: item.start,
                    end: Math.min(item.end, feudalEnd),
                    label,
                  });
                }

                if (ageTimings.Castle !== undefined && ageTimings.Castle > feudalEnd) {
                  spans.push({
                    start: feudalEnd,
                    end: ageTimings.Castle,
                    label: "Castle Age",
                  });
                } else if (castleClickTime !== undefined) {
                  spans.push({
                    start: feudalEnd,
                    end: Math.min(feudalEnd + castleResearchTime, playerDurationSeconds),
                    label: "Castle Age",
                  });
                }
              }
            }
          }

          if (spans.length > 0) {
            tcBusySpans = spans;
          }
        }
      }
    }

    stats.push({
      playerId,
      apm,
      peakApm,
      apmHistory,
      resourcesHistory,
      objectsHistory,
      ageTimings,
      darkAgeIdleTc,
      feudalAgeIdleTc,
      tcBusySpans,
      tcIdleEnd,
      resignTime,
      autoscoutUsage,
      marketUsage,
      opening,
    });
  });

  return stats;
};

export const determineDuration = (
  source: any,
  events: TimelineEvent[]
): number => {
  const normReplay = normalizeReplay(source);
  const postGameOp = normReplay?.postgame;
  const worldTimeBlock = postGameOp?.blocks?.find((b: any) => b?.WorldTime)?.WorldTime;
  const rawDuration = worldTimeBlock?.world_time ?? pickNumber(source?.duration);
  const calculatedDuration = rawDuration !== undefined ? rawDuration / 1000 : undefined;

  if (!events.length) return calculatedDuration ?? 0;
  const lastEventTime = events[events.length - 1]?.time ?? 0;
  if (calculatedDuration === undefined) return lastEventTime;
  if (calculatedDuration > lastEventTime * 1.2) {
    return lastEventTime;
  }
  return Math.max(calculatedDuration, lastEventTime);
};

export type MatchInfo = {
  mapTypeId?: number;
  customMapName?: string;
  customMapPackName?: string;
  mapSizeId?: number;
  gameTypeId?: number;
  ranked?: boolean;
  startingResourcesId?: number;
  startingAgeId?: number;
  endingAgeId?: number;
  speed?: number;
  difficultyId?: number;
  difficultyName?: string;
  populationLimit?: number;
  victoryTypeId?: number;
  filename?: string;
  sourceUrl?: string;
  timestamp?: number;
};

export const extractMatchInfo = (source: any, filename?: string, sourceUrl?: string): MatchInfo => {
  const normSource = normalizeReplay(source);
  const settings = normSource?.zheader?.game_settings || normSource?.header?.game_settings || normSource?.game_settings;
  const replayData = normSource?.zheader?.replay || normSource?.header?.replay || normSource?.replay;
  const mapTypeId = pickNumber(settings?.resolved_map_id) ?? pickNumber(settings?.selected_map_id) ?? pickNumber(replayData?.map_id);
  const rmsStrings = settings?.rms_strings;
  const difficultyId = pickNumber(settings?.difficulty);
  const difficultyName = typeof settings?.difficulty === "string" ? settings.difficulty : undefined;

  const rawTimestamp = pickNumber(normSource?.zheader?.timestamp)
    ?? pickNumber(normSource?.zheader?.game_settings?.timestamp)
    ?? pickNumber(normSource?.header?.timestamp)
    ?? pickNumber(normSource?.header?.game_settings?.timestamp)
    ?? pickNumber(normSource?.meta?.timestamp)
    ?? pickNumber(normSource?.timestamp);

  const timestamp = rawTimestamp !== undefined && rawTimestamp > 0 ? rawTimestamp : undefined;

  const isCampaign =
    (replayData?.campaign ?? 0) > 0 ||
    (replayData?.king_campaign ?? 0) > 0;

  const gameTypeId = isCampaign
    ? 4
    : pickNumber(settings?.game_type);

  const isCustomMapOrScenario =
    mapTypeId === 59 ||
    mapTypeId === -1 ||
    mapTypeId === -2 ||
    mapTypeId === -3 ||
    mapTypeId === 4294967293 ||
    mapTypeId === 4294967294 ||
    mapTypeId === 4294967295 ||
    (!isCampaign && gameTypeId === 3);

  const customMapMetadata = isCustomMapOrScenario && Array.isArray(rmsStrings)
    ? rmsStrings
      .map((entry: unknown) => {
        if (typeof entry !== "string") return undefined;
        const match = entry.match(/([^:]+)\.(?:rms\d*|aoe2scenario)(?::([^:]*))?/i);
        if (!match) return undefined;
        return {
          name: match[1].trim(),
          packName: match[2]?.replace(/^\d+_/, "").trim() || undefined,
        };
      })
      .find((metadata: { name: string; packName?: string } | undefined) => Boolean(metadata?.name))
    : undefined;

  const ranked = typeof settings?.ranked === "boolean"
    ? settings.ranked
    : settings?.ranked !== undefined
      ? (!Array.isArray(settings.ranked) && Boolean(settings.ranked))
      : undefined;

  return {
    mapTypeId,
    customMapName: customMapMetadata?.name,
    customMapPackName: customMapMetadata?.packName,
    mapSizeId: pickNumber(settings?.map_size) ?? pickNumber(replayData?.map_size),
    gameTypeId,
    ranked,
    startingResourcesId: pickNumber(settings?.starting_resources_id),
    startingAgeId: pickNumber(settings?.starting_age_id),
    endingAgeId: pickNumber(settings?.ending_age_id),
    speed: pickNumber(settings?.speed) ?? pickNumber(replayData?.game_speed),
    difficultyId,
    difficultyName,
    populationLimit: pickNumber(settings?.population_limit),
    victoryTypeId: pickNumber(settings?.victory_type_id),
    filename,
    sourceUrl,
    timestamp,
  };
};
