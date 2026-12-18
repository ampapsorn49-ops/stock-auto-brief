/**
 * Message formatters for Telegram HTML, LINE OA Flex Carousel, and mobile HTML Dashboard.
 */

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeText(value, fallback = '-') {
  const s = String(value ?? '').trim();
  return s.length > 0 ? s : fallback;
}

function formatPrice(val, currency = 'USD') {
  if (val === null || val === undefined || Number.isNaN(val)) return '-';
  const formatted = val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  if (currency === 'THB') return `฿${formatted}`;
  if (currency === 'USD') return `$${formatted}`;
  return formatted;
}

function formatIndexValue(val) {
  if (val === null || val === undefined || Number.isNaN(val)) return '-';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatSignedPct(val) {
  if (val === null || val === undefined || Number.isNaN(val)) return '-';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

function changeIcon(val) {
  if (val === null || val === undefined || Number.isNaN(val)) return '⚪';
  if (val > 0) return '🟢';
  if (val < 0) return '🔴';
  return '⚪';
}

function isValidHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\/\S+$/i.test(url.trim());
}

/**
 * Split a list of lines into chunks each <= maxLen characters.
 */
function splitByLength(text, maxLen = 4000) {
  if (text.length <= maxLen) return [text];
  const lines = text.split('\n');
  const chunks = [];
  let current = '';

  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length <= maxLen) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      if (line.length <= maxLen) {
        current = line;
      } else {
        // Hard-split extraordinarily long single line
        for (let i = 0; i < line.length; i += maxLen) {
          chunks.push(line.slice(i, i + maxLen));
        }
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function formatTelegramAssetBlock(asset, { includeBuyZone = false } = {}) {
  if (!asset.ok) {
    return `• <b>${escapeHtml(asset.display)}</b>: ⚠️ ดึงข้อมูลไม่สำเร็จ (${escapeHtml(asset.error)})`;
  }

  const icon = changeIcon(asset.changePct);
  const priceStr = formatPrice(asset.price, asset.currency);
  const chgStr = formatSignedPct(asset.changePct);
  const rsiStr = asset.rsi14 !== null ? `RSI ${asset.rsi14}` : 'RSI -';
  const emaRef = asset.ema200 !== null ? `EMA200: ${formatPrice(asset.ema200, asset.currency)}` : `EMA20: ${formatPrice(asset.ema20, asset.currency)}`;
  const srStr =
    asset.levels?.support60d !== null && asset.levels?.resistance60d !== null
      ? `รับ/ต้าน: ${asset.levels.support60d}/${asset.levels.resistance60d}`
      : '';

  const lines = [
    `${icon} <b>${escapeHtml(asset.display)}</b> (${escapeHtml(asset.market)}) — <b>${escapeHtml(priceStr)}</b> (${escapeHtml(chgStr)})`,
    `   ${escapeHtml(asset.trend.emoji)} ${escapeHtml(asset.trend.labelTh)} | ${escapeHtml(rsiStr)} | ${escapeHtml(emaRef)}`,
    `   ${srStr ? `${escapeHtml(srStr)} | ` : ''}เป้าพอร์ต ${asset.targetWeightPct}%`
  ];

  if (includeBuyZone && asset.buyZoneStatus) {
    lines.push(`   ${escapeHtml(asset.buyZoneStatus.statusTextTh)}`);
  }

  return lines.join('\n');
}

/**
 * Format Telegram HTML messages (array of strings <= 4000 chars each).
 */
export function formatTelegramMessages(report, { dashboardUrl = '' } = {}) {
  const header = [
    `📈 <b>สรุปตลาด &amp; พอร์ตลงทุน (${escapeHtml(report.sessionLabelTh)})</b>`,
    `🕒 อัปเดต: ${escapeHtml(report.generatedAtThai)}`,
    `🎯 สไตล์: ${escapeHtml(report.strategy)}`
  ].join('\n');

  const macroLines = (report.indices || []).map((idx) => {
    if (!idx.ok) return `• ${escapeHtml(idx.display)}: -`;
    return `${changeIcon(idx.changePct)} <b>${escapeHtml(idx.display)}</b>: ${escapeHtml(formatIndexValue(idx.price))} (${escapeHtml(formatSignedPct(idx.changePct))})`;
  });

  const activeHoldings = (report.holdings || []).filter((a) => !a.holdOff);
  const recommendedList = report.recommended || [];
  const cautionList = [
    ...(report.holdings || []).filter((a) => a.holdOff),
    ...(report.watchlist || [])
  ];

  const activeHoldingsBlock = activeHoldings.map((a) => formatTelegramAssetBlock(a, { includeBuyZone: true })).join('\n\n');
  const recommendedBlock = recommendedList.map((a) => formatTelegramAssetBlock(a, { includeBuyZone: true })).join('\n\n');
  const cautionBlock = cautionList.map((a) => formatTelegramAssetBlock(a, { includeBuyZone: true })).join('\n\n');

  const summaryBlock = [
    `💡 <b>สรุปประเด็นสำคัญ</b>`,
    escapeHtml(report.summaryText)
  ].join('\n');

  const footer = isValidHttpUrl(dashboardUrl)
    ? `\n📱 <a href="${escapeHtml(dashboardUrl.trim())}">เปิดดู Dashboard กราฟบนมือถือ</a>`
    : '';

  const sections = [
    header,
    '',
    '🌐 <b>ภาพรวมตลาด</b>',
    macroLines.join('\n'),
    '',
    `💼 <b>หุ้นหลักที่ถืออยู่ (${activeHoldings.length} ตัว)</b>`,
    activeHoldingsBlock
  ];

  if (recommendedList.length > 0) {
    sections.push('', `🌿 <b>ตัวแนะนำนอกกลุ่ม AI (${recommendedList.length} ตัว)</b>`, recommendedBlock);
  }

  if (cautionList.length > 0) {
    sections.push('', `⛔ <b>กลุ่มเฝ้าระวัง / งดถัว (${cautionList.length} ตัว)</b>`, cautionBlock);
  }

  sections.push('', summaryBlock);
  if (footer) sections.push(footer);

  const fullText = sections.join('\n');

  return splitByLength(fullText, 4000);
}

function buildLineStockRow(asset, { showBuyZone = false } = {}) {
  const priceText = asset.ok ? formatPrice(asset.price, asset.currency) : 'N/A';
  const chgText = asset.ok ? formatSignedPct(asset.changePct) : '-';
  const chgColor = !asset.ok ? '#94a3b8' : asset.changePct > 0 ? '#16a34a' : asset.changePct < 0 ? '#dc2626' : '#475569';
  const rsiText = asset.ok && asset.rsi14 !== null ? `RSI ${asset.rsi14}` : 'RSI -';
  const trendText = asset.ok ? `${asset.trend.emoji} ${asset.trend.labelTh}` : '⚠️ ดึงข้อมูลไม่สำเร็จ';

  const contents = [
    {
      type: 'box',
      layout: 'horizontal',
      contents: [
        {
          type: 'text',
          text: safeText(`${asset.display} (${asset.targetWeightPct}%)`),
          weight: 'bold',
          size: 'sm',
          color: '#0f172a',
          flex: 3
        },
        {
          type: 'text',
          text: safeText(priceText),
          weight: 'bold',
          size: 'sm',
          color: '#0f172a',
          align: 'end',
          flex: 2
        },
        {
          type: 'text',
          text: safeText(chgText),
          size: 'xs',
          weight: 'bold',
          color: chgColor,
          align: 'end',
          flex: 2
        }
      ]
    },
    {
      type: 'text',
      text: safeText(`${trendText} • ${rsiText}`),
      size: 'xs',
      color: '#475569',
      wrap: true,
      margin: 'xs'
    }
  ];

  if (showBuyZone && asset.ok && asset.buyZoneStatus) {
    const isTrim = Boolean(asset.buyZoneStatus.trimTriggered);
    const isHoldOff = Boolean(asset.buyZoneStatus.holdOff);
    const isHit = Boolean(asset.buyZoneStatus.inZone);
    contents.push({
      type: 'text',
      text: safeText(asset.buyZoneStatus.statusTextTh),
      size: 'xs',
      weight: isHit || isHoldOff || isTrim ? 'bold' : 'regular',
      color: isTrim ? '#b45309' : isHoldOff ? '#dc2626' : isHit ? '#0284c7' : '#64748b',
      wrap: true,
      margin: 'xs'
    });
  }

  return {
    type: 'box',
    layout: 'vertical',
    paddingTop: '8px',
    paddingBottom: '8px',
    contents
  };
}

function interleaveSeparators(rows) {
  const result = [];
  rows.forEach((row, idx) => {
    if (idx > 0) result.push({ type: 'separator', margin: 'xs', color: '#e2e8f0' });
    result.push(row);
  });
  return result;
}

/**
 * Format LINE Messaging API Flex Carousel (4 bubbles: Overview, Core Holdings, Recommended, Caution/Hold-Off).
 * Ensures every text node is non-empty and altText <= 400 chars.
 */
export function formatLineMessages(report, { dashboardUrl = '' } = {}) {
  const macroRows = (report.indices || []).map((idx) => ({
    type: 'box',
    layout: 'horizontal',
    margin: 'sm',
    contents: [
      { type: 'text', text: safeText(idx.display), size: 'sm', color: '#334155', flex: 3 },
      {
        type: 'text',
        text: safeText(idx.ok ? formatIndexValue(idx.price) : '-'),
        size: 'sm',
        weight: 'bold',
        color: '#0f172a',
        align: 'end',
        flex: 3
      },
      {
        type: 'text',
        text: safeText(idx.ok ? formatSignedPct(idx.changePct) : '-'),
        size: 'xs',
        weight: 'bold',
        color: !idx.ok ? '#94a3b8' : idx.changePct > 0 ? '#16a34a' : idx.changePct < 0 ? '#dc2626' : '#475569',
        align: 'end',
        flex: 2
      }
    ]
  }));

  const overviewBubble = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#0f172a',
      paddingAll: '14px',
      contents: [
        {
          type: 'text',
          text: safeText(`📊 ${report.sessionLabelTh}`),
          color: '#ffffff',
          weight: 'bold',
          size: 'md',
          wrap: true
        },
        {
          type: 'text',
          text: safeText(report.generatedAtThai),
          color: '#94a3b8',
          size: 'xs',
          margin: 'xs',
          wrap: true
        }
      ]
    },
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: [
        { type: 'text', text: 'ดัชนีตลาดสำคัญ', weight: 'bold', size: 'sm', color: '#0f172a' },
        ...macroRows,
        { type: 'separator', margin: 'md' },
        { type: 'text', text: 'สรุปสำคัญวันนี้', weight: 'bold', size: 'sm', color: '#0f172a', margin: 'sm' },
        {
          type: 'text',
          text: safeText(report.summaryText),
          size: 'xs',
          color: '#334155',
          wrap: true
        }
      ]
    }
  };

  if (isValidHttpUrl(dashboardUrl)) {
    overviewBubble.footer = {
      type: 'box',
      layout: 'vertical',
      contents: [
        {
          type: 'button',
          style: 'primary',
          color: '#0284c7',
          height: 'sm',
          action: {
            type: 'uri',
            label: 'เปิดดูกราฟบนมือถือ',
            uri: dashboardUrl.trim()
          }
        }
      ]
    };
  }

  const activeHoldings = (report.holdings || []).filter((a) => !a.holdOff);
  const recommendedList = report.recommended || [];
  const cautionList = [
    ...(report.holdings || []).filter((a) => a.holdOff),
    ...(report.watchlist || [])
  ];

  const holdingsBubble = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#1e293b',
      paddingAll: '14px',
      contents: [
        {
          type: 'text',
          text: safeText(`💼 หุ้นหลักที่ถืออยู่ (${activeHoldings.length} ตัว)`),
          color: '#ffffff',
          weight: 'bold',
          size: 'md'
        },
        {
          type: 'text',
          text: 'ติดตามเทรนด์, RSI และโซนเติมไม้',
          color: '#cbd5e1',
          size: 'xs',
          margin: 'xs'
        }
      ]
    },
    body: {
      type: 'box',
      layout: 'vertical',
      contents:
        activeHoldings.length > 0
          ? interleaveSeparators(activeHoldings.map((a) => buildLineStockRow(a, { showBuyZone: true })))
          : [{ type: 'text', text: 'ไม่มีรายการ', size: 'sm', color: '#64748b' }]
    }
  };

  const recommendedBubble = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#065f46',
      paddingAll: '14px',
      contents: [
        {
          type: 'text',
          text: safeText(`🌿 ตัวแนะนำนอกกลุ่ม AI (${recommendedList.length} ตัว)`),
          color: '#ffffff',
          weight: 'bold',
          size: 'md'
        },
        {
          type: 'text',
          text: 'กระจายความเสี่ยงสู่ทองคำ/สุขภาพ/การเงิน/ค้าปลีก',
          color: '#a7f3d0',
          size: 'xs',
          margin: 'xs',
          wrap: true
        }
      ]
    },
    body: {
      type: 'box',
      layout: 'vertical',
      contents:
        recommendedList.length > 0
          ? interleaveSeparators(recommendedList.map((a) => buildLineStockRow(a, { showBuyZone: true })))
          : [{ type: 'text', text: 'ไม่มีรายการแนะนำ', size: 'sm', color: '#64748b' }]
    }
  };

  const cautionBubble = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#7f1d1d',
      paddingAll: '14px',
      contents: [
        {
          type: 'text',
          text: safeText(`⛔ กลุ่มเฝ้าระวัง / งดถัว (${cautionList.length} ตัว)`),
          color: '#ffffff',
          weight: 'bold',
          size: 'md'
        },
        {
          type: 'text',
          text: 'ดูแนวโน้มและรอสร้างฐาน ยังไม่ควรเติม',
          color: '#fecaca',
          size: 'xs',
          margin: 'xs'
        }
      ]
    },
    body: {
      type: 'box',
      layout: 'vertical',
      contents:
        cautionList.length > 0
          ? interleaveSeparators(cautionList.map((a) => buildLineStockRow(a, { showBuyZone: true })))
          : [{ type: 'text', text: 'ไม่มีรายการเฝ้าระวัง', size: 'sm', color: '#64748b' }]
    }
  };

  const rawAlt = `สรุปตลาด (${report.sessionLabelTh}) | อัปเดต ${report.generatedAtThai}`;
  const altText = rawAlt.length > 380 ? `${rawAlt.slice(0, 377)}...` : rawAlt;

  return [
    {
      type: 'flex',
      altText,
      contents: {
        type: 'carousel',
        contents: [overviewBubble, holdingsBubble, recommendedBubble, cautionBubble]
      }
    }
  ];
}

