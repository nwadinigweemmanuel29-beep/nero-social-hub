const PREFIX = "scheduled:";
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
function authorised(request, env) {
  return !!env.TELEGRAM_ADMIN_PASSWORD && request.headers.get("X-Admin-Password") === env.TELEGRAM_ADMIN_PASSWORD;
}
export async function onRequest({ request, env }) {
  if (!authorised(request, env)) return json({ error: "Unauthorised." }, 401);
  if (!env.TELEGRAM_QUEUE) return json({ error: "TELEGRAM_QUEUE KV binding is not configured yet." }, 503);
  if (request.method === "POST") {
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const scheduledAt = typeof body.scheduledAt === "string" ? body.scheduledAt : "";
    const time = Date.parse(scheduledAt);
    if (!text || text.length > 4096) return json({ error: "Message must be 1–4096 characters." }, 400);
    if (!Number.isFinite(time) || time < Date.now() + 60000) return json({ error: "Choose a time at least one minute in the future." }, 400);
    const id = crypto.randomUUID();
    const post = { id, text, scheduledAt: new Date(time).toISOString(), status: "scheduled", createdAt: new Date().toISOString() };
    await env.TELEGRAM_QUEUE.put(PREFIX + id, JSON.stringify(post));
    return json({ ok: true, post }, 201);
  }
  if (request.method === "GET") {
    const listed = await env.TELEGRAM_QUEUE.list({ prefix: PREFIX, limit: 100 });
    const posts = [];
    for (const key of listed.keys) {
      const value = await env.TELEGRAM_QUEUE.get(key.name);
      if (value) { try { posts.push(JSON.parse(value)); } catch {} }
    }
    posts.sort((a,b) => Date.parse(a.scheduledAt || a.createdAt) - Date.parse(b.scheduledAt || b.createdAt));
    return json({ posts });
  }
  if (request.method === "DELETE") {
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
    if (!body.id) return json({ error: "Missing post ID." }, 400);
    const key = PREFIX + body.id;
    const raw = await env.TELEGRAM_QUEUE.get(key);
    if (!raw) return json({ error: "Post not found." }, 404);
    const post = JSON.parse(raw);
    if (post.status !== "scheduled") return json({ error: "Only pending posts can be cancelled." }, 409);
    await env.TELEGRAM_QUEUE.delete(key);
    return json({ ok: true });
  }
  return json({ error: "Method not allowed." }, 405);
}
