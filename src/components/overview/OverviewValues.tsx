import { House, KeyRound, TrendingUp, Trophy, type LucideIcon } from 'lucide-react';
import { formatWholeMoney as formatMoney } from '../../utils/helpers';
import { timelineGap } from '../../logic/timeline';
import { cents } from '../../logic/engine';
import { costAtStart } from '../../logic/comparison';
import { displayNames } from '../../config/constants';
import type { Scenario, ScenarioId, SimulationInput, SimulationResult } from '../../models/types';

function Chip({ color, children }: { color: string; children: string }) {
  return <span className="inline-flex items-center gap-1.5 text-xs text-muted">
    <i aria-hidden="true" className="size-2 shrink-0 rounded-xs" style={{ background: color }} />{children}
  </span>;
}

const housing = 'var(--finance-housing)';
const deposit = 'var(--finance-deposit)';
const investments = 'var(--finance-investments)';

function AssetCell({ icon: Icon, label, amount, color, share }: {
  icon: LucideIcon; label: string; amount: number; color: string; share?: number;
}) {
  const tint = share === undefined ? 0 : 5 + 17 * share;
  return <div className="flex flex-wrap items-center justify-between gap-x-1 rounded-md px-1.5 py-1 text-xs"
    style={{ background: `color-mix(in srgb, ${color} ${tint}%, transparent)` }}>
    <span className="inline-flex items-center gap-1.5">
      <Icon aria-hidden="true" size={14} style={{ color }} />{label}
    </span>
    <span className="font-medium">{formatMoney(amount)}</span>
  </div>;
}

export function NetWorthValue({ id, scenario, result }: { id: ScenarioId; scenario: Scenario; result?: SimulationResult }) {
  const value = result?.metrics.finalNetWorth[id];
  const series = result?.scenarios[id];
  if (value === undefined || !series || !result) return null;
  const month = result.horizonMonths;
  const asset = scenario.kind === 'rent' ? series.depositAsset[month] : series.equity[month];
  const portfolio = series.portfolioValue[month];
  if (![asset, portfolio].every(Number.isFinite)) return null;
  const assetName = scenario.kind === 'rent' ? 'Deposit' : 'Net sale proceeds';
  const color = scenario.kind === 'rent' ? deposit : housing;
  const leader = result.metrics.ranking[0];
  const highest = leader === undefined ? undefined : result.metrics.finalNetWorth[leader];
  const gap = highest === undefined ? undefined : Math.max(0, cents(highest) - cents(value)) / 100;
  const leaderName = leader === undefined ? undefined : displayNames(result.scenarioList)[leader];
  const compared = result.metrics.ranking.length > 1;
  const total = asset + portfolio;
  const showShare = cents(value) > 0 && asset >= 0 && portfolio >= 0 && total > 0;
  const parts = [
    { icon: scenario.kind === 'rent' ? KeyRound : House, label: assetName, amount: asset, color },
    { icon: TrendingUp, label: 'Investments', amount: portfolio, color: investments },
  ].sort((a, b) => b.amount - a.amount);
  const winner = compared && gap === 0;
  const award = result.metrics.comparison?.kind === 'tie' ? 'Joint highest' : 'Highest net worth';
  return <div className="@container">
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <strong className={`inline-flex items-center gap-1.5 text-xl font-semibold tracking-tight @max-[13rem]:text-lg ${winner ? 'text-accent' : 'text-ink'}`}>
        {formatMoney(value)}
        {winner && <Trophy size={18} role="img" aria-label={award} className="shrink-0"><title>{award}</title></Trophy>}
      </strong>
      {compared && gap !== undefined && gap > 0 && <span className="text-xs text-muted" title={`Behind ${leaderName}`}>
        <span aria-hidden="true">−</span>{timelineGap(gap, 'netWorth', false)}<span className="sr-only"> behind {leaderName}</span>
      </span>}
    </div>
    <div role="group" aria-label="Net worth breakdown" className="mt-1 grid gap-1 pl-3.5">
      {parts.map(part => <div key={part.label} className="relative before:absolute before:-left-2.5 before:-top-1 before:bottom-0 before:border-l before:border-muted/40 last:before:bottom-1/2 after:absolute after:-left-2.5 after:top-1/2 after:w-2 after:border-t after:border-muted/40">
        <AssetCell {...part} share={showShare ? part.amount / total : undefined} />
      </div>)}
    </div>
  </div>;
}

export function UpfrontValue({ id, result, input }: { id: ScenarioId; result?: SimulationResult; input: SimulationInput }) {
  if (!result) return <span className="text-muted">—</span>;
  const paid = costAtStart(result, id);
  const invested = result.scenarios[id]?.portfolioValue[0];
  if (paid === undefined) return <span className="text-muted">—</span>;
  const savings = input.user.initialSavings;
  const scale = Math.max(savings, paid);
  return <div>
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
      <strong className="text-sm font-semibold">{formatMoney(paid)}</strong>
      {invested !== undefined && <span className="text-xs text-muted">{formatMoney(invested)} invested</span>}
    </div>
    {invested !== undefined && scale > 0 && <div aria-hidden="true" className="mt-2 flex h-2 overflow-hidden rounded-sm bg-soft">
      <div style={{ width: `${paid / scale * 100}%`, background: housing }} />
      <div style={{ width: `${invested / scale * 100}%`, background: investments }} />
    </div>}
    {result.availability[id]?.status === 'insufficient' && <p className="mt-1 text-xs text-caution">Not enough savings</p>}
  </div>;
}

export function UpfrontLegend() {
  return <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1">
    <Chip color={housing}>Paid</Chip><Chip color={investments}>Invested</Chip>
  </div>;
}
