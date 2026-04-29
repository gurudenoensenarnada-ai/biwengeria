import type { FixtureInfo, Player as SquadPlayer } from '@/lib/biwenger';
import { buildPlayerContextInfo, parseRoundNumber } from '@/lib/player-context';

const API = 'https://api.anthropic.com/v1/messages';
const API_KEY = process.env.ANTHROPIC_API_KEY || '';
const DEMO_MODE = !API_KEY;

export type AnalysisStrategy = 'conservador' | 'equilibrado' | 'agresivo';

type AnalysisContext = {
  jornada?: string;
  autoRound?: string;
  strategy?: AnalysisStrategy;
};

type StrategyProfile = {
  label: string;
  summary: string;
  prompt: string;
  formationBias: {
    defense: number;
    midfield: number;
    attack: number;
  };
  lineup: {
    reliableWeight: number;
    recentWeight: number;
    fixtureWeight: number;
    flagWeight: number;
    reliabilityWeight: number;
    availabilityWeight: number;
    workloadWeight: number;
    liveWeight: number;
    doubtfulPenalty: number;
  };
  managedReturn: {
    base: number;
    premium: number;
    easyFixture: number;
    home: number;
  };
  captain: {
    reliableWeight: number;
    boostBonus: number;
    easyFixtureBonus: number;
    hardFixturePenalty: number;
    managedReturnPenalty: number;
  };
  confidence: {
    base: number;
    boostBonus: number;
    injuredPenalty: number;
    doubtfulPenalty: number;
    riskPenalty: number;
    fixtureKnownBonus: number;
    homeBonus: number;
    difficultyWeight: number;
    recentWeight: number;
  };
  projection: {
    fixtureWeight: number;
    flagWeight: number;
  };
};

const STRATEGY_PROFILES: Record<AnalysisStrategy, StrategyProfile> = {
  conservador: {
    label: 'Conservador',
    summary: 'prioriza minutos, continuidad y evitar un cero inesperado',
    prompt: 'Prioriza suelo, continuidad y minutos estables. Si tienes duda razonable entre dos jugadores, elige el perfil mas seguro.',
    formationBias: {
      defense: 0.2,
      midfield: 0.08,
      attack: -0.03,
    },
    lineup: {
      reliableWeight: 1.18,
      recentWeight: 0.24,
      fixtureWeight: 0.82,
      flagWeight: 0.9,
      reliabilityWeight: 1.35,
      availabilityWeight: 1.18,
      workloadWeight: 0.45,
      liveWeight: 0.55,
      doubtfulPenalty: 3.6,
    },
    managedReturn: {
      base: -1.2,
      premium: 0.2,
      easyFixture: 0.1,
      home: 0.1,
    },
    captain: {
      reliableWeight: 0.58,
      boostBonus: 1.0,
      easyFixtureBonus: 0.8,
      hardFixturePenalty: 0.9,
      managedReturnPenalty: 3.1,
    },
    confidence: {
      base: 76,
      boostBonus: 3.5,
      injuredPenalty: 18,
      doubtfulPenalty: 9.5,
      riskPenalty: 7.5,
      fixtureKnownBonus: 0.8,
      homeBonus: 0.8,
      difficultyWeight: 5.5,
      recentWeight: 0.9,
    },
    projection: {
      fixtureWeight: 0.85,
      flagWeight: 1,
    },
  },
  equilibrado: {
    label: 'Equilibrado',
    summary: 'mezcla suelo y techo para no regalar seguridad ni upside',
    prompt: 'Busca equilibrio entre seguridad y techo. Si hay empate, usa el mejor cruce individual y el menor riesgo de ultima hora.',
    formationBias: {
      defense: 0,
      midfield: 0,
      attack: 0,
    },
    lineup: {
      reliableWeight: 1,
      recentWeight: 0.35,
      fixtureWeight: 1,
      flagWeight: 1,
      reliabilityWeight: 1,
      availabilityWeight: 1,
      workloadWeight: 0.35,
      liveWeight: 0.45,
      doubtfulPenalty: 2.4,
    },
    managedReturn: {
      base: 0.15,
      premium: 0.45,
      easyFixture: 0.15,
      home: 0.1,
    },
    captain: {
      reliableWeight: 0.45,
      boostBonus: 1.4,
      easyFixtureBonus: 1.1,
      hardFixturePenalty: 0.7,
      managedReturnPenalty: 2.3,
    },
    confidence: {
      base: 73,
      boostBonus: 4,
      injuredPenalty: 18,
      doubtfulPenalty: 8,
      riskPenalty: 6,
      fixtureKnownBonus: 0.8,
      homeBonus: 0.6,
      difficultyWeight: 5,
      recentWeight: 1.1,
    },
    projection: {
      fixtureWeight: 1,
      flagWeight: 1,
    },
  },
  agresivo: {
    label: 'Agresivo',
    summary: 'empuja diferenciales, cruces y techo aunque aceptes algo mas de varianza',
    prompt: 'Premia el techo, los diferenciales y las jornadas abiertas. Si hay empate, acepta algo mas de riesgo si el upside compensa.',
    formationBias: {
      defense: -0.08,
      midfield: 0.14,
      attack: 0.22,
    },
    lineup: {
      reliableWeight: 0.9,
      recentWeight: 0.52,
      fixtureWeight: 1.2,
      flagWeight: 1.2,
      reliabilityWeight: 0.58,
      availabilityWeight: 0.82,
      workloadWeight: 0.18,
      liveWeight: 0.35,
      doubtfulPenalty: 1.7,
    },
    managedReturn: {
      base: 0.35,
      premium: 2.5,
      easyFixture: 0.55,
      home: 0.35,
    },
    captain: {
      reliableWeight: 0.32,
      boostBonus: 2.2,
      easyFixtureBonus: 1.5,
      hardFixturePenalty: 0.35,
      managedReturnPenalty: 0.95,
    },
    confidence: {
      base: 69,
      boostBonus: 4.5,
      injuredPenalty: 18,
      doubtfulPenalty: 6.5,
      riskPenalty: 4.5,
      fixtureKnownBonus: 0.7,
      homeBonus: 0.4,
      difficultyWeight: 3.9,
      recentWeight: 1.35,
    },
    projection: {
      fixtureWeight: 1.18,
      flagWeight: 1.1,
    },
  },
};

type AnalysisAction = {
  tipo: string;
  titulo: string;
  detalle: string;
  impacto: string;
  confianza: number;
  prioridad: 'alta' | 'media' | 'baja';
};

type AnalysisRadar = {
  label: string;
  score: number;
  note: string;
};

type PlayerDecision = {
  nombre: string;
  decision: string;
  confianza: number;
  motivo: string;
};

type TransferItem = {
  vender: string;
  comprar: string;
  posicion: string;
  precio_estimado: string;
  razon: string;
};

type AnalysisResult = {
  formacion: string;
  once: string[];
  capitan: string;
  vicecapitan: string;
  banquillo: string[];
  fichajes: TransferItem[];
  razonamiento: string;
  alertas: string[];
  puntuacion_estimada: number;
  resumen?: {
    titular: string;
    plan: string;
    confianza_general: number;
  };
  acciones_hoy?: AnalysisAction[];
  radar?: AnalysisRadar[];
  decisiones_jugadores?: PlayerDecision[];
  argumentos_once?: PlayerDecision[];
  argumentos_banquillo?: PlayerDecision[];
};

