import { Trade, TradeMetrics } from '../types';

/**
 * Calculates profit or loss for a single trade.
 */
export function calculateTradePnL(
  direction: 'LONG' | 'SHORT',
  entryPrice: number,
  exitPrice: number,
  quantity: number,
  fees: number = 0
): { netPnL: number; pnlPercentage: number } {
  if (entryPrice <= 0 || quantity <= 0) {
    return { netPnL: 0, pnlPercentage: 0 };
  }

  const grossPnL =
    direction === 'LONG'
      ? (exitPrice - entryPrice) * quantity
      : (entryPrice - exitPrice) * quantity;

  const netPnL = grossPnL - fees;
  const pnlPercentage =
    direction === 'LONG'
      ? ((exitPrice - entryPrice) / entryPrice) * 100
      : ((entryPrice - exitPrice) / entryPrice) * 100;

  return {
    netPnL: parseFloat(netPnL.toFixed(2)),
    pnlPercentage: parseFloat(pnlPercentage.toFixed(2)),
  };
}

/**
 * Calculates aggregate performance metrics from a list of trades.
 */
export function calculateMetrics(trades: Trade[]): TradeMetrics {
  const closedTrades = trades.filter((t) => t.entryPrice > 0 && t.exitPrice > 0);
  const totalTrades = closedTrades.length;

  if (totalTrades === 0) {
    return {
      totalTrades: 0,
      winRate: 0,
      totalWins: 0,
      totalLosses: 0,
      totalBreakevens: 0,
      grossProfit: 0,
      grossLoss: 0,
      netProfitLoss: 0,
      profitFactor: 0,
      averageWin: 0,
      averageWinPercent: 0,
      averageLoss: 0,
      averageLossPercent: 0,
      largestWin: 0,
      largestLoss: 0,
    };
  }

  let totalWins = 0;
  let totalLosses = 0;
  let totalBreakevens = 0;

  let grossProfit = 0;
  let grossLoss = 0;
  let netProfitLoss = 0;

  let winPnLSum = 0;
  let winPercentSum = 0;
  let lossPnLSum = 0;
  let lossPercentSum = 0;

  let largestWin = 0;
  let largestLoss = 0;

  closedTrades.forEach((trade) => {
    const pnl = trade.netPnL;
    const pct = trade.pnlPercentage;
    netProfitLoss += pnl;

    if (pnl > 0.01) {
      totalWins++;
      grossProfit += pnl;
      winPnLSum += pnl;
      winPercentSum += pct;
      if (pnl > largestWin) {
        largestWin = pnl;
      }
    } else if (pnl < -0.01) {
      totalLosses++;
      grossLoss += Math.abs(pnl);
      lossPnLSum += pnl;
      lossPercentSum += pct;
      if (pnl < largestLoss) {
        largestLoss = pnl;
      }
    } else {
      totalBreakevens++;
    }
  });

  const winRate = (totalWins / totalTrades) * 100;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 999 : 0;

  const averageWin = totalWins > 0 ? winPnLSum / totalWins : 0;
  const averageWinPercent = totalWins > 0 ? winPercentSum / totalWins : 0;
  const averageLoss = totalLosses > 0 ? lossPnLSum / totalLosses : 0;
  const averageLossPercent = totalLosses > 0 ? lossPercentSum / totalLosses : 0;

  return {
    totalTrades,
    winRate: parseFloat(winRate.toFixed(1)),
    totalWins,
    totalLosses,
    totalBreakevens,
    grossProfit: parseFloat(grossProfit.toFixed(2)),
    grossLoss: parseFloat(grossLoss.toFixed(2)),
    netProfitLoss: parseFloat(netProfitLoss.toFixed(2)),
    profitFactor: parseFloat(profitFactor.toFixed(2)),
    averageWin: parseFloat(averageWin.toFixed(2)),
    averageWinPercent: parseFloat(averageWinPercent.toFixed(2)),
    averageLoss: parseFloat(averageLoss.toFixed(2)),
    averageLossPercent: parseFloat(averageLossPercent.toFixed(2)),
    largestWin: parseFloat(largestWin.toFixed(2)),
    largestLoss: parseFloat(largestLoss.toFixed(2)),
  };
}
