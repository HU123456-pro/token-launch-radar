// Token Launch Radar — the model (radar-2).
//
// One sealed DefiLlama snapshot in, one ranked board out. Every figure on the board is derived from
// the snapshot's own numbers; nothing is fetched, nothing is hand-picked, and no protocol name is
// ever special-cased: the same functions score every row.
//
// How implied value is built, per pre-token protocol:
//
//   1. Category multiple. Protocols that already trade give the market's own answer to "what is a
//      dollar of TVL worth here?": for each category, take the median market-cap/TVL ratio of its
//      tokenised protocols (ratios winsorised to [0.02, 2.5] so one outlier cannot carry a
//      category), then shrink it toward the global median by the comp count (K = shrink_k):
//          base_c = (n_c * median_c + K * global_median) / (n_c + K)
//      A category with no traded comps falls back to the global median outright.
//   2. Launch propensity. In a category where most protocols already have a token, a launch is the
//      norm; where almost none do, it is the exception. propensity_c is the tokenised share of the
//      category, and it scales value modestly: launch_c = 0.85 + 0.30 * propensity_c.
//   3. Chain breadth. A protocol live on more chains has more users to reward and more surface for
//      a points program: chain_mult = 1 + 0.02 * min(chains - 1, 4).
//   4. Growth. Seven-day TVL momentum, clamped so one wild week cannot dominate:
//          growth_mult = 1 + clamp(change_7d, -60, 120) / 100 * 0.5
//   5. Maturity. A protocol that has run longer with no token has had more time to build the thing
//      a token would reward: maturity_mult = 0.6 + min(age_days, 1095) / 1095 * 0.4, with an
//      unknown listing age read as 365 days.
//
//   effective_base = base_c * launch_c * chain_mult        (stored on the row, rounded to 4dp)
//   implied_value  = max(1, round(tvl_usd * effective_base * growth_mult * maturity_mult))
//
// The board covers the snapshot's whole watchlist (the floor, never a ceiling) and adds the
// strongest pre-token protocols below that floor as early rows. Protocols that already trade are
// set aside and shown with the market's own values, never mixed into the ranking.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One category's calibration, computed from the snapshot's traded protocols. */
export interface CategoryStats {
  /** The shrunk median market-cap/TVL multiple for the category. */
  multiple: number;
  /** How many traded protocols the multiple rests on. */
  comps: number;
  /** The tokenised share of the category: protocols with a token / all protocols in it. */
  propensity: number;
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  ratio_floor: number;
  ratio_cap: number;
  shrink_k: number;
  launch_base: number;
  launch_span: number;
  chain_step: number;
  chain_max_extra: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  ratio_floor: 0.02,
  ratio_cap: 2.5,
  shrink_k: 8,
  launch_base: 0.85,
  launch_span: 0.3,
  chain_step: 0.02,
  chain_max_extra: 4,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The bucket a protocol with no category is scored and displayed under. */
export const NO_CATEGORY = 'Uncategorised';

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's view of one row: the board row's figures plus the model's decomposition. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  base_multiple: number;
  category_multiple: number;
  launch_multiplier: number;
  chain_multiplier: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  comps: number;
  propensity: number;
  launch_score: number;
  risk_flags: string[];
  on_watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_multiple: number;
  categories: Record<string, CategoryStats>;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

export const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list, the list sorted in place by the caller's copy. */
function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const categoryOf = (p: SnapshotProtocol): string => p.category ?? NO_CATEGORY;

/**
 * The calibration the whole board rests on: per-category multiples and launch propensities, plus
 * the global median multiple, all from the snapshot's traded protocols alone.
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): { global: number; categories: Map<string, CategoryStats> } {
  const winsor = (r: number): number => Math.min(model.ratio_cap, Math.max(model.ratio_floor, r));
  const allRatios: number[] = [];
  const ratiosByCat = new Map<string, number[]>();
  const totals = new Map<string, number>();
  const tokenised = new Map<string, number>();
  for (const p of snapshot.protocols) {
    const cat = categoryOf(p);
    totals.set(cat, (totals.get(cat) ?? 0) + 1);
    if (!isPreToken(p)) tokenised.set(cat, (tokenised.get(cat) ?? 0) + 1);
    if (!isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const r = winsor(p.mcap_usd / p.tvl_usd);
      allRatios.push(r);
      const list = ratiosByCat.get(cat) ?? [];
      list.push(r);
      ratiosByCat.set(cat, list);
    }
  }
  allRatios.sort((a, b) => a - b);
  const global = allRatios.length > 0 ? median(allRatios) : 0.17;
  const categories = new Map<string, CategoryStats>();
  for (const [cat, total] of totals) {
    const ratios = (ratiosByCat.get(cat) ?? []).slice().sort((a, b) => a - b);
    const n = ratios.length;
    const multiple = n > 0 ? (n * median(ratios) + model.shrink_k * global) / (n + model.shrink_k) : global;
    categories.set(cat, {
      multiple,
      comps: n,
      propensity: total > 0 ? (tokenised.get(cat) ?? 0) / total : 0,
    });
  }
  return { global, categories };
}

/** The full decomposition of one protocol's score under `model` and a calibration. */
export interface Scored {
  implied: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
  effectiveBase: number;
  categoryMultiple: number;
  launchMult: number;
  chainMult: number;
  comps: number;
  propensity: number;
  launchScore: number;
}

/** Score one pre-token protocol. Pure: the same inputs always give the same outputs. */
export function scoreProtocol(
  p: SnapshotProtocol,
  asOf: string,
  calib: { global: number; categories: Map<string, CategoryStats> },
  model: ModelConstants = MODEL,
): Scored {
  const stats = calib.categories.get(categoryOf(p)) ?? { multiple: calib.global, comps: 0, propensity: 0 };
  const age = ageDays(asOf, p.listed_at);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(p.change_7d, 0)));
  const growthRaw = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityRaw = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const launchRaw = model.launch_base + model.launch_span * stats.propensity;
  const chainRaw = 1 + model.chain_step * Math.min(Math.max(p.chains.length - 1, 0), model.chain_max_extra);
  const effectiveRaw = stats.multiple * launchRaw * chainRaw;
  // The board's own fields carry the rounded multipliers, and the implied value is computed from
  // those rounded figures, so board.json alone reproduces every row's number exactly.
  const effectiveBase = round4(effectiveRaw);
  const growthMult = round4(growthRaw);
  const maturityMult = round4(maturityRaw);
  const implied = Math.max(1, Math.round(p.tvl_usd * effectiveBase * growthMult * maturityMult));
  // A display score for "how launch-shaped is this protocol", 0..100: the category's propensity
  // carries half, then scale, chain breadth and a proven age share the rest.
  const scalePart = Math.min(p.tvl_usd / 1_000_000_000, 1);
  const breadthPart = Math.min(Math.max(p.chains.length - 1, 0), 4) / 4;
  const agePart = Math.min(ageForModel, model.maturity_days) / model.maturity_days;
  const launchScore = Math.round(100 * (0.5 * stats.propensity + 0.2 * scalePart + 0.15 * breadthPart + 0.15 * agePart));
  return {
    implied,
    growthPct,
    growthMult,
    maturityMult,
    age,
    effectiveBase,
    categoryMultiple: stats.multiple,
    launchMult: launchRaw,
    chainMult: chainRaw,
    comps: stats.comps,
    propensity: stats.propensity,
    launchScore,
  };
}

