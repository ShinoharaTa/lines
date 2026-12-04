// API ができるまでの固定の例データ（docs/design/mock.html の例データ）。api.ts からだけ使う
import type { MicRequest, Role, ServerMsg, Speaker } from "@lines/shared";
import type { RoomConnection, RoomSummary, Viewer, Visibility } from "./api";

// 画面の状態を確かめるための切り替え（dev のときだけ）。開いたときの URL に付ける
// ?anon（未ログイン）/ ?empty（0 件）
// ルーム: ?as=host|speaker|listener（自分の立場）/ ?many（申請 12 件）/ ?noreq（申請 0 件）
const params = new URLSearchParams(
	import.meta.env.DEV && typeof location !== "undefined" ? location.search : "",
);
const anon = params.has("anon");
const empty = params.has("empty");
const asRole = params.get("as");
const many = params.has("many");
const noreq = params.has("noreq");

const VIEWER: Viewer = {
	did: "did:plc:example-shino",
	handle: "shino.example",
	displayName: "しの",
	avatarUrl: null,
};

// 経過時間（分）から開始時刻を作る
const startedMinutesAgo = (min: number) =>
	Math.floor(Date.now() / 1000) - min * 60;

const ROOMS: RoomSummary[] = [
	{
		id: "r0",
		title: "深夜の個人開発もくもく会",
		hostHandle: "shino.example",
		speakers: ["shino", "neko", "riku", "aoi"],
		talking: 1,
		listenerCount: 38,
		visibility: "public",
		startedAt: startedMinutesAgo(134),
		followed: false,
	},
	{
		id: "r1",
		title: "AT Protocol 勉強会 #12 Lexicon 入門",
		hostHandle: "atdev.example",
		speakers: ["atdev", "mika", "kenta", "yu"],
		talking: 0,
		listenerCount: 112,
		visibility: "public",
		startedAt: startedMinutesAgo(48),
		followed: true,
	},
	{
		id: "r2",
		title: "朝のゆるラジオ",
		hostHandle: "asa.example",
		speakers: ["asa", "koharu"],
		talking: 0,
		listenerCount: 9,
		visibility: "followers",
		startedAt: startedMinutesAgo(21),
		followed: true,
	},
	{
		id: "r3",
		title: "ボドゲ感想戦",
		hostHandle: "boardgame.example",
		speakers: ["boardgame", "sora", "ren", "mei", "taku", "yuzu"],
		talking: 1,
		listenerCount: 21,
		visibility: "mutuals",
		startedAt: startedMinutesAgo(65),
		followed: false,
	},
	{
		id: "r4",
		title: "Bluecast おつかれさま会",
		hostHandle: "thanks.example",
		speakers: ["thanks", "haru", "nao", "kaede", "jun"],
		talking: 0,
		listenerCount: 204,
		visibility: "public",
		startedAt: startedMinutesAgo(12),
		followed: false,
	},
	{
		id: "r5",
		title: "PWA の通知、みんなどうしてる？",
		hostHandle: "pwa.example",
		speakers: ["pwa", "ichi", "mone"],
		talking: 1,
		listenerCount: 15,
		visibility: "public",
		startedAt: startedMinutesAgo(33),
		followed: false,
	},
];

export function exampleViewer(): Viewer | null {
	return anon ? null : VIEWER;
}

export function exampleRooms(): RoomSummary[] {
	if (empty) return [];
	return anon ? ROOMS.filter((r) => r.visibility === "public") : ROOMS;
}

// ---------- ルーム（Room DO の代わり） ----------

// 自分が開いたルーム。申請はまだ無い
const created = new Set<string>();

const shortName = (handle: string) => handle.split(".")[0] ?? handle;

export function exampleCreateRoom(input: {
	title: string;
	visibility: Visibility;
}): string {
	const id = `n${Date.now().toString(36)}`;
	ROOMS.unshift({
		id,
		title: input.title,
		hostHandle: VIEWER.handle,
		speakers: [shortName(VIEWER.handle)],
		talking: 0,
		listenerCount: 0,
		visibility: input.visibility,
		startedAt: Math.floor(Date.now() / 1000),
		followed: false,
	});
	created.add(id);
	return id;
}

function speaker(name: string, role: Speaker["role"], muted: boolean): Speaker {
	return {
		did: `did:plc:example-${name}`,
		handle: `${name}.example`,
		displayName: name,
		avatarUrl: null,
		role,
		muted,
		sfu: null,
	};
}