export async function askClaude(prompt: string): Promise<string> {
  if (DEMO_MODE) {
    return '';
  }

  const res = await fetch(API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1900,
      system:
        'Eres un experto en fantasy LaLiga. Respondes siempre en espanol y con foco total en decisiones accionables.',
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Claude API error ${res.status}: ${err}`);
  }

  const data = await res.json();
  return data.content?.[0]?.text || '';
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function average(values: number[]) {
  if (!values.length) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function resolveStrategy(strategy?: string): AnalysisStrategy {
  if (strategy === 'conservador' || strategy === 'agresivo' || strategy === 'equilibrado') {
    return strategy;
  }

  return 'equilibrado';
}

function getStrategyProfile(strategy?: string) {
  return STRATEGY_PROFILES[resolveStrategy(strategy)];
}

function findPlayer(squad: SquadPlayer[], name: string) {
  return squad.find((player) => player.name === name) || null;
}

function fixturePhrase(fixture?: FixtureInfo | null) {
  if (!fixture) {
    return 'sin partido detectado';
  }

  return `${fixture.isHome ? 'en casa ante' : 'fuera ante'} ${fixture.opponent}`;
}

function fixtureTag(fixture?: FixtureInfo | null) {
  if (!fixture) {
    return 'sin fixture';
  }

  const venue = fixture.isHome ? 'Casa' : 'Fuera';
  const round = fixture.round ? `${fixture.round} - ` : '';
  return `${round}${fixture.opponent} (${venue}, D${fixture.difficulty})`;
}

function recentForm(player: SquadPlayer) {
  return average(player.lastFive.slice(0, 3));
}

function recentAppearances(player: SquadPlayer) {
  return player.lastFive.filter((value) => value > 0).length;
}

function currentAppearanceStreak(player: SquadPlayer) {
  let streak = 0;

  for (const value of player.lastFive.slice(0, 5)) {
    if (value > 0) {
      streak += 1;
      continue;
    }

    break;
  }

  return streak;
}

function currentBlankStreak(player: SquadPlayer) {
  let streak = 0;

  for (const value of player.lastFive.slice(0, 5)) {
    if (value <= 0) {
      streak += 1;
      continue;
    }

    break;
  }

  return streak;
}

function playerContextInfo(player: SquadPlayer) {
  return (
    player.context ||
    buildPlayerContextInfo(player, {
      seasonRound: parseRoundNumber(player.fixture?.round),
    })
  );
}

function managedReturnProfile(player: SquadPlayer) {
  const streak = currentAppearanceStreak(player);
  const recentWindow = player.lastFive.slice(0, Math.max(1, Math.min(streak, 3)));
  const olderWindow = player.lastFive.slice(streak);
  const olderZeros = olderWindow.filter((value) => value === 0).length;
  const recentAverage = average(recentWindow);
  const likelyManagedReturn =
    player.status === 'fit' &&
    streak > 0 &&
    streak <= 3 &&
    player.gamesPlayed <= 6 &&
    olderZeros >= 2;

  if (!likelyManagedReturn && player.flag !== 'return') {
    return null;
  }

  return {
    streak,
    olderZeros,
    recentAverage,
    likelyManagedReturn,
    premiumQuality: player.avgPts >= 4.5 || recentAverage >= 5 || player.price >= 7000000,
  };
}

function availabilitySwing(player: SquadPlayer) {
  const context = playerContextInfo(player);
  const startDelta = (context.estimatedStartConfidence - 60) * 0.09;
  const blankPenalty = context.recentBlankStreak >= 2 ? -1.2 - (context.recentBlankStreak - 2) * 0.45 : 0;
  const shareBonus = context.seasonShare >= 0.8 ? 0.6 : context.seasonShare >= 0.6 ? 0.25 : 0;
  const returnPenalty = context.returnWindow > 0 && context.estimatedMinutesMax <= 55 ? -0.75 : 0;
  return startDelta + blankPenalty + shareBonus + returnPenalty;
}

function workloadSwing(player: SquadPlayer) {
  const context = playerContextInfo(player);
  let swing = 0;

  if (context.workloadTier === 'muy_alta') {
    swing -= player.flag === 'risk' || player.status === 'doubtful' ? 0.9 : 0.2;
  } else if (context.workloadTier === 'alta') {
    swing -= player.flag === 'risk' ? 0.35 : 0;
  } else if (context.workloadTier === 'baja' && context.estimatedStartConfidence >= 74) {
    swing += 0.35;
  }

  if (context.daysToFixture !== null && context.daysToFixture <= 1 && (player.flag === 'risk' || player.status === 'doubtful')) {
    swing -= 0.35;
  }

  return swing;
}

function schedulePressureSwing(player: SquadPlayer) {
  const context = playerContextInfo(player);
  let swing = 0;

  if (context.schedulePressure === 'alta') {
    swing -= player.flag === 'risk' || player.status === 'doubtful' ? 1.15 : 0.35;

    if (context.workloadTier === 'alta' || context.workloadTier === 'muy_alta') {
      swing -= 0.45;
    }

    if ((context.estimatedMinutesMax || 90) <= 60) {
      swing -= 0.4;
    }
  } else if (context.schedulePressure === 'media') {
    swing -= player.flag === 'risk' ? 0.45 : 0.12;
  }

  return swing;
}

function motivationSwing(player: SquadPlayer) {
  const context = playerContextInfo(player);
  let swing = 0;

  if (context.teamMotivation === 'alta') {
    if (context.estimatedStartConfidence >= 78 && context.appearanceStreak >= 2) {
      swing += 0.45;
    } else if (context.estimatedStartConfidence <= 58 || player.flag === 'return') {
      swing -= 0.3;
    }
  } else if (context.teamMotivation === 'baja') {
    if (player.flag === 'risk' || player.flag === 'return' || context.schedulePressure === 'alta') {
      swing -= 0.4;
    } else if (context.estimatedStartConfidence >= 82 && context.appearanceStreak >= 3) {
      swing += 0.1;
    }
  }

  return swing;
}

function liveSignalSwing(player: SquadPlayer) {
  const live = player.live;

  if (!live?.flag) {
    return 0;
  }

  const freshnessFactor = live.freshnessMinutes <= 180 ? 1 : live.freshnessMinutes <= 720 ? 0.75 : 0.45;
  const sourceFactor = live.sourceCount >= 3 ? 1.05 : live.sourceCount >= 2 ? 0.92 : 0.8;
  const confidenceFactor = clamp(live.confidence / 100, 0.2, 1);
  const weight = freshnessFactor * sourceFactor * confidenceFactor;

  if (live.flag === 'injured') {
    return -2.6 * weight;
  }
  if (live.flag === 'doubtful') {
    return -1.9 * weight;
  }
  if (live.flag === 'risk') {
    return -1.15 * weight;
  }
  if (live.flag === 'fit') {
    return 0.45 * weight;
  }
  if (live.flag === 'boost') {
    return 0.65 * weight;
  }

  return 0;
}

function reliableAverage(player: SquadPlayer) {
  const games = player.gamesPlayed || 0;
  const trust = clamp((games + 2) / 10, 0.35, 1);
  return player.avgPts * trust;
}

function fixtureSwing(player: SquadPlayer) {
  const fixture = player.fixture;

  if (!fixture) {
    return 0;
  }

  let swing = (3 - fixture.difficulty) * 0.85;
  swing += fixture.isHome ? 0.55 : -0.2;

  if (player.pos === 'PT' || player.pos === 'DF') {
    swing += (3 - fixture.difficulty) * 0.35;
  }

  if (player.pos === 'DL' && fixture.difficulty <= 2) {
    swing += 0.35;
  }

  if (fixture.difficulty >= 5 && (player.pos === 'PT' || player.pos === 'DF')) {
    swing -= 0.5;
  }

  return swing;
}

function flagSwing(player: SquadPlayer) {
  switch (player.flag) {
    case 'boost':
      return 2.4;
    case 'risk':
      return -1.9;
    case 'avoid':
      return -3.2;
    case 'return':
      return 0.7;
    default:
      return 0;
  }
}

function reliabilitySwing(player: SquadPlayer) {
  const games = player.gamesPlayed || 0;
  const recentApps = recentAppearances(player);
  const comeback = managedReturnProfile(player);
  const context = playerContextInfo(player);
  let swing = 0;

  if (games <= 3) {
    swing -= (4 - Math.max(1, games)) * 0.9;
  } else if (games <= 8) {
    swing -= 0.7;
  }

  if (player.status === 'fit') {
    if (recentApps === 0) {
      swing -= player.pos === 'PT' ? 5.8 : 4.2;
    } else if (recentApps === 1) {
      swing -= player.pos === 'PT' ? 2.8 : 1.9;
    }
  }

  if (player.flag === 'return') {
    swing += 1.4;
  }

  if (comeback?.likelyManagedReturn) {
    const qualityBoost =
      clamp((comeback.recentAverage - 2.5) * 0.45, 0, 1.2) +
      clamp(((player.price / 1e6) - 5) * 0.08, 0, 0.7);
    const minutesPenalty = comeback.streak === 1 ? 1.2 : comeback.streak === 2 ? 0.75 : 0.35;
    swing += qualityBoost - minutesPenalty;

    if (comeback.premiumQuality) {
      swing += 0.35;
    }

    if ((player.fixture?.difficulty ?? 3) >= 5) {
      swing -= 0.35;
    }
  }

  if (context.recentBlankStreak >= 2) {
    swing -= context.recentBlankStreak * 0.45;
  }

  if (context.appearanceStreak >= 3 && context.estimatedStartConfidence >= 80) {
    swing += 0.45;
  }

  return swing;
}

function managedReturnStrategySwing(player: SquadPlayer, strategy: AnalysisStrategy) {
  const comeback = managedReturnProfile(player);
  if (!comeback?.likelyManagedReturn) {
    return 0;
  }

  const profile = getStrategyProfile(strategy).managedReturn;
  let swing = profile.base;

  if (comeback.premiumQuality) {
    swing += profile.premium;
  }

  if ((player.fixture?.difficulty ?? 3) <= 2) {
    swing += profile.easyFixture;
  }

  if (player.fixture?.isHome) {
    swing += profile.home;
  }

  return swing;
}

function playerLineupScore(player: SquadPlayer, strategy: AnalysisStrategy = 'equilibrado') {
  if (player.status === 'injured' || player.status === 'suspended') {
    return -999;
  }

  const profile = getStrategyProfile(strategy);
  let score = reliableAverage(player) * profile.lineup.reliableWeight;
  score += recentForm(player) * profile.lineup.recentWeight;
  score += fixtureSwing(player) * profile.lineup.fixtureWeight;
  score += flagSwing(player) * profile.lineup.flagWeight;
  score += reliabilitySwing(player) * profile.lineup.reliabilityWeight;
  score += availabilitySwing(player) * profile.lineup.availabilityWeight;
  score += workloadSwing(player) * profile.lineup.workloadWeight;
  score += schedulePressureSwing(player) * profile.lineup.workloadWeight;
  score += motivationSwing(player) * profile.lineup.availabilityWeight;
  score += liveSignalSwing(player) * profile.lineup.liveWeight;
  score += managedReturnStrategySwing(player, strategy);

  if (player.status === 'doubtful') {
    score -= profile.lineup.doubtfulPenalty;
  }

  return score;
}

function playerScoreBreakdown(player: SquadPlayer, strategy: AnalysisStrategy = 'equilibrado') {
  const profile = getStrategyProfile(strategy);
  const reliable = reliableAverage(player) * profile.lineup.reliableWeight;
  const recent = recentForm(player) * profile.lineup.recentWeight;
  const fixture = fixtureSwing(player) * profile.lineup.fixtureWeight;
  const flags = flagSwing(player) * profile.lineup.flagWeight;
  const reliability = reliabilitySwing(player) * profile.lineup.reliabilityWeight;
  const availability = availabilitySwing(player) * profile.lineup.availabilityWeight;
  const workload = workloadSwing(player) * profile.lineup.workloadWeight;
  const schedule = schedulePressureSwing(player) * profile.lineup.workloadWeight;
  const motivation = motivationSwing(player) * profile.lineup.availabilityWeight;
  const live = liveSignalSwing(player) * profile.lineup.liveWeight;
  const managed = managedReturnStrategySwing(player, strategy);
  const doubtful = player.status === 'doubtful' ? -profile.lineup.doubtfulPenalty : 0;

  return {
    total: reliable + recent + fixture + flags + reliability + availability + workload + schedule + motivation + live + managed + doubtful,
    reliable,
    recent,
    fixture,
    flags,
    reliability,
    availability,
    workload,
    schedule,
    motivation,
    live,
    managed,
  };
}

function playerContributionWindow(player: SquadPlayer) {
  return player.lastFive.filter((value) => value > 0).length;
}

function trendSummary(player: SquadPlayer) {
  const recent = recentForm(player);
  const delta = recent - player.avgPts;

  if (delta >= 1.2) {
    return `momento al alza (${recent.toFixed(1)} recientes vs ${player.avgPts.toFixed(1)} anual)`;
  }

  if (delta <= -1.2) {
    return `momento a la baja (${recent.toFixed(1)} recientes vs ${player.avgPts.toFixed(1)} anual)`;
  }

  return `momento bastante estable (${recent.toFixed(1)} recientes vs ${player.avgPts.toFixed(1)} anual)`;
}

function continuitySummary(player: SquadPlayer) {
  const contributionWindow = playerContributionWindow(player);
  const streak = currentAppearanceStreak(player);

  if (contributionWindow >= 4) {
    return `${contributionWindow}/5 jornadas recientes sumando y ${streak >= 2 ? `${streak} seguidas con presencia util` : 'continuidad alta'}`;
  }

  if (contributionWindow <= 1) {
    return `${contributionWindow}/5 jornadas recientes sumando, con continuidad muy floja`;
  }

  return `${contributionWindow}/5 jornadas recientes sumando, con continuidad media`;
}

function seasonSampleSummary(player: SquadPlayer) {
  if (player.gamesPlayed >= 30) {
    return `${player.gamesPlayed} partidos del curso y muestra muy fiable`;
  }

  if (player.gamesPlayed >= 20) {
    return `${player.gamesPlayed} partidos del curso y muestra solida`;
  }

  if (player.gamesPlayed >= 8) {
    return `${player.gamesPlayed} partidos del curso y muestra intermedia`;
  }

  return `${player.gamesPlayed} partidos del curso y muestra corta`;
}

function recoverySummary(player: SquadPlayer) {
  const comeback = managedReturnProfile(player);
  const context = playerContextInfo(player);

  if (comeback?.likelyManagedReturn) {
    return `lleva ${comeback.streak} jornada${comeback.streak === 1 ? '' : 's'} de vuelta y sigue en reentrada (${context.estimatedMinutesMin}-${context.estimatedMinutesMax} min estimados)`;
  }

  if (player.flag === 'return') {
    return context.returnWindow > 0
      ? `viene marcado como vuelta reciente y abre una ventana estimada de ${context.estimatedMinutesMin}-${context.estimatedMinutesMax} min`
      : 'viene marcado como vuelta reciente';
  }

  return '';
}

function workloadSummary(player: SquadPlayer) {
  const context = playerContextInfo(player);
  const loadLabel =
    context.workloadTier === 'muy_alta'
      ? 'carga anual muy alta'
      : context.workloadTier === 'alta'
        ? 'carga anual sostenida'
        : context.workloadTier === 'baja'
          ? 'rodaje anual corto'
          : 'carga anual media';
  const sharePct = Math.round(context.seasonShare * 100);
  return `${loadLabel}, presencia del ${sharePct}% del calendario`;
}

function motivationSummary(player: SquadPlayer) {
  const context = playerContextInfo(player);

  if (!context.teamMotivationNote) {
    return '';
  }

  return context.teamMotivationNote;
}

function schedulePressureSummary(player: SquadPlayer) {
  const context = playerContextInfo(player);

  if (!context.schedulePressureNote) {
    return '';
  }

  return context.schedulePressureNote;
}

function signalSummary(player: SquadPlayer) {
  if (player.status === 'doubtful') {
    return 'arrastra senal de duda';
  }

  if (player.flag === 'risk' || player.flag === 'avoid') {
    return 'arrastra senal de riesgo';
  }

  if (player.flag === 'boost') {
    return 'llega con senal positiva de racha';
  }

  if (player.flag === 'return') {
    return 'llega con senal de vuelta';
  }

  return '';
}

function startConfidenceSummary(player: SquadPlayer) {
  const context = playerContextInfo(player);
  return `confianza de salida estimada en ${context.estimatedStartConfidence}%`;
}

function minutesSummary(player: SquadPlayer) {
  const context = playerContextInfo(player);
  return `ventana de minutos ${context.estimatedMinutesMin}-${context.estimatedMinutesMax}`;
}

function scheduleWindowSummary(player: SquadPlayer) {
  const context = playerContextInfo(player);
  if (context.daysToFixture === null) {
    return '';
  }

  if (context.daysToFixture <= 0) {
    return 'partido practicamente encima';
  }

  if (context.daysToFixture === 1) {
    return 'partido en menos de 48h';
  }

  return `partido dentro de ${context.daysToFixture} dias`;
}

function liveSignalSummary(player: SquadPlayer) {
  const live = player.live;

  if (!live?.flag || !live.summary) {
    return '';
  }

  const freshness =
    live.freshnessMinutes <= 0
      ? 'ahora mismo'
      : live.freshnessMinutes < 60
        ? `hace ${live.freshnessMinutes} min`
        : `hace ${Math.round(live.freshnessMinutes / 60)} h`;

  return `senal viva ${live.flag} ${freshness}: ${live.summary}`;
}

function baseProfileReason(player: SquadPlayer) {
  const priorityParts = [
    schedulePressureSummary(player),
    motivationSummary(player),
    recoverySummary(player),
    liveSignalSummary(player),
    signalSummary(player),
  ].filter(Boolean);
  const supportParts = [
    seasonSampleSummary(player),
    continuitySummary(player),
    trendSummary(player),
    startConfidenceSummary(player),
    minutesSummary(player),
    workloadSummary(player),
    scheduleWindowSummary(player),
  ].filter(Boolean);

  return [...priorityParts, ...supportParts].slice(0, 5).join(', ');
}

function captainScore(player: SquadPlayer, strategy: AnalysisStrategy = 'equilibrado') {
  const profile = getStrategyProfile(strategy);
  let score = playerLineupScore(player, strategy) + reliableAverage(player) * profile.captain.reliableWeight;
  const comeback = managedReturnProfile(player);

  if (player.flag === 'boost') {
    score += profile.captain.boostBonus;
  }

  if (player.fixture?.difficulty === 1) {
    score += profile.captain.easyFixtureBonus;
  }

  if (player.fixture?.difficulty === 5) {
    score -= profile.captain.hardFixturePenalty;
  }

  if (comeback?.likelyManagedReturn) {
    score -= comeback.streak <= 2 ? profile.captain.managedReturnPenalty : profile.captain.managedReturnPenalty * 0.65;
  }

  return score;
}

function orderPlayersForLineup(squad: SquadPlayer[], strategy: AnalysisStrategy = 'equilibrado') {
  return [...squad]
    .filter((player) => player.status !== 'injured' && player.status !== 'suspended')
    .sort((a, b) => playerLineupScore(b, strategy) - playerLineupScore(a, strategy));
}

type FormationShape = {
  defs: number;
  mids: number;
  forwards: number;
};

type FormationCandidate = {
  formacion: string;
  oncePlayers: SquadPlayer[];
  score: number;
  shape: FormationShape;
};

const FORMATION_CANDIDATES: FormationShape[] = [
  { defs: 3, mids: 4, forwards: 3 },
  { defs: 3, mids: 5, forwards: 2 },
  { defs: 4, mids: 3, forwards: 3 },
  { defs: 4, mids: 4, forwards: 2 },
  { defs: 4, mids: 5, forwards: 1 },
  { defs: 5, mids: 3, forwards: 2 },
  { defs: 5, mids: 4, forwards: 1 },
];

function buildFormationReason(best: FormationCandidate, alt: FormationCandidate | null) {
  if (!alt || alt.formacion === best.formacion) {
    return `El ${best.formacion} es el que mejor encaja con tus notas actuales por puestos.`;
  }

  const bestOnly = best.oncePlayers.filter((player) => !alt.oncePlayers.some((other) => other.name === player.name));
  const altOnly = alt.oncePlayers.filter((player) => !best.oncePlayers.some((other) => other.name === player.name));
  const bestNames = bestOnly.map((player) => player.name).slice(0, 2);
  const altNames = altOnly.map((player) => player.name).slice(0, 2);

  if (bestNames.length > 0 && altNames.length > 0) {
    return `Sale ${best.formacion} porque abre hueco a ${bestNames.join(' y ')} por delante de ${altNames.join(' y ')}.`;
  }

  return `Sale ${best.formacion} porque supera al ${alt.formacion} en suma esperada de titulares.`;
}

function buildFallbackLineup(squad: SquadPlayer[], strategy: AnalysisStrategy = 'equilibrado') {
  const ordered = orderPlayersForLineup(squad, strategy);
  const sortedByPos = (pos: string) =>
    ordered
      .filter((player) => player.pos === pos)
      .sort((a, b) => playerLineupScore(b, strategy) - playerLineupScore(a, strategy));

  const pt = sortedByPos('PT')[0] || ordered[0];
  const defenders = sortedByPos('DF');
  const midfielders = sortedByPos('MC');
  const forwards = sortedByPos('DL');
  const profile = getStrategyProfile(strategy);
  const candidates = FORMATION_CANDIDATES.map((shape) => {
    if (!pt || defenders.length < shape.defs || midfielders.length < shape.mids || forwards.length < shape.forwards) {
      return null;
    }

    const oncePlayers = [
      pt,
      ...defenders.slice(0, shape.defs),
      ...midfielders.slice(0, shape.mids),
      ...forwards.slice(0, shape.forwards),
    ].filter(Boolean) as SquadPlayer[];

    const score =
      oncePlayers.reduce((sum, player) => sum + playerLineupScore(player, strategy), 0) +
      shape.defs * profile.formationBias.defense +
      shape.mids * profile.formationBias.midfield +
      shape.forwards * profile.formationBias.attack;

    return {
      formacion: `${shape.defs}-${shape.mids}-${shape.forwards}`,
      oncePlayers,
      score,
      shape,
    } satisfies FormationCandidate;
  }).filter(Boolean) as FormationCandidate[];

  const selected =
    [...candidates].sort((a, b) => b.score - a.score)[0] ||
    ({
      formacion: `${Math.min(4, defenders.length)}-${Math.min(3, midfielders.length)}-${Math.min(3, forwards.length)}`,
      oncePlayers: [
        pt,
        ...defenders.slice(0, 4),
        ...midfielders.slice(0, 3),
        ...forwards.slice(0, 3),
      ].filter(Boolean).slice(0, 11) as SquadPlayer[],
      score: 0,
      shape: { defs: Math.min(4, defenders.length), mids: Math.min(3, midfielders.length), forwards: Math.min(3, forwards.length) },
    } satisfies FormationCandidate);

  const oncePlayers = selected.oncePlayers;
  const onceNames = oncePlayers.map((player) => player.name);
  const benchPlayers = ordered.filter((player) => !onceNames.includes(player.name)).slice(0, 4);
  const captain =
    [...oncePlayers].sort((a, b) => captainScore(b, strategy) - captainScore(a, strategy))[0] || oncePlayers[0];
  const vicecaptain =
    [...oncePlayers]
      .filter((player) => player.name !== captain?.name)
      .sort((a, b) => captainScore(b, strategy) - captainScore(a, strategy))[0] || oncePlayers[1];

  return {
    formacion: selected.formacion,
    oncePlayers,
    benchPlayers,
    captain: captain?.name || onceNames[0] || '',
    vicecaptain: vicecaptain?.name || onceNames[1] || '',
    formationReason: buildFormationReason(selected, candidates.length > 1 ? [...candidates].sort((a, b) => b.score - a.score)[1] || null : null),
  };
}

function estimateProjectedPoints(starters: SquadPlayer[], strategy: AnalysisStrategy = 'equilibrado') {
  const profile = getStrategyProfile(strategy);
  return Math.round(
    starters.reduce((sum, player) => {
      const base = player.avgPts || 0;
      const swing =
        fixtureSwing(player) * profile.projection.fixtureWeight +
        flagSwing(player) * profile.projection.flagWeight +
        managedReturnStrategySwing(player, strategy) * 0.45;
      return sum + Math.max(0.5, base + swing);
    }, 0)
  );
}

function confidenceFromSquad(squad: SquadPlayer[], once: string[], strategy: AnalysisStrategy = 'equilibrado') {
  const starters = once.map((name) => findPlayer(squad, name)).filter(Boolean) as SquadPlayer[];
  const profile = getStrategyProfile(strategy);
  const injured = starters.filter((player) => player.status === 'injured' || player.status === 'suspended').length;
  const doubtful = starters.filter((player) => player.status === 'doubtful').length;
  const risky = starters.filter((player) => player.flag === 'risk' || player.flag === 'avoid').length;
  const boosts = starters.filter((player) => player.flag === 'boost').length;
  const fixtureKnown = starters.filter((player) => player.fixture).length;
  const homeCount = starters.filter((player) => player.fixture?.isHome).length;
  const avgDifficulty = average(starters.map((player) => player.fixture?.difficulty ?? 3));
  const recent = average(starters.flatMap((player) => player.lastFive.slice(0, 3)));

  const raw =
    profile.confidence.base +
    boosts * profile.confidence.boostBonus -
    injured * profile.confidence.injuredPenalty -
    doubtful * profile.confidence.doubtfulPenalty -
    risky * profile.confidence.riskPenalty +
    fixtureKnown * profile.confidence.fixtureKnownBonus +
    homeCount * profile.confidence.homeBonus -
    (avgDifficulty - 3) * profile.confidence.difficultyWeight +
    recent * profile.confidence.recentWeight;

  return clamp(Math.round(raw), 45, 94);
}

function actionPriorityFromConfidence(confidence: number): 'alta' | 'media' | 'baja' {
  if (confidence >= 80) {
    return 'alta';
  }
  if (confidence >= 63) {
    return 'media';
  }
  return 'baja';
}

function buildActions(
  result: AnalysisResult,
  squad: SquadPlayer[],
  strategy: AnalysisStrategy = 'equilibrado'
): AnalysisAction[] {
  const profile = getStrategyProfile(strategy);
  const starters = (result.once || []).map((name) => findPlayer(squad, name)).filter(Boolean) as SquadPlayer[];
  const bench = (result.banquillo || []).map((name) => findPlayer(squad, name)).filter(Boolean) as SquadPlayer[];
  const captain = findPlayer(squad, result.capitan);
  const riskStarter = starters.find(
    (player) => player.flag === 'risk' || player.flag === 'avoid' || player.status === 'doubtful'
  );
  const bestFixtureStarter = starters
    .filter((player) => player.fixture)
    .sort(
      (a, b) =>
        a.fixture!.difficulty - b.fixture!.difficulty || playerLineupScore(b, strategy) - playerLineupScore(a, strategy)
    )[0];
  const benchUpgrade = bench
    .filter((player) => player.fixture)
    .sort((a, b) => playerLineupScore(b, strategy) - playerLineupScore(a, strategy))[0];
  const confidence = result.resumen?.confianza_general || confidenceFromSquad(squad, result.once || [], strategy);
  const bestBenchMid = bench
    .filter((player) => player.pos === 'MC')
    .sort((a, b) => playerLineupScore(b, strategy) - playerLineupScore(a, strategy))[0];
  const weakestStarterDef = starters
    .filter((player) => player.pos === 'DF')
    .sort((a, b) => playerLineupScore(a, strategy) - playerLineupScore(b, strategy))[0];
  const formationHint =
    bestBenchMid &&
    weakestStarterDef &&
    playerLineupScore(bestBenchMid, strategy) > playerLineupScore(weakestStarterDef, strategy)
      ? ` El cuarto medio ${bestBenchMid.name} aprieta mas que tu defensa mas floja (${weakestStarterDef.name}), asi que una variante tipo 3-4-3 queda muy abierta.`
      : '';

  const actions: AnalysisAction[] = [
    {
      tipo: 'alineacion',
      titulo: `Cierra el once ${result.formacion}`,
      detalle: `El plan sale con ${result.capitan} al mando y un enfoque ${profile.label.toLowerCase()} que pesa cada fixture jugador a jugador, no un rival global inventado.${formationHint}`,
      impacto:
        strategy === 'conservador'
          ? `Suelo estimado ${result.puntuacion_estimada} pts`
          : `Techo estimado ${result.puntuacion_estimada} pts`,
      confianza: confidence,
      prioridad: actionPriorityFromConfidence(confidence),
    },
  ];

  if (captain) {
    actions.push({
      tipo: 'capitania',
      titulo: `Manten a ${captain.name} de capitan`,
      detalle: `${captain.name} llega ${fixturePhrase(captain.fixture)} y combina media, forma y contexto para doblar puntos con sentido.`,
      impacto: `${reliableAverage(captain).toFixed(1)} pts de media fiable`,
      confianza: clamp(confidence + 4, 55, 95),
      prioridad: 'alta',
    });
  }

  if (riskStarter) {
    actions.push({
      tipo: 'riesgo',
      titulo: `Vigila a ${riskStarter.name} hasta el cierre`,
      detalle: `${riskStarter.name} entra ${fixturePhrase(riskStarter.fixture)} pero arrastra riesgo por estado "${riskStarter.status}" o flag "${riskStarter.flag}".`,
      impacto: 'Te protege de un cero o de una suplencia corta',
      confianza: clamp(confidence - 6, 48, 88),
      prioridad: 'alta',
    });
  } else if (bestFixtureStarter) {
    actions.push({
      tipo: 'fixture',
      titulo: `Aprieta con ${bestFixtureStarter.name}`,
      detalle: `Es uno de los titulares con mejor calendario inmediato: ${fixtureTag(bestFixtureStarter.fixture)}.`,
      impacto: 'Sube suelo y tambien techo de la alineacion',
      confianza: clamp(confidence + 1, 55, 92),
      prioridad: 'media',
    });
  }

  if (benchUpgrade) {
    actions.push({
      tipo: 'banquillo',
      titulo: `Deja preparado a ${benchUpgrade.name}`,
      detalle: `Si hay una baja de ultima hora, es la cobertura con mejor cruce disponible: ${fixtureTag(benchUpgrade.fixture)}.`,
      impacto: `${reliableAverage(benchUpgrade).toFixed(1)} pts de media fiable desde el banquillo`,
      confianza: clamp(confidence - 2, 52, 90),
      prioridad: 'media',
    });
  }

  if (result.fichajes?.[0]) {
    const move = result.fichajes[0];
    actions.push({
      tipo: 'mercado',
      titulo: `Prepara la operacion ${move.vender} -> ${move.comprar}`,
      detalle: move.razon,
      impacto: `Objetivo ${move.precio_estimado}`,
      confianza: clamp(confidence - 3, 50, 88),
      prioridad: 'media',
    });
  }

  return actions.slice(0, 4);
}

function buildRadar(
  result: AnalysisResult,
  squad: SquadPlayer[],
  strategy: AnalysisStrategy = 'equilibrado'
): AnalysisRadar[] {
  const starters = (result.once || []).map((name) => findPlayer(squad, name)).filter(Boolean) as SquadPlayer[];
  const confidence = result.resumen?.confianza_general || confidenceFromSquad(squad, result.once || [], strategy);
  const riskCount = starters.filter(
    (player) => player.flag === 'risk' || player.flag === 'avoid' || player.status === 'doubtful'
  ).length;
  const reliableStarter = average(starters.map((player) => reliableAverage(player)));
  const avgFixtureDifficulty = average(starters.map((player) => player.fixture?.difficulty ?? 3));
  const fixturePulse = average(starters.map((player) => fixtureSwing(player)));
  const fixtureKnown = starters.filter((player) => player.fixture).length;

  return [
    {
      label: 'Confianza del once',
      score: confidence,
      note: 'Lectura global del plan contando estado, forma y dificultad individual de cada partido.',
    },
    {
      label: 'Pulso de calendario',
      score: clamp(Math.round(62 + fixturePulse * 10 - (avgFixtureDifficulty - 3) * 8), 32, 94),
      note: 'Mide si tus titulares llegan con cruces favorables o con una jornada cuesta arriba.',
    },
    {
      label: 'Suelo de puntos',
      score: clamp(Math.round(reliableStarter * 11 + fixturePulse * 4), 42, 95),
      note: 'Base razonable de la jornada si el once ejecuta cerca de su media.',
    },
    {
      label: 'Riesgo de ultima hora',
      score: clamp(Math.round(86 - riskCount * 18 + fixtureKnown * 1.5), 24, 92),
      note: 'Un valor bajo te pide mirar noticias y convocatorias hasta el final.',
    },
  ];
}

function buildPlayerDecision(
  player: SquadPlayer,
  result: AnalysisResult,
  confidence: number,
  strategy: AnalysisStrategy = 'equilibrado'
): PlayerDecision {
  const fixture = fixtureTag(player.fixture);
  const comeback = managedReturnProfile(player);

  if (player.name === result.capitan) {
    return {
      nombre: player.name,
      decision: 'Capitan fijo',
      confianza: clamp(confidence + 4, 60, 96),
      motivo: `Es tu mejor mezcla de forma y partido individual. Llega con ${fixture}.`,
    };
  }

  if (player.flag === 'boost') {
    return {
      nombre: player.name,
      decision: 'Titular agresivo',
      confianza: clamp(confidence + 2, 58, 93),
      motivo: `Llega en racha y su cruce ayuda a empujarlo: ${fixture}.`,
    };
  }

  if (player.flag === 'risk' || player.flag === 'avoid' || player.status === 'doubtful') {
    return {
      nombre: player.name,
      decision: 'Vigilar antes del cierre',
      confianza: clamp(confidence - 8, 45, 84),
      motivo: `Tiene senales de riesgo y puede obligarte a reaccionar tarde. Partido detectado: ${fixture}.`,
    };
  }

  if (comeback?.likelyManagedReturn) {
    if (result.once.includes(player.name)) {
      return {
        nombre: player.name,
        decision:
          strategy === 'agresivo' ? 'Titular diferencial' : 'Titular de techo con minutos vigilados',
        confianza: clamp(confidence - (strategy === 'conservador' ? 7 : strategy === 'agresivo' ? 2 : 4), 50, 89),
        motivo:
          strategy === 'agresivo'
            ? `Vuelve con minutos gestionados, pero su techo sigue siendo diferencial y el cruce invita a empujarlo. Partido detectado: ${fixture}.`
            : `Acaba de volver y aun no tiene rol largo asegurado, pero su calidad por toque le mantiene muy vivo. Partido detectado: ${fixture}.`,
      };
    }

    return {
      nombre: player.name,
      decision:
        strategy === 'conservador'
          ? 'Banquillo protegido'
          : strategy === 'agresivo'
            ? 'Apuesta de techo lista'
            : 'Banquillo premium',
      confianza: clamp(confidence - (strategy === 'conservador' ? 4 : 2), 52, 88),
      motivo:
        strategy === 'conservador'
          ? `Viene en reentrada y el plan prefiere esperar continuidad antes de regalarle un sitio. Tiene ${fixture}.`
          : strategy === 'agresivo'
            ? `Puede cambiarte la jornada en pocos minutos si rompe el guion, aunque aun no tenga 90 minutos garantizados. Tiene ${fixture}.`
            : `Viene en reentrada y puede romper la jornada en pocos minutos, pero aun necesita confirmar continuidad. Tiene ${fixture}.`,
    };
  }

  if (player.flag === 'return') {
    return {
      nombre: player.name,
      decision: 'Activo para aprovechar',
      confianza: clamp(confidence - 1, 55, 90),
      motivo: `Su vuelta puede darte ventaja si confirma minutos. Le acompana ${fixture}.`,
    };
  }

  if ((player.fixture?.difficulty ?? 3) <= 2 && result.once.includes(player.name)) {
    return {
      nombre: player.name,
      decision: 'Titular con viento a favor',
      confianza: clamp(confidence + 1, 55, 92),
      motivo: `Su partido individual es de los mas favorables del once: ${fixture}.`,
    };
  }

  return {
    nombre: player.name,
    decision: result.once.includes(player.name) ? 'Titular estable' : 'Banquillo util',
    confianza: confidence,
    motivo: result.once.includes(player.name)
      ? `Te da suelo competitivo y llega con ${fixture}.`
      : `Es una cobertura razonable si salta una baja. Tiene ${fixture}.`,
  };
}

function nearestCutPlayer(player: SquadPlayer, pool: SquadPlayer[], strategy: AnalysisStrategy, mode: 'up' | 'down') {
  const current = playerLineupScore(player, strategy);

  return pool
    .map((candidate) => ({
      candidate,
      diff: playerLineupScore(candidate, strategy) - current,
    }))
    .filter((entry) => (mode === 'up' ? entry.diff >= 0 : entry.diff <= 0))
    .sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff))[0]?.candidate || null;
}

function preferredStarterComparator(player: SquadPlayer, bench: SquadPlayer[], strategy: AnalysisStrategy) {
  const samePos = nearestCutPlayer(
    player,
    bench.filter((candidate) => candidate.pos === player.pos),
    strategy,
    'down'
  );
  const overall = nearestCutPlayer(player, bench, strategy, 'down');

  if (!samePos) {
    return overall;
  }

  if (!overall) {
    return samePos;
  }

  return overall.pos !== player.pos && Math.abs(playerLineupScore(player, strategy) - playerLineupScore(overall, strategy)) <= 0.7
    ? overall
    : samePos;
}

function preferredBenchComparator(player: SquadPlayer, starters: SquadPlayer[], strategy: AnalysisStrategy) {
  const samePos = nearestCutPlayer(
    player,
    starters.filter((candidate) => candidate.pos === player.pos),
    strategy,
    'up'
  );
  const overall = nearestCutPlayer(player, starters, strategy, 'up');

  if (!samePos) {
    return overall;
  }

  if (!overall) {
    return samePos;
  }

  return overall.pos !== player.pos && Math.abs(playerLineupScore(overall, strategy) - playerLineupScore(player, strategy)) <= 0.7
    ? overall
    : samePos;
}

function comparisonReason(winner: SquadPlayer, loser: SquadPlayer, strategy: AnalysisStrategy) {
  const win = playerScoreBreakdown(winner, strategy);
  const lose = playerScoreBreakdown(loser, strategy);
  const winContext = playerContextInfo(winner);
  const loseContext = playerContextInfo(loser);
  const recentGap = win.recent - lose.recent;
  const reliableGap = win.reliable - lose.reliable;
  const fixtureGap = win.fixture - lose.fixture;
  const availabilityGap = win.availability - lose.availability;
  const workloadGap = win.workload - lose.workload;
  const liveGap = win.live - lose.live;
  const managedGap = win.managed - lose.managed;

  if (availabilityGap >= 0.8) {
    return `tiene mejor probabilidad de salir de inicio (${winContext.estimatedStartConfidence}% vs ${loseContext.estimatedStartConfidence}%)`;
  }

  if (recentGap >= 0.7) {
    return `llega con mejor pulso reciente (${recentForm(winner).toFixed(1)} vs ${recentForm(loser).toFixed(1)})`;
  }

  if (reliableGap >= 0.7) {
    return `te da mas suelo fiable hoy (${reliableAverage(winner).toFixed(1)} vs ${reliableAverage(loser).toFixed(1)})`;
  }

  if (fixtureGap >= 0.6) {
    return `sale mejor parado por cruce individual (${fixtureTag(winner.fixture)} frente a ${fixtureTag(loser.fixture)})`;
  }

  if (workloadGap >= 0.45) {
    return `llega con una carga mas limpia y una ventana de minutos mas creible (${winContext.estimatedMinutesMin}-${winContext.estimatedMinutesMax} vs ${loseContext.estimatedMinutesMin}-${loseContext.estimatedMinutesMax})`;
  }

  if (liveGap >= 0.35) {
    return 'arrastra una senal viva mas limpia en la previa';
  }

  if (managedGap >= 0.9) {
    return 'su techo diferencial pesa mas en este modo de juego';
  }

  return `hoy el modelo lo ve ligeramente por delante (${win.total.toFixed(2)} vs ${lose.total.toFixed(2)})`;
}

function formationStructureReason(selected: SquadPlayer, excluded: SquadPlayer, formacion: string) {
  if (selected.pos === excluded.pos) {
    return '';
  }

  if (selected.pos === 'DF' && excluded.pos === 'DL') {
    return ` El ${formacion} cierra una plaza atras antes que forzar un tercer punta.`;
  }

  if (selected.pos === 'MC' && excluded.pos === 'DL') {
    return ` El ${formacion} abre un centro del campo extra antes que meter un tercer delantero.`;
  }

  if (selected.pos === 'DL' && excluded.pos === 'DF') {
    return ` El ${formacion} compra un punta mas antes que una defensa de cuatro o cinco.`;
  }

  if (selected.pos === 'MC' && excluded.pos === 'DF') {
    return ` El ${formacion} se inclina por un medio mas antes que reforzar la zaga.`;
  }

  return '';
}

function structureChoiceReason(player: SquadPlayer, formacion: string, mode: 'starter' | 'bench') {
  if (mode === 'starter') {
    if (player.pos === 'DF') {
      return `el ${formacion} necesita sostener una plaza atras antes que abrir otro perfil ofensivo`;
    }
    if (player.pos === 'MC') {
      return `el ${formacion} prefiere meter un centrocampista extra antes que forzar otra pieza arriba o atras`;
    }
    if (player.pos === 'DL') {
      return `el ${formacion} compra una plaza ofensiva extra porque tu techo arriba compensa`;
    }
  }

  if (player.pos === 'DL') {
    return `el ${formacion} no compra un tercer punta hoy`;
  }
  if (player.pos === 'DF') {
    return `el ${formacion} no necesita una defensa mas larga hoy`;
  }
  if (player.pos === 'MC') {
    return `el ${formacion} no abre un quinto medio hoy`;
  }

  return `el ${formacion} no le hace hueco hoy`;
}

function capitalizeSentence(text: string) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function buildLineupArguments(
  result: AnalysisResult,
  squad: SquadPlayer[],
  strategy: AnalysisStrategy = 'equilibrado'
): PlayerDecision[] {
  const starters = (result.once || []).map((name) => findPlayer(squad, name)).filter(Boolean) as SquadPlayer[];
  const bench = (result.banquillo || []).map((name) => findPlayer(squad, name)).filter(Boolean) as SquadPlayer[];
  const confidence = result.resumen?.confianza_general || confidenceFromSquad(squad, result.once || [], strategy);

  return starters.map((player) => {
    const base = buildPlayerDecision(player, result, confidence, strategy);
    const comparator = preferredStarterComparator(player, bench, strategy);
    const profileReason = baseProfileReason(player);

    if (!comparator) {
      return {
        ...base,
        motivo: `${base.motivo} ${profileReason}.`,
      };
    }

    if (comparator.pos !== player.pos) {
      return {
        ...base,
        motivo: `${base.motivo} ${profileReason}. Entra porque ${structureChoiceReason(player, result.formacion, 'starter')}. ${capitalizeSentence(comparisonReason(player, comparator, strategy))} frente al primer corte ofensivo (${comparator.name}).`,
      };
    }

    return {
      ...base,
      motivo: `${base.motivo} ${profileReason}. Se queda dentro por delante de ${comparator.name} porque ${comparisonReason(player, comparator, strategy)}.${formationStructureReason(player, comparator, result.formacion)}`,
    };
  });
}

function buildBenchArguments(
  result: AnalysisResult,
  squad: SquadPlayer[],
  strategy: AnalysisStrategy = 'equilibrado'
): PlayerDecision[] {
  const starters = (result.once || []).map((name) => findPlayer(squad, name)).filter(Boolean) as SquadPlayer[];
  const bench = (result.banquillo || []).map((name) => findPlayer(squad, name)).filter(Boolean) as SquadPlayer[];
  const confidence = result.resumen?.confianza_general || confidenceFromSquad(squad, result.once || [], strategy);

  return bench.map((player) => {
    const base = buildPlayerDecision(player, result, confidence, strategy);
    const comparator = preferredBenchComparator(player, starters, strategy);
    const recentGap = comparator ? recentForm(comparator) - recentForm(player) : 0;
    const reliableGap = comparator ? reliableAverage(comparator) - reliableAverage(player) : 0;
    const profileReason = baseProfileReason(player);

    let decision = base.decision;
    if (decision === 'Banquillo util' && comparator) {
      if (comparator.pos !== player.pos) {
        decision = 'Banquillo por estructura';
      } else if (recentGap >= 1) {
        decision = 'Banquillo por pulso';
      } else if (reliableGap >= 0.8) {
        decision = 'Banquillo por suelo';
      } else {
        decision = 'Banquillo por corte fino';
      }
    }

    if (!comparator) {
      return { ...base, decision, motivo: `${base.motivo} ${profileReason}.` };
    }

    if (comparator.pos !== player.pos) {
      return {
        ...base,
        decision,
        motivo: `${base.motivo} ${profileReason}. Se cae hoy porque ${structureChoiceReason(player, result.formacion, 'bench')}. Tu pulso actual no compensa romper esa estructura: ${comparisonReason(comparator, player, strategy)} a favor de ${comparator.name}.`,
      };
    }

    return {
      ...base,
      decision,
      motivo: `${base.motivo} ${profileReason}. Se cae hoy por detras de ${comparator.name} porque ${comparisonReason(comparator, player, strategy)}.${formationStructureReason(comparator, player, result.formacion)}`,
    };
  });
}

function buildPlayerDecisions(
  result: AnalysisResult,
  squad: SquadPlayer[],
  strategy: AnalysisStrategy = 'equilibrado'
): PlayerDecision[] {
  const names = [result.capitan, result.vicecapitan, ...(result.once || []), ...(result.banquillo || [])].filter(
    Boolean
  );

  const uniquePlayers = [...new Set(names)]
    .map((name) => findPlayer(squad, name))
    .filter(Boolean) as SquadPlayer[];

  const interesting = uniquePlayers
    .filter(
      (player) =>
        player.flag === 'boost' ||
        player.flag === 'risk' ||
        player.flag === 'avoid' ||
        player.flag === 'return' ||
        Boolean(managedReturnProfile(player)?.likelyManagedReturn) ||
        player.name === result.capitan ||
        player.name === result.vicecapitan ||
        (player.fixture?.difficulty ?? 3) <= 2
    )
    .slice(0, 4);

  const pool = interesting.length > 0 ? interesting : uniquePlayers.slice(0, 4);
  const confidence = result.resumen?.confianza_general || confidenceFromSquad(squad, result.once || [], strategy);

  return pool.map((player) => buildPlayerDecision(player, result, confidence, strategy));
}

function normalizeActions(rawActions: unknown): AnalysisAction[] | null {
  if (!Array.isArray(rawActions)) {
    return null;
  }

  const valid = rawActions
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null;
      }

      const row = item as Record<string, unknown>;
      const titulo = typeof row.titulo === 'string' ? row.titulo.trim() : '';
      const detalle = typeof row.detalle === 'string' ? row.detalle.trim() : '';
      const impacto = typeof row.impacto === 'string' ? row.impacto.trim() : '';
      const tipo = typeof row.tipo === 'string' ? row.tipo.trim() : 'decision';
      const confianza = clamp(Number(row.confianza) || 0, 0, 100);
      const prioridad =
        row.prioridad === 'alta' || row.prioridad === 'media' || row.prioridad === 'baja'
          ? row.prioridad
          : actionPriorityFromConfidence(confianza);

      if (!titulo || !detalle) {
        return null;
      }

      return { tipo, titulo, detalle, impacto, confianza, prioridad };
    })
    .filter(Boolean) as AnalysisAction[];

  return valid.length ? valid.slice(0, 4) : null;
}

function normalizeRadar(rawRadar: unknown): AnalysisRadar[] | null {
  if (!Array.isArray(rawRadar)) {
    return null;
  }

  const valid = rawRadar
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null;
      }

      const row = item as Record<string, unknown>;
      const label = typeof row.label === 'string' ? row.label.trim() : '';
      const note = typeof row.note === 'string' ? row.note.trim() : '';
      const score = clamp(Number(row.score) || 0, 0, 100);

      if (!label || !note) {
        return null;
      }

      return { label, score, note };
    })
    .filter(Boolean) as AnalysisRadar[];

  return valid.length ? valid.slice(0, 4) : null;
}

function normalizePlayerDecisions(rawDecisions: unknown): PlayerDecision[] | null {
  if (!Array.isArray(rawDecisions)) {
    return null;
  }

  const valid = rawDecisions
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null;
      }

      const row = item as Record<string, unknown>;
      const nombre = typeof row.nombre === 'string' ? row.nombre.trim() : '';
      const decision = typeof row.decision === 'string' ? row.decision.trim() : '';
      const motivo = typeof row.motivo === 'string' ? row.motivo.trim() : '';
      const confianza = clamp(Number(row.confianza) || 0, 0, 100);

      if (!nombre || !decision || !motivo) {
        return null;
      }

      return { nombre, decision, motivo, confianza };
    })
    .filter(Boolean) as PlayerDecision[];

  return valid.length ? valid.slice(0, 4) : null;
}

function normalizeTransfers(rawTransfers: unknown): TransferItem[] {
  if (!Array.isArray(rawTransfers)) {
    return [];
  }

  return rawTransfers
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null;
      }

      const row = item as Record<string, unknown>;
      const vender = typeof row.vender === 'string' ? row.vender.trim() : '';
      const comprar = typeof row.comprar === 'string' ? row.comprar.trim() : '';
      const posicion = typeof row.posicion === 'string' ? row.posicion.trim() : '';
      const precio_estimado = typeof row.precio_estimado === 'string' ? row.precio_estimado.trim() : '';
      const razon = typeof row.razon === 'string' ? row.razon.trim() : '';

      if (!vender || !comprar || !razon) {
        return null;
      }

      return { vender, comprar, posicion, precio_estimado, razon };
    })
    .filter(Boolean)
    .slice(0, 3) as TransferItem[];
}

function uniqueKnownNames(value: unknown, squad: SquadPlayer[], limit: number, exclude: string[] = []) {
  const known = new Set(squad.map((player) => player.name));
  const blocked = new Set(exclude);
  const result: string[] = [];

  if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry !== 'string') {
        continue;
      }

      const name = entry.trim();
      if (!name || !known.has(name) || blocked.has(name) || result.includes(name)) {
        continue;
      }

      result.push(name);

      if (result.length >= limit) {
        break;
      }
    }
  }

  return result;
}

function finalizeAnalysis(raw: unknown, squad: SquadPlayer[], context: AnalysisContext): AnalysisResult {
  const strategy = resolveStrategy(context.strategy);
  const profile = getStrategyProfile(strategy);
  const fallback = buildFallbackLineup(squad, strategy);
  const fallbackOnce = fallback.oncePlayers.map((player) => player.name);
  const fallbackBench = fallback.benchPlayers.map((player) => player.name);
  const row = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const once = uniqueKnownNames(row.once, squad, 11);
  const finalOnce = [...once, ...fallbackOnce.filter((name) => !once.includes(name))].slice(0, 11);
  const bench = uniqueKnownNames(row.banquillo, squad, 4, finalOnce);
  const finalBench = [...bench, ...fallbackBench.filter((name) => !finalOnce.includes(name) && !bench.includes(name))].slice(0, 4);

  const captainCandidate =
    typeof row.capitan === 'string' && finalOnce.includes(row.capitan) ? row.capitan : fallback.captain;
  const viceCandidate =
    typeof row.vicecapitan === 'string' &&
    finalOnce.includes(row.vicecapitan) &&
    row.vicecapitan !== captainCandidate
      ? row.vicecapitan
      : fallback.vicecaptain !== captainCandidate
        ? fallback.vicecaptain
        : finalOnce.find((name) => name !== captainCandidate) || '';

  const starters = finalOnce.map((name) => findPlayer(squad, name)).filter(Boolean) as SquadPlayer[];
  const confidence = clamp(
    Number((row.resumen as Record<string, unknown> | undefined)?.confianza_general) ||
      confidenceFromSquad(squad, finalOnce, strategy),
    0,
    100
  );

  const reasoning =
    typeof row.razonamiento === 'string' && row.razonamiento
      ? row.razonamiento
      : `El sistema ha construido un once con enfoque ${profile.label.toLowerCase()} y lectura individual por jugador. ${fallback.formationReason} Pesa la media, el estado, la racha y el rival real de cada pieza en ${context.jornada || context.autoRound || 'la proxima jornada'}.`;

  const alerts = Array.isArray(row.alertas)
    ? row.alertas.filter((item): item is string => typeof item === 'string').slice(0, 6)
    : [];

  const base: AnalysisResult = {
    formacion: typeof row.formacion === 'string' && row.formacion ? row.formacion : fallback.formacion,
    once: finalOnce,
    capitan: captainCandidate,
    vicecapitan: viceCandidate,
    banquillo: finalBench,
    fichajes: normalizeTransfers(row.fichajes),
    razonamiento: reasoning,
    alertas: alerts,
    puntuacion_estimada: Number(row.puntuacion_estimada) || estimateProjectedPoints(starters, strategy),
    resumen: {
      titular:
        typeof (row.resumen as Record<string, unknown> | undefined)?.titular === 'string' &&
        (row.resumen as Record<string, unknown>).titular
          ? String((row.resumen as Record<string, unknown>).titular)
          : 'Que hacer hoy',
      plan:
        typeof (row.resumen as Record<string, unknown> | undefined)?.plan === 'string' &&
        (row.resumen as Record<string, unknown>).plan
          ? String((row.resumen as Record<string, unknown>).plan)
          : `Asegura el bloque titular con un sesgo ${profile.label.toLowerCase()}, deja fuera el riesgo innecesario y usa el fixture real de cada jugador para no regalar puntos. ${fallback.formationReason}`,
      confianza_general: confidence,
    },
  };

  base.acciones_hoy = normalizeActions(row.acciones_hoy) || buildActions(base, squad, strategy);
  base.radar = normalizeRadar(row.radar) || buildRadar(base, squad, strategy);
  base.decisiones_jugadores =
    normalizePlayerDecisions(row.decisiones_jugadores) || buildPlayerDecisions(base, squad, strategy);
  base.argumentos_once =
    normalizePlayerDecisions(row.argumentos_once) || buildLineupArguments(base, squad, strategy);
  base.argumentos_banquillo =
    normalizePlayerDecisions(row.argumentos_banquillo) || buildBenchArguments(base, squad, strategy);

  return base;
}

export async function analyzeSquad(squad: SquadPlayer[], context: AnalysisContext): Promise<AnalysisResult> {
  const strategy = resolveStrategy(context.strategy);
  const strategyProfile = getStrategyProfile(strategy);
  const fallback = buildFallbackLineup(squad, strategy);
  const onceNames = fallback.oncePlayers.map((player) => player.name);
  const starters = fallback.oncePlayers;
  const confidence = confidenceFromSquad(squad, onceNames, strategy);
  const jornadaLabel = context.jornada || context.autoRound || 'la proxima jornada';

  if (DEMO_MODE) {
    const toughPlayers = starters
      .filter((player) => (player.fixture?.difficulty ?? 3) >= 4)
      .map((player) => `${player.name} (${fixtureTag(player.fixture)})`);
    const riskAlerts = squad
      .filter((player) => player.status === 'injured' || player.status === 'suspended')
      .map((player) => `${player.name} queda fuera por baja confirmada.`);

    return finalizeAnalysis(
      {
        formacion: fallback.formacion,
        once: onceNames,
        capitan: fallback.captain,
        vicecapitan: fallback.vicecaptain,
        banquillo: fallback.benchPlayers.map((player) => player.name),
        fichajes: [
          {
            vender: fallback.benchPlayers[0]?.name || 'Suplente',
            comprar: 'Kubo',
            posicion: 'DL',
            precio_estimado: '12M',
            razon: 'Encaja como acelerador de techo para jornadas abiertas y mejora el perfil diferencial arriba.',
          },
          {
            vender: fallback.benchPlayers[1]?.name || 'Fondo de armario',
            comprar: 'Alex Baena',
            posicion: 'MC',
            precio_estimado: '9M',
            razon: 'Te sube suelo, continuidad y lectura de partido sin romper la estructura del once.',
          },
        ],
        razonamiento: `Modo demo. El once trabaja con enfoque ${strategyProfile.label.toLowerCase()}: ${strategyProfile.summary}. ${fallback.formationReason} ${fallback.captain} queda como referencia porque combina mejor techo, forma y cruce individual en ${jornadaLabel}.`,
        alertas: [
          'Modo demo activo. Conecta tu API key para obtener decisiones alimentadas por IA y explicaciones mas finas.',
          ...riskAlerts,
          ...(toughPlayers.length > 0 ? [`Partidos exigentes detectados: ${toughPlayers.slice(0, 3).join(', ')}.`] : []),
        ],
        puntuacion_estimada: estimateProjectedPoints(starters, strategy),
        resumen: {
          titular: 'Que hacer hoy',
          plan: `Asegura el bloque titular con modo ${strategyProfile.label.toLowerCase()}, usa a ${fallback.captain} como ventaja principal y deja que cada fixture pese jugador a jugador. ${fallback.formationReason}`,
          confianza_general: confidence,
        },
      },
      squad,
      context
    );
  }

  const flagDesc = (flag?: string) =>
    (
      {
        boost: 'en racha esta semana (priorizar)',
        avoid: 'duda o riesgo claro (banquillo o fuera salvo motivo fuerte)',
        risk: 'riesgo alto de rotacion o suplencia (vigilar hasta el cierre)',
        return: 'vuelve de lesion y puede dar valor si confirma minutos',
        normal: 'sin contexto especial',
      } as Record<string, string>
    )[flag || 'normal'] || 'sin contexto especial';

  const squadInfo = squad.map((player) => ({
    lectura_gratis: {
      confianza_salida: playerContextInfo(player).estimatedStartConfidence,
      minutos_estimados: `${playerContextInfo(player).estimatedMinutesMin}-${playerContextInfo(player).estimatedMinutesMax}`,
      presencia_temporada: `${Math.round(playerContextInfo(player).seasonShare * 100)}%`,
      apariciones_recientes: playerContextInfo(player).recentAppearances,
      blanco_reciente: playerContextInfo(player).recentBlankStreak,
      carga: playerContextInfo(player).workloadTier,
      partido_en_dias: playerContextInfo(player).daysToFixture,
      motivacion_equipo: playerContextInfo(player).teamMotivation,
      nota_objetivo_equipo: playerContextInfo(player).teamMotivationNote,
      proxima_carga_equipo: playerContextInfo(player).schedulePressure,
      nota_calendario_equipo: playerContextInfo(player).schedulePressureNote,
      siguiente_partido_equipo_en_dias: playerContextInfo(player).nextMatchGapDays,
      siguiente_competicion_equipo: playerContextInfo(player).nextMatchCompetition,
      senal_viva: player.live
        ? {
            flag: player.live.flag,
            confianza: player.live.confidence,
            fuentes: player.live.sourceCount,
            hace_minutos: player.live.freshnessMinutes,
            resumen: player.live.summary,
          }
        : null,
    },
    perfil_minutos: managedReturnProfile(player)?.likelyManagedReturn
      ? {
          tipo: 'vuelta_con_minutos_gestionados',
          apariciones_recientes: currentAppearanceStreak(player),
          media_reciente: Number(managedReturnProfile(player)?.recentAverage.toFixed(1) || 0),
        }
      : null,
    nombre: player.name,
    posicion: player.pos,
    precio_millones: `${(player.price / 1e6).toFixed(1)}M`,
    media_puntos: player.avgPts,
    puntos_totales: player.totalPts,
    partidos_jugados: player.gamesPlayed,
    estado: player.status,
    equipo: player.team,
    ultimas_5_jornadas: player.lastFive,
    contexto_usuario: flagDesc(player.flag),
    proximo_partido: player.fixture
      ? {
          jornada: player.fixture.round || jornadaLabel,
          rival: player.fixture.opponent,
          condicion: player.fixture.isHome ? 'casa' : 'fuera',
          dificultad: player.fixture.difficulty,
        }
      : null,
  }));

  const prompt = `Analiza esta plantilla de fantasy LaLiga y actua como un copiloto premium que no se limita a dar un once: debe decir que hacer hoy.

PLANTILLA:
${JSON.stringify(squadInfo, null, 2)}

CONTEXTO GLOBAL:
- Jornada detectada: ${jornadaLabel}
- Estrategia pedida: ${strategyProfile.label}. ${strategyProfile.prompt}
- Cada jugador puede tener su propio rival y su propia condicion casa/fuera en el campo "proximo_partido".
- La "lectura_gratis" ya te avisa si el equipo sigue peleando algo importante en liga y si trae otra carga cercana de calendario.
- Si falta fixture en algun jugador, no inventes datos; apoya tu decision en media, forma y riesgo.

REGLAS CLAVE:
1. Jugadores con estado "injured" o "suspended" no pueden entrar.
2. Jugadores con flag "boost" deben recibir un trato agresivo.
3. Jugadores con flag "risk" o "avoid" deben caer del once salvo motivo muy fuerte.
4. Un jugador que vuelve de lesion puede ser util si su calidad justifica el riesgo.
5. El resultado debe estar orientado a decisiones concretas, no a texto editorial.
6. El capitan dobla puntos: elige al mas diferencial de esta jornada.
7. Quiero 11 titulares exactos y 4 suplentes ordenados.
8. Usa el rival, la dificultad y casa/fuera de cada jugador; no trates a toda la plantilla como si tuviera el mismo partido.
9. Si dos jugadores tienen nivel parecido, prioriza el que llega con mejor cruce y menos riesgo.
10. Usa la "lectura_gratis" para medir continuidad, confianza de salida, ventana de minutos, carga, objetivo liguero, congestion de calendario y senales vivas antes de sentar o meter a alguien.
11. Penaliza jugadores con muy pocos partidos jugados o con ultimas 5 jornadas en cero si parecen suplentes estructurales.
12. Distingue entre "vuelve" y "vuelve con minutos gestionados": un jugador top recien recuperado puede ser util por techo, pero no lo vendas como fijo ni como capitan hasta ver continuidad real.
13. Si el equipo tiene otro partido importante muy cerca o sigue peleando algo grande en liga, dejalo reflejado en la explicacion del jugador cuando cambie la decision.
14. Elige la mejor formacion para esta plantilla. No asumas 4-3-3 si 3-4-3, 3-5-2, 4-4-2 o 4-5-1 maximizan mas puntos esperados.

Responde SOLO con JSON:
{
  "formacion": "3-4-3",
  "once": ["Nombre1","Nombre2","Nombre3","Nombre4","Nombre5","Nombre6","Nombre7","Nombre8","Nombre9","Nombre10","Nombre11"],
  "capitan": "Nombre",
  "vicecapitan": "Nombre",
  "banquillo": ["N1","N2","N3","N4"],
  "fichajes": [
    {"vender":"Nombre actual","comprar":"Jugador recomendado","posicion":"MC","precio_estimado":"5M","razon":"Explicacion concreta"},
    {"vender":"Nombre actual","comprar":"Jugador recomendado","posicion":"DL","precio_estimado":"8M","razon":"Explicacion concreta"}
  ],
  "razonamiento": "Explicacion de 3-4 frases sobre el plan de la jornada",
  "alertas": ["Alerta concreta sobre lesion, rotacion o contexto"],
  "puntuacion_estimada": 68,
  "resumen": {
    "titular": "Que hacer hoy",
    "plan": "Resumen ejecutivo con la idea principal de la jornada y el enfoque recomendado.",
    "confianza_general": 79
  },
  "acciones_hoy": [
    {
      "tipo": "alineacion",
      "titulo": "Accion concreta",
      "detalle": "Que deberia hacer el usuario exactamente",
      "impacto": "Impacto esperado en puntos o riesgo",
      "confianza": 82,
      "prioridad": "alta"
    }
  ],
  "radar": [
    {
      "label": "Confianza del once",
      "score": 81,
      "note": "Lectura breve y accionable"
    },
    {
      "label": "Pulso de calendario",
      "score": 73,
      "note": "Lectura breve y accionable"
    }
  ],
  "decisiones_jugadores": [
    {
      "nombre": "Jugador",
      "decision": "Titular fijo",
      "confianza": 84,
      "motivo": "Explicacion breve"
    }
  ]
}`;

  const text = await askClaude(prompt);
  const clean = text.replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(clean);
  return finalizeAnalysis(parsed, squad, context);
}

export async function generateNewsArticle(topic: string): Promise<Record<string, unknown>> {
  if (DEMO_MODE) {
    return {
      title: `[DEMO] ${topic}`,
      slug: topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60),
      excerpt: `Articulo demo sobre "${topic}". Conecta tu API key de Anthropic para contenido real generado con IA.`,
      body: `<h2>${topic}</h2>
<p><strong>Modo demo activo.</strong> Este articulo es un placeholder. Cuando configures tu API key de Anthropic, la IA generara articulos completos y utiles.</p>
<h2>Que veras en la version completa</h2>
<ul>
<li>Analisis detallado de jugadores y fichajes recomendados</li>
<li>Estadisticas actualizadas de la jornada</li>
<li>Consejos de capitan y plan de alineacion</li>
<li>Alertas de lesiones y rotaciones</li>
</ul>
<p>La IA utiliza Claude Sonnet para generar contenido unico y orientado a managers fantasy.</p>`,
      tags: ['biwenger', 'fantasy laliga', 'demo'],
      readTime: 2,
    };
  }

  const prompt = `Escribe un articulo de calidad sobre fantasy LaLiga / Biwenger sobre el tema: "${topic}"

El articulo debe:
- Tener titulo SEO atractivo (max 60 caracteres)
- Ser util para managers de Biwenger y Comunio
- Incluir consejos concretos y accionables
- Minimo 350 palabras
- Usar lenguaje natural, no robotico

Responde SOLO con JSON:
{
  "title": "Titulo SEO",
  "slug": "titulo-para-url",
  "excerpt": "Meta description de 150 chars max para SEO",
  "body": "<p>Contenido HTML completo con etiquetas p, h2, ul, li...</p>",
  "tags": ["biwenger","fantasy laliga","tag3"],
  "readTime": 3
}`;

  const text = await askClaude(prompt);
  const clean = text.replace(/```json|```/g, '').trim();
  return JSON.parse(clean);
}
