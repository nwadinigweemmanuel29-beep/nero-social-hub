const PREFIX = "scheduled:";

export async function scheduled(_event, env, ctx) {
  ctx.waitUntil(processDuePosts(env));
}

async function processDuePosts(env) {
  const now = Date.now();
  const due = await env.TELEGRAM_QUEUE.list({ prefix: PREFIX, limit: 100 });

  for (const item of due.keys) {
    const raw = await env.TELEGRAM_QUEUE.get(item.name);
    if (!raw) continue;

    let post;
    try {
      post = JSON.parse(raw);
    } catch {
      await env.TELEGRAM_QUEUE.delete(item.name);
      continue;
    }

    if (post.status !== "scheduled" || Date.parse(post.scheduledAt) > now) continue;

    post.status = "sending";
    await env.TELEGRAM_QUEUE.put(item.name, JSON.stringify(post));

    try {
      if (!env.TELEGRAM_BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN secret is missing.");
      const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: "@fammyboss", text: post.text })
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.description || "Telegram send failed");
      post.status = "published";
      post.messageId = result.result.message_id;
      post.publishedAt = new Date().toISOString();
      delete post.error;
    } catch (error) {
      post.status = "failed";
      post.error = String(error.message || error).slice(0, 300);
    }

    await env.TELEGRAM_QUEUE.put(item.name, JSON.stringify(post));
  }
}
