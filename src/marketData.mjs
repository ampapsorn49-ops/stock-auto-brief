import { getFixtureCandles } from './fixtureData.mjs';

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0'
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pickUserAgent(attempt = 0) {
  return USER_AGENTS[attempt % USER_AGENTS.length];
}

/**
 * Fetch 1 year of daily OHLCV candles from Yahoo Finance v8 chart API
 * with host rotation (query1 / query2) and exponential backoff on 429/5xx.
 */
export async function fetchYahooChart(symbol, { range = '1y', interval = '1d', maxRetries = 3 } = {}) {
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let lastError = null;

  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    const host = hosts[attempt % hosts.length];
    const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&events=div,split`;

    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': pickUserAgent(attempt),
          Accept: 'application/json, text/plain, */*',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        signal: AbortSignal.timeout(15000)
      });

      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`Yahoo HTTP ${response.status} for ${symbol}`);
        const backoff = 1200 * 2 ** attempt + Math.floor(Math.random() * 400);
        await sleep(backoff);
        continue;
      }

      if (!response.ok) {
        throw new Error(`Yahoo HTTP ${response.status} for ${symbol}`);
      }

      const payload = await response.json();
      const result = payload?.chart?.result?.[0];
      if (!result) {
        const apiErr = payload?.chart?.error?.description || 'Missing chart result';
        throw new Error(`Yahoo API error for ${symbol}: ${apiErr}`);
      }

      const timestamps = result.timestamp || [];
      const quote = result.indicators?.quote?.[0] || {};
      const adjCloseArr = result.indicators?.adjclose?.[0]?.adjclose || [];
      const candles = [];

      for (let i = 0; i < timestamps.length; i += 1) {
        const close = quote.close?.[i] ?? adjCloseArr[i];
        if (close === null || close === undefined || Number.isNaN(close)) continue;
        const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
        candles.push({
          date,
          open: quote.open?.[i] ?? close,
          high: quote.high?.[i] ?? close,
          low: quote.low?.[i] ?? close,
          close,
          volume: quote.volume?.[i] ?? 0
        });
      }

      if (candles.length === 0) {
        throw new Error(`Yahoo returned 0 valid candles for ${symbol}`);
      }

      // Sync latest regularMarketPrice for freshest intraday accuracy
      const livePrice = result.meta?.regularMarketPrice;
      if (typeof livePrice === 'number' && Number.isFinite(livePrice) && livePrice > 0) {
        const last = candles[candles.length - 1];
        if (livePrice !== last.close) {
          last.close = livePrice;
          if (livePrice > last.high) last.high = livePrice;
          if (livePrice < last.low) last.low = livePrice;
        }
      }

      return { source: `yahoo(${host.split('.')[0]})`, candles };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries - 1) {
        await sleep(1000 * (attempt + 1));
      }
    }
  }

  throw lastError || new Error(`Failed to fetch Yahoo chart for ${symbol}`);
}

/**
 * Fallback CSV provider for US equities via Stooq (no API key required).
 */
export async function fetchStooqCsv(symbol) {
  if (symbol.startsWith('^') || symbol.includes('=') || symbol.includes('.')) {
    throw new Error(`Stooq fallback not supported for ${symbol}`);
  }

  const stooqSymbol = `${symbol.toLowerCase()}.us`;
  const url = `https://stooq.com/q/d/l/?s=${encodeURIComponent(stooqSymbol)}&i=d`;
  const response = await fetch(url, {
    headers: { 'User-Agent': pickUserAgent(0) },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    throw new Error(`Stooq HTTP ${response.status} for ${symbol}`);
  }
  const text = await response.text();
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 3 || !lines[0].startsWith('Date,')) {
    throw new Error(`Stooq returned invalid CSV for ${symbol}`);
  }

  const candles = [];
  for (let i = 1; i < lines.length; i += 1) {
    const [date, openStr, highStr, lowStr, closeStr, volStr] = lines[i].split(',');
    const close = Number(closeStr);
    if (!date || Number.isNaN(close) || close <= 0) continue;
    candles.push({
      date,
      open: Number(openStr) || close,
      high: Number(highStr) || close,
      low: Number(lowStr) || close,
      close,
      volume: Number(volStr) || 0
    });
  }

  const recent = candles.slice(-260);
  if (recent.length === 0) {
    throw new Error(`Stooq returned 0 rows for ${symbol}`);
  }
  return { source: 'stooq', candles: recent };
}

