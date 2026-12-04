import { env as workerEnv } from "cloudflare:workers";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { describe, expect, test } from "vitest";
import { app, type Env, handleError } from "../src/index";

// wrangler.jsonc の vars が入った env
const env = workerEnv as unknown as Env;

const host = "lines.test.example";

function expectCommonHeaders(res: Response) {
	expect(res.status).toBe(200);
	expect(res.headers.get("Content-Type")).toMatch(/^application\/json/);
	expect(res.headers.get("Cache-Control")).toBe("public, max-age=300");
	expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
}

describe("GET /client-metadata.json", () => {
	test("注入したホストで client metadata を返す", async () => {
		const res = await app.request(
			"/client-metadata.json",
			{},
			{ LINES_HOST: host },
		);
		expectCommonHeaders(res);
		expect(await res.json()).toEqual({
			client_id: `https://${host}/client-metadata.json`,
			client_name: "LINES",
			client_uri: `https://${host}`,
			redirect_uris: [`https://${host}/oauth/callback`],
			scope: "atproto transition:generic",
			grant_types: ["authorization_code", "refresh_token"],
			response_types: ["code"],
			application_type: "web",
			token_endpoint_auth_method: "none",
			dpop_bound_access_tokens: true,
		});
	});

	test("wrangler.jsonc の LINES_HOST を使う", async () => {
		const res = await app.request("/client-metadata.json", {}, env);
		expectCommonHeaders(res);
		const body = await res.json<{ client_id: string }>();
		expect(body.client_id).toBe(
			`https://${env.LINES_HOST}/client-metadata.json`,
		);
	});
});

describe("GET /.well-known/did.json", () => {
	test("注入したホストで did:web の文書を返す", async () => {
		const res = await app.request(
			"/.well-known/did.json",
			{},
			{ LINES_HOST: host },
		);
		expectCommonHeaders(res);
		const body = await res.json<Record<string, unknown>>();
		expect(body).toEqual({
			id: `did:web:${host}`,
			service: [
				{
					id: "#lines",
					type: "LinesService",
					serviceEndpoint: `https://${host}`,
				},
			],
		});
		expect(body).not.toHaveProperty("verificationMethod");
	});
});

test("LINES_HOST が無い・形が違うと、その旨を本文に書いて失敗する", async () => {
	const bad = [
		{},
		{ LINES_HOST: "" },
		{ LINES_HOST: "https://lines.test.example" },
		{ LINES_HOST: "127.0.0.1:8787" },
		{ LINES_HOST: "lines.test.example/" },
	];
	for (const badEnv of bad) {
		for (const path of ["/client-metadata.json", "/.well-known/did.json"]) {
			const res = await app.request(path, {}, badEnv);
			expect(res.status).toBe(500);
			expect(await res.json()).toEqual({
				error: expect.stringContaining("LINES_HOST is not set"),
			});
		}
	}
});

describe("handleError", () => {
	const errorApp = new Hono()
		.get("/teapot", () => {
			throw new HTTPException(418, { message: "teapot" });
		})
		.get("/boom", () => {
			throw new Error("secret detail");
		})
		.onError(handleError);

	test("HTTPException はそのステータスとメッセージで返す", async () => {
		const res = await errorApp.request("/teapot");
		expect(res.status).toBe(418);
		expect(await res.json()).toEqual({ error: "teapot" });
	});

	test("それ以外の例外は 500 で、中身を外に出さない", async () => {
		const res = await errorApp.request("/boom");
		expect(res.status).toBe(500);
		expect(await res.json()).toEqual({ error: "internal_error" });
	});
});
