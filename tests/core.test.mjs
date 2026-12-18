import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { sma, ema, rsi, macd, evaluateBuyZones, analyzeAsset } from '../src/indicators.mjs';
import { getFixtureCandles } from '../src/fixtureData.mjs';
import { buildRuleBasedSummary } from '../src/aiSummary.mjs';
import {
  escapeHtml,
  formatTelegramMessages,
  formatLineMessages,
  formatIntradayLineMessages,
  formatIntradayTelegramMessages,
  generateDashboardHtml
} from '../src/formatters.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function collectLineTextNodes(node, results = []) {
  if (!node || typeof node !== 'object') return results;
  if (Array.isArray(node)) {
    for (const item of node) collectLineTextNodes(item, results);
    return results;
  }
  if (node.type === 'text') {
    results.push(node.text);
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') collectLineTextNodes(val, results);
  }
  return results;
}

test('portfolio config target weights across 14 assets (holdings + watchlist + recommended) sum to 100%', async () => {
  const configRaw = await fs.readFile(path.join(ROOT_DIR, 'config', 'portfolio.json'), 'utf8');
  const config = JSON.parse(configRaw);
  const all = [...(config.holdings || []), ...(config.watchlist || []), ...(config.recommended || [])];
  assert.equal(all.length, 14);
  const sum = all.reduce((acc, a) => acc + Number(a.targetWeightPct || 0), 0);
  assert.equal(sum, 100);
});

test('indicators: sma, ema, rsi, macd compute accurate values and handle edge cases', () => {
  assert.equal(sma([10, 20, 30, 40], 2), 35);
  assert.equal(sma([10, 20], 5), null);

  const rising = Array.from({ length: 40 }, (_, i) => 100 + i * 2);
  const ema20 = ema(rising, 20);
  assert.ok(ema20 !== null && ema20 > 130 && ema20 < 178);

  const rsiUp = rsi(rising, 14);
  assert.equal(rsiUp, 100);

  const flat = Array.from({ length: 30 }, () => 50);
  assert.equal(rsi(flat, 14), 50);

  const macdVal = macd(rising);
  assert.ok(macdVal !== null);
  assert.ok(macdVal.macdLine > 0);
});

test('analyzeAsset handles short-history holdOff asset (MGOL < 200 days) cleanly', () => {
  const mgolConfig = {
    symbol: 'MGOL',
    display: 'MGOL',
    name: 'Leverage Shares MANGOS ETF',
    market: 'NASDAQ',
    currency: 'USD',
    targetWeightPct: 1,
    role: 'High-Risk AI/Private ETF (MANGOS)',
    holdOff: true,
    holdOffReason: 'ค่าธรรมเนียม 0.99% + ซ้ำ NVDA/GOOGL',
    buyZones: [{ tranche: 1, label: 'โซนอ้างอิง', min: 11.5, max: 12.5, allocationPct: 100 }]
  };
  const result = analyzeAsset(mgolConfig, getFixtureCandles('MGOL'));
  assert.equal(result.ok, true);
  assert.equal(result.ema200, null);
  assert.ok(result.ema20 !== null);
  assert.ok(result.rsi14 >= 0 && result.rsi14 <= 100);
  assert.equal(result.buyZoneStatus.inZone, false);
  assert.equal(result.buyZoneStatus.holdOff, true);
  assert.ok(result.buyZoneStatus.statusTextTh.includes('งดเข้าเพิ่ม'));
});

