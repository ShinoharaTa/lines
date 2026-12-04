import { Hono } from "hono";
import type { Env } from "./index";

// LINES_HOST の設定漏れ。onError がこれだけは理由を本文に書く
export class LinesHostError extends Error {
	constructor() {
		super(
			"LINES_HOST is not set (wrangler.jsonc の vars にホスト名だけを入れる。https:// やポート・パスは付けない)",
		);
		this.name = "LinesHostError";
	}
}

// 本番のホスト名（wrangler.jsonc の vars.LINES_HOST）。無い・形が違うなら設定漏れとして例外にする
export function linesHost(env: Env): string {
	const host = env.LINES_HOST?.trim();
	// `:` と `/` を弾けば https://・ポート・パスはすべて弾ける
	if (!host || /[:/]/.test(host)) {
		throw new LinesHostError();
	}
	return host;
}

// atproto OAuth の client metadata（public client = ブラウザ）
export function clientMetadata(host: string) {
	const origin = `https://${host}`;
	return {
		client_id: `${origin}/client-metadata.json`,
		client_name: "LINES",
		client_uri: origin,
		redirect_uris: [`${origin}/oauth/callback`],
		scope: "atproto transition:generic",
		grant_types: ["authorization_code", "refresh_token"],
		response_types: ["code"],
		application_type: "web",
		token_endpoint_auth_method: "none",
		dpop_bound_access_tokens: true,
	};
}

// did:web の DID 文書。LINES は署名しないので verificationMethod は持たない
export function didDocument(host: string) {
	return {
		id: `did:web:${host}`,
		service: [
			{
				id: "#lines",
				type: "LinesService",
				serviceEndpoint: `https://${host}`,
			},
		],
	};
}

const headers = {
	"Cache-Control": "public, max-age=300",
	"Access-Control-Allow-Origin": "*",
};

export const wellKnown = new Hono<{ Bindings: Env }>();

wellKnown.get("/client-metadata.json", (c) =>
	c.json(clientMetadata(linesHost(c.env)), 200, headers),
);
wellKnown.get("/.well-known/did.json", (c) =>
	c.json(didDocument(linesHost(c.env)), 200, headers),
);
