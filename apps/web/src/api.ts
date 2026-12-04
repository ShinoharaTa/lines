// 画面が使うデータの取得はここに集める。API ができたら中身を fetch に差し替える
import type { ClientMsg, ServerMsg } from "@lines/shared";
import {
	exampleConnectRoom,
	exampleCreateRoom,
	exampleRooms,
	exampleViewer,
} from "./exampleData";

export type Visibility = "public" | "followers" | "mutuals" | "link";

export type Viewer = {
	did: string;
	handle: string;
	displayName: string;
	avatarUrl: string | null;
};

export type RoomSummary = {
	id: string;
	title: string;
	hostHandle: string;
	// 話し手の表示名。talking は今話している人の添字
	speakers: string[];
	talking: number;
	listenerCount: number;
	visibility: Visibility;
	// epoch 秒
	startedAt: number;
	// 自分がフォローしている人が話しているか
	followed: boolean;
};

// ログインしていなければ null（ログインは #6）
export async function fetchViewer(): Promise<Viewer | null> {
	return exampleViewer();
}

// 自分が入れるルームだけを返す（未ログインなら全体公開のみ）
export async function fetchRooms(): Promise<RoomSummary[]> {
	return exampleRooms();
}

// ルームを開き、その id を返す（API は #8）
export async function createRoom(input: {
	title: string;
	visibility: Visibility;
}): Promise<string> {
	return exampleCreateRoom(input);
}

export type RoomConnection = {
	send: (msg: ClientMsg) => void;
	close: () => void;
};

// ルームにつなぐ。受け取った ServerMsg は onMessage に渡す。ルームが無ければ null
// Room DO（#10）ができたら WebSocket に差し替える
export function connectRoom(
	roomId: string,
	onMessage: (msg: ServerMsg) => void,
): RoomConnection | null {
	return exampleConnectRoom(roomId, onMessage);
}