function mySpeaker(viewer: Viewer, role: Speaker["role"], muted: boolean) {
	return { ...viewer, role, muted, sfu: null };
}

// 申請した人と、何秒前に申請したか
const REQUESTS: [string, number][] = [
	["hana", 120],
	["tomo", 40],
];
const MANY_REQUESTS: [string, number][] = [
	"hana",
	"tomo",
	"sora",
	"ren",
	"mei",
	"taku",
	"yuzu",
	"koharu",
	"aoi",
	"jun",
	"kaede",
	"nao",
].map((n, i) => [n, (i + 1) * 60]);

function requestsOf(list: [string, number][]): MicRequest[] {
	const now = Math.floor(Date.now() / 1000);
	return list.map(([n, ago]) => ({
		did: `did:plc:example-${n}`,
		handle: `${n}.example`,
		displayName: n,
		avatarUrl: null,
		requestedAt: now - ago,
	}));
}

function isRole(v: string | null): v is Role {
	return v === "host" || v === "speaker" || v === "listener";
}

export function exampleConnectRoom(
	roomId: string,
	onMessage: (msg: ServerMsg) => void,
): RoomConnection | null {
	const room = ROOMS.find((r) => r.id === roomId);
	if (!room) return null;
	const viewer = exampleViewer();
	const mine = !!viewer && room.hostHandle === viewer.handle;
	const role: Role = !viewer
		? "listener"
		: isRole(asRole)
			? asRole
			: mine
				? "host"
				: "listener";

	// 先頭がホスト。2 人目はミュートにしておく
	let speakers = room.speakers.map((n, i) =>
		speaker(n, i === 0 ? "host" : "speaker", i === 1),
	);
	if (viewer && (mine || role === "host"))
		speakers[0] = mySpeaker(viewer, "host", false);
	if (viewer && role === "speaker")
		speakers = [...speakers.slice(0, 5), mySpeaker(viewer, "speaker", true)];
	const hostDid = speakers[0]?.did ?? "";
	let requests =
		role !== "host" || noreq || created.has(roomId)
			? []
			: requestsOf(many ? MANY_REQUESTS : REQUESTS);
	const you = { did: viewer?.did ?? "", role };

	let closed = false;
	// サーバから届くのを真似て、少し後に渡す
	const emit = (msg: ServerMsg) =>
		setTimeout(() => {
			if (!closed) onMessage(msg);
		}, 0);

	emit({
		t: "room.state",
		room: {
			id: room.id,
			title: room.title,
			visibility: room.visibility,
			hostDid,
			startedAt: room.startedAt,
		},
		you,
		speakers,
		requests,
		listenerCount: room.listenerCount,
	});

	return {
		send(msg) {
			if (closed) return;
			if (msg.t === "mic.approve" && role === "host") {
				const req = requests.find((r) => r.did === msg.did);
				if (!req) return;
				if (speakers.length >= 6) {
					emit({
						t: "error",
						code: "stage_full",
						message: "話し手は満席です",
					});
					return;
				}
				requests = requests.filter((r) => r !== req);
				const s: Speaker = {
					did: req.did,
					handle: req.handle,
					displayName: req.displayName,
					avatarUrl: req.avatarUrl,
					role: "speaker",
					muted: false,
					sfu: null,
				};
				speakers = [...speakers, s];
				emit({ t: "mic.withdrawn", did: req.did });
				emit({ t: "speaker.joined", speaker: s });
			} else if (msg.t === "mic.reject" && role === "host") {
				requests = requests.filter((r) => r.did !== msg.did);
				emit({ t: "mic.withdrawn", did: msg.did });
			} else if (msg.t === "mute.set") {
				const me = speakers.find((s) => s.did === you.did);
				if (!me) return;
				speakers = speakers.map((s) =>
					s === me ? { ...s, muted: msg.muted } : s,
				);
				emit({
					t: "speaker.updated",
					did: me.did,
					muted: msg.muted,
					sfu: null,
				});
			} else if (msg.t === "room.end" && role === "host") {
				const i = ROOMS.indexOf(room);
				if (i >= 0) ROOMS.splice(i, 1);
				emit({ t: "room.ended", reason: "host" });
			}
			// ほかのメッセージ（申請・音声）は、それぞれの issue で受ける
		},
		close() {
			closed = true;
		},
	};
}
