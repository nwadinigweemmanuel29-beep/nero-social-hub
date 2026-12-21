export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin");
  const requestUrl = new URL(request.url);
  if (origin && new URL(origin).host !== requestUrl.host) {
    return Response.json({ error: "Forbidden origin." }, { status: 403 });
  }

  const suppliedPassword = request.headers.get("X-Admin-Password") || "";
  if (!env.TELEGRAM_ADMIN_PASSWORD || suppliedPassword !== env.TELEGRAM_ADMIN_PASSWORD) {
    return Response.json({ error: "Unauthorised. Check your publishing password." }, { status: 401 });
  }
  if (!env.TELEGRAM_BOT_TOKEN) {
    return Response.json({ error: "Telegram bot token is not configured." }, { status: 500 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 4096) {
    return Response.json({ error: "Write a message between 1 and 4096 characters." }, { status: 400 });
  }

  const telegramResponse = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: "@fammyboss", text })
  });

  const result = await telegramResponse.json();
  if (!telegramResponse.ok || !result.ok) {
    return Response.json({
      error: result.description || "Telegram could not publish the message."
    }, { status: 502 });
  }

  return Response.json({
    ok: true,
    message: "Published to the NERO HARD Telegram channel.",
    message_id: result.result.message_id
  });
}
