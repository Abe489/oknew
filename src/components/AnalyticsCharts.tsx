import React, { useMemo } from 'react';
import { Trade } from '../types';
import { Clock, Award } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell
} from 'recharts';

interface AnalyticsChartsProps {
  trades: Trade[];
}

export function AnalyticsCharts({ trades }: AnalyticsChartsProps) {
  // Sort trades by date (ascending) for cumulative calculations
  const sortedTrades = useMemo(() => {
    return [...trades].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [trades]);

  // 1. Cumulative Running P&L Data
  const cumulativeData = useMemo(() => {
    let runningPnL = 0;
    return sortedTrades.map((trade, index) => {
      runningPnL += trade.netPnL;
      return {
        tradeNumber: index + 1,
        date: new Date(trade.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        symbol: trade.symbol,
        netPnL: trade.netPnL,
        cumulativePnL: parseFloat(runningPnL.toFixed(2)),
      };
    });
  }, [sortedTrades]);

  // 2. Win / Loss Count Data
  const outcomeData = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let breakeven = 0;

    sortedTrades.forEach((t) => {
      if (t.netPnL > 0.01) wins++;
      else if (t.netPnL < -0.01) losses++;
      else breakeven++;
    });

    return [
      { name: 'Wins', value: wins, color: '#10b981' }, // emerald-500
      { name: 'Losses', value: losses, color: '#f43f5e' }, // rose-500
      { name: 'Breakeven', value: breakeven, color: '#64748b' } // slate-500
    ].filter(item => item.value > 0);
  }, [sortedTrades]);

  // 3. Strategy Analysis Data
  const strategyData = useMemo(() => {
    const map: Record<string, { strategy: string; netPnL: number; count: number; wins: number }> = {};

    // Standard pre-defined strategies/setups to show on the dashboard even with no data
    const defaultStrategies = [
      'Breakout',
      'Pullback',
      'Trend Following',
      'Support/Resistance',
      'VWAP Bounce',
      'Reversal',
      'Scalp',
      'ORB (Opening Range)',
      'MA Crossover',
      'Paper Log Import',
      'Order History Import'
    ];

    defaultStrategies.forEach((strat) => {
      map[strat] = { strategy: strat, netPnL: 0, count: 0, wins: 0 };
    });

    sortedTrades.forEach((t) => {
      const strat = t.strategy || 'Unspecified';
      if (!map[strat]) {
        map[strat] = { strategy: strat, netPnL: 0, count: 0, wins: 0 };
      }
      map[strat].netPnL += t.netPnL;
      map[strat].count += 1;
      if (t.netPnL > 0.01) {
        map[strat].wins += 1;
      }
    });

    return Object.values(map)
      .map((item) => ({
        ...item,
        netPnL: parseFloat(item.netPnL.toFixed(2)),
        winRate: item.count > 0 ? parseFloat(((item.wins / item.count) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => {
        // Active trades first, then sort by P&L descending
        if (a.count > 0 && b.count === 0) return -1;
        if (a.count === 0 && b.count > 0) return 1;
        return b.netPnL - a.netPnL;
      });
  }, [sortedTrades]);

  // 4. Hourly Performance & Win Rate Data
  const hourlyData = useMemo(() => {
    const hourStats = Array.from({ length: 24 }, (_, i) => {
      const ampm = i >= 12 ? 'PM' : 'AM';
      const displayHour = i % 12 === 0 ? 12 : i % 12;
      return {
        hour: i,
        formattedHour: `${displayHour} ${ampm}`,
        wins: 0,
        losses: 0,
        total: 0,
      };
    });

    sortedTrades.forEach((trade) => {
      if (!trade.date) return;
      try {
        const dateObj = new Date(trade.date);
        if (!isNaN(dateObj.getTime())) {
          const hour = dateObj.getHours();
          hourStats[hour].total += 1;
          if (trade.netPnL > 0.01) {
            hourStats[hour].wins += 1;
          } else if (trade.netPnL < -0.01) {
            hourStats[hour].losses += 1;
          }
        }
      } catch (e) {
        // Ignore invalid dates
      }
    });

    return hourStats
      .map((h) => ({
        ...h,
        winRate: h.total > 0 ? parseFloat(((h.wins / h.total) * 100).toFixed(1)) : 0,
      }));
  }, [sortedTrades]);

  const highestWinRateHour = useMemo(() => {
    const activeHours = hourlyData.filter((h) => h.total > 0);
    if (activeHours.length === 0) return null;
    return [...activeHours].sort((a, b) => {
      if (b.winRate !== a.winRate) {
        return b.winRate - a.winRate;
      }
      return b.total - a.total; // Tie-breaker: hour with more trades
    })[0];
  }, [hourlyData]);

  // Colors for charts
  const EMERALD = '#10b981';
  const ROSE = '#f43f5e';
  const BLUE = '#0ea5e9';
  const SLATE_BORDER = '#1e293b';
  const AXIS_TICK = '#64748b';

  if (trades.length === 0) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 shadow-2xl flex flex-col items-center justify-center text-center h-[320px]">
        <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-emerald-400 mb-4">
          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11 3.055A9.003 9.003 0 1020.945 13H11V3.055z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" />
          </svg>
        </div>
        <h4 className="text-xs uppercase tracking-widest text-slate-400 font-bold mb-1">No Trade Records Logged</h4>
        <p className="text-[11px] text-slate-500 font-mono max-w-xs">
          Analytics, growth curves, and strategy metrics will render once transactions are added to your ledger.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* 1. Cumulative Performance Curve (Line Chart) */}
      <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-2xl">
        <div className="flex flex-col mb-4 pb-2 border-b border-slate-800">
          <span className="text-xs uppercase tracking-widest text-slate-400 font-bold">Cumulative P&L Performance Curve</span>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5">Overall account balance trajectory across recorded trades</span>
        </div>
        <div className="h-[280px] w-full" id="chart-cumulative-pnl">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={cumulativeData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={SLATE_BORDER} />
              <XAxis 
                dataKey="tradeNumber" 
                tick={{ fill: AXIS_TICK, fontSize: 10, fontFamily: 'monospace' }}
                stroke={SLATE_BORDER}
                label={{ value: 'Trade #', position: 'insideBottom', offset: -5, fill: AXIS_TICK, fontSize: 10, fontFamily: 'monospace' }}
              />
              <YAxis 
                tick={{ fill: AXIS_TICK, fontSize: 10, fontFamily: 'monospace' }}
                stroke={SLATE_BORDER}
                tickFormatter={(value) => `$${value}`}
              />
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: '#020617', 
                  borderRadius: '6px', 
                  border: '1px solid #1e293b',
                  color: '#f1f5f9',
                  fontSize: '11px',
                  fontFamily: 'monospace'
                }}
                formatter={(value: any, name: string) => {
                  if (name === 'cumulativePnL') {
                    return [`$${value.toLocaleString()}`, 'Balance Growth'];
                  }
                  if (name === 'netPnL') {
                    return [`$${value.toLocaleString()}`, 'Trade Net P&L'];
                  }
                  return [value, name];
                }}
                labelFormatter={(label) => {
                  const trade = cumulativeData[Number(label) - 1];
                  return trade ? `Trade #${trade.tradeNumber} (${trade.symbol}) on ${trade.date}` : `Trade #${label}`;
                }}
              />
              <Line 
                name="cumulativePnL"
                type="monotone" 
                dataKey="cumulativePnL" 
                stroke={cumulativeData[cumulativeData.length - 1]?.cumulativePnL >= 0 ? EMERALD : ROSE} 
                strokeWidth={2} 
                dot={{ r: 3, strokeWidth: 1, fill: '#0f172a' }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. Outcome Distribution (Pie Chart) */}
      <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-2xl flex flex-col justify-between">
        <div className="flex flex-col mb-2 pb-2 border-b border-slate-800">
          <span className="text-xs uppercase tracking-widest text-slate-400 font-bold">Trade Outcome Split</span>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5">Distribution of profit and loss events</span>
        </div>
        <div className="h-[180px] w-full flex justify-center items-center relative" id="chart-outcome-pie">
          {outcomeData.length === 0 ? (
            <span className="text-xs text-slate-500 font-mono">No outcomes logged</span>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={outcomeData}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={70}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {outcomeData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ 
                    backgroundColor: '#020617', 
                    borderRadius: '6px', 
                    border: '1px solid #1e293b',
                    color: '#f1f5f9',
                    fontSize: '11px',
                    fontFamily: 'monospace'
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
          {/* Centered Total Trades Count inside Donut */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none mt-1">
            <span className="text-xl font-bold font-mono text-slate-100">
              {trades.length}
            </span>
            <span className="text-[8px] uppercase tracking-widest font-bold text-slate-500">
              Total Pos
            </span>
          </div>
        </div>
        
        {/* Customized Legend */}
        <div className="flex justify-around border-t border-slate-800 pt-3 mt-1 font-mono">
          {outcomeData.map((item, idx) => (
            <div key={idx} className="flex flex-col items-center">
              <span className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ backgroundColor: item.color }} />
                {item.name}
              </span>
              <span className="text-xs font-bold text-slate-300 mt-0.5">
                {item.value} <span className="text-[9px] text-slate-500">({((item.value / trades.length) * 100).toFixed(0)}%)</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Strategy Profitability (Bar Chart) */}
      <div className="lg:col-span-12 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-2xl">
        <div className="flex flex-col mb-4 pb-2 border-b border-slate-800">
          <span className="text-xs uppercase tracking-widest text-slate-400 font-bold">Net Profit/Loss by Setup / Strategy ($)</span>
          <span className="text-[10px] text-slate-500 font-mono mt-0.5">Discover which setups are yielding the highest financial returns</span>
        </div>
        <div className="h-[270px] w-full" id="chart-strategy-pnl">
          {strategyData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-500 text-xs font-mono">No strategy logs available.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={strategyData} margin={{ top: 10, right: 10, left: -10, bottom: 25 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={SLATE_BORDER} />
                <XAxis 
                  dataKey="strategy" 
                  tick={{ fill: AXIS_TICK, fontSize: 9, fontFamily: 'monospace' }}
                  stroke={SLATE_BORDER}
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                  height={60}
                />
                <YAxis 
                  tick={{ fill: AXIS_TICK, fontSize: 10, fontFamily: 'monospace' }}
                  stroke={SLATE_BORDER}
                  tickFormatter={(value) => `$${value}`}
                />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: '#020617', 
                    borderRadius: '6px', 
                    border: '1px solid #1e293b',
                    color: '#f1f5f9',
                    fontSize: '11px',
                    fontFamily: 'monospace'
                  }}
                  formatter={(value: any, name: string, item: any) => {
                    const entry = item?.payload;
                    if (entry && entry.count === 0) {
                      if (name === 'netPnL') return ['$0.00', 'Total Net P&L (0 Trades)'];
                      if (name === 'winRate') return ['—', 'Win Rate (No Trades)'];
                    }
                    if (name === 'netPnL') return [`$${value.toLocaleString()}`, 'Total Net P&L'];
                    if (name === 'winRate') return [`${value}%`, 'Win Rate'];
                    return [value, name];
                  }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: '10px', fontFamily: 'monospace', textTransform: 'uppercase' }} />
                <Bar name="netPnL" dataKey="netPnL" radius={[4, 4, 0, 0]}>
                  {strategyData.map((entry, index) => {
                    if (entry.count === 0) {
                      return <Cell key={`cell-${index}`} fill="#334155" opacity={0.3} />;
                    }
                    return (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={entry.netPnL >= 0 ? EMERALD : ROSE} 
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4 mt-3 text-[10px] font-mono text-slate-500 border-t border-slate-800/40 pt-2">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded bg-emerald-500" />
            Profitable Setup
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded bg-rose-500" />
            Unprofitable Setup
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded bg-slate-700 opacity-40" />
            No Traded Activity (0 Trades)
          </span>
        </div>
      </div>

      {/* 4. Hourly Win Rate Distribution & Peak Performance (Bar Chart & Analytics) */}
      <div className="lg:col-span-12 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-2xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between pb-3 mb-4 border-b border-slate-800 gap-3">
          <div className="flex flex-col">
            <span className="text-xs uppercase tracking-widest text-slate-400 font-bold flex items-center gap-1.5">
              <Clock size={14} className="text-emerald-500" />
              Hourly Win Rate Performance Distribution
            </span>
            <span className="text-[10px] text-slate-500 font-mono mt-0.5">
              Combined weekly and historical trends categorized by the hour of execution (Local Time)
            </span>
          </div>

          {highestWinRateHour && (
            <div className="flex items-center gap-2.5 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-lg">
              <Award size={16} className="text-emerald-400" />
              <div className="flex flex-col">
                <span className="text-[9px] uppercase tracking-wider text-emerald-500 font-bold">Peak Trading Hour</span>
                <span className="text-xs font-mono font-bold text-slate-200">
                  {highestWinRateHour.formattedHour} ({highestWinRateHour.winRate}% Win Rate)
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {/* Left panel: Hourly Insights */}
          <div className="md:col-span-1 flex flex-col gap-4">
            <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-3.5 flex flex-col justify-between h-full min-h-[160px]">
              <div>
                <span className="text-[9px] uppercase tracking-wider text-slate-500 font-bold font-mono">Statistical Insight</span>
                <h5 className="text-xs text-slate-300 font-semibold mt-1">Trading Hour Edge</h5>
                <p className="text-[10px] text-slate-500 mt-1.5 leading-relaxed font-mono">
                  Different market sessions have distinct volatility and liquidity profiles. Use this distribution to focus capital deployment on your most profitable hours.
                </p>
              </div>
              
              {highestWinRateHour && (
                <div className="border-t border-slate-800/80 pt-2.5 mt-3">
                  <span className="text-[8px] uppercase tracking-wider text-slate-500 font-bold font-mono">Current Peak</span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="text-lg font-bold text-emerald-400">{highestWinRateHour.formattedHour}</span>
                    <span className="text-xs text-slate-400 font-mono">({highestWinRateHour.wins}/{highestWinRateHour.total} Wins)</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right panel: Bar Chart */}
          <div className="md:col-span-3">
            <div className="h-[220px] w-full" id="chart-hourly-winrate">
              {sortedTrades.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-500 text-xs font-mono">No chronological hour data available.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyData} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={SLATE_BORDER} />
                    <XAxis 
                      dataKey="formattedHour" 
                      tick={{ fill: AXIS_TICK, fontSize: 10, fontFamily: 'monospace' }}
                      stroke={SLATE_BORDER}
                    />
                    <YAxis 
                      domain={[0, 100]}
                      tick={{ fill: AXIS_TICK, fontSize: 10, fontFamily: 'monospace' }}
                      stroke={SLATE_BORDER}
                      tickFormatter={(value) => `${value}%`}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: '#020617', 
                        borderRadius: '6px', 
                        border: '1px solid #1e293b',
                        color: '#f1f5f9',
                        fontSize: '11px',
                        fontFamily: 'monospace'
                      }}
                      formatter={(value: any, name: string, item: any) => {
                        const entry = item?.payload;
                        if (entry && entry.total === 0) {
                          if (name === 'winRate') return ['—', 'Win Rate (No Trades)'];
                          if (name === 'total') return [0, 'Total Positions'];
                          if (name === 'wins') return [0, 'Wins'];
                        }
                        if (name === 'winRate') return [`${value}%`, 'Win Rate'];
                        if (name === 'total') return [value, 'Total Positions'];
                        if (name === 'wins') return [value, 'Wins'];
                        return [value, name];
                      }}
                    />
                    <Bar name="winRate" dataKey="winRate" radius={[4, 4, 0, 0]}>
                      {hourlyData.map((entry, index) => {
                        if (entry.total === 0) {
                          return <Cell key={`cell-${index}`} fill="#1e293b" opacity={0.4} />;
                        }
                        let color = '#10b981'; // Emerald for high win rate
                        if (entry.winRate < 40) {
                          color = '#f43f5e'; // Rose for low win rate
                        } else if (entry.winRate < 60) {
                          color = '#f59e0b'; // Amber for moderate win rate
                        }
                        return <Cell key={`cell-${index}`} fill={color} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
            
            {/* Legend info */}
            <div className="flex flex-wrap justify-center gap-4 mt-2 text-[10px] font-mono text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded bg-emerald-500" />
                Strong Edge (≥ 60% win rate)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded bg-amber-500" />
                Neutral (40% - 59% win rate)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded bg-rose-500" />
                Low Win Rate (&lt; 40% win rate)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded bg-slate-800 opacity-40" />
                No Trade Activity (0 Trades)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
