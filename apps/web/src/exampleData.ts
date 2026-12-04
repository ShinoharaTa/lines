// API ができるまでの固定の例データ（docs/design/mock.html の例データ）。api.ts からだけ使う
import type { RoomSummary, Viewer } from "./api";

// 画面の状態を確かめるための切り替え（dev のときだけ）。開いたときの URL に ?anon（未ログイン）/ ?empty（0 件）を付ける
const params = new URLSearchParams(
	import.meta.env.DEV && typeof location !== "undefined" ? location.search : "",
);
const anon = params.has("anon");
const empty = params.has("empty");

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
