/**
 * Notification dispatchers for Telegram Bot API and LINE OA Messaging API.
 */

export async function sendTelegram(messages, { botToken, chatId }) {
  if (!botToken || !chatId) {
    console.log('[Telegram] Skipped (TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured).');
    return { status: 'skipped', sent: 0 };
  }

  let sent = 0;
  for (const text of messages) {
    const endpoint = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`Telegram API HTTP ${response.status}: ${errBody}`);
    }
    sent += 1;
  }

  console.log(`[Telegram] Sent ${sent} message(s) successfully.`);
  return { status: 'sent', sent };
}

export async function sendLine(messages, { channelAccessToken, userId }) {
  if (!channelAccessToken || !userId) {
    console.log('[LINE] Skipped (LINE_CHANNEL_ACCESS_TOKEN or LINE_USER_ID not configured).');
    return { status: 'skipped', sent: 0 };
  }

  // LINE Messaging API allows up to 5 message objects per push request
  const chunks = [];
  for (let i = 0; i < messages.length; i += 5) {
    chunks.push(messages.slice(i, i + 5));
  }

  let sent = 0;
  for (const batch of chunks) {
    const response = await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${channelAccessToken}`
      },
      body: JSON.stringify({
        to: userId,
        messages: batch
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`LINE Messaging API HTTP ${response.status}: ${errBody}`);
    }
    sent += batch.length;
  }

  console.log(`[LINE] Pushed ${sent} message(s) successfully.`);
  return { status: 'sent', sent };
}