/**
 * Format 1 combined LINE Flex Bubble for Smart Intraday Buy-Zone Alerts.
 */
export function formatIntradayLineMessages(
  alerts,
  { marketLabelTh = 'ตลาดเปิด', generatedAtThai = '-', dashboardUrl = '' } = {}
) {
  const rows = alerts.map((asset) => {
    const isTrim = asset.alertType === 'TRIM' || Boolean(asset.buyZoneStatus?.trimTriggered);
    const tranche = asset.buyZoneStatus?.activeTranche;
    const zoneDesc = isTrim
      ? `💰 ถึงเป้าแบ่งขาย/ลดสัดส่วน (> ${asset.buyZoneStatus?.trimAbove ?? asset.trimAbove})`
      : tranche
        ? `🎯 ${tranche.label} (${tranche.min}–${tranche.max}) • แบ่ง ${tranche.allocationPct}%`
        : safeText(asset.buyZoneStatus?.statusTextTh);
    const chgColor = asset.changePct > 0 ? '#16a34a' : asset.changePct < 0 ? '#dc2626' : '#475569';
    const rsiStr = asset.rsi14 !== null ? `RSI ${asset.rsi14}` : 'RSI -';

    return {
      type: 'box',
      layout: 'vertical',
      paddingTop: '8px',
      paddingBottom: '8px',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          contents: [
            {
              type: 'text',
              text: safeText(`${asset.display} (${asset.market})`),
              weight: 'bold',
              size: 'sm',
              color: '#0f172a',
              flex: 3
            },
            {
              type: 'text',
              text: safeText(formatPrice(asset.price, asset.currency)),
              weight: 'bold',
              size: 'sm',
              color: '#0f172a',
              align: 'end',
              flex: 2
            },
            {
              type: 'text',
              text: safeText(formatSignedPct(asset.changePct)),
              size: 'xs',
              weight: 'bold',
              color: chgColor,
              align: 'end',
              flex: 2
            }
          ]
        },
        {
          type: 'text',
          text: safeText(zoneDesc),
          size: 'xs',
          weight: 'bold',
          color: isTrim ? '#b45309' : '#0284c7',
          wrap: true,
          margin: 'xs'
        },
        {
          type: 'text',
          text: safeText(`${asset.trend?.emoji || '⚪'} ${asset.trend?.labelTh || '-'} • ${rsiStr}`),
          size: 'xs',
          color: '#475569',
          wrap: true,
          margin: 'xs'
        }
      ]
    };
  });

  const hasTrim = alerts.some((a) => a.alertType === 'TRIM' || a.buyZoneStatus?.trimTriggered);
  const hasBuy = alerts.some((a) => a.alertType !== 'TRIM' && !a.buyZoneStatus?.trimTriggered);
  const headerTitle =
    hasTrim && hasBuy
      ? `🚨 แจ้งเตือนด่วน! โซนซื้อ & แบ่งขาย (${alerts.length} ตัว)`
      : hasTrim
        ? `💰 แจ้งเตือน! ถึงเป้าแบ่งขายลดสัดส่วน (${alerts.length} ตัว)`
        : `🚨 แจ้งเตือนด่วน! เข้าโซนซื้อ (${alerts.length} ตัว)`;

  const bubble = {
    type: 'bubble',
    size: 'mega',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#b45309',
      paddingAll: '14px',
      contents: [
        {
          type: 'text',
          text: safeText(headerTitle),
          color: '#ffffff',
          weight: 'bold',
          size: 'md',
          wrap: true
        },
        {
          type: 'text',
          text: safeText(`${marketLabelTh} • ${generatedAtThai}`),
          color: '#fef3c7',
          size: 'xs',
          margin: 'xs',
          wrap: true
        }
      ]
    },
    body: {
      type: 'box',
      layout: 'vertical',
      contents: [
        ...interleaveSeparators(rows),
        { type: 'separator', margin: 'md', color: '#e2e8f0' },
        {
          type: 'text',
          text: '💡 ตรวจสอบว่าไม้นี้ยังไม่ได้ซื้อ และไม่เกินสัดส่วนเป้าก่อนกดสั่งซื้อ',
          size: 'xs',
          color: '#475569',
          wrap: true,
          margin: 'md'
        }
      ]
    }
  };

  if (isValidHttpUrl(dashboardUrl)) {
    bubble.footer = {
      type: 'box',
      layout: 'vertical',
      contents: [
        {
          type: 'button',
          style: 'primary',
          color: '#0284c7',
          height: 'sm',
          action: {
            type: 'uri',
            label: 'เปิดดูกราฟบนมือถือ',
            uri: dashboardUrl.trim()
          }
        }
      ]
    };
  }

  const symbolList = alerts.map((a) => a.display).join(', ');
  const rawAlt = `🚨 เข้าโซนซื้อ: ${symbolList} (${generatedAtThai})`;
  const altText = rawAlt.length > 380 ? `${rawAlt.slice(0, 377)}...` : rawAlt;

  return [
    {
      type: 'flex',
      altText,
      contents: bubble
    }
  ];
}

