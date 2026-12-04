import { env } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import {
	APPVIEW_ORIGIN,
	APPVIEW_TIMEOUT_MS,
	AppViewError,
	canEnter,
	canEnterMany,
	type Decision,
	GET_RELATIONSHIPS_MAX_OTHERS,
	getRelationships,
	REL_CACHE_DENY_TTL_SECONDS,
	REL_CACHE_TTL_SECONDS,
	type Visibility,
} from "../src/visibility";

const NOW = 1_800_000_000;
let seq = 0;
// テストごとに別の DID を使い、rel_cache の行が混ざらないようにする
const did = (name: string) => `did:plc:${name}-${++seq}`;

// "a>b" = a が b をフォローしている。getRelationships を lexicon どおりの向きで返す偽の AppView
function fakeAppView(follows: Set<string>) {
	const calls: { actor: string; others: string[] }[] = [];
	const fetchFn = (async (input: RequestInfo | URL) => {
		const url = new URL(String(input));
		expect(url.origin + url.pathname).toBe(
			`${APPVIEW_ORIGIN}/xrpc/app.bsky.graph.getRelationships`,
		);
		const actor = url.searchParams.get("actor") ?? "";
		const others = url.searchParams.getAll("others");
		calls.push({ actor, others });
		const uri = (from: string, to: string) =>
			`at://${from}/app.bsky.graph.follow/${to}`;
		return Response.json({
			actor,
			relationships: others.map((o) => ({
				$type: "app.bsky.graph.defs#relationship",
				did: o,
				...(follows.has(`${actor}>${o}`) && { following: uri(actor, o) }),
				...(follows.has(`${o}>${actor}`) && { followedBy: uri(o, actor) }),
			})),
		});
	}) as typeof fetch;
	return { fetchFn, calls };
}

// 打ち切りのテストを実時間で待たないよう短くする（workerd では fake timers が AbortSignal.timeout に効かない）
const TEST_TIMEOUT_MS = 50;
const deps = (fetchFn: typeof fetch, now = NOW) => ({
	db: env.DB,
	fetch: fetchFn,
	now: () => now,
	timeoutMs: TEST_TIMEOUT_MS,
});

type Rel = "none" | "follower" | "followed" | "mutual";
function followsFor(rel: Rel, host: string, viewer: string) {
	const s = new Set<string>();
	// follower = 入室者がホストをフォロー / followed = ホストが入室者をフォロー
	if (rel === "follower" || rel === "mutual") s.add(`${viewer}>${host}`);
	if (rel === "followed" || rel === "mutual") s.add(`${host}>${viewer}`);
	return s;
}

const deny = (reason: "not_follower" | "not_mutual"): Decision => ({
	ok: false,
	reason,
});
const OK: Decision = { ok: true };

const matrix: [Visibility, Rel, Decision][] = [
	["public", "none", OK],
	["public", "follower", OK],
	["public", "followed", OK],
	["public", "mutual", OK],
	["link", "none", OK],
	["link", "follower", OK],
	["link", "followed", OK],
	["link", "mutual", OK],
	["followers", "none", deny("not_follower")],
	["followers", "follower", OK],
	["followers", "followed", deny("not_follower")],
	["followers", "mutual", OK],
	["mutuals", "none", deny("not_mutual")],
	["mutuals", "follower", deny("not_mutual")],
	["mutuals", "followed", deny("not_mutual")],
	["mutuals", "mutual", OK],
];

describe("canEnter: 公開範囲 4 種 × 関係 4 通り", () => {
	test.each(matrix)("%s / %s", async (visibility, rel, expected) => {
		const host = did("host");
		const viewer = did("viewer");
		const { fetchFn, calls } = fakeAppView(followsFor(rel, host, viewer));
		expect(
			await canEnter(
				{ visibility, hostDid: host, viewerDid: viewer },
				deps(fetchFn),
			),
		).toEqual(expected);
		if (visibility === "public" || visibility === "link") {
			expect(calls).toEqual([]);
		} else {
			// actor = ホスト、others = 入室者
			expect(calls).toEqual([{ actor: host, others: [viewer] }]);
		}
	});

	test.each(["public", "followers", "mutuals", "link"] as Visibility[])(
		"ホスト本人は %s でも入れて、AppView を引かない",
		async (visibility) => {
			const host = did("host");
			const { fetchFn, calls } = fakeAppView(new Set());
			expect(
				await canEnter(
					{ visibility, hostDid: host, viewerDid: host },
					deps(fetchFn),
				),
			).toEqual(OK);
			expect(calls).toEqual([]);
		},
	);
});

