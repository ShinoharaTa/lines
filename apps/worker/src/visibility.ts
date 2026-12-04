// 公開範囲の判定（docs/architecture.md の「公開範囲」）。
// フォロー関係は公開 AppView の app.bsky.graph.getRelationships で引き、D1 の rel_cache に置く。
// 置く時間は、入室者がホストをフォローしていれば 10 分、していなければ 60 秒。
// （相互限定でホストのフォロー返しを待つ場合は最長 10 分かかるが、許容する）

export type Visibility = "public" | "followers" | "mutuals" | "link";

// viewerFollows: 入室者がホストをフォローしている / hostFollows: ホストが入室者をフォローしている
export type Relationship = { viewerFollows: boolean; hostFollows: boolean };

// AppView の失敗の種類。network = fetch が投げた / rate_limited = 429 / http_status = 200・429 以外 /
// invalid_response = JSON でない・形が違う
export type AppViewFailure =
	| "network"
	| "rate_limited"
	| "http_status"
	| "invalid_response";

export type Decision =
	| { ok: true }
	| { ok: false; reason: "not_follower" | "not_mutual" }
	| { ok: false; reason: "appview_failed"; failure: AppViewFailure };

export type VisibilityDeps = {
	db: D1Database;
	// テストで差し替える。既定はグローバルの fetch
	fetch?: typeof fetch;
	// 現在時刻（epoch 秒）。既定は Date.now()
	now?: () => number;
	// AppView の打ち切りまでの時間（ms）。既定は APPVIEW_TIMEOUT_MS。テストで短くする
	timeoutMs?: number;
};

export const APPVIEW_ORIGIN = "https://public.api.bsky.app";
// 入室者がホストをフォローしている結果を置く時間
export const REL_CACHE_TTL_SECONDS = 10 * 60;
// 入室者がホストをフォローしていない結果を置く時間。フォローしてから入り直す人を長く待たせない
export const REL_CACHE_DENY_TTL_SECONDS = 60;
// getRelationships の others の上限。
// 出典: https://github.com/bluesky-social/bsky/blob/main/lexicons/app/bsky/graph/getRelationships.json
// （parameters.others.maxLength = 30。atproto リポジトリの lexicons/ は app.bsky の正本をこのリポジトリに移している）
export const GET_RELATIONSHIPS_MAX_OTHERS = 30;
// AppView が応答しないときに打ち切るまでの時間。打ち切りは network の失敗として扱う
export const APPVIEW_TIMEOUT_MS = 5000;

export class AppViewError extends Error {
	// retryAfter: 429 の Retry-After ヘッダー（そのままの文字列）。今は記録するだけで、判定には使わない
	constructor(
		readonly failure: AppViewFailure,
		readonly retryAfter: string | null = null,
	) {
		super(`getRelationships failed: ${failure}`);
		this.name = "AppViewError";
	}
}

// app.bsky.graph.defs#relationship の向き（出典:
// https://github.com/bluesky-social/bsky/blob/main/lexicons/app/bsky/graph/defs.json の relationship）
// - following:  actor がこの did をフォローしている
// - followedBy: actor がこの did にフォローされている
// notFoundActor（{ actor, notFound: true }）は解決できなかった相手
type RelationshipItem = {
	did?: unknown;
	following?: unknown;
	followedBy?: unknown;
	actor?: unknown;
	notFound?: unknown;
};

type ActorRelation = { following: boolean; followedBy: boolean };