/**
 * Format Telegram HTML messages for Smart Intraday Buy-Zone Alerts.
 */
export function formatIntradayTelegramMessages(
  alerts,
  { marketLabelTh = 'ตลาดเปิด', generatedAtThai = '-', dashboardUrl = '' } = {}
) {
  const header = [
    `🚨 <b>แจ้งเตือนด่วน! ราคาเข้าโซนซื้อ (${alerts.length} ตัว)</b>`,
    `🕒 ${escapeHtml(marketLabelTh)} • ${escapeHtml(generatedAtThai)}`
  ].join('\n');

  const items = alerts.map((asset) => {
    const isTrim = asset.alertType === 'TRIM' || Boolean(asset.buyZoneStatus?.trimTriggered);
    const tranche = asset.buyZoneStatus?.activeTranche;
    const priceStr = formatPrice(asset.price, asset.currency);
    const chgStr = formatSignedPct(asset.changePct);
    const rsiStr = asset.rsi14 !== null ? `RSI ${asset.rsi14}` : 'RSI -';
    const zoneLine = isTrim
      ? `💰 ถึงเป้าแบ่งขาย/ลดสัดส่วน (> ${asset.buyZoneStatus?.trimAbove ?? asset.trimAbove})`
      : tranche
        ? `🎯 เข้าโซน: <b>${escapeHtml(tranche.label)}</b> (${tranche.min}–${tranche.max}) • แบ่ง ${tranche.allocationPct}%`
        : escapeHtml(asset.buyZoneStatus?.statusTextTh || '-');

    return [
      `${changeIcon(asset.changePct)} <b>${escapeHtml(asset.display)}</b> (${escapeHtml(asset.market)}) — <b>${escapeHtml(priceStr)}</b> (${escapeHtml(chgStr)})`,
      `   ${zoneLine}`,
      `   ${escapeHtml(asset.trend?.emoji || '⚪')} ${escapeHtml(asset.trend?.labelTh || '-')} | ${escapeHtml(rsiStr)} | เป้าพอร์ต ${asset.targetWeightPct}%`
    ].join('\n');
  });

  const footer = [
    '💡 <i>เช็กว่าไม้นี้ยังไม่ได้ซื้อก่อนกดคำสั่ง</i>',
    isValidHttpUrl(dashboardUrl)
      ? `📱 <a href="${escapeHtml(dashboardUrl.trim())}">เปิดดู Dashboard กราฟบนมือถือ</a>`
      : ''
  ]
    .filter(Boolean)
    .join('\n');

  const fullText = [header, '', items.join('\n\n'), '', footer].join('\n');
  return splitByLength(fullText, 4000);
}

