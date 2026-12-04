import type { ServerMsg, Speaker } from "@lines/shared";
import { expect, test } from "vitest";
import { initialRoomStore, type RoomStore, roomReducer } from "./roomStore";

const spk = (name: string, role: Speaker["role"] = "speaker"): Speaker => ({
	did: `did:plc:${name}`,
	handle: `${name}.example`,
	displayName: name,
	avatarUrl: null,
	role,
	muted: false,
	sfu: null,
});

const stateMsg: ServerMsg = {
	t: "room.state",
	room: {
		id: "r1",
		title: "勉強会",
		visibility: "public",
		hostDid: "did:plc:host",
		startedAt: 100,
	},
	you: { did: "did:plc:me", role: "listener" },
	speakers: [spk("host", "host"), spk("mika")],
	requests: [
		{
			did: "did:plc:hana",
			handle: "hana.example",
			displayName: "hana",
			avatarUrl: null,
			requestedAt: 90,
		},
	],
	listenerCount: 10,
};

const run = (...msgs: ServerMsg[]) =>
	msgs.reduce<RoomStore>(roomReducer, initialRoomStore);

test("room.state をそのまま状態にする", () => {
	const s = run(stateMsg).state;
	expect(s?.room.title).toBe("勉強会");
	expect(s?.speakers.map((x) => x.handle)).toEqual([
		"host.example",
		"mika.example",
	]);
	expect(s).not.toHaveProperty("t");
});

test("room.state の前に来た差分は捨てる", () => {
	expect(run({ t: "listeners", count: 3 }).state).toBeNull();
});

test("話し手の参加・更新・退出", () => {
	const s = run(
		stateMsg,
		{ t: "speaker.joined", speaker: spk("hana") },
		{
			t: "speaker.updated",
			did: "did:plc:mika",
			muted: true,
			sfu: { sessionId: "s", trackName: "t" },
		},
		{ t: "speaker.left", did: "did:plc:host" },
	).state;
	expect(s?.speakers.map((x) => [x.handle, x.muted, x.sfu?.trackName])).toEqual(
		[
			["mika.example", true, "t"],
			["hana.example", false, undefined],
		],
	);
});

test("同じ人の speaker.joined は重ねない", () => {
	const s = run(stateMsg, { t: "speaker.joined", speaker: spk("mika") }).state;
	expect(s?.speakers).toHaveLength(2);
});

test("マイク申請の追加と取り下げ", () => {
	const req = {
		did: "did:plc:tomo",
		handle: "tomo.example",
		displayName: "tomo",
		avatarUrl: null,
		requestedAt: 95,
	};
	const added = run(stateMsg, { t: "mic.requested", request: req }).state;
	expect(added?.requests.map((r) => r.handle)).toEqual([
		"hana.example",
		"tomo.example",
	]);
	const after = run(
		stateMsg,
		{ t: "mic.requested", request: req },
		{ t: "mic.withdrawn", did: "did:plc:hana" },
	).state;
	expect(after?.requests.map((r) => r.handle)).toEqual(["tomo.example"]);
});

test("立場と聴衆数が変わる", () => {
	const s = run(
		stateMsg,
		{ t: "role.changed", role: "speaker" },
		{ t: "listeners", count: 42 },
	).state;
	expect(s?.you).toEqual({ did: "did:plc:me", role: "speaker" });
	expect(s?.listenerCount).toBe(42);
});

test("終了とエラーを持つ。音声と申請結果は状態を変えない", () => {
	const base = run(stateMsg);
	expect(
		roomReducer(base, { t: "rtc.signal", from: "x", kind: "ice", data: "" }),
	).toBe(base);
	expect(roomReducer(base, { t: "mic.result", approved: true })).toBe(base);

	const s = run(
		stateMsg,
		{ t: "error", code: "stage_full", message: "満席" },
		{ t: "room.ended", reason: "host" },
	);
	expect(s.ended).toBe("host");
	expect(s.error).toEqual({ code: "stage_full", message: "満席" });
	expect(s.state?.room.id).toBe("r1");
});
