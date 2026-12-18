/**
 * Deterministic offline fixture generator anchored around Dec 11, 2026 closing prices
 * for dry-run verification without outbound network access.
 */

const FIXTURE_PROFILES = {
  '^SET.BK': { endPrice: 1412.5, startPrice: 1355.0, days: 250, volatility: 0.008, highMult: 1.04 },
  '^GSPC': { endPrice: 7197.0, startPrice: 6350.0, days: 250, volatility: 0.009, highMult: 1.03 },
  '^IXIC': { endPrice: 24420.0, startPrice: 21450.0, days: 250, volatility: 0.012, highMult: 1.05 },
  'USDTHB=X': { endPrice: 34.13, startPrice: 33.6, days: 250, volatility: 0.004, highMult: 1.03 },
  'GULF.BK': { endPrice: 59.25, startPrice: 46.5, days: 250, volatility: 0.014, highMult: 1.16 },
  VOO: { endPrice: 660.95, startPrice: 575.0, days: 250, volatility: 0.009, highMult: 1.04 },
  NVDA: { endPrice: 137.77, startPrice: 162.0, days: 250, volatility: 0.022, highMult: 1.45 },
  TSM: { endPrice: 357.07, startPrice: 275.0, days: 250, volatility: 0.018, highMult: 1.14 },
  WDC: { endPrice: 328.5, startPrice: 148.0, days: 250, volatility: 0.025, highMult: 1.55 },
  MSFT: { endPrice: 439.2, startPrice: 495.0, days: 250, volatility: 0.014, highMult: 1.27 },
  GOOGL: { endPrice: 279.92, startPrice: 315.0, days: 250, volatility: 0.017, highMult: 1.38 },
  SNDK: { endPrice: 89.2, startPrice: 195.0, days: 250, volatility: 0.032, highMult: 2.2 },
  MGOL: { endPrice: 12.05, startPrice: 13.4, days: 42, volatility: 0.026, highMult: 1.22 },
  GLD: { endPrice: 335.09, startPrice: 270.0, days: 250, volatility: 0.011, highMult: 1.08 },
  'BRK-B': { endPrice: 566.62, startPrice: 495.0, days: 250, volatility: 0.009, highMult: 1.07 },
  XLV: { endPrice: 174.8, startPrice: 162.0, days: 250, volatility: 0.009, highMult: 1.07 },
  V: { endPrice: 423.64, startPrice: 365.0, days: 250, volatility: 0.01, highMult: 1.04 },
  WMT: { endPrice: 119.6, startPrice: 98.0, days: 250, volatility: 0.01, highMult: 1.08 }
};

function getTradingDates(count, endDateStr = '2026-12-18') {
  const dates = [];
  const cursor = new Date(`${endDateStr}T00:00:00Z`);
  while (dates.length < count) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      dates.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return dates.reverse();
}

export function getFixtureCandles(symbol) {
  const profile = FIXTURE_PROFILES[symbol] || {
    endPrice: 100,
    startPrice: 95,
    days: 250,
    volatility: 0.015,
    highMult: 1.1
  };

  const dates = getTradingDates(profile.days);
  const candles = [];
  const midIdx = Math.floor(profile.days * 0.62);
  const peakPrice = Math.max(profile.startPrice, profile.endPrice) * profile.highMult;

  for (let i = 0; i < dates.length; i += 1) {
    let base;
    if (i <= midIdx) {
      const t = midIdx === 0 ? 1 : i / midIdx;
      base = profile.startPrice + (peakPrice - profile.startPrice) * t;
    } else {
      const denom = dates.length - 1 - midIdx;
      const t = denom <= 0 ? 1 : (i - midIdx) / denom;
      base = peakPrice + (profile.endPrice - peakPrice) * t;
    }

    // Deterministic sinusoidal wave for realistic pullback/swing texture except on last day
    const wave =
      i === dates.length - 1
        ? 0
        : Math.sin(i * 0.45) * base * profile.volatility + Math.cos(i * 0.17) * base * (profile.volatility * 0.5);
    const close = Math.max(0.5, Number((base + wave).toFixed(2)));
    const spread = close * (profile.volatility * 0.9);
    const high = Number((close + spread).toFixed(2));
    const low = Number(Math.max(0.1, close - spread).toFixed(2));
    const open = i === 0 ? close : candles[i - 1].close;

    candles.push({
      date: dates[i],
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume: 1000000 + (i % 10) * 150000
    });
  }

  // Ensure exact anchor on final bar
  const last = candles[candles.length - 1];
  last.close = profile.endPrice;
  last.high = Number(Math.max(last.high, last.close * 1.01).toFixed(2));
  last.low = Number(Math.min(last.low, last.close * 0.99).toFixed(2));

  return {
    source: 'fixture',
    candles
  };
}