/** Factual risk flags for one row, read straight off the protocol's own record. */
export function riskFlags(p: SnapshotProtocol, age: number | null): string[] {
  const flags: string[] = [];
  if (p.change_7d !== null && p.change_7d <= -25) flags.push('TVL falling fast: down 25% or more in seven days');
  if (p.change_7d !== null && p.change_7d >= 50) flags.push('TVL spiking: up 50% or more in seven days, momentum may not hold');
  if (age !== null && age < 120) flags.push('Young protocol: listed less than 120 days ago');
  if (age === null) flags.push('Listing age unknown: maturity read as 365 days');
  if (p.chains.length <= 1) flags.push('Single chain: no cross-chain user base yet');
  return flags;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const calib = calibrate(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it is ranked, whatever the model thinks of it.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a
  // replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, s: scoreProtocol(p, snapshot.as_of, calib, model) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map(({ p, s }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: s.effectiveBase,
      growth_pct: s.growthPct,
      growth_multiplier: s.growthMult,
      maturity_multiplier: s.maturityMult,
      age_days: s.age,
    },
    farm_steps: farmSteps(p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('basis')) return `Open a $${capital} basis position in ${name} on ${chain} and keep it funded.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('synthetic')) return `Mint $${capital} of the synthetic asset on ${name} and hold it in the wallet.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's own risk, as a step: the thing that can hurt this position, and the habit that guards it. */
function riskStepFor(p: SnapshotProtocol): FarmStep {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('dex') || c.includes('yield')) {
    return {
      text: `Watch the pool weekly for impermanent loss: if one asset runs away from the other, your share buys less of it back, so rebalance or exit rather than averaging in blindly.`,
      cost: 'no fee to check, gas only if you rebalance',
      time: '5 minutes a week',
    };
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      text: `Keep the position's health factor comfortably above the liquidation line and set a calendar check: a sharp market drop can liquidate collateral while you are not watching.`,
      cost: 'no fee to check',
      time: '5 minutes a week',
    };
  }
  if (c.includes('bridge')) {
    return {
      text: `Bridge in two transfers, a small test first: bridge contracts are a common exploit target, so never move the whole amount in one first transaction.`,
      cost: 'one extra small bridge fee',
      time: '10 extra minutes',
    };
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options') || c.includes('basis')) {
    return {
      text: `Size the position so a liquidation costs you the margin and nothing else, and check funding rates weekly: a crowded trade can bleed fees even when the price does not move.`,
      cost: 'no fee to check',
      time: '5 minutes a week',
    };
  }
  if (c.includes('staking') || c.includes('restak') || c.includes('stable')) {
    return {
      text: `Check the receipt asset's price against the asset it claims weekly: a depeg is the early warning that the position should be unwound while the exit is still liquid.`,
      cost: 'no fee to check',
      time: '5 minutes a week',
    };
  }
  return {
    text: `Re-check the protocol's own announcements and audit page monthly: a contract upgrade or a paused market changes what your position is, and the first sign is always on the protocol's own channels.`,
    cost: 'no fee to check',
    time: '10 minutes a month',
  };
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const steps: FarmStep[] = [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm ${p.name} with, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
  ];
  if (p.chains.length >= 2) {
    steps.push({
      text: `Repeat the core action on ${p.chains[1]!}, the protocol's second chain: multi-chain activity is the pattern points programs most often reward, and it proves the wallet is a real user, not a one-off.`,
      cost: `about $${capital >= 150 ? 8 : 4} of gas on the second chain`,
      time: '15 minutes',
    });
  } else {
    steps.push({
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote, so the wallet shows a history rather than a single visit.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    });
  }
  steps.push(
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot, and check the protocol's points or rewards page weekly for the balance it shows this wallet.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    riskStepFor(p),
    {
      text: `Keep a farm log with the wallet, the dates and every transaction hash, and claim any reward only from the link the protocol's own page publishes: never pay a fee to claim, and never sign a claim on a page you reached from a message.`,
      cost: 'nothing but the log',
      time: '5 minutes to log, 10 minutes to claim',
    },
  );
  return steps;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const calib = calibrate(snapshot, model);
  const watchlist = new Set(snapshot.watchlist);
  const index = bySlug(snapshot.protocols);
  const live = liveRows(snapshot);
  const rows: RadarRow[] = board.map((row) => {
    const p = index.get(row.slug)!;
    const s = scoreProtocol(p, snapshot.as_of, calib, model);
    return {
      rank: row.rank,
      slug: row.slug,
      name: row.name,
      category: row.category,
      chains: row.chains,
      tvl_usd: row.tvl_usd,
      change_7d: row.change_7d,
      mcap_usd: row.mcap_usd,
      listed_at: row.listed_at,
      age_days: row.age_days,
      implied_value_usd: row.implied_value_usd,
      base_multiple: row.model.base_multiple,
      category_multiple: round4(s.categoryMultiple),
      launch_multiplier: round4(s.launchMult),
      chain_multiplier: round4(s.chainMult),
      growth_multiplier: row.model.growth_multiplier,
      maturity_multiplier: row.model.maturity_multiplier,
      comps: s.comps,
      propensity: round4(s.propensity),
      launch_score: s.launchScore,
      risk_flags: riskFlags(p, s.age),
      on_watchlist: watchlist.has(row.slug),
      farm_steps: row.farm_steps,
    };
  });
  const categories: Record<string, CategoryStats> = {};
  for (const cat of [...calib.categories.keys()].sort()) {
    const st = calib.categories.get(cat)!;
    categories[cat] = { multiple: round4(st.multiple), comps: st.comps, propensity: round4(st.propensity) };
  }
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_multiple: round4(calib.global),
    categories,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.length - board.filter((r) => watchlist.has(r.slug)).length,
    live_size: live.length,
    rows,
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
