import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeAsset } from './indicators.mjs';
import { fetchAssetsMarketData } from './marketData.mjs';
import { formatIntradayLineMessages, formatIntradayTelegramMessages } from './formatters.mjs';
import { sendLine, sendTelegram } from './notifiers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    market: 'ALL',
    dryRun: false,
    fixture: false,
    force: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--fixture') opts.fixture = true;
    else if (arg === '--force') opts.force = true;
    else if (arg.startsWith('--market=')) opts.market = arg.slice('--market='.length).toUpperCase();
    else if (arg === '--market' && argv[i + 1]) {
      opts.market = argv[i + 1].toUpperCase();
      i += 1;
    }
  }
  return opts;
}

function getBangkokDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function formatThaiTimestamp(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  return `${formatter.format(date)} น.`;
}

function getMarketLabelTh(market) {
  if (market === 'TH') return 'ระหว่างตลาดหุ้นไทยเปิด (SET)';
  if (market === 'US') return 'ระหว่างตลาดหุ้นสหรัฐฯ เปิด';
  return 'ระหว่างตลาดไทย & สหรัฐฯ เปิด';
}

function filterAssetsByMarket(assets, market) {
  return assets.filter((asset) => {
    const canAlert = !asset.holdOff || typeof asset.trimAbove === 'number';
    if (!canAlert) return false;
    if (market === 'TH') return asset.market === 'SET';
    if (market === 'US') return asset.market !== 'SET';
    return true;
  });
}

async function loadAlertState(statePath, todayBkk) {
  try {
    const raw = await fs.readFile(statePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed.date === todayBkk && Array.isArray(parsed.sentKeys)) {
      return { date: todayBkk, sentKeys: parsed.sentKeys };
    }
  } catch {
    // Missing or invalid state file resets cleanly
  }
  return { date: todayBkk, sentKeys: [] };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const configPath = path.join(ROOT_DIR, 'config', 'portfolio.json');
  const statePath = path.join(ROOT_DIR, 'state', 'alert-state.json');

  const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
  const todayBkk = getBangkokDate(new Date());
  const state = await loadAlertState(statePath, todayBkk);
  const sentSet = new Set(state.sentKeys);

  const candidates = [
    ...(config.holdings || []),
    ...(config.watchlist || []),
    ...(config.recommended || [])
  ];
  const eligible = filterAssetsByMarket(candidates, opts.market);

  console.log(
    `[Intraday] Checking ${eligible.length} eligible asset(s) | market=${opts.market} | date=${todayBkk} | dryRun=${opts.dryRun} | fixture=${opts.fixture}`
  );

  if (eligible.length === 0) {
    console.log('[Intraday] No eligible assets for this market. 0 messages sent.');
    return;
  }

  const marketMap = await fetchAssetsMarketData(eligible, {
    useFixture: opts.fixture,
    twelveDataApiKey: process.env.TWELVEDATA_API_KEY || ''
  });

  const analyzed = eligible.map((asset) => analyzeAsset(asset, marketMap.get(asset.symbol)));
  const newAlerts = [];
  const newKeys = [];

  for (const asset of analyzed) {
    if (!asset.ok) continue;
    const isBuyHit = !asset.holdOff && asset.buyZoneStatus?.inZone && asset.buyZoneStatus?.activeTranche;
    const isTrimHit = Boolean(asset.buyZoneStatus?.trimTriggered);
    if (!isBuyHit && !isTrimHit) continue;

    const key = isBuyHit
      ? `${asset.symbol}:T${asset.buyZoneStatus.activeTranche.tranche}`
      : `${asset.symbol}:TRIM`;
    if (!opts.force && sentSet.has(key)) {
      console.log(`[Intraday] Skipping duplicate alert for ${key} (already sent today).`);
      continue;
    }
    newAlerts.push({ ...asset, alertType: isBuyHit ? 'BUY' : 'TRIM' });
    newKeys.push(key);
  }

  if (newAlerts.length === 0) {
    console.log('[Intraday] No new buy-zone or trim triggers right now. Silent exit (0 messages sent).');
    return;
  }

  console.log(`[Intraday] Found ${newAlerts.length} new intraday alert(s): ${newKeys.join(', ')}`);

  const meta = {
    marketLabelTh: getMarketLabelTh(opts.market),
    generatedAtThai: formatThaiTimestamp(new Date()),
    dashboardUrl: process.env.DASHBOARD_URL || ''
  };

  const lineMessages = formatIntradayLineMessages(newAlerts, meta);
  const telegramMessages = formatIntradayTelegramMessages(newAlerts, meta);

  if (opts.dryRun) {
    const outDir = path.join(ROOT_DIR, 'output');
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'preview-intraday-line.json'), JSON.stringify(lineMessages, null, 2), 'utf8');
    await fs.writeFile(
      path.join(outDir, 'preview-intraday-telegram.txt'),
      telegramMessages.join('\n\n--- NEXT MESSAGE ---\n\n'),
      'utf8'
    );
    console.log('[Intraday Dry-Run] Wrote output/preview-intraday-line.json and output/preview-intraday-telegram.txt');
    return;
  }

  const failures = [];
  try {
    await sendLine(lineMessages, {
      channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN || '',
      userId: process.env.LINE_USER_ID || ''
    });
  } catch (err) {
    console.error(`[Intraday LINE] Error: ${err.message}`);
    failures.push(err);
  }

  try {
    await sendTelegram(telegramMessages, {
      botToken: process.env.TELEGRAM_BOT_TOKEN || '',
      chatId: process.env.TELEGRAM_CHAT_ID || ''
    });
  } catch (err) {
    console.error(`[Intraday Telegram] Error: ${err.message}`);
    failures.push(err);
  }

  if (failures.length > 0) {
    process.exitCode = 1;
    return;
  }

  // Persist deduplication state only after successful dispatch
  for (const key of newKeys) sentSet.add(key);
  const nextState = {
    date: todayBkk,
    sentKeys: Array.from(sentSet)
  };
  await fs.mkdir(path.dirname(statePath), { recursive: true });
  await fs.writeFile(statePath, `${JSON.stringify(nextState, null, 2)}\n`, 'utf8');
  console.log(`[Intraday] Updated state/alert-state.json (${nextState.sentKeys.length} key(s) recorded for ${todayBkk}).`);
}

main().catch((err) => {
  console.error('[Intraday Fatal]', err);
  process.exitCode = 1;
});
