import React from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, AreaChart, Area, ReferenceLine, ReferenceDot } from 'recharts';
import type { SimulationResult, CrossoverPoint } from '../models/types';
import { formatMoney, formatCurrencyShort, timelineMonths, timelineLabel } from '../utils/helpers';
import { displayNames, scenarioColor } from '../config/constants';

interface ChartsProps {
  result: SimulationResult;
  timeUnit: 'year' | 'month';
}

interface ChartTooltip {
  active: boolean;
  label?: number | string;
  payload: readonly { name: string; value: number; color?: string }[];
}

const legendStyle = { maxHeight: 84, overflowY: 'auto', overflowWrap: 'anywhere' } as const;

export const Charts: React.FC<ChartsProps> = ({ result, timeUnit }) => {
  const { scenarios, metrics } = result;
  const names = displayNames(result.scenarioList);

  // Chart data tooltip
  const renderTooltip = ({ active, payload, label }: ChartTooltip) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-3 rounded shadow-lg text-sm">
          <p className="font-semibold text-gray-900 dark:text-white mb-2">
            {timelineLabel(Number(label), timeUnit)}
          </p>
          <div className="space-y-1">
            {payload.map((entry, index) => (
              <div key={index} className="flex items-center justify-between gap-4">
                <span style={{ color: entry.color }}>{entry.name}:</span>
                <span className="font-medium text-gray-900 dark:text-white">
                  {formatMoney(entry.value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    return null;
  };

  // Marker component for ReferenceDot
  const CrossoverMarker = ({ cx, cy, events, color, offset = 0 }: { cx?: number; cy?: number; events: CrossoverPoint[]; color: string; offset?: number }) => {
    if (cx === undefined || cy === undefined) return null;
    const adjustedY = cy + offset;
    
    return (
      <g style={{ cursor: 'pointer' }}>
        <title>{events.map(e => `Month ${Math.round(e.year * 12)}: ${names[e.winner]} overtakes ${names[e.loser]}`).join('\n')}</title>
        <circle cx={cx} cy={adjustedY} r={8} fill={color} fillOpacity={0.15} stroke={color} strokeWidth={2} />
        <text x={cx} y={adjustedY + 4} textAnchor="middle" fill={color} fontSize={12} fontWeight="bold">⇄</text>
      </g>
    );
  };

  // Prepare data
  const active = result.scenarioList.map(s => s.id).filter(id => scenarios[id]);
  if (!active.length) return null;
  const months = timelineMonths(result, timeUnit);
  const data = months.map(t => ({
    month: t,
    series: Object.fromEntries(active.map(id => [id, {
      netWorth: scenarios[id]?.netWorth[t] ?? null,
      sunk: scenarios[id]?.sunkCosts[t] ?? null,
    }])),
  }));
  const maxY = active.reduce((max, id) => Math.max(max, ...months.map(t => scenarios[id]?.netWorth[t] ?? -Infinity)), -Infinity);
  const axis = (
    <XAxis dataKey="month" type="number" domain={['dataMin', 'dataMax']} ticks={months}
      interval="preserveStartEnd" minTickGap={16} tickFormatter={t => timelineLabel(t, timeUnit)} />
  );

  const markers = new Map<number, CrossoverPoint[]>();
  for (const event of metrics.crossovers) {
    const month = Math.round(event.year * 12);
    if (!markers.has(month)) markers.set(month, []);
    markers.get(month)!.push(event);
  }

  return (
    <div className="space-y-8" key={active.join(':')}>
      {/* Net Worth Chart */}
      <div>
        <h4 className="text-base font-semibold mb-3 text-gray-900 dark:text-white">Net Worth Projection</h4>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 25 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
              {axis}
              <YAxis domain={['auto', 'auto']} tickFormatter={formatCurrencyShort} />
              <Tooltip content={renderTooltip} />
              <Legend itemSorter={null} wrapperStyle={legendStyle} />
              
              {/* Crossover markers */}
              {[...markers].map(([xValue, events], index, all) => {
                const color = scenarioColor(events[0].winner);
                const offset = index && xValue - all[index - 1][0] < 18 ? (index % 4) * 20 : 0;
                return (
                  <React.Fragment key={xValue}>
                    <ReferenceLine
                      x={xValue}
                      stroke={color}
                      strokeDasharray="4 4"
                      strokeOpacity={0.7}
                    />
                    <ReferenceDot
                      x={xValue}
                      y={maxY}
                      shape={(props) => <CrossoverMarker {...props} events={events} color={color} offset={offset} />}
                    />
                  </React.Fragment>
                );
              })}

              {active.map(id => (
                <Line key={id} type="linear" connectNulls={false} dataKey={`series.${id}.netWorth`} name={names[id]}
                  stroke={scenarioColor(id)} strokeWidth={2} dot={scenarios[id]?.netWorth.length === 1} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Sunk Costs Chart */}
      <div>
        <h4 className="text-base font-semibold mb-3 text-gray-900 dark:text-white">Sunk Costs Accumulation</h4>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
              {axis}
              <YAxis tickFormatter={formatCurrencyShort} />
              <Tooltip content={renderTooltip} />
              <Legend itemSorter={null} wrapperStyle={legendStyle} />
              {active.map(id => {
                const color = scenarioColor(id);
                return <Area key={id} type="linear" connectNulls={false} dataKey={`series.${id}.sunk`} name={`${names[id]} Sunk`}
                  stroke={color} fill={color} fillOpacity={0.1} dot={scenarios[id]?.sunkCosts.length === 1} />;
              })}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
