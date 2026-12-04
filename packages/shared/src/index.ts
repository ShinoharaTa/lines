// web と worker で共有する型をここに置く

// Room DO の WebSocket メッセージ（docs/architecture.md）。本人の DID は Cookie で決まるので載せない
export type Role = "host" | "speaker" | "listener";

export type Speaker = {
	did: string;
	handle: string;
	displayName: string;
	avatarUrl: string | null;
	role: "host" | "speaker";
	muted: boolean;
	sfu: { sessionId: string; trackName: string } | null;
};

export type MicRequest = {
	did: string;
	handle: string;
	displayName: string;
	avatarUrl: string | null;
	requestedAt: number;
};

export type ClientMsg =
	| { t: "mic.request"; agreedIpExposure: true }
	| { t: "mic.cancel" }
	| { t: "mic.approve"; did: string }
	| { t: "mic.reject"; did: string }
	| { t: "stage.leave" }
	| { t: "stage.remove"; did: string }
	| { t: "mute.set"; muted: boolean }
	| {
			t: "rtc.signal";
			to: string;
			kind: "offer" | "answer" | "ice";
			data: string;
	  }
	| { t: "sfu.published"; sessionId: string; trackName: string }
	| { t: "room.end" };

// requests、mic.requested、mic.withdrawn はホストにだけ送る
export type ServerMsg =
	| {
			t: "room.state";
			room: {
				id: string;
				title: string;
				visibility: string;
				hostDid: string;
				startedAt: number;
			};
			you: { did: string; role: Role };
			speakers: Speaker[];
			requests: MicRequest[];
			listenerCount: number;
	  }
	| { t: "speaker.joined"; speaker: Speaker }
	| { t: "speaker.left"; did: string }
	| { t: "speaker.updated"; did: string; muted: boolean; sfu: Speaker["sfu"] }
	| { t: "mic.requested"; request: MicRequest }
	| { t: "mic.withdrawn"; did: string }
	| { t: "mic.result"; approved: boolean }
	| { t: "role.changed"; role: Role }
	| {
			t: "rtc.signal";
			from: string;
			kind: "offer" | "answer" | "ice";
			data: string;
	  }
	| { t: "listeners"; count: number }
	| { t: "room.ended"; reason: "host" | "empty" | "admin" }
	| {
			t: "error";
			code: "forbidden" | "stage_full" | "bad_message" | "replaced";
			message: string;
	  };