function mapToTwelveDataSymbol(symbol) {
  if (symbol.endsWith('.BK')) return `${symbol.replace('.BK', '')}:SET`;
  if (symbol === 'USDTHB=X') return 'USD/THB';
  if (symbol.startsWith('^')) return null;
  if (symbol.includes('-')) return symbol.replace('-', '.');
  return symbol;
}

/**
 * Optional Twelve Data fallback when TWELVEDATA_API_KEY is configured.
 */
export async function fetchTwelveData(symbol, apiKey) {
  if (!apiKey) {
    throw new Error('TWELVEDATA_API_KEY not configured');
  }
  const tdSymbol = mapToTwelveDataSymbol(symbol);
  if (!tdSymbol) {
    throw new Error(`Twelve Data mapping skipped for index ${symbol}`);
  }

  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(tdSymbol)}&interval=1day&outputsize=260&apikey=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    throw new Error(`Twelve Data HTTP ${response.status} for ${symbol}`);
  }
  const payload = await response.json();
  if (payload.status === 'error' || !Array.isArray(payload.values)) {
    throw new Error(`Twelve Data error for ${symbol}: ${payload.message || 'Unknown error'}`);
  }

  const candles = payload.values
    .slice()
    .reverse()
    .map((bar) => ({
      date: bar.datetime,
      open: Number(bar.open),
      high: Number(bar.high),
      low: Number(bar.low),
      close: Number(bar.close),
      volume: Number(bar.volume) || 0
    }))
    .filter((c) => !Number.isNaN(c.close) && c.close > 0);

  if (candles.length === 0) {
    throw new Error(`Twelve Data returned 0 bars for ${symbol}`);
  }
  return { source: 'twelvedata', candles };
}

/**
 * Fetch candles for a single symbol using fallback chain.
 */
export async function fetchSymbolWithFallback(symbol, { useFixture = false, twelveDataApiKey = '' } = {}) {
  if (useFixture) {
    return getFixtureCandles(symbol);
  }

  const errors = [];
  try {
    return await fetchYahooChart(symbol);
  } catch (err) {
    errors.push(err.message);
  }

  try {
    return await fetchStooqCsv(symbol);
  } catch (err) {
    errors.push(err.message);
  }

  if (twelveDataApiKey) {
    try {
      return await fetchTwelveData(symbol, twelveDataApiKey);
    } catch (err) {
      errors.push(err.message);
    }
  }

  throw new Error(errors.join(' | '));
}

/**
 * Fetch market data for a specific list of assets with polite delays and per-symbol error isolation.
 */
export async function fetchAssetsMarketData(
  assets,
  { useFixture = false, twelveDataApiKey = '', delayMs = 850 } = {}
) {
  const results = new Map();
  const list = Array.isArray(assets) ? assets : [];

  for (let i = 0; i < list.length; i += 1) {
    const asset = list[i];
    if (!useFixture && i > 0 && delayMs > 0) {
      const jitter = Math.floor(Math.random() * 350);
      await sleep(delayMs + jitter);
    }

    try {
      const data = await fetchSymbolWithFallback(asset.symbol, { useFixture, twelveDataApiKey });
      results.set(asset.symbol, data);
    } catch (err) {
      results.set(asset.symbol, {
        source: 'error',
        candles: [],
        error: err.message
      });
    }
  }

  return results;
}

/**
 * Fetch market data for all indices, holdings, watchlist, and recommended assets.
 */
export async function fetchAllMarketData(config, { useFixture = false, twelveDataApiKey = '', delayMs = 850 } = {}) {
  const allAssets = [
    ...(config.indices || []),
    ...(config.holdings || []),
    ...(config.watchlist || []),
    ...(config.recommended || [])
  ];

  return fetchAssetsMarketData(allAssets, { useFixture, twelveDataApiKey, delayMs });
}
