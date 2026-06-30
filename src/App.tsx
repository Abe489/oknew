import { useState, useEffect, useMemo } from 'react';
import { Trade } from './types';
import { db, tradesCollection } from './firebase';
import { 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query, 
  orderBy, 
  onSnapshot,
  writeBatch
} from 'firebase/firestore';
import { calculateMetrics } from './utils/calculations';
import { MetricCard } from './components/MetricCard';
import { TradeForm } from './components/TradeForm';
import { TradeList } from './components/TradeList';
import { AnalyticsCharts } from './components/AnalyticsCharts';
import { CSVImportModal } from './components/CSVImportModal';
import { 
  TrendingUp, 
  TrendingDown, 
  Percent, 
  Layers, 
  Plus, 
  Sun, 
  Moon, 
  Activity, 
  BarChart3, 
  BookOpen, 
  Database,
  ArrowUpRight,
  Sparkles,
  Info,
  Upload,
  Download
} from 'lucide-react';

const SAMPLE_TRADES: Omit<Trade, 'id'>[] = [
  {
    symbol: 'AAPL',
    direction: 'LONG',
    entryPrice: 175.20,
    exitPrice: 178.50,
    quantity: 150,
    fees: 2.50,
    strategy: 'Breakout',
    notes: 'Clean daily breakout above $175 resistance on strong volume. Trimmed half at $177.50, stopped out remainder in profit.',
    date: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    netPnL: 492.50,
    pnlPercentage: 1.88
  },
  {
    symbol: 'TSLA',
    direction: 'SHORT',
    entryPrice: 220.50,
    exitPrice: 224.10,
    quantity: 80,
    fees: 4.00,
    strategy: 'Reversal',
    notes: 'Tried shorting double top on the 5m chart, but momentum squeezed through. Exited quickly via hard stop. Kept loss manageable.',
    date: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
    netPnL: -292.00,
    pnlPercentage: -1.63
  },
  {
    symbol: 'NVDA',
    direction: 'LONG',
    entryPrice: 450.00,
    exitPrice: 462.50,
    quantity: 50,
    fees: 3.50,
    strategy: 'Pullback',
    notes: 'Bounce off the 20-period exponential moving average on the 15-minute chart. Strong market momentum supported the move.',
    date: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    netPnL: 621.50,
    pnlPercentage: 2.78
  },
  {
    symbol: 'MSFT',
    direction: 'LONG',
    entryPrice: 380.00,
    exitPrice: 381.20,
    quantity: 100,
    fees: 1.80,
    strategy: 'Scalp',
    notes: 'Quick scalp on opening range breakout. Market felt heavy so exited earlier than original target.',
    date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    netPnL: 118.20,
    pnlPercentage: 0.32
  },
  {
    symbol: 'AMD',
    direction: 'SHORT',
    entryPrice: 168.40,
    exitPrice: 163.20,
    quantity: 120,
    fees: 3.00,
    strategy: 'Trend Following',
    notes: 'Underperforming the broader tech sector. Shorted below the VWAP level and rode the downward trend down to previous support.',
    date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
    netPnL: 621.00,
    pnlPercentage: 3.09
  }
];

