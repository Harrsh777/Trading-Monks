import { OHLCCandle } from './data-generator';
import { Trade } from './db-utils';

export interface BacktestConfig {
  initialCapital: number;
  strategy: 'simple-momentum' | 'mean-reversion' | 'breakout';
  riskPerTrade: number; // Percentage of capital to risk per trade
  stopLossPercent: number;
  targetPercent: number;
}

export interface BacktestMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  totalPnl: number;
  totalPnlPercent: number;
  maxDrawdown: number;
  maxDrawdownPercent: number;
  sharpeRatio: number | null;
  profitFactor: number;
  avgWin: number;
  avgLoss: number;
  largestWin: number;
  largestLoss: number;
  consecutiveWins: number;
  consecutiveLosses: number;
  equityCurve: { timestamp: number; equity: number }[];
}

export interface BacktestResult {
  metrics: BacktestMetrics;
  trades: Trade[];
}

export function runBacktest(
  candles: OHLCCandle[],
  config: BacktestConfig
): BacktestResult {
  let capital = config.initialCapital;
  let position: {
    entryTime: number;
    entryPrice: number;
    quantity: number;
    stopLoss: number;
    target: number;
  } | null = null;

  const trades: Trade[] = [];
  const equityCurve: { timestamp: number; equity: number }[] = [];
  let peakCapital = capital;
  let maxDrawdown = 0;

  // Calculate indicators
  const sma20 = calculateSMA(candles, 20);
  const rsi = calculateRSI(candles, 14);

  for (let i = 20; i < candles.length; i++) {
    const candle = candles[i];
    const prevCandle = candles[i - 1];

    // Track equity curve
    equityCurve.push({
      timestamp: candle.timestamp,
      equity: capital,
    });

    // Update peak and drawdown
    if (capital > peakCapital) peakCapital = capital;
    const currentDrawdown = peakCapital - capital;
    if (currentDrawdown > maxDrawdown) maxDrawdown = currentDrawdown;

    // If in position, check for exit
    if (position) {
      let exitPrice: number | null = null;
      let exitReason = '';

      // Check stop loss
      if (candle.low <= position.stopLoss) {
        exitPrice = position.stopLoss;
        exitReason = 'STOP_LOSS';
      }
      // Check target
      else if (candle.high >= position.target) {
        exitPrice = position.target;
        exitReason = 'TARGET';
      }
      // Check strategy exit signal
      else if (shouldExit(candles, i, config.strategy, sma20, rsi)) {
        exitPrice = candle.close;
        exitReason = 'SIGNAL_EXIT';
      }

      // Execute exit
      if (exitPrice) {
        const pnl = (exitPrice - position.entryPrice) * position.quantity;
        const pnlPercentage = ((exitPrice - position.entryPrice) / position.entryPrice) * 100;

        capital += pnl;

        trades.push({
          entryTime: position.entryTime,
          exitTime: candle.timestamp,
          entryPrice: position.entryPrice,
          exitPrice,
          quantity: position.quantity,
          pnl,
          pnlPercentage,
          signalType: exitReason,
        });

        position = null;
      }
    }
    // If not in position, check for entry
    else {
      if (shouldEnter(candles, i, config.strategy, sma20, rsi)) {
        const entryPrice = candle.close;
        const stopLoss = entryPrice * (1 - config.stopLossPercent / 100);
        const target = entryPrice * (1 + config.targetPercent / 100);

        // Calculate position size based on risk
        const riskAmount = capital * (config.riskPerTrade / 100);
        const riskPerUnit = entryPrice - stopLoss;
        const quantity = Math.floor(riskAmount / riskPerUnit);

        if (quantity > 0) {
          position = {
            entryTime: candle.timestamp,
            entryPrice,
            quantity,
            stopLoss,
            target,
          };
        }
      }
    }
  }

  // Close any open position at the end
  if (position) {
    const lastCandle = candles[candles.length - 1];
    const pnl = (lastCandle.close - position.entryPrice) * position.quantity;
    const pnlPercentage = ((lastCandle.close - position.entryPrice) / position.entryPrice) * 100;

    capital += pnl;

    trades.push({
      entryTime: position.entryTime,
      exitTime: lastCandle.timestamp,
      entryPrice: position.entryPrice,
      exitPrice: lastCandle.close,
      quantity: position.quantity,
      pnl,
      pnlPercentage,
      signalType: 'FORCE_EXIT',
    });
  }

  // Calculate metrics
  const metrics = calculateMetrics(trades, config.initialCapital, capital, maxDrawdown, equityCurve);

  return { metrics, trades };
}

