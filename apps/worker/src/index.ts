import { Hono } from "hono";

// wrangler.jsonc のバインディングに合わせて足していく（D1 / Durable Objects は後の issue）
export type Env = Record<string, never>;

export const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true }));

export default app;
