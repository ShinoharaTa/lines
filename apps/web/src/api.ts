// 画面が使うデータの取得はここに集める。API ができたら中身を fetch に差し替える
import { exampleRooms, exampleViewer } from "./exampleData";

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