function shouldEnter(
  candles: OHLCCandle[],
  index: number,
  strategy: string,
  sma20: number[],
  rsi: number[]
): boolean {
  const candle = candles[index];
  const prevCandle = candles[index - 1];

  switch (strategy) {
    case 'simple-momentum':
      // Buy when price crosses above 20 SMA and RSI > 50
      return (
        prevCandle.close < sma20[index - 1] &&
        candle.close > sma20[index] &&
        rsi[index] > 50
      );

    case 'mean-reversion':
      // Buy when RSI is oversold (< 30) and price starts bouncing
      return rsi[index] < 30 && candle.close > candle.open;

    case 'breakout':
      // Buy on volume breakout above recent high
      const recentHigh = Math.max(...candles.slice(Math.max(0, index - 10), index).map((c) => c.high));
      return candle.close > recentHigh && candle.volume > prevCandle.volume * 1.5;

    default:
      return false;
  }
}

function shouldExit(
  candles: OHLCCandle[],
  index: number,
  strategy: string,
  sma20: number[],
  rsi: number[]
): boolean {
  const candle = candles[index];

  switch (strategy) {
    case 'simple-momentum':
      // Exit when price crosses below SMA or RSI becomes overbought
      return candle.close < sma20[index] || rsi[index] > 70;

    case 'mean-reversion':
      // Exit when RSI becomes overbought
      return rsi[index] > 70;

    case 'breakout':
      // Exit on momentum loss
      return rsi[index] < 50;

    default:
      return false;
  }
}

function calculateSMA(candles: OHLCCandle[], period: number): number[] {
  const sma: number[] = [];

  for (let i = 0; i < candles.length; i++) {
    if (i < period - 1) {
      sma.push(candles[i].close);
    } else {
      const sum = candles.slice(i - period + 1, i + 1).reduce((acc, c) => acc + c.close, 0);
      sma.push(sum / period);
    }
  }

  return sma;
}

function calculateRSI(candles: OHLCCandle[], period: number = 14): number[] {
  const rsi: number[] = [];
  const gains: number[] = [];
  const losses: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const change = candles[i].close - candles[i - 1].close;
    gains.push(change > 0 ? change : 0);
    losses.push(change < 0 ? Math.abs(change) : 0);
  }

  for (let i = 0; i < gains.length; i++) {
    if (i < period) {
      rsi.push(50); // Default neutral RSI
    } else {
      const avgGain = gains.slice(i - period, i).reduce((a, b) => a + b, 0) / period;
      const avgLoss = losses.slice(i - period, i).reduce((a, b) => a + b, 0) / period;

      if (avgLoss === 0) {
        rsi.push(100);
      } else {
        const rs = avgGain / avgLoss;
        rsi.push(100 - 100 / (1 + rs));
      }
    }
  }

  return [50, ...rsi]; // Add initial value
}

function calculateMetrics(
  trades: Trade[],
  initialCapital: number,
  finalCapital: number,
  maxDrawdown: number,
  equityCurve: { timestamp: number; equity: number }[]
): BacktestMetrics {
  const totalTrades = trades.length;
  const winningTrades = trades.filter((t) => t.pnl > 0).length;
  const losingTrades = trades.filter((t) => t.pnl < 0).length;
  const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;

  const totalPnl = finalCapital - initialCapital;
  const totalPnlPercent = ((finalCapital - initialCapital) / initialCapital) * 100;

  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl < 0);

  const totalWin = wins.reduce((sum, t) => sum + t.pnl, 0);
  const totalLoss = Math.abs(losses.reduce((sum, t) => sum + t.pnl, 0));
  const profitFactor = totalLoss > 0 ? totalWin / totalLoss : totalWin > 0 ? Infinity : 0;

  const avgWin = wins.length > 0 ? totalWin / wins.length : 0;
  const avgLoss = losses.length > 0 ? totalLoss / losses.length : 0;

  const largestWin = wins.length > 0 ? Math.max(...wins.map((t) => t.pnl)) : 0;
  const largestLoss = losses.length > 0 ? Math.min(...losses.map((t) => t.pnl)) : 0;

  // Calculate consecutive wins/losses
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  let currentWinStreak = 0;
  let currentLossStreak = 0;

  for (const trade of trades) {
    if (trade.pnl > 0) {
      currentWinStreak++;
      currentLossStreak = 0;
      maxConsecutiveWins = Math.max(maxConsecutiveWins, currentWinStreak);
    } else {
      currentLossStreak++;
      currentWinStreak = 0;
      maxConsecutiveLosses = Math.max(maxConsecutiveLosses, currentLossStreak);
    }
  }

  // Calculate Sharpe Ratio (simplified)
  const returns = equityCurve.map((point, i) => {
    if (i === 0) return 0;
    return (point.equity - equityCurve[i - 1].equity) / equityCurve[i - 1].equity;
  });

  const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  const stdDev = Math.sqrt(
    returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length
  );

  const sharpeRatio = stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : null;

  const maxDrawdownPercent = (maxDrawdown / initialCapital) * 100;

  return {
    totalTrades,
    winningTrades,
    losingTrades,
    winRate,
    totalPnl,
    totalPnlPercent,
    maxDrawdown,
    maxDrawdownPercent,
    sharpeRatio,
    profitFactor,
    avgWin,
    avgLoss,
    largestWin,
    largestLoss,
    consecutiveWins: maxConsecutiveWins,
    consecutiveLosses: maxConsecutiveLosses,
    equityCurve,
  };
}