test('evaluateBuyZones detects active tranche, holdOff guardrail, and trimAbove trigger', () => {
  const zones = [
    { tranche: 1, label: 'ไม้ 1', min: 430, max: 445, allocationPct: 30 },
    { tranche: 2, label: 'ไม้ 2', min: 405, max: 425, allocationPct: 35 }
  ];

  const inside = evaluateBuyZones(439.91, zones);
  assert.equal(inside.inZone, true);
  assert.equal(inside.holdOff, false);
  assert.equal(inside.trimTriggered, false);
  assert.equal(inside.activeTranche.tranche, 1);

  const blocked = evaluateBuyZones(439.91, zones, { holdOff: true, holdOffReason: 'สัดส่วนสูงเกิน' });
  assert.equal(blocked.inZone, false);
  assert.equal(blocked.holdOff, true);
  assert.equal(blocked.trimTriggered, false);
  assert.ok(blocked.statusTextTh.includes('งดเข้าเพิ่ม'));

  const trimHit = evaluateBuyZones(96.5, [], { holdOff: true, holdOffReason: 'งดถัว', trimAbove: 95.0 });
  assert.equal(trimHit.inZone, false);
  assert.equal(trimHit.holdOff, true);
  assert.equal(trimHit.trimTriggered, true);
  assert.ok(trimHit.statusTextTh.includes('ทะลุเป้าแบ่งขาย'));

  const above = evaluateBuyZones(460, zones);
  assert.equal(above.inZone, false);
  assert.equal(above.nearestTranche.tranche, 1);
  assert.ok(above.distanceToNearestPct < 0);
  assert.ok(above.statusTextTh.includes('รออีก'));

  const below = evaluateBuyZones(390, zones);
  assert.equal(below.inZone, false);
  assert.equal(below.nearestTranche.tranche, 2);
  assert.ok(below.statusTextTh.includes('ต่ำกว่าโซน'));
});

test('formatters & summary: all 14 symbols, 4 LINE bubbles, Telegram <= 4000 chars, holdOff never triggers buy', async () => {
  assert.equal(escapeHtml('A & B <test>'), 'A &amp; B &lt;test&gt;');

  const configRaw = await fs.readFile(path.join(ROOT_DIR, 'config', 'portfolio.json'), 'utf8');
  const config = JSON.parse(configRaw);

  const report = {
    session: 'all',
    sessionLabelTh: 'สรุปรอบรวม • ตลาดไทย & สหรัฐฯ',
    generatedAtThai: '18 ธ.ค. 2569 14:58 น.',
    strategy: config.strategy,
    indices: config.indices.map((idx) => analyzeAsset(idx, getFixtureCandles(idx.symbol))),
    holdings: config.holdings.map((h) => analyzeAsset(h, getFixtureCandles(h.symbol))),
    watchlist: config.watchlist.map((w) => analyzeAsset(w, getFixtureCandles(w.symbol))),
    recommended: config.recommended.map((r) => analyzeAsset(r, getFixtureCandles(r.symbol))),
    summaryText: '',
    summaryProvider: 'rule-based'
  };
  report.summaryText = buildRuleBasedSummary(report);

  assert.ok(report.summaryText.includes('⛔ กลุ่มงดถัว/เฝ้าระวัง: SNDK, WDC, MGOL'));
  assert.ok(!report.summaryText.includes('เข้าโซนเติม: SNDK'));
  assert.ok(!report.summaryText.includes('เข้าโซนซื้อ: MGOL'));

  const expectedSymbols = [
    'GULF', 'VOO', 'MSFT', 'GOOGL', 'TSM', 'NVDA', 'SNDK', 'WDC', 'MGOL', 'GLD', 'BRK-B', 'XLV', 'V', 'WMT'
  ];

  const tgMsgs = formatTelegramMessages(report, { dashboardUrl: 'https://example.github.io/stock-auto-brief/' });
  assert.ok(tgMsgs.length >= 1);
  for (const msg of tgMsgs) {
    assert.ok(msg.length <= 4000, `Telegram chunk exceeded 4000 chars: ${msg.length}`);
  }
  const tgJoined = tgMsgs.join('\n');
  for (const sym of expectedSymbols) {
    assert.ok(tgJoined.includes(sym), `Telegram output missing ${sym}`);
  }

  const lineMsgs = formatLineMessages(report, { dashboardUrl: 'https://example.github.io/stock-auto-brief/' });
  assert.equal(lineMsgs.length, 1);
  assert.equal(lineMsgs[0].type, 'flex');
  assert.ok(lineMsgs[0].altText.length <= 400);
  assert.equal(lineMsgs[0].contents.type, 'carousel');
  assert.equal(lineMsgs[0].contents.contents.length, 4);

  const textNodes = collectLineTextNodes(lineMsgs);
  assert.ok(textNodes.length > 20);
  for (const txt of textNodes) {
    assert.equal(typeof txt, 'string');
    assert.ok(txt.trim().length > 0, 'LINE Flex text node must not be empty');
  }

  const html = generateDashboardHtml(report);
  for (const sym of expectedSymbols) {
    assert.ok(html.includes(sym), `Dashboard HTML missing ${sym}`);
  }
  assert.ok(html.includes('zone-status-caution'));
  assert.ok(html.includes('<svg'));
  assert.ok(html.includes('<polyline'));
});