describe("canEnter: rel_cache", () => {
	async function cacheRow(viewer: string, host: string) {
		return env.DB.prepare(
			"SELECT viewer_follows, host_follows, checked_at FROM rel_cache WHERE viewer_did = ? AND host_did = ?",
		)
			.bind(viewer, host)
			.first();
	}

	test("引いた結果を 0/1 で保存し、入室者がホストをフォローしていれば 10 分以内は AppView を引かない", async () => {
		const host = did("host");
		const viewer = did("viewer");
		const { fetchFn, calls } = fakeAppView(
			followsFor("follower", host, viewer),
		);
		const room = {
			visibility: "followers" as const,
			hostDid: host,
			viewerDid: viewer,
		};

		expect(await canEnter(room, deps(fetchFn))).toEqual(OK);
		expect(await cacheRow(viewer, host)).toEqual({
			viewer_follows: 1,
			host_follows: 0,
			checked_at: NOW,
		});

		const later = NOW + REL_CACHE_TTL_SECONDS - 1;
		expect(await canEnter(room, deps(fetchFn, later))).toEqual(OK);
		expect(calls).toHaveLength(1);
	});

	test.each(["none", "followed"] as Rel[])(
		`入室者がフォローしていない結果（%s）は ${REL_CACHE_DENY_TTL_SECONDS} 秒で引き直す`,
		async (rel) => {
			const host = did("host");
			const viewer = did("viewer");
			const { fetchFn, calls } = fakeAppView(followsFor(rel, host, viewer));
			const room = {
				visibility: "followers" as const,
				hostDid: host,
				viewerDid: viewer,
			};

			await canEnter(room, deps(fetchFn));
			await canEnter(room, deps(fetchFn, NOW + REL_CACHE_DENY_TTL_SECONDS - 1));
			expect(calls).toHaveLength(1);
			await canEnter(room, deps(fetchFn, NOW + REL_CACHE_DENY_TTL_SECONDS));
			expect(calls).toHaveLength(2);
		},
	);

	test("フォローしてから入り直すと、60 秒後には入れる", async () => {
		const host = did("host");
		const viewer = did("viewer");
		const follows = new Set<string>();
		const { fetchFn } = fakeAppView(follows);
		const room = {
			visibility: "followers" as const,
			hostDid: host,
			viewerDid: viewer,
		};

		expect(await canEnter(room, deps(fetchFn))).toEqual(deny("not_follower"));
		follows.add(`${viewer}>${host}`);
		expect(
			await canEnter(room, deps(fetchFn, NOW + REL_CACHE_DENY_TTL_SECONDS)),
		).toEqual(OK);
	});

	test("10 分を過ぎたら引き直し、新しい関係で判定して上書きする", async () => {
		const host = did("host");
		const viewer = did("viewer");
		const follows = followsFor("mutual", host, viewer);
		const { fetchFn, calls } = fakeAppView(follows);
		const room = {
			visibility: "mutuals" as const,
			hostDid: host,
			viewerDid: viewer,
		};

		expect(await canEnter(room, deps(fetchFn))).toEqual(OK);
		// その後ホストがフォローを外した
		follows.delete(`${host}>${viewer}`);
		// 期限内はキャッシュのまま
		expect(await canEnter(room, deps(fetchFn, NOW + 60))).toEqual(OK);
		expect(calls).toHaveLength(1);

		const expired = NOW + REL_CACHE_TTL_SECONDS;
		expect(await canEnter(room, deps(fetchFn, expired))).toEqual(
			deny("not_mutual"),
		);
		expect(calls).toHaveLength(2);
		expect(await cacheRow(viewer, host)).toEqual({
			viewer_follows: 1,
			host_follows: 0,
			checked_at: expired,
		});
	});

	test("キャッシュは (viewer, host) の向きで分かれる", async () => {
		const a = did("a");
		const b = did("b");
		const { fetchFn, calls } = fakeAppView(new Set([`${a}>${b}`]));
		// a が b のルームに入る → a は b をフォローしている
		expect(
			await canEnter(
				{ visibility: "followers", hostDid: b, viewerDid: a },
				deps(fetchFn),
			),
		).toEqual(OK);
		// b が a のルームに入る → b は a をフォローしていない。別の行なので引き直す
		expect(
			await canEnter(
				{ visibility: "followers", hostDid: a, viewerDid: b },
				deps(fetchFn),
			),
		).toEqual(deny("not_follower"));
		expect(calls).toHaveLength(2);
	});
});

