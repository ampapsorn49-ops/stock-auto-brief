/**
 * Pure technical indicator calculations, trend classification, and buy-zone evaluation.
 */

function roundTo(value, decimals = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Simple Moving Average over the most recent `period` values.
 * @param {number[]} values
 * @param {number} period
 * @returns {number|null}
 */
export function sma(values, period) {
  if (!Array.isArray(values) || values.length < period || period <= 0) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i += 1) {
    sum += values[i];
  }
  return sum / period;
}

/**
 * Exponential Moving Average series seeded with SMA of first `period` points.
 * Returns an array aligned with `values` (leading indices before `period - 1` are null).
 * @param {number[]} values
 * @param {number} period
 * @returns {(number|null)[]}
 */
export function emaSeries(values, period) {
  if (!Array.isArray(values) || values.length < period || period <= 0) {
    return Array.isArray(values) ? values.map(() => null) : [];
  }
  const result = new Array(values.length).fill(null);
  let seedSum = 0;
  for (let i = 0; i < period; i += 1) {
    seedSum += values[i];
  }
  let prevEma = seedSum / period;
  result[period - 1] = prevEma;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i += 1) {
    prevEma = values[i] * k + prevEma * (1 - k);
    result[i] = prevEma;
  }
  return result;
}

/**
 * Latest Exponential Moving Average value.
 * @param {number[]} values
 * @param {number} period
 * @returns {number|null}
 */
export function ema(values, period) {
  const series = emaSeries(values, period);
  return series.length > 0 ? series[series.length - 1] : null;
}

/**
 * Wilder's Relative Strength Index (RSI).
 * @param {number[]} values
 * @param {number} period
 * @returns {number|null}
 */
