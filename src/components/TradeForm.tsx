import React, { useState, useEffect } from 'react';
import { Trade } from '../types';
import { calculateTradePnL } from '../utils/calculations';
import { X, Save, TrendingUp, TrendingDown, DollarSign } from 'lucide-react';

interface TradeFormProps {
  initialTrade?: Trade | null;
  onSubmit: (trade: Omit<Trade, 'id'> & { id?: string }) => void;
  onCancel: () => void;
}

const STRATEGIES_PRESETS = [
  'Breakout',
  'Pullback',
  'Trend Following',
  'Support/Resistance',
  'VWAP Bounce',
  'Reversal',
  'Scalp',
  'ORB (Opening Range Breakout)',
  'Moving Average Crossover'
];

export function TradeForm({ initialTrade, onSubmit, onCancel }: TradeFormProps) {
  const [symbol, setSymbol] = useState('');
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [entryPrice, setEntryPrice] = useState<number | ''>('');
  const [exitPrice, setExitPrice] = useState<number | ''>('');
  const [quantity, setQuantity] = useState<number | ''>('');
  const [fees, setFees] = useState<number | ''>(0);
  const [strategy, setStrategy] = useState('Breakout');
  const [customStrategy, setCustomStrategy] = useState('');
  const [showCustomStrategy, setShowCustomStrategy] = useState(false);
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState('');

  // Live P&L Calculations
  const [livePnL, setLivePnL] = useState(0);
  const [livePct, setLivePct] = useState(0);

  // Initialize form with existing trade if editing
  useEffect(() => {
    if (initialTrade) {
      setSymbol(initialTrade.symbol);
      setDirection(initialTrade.direction);
      setEntryPrice(initialTrade.entryPrice);
      setExitPrice(initialTrade.exitPrice);
      setQuantity(initialTrade.quantity);
      setFees(initialTrade.fees);
      setNotes(initialTrade.notes || '');
      
      // Set trade date formatted for datetime-local input
      let formattedDate = '';
      try {
        const localDate = new Date(initialTrade.date);
        if (!isNaN(localDate.getTime())) {
          const tzOffset = localDate.getTimezoneOffset() * 60000;
          formattedDate = new Date(localDate.getTime() - tzOffset)
            .toISOString()
            .slice(0, 16);
        } else {
          const now = new Date();
          const tzOffset = now.getTimezoneOffset() * 60000;
          formattedDate = new Date(now.getTime() - tzOffset)
            .toISOString()
            .slice(0, 16);
        }
      } catch (e) {
        const now = new Date();
        const tzOffset = now.getTimezoneOffset() * 60000;
        formattedDate = new Date(now.getTime() - tzOffset)
          .toISOString()
          .slice(0, 16);
      }
      setDate(formattedDate);

      if (STRATEGIES_PRESETS.includes(initialTrade.strategy)) {
        setStrategy(initialTrade.strategy);
        setShowCustomStrategy(false);
      } else {
        setStrategy('Custom');
        setCustomStrategy(initialTrade.strategy);
        setShowCustomStrategy(true);
      }
    } else {
      // Form Defaults
      setSymbol('');
      setDirection('LONG');
      setEntryPrice('');
      setExitPrice('');
      setQuantity('');
      setFees(0);
      setNotes('');
      setStrategy('Breakout');
      setCustomStrategy('');
      setShowCustomStrategy(false);
      
      // Default to current local time
      const now = new Date();
      const tzOffset = now.getTimezoneOffset() * 60000;
      const formattedDate = new Date(now.getTime() - tzOffset)
        .toISOString()
        .slice(0, 16);
      setDate(formattedDate);
    }
  }, [initialTrade]);

  // Handle Real-Time Calculations
  useEffect(() => {
    const entry = typeof entryPrice === 'number' ? entryPrice : 0;
    const exit = typeof exitPrice === 'number' ? exitPrice : 0;
    const qty = typeof quantity === 'number' ? quantity : 0;
    const fee = typeof fees === 'number' ? fees : 0;

    if (entry > 0 && exit > 0 && qty > 0) {
      const { netPnL, pnlPercentage } = calculateTradePnL(direction, entry, exit, qty, fee);
      setLivePnL(netPnL);
      setLivePct(pnlPercentage);
    } else {
      setLivePnL(0);
      setLivePct(0);
    }
  }, [direction, entryPrice, exitPrice, quantity, fees]);

  const handleStrategyChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setStrategy(val);
    if (val === 'Custom') {
      setShowCustomStrategy(true);
    } else {
      setShowCustomStrategy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol) return;
    
    const entry = Number(entryPrice);
    const exit = Number(exitPrice);
    const qty = Number(quantity);
    const fee = Number(fees) || 0;

    if (isNaN(entry) || entry <= 0) return;
    if (isNaN(exit) || exit <= 0) return;
    if (isNaN(qty) || qty <= 0) return;

    const finalStrategy = strategy === 'Custom' ? customStrategy : strategy;
    const { netPnL, pnlPercentage } = calculateTradePnL(direction, entry, exit, qty, fee);

    let finalDateIso = new Date().toISOString();
    if (date) {
      try {
        const d = new Date(date);
        if (!isNaN(d.getTime())) {
          finalDateIso = d.toISOString();
        }
      } catch (e) {}
    }

    onSubmit({
      id: initialTrade?.id,
      symbol: symbol.toUpperCase().trim(),
      direction,
      entryPrice: entry,
      exitPrice: exit,
      quantity: qty,
      fees: fee,
      strategy: finalStrategy || 'Unspecified',
      notes: notes.trim(),
      date: finalDateIso,
      netPnL,
      pnlPercentage
    });
  };

  const isFormValid = symbol && entryPrice && exitPrice && quantity;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-2xl text-slate-200">
      <div className="flex items-center justify-between mb-5 pb-3 border-b border-slate-800">
        <h3 className="text-sm uppercase tracking-widest text-slate-400 font-bold flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
          {initialTrade ? 'Modify Trade Record' : 'Log Position / Entry'}
        </h3>
        <button
          onClick={onCancel}
          className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-400 hover:text-white transition-all cursor-pointer"
          id="btn-cancel-trade"
        >
          <X size={14} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Symbol & Direction */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] text-slate-400 uppercase mb-1 font-bold tracking-wider">
              Ticker Symbol
            </label>
            <input
              type="text"
              required
              placeholder="e.g. NVDA"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-mono transition-all uppercase"
              id="input-trade-symbol"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 uppercase mb-1 font-bold tracking-wider">
              Direction
            </label>
            <div className="flex bg-slate-950 border border-slate-800 p-1 rounded-md gap-1">
              <button
                type="button"
                onClick={() => setDirection('LONG')}
                className={`flex-1 py-1 text-xs font-bold rounded transition-all ${
                  direction === 'LONG'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
                id="btn-direction-long"
              >
                LONG
              </button>
              <button
                type="button"
                onClick={() => setDirection('SHORT')}
                className={`flex-1 py-1 text-xs font-bold rounded transition-all ${
                  direction === 'SHORT'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
                id="btn-direction-short"
              >
                SHORT
              </button>
            </div>
          </div>
        </div>

        {/* Entry Price & Exit Price */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] text-slate-400 uppercase mb-1 font-bold tracking-wider">
              Entry Price ($)
            </label>
            <input
              type="number"
              step="any"
              min="0.00000001"
              required
              placeholder="0.00"
              value={entryPrice}
              onChange={(e) => setEntryPrice(e.target.value === '' ? '' : parseFloat(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-mono transition-all"
              id="input-trade-entry-price"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 uppercase mb-1 font-bold tracking-wider">
              Exit Price ($)
            </label>
            <input
              type="number"
              step="any"
              min="0.00000001"
              required
              placeholder="0.00"
              value={exitPrice}
              onChange={(e) => setExitPrice(e.target.value === '' ? '' : parseFloat(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-mono transition-all"
              id="input-trade-exit-price"
            />
          </div>
        </div>

        {/* Quantity & Fees */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] text-slate-400 uppercase mb-1 font-bold tracking-wider">
              Quantity / Size
            </label>
            <input
              type="number"
              step="any"
              min="0.00001"
              required
              placeholder="e.g. 100"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value === '' ? '' : parseFloat(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-mono transition-all"
              id="input-trade-quantity"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 uppercase mb-1 font-bold tracking-wider">
              Fees & Commissions ($)
            </label>
            <input
              type="number"
              step="any"
              min="0"
              placeholder="0.00"
              value={fees}
              onChange={(e) => setFees(e.target.value === '' ? '' : parseFloat(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-mono transition-all"
              id="input-trade-fees"
            />
          </div>
        </div>

        {/* Date / Time */}
        <div>
          <label className="block text-[10px] text-slate-400 uppercase mb-1 font-bold tracking-wider">
            Trade Date & Time (Local)
          </label>
          <input
            type="datetime-local"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-emerald-500 font-sans transition-all"
            id="input-trade-date"
          />
        </div>

        {/* Strategy / Setup */}
        <div>
          <label className="block text-[10px] text-slate-400 uppercase mb-1 font-bold tracking-wider">
            Setup / Strategy
          </label>
          <div className="space-y-2">
            <select
              value={strategy}
              onChange={handleStrategyChange}
              className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-emerald-500 font-sans transition-all"
              id="select-trade-strategy"
            >
              {STRATEGIES_PRESETS.map((strat) => (
                <option key={strat} value={strat} className="bg-slate-900 text-slate-200">
                  {strat}
                </option>
              ))}
              <option value="Custom" className="bg-slate-900 text-slate-200">Custom Strategy...</option>
            </select>

            {showCustomStrategy && (
              <input
                type="text"
                placeholder="Enter custom strategy name"
                required={strategy === 'Custom'}
                value={customStrategy}
                onChange={(e) => setCustomStrategy(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-sans transition-all"
                id="input-trade-custom-strategy"
              />
            )}
          </div>
        </div>

        {/* Notes */}
        <div>
          <label className="block text-[10px] text-slate-400 uppercase mb-1 font-bold tracking-wider">
            Trade Notes & Lessons
          </label>
          <textarea
            placeholder="Why did you take this trade? Key details..."
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 font-sans transition-all resize-none"
            id="textarea-trade-notes"
          />
        </div>

        {/* Real-time Calculation Preview Panel */}
        <div className={`p-4 rounded-md border transition-all ${
          livePnL > 0.01 
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' 
            : livePnL < -0.01 
              ? 'bg-rose-500/10 border-rose-500/20 text-rose-400' 
              : 'bg-slate-950 border-slate-800 text-slate-400'
        }`}>
          <div className="flex justify-between items-center">
            <span className="text-[10px] font-bold uppercase tracking-widest">Live Auto-Calculation</span>
            {livePnL !== 0 && (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                livePnL > 0 
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' 
                  : 'bg-rose-500/20 text-rose-400 border-rose-500/30'
              }`}>
                {livePnL > 0 ? 'WINNER' : 'LOSS'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4 mt-3">
            <div>
              <p className="text-[9px] uppercase font-bold text-slate-500 tracking-wider">Estimated Net P&L</p>
              <p className="text-lg font-bold font-mono mt-0.5 flex items-center">
                <DollarSign size={14} className="inline mr-0.5" />
                {livePnL.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div>
              <p className="text-[9px] uppercase font-bold text-slate-500 tracking-wider">Return percentage</p>
              <p className="text-lg font-bold font-mono mt-0.5">
                {livePnL > 0 ? '+' : ''}
                {livePct.toFixed(2)}%
              </p>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={!isFormValid}
          className={`w-full py-3 px-4 rounded-md font-bold text-sm transition-all shadow-lg flex items-center justify-center gap-2 ${
            isFormValid
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer active:scale-[0.98] shadow-emerald-950/25'
              : 'bg-slate-850 text-slate-500 border border-slate-800 cursor-not-allowed'
          }`}
          id="btn-submit-trade"
        >
          <Save size={16} />
          {initialTrade ? 'Update Position Record' : 'Log Position Details'}
        </button>
      </form>
    </div>
  );
}