describe("canEnter: AppView の失敗は拒否", () => {
	const failures: [string, typeof fetch, string][] = [
		[
			"ネットワーク",
			(async () => {
				throw new TypeError("network down");
			}) as typeof fetch,
			"network",
		],
		[
			"500",
			(async () => new Response("oops", { status: 500 })) as typeof fetch,
			"http_status",
		],
		[
			"429",
			(async () =>
				new Response("slow down", {
					status: 429,
					headers: { "Retry-After": "30" },
				})) as typeof fetch,
			"rate_limited",
		],
		[
			"400 (ActorNotFound)",
			(async () =>
				Response.json(
					{ error: "ActorNotFound", message: "not found" },
					{ status: 400 },
				)) as typeof fetch,
			"http_status",
		],
		[
			"JSON でない",
			(async () =>
				new Response("<html>", {
					headers: { "Content-Type": "application/json" },
				})) as typeof fetch,
			"invalid_response",
		],
		[
			"relationships が無い",
			(async () => Response.json({ actor: "x" })) as typeof fetch,
			"invalid_response",
		],
		[
			"頼んだ相手が返っていない",
			(async () => Response.json({ relationships: [] })) as typeof fetch,
			"invalid_response",
		],
	];

	test.each(failures)("%s", async (_name, fetchFn, failure) => {
		const host = did("host");
		const viewer = did("viewer");
		for (const visibility of ["followers", "mutuals"] as const) {
			expect(
				await canEnter(
					{ visibility, hostDid: host, viewerDid: viewer },
					deps(fetchFn),
				),
			).toEqual({ ok: false, reason: "appview_failed", failure });
		}
		// 失敗はキャッシュしない
		const row = await env.DB.prepare(
			"SELECT 1 FROM rel_cache WHERE viewer_did = ?",
		)
			.bind(viewer)
			.first();
		expect(row).toBeNull();
	});

	test("既定の打ち切りは 5000ms", () => {
		expect(APPVIEW_TIMEOUT_MS).toBe(5000);
	});

	test("429 は rate_limited として、Retry-After を記録する", async () => {
		const fetchFn = (async () =>
			new Response("slow down", {
				status: 429,
				headers: { "Retry-After": "30" },
			})) as typeof fetch;
		const err = await getRelationships(
			"did:plc:a",
			["did:plc:b"],
			fetchFn,
		).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(AppViewError);
		expect(err).toMatchObject({ failure: "rate_limited", retryAfter: "30" });
	});

	test(`AppView が応答しなければ deps.timeoutMs（既定 ${APPVIEW_TIMEOUT_MS}ms）で打ち切り、network として拒否する`, async () => {
		let signal: AbortSignal | null | undefined;
		// 応答を返さず、signal が切れたら fetch と同じく投げる
		const fetchFn = ((_input: RequestInfo | URL, init?: RequestInit) => {
			signal = init?.signal;
			return new Promise<Response>((_resolve, reject) => {
				signal?.addEventListener("abort", () => reject(signal?.reason));
			});
		}) as typeof fetch;
		const started = Date.now();
		expect(
			await canEnter(
				{
					visibility: "followers",
					hostDid: did("host"),
					viewerDid: did("viewer"),
				},
				deps(fetchFn),
			),
		).toEqual({ ok: false, reason: "appview_failed", failure: "network" });
		expect(signal?.aborted).toBe(true);
		expect(Date.now() - started).toBeGreaterThanOrEqual(TEST_TIMEOUT_MS - 10);
	});

	test("public / link は AppView が落ちていても入れる", async () => {
		const fetchFn = (async () => {
			throw new TypeError("network down");
		}) as typeof fetch;
		for (const visibility of ["public", "link"] as const) {
			expect(
				await canEnter(
					{ visibility, hostDid: did("host"), viewerDid: did("viewer") },
					deps(fetchFn),
				),
			).toEqual(OK);
		}
	});

	test("解決できなかった相手（notFoundActor）は関係なしとして扱う", async () => {
		const host = did("host");
		const viewer = did("viewer");
		const fetchFn = (async () =>
			Response.json({
				relationships: [
					{
						$type: "app.bsky.graph.defs#notFoundActor",
						actor: viewer,
						notFound: true,
					},
				],
			})) as typeof fetch;
		expect(
			await canEnter(
				{ visibility: "followers", hostDid: host, viewerDid: viewer },
				deps(fetchFn),
			),
		).toEqual(deny("not_follower"));
	});
});

