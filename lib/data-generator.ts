/**
 * Generate realistic mock OHLC data for Nifty options
 * This simulates 1 week of 5-minute interval data
 */

export interface OHLCCandle {
  timestamp: number;
  symbol: string;
  expiryDate?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export function generateMockOHLCData(
  startDate: Date,
  endDate: Date,
  symbol: string = 'NIFTY',
  intervalMinutes: number = 5
): OHLCCandle[] {
  const candles: OHLCCandle[] = [];
  let basePrice = 24500; // Starting Nifty price
  let currentDate = new Date(startDate);

  while (currentDate <= endDate) {
    // Skip weekends
    const dayOfWeek = currentDate.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      currentDate.setDate(currentDate.getDate() + 1);
      currentDate.setHours(9, 15, 0, 0);
      continue;
    }

    // Market hours: 9:15 AM to 3:30 PM
    const hours = currentDate.getHours();
    const minutes = currentDate.getMinutes();

    if (hours >= 9 && hours <= 15) {
      if (
        (hours === 9 && minutes >= 15) ||
        (hours > 9 && hours < 15) ||
        (hours === 15 && minutes <= 30)
      ) {
        // Generate realistic OHLC with controlled randomness
        const volatility = 0.0015; // 0.15% volatility
        const randomChange = (Math.random() - 0.5) * basePrice * volatility;

        const open = parseFloat(basePrice.toFixed(2));
        const change1 = (Math.random() - 0.5) * basePrice * volatility;
        const change2 = (Math.random() - 0.5) * basePrice * volatility;
        const close = parseFloat((basePrice + randomChange).toFixed(2));

        const high = parseFloat(
          Math.max(open, close, open + Math.abs(change1)).toFixed(2)
        );
        const low = parseFloat(
          Math.min(open, close, open - Math.abs(change2)).toFixed(2)
        );

        // Generate volume (higher volume during market open/close)
        let baseVolume = 50000;
        if ((hours === 9 && minutes < 30) || (hours === 15 && minutes > 15)) {
          baseVolume *= 2; // Higher volume at open/close
        }
        const volume = Math.floor(baseVolume + Math.random() * baseVolume * 0.5);

        candles.push({
          timestamp: currentDate.getTime(),
          symbol,
          expiryDate: getNextExpiry(currentDate),
          open,
          high,
          low,
          close,
          volume,
        });

        // Update base price for next candle (trending behavior)
        basePrice = close;
      }
    }

    // Move to next interval
    currentDate = new Date(currentDate.getTime() + intervalMinutes * 60 * 1000);

    // Reset to next day if past market hours
    if (hours >= 15 && minutes > 30) {
      currentDate.setDate(currentDate.getDate() + 1);
      currentDate.setHours(9, 15, 0, 0);
    }
  }

  return candles;
}

// Get next Thursday expiry (Nifty weekly options expire on Thursdays)
function getNextExpiry(date: Date): string {
  const current = new Date(date);
  const dayOfWeek = current.getDay();
  const daysUntilThursday = (4 - dayOfWeek + 7) % 7;

  current.setDate(current.getDate() + (daysUntilThursday === 0 ? 7 : daysUntilThursday));

  return current.toISOString().split('T')[0];
}

// Generate trend-following data for more realistic backtesting
export function generateTrendingData(
  startDate: Date,
  endDate: Date,
  symbol: string = 'NIFTY'
): OHLCCandle[] {
  const candles: OHLCCandle[] = [];
  let basePrice = 24500;
  let trend = 1; // 1 = uptrend, -1 = downtrend
  let trendStrength = 0;
  let currentDate = new Date(startDate);

  while (currentDate <= endDate) {
    const dayOfWeek = currentDate.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      currentDate.setDate(currentDate.getDate() + 1);
      currentDate.setHours(9, 15, 0, 0);
      continue;
    }

    const hours = currentDate.getHours();
    const minutes = currentDate.getMinutes();

    if (hours >= 9 && hours <= 15) {
      if (
        (hours === 9 && minutes >= 15) ||
        (hours > 9 && hours < 15) ||
        (hours === 15 && minutes <= 30)
      ) {
        // Switch trend randomly
        if (Math.random() < 0.02) {
          trend *= -1;
          trendStrength = 0;
        }

        trendStrength = Math.min(trendStrength + 0.1, 1);
        const trendImpact = trend * trendStrength * 0.001;

        const volatility = 0.0012;
        const randomChange = (Math.random() - 0.5) * basePrice * volatility;
        const trendChange = basePrice * trendImpact;

        const open = parseFloat(basePrice.toFixed(2));
        const close = parseFloat((basePrice + randomChange + trendChange).toFixed(2));

        const spread = Math.abs(close - open) * 1.5;
        const high = parseFloat(Math.max(open, close, open + spread * Math.random()).toFixed(2));
        const low = parseFloat(Math.min(open, close, open - spread * Math.random()).toFixed(2));

        const volume = Math.floor(50000 + Math.random() * 50000);

        candles.push({
          timestamp: currentDate.getTime(),
          symbol,
          expiryDate: getNextExpiry(currentDate),
          open,
          high,
          low,
          close,
          volume,
        });

        basePrice = close;
      }
    }

    currentDate = new Date(currentDate.getTime() + 5 * 60 * 1000);

    if (hours >= 15 && minutes > 30) {
      currentDate.setDate(currentDate.getDate() + 1);
      currentDate.setHours(9, 15, 0, 0);
    }
  }

  return candles;
}
