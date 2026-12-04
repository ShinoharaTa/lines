// ルームの状態の入口。サーバからの ServerMsg を roomReducer に通して状態を作る
import type { ClientMsg, ServerMsg } from "@lines/shared";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { connectRoom, type RoomConnection } from "./api";

type RoomStateMsg = Extract<ServerMsg, { t: "room.state" }>;
// room.state と同じ形（t を除く）
export type RoomState = Omit<RoomStateMsg, "t">;
export type EndReason = Extract<ServerMsg, { t: "room.ended" }>["reason"];
export type RoomError = Omit<Extract<ServerMsg, { t: "error" }>, "t">;

export type RoomStore = {
	// room.state を受け取るまでは null
	state: RoomState | null;
	ended: EndReason | null;
	error: RoomError | null;
};

export const initialRoomStore: RoomStore = {
	state: null,
	ended: null,
	error: null,
};

export function roomReducer(store: RoomStore, msg: ServerMsg): RoomStore {
	if (msg.t === "room.state") {
		const { t: _, ...state } = msg;
		return { ...store, state };
	}
	if (msg.t === "room.ended") return { ...store, ended: msg.reason };
	if (msg.t === "error")
		return { ...store, error: { code: msg.code, message: msg.message } };

	const s = store.state;
	if (!s) return store;
	const next = (patch: Partial<RoomState>) => ({
		...store,
		state: { ...s, ...patch },
	});
	switch (msg.t) {
		case "speaker.joined":
			return next({
				speakers: [
					...s.speakers.filter((x) => x.did !== msg.speaker.did),
					msg.speaker,
				],
			});
		case "speaker.left":
			return next({ speakers: s.speakers.filter((x) => x.did !== msg.did) });
		case "speaker.updated":
			return next({
				speakers: s.speakers.map((x) =>
					x.did === msg.did ? { ...x, muted: msg.muted, sfu: msg.sfu } : x,
				),
			});
		case "mic.requested":
			return next({
				requests: [
					...s.requests.filter((r) => r.did !== msg.request.did),
					msg.request,
				],
			});
		case "mic.withdrawn":
			return next({ requests: s.requests.filter((r) => r.did !== msg.did) });
		case "role.changed":
			return next({ you: { ...s.you, role: msg.role } });
		case "listeners":
			return next({ listenerCount: msg.count });
		default:
			// mic.result（申請の結果: #13）と rtc.signal（音声: 別の issue）は状態を変えない
			return store;
	}
}

// ルームにつなぎ、状態と送信の口を返す。missing は、そのルームが無いとき true
export function useRoom(roomId: string) {
	const [store, dispatch] = useReducer(roomReducer, initialRoomStore);
	const [missing, setMissing] = useState(false);
	const conn = useRef<RoomConnection | null>(null);

	useEffect(() => {
		const c = connectRoom(roomId, dispatch);
		conn.current = c;
		setMissing(!c);
		return () => {
			c?.close();
			conn.current = null;
		};
	}, [roomId]);

	const send = useCallback((msg: ClientMsg) => conn.current?.send(msg), []);
	return { store, send, missing };
}
