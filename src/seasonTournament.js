import {
  applyDoubleElimination,
  pairSwissRound,
  pairVoteSwissRound,
  rankPlayers,
  recalculatePlayerRecords,
  updateMatchScore
} from './tournament';
import { AKASHIKI, createId, FINAL, QUALIFIER } from './tournamentState';

export { FINAL, QUALIFIER };
export const isSeasonEvent = (event) => [QUALIFIER, FINAL, AKASHIKI].includes(event?.rulesVersion);
export const hasPlayoff = (event) => [FINAL, AKASHIKI].includes(event?.rulesVersion);
export const playerLimit = (event) => event?.rulesVersion === AKASHIKI ? 32 : 48;

export const publicPlayer = ({ id, name, commonName }) => ({
  id, name, ...(commonName ? { commonName } : {}), wins: 0, losses: 0, votes: 0
});
export const organizer = (name = '主辦', id = 'organizer') => ({
  ...publicPlayer({ id, name }),
  isOrganizer: true
});

export function registeredPlayers(players, additions, limit = 48) {
  const result = [...players];
  for (const player of additions) {
    if (result.some((item) => item.id === player.id)) throw new Error('這位選手已在本場名單中。');
    result.push(publicPlayer(player));
  }
  if (result.length > limit) throw new Error(`正式選手上限為 ${limit} 人。`);
  return result;
}

export function groupPoints(wins, losses, place, count) {
  if (wins === 3 && losses === 0) return [100, 95, 90, 85, 75, 70][place - 1] ?? 0;
  if (wins === 0 && [2, 3].includes(losses)) return 10;
  const tiers = wins === 2 && losses === 1 ? [55, 47, 40] : wins === 1 && losses === 2 ? [30, 24, 18] : null;
  if (!tiers) return 0;
  return tiers[place <= Math.ceil(count / 3) ? 0 : place <= Math.ceil((2 * count) / 3) ? 1 : 2];
}

export function eventRanking(event, final = event.phase === 'finished') {
  // Rebuild Akashiki totals from the recorded ballots, including events saved
  // before the winner bonus. Reading standings does not rewrite cloud results.
  const players = event.rulesVersion === AKASHIKI && event.rounds?.some(round => round.length)
    ? refreshRecords(event).players : event.players || [];
  const ranked = rankPlayers(players, event.rounds || [], event.rulesVersion === AKASHIKI);
  if (event.rulesVersion === AKASHIKI) {
    const eligible = ranked.filter(player => !final || !player.isOrganizer);
    const ranks = new Map();
    const counts = new Map();
    eligible.forEach(({ displayRank }, index) => {
      if (!ranks.has(displayRank)) ranks.set(displayRank, index + 1);
      counts.set(displayRank, (counts.get(displayRank) || 0) + 1);
    });
    return eligible.map(p => ({ ...p, rankingPoints: 0,
      displayRank: p.isWithdrawn ? p.displayRank : ranks.get(p.displayRank),
      needsTiebreaker: !p.isWithdrawn && counts.get(p.displayRank) > 1 }));
  }
  if (!isSeasonEvent(event)) return ranked;
  const rows = ranked.filter((player) => !final || !player.isOrganizer);
  const groups = new Map();
  let previousRank;
  let displayRank;
  rows.forEach((player, index) => {
    const rank = player.displayRank;
    if (rank !== previousRank) displayRank = player.isWithdrawn ? '棄賽' : index + 1;
    player.displayRank = displayRank;
    previousRank = rank;
    player.rankingPoints = 0;
    if (player.isWithdrawn) return;
    const key = [player.wins, player.losses].join('-');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(player);
  });
  for (const group of groups.values()) {
    for (const player of group) {
      if (final && event.rulesVersion === QUALIFIER) {
        const place = group.findIndex((item) => item.displayRank === player.displayRank) + 1;
        player.rankingPoints = groupPoints(player.wins, player.losses, place, group.length);
      }
    }
  }
  for (const player of rows) {
    player.needsTiebreaker =
      !player.isWithdrawn &&
      rows.some((other) => other.id !== player.id && other.displayRank === player.displayRank);
  }
  return rows;
}