export function rsi(values, period = 14) {
  if (!Array.isArray(values) || values.length <= period || period <= 0) return null;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  for (let i = period + 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0 && avgGain === 0) return 50;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/**
 * Moving Average Convergence Divergence (MACD).
 * @param {number[]} values
 * @param {number} fast
 * @param {number} slow
 * @param {number} signal
 * @returns {{ macdLine: number, signalLine: number, histogram: number }|null}
 */
export function macd(values, fast = 12, slow = 26, signal = 9) {
  if (!Array.isArray(values) || values.length < slow + signal) return null;
  const fastSeries = emaSeries(values, fast);
  const slowSeries = emaSeries(values, slow);
  const macdValues = [];
  for (let i = 0; i < values.length; i += 1) {
    if (fastSeries[i] !== null && slowSeries[i] !== null) {
      macdValues.push(fastSeries[i] - slowSeries[i]);
    }
  }
  if (macdValues.length < signal) return null;
  const signalSeries = emaSeries(macdValues, signal);
  const macdLine = macdValues[macdValues.length - 1];
  const signalLine = signalSeries[signalSeries.length - 1];
  if (macdLine === null || signalLine === null) return null;
  return {
    macdLine,
    signalLine,
    histogram: macdLine - signalLine
  };
}

/**
 * Compute 52-week and 60-day structural price levels from OHLCV candles.
 * @param {Array<{high: number, low: number, close: number}>} candles
 */
export function computeLevels(candles) {
  if (!Array.isArray(candles) || candles.length === 0) {
    return {
      high52w: null,
      low52w: null,
      drawdownFrom52wPct: null,
      support60d: null,
      resistance60d: null
    };
  }
  const window52w = candles.slice(-252);
  const window60d = candles.slice(-60);
  const latestClose = candles[candles.length - 1].close;

  const high52w = Math.max(...window52w.map((c) => c.high ?? c.close));
  const low52w = Math.min(...window52w.map((c) => c.low ?? c.close));
  const support60d = Math.min(...window60d.map((c) => c.low ?? c.close));
  const resistance60d = Math.max(...window60d.map((c) => c.high ?? c.close));
  const drawdownFrom52wPct = high52w > 0 ? ((latestClose - high52w) / high52w) * 100 : null;

  return {
    high52w: roundTo(high52w, 2),
    low52w: roundTo(low52w, 2),
    drawdownFrom52wPct: roundTo(drawdownFrom52wPct, 2),
    support60d: roundTo(support60d, 2),
    resistance60d: roundTo(resistance60d, 2)
  };
}

/**
 * Classify trend state in Thai for medium-to-long term DCA / Buy-on-Dip investors.
 * Gracefully falls back to EMA20/EMA50 when EMA200 is unavailable (e.g., new listings like MGOL).
 */
export function classifyTrend({ price, ema20, ema50, ema200, rsi14, macdHist }) {
  if (price === null || price === undefined) {
    return {
      code: 'UNKNOWN',
      labelTh: 'ไม่มีข้อมูล',
      emoji: '⚪',
      actionHintTh: 'รอข้อมูลราคา'
    };
  }

  const isOversold = rsi14 !== null && rsi14 < 35;
  const isOverbought = rsi14 !== null && rsi14 > 70;

  if (ema200 !== null && ema50 !== null) {
    if (price > ema50 && ema50 > ema200) {
      if (isOverbought) {
        return {
          code: 'UPTREND_OVERBOUGHT',
          labelTh: 'ขาขึ้น (ตึงตัว)',
          emoji: '🟡',
          actionHintTh: 'ถือต่อ อย่ารีบไล่ราคา รอย่อค่อยเติม'
        };
      }
      if (ema20 !== null && price < ema20) {
        return {
          code: 'UPTREND_PULLBACK',
          labelTh: 'ขาขึ้นย่อพักฐาน',
          emoji: '🟢',
          actionHintTh: 'จังหวะทยอย DCA / เก็บไม้ตามแผน'
        };
      }
      return {
        code: 'UPTREND',
        labelTh: 'ขาขึ้นแข็งแกร่ง',
        emoji: '🟢',
        actionHintTh: 'แนวโน้มหลักดี ถือรันเทรนด์ / DCA ตามรอบ'
      };
    }

    if (price < ema200 && price < ema50) {
      if (isOversold) {
        return {
          code: 'DOWNTREND_OVERSOLD',
          labelTh: 'ขาลง (Oversold)',
          emoji: '🟠',
          actionHintTh: 'ขายมากเกินไป รอแท่งกลับตัวค่อยแบ่งไม้'
        };
      }
      return {
        code: 'DOWNTREND',
        labelTh: 'ขาลง / ปรับฐาน',
        emoji: '🔴',
        actionHintTh: 'เน้นรอดูฐานแนวรับ อย่าเพิ่งทุ่มก้อนใหญ่'
      };
    }

    return {
      code: 'SIDEWAY',
      labelTh: 'แกว่งออกข้าง / สร้างฐาน',
      emoji: '🟡',
      actionHintTh: 'ทยอยสะสมเฉพาะใกล้แนวรับหรือโซนที่วางไว้'
    };
  }

  // Fallback for newer assets without 200 trading days (e.g. MGOL)
  if (ema20 !== null && ema50 !== null) {
    if (price > ema20 && ema20 >= ema50) {
      return {
        code: 'UPTREND',
        labelTh: 'ขาขึ้นระยะสั้น-กลาง',
        emoji: '🟢',
        actionHintTh: 'คุมสัดส่วนเล็ก ทยอยตามจังหวะ'
      };
    }
    if (price < ema20 && price < ema50) {
      return {
        code: 'DOWNTREND',
        labelTh: isOversold ? 'อ่อนตัว (Oversold)' : 'อ่อนตัวใต้ค่าเฉลี่ย',
        emoji: isOversold ? '🟠' : '🔴',
        actionHintTh: 'รอยืนเหนือ EMA20 หรือเข้าโซนไม้ตามแผน'
      };
    }
  } else if (ema20 !== null) {
    if (price >= ema20 && (macdHist === null || macdHist >= 0)) {
      return {
        code: 'UPTREND',
        labelTh: 'ยืนเหนือ EMA20',
        emoji: '🟢',
        actionHintTh: 'โมเมนตัมระยะสั้นประคองตัวได้'
      };
    }
    if (price < ema20) {
      return {
        code: 'DOWNTREND',
        labelTh: isOversold ? 'พักตัว (Oversold)' : 'ต่ำกว่า EMA20',
        emoji: isOversold ? '🟠' : '🔴',
        actionHintTh: 'รอยืนฐานให้มั่นก่อนเข้าเพิ่ม'
      };
    }
  }

  return {
    code: 'SIDEWAY',
    labelTh: 'ทรงตัว / ข้อมูลระยะสั้น',
    emoji: '🟡',
    actionHintTh: 'รอดูความชัดเจนของฐานราคา'
  };
}

/**
 * Evaluate whether current price falls inside any configured buy tranche or how close it is.
 * @param {number|null} price
 * @param {Array<{tranche: number, label: string, min: number, max: number, allocationPct: number}>} buyZones
 * @param {{ holdOff?: boolean, holdOffReason?: string, completedTranches?: number[], trimAbove?: number|null }} options
 */
export function evaluateBuyZones(
  price,
  buyZones = [],
  { holdOff = false, holdOffReason = '', completedTranches = [], trimAbove = null } = {}
) {
  const trimTriggered =
    typeof trimAbove === 'number' && price !== null && price !== undefined && price >= trimAbove;

  if (holdOff) {
    if (trimTriggered) {
      return {
        inZone: false,
        holdOff: true,
        trimTriggered: true,
        trimAbove,
        activeTranche: null,
        nearestTranche: null,
        distanceToNearestPct: null,
        statusTextTh: `💰 ราคาทะลุเป้าแบ่งขาย (${trimAbove}) — พิจารณาลดสัดส่วนทำกำไร`
      };
    }
    return {
      inZone: false,
      holdOff: true,
      trimTriggered: false,
      trimAbove,
      activeTranche: null,
      nearestTranche: null,
      distanceToNearestPct: null,
      statusTextTh: `⛔ งดเข้าเพิ่ม: ${holdOffReason || 'เฝ้าระวังความเสี่ยง'}`
    };
  }

  if (price === null || price === undefined || !Array.isArray(buyZones) || buyZones.length === 0) {
    return {
      inZone: false,
      holdOff: false,
      trimTriggered,
      trimAbove,
      activeTranche: null,
      nearestTranche: null,
      distanceToNearestPct: null,
      statusTextTh: 'ไม่ได้ตั้งโซนซื้อ'
    };
  }

  const completedSet = new Set(Array.isArray(completedTranches) ? completedTranches : []);
  const pendingZones = buyZones.filter((z) => !completedSet.has(z.tranche));
  if (pendingZones.length === 0) {
    return {
      inZone: false,
      holdOff: false,
      trimTriggered,
      trimAbove,
      activeTranche: null,
      nearestTranche: null,
      distanceToNearestPct: null,
      statusTextTh: '✅ เก็บครบทุกไม้ตามแผนแล้ว'
    };
  }

  const activeTranche = pendingZones.find((z) => price >= z.min && price <= z.max) || null;
  if (activeTranche) {
    return {
      inZone: true,
      holdOff: false,
      trimTriggered,
      trimAbove,
      activeTranche,
      nearestTranche: activeTranche,
      distanceToNearestPct: 0,
      statusTextTh: `🎯 เข้าโซน${activeTranche.label} (${activeTranche.min}-${activeTranche.max})`
    };
  }

  let nearestTranche = pendingZones[0];
  let minDist = Infinity;
  for (const zone of pendingZones) {
    const dist = price > zone.max ? price - zone.max : zone.min - price;
    if (dist < minDist) {
      minDist = dist;
      nearestTranche = zone;
    }
  }

  const boundary = price > nearestTranche.max ? nearestTranche.max : nearestTranche.min;
  const distancePct = price > 0 ? roundTo(((boundary - price) / price) * 100, 2) : null;

  let statusTextTh;
  if (price > nearestTranche.max) {
    statusTextTh = `⏳ รออีก ${Math.abs(distancePct)}% ลงถึง${nearestTranche.label} (${nearestTranche.min}-${nearestTranche.max})`;
  } else {
    statusTextTh = `📉 ต่ำกว่าโซน ${nearestTranche.label} (${Math.abs(distancePct)}%)`;
  }

  return {
    inZone: false,
    holdOff: false,
    trimTriggered,
    trimAbove,
    activeTranche: null,
    nearestTranche,
    distanceToNearestPct: distancePct,
    statusTextTh
  };
}

/**
 * Compute full technical analysis object for a single configured asset and its historical candles.
 */
export function analyzeAsset(assetConfig, fetchResult) {
  const candles = Array.isArray(fetchResult?.candles) ? fetchResult.candles : [];
  if (candles.length === 0) {
    return {
      ...assetConfig,
      ok: false,
      error: fetchResult?.error || 'No market data',
      source: fetchResult?.source || 'none',
      price: null,
      prevClose: null,
      changeAbs: null,
      changePct: null,
      asOf: null,
      ema20: null,
      ema50: null,
      ema200: null,
      rsi14: null,
      macd: null,
      levels: computeLevels([]),
      trend: classifyTrend({ price: null }),
      buyZoneStatus: evaluateBuyZones(null, assetConfig.buyZones, {
        holdOff: Boolean(assetConfig.holdOff),
        holdOffReason: assetConfig.holdOffReason || '',
        completedTranches: assetConfig.completedTranches || [],
        trimAbove: assetConfig.trimAbove ?? null
      }),
      sparkline: []
    };
  }

  const closes = candles.map((c) => c.close);
  const latest = candles[candles.length - 1];
  const prev = candles.length >= 2 ? candles[candles.length - 2] : latest;

  const price = roundTo(latest.close, 2);
  const prevClose = roundTo(prev.close, 2);
  const changeAbs = roundTo(latest.close - prev.close, 2);
  const changePct = prev.close > 0 ? roundTo(((latest.close - prev.close) / prev.close) * 100, 2) : 0;

  const ema20Val = roundTo(ema(closes, 20), 2);
  const ema50Val = roundTo(ema(closes, 50), 2);
  const ema200Val = roundTo(ema(closes, 200), 2);
  const rsi14Val = roundTo(rsi(closes, 14), 1);
  const macdRaw = macd(closes, 12, 26, 9);
  const macdVal = macdRaw
    ? {
        macdLine: roundTo(macdRaw.macdLine, 3),
        signalLine: roundTo(macdRaw.signalLine, 3),
        histogram: roundTo(macdRaw.histogram, 3)
      }
    : null;

  const levels = computeLevels(candles);
  const trend = classifyTrend({
    price,
    ema20: ema20Val,
    ema50: ema50Val,
    ema200: ema200Val,
    rsi14: rsi14Val,
    macdHist: macdVal?.histogram ?? null
  });
  const buyZoneStatus = evaluateBuyZones(price, assetConfig.buyZones, {
    holdOff: Boolean(assetConfig.holdOff),
    holdOffReason: assetConfig.holdOffReason || '',
    completedTranches: assetConfig.completedTranches || [],
    trimAbove: assetConfig.trimAbove ?? null
  });

  return {
    ...assetConfig,
    ok: true,
    error: null,
    source: fetchResult?.source || 'unknown',
    price,
    prevClose,
    changeAbs,
    changePct,
    asOf: latest.date,
    ema20: ema20Val,
    ema50: ema50Val,
    ema200: ema200Val,
    rsi14: rsi14Val,
    macd: macdVal,
    levels,
    trend,
    buyZoneStatus,
    sparkline: closes.slice(-30).map((v) => roundTo(v, 2))
  };
}