export default function App() {
  const [trades, setTrades] = useState<Trade[]>(() => {
    try {
      const saved = localStorage.getItem('trading_ledger_trades');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [isLoading, setIsLoading] = useState(() => {
    try {
      const saved = localStorage.getItem('trading_ledger_trades');
      return saved ? JSON.parse(saved).length === 0 : true;
    } catch (e) {
      return true;
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(true); // default to sleek trading dark mode

  // Tabs
  const [activeTab, setActiveTab] = useState<'log' | 'analytics'>('log');

  // Modal / Form state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);

  // Apply dark mode theme
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Subscribe to trades from Firestore
  useEffect(() => {
    const q = query(tradesCollection, orderBy('date', 'desc'));
    
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loadedTrades: Trade[] = [];
        snapshot.forEach((doc) => {
          loadedTrades.push({ id: doc.id, ...doc.data() } as Trade);
        });
        setTrades(loadedTrades);
        localStorage.setItem('trading_ledger_trades', JSON.stringify(loadedTrades));
        setIsLoading(false);
        setError(null);
      },
      (err) => {
        console.error('Error fetching trades from firestore: ', err);
        // Fall back gracefully to using localStorage data (which we already initialized the state with)
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // Compute metrics from current trades
  const metrics = useMemo(() => {
    return calculateMetrics(trades);
  }, [trades]);

  const handleAddTradeClick = () => {
    setEditingTrade(null);
    setIsFormOpen(true);
  };

  const handleEditTradeClick = (trade: Trade) => {
    setEditingTrade(trade);
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (tradeData: Omit<Trade, 'id'> & { id?: string }) => {
    try {
      if (tradeData.id) {
        // Optimistic update of local state & LocalStorage
        const updatedTrades = trades.map((t) => t.id === tradeData.id ? { ...t, ...tradeData } as Trade : t);
        setTrades(updatedTrades);
        localStorage.setItem('trading_ledger_trades', JSON.stringify(updatedTrades));

        // Update trade in firestore
        const tradeDocRef = doc(db, 'trades', tradeData.id);
        const { id, ...dataToSave } = tradeData;
        await Promise.race([
          updateDoc(tradeDocRef, dataToSave),
          new Promise((resolve) => setTimeout(resolve, 800))
        ]);
      } else {
        // Optimistic add of local state & LocalStorage
        const tempId = `local-${Date.now()}`;
        const newTrade: Trade = { ...tradeData, id: tempId };
        const updatedTrades = [newTrade, ...trades];
        setTrades(updatedTrades);
        localStorage.setItem('trading_ledger_trades', JSON.stringify(updatedTrades));

        // Add to firestore in background
        const { id, ...dataToSave } = tradeData;
        await Promise.race([
          addDoc(tradesCollection, dataToSave),
          new Promise((resolve) => setTimeout(resolve, 800))
        ]);
      }
      setIsFormOpen(false);
      setEditingTrade(null);
    } catch (err) {
      console.error('Error submitting trade to firestore: ', err);
      // We already saved the data locally, so keep the state as is and close the modal
      setIsFormOpen(false);
      setEditingTrade(null);
    }
  };

  const handleDeleteTrade = async (id: string) => {
    if (window.confirm('Are you absolutely sure you want to delete this trade record?')) {
      try {
        // Optimistic delete from local state & LocalStorage
        const updatedTrades = trades.filter((t) => t.id !== id);
        setTrades(updatedTrades);
        localStorage.setItem('trading_ledger_trades', JSON.stringify(updatedTrades));

        // Delete from Firestore if it was not just a local offline record
        if (!id.startsWith('local-')) {
          await Promise.race([
            deleteDoc(doc(db, 'trades', id)),
            new Promise((resolve) => setTimeout(resolve, 800))
          ]);
        }
      } catch (err) {
        console.error('Error deleting trade document: ', err);
      }
    }
  };

  // Pre-populate with realistic day trades
  const handleSeedSampleData = async () => {
    setIsLoading(true);
    try {
      const batch = writeBatch(db);
      SAMPLE_TRADES.forEach((sample) => {
        const newDocRef = doc(collection(db, 'trades'));
        batch.set(newDocRef, sample);
      });
      await batch.commit();
    } catch (err) {
      console.error('Error seeding data: ', err);
      alert('Seeding failed. Ensure your database rules allow writes.');
    } finally {
      setIsLoading(false);
    }
  };

  // Clear all trades in database
  const handleClearAllTrades = async () => {
    if (window.confirm('WARNING: This will permanently delete ALL trade logs from your journal. Do you want to proceed?')) {
      setIsLoading(true);
      try {
        const batch = writeBatch(db);
        trades.forEach((trade) => {
          if (trade.id) {
            const tradeDocRef = doc(db, 'trades', trade.id);
            batch.delete(tradeDocRef);
          }
        });
        await batch.commit();
      } catch (err) {
        console.error('Error clearing data: ', err);
        alert('Failed to clear database logs.');
      } finally {
        setIsLoading(false);
      }
    }
  };

  // Export all current trade data as a single CSV file
  const handleDownloadCSV = () => {
    // Gather all active trades from current state
    let allTrades = [...trades];

    // Read and merge any trades stored locally in localStorage
    try {
      const saved = localStorage.getItem('trading_ledger_trades');
      if (saved) {
        const localTrades: Trade[] = JSON.parse(saved);
        if (Array.isArray(localTrades)) {
          localTrades.forEach((localT) => {
            // Check for duplicates by ID, or by identical core trade properties
            const exists = allTrades.some(t => 
              t.id === localT.id || 
              (t.symbol === localT.symbol && 
               t.date === localT.date && 
               t.direction === localT.direction && 
               t.quantity === localT.quantity && 
               t.entryPrice === localT.entryPrice && 
               t.exitPrice === localT.exitPrice)
            );
            if (!exists) {
              allTrades.push(localT);
            }
          });
        }
      }
    } catch (e) {
      console.error("Error reading localStorage for export:", e);
    }

    // Keep localStorage fully synced with the combined list
    try {
      localStorage.setItem('trading_ledger_trades', JSON.stringify(allTrades));
    } catch (e) {
      console.error("Error updating local storage cache before export:", e);
    }

    if (allTrades.length === 0) {
      alert("No trades available to download.");
      return;
    }

    const headers = [
      "Date",
      "Symbol",
      "Direction",
      "Entry Price",
      "Exit Price",
      "Quantity",
      "Fees",
      "Strategy",
      "Notes",
      "Net P&L",
      "P&L %"
    ];

    const rows = allTrades.map((t) => {
      const escapeField = (val: any) => {
        if (val === undefined || val === null) return '';
        let str = String(val);
        if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
          str = '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
      };

      return [
        escapeField(t.date),
        escapeField(t.symbol),
        escapeField(t.direction),
        t.entryPrice,
        t.exitPrice,
        t.quantity,
        t.fees,
        escapeField(t.strategy),
        escapeField(t.notes),
        t.netPnL,
        t.pnlPercentage
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `trading_ledger_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-950 font-sans text-slate-200 selection:bg-emerald-500/30 selection:text-emerald-400">
      
      {/* 1. Header Navigation Bar */}
      <header className="sticky top-0 z-10 bg-slate-900/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-slate-950 border border-slate-800 rounded-lg text-emerald-400 shadow-lg shadow-emerald-950/20">
              <Activity size={18} />
            </div>
            <div>
              <h1 className="text-sm font-bold uppercase tracking-widest text-slate-100 flex items-center gap-1.5">
                TradingJournal
                <span className="text-[10px] px-1.5 py-0.2 font-bold font-mono rounded bg-slate-950 border border-slate-800 text-emerald-400">
                  v1.2
                </span>
              </h1>
              <p className="text-[9px] text-slate-500 font-mono uppercase tracking-wider mt-0.5">Auto Profit & Loss Ledger</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Download Data CTA */}
            <button
              onClick={handleDownloadCSV}
              className="px-3.5 py-2 bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-300 font-bold text-xs uppercase tracking-widest rounded flex items-center gap-1.5 transition-all cursor-pointer"
              id="btn-download-csv"
              title="Download all trade logs as a single CSV file"
            >
              <Download size={13} className="text-emerald-400" />
              Download Data
            </button>

            {/* Import CSV CTA */}
            <button
              onClick={() => setIsImportOpen(true)}
              className="px-3.5 py-2 bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-300 font-bold text-xs uppercase tracking-widest rounded flex items-center gap-1.5 transition-all cursor-pointer"
              id="btn-import-csv"
            >
              <Upload size={13} className="text-emerald-400" />
              Import CSV
            </button>

            {/* Quick Record CTA */}
            <button
              onClick={handleAddTradeClick}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-widest rounded transition-all cursor-pointer active:scale-[0.98] shadow-lg shadow-emerald-950/20"
              id="btn-quick-add"
            >
              Log Position
            </button>
          </div>
        </div>
      </header>

      {/* 2. Main Workspace */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        
        {/* Error notification banner */}
        {error && (
          <div className="p-4 bg-rose-950/20 border border-rose-900/30 text-rose-400 rounded-xl flex items-center gap-3 text-xs font-semibold font-mono">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse flex-shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {/* 3. Portfolio High-Level Performance Metrics */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            title="Net Profit / Loss"
            value={(metrics.netProfitLoss >= 0 ? '+' : '') + '$' + metrics.netProfitLoss.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            subValue={`Gross Profit: $${metrics.grossProfit.toLocaleString()}`}
            trend={metrics.netProfitLoss > 0.01 ? 'up' : metrics.netProfitLoss < -0.01 ? 'down' : 'neutral'}
            icon={<ArrowUpRight size={16} />}
          />
          <MetricCard
            title="Win Rate"
            value={`${metrics.winRate}%`}
            subValue={`Wins: ${metrics.totalWins} | Losses: ${metrics.totalLosses}`}
            trend={metrics.winRate >= 50 ? 'up' : metrics.winRate > 0 ? 'down' : 'neutral'}
            icon={<Percent size={16} />}
          />
          <MetricCard
            title="Profit Factor"
            value={metrics.profitFactor === 999 ? '∞' : metrics.profitFactor}
            subValue="Gross Wins / Gross Losses"
            trend={metrics.profitFactor >= 1.5 ? 'up' : metrics.profitFactor > 0 ? 'down' : 'neutral'}
            icon={<Layers size={16} />}
          />
          <MetricCard
            title="Avg Win / Avg Loss"
            value={`$${metrics.averageWin.toFixed(0)} / $${Math.abs(metrics.averageLoss).toFixed(0)}`}
            subValue={`Avg Win: +${metrics.averageWinPercent.toFixed(1)}% | Avg Loss: ${metrics.averageLossPercent.toFixed(1)}%`}
            trend={metrics.averageWin > Math.abs(metrics.averageLoss) ? 'up' : metrics.averageLoss !== 0 ? 'down' : 'neutral'}
            icon={<Activity size={16} />}
          />
        </section>

        {/* 4. Controls / Database State Handlers (If empty logs) */}
        {trades.length === 0 && !isLoading && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-slate-950 border border-slate-800 text-emerald-400 rounded-lg flex-shrink-0 mt-0.5">
                <Database size={20} />
              </div>
              <div>
                <h4 className="text-xs uppercase tracking-widest text-slate-300 font-bold flex items-center gap-2">
                  <Sparkles size={14} className="text-emerald-400" />
                  Day Trading ledger online
                </h4>
                <p className="text-xs text-slate-500 font-sans max-w-xl mt-1.5 leading-relaxed">
                  Start tracking your trading edge with real-time profit and loss calculations. Log manual transactions or populate the dashboard with seed transactions immediately to inspect growth graphs.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
              <button
                onClick={handleSeedSampleData}
                className="px-4 py-2 bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-300 text-xs font-bold uppercase tracking-wider rounded transition-all cursor-pointer"
                id="btn-seed-trades"
              >
                Load Seed Logs
              </button>
              <button
                onClick={() => setIsImportOpen(true)}
                className="px-4 py-2 bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-300 text-xs font-bold uppercase tracking-wider rounded flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                id="btn-empty-import"
              >
                <Upload size={13} className="text-emerald-400" />
                Import CSV File
              </button>
              <button
                onClick={handleAddTradeClick}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase tracking-wider rounded transition-all cursor-pointer"
                id="btn-empty-add"
              >
                Log First Trade
              </button>
            </div>
          </div>
        )}

        {/* 5. Sub-Navigation / Tab Toggle */}
        <section className="space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-px">
            <div className="flex gap-4">
              <button
                onClick={() => setActiveTab('log')}
                className={`py-3 text-xs uppercase tracking-widest font-bold flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
                  activeTab === 'log'
                    ? 'border-emerald-500 text-emerald-400'
                    : 'border-transparent text-slate-500 hover:text-slate-300'
                }`}
                id="tab-trade-log"
              >
                <BookOpen size={14} />
                Ledger Logs
              </button>
              <button
                onClick={() => setActiveTab('analytics')}
                className={`py-3 text-xs uppercase tracking-widest font-bold flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
                  activeTab === 'analytics'
                    ? 'border-emerald-500 text-emerald-400'
                    : 'border-transparent text-slate-500 hover:text-slate-300'
                }`}
                id="tab-analytics"
              >
                <BarChart3 size={14} />
                Analytics & Growth
              </button>
            </div>

            {/* Clear Database Options (Available when there are trades) */}
            {trades.length > 0 && (
              <div className="flex items-center gap-3">
                <button
                  onClick={handleClearAllTrades}
                  className="text-[10px] font-bold uppercase tracking-widest text-rose-400 hover:text-rose-300 transition-colors flex items-center gap-1 cursor-pointer"
                  id="btn-clear-database"
                >
                  Clear Ledger
                </button>
              </div>
            )}
          </div>

          {/* 6. Active Tab Content Grid */}
          <div className="grid grid-cols-1 gap-6">
            
            {isLoading ? (
              <div className="p-20 text-center flex flex-col items-center justify-center">
                <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4" />
                <p className="text-xs font-mono text-slate-500">Synchronizing trading database ledger...</p>
              </div>
            ) : activeTab === 'log' ? (
              <TradeList 
                trades={trades} 
                onEditTrade={handleEditTradeClick} 
                onDeleteTrade={handleDeleteTrade} 
              />
            ) : (
              <AnalyticsCharts trades={trades} />
            )}

          </div>
        </section>

      </main>

      {/* 8. Collapsible Slide-over / Modal Form for Add & Edit */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-slate-900 border border-slate-800 shadow-2xl">
            <TradeForm
              initialTrade={editingTrade}
              onSubmit={handleFormSubmit}
              onCancel={() => {
                setIsFormOpen(false);
                setEditingTrade(null);
              }}
            />
          </div>
        </div>
      )}

      {/* CSV Batch Import Modal */}
      {isImportOpen && (
        <CSVImportModal
          onClose={() => setIsImportOpen(false)}
          onImportComplete={() => {}}
          existingTrades={trades}
        />
      )}

    </div>
  );
}
