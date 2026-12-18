/**
 * Generates concise Thai investment briefing commentary using either
 * deterministic rules (always available) or optional Gemini REST API.
 */

function formatSignedPct(val) {
  if (val === null || val === undefined || Number.isNaN(val)) return '-';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

export function buildRuleBasedSummary(report) {
  const bullets = [];
  const allStocks = [
    ...(report.holdings || []),
    ...(report.watchlist || []),
    ...(report.recommended || [])
  ].filter((s) => s.ok);

  if (allStocks.length === 0) {
    return '⚠️ ไม่สามารถดึงข้อมูลหุ้นได้ในรอบนี้ กรุณาตรวจสอบการเชื่อมต่อหรือดูรายละเอียดในลิงก์ Log';
  }

  // 1. Holding buy-zone alerts (excluding holdOff stocks)
  const holdingInZone = (report.holdings || []).filter(
    (s) => s.ok && !s.holdOff && s.buyZoneStatus?.inZone
  );
  if (holdingInZone.length > 0) {
    const names = holdingInZone
      .map((s) => `${s.display} (${s.buyZoneStatus.activeTranche.label})`)
      .join(', ');
    bullets.push(`💼 หุ้นที่ถืออยู่เข้าโซนเติม: ${names}`);
  } else {
    bullets.push('⏳ หุ้นหลักที่ถืออยู่ยังไม่เข้าโซนเติมเพิ่ม รอย่อตามแผน');
  }

  // 2. Non-AI Recommended & active watchlist buy-zone alerts (excluding holdOff stocks)
  const candidatesInZone = [...(report.recommended || []), ...(report.watchlist || [])].filter(
    (s) => s.ok && !s.holdOff && s.buyZoneStatus?.inZone
  );
  if (candidatesInZone.length > 0) {
    const names = candidatesInZone
      .map((s) => `${s.display} (${s.buyZoneStatus.activeTranche.label})`)
      .join(', ');
    bullets.push(`🌿 ตัวแนะนำนอกกลุ่ม AI เข้าโซนซื้อ: ${names}`);
  } else {
    bullets.push('🌿 ตัวแนะนำนอกกลุ่ม AI ยังไม่เข้าโซนซื้อ รอตามแนวรับ');
  }

  // 3. Trim-profit / rebalance alerts & Hold-off caution guardrail reminder
  const trimHits = allStocks.filter((s) => s.buyZoneStatus?.trimTriggered);
  if (trimHits.length > 0) {
    bullets.push(
      `💰 ถึงจุดพิจารณาแบ่งขายลดสัดส่วน: ${trimHits.map((s) => `${s.display} (>${s.buyZoneStatus.trimAbove})`).join(', ')}`
    );
  }

  const holdOffStocks = allStocks.filter((s) => s.holdOff);
  if (holdOffStocks.length > 0) {
    bullets.push(`⛔ กลุ่มงดถัว/เฝ้าระวัง: ${holdOffStocks.map((s) => s.display).join(', ')}`);
  }

  // 4. Top mover highlight
  const sortedByMove = [...allStocks].sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0));
  const topMover = sortedByMove[0];
  if (topMover) {
    bullets.push(
      `📊 เคลื่อนไหวเด่น: ${topMover.display} (${formatSignedPct(topMover.changePct)}) • ${topMover.trend.labelTh}`
    );
  }

  // 5. RSI extremes (Oversold / Overbought)
  const oversold = allStocks.filter((s) => s.rsi14 !== null && s.rsi14 < 35);
  const overbought = allStocks.filter((s) => s.rsi14 !== null && s.rsi14 > 70);
  if (oversold.length > 0) {
    bullets.push(`🟢 RSI<35 (Oversold): ${oversold.map((s) => `${s.display} (${s.rsi14})`).join(', ')}`);
  }
  if (overbought.length > 0) {
    bullets.push(`🟡 RSI>70 (Overbought): ${overbought.map((s) => `${s.display} (${s.rsi14})`).join(', ')}`);
  }

  return bullets.join('\n');
}

export async function generateAiSummary(report, { apiKey = '', model = 'gemini-2.5-flash', dryRun = false } = {}) {
  const fallback = buildRuleBasedSummary(report);
  if (!apiKey || dryRun) {
    return {
      text: fallback,
      provider: 'rule-based'
    };
  }

  const compactMap = (s) => ({
    symbol: s.display,
    price: s.price,
    chgPct: s.changePct,
    rsi14: s.rsi14,
    holdOff: Boolean(s.holdOff),
    trend: s.trend.labelTh,
    buyZone: s.buyZoneStatus.statusTextTh
  });

  const compactData = {
    session: report.sessionLabelTh,
    indices: (report.indices || [])
      .filter((i) => i.ok)
      .map((i) => ({ name: i.display, price: i.price, chgPct: i.changePct })),
    holdings: (report.holdings || []).filter((s) => s.ok).map(compactMap),
    watchlist: (report.watchlist || []).filter((s) => s.ok).map(compactMap),
    recommended: (report.recommended || []).filter((s) => s.ok).map(compactMap)
  };

  const prompt = [
    'คุณคือผู้ช่วยวิเคราะห์พอร์ตลงทุนระยะกลาง-ยาว (1-3 ปี+, สไตล์ DCA / Buy on Dip) สำหรับนักลงทุนไทย',
    'จงสรุปภาพรวมสั้น ๆ จากข้อมูลจริงด้านล่างเป็นภาษาไทย 3-4 บรรทัด กระชับ อ่านง่ายบนมือถือ',
    'เน้น: (1) บรรยากาศตลาดวันนี้ (2) หุ้นหลักและตัวแนะนำที่เข้าโซนไม้แล้ว (3) เตือนกลุ่ม holdOff=true ว่าอย่าเพิ่งรีบถัว',
    'ห้ามแต่งตัวเลขใหม่ ใช้เฉพาะข้อมูลใน JSON นี้:',
    JSON.stringify(compactData)
  ].join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 350
        }
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      throw new Error(`Gemini HTTP ${response.status}`);
    }
    const payload = await response.json();
    const aiText = payload?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!aiText) {
      throw new Error('Gemini returned empty text');
    }
    return {
      text: aiText,
      provider: `gemini(${model})`
    };
  } catch (err) {
    console.warn(`[aiSummary] Falling back to rule-based summary: ${err.message}`);
    return {
      text: fallback,
      provider: 'rule-based-fallback'
    };
  }
}
