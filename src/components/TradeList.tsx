import React, { useState, useMemo } from 'react';
import { Trade } from '../types';
import { 
  Search, 
  ArrowUpDown, 
  Edit3, 
  Trash2, 
  ChevronDown, 
  ChevronUp, 
  TrendingUp, 
  TrendingDown, 
  Calendar, 
  BookOpen,
  Filter,
  RefreshCw,
  SlidersHorizontal
} from 'lucide-react';

interface TradeListProps {
  trades: Trade[];
  onEditTrade: (trade: Trade) => void;
  onDeleteTrade: (id: string) => void;
}

type SortField = 'date' | 'symbol' | 'netPnL' | 'pnlPercentage' | 'quantity';
type SortOrder = 'asc' | 'desc';

export function TradeList({ trades, onEditTrade, onDeleteTrade }: TradeListProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'ALL' | 'LONG' | 'SHORT'>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | 'WINS' | 'LOSSES' | 'BREAKEVEN'>('ALL');
  const [strategyFilter, setStrategyFilter] = useState<string>('ALL');
  
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [expandedTradeId, setExpandedTradeId] = useState<string | null>(null);

  // Collect unique strategies from current trades list
  const availableStrategies = useMemo(() => {
    const list = trades.map((t) => t.strategy).filter(Boolean);
    return ['ALL', ...Array.from(new Set(list))];
  }, [trades]);

  // Handle toggle expansion
  const toggleExpand = (id: string) => {
    setExpandedTradeId(prev => prev === id ? null : id);
  };

  // Change sort field or toggle order
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  // Filter & Sort Trades
  const processedTrades = useMemo(() => {
    return trades
      .filter((trade) => {
        const matchesSearch = trade.symbol.toLowerCase().includes(searchTerm.toLowerCase().trim());
        const matchesDirection = directionFilter === 'ALL' || trade.direction === directionFilter;
        
        let matchesOutcome = true;
        if (outcomeFilter === 'WINS') matchesOutcome = trade.netPnL > 0.01;
        else if (outcomeFilter === 'LOSSES') matchesOutcome = trade.netPnL < -0.01;
        else if (outcomeFilter === 'BREAKEVEN') matchesOutcome = Math.abs(trade.netPnL) <= 0.01;

        const matchesStrategy = strategyFilter === 'ALL' || trade.strategy === strategyFilter;

        return matchesSearch && matchesDirection && matchesOutcome && matchesStrategy;
      })
      .sort((a, b) => {
        let valueA: any = a[sortField];
        let valueB: any = b[sortField];

        // Custom comparisons for specific fields
        if (sortField === 'date') {
          valueA = new Date(a.date).getTime();
          valueB = new Date(b.date).getTime();
        }

        if (typeof valueA === 'string') {
          return sortOrder === 'asc' 
            ? valueA.localeCompare(valueB) 
            : valueB.localeCompare(valueA);
        }

        return sortOrder === 'asc' 
          ? (valueA as number) - (valueB as number) 
          : (valueB as number) - (valueA as number);
      });
  }, [trades, searchTerm, directionFilter, outcomeFilter, strategyFilter, sortField, sortOrder]);

  const clearFilters = () => {
    setSearchTerm('');
    setDirectionFilter('ALL');
    setOutcomeFilter('ALL');
    setStrategyFilter('ALL');
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden">
      {/* Header and Filter Bar */}
      <div className="p-5 border-b border-slate-800/80">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="text-sm uppercase tracking-widest text-slate-400 font-bold flex items-center gap-2">
              <BookOpen size={16} className="text-emerald-500" />
              Trade Log & Transaction History
            </h3>
            <p className="text-[11px] text-slate-500 font-mono mt-0.5">
              Showing {processedTrades.length} of {trades.length} recorded positions
            </p>
          </div>

          {/* Quick Search */}
          <div className="relative w-full md:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
            <input
              type="text"
              placeholder="Search symbol..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm bg-slate-950 border border-slate-800 rounded-md text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-mono transition-all uppercase"
              id="input-search-symbol"
            />
          </div>
        </div>

        {/* Filters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-800/50">
          {/* Direction Filter */}
          <div>
            <label className="block text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Direction</label>
            <select
              value={directionFilter}
              onChange={(e) => setDirectionFilter(e.target.value as any)}
              className="w-full px-3 py-2 text-xs font-bold rounded-md border border-slate-800 bg-slate-950 text-slate-400 focus:outline-none focus:border-emerald-500"
              id="filter-direction"
            >
              <option value="ALL">All Directions</option>
              <option value="LONG">Long Positions</option>
              <option value="SHORT">Short Positions</option>
            </select>
          </div>

          {/* Outcome Filter */}
          <div>
            <label className="block text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Outcome</label>
            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as any)}
              className="w-full px-3 py-2 text-xs font-bold rounded-md border border-slate-800 bg-slate-950 text-slate-400 focus:outline-none focus:border-emerald-500"
              id="filter-outcome"
            >
              <option value="ALL">All Outcomes</option>
              <option value="WINS">Wins Only</option>
              <option value="LOSSES">Losses Only</option>
              <option value="BREAKEVEN">Breakeven Only</option>
            </select>
          </div>

          {/* Strategy Filter */}
          <div>
            <label className="block text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Strategy / Setup</label>
            <div className="flex gap-2">
              <select
                value={strategyFilter}
                onChange={(e) => setStrategyFilter(e.target.value)}
                className="flex-1 px-3 py-2 text-xs font-bold rounded-md border border-slate-800 bg-slate-950 text-slate-400 focus:outline-none focus:border-emerald-500"
                id="filter-strategy"
              >
                {availableStrategies.map((strat) => (
                  <option key={strat} value={strat}>
                    {strat === 'ALL' ? 'All Strategies' : strat}
                  </option>
                ))}
              </select>

              {(searchTerm || directionFilter !== 'ALL' || outcomeFilter !== 'ALL' || strategyFilter !== 'ALL') && (
                <button
                  onClick={clearFilters}
                  className="px-2.5 py-2 rounded bg-slate-950 hover:bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
                  title="Clear filters"
                  id="btn-clear-filters"
                >
                  <RefreshCw size={12} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Trade Listing */}
      {processedTrades.length === 0 ? (
        <div className="p-12 text-center flex flex-col items-center justify-center bg-slate-900">
          <SlidersHorizontal size={28} className="text-slate-700 mb-3" />
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">No matching records found</p>
          <p className="text-[11px] text-slate-500 font-mono max-w-xs mt-1">
            Adjust your search terms or filters to reveal trade entries.
          </p>
          {(searchTerm || directionFilter !== 'ALL' || outcomeFilter !== 'ALL' || strategyFilter !== 'ALL') && (
            <button
              onClick={clearFilters}
              className="mt-4 px-3 py-1.5 text-xs font-bold text-white bg-slate-950 border border-slate-800 hover:border-slate-700 rounded transition-all cursor-pointer"
              id="btn-no-trades-clear"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          {/* Desktop Table View */}
          <table className="w-full text-left border-collapse hidden md:table text-slate-300" id="table-trades">
            <thead>
              <tr className="bg-slate-950 border-b border-slate-800 text-[10px] font-bold text-slate-500 uppercase tracking-widest select-none">
                <th className="py-3 pl-6 pr-3">
                  <button onClick={() => handleSort('date')} className="flex items-center gap-1 hover:text-white transition-all cursor-pointer">
                    Date & Time <ArrowUpDown size={10} />
                  </button>
                </th>
                <th className="py-3 px-3">
                  <button onClick={() => handleSort('symbol')} className="flex items-center gap-1 hover:text-white transition-all cursor-pointer">
                    Symbol <ArrowUpDown size={10} />
                  </button>
                </th>
                <th className="py-3 px-3">Direction</th>
                <th className="py-3 px-3 text-right">Entry / Exit</th>
                <th className="py-3 px-3 text-right">
                  <button onClick={() => handleSort('quantity')} className="flex items-center gap-1 justify-end ml-auto hover:text-white transition-all cursor-pointer">
                    Quantity <ArrowUpDown size={10} />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">Setup</th>
                <th className="py-3 px-3 text-right">
                  <button onClick={() => handleSort('netPnL')} className="flex items-center gap-1 justify-end ml-auto hover:text-white transition-all cursor-pointer">
                    Net P&L ($) <ArrowUpDown size={10} />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button onClick={() => handleSort('pnlPercentage')} className="flex items-center gap-1 justify-end ml-auto hover:text-white transition-all cursor-pointer">
                    % Return <ArrowUpDown size={10} />
                  </button>
                </th>
                <th className="py-3 pl-3 pr-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {processedTrades.map((trade) => {
                const isExpanded = expandedTradeId === trade.id;
                const isWin = trade.netPnL > 0.01;
                const isLoss = trade.netPnL < -0.01;

                const formattedDate = new Date(trade.date).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric'
                });
                const formattedTime = new Date(trade.date).toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit'
                });

                return (
                  <React.Fragment key={trade.id}>
                    {/* Main Row */}
                    <tr 
                      onClick={() => trade.id && toggleExpand(trade.id)}
                      className={`hover:bg-slate-950/50 cursor-pointer transition-colors ${
                        isExpanded ? 'bg-slate-950/30' : ''
                      }`}
                    >
                      {/* Date */}
                      <td className="py-3.5 pl-6 pr-3 font-medium">
                        <div className="flex flex-col">
                          <span className="text-xs text-slate-300 font-sans">{formattedDate}</span>
                          <span className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Calendar size={10} />
                            {formattedTime}
                          </span>
                        </div>
                      </td>

                      {/* Symbol */}
                      <td className="py-3.5 px-3">
                        <span className="text-xs font-bold text-slate-100 uppercase">
                          {trade.symbol}
                        </span>
                      </td>

                      {/* Direction */}
                      <td className="py-3.5 px-3">
                        <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border ${
                          trade.direction === 'LONG'
                            ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                            : 'text-rose-400 bg-rose-500/10 border-rose-500/20'
                        }`}>
                          {trade.direction}
                        </span>
                      </td>

                      {/* Entry / Exit */}
                      <td className="py-3.5 px-3 text-right">
                        <div className="flex flex-col items-end">
                          <span className="text-[10px] text-slate-500">In: ${trade.entryPrice.toFixed(2)}</span>
                          <span className="text-[11px] text-slate-300 font-bold mt-0.5">Out: ${trade.exitPrice.toFixed(2)}</span>
                        </div>
                      </td>

                      {/* Quantity */}
                      <td className="py-3.5 px-3 text-right text-xs font-semibold text-slate-300">
                        {trade.quantity.toLocaleString()}
                      </td>

                      {/* Setup/Strategy */}
                      <td className="py-3.5 px-3 text-right font-sans">
                        <span className="text-[10px] font-bold uppercase tracking-wide bg-slate-950 border border-slate-800 text-slate-400 px-2 py-0.5 rounded">
                          {trade.strategy}
                        </span>
                      </td>

                      {/* Net PnL */}
                      <td className={`py-3.5 px-3 text-right text-xs font-bold ${
                        isWin ? 'text-emerald-400' : isLoss ? 'text-rose-400' : 'text-slate-400'
                      }`}>
                        {isWin ? '+' : ''}${trade.netPnL.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>

                      {/* PnL % */}
                      <td className="py-3.5 px-3 text-right">
                        <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border ${
                          isWin 
                            ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' 
                            : isLoss 
                              ? 'text-rose-400 bg-rose-500/10 border-rose-500/20' 
                              : 'text-slate-400 bg-slate-850 border-slate-800'
                        }`}>
                          {isWin ? '+' : ''}{trade.pnlPercentage.toFixed(2)}%
                        </span>
                      </td>

                      {/* Action Buttons */}
                      <td className="py-3.5 pl-3 pr-6 text-right">
                        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => onEditTrade(trade)}
                            className="p-1 rounded bg-slate-950 border border-slate-800 text-slate-400 hover:text-white transition-all cursor-pointer"
                            title="Edit trade record"
                            id={`btn-edit-${trade.id}`}
                          >
                            <Edit3 size={11} />
                          </button>
                          <button
                            onClick={() => trade.id && onDeleteTrade(trade.id)}
                            className="p-1 rounded bg-slate-950 border border-slate-800 text-slate-400 hover:text-rose-400 transition-all cursor-pointer"
                            title="Delete trade record"
                            id={`btn-delete-${trade.id}`}
                          >
                            <Trash2 size={11} />
                          </button>
                          <span className="text-slate-600 pl-1">
                            {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </span>
                        </div>
                      </td>
                    </tr>

                    {/* Expandable Trade Details & Notes Row */}
                    {isExpanded && (
                      <tr className="bg-slate-950/40">
                        <td colSpan={9} className="py-4 pl-6 pr-6 border-b border-slate-800/60">
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                            <div className="md:col-span-8 space-y-1">
                              <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Trade Setup Reflection & Notes</h4>
                              <p className="text-xs text-slate-300 font-sans italic">
                                {trade.notes ? `"${trade.notes}"` : 'No notes entered for this trade. Track thoughts to reinforce your edge.'}
                              </p>
                            </div>
                            <div className="md:col-span-4 grid grid-cols-2 gap-4 border-l border-slate-800 pl-4">
                              <div>
                                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Gross Value</span>
                                <p className="text-xs font-bold text-slate-300 mt-0.5">
                                  ${(trade.direction === 'LONG' 
                                    ? (trade.exitPrice * trade.quantity) 
                                    : (trade.entryPrice * trade.quantity)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                </p>
                              </div>
                              <div>
                                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Fees Deducted</span>
                                <p className="text-xs font-bold text-rose-400/90 mt-0.5">
                                  -${trade.fees.toFixed(2)}
                                </p>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>

          {/* Mobile Cards View */}
          <div className="md:hidden divide-y divide-slate-800" id="cards-trades-mobile">
            {processedTrades.map((trade) => {
              const isExpanded = expandedTradeId === trade.id;
              const isWin = trade.netPnL > 0.01;
              const isLoss = trade.netPnL < -0.01;

              const formattedDate = new Date(trade.date).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric'
              });

              return (
                <div 
                  key={trade.id} 
                  className={`p-4 hover:bg-slate-950/20 cursor-pointer ${
                    isExpanded ? 'bg-slate-950/30' : ''
                  }`}
                  onClick={() => trade.id && toggleExpand(trade.id)}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold font-mono text-slate-100 uppercase">
                        {trade.symbol}
                      </span>
                      <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded border ${
                        trade.direction === 'LONG'
                          ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                          : 'text-rose-400 bg-rose-500/10 border-rose-500/20'
                      }`}>
                        {trade.direction}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">
                      {formattedDate}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 py-1 text-xs font-mono">
                    <div>
                      <span className="text-[9px] text-slate-500 block uppercase">In/Out</span>
                      <span className="font-semibold text-slate-300">
                        ${trade.entryPrice} / ${trade.exitPrice}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] text-slate-500 block uppercase">Qty</span>
                      <span className="font-semibold text-slate-300">
                        {trade.quantity}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[9px] text-slate-500 block uppercase">Net P&L</span>
                      <span className={`font-bold ${
                        isWin ? 'text-emerald-400' : isLoss ? 'text-rose-400' : 'text-slate-400'
                      }`}>
                        {isWin ? '+' : ''}${trade.netPnL.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Actions & Expand Toggle */}
                  <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-800" onClick={(e) => e.stopPropagation()}>
                    <span className="text-[10px] font-bold uppercase tracking-wide bg-slate-950 border border-slate-800 text-slate-400 px-2 py-0.5 rounded font-sans">
                      {trade.strategy}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onEditTrade(trade)}
                        className="text-[10px] font-bold text-slate-300 bg-slate-950 hover:bg-slate-900 border border-slate-800 px-2 py-0.5 rounded cursor-pointer"
                        id={`btn-edit-mobile-${trade.id}`}
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => trade.id && onDeleteTrade(trade.id)}
                        className="text-[10px] font-bold text-rose-400 bg-slate-950 hover:bg-slate-900 border border-slate-800 px-2 py-0.5 rounded cursor-pointer"
                        id={`btn-delete-mobile-${trade.id}`}
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 p-3 bg-slate-950 border border-slate-850 rounded space-y-1.5 text-xs">
                      <p className="text-[9px] uppercase font-bold text-slate-500 tracking-wider">Lessons / Notes</p>
                      <p className="text-slate-300 italic font-sans">
                        {trade.notes || 'No notes written.'}
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-900 font-mono text-[11px]">
                        <div>
                          <span className="text-[9px] text-slate-500 uppercase">Total Fees:</span>
                          <span className="block text-slate-300">${trade.fees}</span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-500 uppercase">P&L Percentage:</span>
                          <span className={`block font-bold ${isWin ? 'text-emerald-400' : isLoss ? 'text-rose-400' : ''}`}>
                            {isWin ? '+' : ''}{trade.pnlPercentage.toFixed(2)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