// actor から見た others との関係を引く。others は GET_RELATIONSHIPS_MAX_OTHERS 以下で渡す。
// 返り値は others の各 DID → 関係。解決できなかった相手（notFoundActor）は関係なしとして返す
export async function getRelationships(
	actor: string,
	others: string[],
	fetchFn: typeof fetch = (input, init) => fetch(input, init),
	timeoutMs: number = APPVIEW_TIMEOUT_MS,
): Promise<Map<string, ActorRelation>> {
	const url = new URL("/xrpc/app.bsky.graph.getRelationships", APPVIEW_ORIGIN);
	url.searchParams.set("actor", actor);
	for (const other of others) url.searchParams.append("others", other);

	let res: Response;
	try {
		res = await fetchFn(url.toString(), {
			headers: { Accept: "application/json" },
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch {
		throw new AppViewError("network");
	}
	if (res.status === 429) {
		const retryAfter = res.headers.get("Retry-After");
		console.warn("getRelationships rate limited", { retryAfter });
		throw new AppViewError("rate_limited", retryAfter);
	}
	if (res.status !== 200) throw new AppViewError("http_status");

	let body: unknown;
	try {
		body = await res.json();
	} catch {
		throw new AppViewError("invalid_response");
	}
	const items = (body as { relationships?: unknown } | null)?.relationships;
	if (!Array.isArray(items)) throw new AppViewError("invalid_response");

	const out = new Map<string, ActorRelation>();
	for (const raw of items as RelationshipItem[]) {
		if (raw === null || typeof raw !== "object") {
			throw new AppViewError("invalid_response");
		}
		if (raw.notFound === true && typeof raw.actor === "string") {
			out.set(raw.actor, { following: false, followedBy: false });
			continue;
		}
		if (typeof raw.did !== "string") throw new AppViewError("invalid_response");
		out.set(raw.did, {
			following: typeof raw.following === "string",
			followedBy: typeof raw.followedBy === "string",
		});
	}
	// 頼んだ相手がすべて返っていなければ、判定に使えない
	for (const other of others) {
		if (!out.has(other)) throw new AppViewError("invalid_response");
	}
	return out;
}

// 公開範囲と関係だけで決める部分。関係を引かない公開範囲では rel を見ない
export function decide(
	visibility: Visibility,
	rel: Relationship | null,
): Decision {
	switch (visibility) {
		case "public":
		case "link":
			return { ok: true };
		case "followers":
			return rel?.viewerFollows
				? { ok: true }
				: { ok: false, reason: "not_follower" };
		case "mutuals":
			return rel?.viewerFollows && rel.hostFollows
				? { ok: true }
				: { ok: false, reason: "not_mutual" };
	}
}

function needsRelationship(
	visibility: Visibility,
	hostDid: string,
	viewerDid: string,
): boolean {
	if (hostDid === viewerDid) return false;
	return visibility === "followers" || visibility === "mutuals";
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

type CacheRow = {
	host_did: string;
	viewer_follows: number;
	host_follows: number;
};

// D1 のバインド変数の上限（100）を超えないよう、IN の中身を分けて引く
const CACHE_LOOKUP_CHUNK = 90;

async function readCache(
	db: D1Database,
	viewerDid: string,
	hostDids: string[],
	now: number,
): Promise<Map<string, Relationship>> {
	const out = new Map<string, Relationship>();
	const since = now - REL_CACHE_TTL_SECONDS;
	const denySince = now - REL_CACHE_DENY_TTL_SECONDS;
	for (const part of chunk(hostDids, CACHE_LOOKUP_CHUNK)) {
		const placeholders = part.map(() => "?").join(", ");
		// 入室者がホストをフォローしている行は 10 分、していない行は 60 秒で期限切れ
		const { results } = await db
			.prepare(
				`SELECT host_did, viewer_follows, host_follows FROM rel_cache
				 WHERE viewer_did = ? AND host_did IN (${placeholders})
				   AND checked_at > CASE WHEN viewer_follows = 1 THEN ? ELSE ? END`,
			)
			.bind(viewerDid, ...part, since, denySince)
			.all<CacheRow>();
		for (const row of results) {
			out.set(row.host_did, {
				viewerFollows: row.viewer_follows === 1,
				hostFollows: row.host_follows === 1,
			});
		}
	}
	return out;
}

async function writeCache(
	db: D1Database,
	viewerDid: string,
	rels: Map<string, Relationship>,
	now: number,
): Promise<void> {
	if (rels.size === 0) return;
	const stmt = db.prepare(
		`INSERT INTO rel_cache (viewer_did, host_did, viewer_follows, host_follows, checked_at)
		 VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (viewer_did, host_did) DO UPDATE SET
		   viewer_follows = excluded.viewer_follows,
		   host_follows = excluded.host_follows,
		   checked_at = excluded.checked_at`,
	);
	await db.batch(
		[...rels].map(([hostDid, rel]) =>
			stmt.bind(
				viewerDid,
				hostDid,
				rel.viewerFollows ? 1 : 0,
				rel.hostFollows ? 1 : 0,
				now,
			),
		),
	);
}

function chunk<T>(items: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) {
		out.push(items.slice(i, i + size));
	}
	return out;
}

// 入室の判定。ホスト本人は常に入れる。public / link は関係を引かない。
// followers / mutuals は rel_cache を見て、無いか期限（入室者がフォローしていれば 10 分、いなければ 60 秒）を過ぎていれば
// AppView を引き直す（actor = ホスト、others = 入室者）
export async function canEnter(
	entry: { visibility: Visibility; hostDid: string; viewerDid: string },
	deps: VisibilityDeps,
): Promise<Decision> {
	const { visibility, hostDid, viewerDid } = entry;
	if (hostDid === viewerDid) return { ok: true };
	if (!needsRelationship(visibility, hostDid, viewerDid)) {
		return decide(visibility, null);
	}

	const now = (deps.now ?? nowSeconds)();
	const cached = (await readCache(deps.db, viewerDid, [hostDid], now)).get(
		hostDid,
	);
	if (cached) return decide(visibility, cached);

	let fromHost: ActorRelation | undefined;
	try {
		fromHost = (
			await getRelationships(hostDid, [viewerDid], deps.fetch, deps.timeoutMs)
		).get(viewerDid);
	} catch (err) {
		if (err instanceof AppViewError) {
			return { ok: false, reason: "appview_failed", failure: err.failure };
		}
		throw err;
	}
	// actor = ホストなので、followedBy = 入室者がホストをフォロー、following = ホストが入室者をフォロー
	const rel: Relationship = {
		viewerFollows: fromHost?.followedBy ?? false,
		hostFollows: fromHost?.following ?? false,
	};
	await writeCache(deps.db, viewerDid, new Map([[hostDid, rel]]), now);
	return decide(visibility, rel);
}

// 一覧用。閲覧者 1 人に対して複数のルームをまとめて判定し、rooms と同じ順で返す。
// 引き直しは actor = 閲覧者、others = ホスト群で、GET_RELATIONSHIPS_MAX_OTHERS ずつに分けて並列に呼ぶ。
// 失敗した呼び出しに含まれるホストのルームだけが appview_failed になる。
// link は ok を返す。一覧から link のルームを除くのは呼び出し側
export async function canEnterMany(
	viewerDid: string,
	rooms: { visibility: Visibility; hostDid: string }[],
	deps: VisibilityDeps,
): Promise<Decision[]> {
	const now = (deps.now ?? nowSeconds)();
	const hosts = [
		...new Set(
			rooms
				.filter((r) => needsRelationship(r.visibility, r.hostDid, viewerDid))
				.map((r) => r.hostDid),
		),
	];

	const rels = hosts.length
		? await readCache(deps.db, viewerDid, hosts, now)
		: new Map<string, Relationship>();
	const failed = new Map<string, AppViewFailure>();
	const misses = hosts.filter((h) => !rels.has(h));

	const lookup = async (part: string[]) => {
		let fromViewer: Map<string, ActorRelation>;
		try {
			fromViewer = await getRelationships(
				viewerDid,
				part,
				deps.fetch,
				deps.timeoutMs,
			);
		} catch (err) {
			if (!(err instanceof AppViewError)) throw err;
			for (const h of part) failed.set(h, err.failure);
			return;
		}
		// actor = 閲覧者なので、following = 閲覧者がホストをフォロー、followedBy = ホストが閲覧者をフォロー
		const fresh = new Map<string, Relationship>();
		for (const h of part) {
			const r = fromViewer.get(h);
			const rel = {
				viewerFollows: r?.following ?? false,
				hostFollows: r?.followedBy ?? false,
			};
			fresh.set(h, rel);
			rels.set(h, rel);
		}
		await writeCache(deps.db, viewerDid, fresh, now);
	};
	await Promise.all(chunk(misses, GET_RELATIONSHIPS_MAX_OTHERS).map(lookup));

	return rooms.map(({ visibility, hostDid }) => {
		if (hostDid === viewerDid) return { ok: true };
		if (!needsRelationship(visibility, hostDid, viewerDid)) {
			return decide(visibility, null);
		}
		const failure = failed.get(hostDid);
		if (failure) return { ok: false, reason: "appview_failed", failure };
		return decide(visibility, rels.get(hostDid) ?? null);
	});
}