export function refreshRecords(event) {
  const players = recalculatePlayerRecords(event.players, event.rounds, event.rulesVersion === AKASHIKI ? 1 : 0).map((player) =>
    player.seedCredit ? { ...player, wins: player.wins + 1, votes: player.votes + 5 } : player
  );
  const updated = applyDoubleElimination(players, event.rounds, event.doubleElimination).map((player) =>
    player.revivedRound === event.rounds.length ? { ...player, isEliminated: false } : player
  );
  return { ...event, players: updated };
}

export function nextRoundDecision(event) {
  const active = event.players.filter((player) => !player.isWithdrawn && !player.isEliminated);
  if (active.length % 2 === 0) return {};
  if (event.rounds.length === 2 && event.doubleElimination) {
    const eligible = eventRanking(event, false).filter((player) => player.isEliminated && !player.isWithdrawn && !player.isOrganizer);
    if (eligible.length)
      return { revival: eligible.filter((player) => player.displayRank === eligible[0].displayRank) };
  }
  return { substitute: true };
}

export function nextSwissRound(event, { substituteName, random = Math.random } = {}) {
  if (event.rulesVersion === AKASHIKI) event = refreshRecords(event);
  const roundNum = event.rounds.length + 1;
  if (roundNum > 3 || event.rounds.flat().some((match) => !match.isDone))
    throw new Error('請先完成當輪全部比分。');
  let players = [...event.players];
  if (roundNum === 1 && players.length < 2) throw new Error('至少需要兩位選手。');
  if (roundNum === 1 && players.length > playerLimit(event)) throw new Error(`正式選手上限為 ${playerLimit(event)} 人。`);
  if (roundNum === 1 && players.length % 2) players.push(organizer());
  const decision = nextRoundDecision({ ...event, players });
  if (decision.revival) {
    const id = decision.revival[Math.floor(random() * decision.revival.length)].id;
    players = players.map((player) =>
      player.id === id ? { ...player, isEliminated: false, revivedRound: roundNum } : player
    );
  }
  if (decision.substitute) {
    if (!substituteName?.trim()) throw new Error('請指定主辦方補位選手。');
    players.push(organizer(substituteName.trim(), createId()));
  }
  const pair = event.rulesVersion === AKASHIKI ? pairVoteSwissRound : pairSwissRound;
  const matches = pair({ players, rounds: event.rounds, roundNum, assignSides: true, random,
    firstRoundGroups: event.qualificationConfig?.firstRoundGroups });
  const lastPlayerId = event.qualificationConfig?.firstRoundLastPlayerId;
  if (event.rulesVersion === AKASHIKI && roundNum === 1 && lastPlayerId) {
    const index = matches.findIndex(({ p1, p2 }) => p1.id === lastPlayerId || p2.id === lastPlayerId);
    if (index >= 0) matches.push(...matches.splice(index, 1));
  }
  const active = players.filter((player) => !player.isWithdrawn && !player.isEliminated);
  if (!matches.length || matches.length * 2 !== active.length || matches.some((match) => match.isMCMatch))
    throw new Error('無法為所有在賽選手建立對戰。');
  return { ...event, players, phase: 'playing', rounds: [...event.rounds, matches], currentRoundNum: roundNum };
}

export function scoreSwiss(event, index, matchId, left) {
  if (!Number.isInteger(left) || left < 0 || left > event.judgeCount) throw new Error('票數超出範圍。');
  return refreshRecords({
    ...event,
    rounds: updateMatchScore(event.rounds, index, matchId, left, event.judgeCount - left)
  });
}

export function correctSwissScore(event, index, matchId, left) {
  // Published pairings are historical facts, even before their first score is entered.
  return scoreSwiss(event, index, matchId, left);
}

export function withdrawPlayer(event, id) {
  const index = event.rounds.length - 1;
  const match = event.rounds[index]?.find((item) => !item.isDone && [item.p1.id, item.p2.id].includes(id));
  const next = match ? scoreSwiss(event, index, match.id, match.p1.id === id ? 0 : event.judgeCount) : event;
  return refreshRecords({
    ...next,
    players: next.players.map((player) => (player.id === id ? { ...player, isWithdrawn: true } : player))
  });
}