describe("canEnterMany", () => {
	test("公開範囲 4 種 × 関係 4 通りを 1 回で判定し、rooms の順で返す", async () => {
		const viewer = did("viewer");
		const follows = new Set<string>();
		const rooms = matrix.map(([visibility, rel]) => {
			const host = did(`host-${visibility}-${rel}`);
			for (const f of followsFor(rel, host, viewer)) follows.add(f);
			return { visibility, hostDid: host };
		});
		const { fetchFn, calls } = fakeAppView(follows);

		expect(await canEnterMany(viewer, rooms, deps(fetchFn))).toEqual(
			matrix.map(([, , expected]) => expected),
		);
		// actor = 閲覧者、others = followers / mutuals のホストだけ
		expect(calls).toEqual([
			{
				actor: viewer,
				others: rooms
					.filter(
						(r) => r.visibility === "followers" || r.visibility === "mutuals",
					)
					.map((r) => r.hostDid),
			},
		]);
	});

	test(`others は ${GET_RELATIONSHIPS_MAX_OTHERS} 件ずつに分けて引く`, async () => {
		const viewer = did("viewer");
		const hosts = Array.from({ length: 65 }, () => did("host"));
		const follows = new Set(hosts.map((h) => `${viewer}>${h}`));
		const { fetchFn, calls } = fakeAppView(follows);

		const rooms = hosts.map((hostDid) => ({
			visibility: "followers" as const,
			hostDid,
		}));
		const result = await canEnterMany(viewer, rooms, deps(fetchFn));
		expect(result).toEqual(hosts.map(() => OK));
		expect(calls.map((c) => c.others.length)).toEqual([30, 30, 5]);
		expect(calls.flatMap((c) => c.others)).toEqual(hosts);
		expect(calls.every((c) => c.actor === viewer)).toBe(true);
	});

	test("同じホストのルームが複数あっても 1 回だけ引く", async () => {
		const viewer = did("viewer");
		const host = did("host");
		const { fetchFn, calls } = fakeAppView(
			followsFor("follower", host, viewer),
		);
		const result = await canEnterMany(
			viewer,
			[
				{ visibility: "followers", hostDid: host },
				{ visibility: "mutuals", hostDid: host },
			],
			deps(fetchFn),
		);
		expect(result).toEqual([OK, deny("not_mutual")]);
		expect(calls).toEqual([{ actor: viewer, others: [host] }]);
	});

	test("キャッシュに命中したホストは引かず、期限切れと未取得だけ引く", async () => {
		const viewer = did("viewer");
		const fresh = did("fresh");
		const stale = did("stale");
		const unknown = did("unknown");
		const follows = new Set([
			`${viewer}>${fresh}`,
			`${viewer}>${stale}`,
			`${viewer}>${unknown}`,
		]);
		const insert = env.DB.prepare(
			"INSERT INTO rel_cache (viewer_did, host_did, viewer_follows, host_follows, checked_at) VALUES (?, ?, 1, 0, ?)",
		);
		// 1/0（入室者がフォローしている）なので期限は REL_CACHE_TTL_SECONDS
		await insert.bind(viewer, fresh, NOW - REL_CACHE_TTL_SECONDS + 1).run();
		await insert.bind(viewer, stale, NOW - REL_CACHE_TTL_SECONDS).run();

		const { fetchFn, calls } = fakeAppView(follows);
		const result = await canEnterMany(
			viewer,
			[fresh, stale, unknown].map((hostDid) => ({
				visibility: "followers" as const,
				hostDid,
			})),
			deps(fetchFn),
		);
		expect(result).toEqual([OK, OK, OK]);
		expect(calls).toEqual([{ actor: viewer, others: [stale, unknown] }]);

		const { results } = await env.DB.prepare(
			"SELECT host_did, checked_at FROM rel_cache WHERE viewer_did = ? ORDER BY checked_at",
		)
			.bind(viewer)
			.all();
		expect(results).toEqual(
			expect.arrayContaining([
				{ host_did: fresh, checked_at: NOW - REL_CACHE_TTL_SECONDS + 1 },
				{ host_did: stale, checked_at: NOW },
				{ host_did: unknown, checked_at: NOW },
			]),
		);
	});

	test("失敗した呼び出しに含まれるホストだけ拒否し、他の分割は判定する", async () => {
		const viewer = did("viewer");
		const hosts = Array.from({ length: 31 }, () => did("host"));
		const follows = new Set(hosts.map((h) => `${viewer}>${h}`));
		const ok = fakeAppView(follows);
		let n = 0;
		const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
			n += 1;
			if (n === 2) return new Response("busy", { status: 503 });
			return ok.fetchFn(input, init);
		}) as typeof fetch;

		const rooms = [
			...hosts.map((hostDid) => ({
				visibility: "followers" as const,
				hostDid,
			})),
			{ visibility: "public" as const, hostDid: did("public-host") },
		];
		const result = await canEnterMany(viewer, rooms, deps(fetchFn));
		expect(result.slice(0, 30)).toEqual(hosts.slice(0, 30).map(() => OK));
		expect(result[30]).toEqual({
			ok: false,
			reason: "appview_failed",
			failure: "http_status",
		});
		expect(result[31]).toEqual(OK);
	});

	test("分割は並列に引く（1 つが止まっても他を待たせない）", async () => {
		const viewer = did("viewer");
		const hosts = Array.from({ length: 65 }, () => did("host"));
		const follows = new Set(hosts.map((h) => `${viewer}>${h}`));
		const ok = fakeAppView(follows);
		let inFlight = 0;
		let maxInFlight = 0;
		const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
			inFlight += 1;
			maxInFlight = Math.max(maxInFlight, inFlight);
			// 少し待ってから返す。直列なら同時に走るのは 1 本だけ
			await new Promise((resolve) => setTimeout(resolve, 10));
			inFlight -= 1;
			return ok.fetchFn(input, init);
		}) as typeof fetch;

		const result = await canEnterMany(
			viewer,
			hosts.map((hostDid) => ({ visibility: "followers" as const, hostDid })),
			deps(fetchFn),
		);
		expect(result).toEqual(hosts.map(() => OK));
		expect(maxInFlight).toBe(3);
	});

	test("フォローしていない結果は 60 秒で引き直し、フォローしている結果は 10 分置く", async () => {
		const viewer = did("viewer");
		const followed = did("followed");
		const none = did("none");
		const { fetchFn, calls } = fakeAppView(
			followsFor("follower", followed, viewer),
		);
		const rooms = [followed, none].map((hostDid) => ({
			visibility: "followers" as const,
			hostDid,
		}));

		expect(await canEnterMany(viewer, rooms, deps(fetchFn))).toEqual([
			OK,
			deny("not_follower"),
		]);
		await canEnterMany(
			viewer,
			rooms,
			deps(fetchFn, NOW + REL_CACHE_DENY_TTL_SECONDS),
		);
		expect(calls).toEqual([
			{ actor: viewer, others: [followed, none] },
			{ actor: viewer, others: [none] },
		]);
	});

	test("link は ok を返す（一覧から除くのは呼び出し側）", async () => {
		const { fetchFn, calls } = fakeAppView(new Set());
		expect(
			await canEnterMany(
				did("viewer"),
				[{ visibility: "link", hostDid: did("host") }],
				deps(fetchFn),
			),
		).toEqual([OK]);
		expect(calls).toEqual([]);
	});

	test("閲覧者がホストのルームは引かずに入れる", async () => {
		const viewer = did("viewer");
		const { fetchFn, calls } = fakeAppView(new Set());
		expect(
			await canEnterMany(
				viewer,
				[{ visibility: "mutuals", hostDid: viewer }],
				deps(fetchFn),
			),
		).toEqual([OK]);
		expect(calls).toEqual([]);
	});
});
