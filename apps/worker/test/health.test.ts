import { expect, test } from "vitest";
import { app } from "../src/index";

test("GET /api/health が 200 を返す", async () => {
	const res = await app.request("/api/health");
	expect(res.status).toBe(200);
	expect(await res.json()).toEqual({ ok: true });
});