test('completedTranches skips bought Tranche 1 for VOO/MSFT/GOOGL and intraday formatters handle BUY + TRIM', async () => {
  const configRaw = await fs.readFile(path.join(ROOT_DIR, 'config', 'portfolio.json'), 'utf8');
  const config = JSON.parse(configRaw);

  for (const sym of ['VOO', 'MSFT', 'GOOGL']) {
    const cfg = config.holdings.find((h) => h.symbol === sym);
    const analyzed = analyzeAsset(cfg, getFixtureCandles(sym));
    assert.equal(analyzed.buyZoneStatus.inZone, false, `${sym} should skip bought Tranche 1`);
    assert.equal(analyzed.buyZoneStatus.nearestTranche.tranche, 2, `${sym} should target Tranche 2`);
  }

  const recAlerts = config.recommended
    .map((r) => analyzeAsset(r, getFixtureCandles(r.symbol)))
    .filter((a) => a.buyZoneStatus.inZone)
    .map((a) => ({ ...a, alertType: 'BUY' }));
  assert.ok(recAlerts.length >= 1);

  const sndkCfg = config.holdings.find((h) => h.symbol === 'SNDK');
  const sndkFakeHigh = {
    source: 'test',
    candles: getFixtureCandles('SNDK').candles.map((c, idx, arr) =>
      idx === arr.length - 1 ? { ...c, close: 97.5 } : c
    )
  };
  const sndkTrim = analyzeAsset(sndkCfg, sndkFakeHigh);
  assert.equal(sndkTrim.buyZoneStatus.trimTriggered, true);

  const mixedAlerts = [...recAlerts, { ...sndkTrim, alertType: 'TRIM' }];
  const lineIntraday = formatIntradayLineMessages(mixedAlerts, {
    marketLabelTh: 'ระหว่างตลาดหุ้นสหรัฐฯ เปิด',
    generatedAtThai: '18 ธ.ค. 2569 15:00 น.',
    dashboardUrl: 'https://example.github.io/stock-auto-brief/'
  });
  assert.equal(lineIntraday.length, 1);
  assert.equal(lineIntraday[0].type, 'flex');
  assert.ok(lineIntraday[0].altText.length <= 400);
  const textNodes = collectLineTextNodes(lineIntraday);
  assert.ok(textNodes.some((t) => t.includes('แบ่งขาย')));
  for (const txt of textNodes) {
    assert.equal(typeof txt, 'string');
    assert.ok(txt.trim().length > 0, 'Intraday LINE Flex text node must not be empty');
  }

  const tgIntraday = formatIntradayTelegramMessages(mixedAlerts, {
    marketLabelTh: 'ระหว่างตลาดหุ้นสหรัฐฯ เปิด',
    generatedAtThai: '18 ธ.ค. 2569 15:00 น.',
    dashboardUrl: 'https://example.github.io/stock-auto-brief/'
  });
  assert.ok(tgIntraday.length >= 1);
  assert.ok(tgIntraday.join('\n').includes('แบ่งขาย'));
  for (const chunk of tgIntraday) {
    assert.ok(chunk.length <= 4000);
  }
});
