"use client";

import { useMemo } from "react";

interface TeamGroup<T> {
  key: string;
  label: string;
  won: boolean;
  players: { player: T; index: number }[];
}

interface PlayerGridProps<T extends { id: number; teamId?: number; won?: boolean }> {
  players: T[];
  showWinnerCrown?: boolean;
  renderCard: (player: T, index: number) => React.ReactNode;
}

const LG_COL_SPAN: Record<number, string> = {
  1: "lg:col-span-1",
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  4: "lg:col-span-4",
};

const INNER_GRID_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 md:grid-cols-2",
  3: "grid-cols-1 md:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 md:grid-cols-2 lg:grid-cols-4",
};

export function PlayerGrid<T extends { id: number; teamId?: number; won?: boolean }>({
  players,
  showWinnerCrown = false,
  renderCard,
}: PlayerGridProps<T>) {
  const allPlayersWon = useMemo(
    () => players.length > 0 && players.every((p) => p.won),
    [players]
  );

  const { isTeamGame, groups } = useMemo(() => {
    const teamCounts = new Map<number, number>();
    players.forEach((p) => {
      if (p.teamId !== undefined && p.teamId > 0) {
        teamCounts.set(p.teamId, (teamCounts.get(p.teamId) || 0) + 1);
      }
    });

    const hasMultiPlayerTeam = Array.from(teamCounts.values()).some((c) => c > 1);
    if (!hasMultiPlayerTeam || teamCounts.size <= 1) {
      return { isTeamGame: false, groups: [] as TeamGroup<T>[] };
    }

    const groupMap = new Map<string, TeamGroup<T>>();
    players.forEach((player, index) => {
      const hasTeam = player.teamId !== undefined && player.teamId > 0;
      const key = hasTeam ? `team-${player.teamId}` : `solo-${player.id}-${index}`;
      const label = hasTeam ? `Team ${player.teamId}` : "No team";
      let group = groupMap.get(key);
      if (!group) {
        group = { key, label, won: false, players: [] };
        groupMap.set(key, group);
      }
      group.players.push({ player, index });
    });

    const builtGroups = Array.from(groupMap.values()).map((g) => ({
      ...g,
      won: showWinnerCrown && !allPlayersWon && g.players.length > 0 && g.players.every(({ player }) => Boolean(player.won)),
    }));

    return { isTeamGame: true, groups: builtGroups };
  }, [players, showWinnerCrown, allPlayersWon]);

  if (!isTeamGame) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {players.map((player, index) => renderCard(player, index))}
      </div>
    );
  }

  const fitsSingleDesktopRow = players.length <= 4;

  if (fitsSingleDesktopRow) {
    return (
      <div className="grid gap-y-5 gap-x-6 md:grid-cols-2 lg:grid-cols-4">
        {groups.map((group) => {
          const count = Math.min(Math.max(group.players.length, 1), 4);
          const spanClass =
            count === 1
              ? "md:col-span-1 lg:col-span-1"
              : `md:col-span-2 ${LG_COL_SPAN[count] ?? "lg:col-span-4"}`;
          return (
            <div key={group.key} className={`flex flex-col gap-2 ${spanClass}`}>
              <div className="flex items-center gap-2.5 px-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[color:var(--muted)] shrink-0">
                  {group.label}
                  {group.won && (
                    <span
                      className="inline-block ml-1.5 -translate-y-0.5 text-xs font-normal text-[color:var(--accent)] select-none leading-none"
                      title="Winner"
                    >
                      🜲
                    </span>
                  )}
                </span>
                <div className="h-px flex-1 bg-[color:var(--divider)]" />
              </div>
              <div className={`grid gap-4 flex-1 ${INNER_GRID_COLS[count] ?? "md:grid-cols-2 lg:grid-cols-4"}`}>
                {group.players.map(({ player, index }) => renderCard(player, index))}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => (
        <div key={group.key} className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5 px-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[color:var(--muted)] shrink-0">
              {group.label}
              {group.won && (
                <span
                  className="inline-block ml-1.5 -translate-y-0.5 text-xs font-normal text-[color:var(--accent)] select-none leading-none"
                  title="Winner"
                >
                  🜲
                </span>
              )}
            </span>
            <div className="h-px flex-1 bg-[color:var(--divider)]" />
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {group.players.map(({ player, index }) => renderCard(player, index))}
          </div>
        </div>
      ))}
    </div>
  );
}
