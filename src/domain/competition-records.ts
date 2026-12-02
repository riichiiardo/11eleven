export type RecordedStat = {
  teamId: string;
  player: string;
  count: number;
  ownGoal?: boolean;
};
export type RecordedMatch = {
  id: string;
  round: number | null;
  stage: string;
  homeId: string;
  awayId: string;
  home: string;
  away: string;
  homeGoals: number | null;
  awayGoals: number | null;
  homePenalties: number | null;
  awayPenalties: number | null;
  videoId: string | null;
  evidenceSecond: number | null;
  evidence?: {
    kind: "screenshots" | "user_report";
    title: string;
    images: string[];
  } | null;
  verified: boolean;
  version: number;
  goals: RecordedStat[] | null;
  assists: RecordedStat[] | null;
  yellowCards: RecordedStat[] | null;
  redCards: RecordedStat[] | null;
};
export type ReportedLeaderMetric = "goals" | "assists" | "cleanSheets";
export type ReportedLeaders = {
  throughRound: number;
  entries: {
    metric: ReportedLeaderMetric;
    position: number;
    team: string;
    name: string;
    total: number;
    played: number;
  }[];
};

export type RecordedCompetition = {
  id: string;
  slug: string;
  name: string;
  format: "league" | "cup" | "league_playoffs";
  season: string;
  rankingPhase?: string | null;
  reviewFrom: number | null;
  latestRound: number | null;
  videoCount: number;
  verifiedMatches: number;
  standings: {
    team: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
    goalDifference: number;
    points: number;
  }[];
  matches: RecordedMatch[];
  reportedLeaders?: ReportedLeaders | null;
  players: {
    team: string;
    name: string;
    goals: number | null;
    assists: number | null;
    yellowCards: number | null;
    redCards: number | null;
  }[];
};


export function selectVerifiedCompetition(archive: RecordedCompetition[] | null | undefined) {
  return archive?.find((item) => item.slug === "primera" && item.verifiedMatches > 0)
    ?? archive?.find((item) => item.verifiedMatches > 0);
}

export function summarizeVerifiedSeason(archive: RecordedCompetition[] | null | undefined) {
  const competition = selectVerifiedCompetition(archive);
  if (!competition) return null;
  const round = latestVerifiedRound(competition);
  return {
    name: competition.name,
    season: competition.season,
    round,
    leader: competition.standings[0] ?? null,
    matches: competition.verifiedMatches,
  };
}


export function latestVerifiedRound(competition: RecordedCompetition) {
  return competition.matches.reduce(
    (latest, match) => match.verified ? Math.max(latest, match.round ?? 0) : latest,
    0,
  ) || null;
}
