import { env } from "cloudflare:workers";
import { describe, expect, test } from "vitest";

type ColumnInfo = { name: string; pk: number };
type IndexInfo = { name: string };
type IndexColumn = { name: string; desc: number };

async function primaryKey(table: string): Promise<string[]> {
	const { results } = await env.DB.prepare(
		`PRAGMA table_xinfo(${table})`,
	).all<ColumnInfo>();
	return results
		.filter((c) => c.pk > 0)
		.sort((a, b) => a.pk - b.pk)
		.map((c) => c.name);
}

// 索引名 → [列名（DESC なら " DESC" 付き）]。PK の自動索引（sqlite_autoindex_*）は除く
async function indexes(table: string): Promise<Record<string, string[]>> {
	const { results: list } = await env.DB.prepare(
		`PRAGMA index_list(${table})`,
	).all<IndexInfo>();
	const out: Record<string, string[]> = {};
	for (const { name } of list) {
		if (name.startsWith("sqlite_autoindex_")) continue;
		const { results: cols } = await env.DB.prepare(
			`PRAGMA index_xinfo(${name})`,
		).all<IndexColumn & { key: number }>();
		out[name] = cols
			.filter((c) => c.key === 1)
			.map((c) => (c.desc ? `${c.name} DESC` : c.name));
	}
	return out;
}

function insertRoom(id: string, visibility: string, status: string) {
	return env.DB.prepare(
		`INSERT INTO rooms (id, host_did, title, visibility, status, started_at, speaker_dids, updated_at)
		 VALUES (?, 'did:plc:host', 't', ?, ?, 0, '[]', 0)`,
	)
		.bind(id, visibility, status)
		.run();
}

describe("主キー", () => {
	test.each([
		["users", ["did"]],
		["sessions", ["id"]],
		["auth_jti", ["jti"]],
		["rooms", ["id"]],
		["rel_cache", ["viewer_did", "host_did"]],
	])("%s", async (table, expected) => {
		expect(await primaryKey(table)).toEqual(expected);
	});

	test("rel_cache は (viewer_did, host_did) が重複すると入らない", async () => {
		const insert = env.DB.prepare(
			"INSERT INTO rel_cache (viewer_did, host_did, viewer_follows, host_follows, checked_at) VALUES (?, ?, 1, 0, 0)",
		);
		await insert.bind("did:plc:a", "did:plc:b").run();
		await insert.bind("did:plc:b", "did:plc:a").run();
		await expect(insert.bind("did:plc:a", "did:plc:b").run()).rejects.toThrow(
			/UNIQUE constraint failed/,
		);
	});
});

describe("rel_cache の CHECK 制約", () => {
	function insertRel(
		viewer: string,
		viewerFollows: number,
		hostFollows: number,
	) {
		return env.DB.prepare(
			"INSERT INTO rel_cache (viewer_did, host_did, viewer_follows, host_follows, checked_at) VALUES (?, 'did:plc:host', ?, ?, 0)",
		)
			.bind(viewer, viewerFollows, hostFollows)
			.run();
	}

	test("viewer_follows / host_follows は 0 と 1 が入る", async () => {
		await insertRel("did:plc:r00", 0, 0);
		await insertRel("did:plc:r11", 1, 1);
	});

	test.each([
		["viewer_follows", 2, 0],
		["host_follows", 0, 2],
	])("%s に 0/1 以外は入らない", async (_col, viewerFollows, hostFollows) => {
		await expect(
			insertRel(
				`did:plc:bad-${viewerFollows}-${hostFollows}`,
				viewerFollows,
				hostFollows,
			),
		).rejects.toThrow(/CHECK constraint failed/);
	});
});

describe("STRICT テーブル", () => {
	test.each(["users", "sessions", "auth_jti", "rooms", "rel_cache"])(
		"%s は STRICT",
		async (table) => {
			const row = await env.DB.prepare(
				"SELECT strict FROM pragma_table_list WHERE name = ?",
			)
				.bind(table)
				.first<{ strict: number }>();
			expect(row?.strict).toBe(1);
		},
	);

	test("INTEGER の列に文字列は入らない", async () => {
		await expect(
			env.DB.prepare(
				"INSERT INTO auth_jti (jti, exp) VALUES ('strict-check', 'not-a-number')",
			).run(),
		).rejects.toThrow(/cannot store TEXT value in INTEGER column/);
	});
});

describe("索引", () => {
	test.each([
		["users", {}],
		[
			"sessions",
			{ idx_sessions_did: ["did"], idx_sessions_expires_at: ["expires_at"] },
		],
		["auth_jti", { idx_auth_jti_exp: ["exp"] }],
		[
			"rooms",
			{
				idx_rooms_status_visibility_started_at: [
					"status",
					"visibility",
					"started_at DESC",
				],
				idx_rooms_host_did_status: ["host_did", "status"],
			},
		],
		["rel_cache", {}],
	])("%s", async (table, expected) => {
		expect(await indexes(table)).toEqual(expected);
	});
});

describe("rooms の CHECK 制約", () => {
	test.each(["public", "followers", "mutuals", "link"])(
		"visibility=%s は入る",
		async (visibility) => {
			await insertRoom(`v-${visibility}`, visibility, "live");
		},
	);

	test("visibility に表に無い値は入らない", async () => {
		await expect(insertRoom("v-bad", "private", "live")).rejects.toThrow(
			/CHECK constraint failed/,
		);
	});

	test.each(["live", "ended"])("status=%s は入る", async (status) => {
		await insertRoom(`s-${status}`, "public", status);
	});

	test("status に表に無い値は入らない", async () => {
		await expect(insertRoom("s-bad", "public", "paused")).rejects.toThrow(
			/CHECK constraint failed/,
		);
	});

	test("listener_count の既定は 0、ended_at の既定は NULL", async () => {
		await insertRoom("defaults", "public", "live");
		const row = await env.DB.prepare(
			"SELECT listener_count, ended_at FROM rooms WHERE id = 'defaults'",
		).first();
		expect(row).toEqual({ listener_count: 0, ended_at: null });
	});
});
