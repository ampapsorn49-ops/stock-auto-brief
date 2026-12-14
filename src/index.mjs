import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeAsset } from './indicators.mjs';
import { fetchAllMarketData } from './marketData.mjs';
import { generateAiSummary } from './aiSummary.mjs';
import { formatTelegramMessages, formatLineMessages, generateDashboardHtml } from './formatters.mjs';
import { sendTelegram, sendLine } from './notifiers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    session: 'all',
    dryRun: false,
    fixture: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--fixture') opts.fixture = true;
    else if (arg.startsWith('--session=')) opts.session = arg.slice('--session='.length);
    else if (arg === '--session' && argv[i + 1]) {
      opts.session = argv[i + 1];
      i += 1;
    }
  }
  return opts;
}

function getSessionLabelTh(session) {
  if (session === 'us_close') return 'รอบเช้า 07:00 น. • หลังปิดตลาดสหรัฐฯ';
  if (session === 'th_close') return 'รอบเย็น 17:30 น. • หลังปิดตลาดไทย';
  return 'สรุปรอบรวม • ตลาดไทย & สหรัฐฯ';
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

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const configPath = path.join(ROOT_DIR, 'config', 'portfolio.json');
  const configRaw = await fs.readFile(configPath, 'utf8');
  const config = JSON.parse(configRaw);

  console.log(
    `[Runner] Starting market brief | session=${opts.session} | dryRun=${opts.dryRun} | fixture=${opts.fixture}`
  );

  const marketMap = await fetchAllMarketData(config, {
    useFixture: opts.fixture,
    twelveDataApiKey: process.env.TWELVEDATA_API_KEY || ''
  });

  const indices = (config.indices || []).map((idx) => analyzeAsset(idx, marketMap.get(idx.symbol)));
  const holdings = (config.holdings || []).map((asset) => analyzeAsset(asset, marketMap.get(asset.symbol)));
  const watchlist = (config.watchlist || []).map((asset) => analyzeAsset(asset, marketMap.get(asset.symbol)));
  const recommended = (config.recommended || []).map((asset) => analyzeAsset(asset, marketMap.get(asset.symbol)));

  const report = {
    session: opts.session,
    sessionLabelTh: getSessionLabelTh(opts.session),
    generatedAtThai: formatThaiTimestamp(new Date()),
    strategy: config.strategy,
    indices,
    holdings,
    watchlist,
    recommended,
    summaryText: '',
    summaryProvider: 'rule-based'
  };

  const summary = await generateAiSummary(report, {
    apiKey: process.env.GEMINI_API_KEY || '',
    dryRun: opts.dryRun
  });
  report.summaryText = summary.text;
  report.summaryProvider = summary.provider;

  const dashboardUrl = process.env.DASHBOARD_URL || '';
  const telegramMessages = formatTelegramMessages(report, { dashboardUrl });
  const lineMessages = formatLineMessages(report, { dashboardUrl });
  const dashboardHtml = generateDashboardHtml(report);

  // Always update mobile dashboard HTML
  const docsDir = path.join(ROOT_DIR, 'docs');
  await fs.mkdir(docsDir, { recursive: true });
  await fs.writeFile(path.join(docsDir, 'index.html'), dashboardHtml, 'utf8');
  console.log('[Dashboard] Updated docs/index.html');

  if (opts.dryRun) {
    const outDir = path.join(ROOT_DIR, 'output');
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(
      path.join(outDir, 'preview-telegram.txt'),
      telegramMessages.join('\n\n--- NEXT MESSAGE ---\n\n'),
      'utf8'
    );
    await fs.writeFile(path.join(outDir, 'preview-line.json'), JSON.stringify(lineMessages, null, 2), 'utf8');
    console.log('[Dry-Run] Wrote output/preview-telegram.txt and output/preview-line.json');
    return;
  }

  const failures = [];

  try {
    await sendTelegram(telegramMessages, {
      botToken: process.env.TELEGRAM_BOT_TOKEN || '',
      chatId: process.env.TELEGRAM_CHAT_ID || ''
    });
  } catch (err) {
    console.error(`[Telegram] Error: ${err.message}`);
    failures.push(err);
  }

  try {
    await sendLine(lineMessages, {
      channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN || '',
      userId: process.env.LINE_USER_ID || ''
    });
  } catch (err) {
    console.error(`[LINE] Error: ${err.message}`);
    failures.push(err);
  }

  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[Fatal]', err);
  process.exitCode = 1;
});
