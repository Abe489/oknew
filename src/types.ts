export interface Trade {
  id?: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  fees: number;
  notes: string;
  strategy: string;
  date: string; // ISO string
  netPnL: number;
  pnlPercentage: number;
}

export interface TradeMetrics {
  totalTrades: number;
  winRate: number;
  totalWins: number;
  totalLosses: number;
  totalBreakevens: number;
  grossProfit: number;
  grossLoss: number;
  netProfitLoss: number;
  profitFactor: number;
  averageWin: number;
  averageWinPercent: number;
  averageLoss: number;
  averageLossPercent: number;
  largestWin: number;
  largestLoss: number;
}
