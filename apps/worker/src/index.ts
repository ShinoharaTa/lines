import { type ErrorHandler, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { LinesHostError, wellKnown } from "./wellKnown";

// wrangler.jsonc のバインディングに合わせて足していく（Durable Objects は後の issue）
export type Env = {
	DB: D1Database;
	// 本番のホスト名（ポートなし）。client_id と did:web に使う
	LINES_HOST?: string;
};

export const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true }));
app.route("/", wellKnown);

// HTTPException はそのまま返す。それ以外は中身を外に出さない（LINES_HOST の設定漏れだけは本文に書く）
export const handleError: ErrorHandler = (err, c) => {
	if (err instanceof HTTPException) {
		return c.json({ error: err.message }, err.status);
	}
	console.error(err);
	if (err instanceof LinesHostError) {
		return c.json({ error: err.message }, 500);
	}
	return c.json({ error: "internal_error" }, 500);
};
app.onError(handleError);

export default app;