function buildSparklineSvg(values, isPositive) {
  if (!Array.isArray(values) || values.length < 2) {
    return '<svg viewBox="0 0 120 34" class="spark"><line x1="0" y1="17" x2="120" y2="17" stroke="#475569" stroke-width="1.5" stroke-dasharray="3 3"/></svg>';
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const width = 120;
  const height = 34;
  const pad = 3;

  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - pad - ((v - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const color = isPositive ? '#22c55e' : '#ef4444';
  return `<svg viewBox="0 0 ${width} ${height}" class="spark" preserveAspectRatio="none"><polyline fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${points}"/></svg>`;
}

function renderDashboardCard(asset) {
  const badgeClass = !asset.ok
    ? 'badge-neutral'
    : asset.changePct > 0
      ? 'badge-up'
      : asset.changePct < 0
        ? 'badge-down'
        : 'badge-neutral';
  const priceDisplay = asset.ok ? formatPrice(asset.price, asset.currency) : 'N/A';
  const chgDisplay = asset.ok ? formatSignedPct(asset.changePct) : '-';
  const sparkSvg = buildSparklineSvg(asset.sparkline, (asset.changePct ?? 0) >= 0);

  const zonesHtml = (asset.buyZones || [])
    .map((z) => {
      const active = asset.buyZoneStatus?.activeTranche?.tranche === z.tranche;
      return `<div class="zone-pill ${active ? 'zone-active' : ''}"><span>${escapeHtml(z.label)}</span><span>${z.min}–${z.max} (${z.allocationPct}%)</span></div>`;
    })
    .join('');

  return `
  <article class="card">
    <div class="card-top">
      <div>
        <div class="symbol-row">
          <span class="symbol">${escapeHtml(asset.display)}</span>
          <span class="market-tag">${escapeHtml(asset.market)}</span>
          <span class="weight-tag">เป้า ${asset.targetWeightPct}%</span>
        </div>
        <div class="asset-name">${escapeHtml(asset.name)}</div>
        <div class="asset-role">${escapeHtml(asset.role)}</div>
      </div>
      <div class="price-col">
        <div class="price">${escapeHtml(priceDisplay)}</div>
        <span class="badge ${badgeClass}">${escapeHtml(chgDisplay)}</span>
      </div>
    </div>

    <div class="spark-row">
      ${sparkSvg}
      <div class="trend-box">
        <div class="trend-label">${escapeHtml(asset.trend?.emoji || '⚪')} ${escapeHtml(asset.trend?.labelTh || '-')}</div>
        <div class="trend-hint">${escapeHtml(asset.trend?.actionHintTh || '-')}</div>
      </div>
    </div>

    <div class="metrics-grid">
      <div><span>RSI (14)</span><strong>${asset.rsi14 !== null ? asset.rsi14 : '-'}</strong></div>
      <div><span>EMA 20</span><strong>${asset.ema20 !== null ? escapeHtml(formatPrice(asset.ema20, asset.currency)) : '-'}</strong></div>
      <div><span>EMA 50</span><strong>${asset.ema50 !== null ? escapeHtml(formatPrice(asset.ema50, asset.currency)) : '-'}</strong></div>
      <div><span>EMA 200</span><strong>${asset.ema200 !== null ? escapeHtml(formatPrice(asset.ema200, asset.currency)) : '-'}</strong></div>
      <div><span>รับ 60D</span><strong>${asset.levels?.support60d !== null ? escapeHtml(formatPrice(asset.levels.support60d, asset.currency)) : '-'}</strong></div>
      <div><span>ต้าน 60D</span><strong>${asset.levels?.resistance60d !== null ? escapeHtml(formatPrice(asset.levels.resistance60d, asset.currency)) : '-'}</strong></div>
    </div>

    ${
      asset.buyZoneStatus
        ? `<div class="zone-status ${
            asset.buyZoneStatus.holdOff
              ? 'zone-status-caution'
              : asset.buyZoneStatus.inZone
                ? 'zone-status-hit'
                : ''
          }">${escapeHtml(asset.buyZoneStatus.statusTextTh)}</div>`
        : ''
    }
    ${zonesHtml ? `<div class="zones-list">${zonesHtml}</div>` : ''}
  </article>`;
}

/**
 * Generate a self-contained, mobile-first HTML dashboard (`docs/index.html`).
 */
export function generateDashboardHtml(report) {
  const macroCards = (report.indices || [])
    .map((idx) => {
      const cls = !idx.ok ? 'neutral' : idx.changePct > 0 ? 'up' : idx.changePct < 0 ? 'down' : 'neutral';
      return `<div class="macro-item">
        <div class="macro-name">${escapeHtml(idx.display)}</div>
        <div class="macro-val">${idx.ok ? escapeHtml(formatIndexValue(idx.price)) : '-'}</div>
        <div class="macro-chg ${cls}">${idx.ok ? escapeHtml(formatSignedPct(idx.changePct)) : '-'}</div>
      </div>`;
    })
    .join('');

  const allAssets = [
    ...(report.holdings || []),
    ...(report.recommended || []),
    ...(report.watchlist || [])
  ];
  const allocationBar = allAssets
    .map(
      (a, i) =>
        `<div class="alloc-seg c${i % 8}" style="width:${a.targetWeightPct}%" title="${escapeHtml(a.display)} ${a.targetWeightPct}%"></div>`
    )
    .join('');

  const allocationLegend = allAssets
    .map(
      (a, i) =>
        `<span class="legend-item"><i class="dot c${i % 8}"></i>${escapeHtml(a.display)} ${a.targetWeightPct}%</span>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Portfolio &amp; Market Auto Brief</title>
  <style>
    :root {
      --bg: #0b1120;
      --card: #111827;
      --card-border: #1e293b;
      --text: #f8fafc;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --up: #22c55e;
      --down: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Thai", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.45;
      padding: 16px;
    }
    .container { max-width: 960px; margin: 0 auto; }
    header { margin-bottom: 16px; }
    h1 { font-size: 1.35rem; margin: 0 0 4px; }
    .subtitle { color: var(--muted); font-size: 0.85rem; }
    .macro-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 10px;
      margin: 14px 0;
    }
    .macro-item {
      background: var(--card);
      border: 1px solid var(--card-border);
      border-radius: 12px;
      padding: 10px 12px;
    }
    .macro-name { font-size: 0.75rem; color: var(--muted); }
    .macro-val { font-size: 1.05rem; font-weight: 700; margin-top: 2px; }
    .macro-chg { font-size: 0.8rem; font-weight: 600; }
    .up { color: var(--up); }
    .down { color: var(--down); }
    .neutral { color: var(--muted); }
    .summary-box {
      background: linear-gradient(135deg, #0f172a, #172554);
      border: 1px solid #1d4ed8;
      border-radius: 14px;
      padding: 14px 16px;
      margin-bottom: 18px;
      white-space: pre-line;
      font-size: 0.9rem;
    }
    .summary-title { font-weight: 700; color: #93c5fd; margin-bottom: 6px; }
    .alloc-wrap {
      background: var(--card);
      border: 1px solid var(--card-border);
      border-radius: 14px;
      padding: 14px;
      margin-bottom: 20px;
    }
    .alloc-bar {
      display: flex;
      height: 12px;
      border-radius: 999px;
      overflow: hidden;
      margin: 10px 0;
    }
    .alloc-legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 0.78rem; color: var(--muted); }
    .legend-item { display: inline-flex; align-items: center; gap: 5px; }
    .dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
    .c0 { background: #38bdf8; } .c1 { background: #22c55e; } .c2 { background: #a855f7; } .c3 { background: #f59e0b; }
    .c4 { background: #3b82f6; } .c5 { background: #ec4899; } .c6 { background: #14b8a6; } .c7 { background: #ef4444; }
    h2 { font-size: 1.1rem; margin: 22px 0 10px; color: #e2e8f0; }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
      gap: 14px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--card-border);
      border-radius: 14px;
      padding: 14px;
    }
    .card-top { display: flex; justify-content: space-between; gap: 10px; }
    .symbol-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .symbol { font-size: 1.1rem; font-weight: 800; }
    .market-tag, .weight-tag {
      font-size: 0.7rem;
      padding: 2px 7px;
      border-radius: 999px;
      background: #1e293b;
      color: #cbd5e1;
    }
    .weight-tag { background: #0c4a6e; color: #bae6fd; }
    .asset-name { font-size: 0.82rem; color: var(--muted); margin-top: 2px; }
    .asset-role { font-size: 0.74rem; color: #64748b; }
    .price-col { text-align: right; }
    .price { font-size: 1.1rem; font-weight: 800; }
    .badge {
      display: inline-block;
      font-size: 0.76rem;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 8px;
      margin-top: 3px;
    }
    .badge-up { background: rgba(34, 197, 94, 0.16); color: #4ade80; }
    .badge-down { background: rgba(239, 68, 68, 0.16); color: #f87171; }
    .badge-neutral { background: rgba(148, 163, 184, 0.16); color: #cbd5e1; }
    .spark-row { display: flex; align-items: center; gap: 12px; margin: 12px 0; }
    .spark { width: 110px; height: 34px; flex-shrink: 0; }
    .trend-label { font-size: 0.84rem; font-weight: 700; }
    .trend-hint { font-size: 0.75rem; color: var(--muted); }
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      background: #0f172a;
      border-radius: 10px;
      padding: 8px 10px;
      font-size: 0.75rem;
    }
    .metrics-grid span { display: block; color: var(--muted); font-size: 0.68rem; }
    .zone-status {
      margin-top: 10px;
      padding: 7px 10px;
      border-radius: 8px;
      background: #1e293b;
      font-size: 0.78rem;
      color: #cbd5e1;
    }
    .zone-status-hit { background: rgba(14, 165, 233, 0.2); border: 1px solid #0284c7; color: #7dd3fc; font-weight: 600; }
    .zone-status-caution { background: rgba(239, 68, 68, 0.16); border: 1px solid #dc2626; color: #fca5a5; font-weight: 600; }
    .zones-list { margin-top: 8px; display: flex; flex-direction: column; gap: 4px; }
    .zone-pill {
      display: flex;
      justify-content: space-between;
      font-size: 0.72rem;
      color: var(--muted);
      padding: 3px 8px;
      border-radius: 6px;
      background: rgba(15, 23, 42, 0.7);
    }
    .zone-active { background: rgba(34, 197, 94, 0.16); color: #86efac; font-weight: 700; }
    footer { text-align: center; color: #64748b; font-size: 0.75rem; margin: 28px 0 12px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>📈 Portfolio &amp; Market Auto Brief</h1>
      <div class="subtitle">รอบ: ${escapeHtml(report.sessionLabelTh)} • อัปเดต: ${escapeHtml(report.generatedAtThai)} • สไตล์: ${escapeHtml(report.strategy)}</div>
    </header>

    <section class="macro-grid">
      ${macroCards}
    </section>

    <section class="summary-box">
      <div class="summary-title">💡 สรุปประเด็นสำคัญ (${escapeHtml(report.summaryProvider)})</div>
      ${escapeHtml(report.summaryText)}
    </section>

    <section class="alloc-wrap">
      <div style="font-size:0.88rem;font-weight:700;">สัดส่วนเป้าหมายพอร์ต (Target Allocation 100%)</div>
      <div class="alloc-bar">${allocationBar}</div>
      <div class="alloc-legend">${allocationLegend}</div>
    </section>

    <h2>💼 หุ้นที่ถืออยู่ (${(report.holdings || []).length} ตัว)</h2>
    <section class="cards-grid">
      ${(report.holdings || []).map(renderDashboardCard).join('')}
    </section>

    <h2>🌿 ตัวแนะนำนอกกลุ่ม AI &amp; โซนเข้าซื้อ (${(report.recommended || []).length} ตัว)</h2>
    <section class="cards-grid">
      ${(report.recommended || []).map(renderDashboardCard).join('')}
    </section>

    <h2>⛔ หุ้นติดตาม / เฝ้าระวัง (${(report.watchlist || []).length} ตัว)</h2>
    <section class="cards-grid">
      ${(report.watchlist || []).map(renderDashboardCard).join('')}
    </section>

    <footer>
      ข้อมูลเพื่อประกอบการตัดสินใจและติดตามแผนลงทุนส่วนบุคคล • ไม่ใช่คำแนะนำการลงทุนที่มีใบอนุญาต
    </footer>
  </div>
</body>
</html>`;
}
