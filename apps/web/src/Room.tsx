import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import type { MicRequest, Speaker } from "@lines/shared";
import {
	type ReactNode,
	useEffect,
	useState,
	useSyncExternalStore,
} from "react";
import { Link, Redirect, useLocation } from "wouter";
import type { Viewer, Visibility } from "./api";
import { elapsed, fmt, VISIBILITY_LABEL } from "./Rooms";
import { type RoomState, useRoom } from "./roomStore";
import { Avatar, Icon } from "./shell";

// 話し手はホストを含めて最大 6 人
const STAGE_MAX = 6;

// マイク申請の同意文（申請の流れは #13）。録音は M1 に入れない
export const MIC_CONSENT = {
	recording:
		"このルームは録音されます。録音はホストが行い、あとで公開されることがあります。",
	ip: "登壇中は話し手どうしが直接つながるため、IP アドレスが他の話し手に見えます。",
	agree: "録音と IP アドレスの公開に同意する",
} as const;

const scopeLabel = (v: string) => VISIBILITY_LABEL[v as Visibility] ?? v;

// 申請からの経過を「40 秒前」「2 分前」で出す
function ago(at: number, now: number) {
	const sec = Math.max(0, now - at);
	if (sec < 60) return `${sec} 秒前`;
	if (sec < 3600) return `${Math.floor(sec / 60)} 分前`;
	return `${Math.floor(sec / 3600)} 時間前`;
}

// PC 幅（styles.css の @media と同じ境目）では話し手のアバターを大きくする
const WIDE_QUERY = "(min-width: 960px)";
function subscribeWide(onChange: () => void) {
	const mq = window.matchMedia?.(WIDE_QUERY);
	mq?.addEventListener("change", onChange);
	return () => mq?.removeEventListener("change", onChange);
}
const isWide = () => window.matchMedia?.(WIDE_QUERY).matches ?? false;

function Speakers({ speakers }: { speakers: Speaker[] }) {
	const size = useSyncExternalStore(subscribeWide, isWide) ? 64 : 40;
	const slots = Array.from({ length: STAGE_MAX }, (_, i) => speakers[i]);
	return (
		<div className="speakers">
			{slots.map((s, i) =>
				s ? (
					<div key={s.did} className={s.muted ? "spk mute" : "spk"}>
						<span className="ring">
							<Avatar name={s.handle} size={size} />
						</span>
						<span className="nmw">
							<span className="nm trunc">{s.displayName}</span>
							<span className="sub">
								{s.role === "host" ? "ホスト" : s.muted ? "ミュート" : " "}
							</span>
						</span>
					</div>
				) : (
					// biome-ignore lint/suspicious/noArrayIndexKey: 空き席は位置で決まる
					<div key={`empty-${i}`} className="spk empty">
						<span className="ring">
							<span className="av" style={{ width: size, height: size }} />
						</span>
						<span className="nm">空き</span>
					</div>
				),
			)}
		</div>
	);
}

function RequestRow({
	req,
	full,
	now,
	onApprove,
	onReject,
}: {
	req: MicRequest;
	full: boolean;
	now: number;
	onApprove: () => void;
	onReject: () => void;
}) {
	return (
		<div className="rq">
			<Avatar name={req.handle} size={32} />
			<div className="b">
				<div className="n trunc">{req.handle}</div>
				<div className="h trunc">{ago(req.requestedAt, now)}</div>
			</div>
			<button
				type="button"
				className="btn plain sm"
				aria-label={`${req.handle} の申請を却下`}
				onClick={onReject}
			>
				却下
			</button>
			<button
				type="button"
				className="btn pri sm"
				aria-label={`${req.handle} の申請を承認`}
				disabled={full}
				onClick={onApprove}
			>
				承認
			</button>
		</div>
	);
}

// ホストにだけ出す申請の欄。3 件以上は 2 件だけ出し、残りはシートで見る
function Requests({
	state,
	now,
	approve,
	reject,
}: {
	state: RoomState;
	now: number;
	approve: (did: string) => void;
	reject: (did: string) => void;
}) {
	const [open, setOpen] = useState(false);
	const reqs = state.requests;
	const full = state.speakers.length >= STAGE_MAX;
	const free = STAGE_MAX - state.speakers.length;
	const n = reqs.length;
	const row = (r: MicRequest) => (
		<RequestRow
			key={r.did}
			req={r}
			full={full}
			now={now}
			onApprove={() => approve(r.did)}
			onReject={() => reject(r.did)}
		/>
	);
	const shown = n >= 3 ? reqs.slice(0, 2) : reqs;

	return (
		<div className="reqs">
			<div className="label">
				<span>
					マイク申請 <span className="num">{n}</span>
				</span>
				<span className="sp" />
				<span>
					{full ? (
						<span className="full">満席</span>
					) : (
						<>
							空き <span className="num">{free}</span> 席
						</>
					)}
				</span>
			</div>
			{n === 0 ? (
				<div className="none">申請はありません</div>
			) : (
				<>
					{full && (
						<div className="note-line">
							満席のため承認できません。話し手を聴衆に戻すと承認できます。
						</div>
					)}
					{shown.map(row)}
					{n >= 3 && (
						<button
							type="button"
							className="rq-more"
							onClick={() => setOpen(true)}
						>
							ほか <span className="num">{n - 2}</span> 件
						</button>
					)}
				</>
			)}
			<Dialog.Root open={open} onOpenChange={setOpen}>
				<Dialog.Portal>
					<Dialog.Backdrop className="scrim" />
					<Dialog.Popup className="sheet">
						<Dialog.Title>
							マイク申請 <span className="num">{n}</span>
						</Dialog.Title>
						<p className="lead">
							{full ? (
								"満席のため承認できません。"
							) : (
								<>
									空き <span className="num">{free}</span> 席
								</>
							)}
						</p>
						<div className="reqs">
							{n ? reqs.map(row) : <div className="none">申請はありません</div>}
						</div>
					</Dialog.Popup>
				</Dialog.Portal>
			</Dialog.Root>
		</div>
	);
}

function EndButton({
	listenerCount,
	onEnd,
}: {
	listenerCount: number;
	onEnd: () => void;
}) {
	return (
		<AlertDialog.Root>
			<AlertDialog.Trigger className="act leave">
				<Icon name="power" />
				終了
			</AlertDialog.Trigger>
			<AlertDialog.Portal>
				<AlertDialog.Backdrop className="scrim" />
				<AlertDialog.Popup className="sheet">
					<AlertDialog.Title>ルームを終了</AlertDialog.Title>
					<AlertDialog.Description className="lead">
						話し手と聴衆 <span className="num">{fmt(listenerCount)}</span>{" "}
						人の接続が切れます。
					</AlertDialog.Description>
					<div className="row-btns">
						<AlertDialog.Close className="btn plain">
							キャンセル
						</AlertDialog.Close>
						<button type="button" className="bigbtn danger" onClick={onEnd}>
							終了する
						</button>
					</div>
				</AlertDialog.Popup>
			</AlertDialog.Portal>
		</AlertDialog.Root>
	);
}

// ルーム。聴衆・話し手・ホストで下の操作が変わる。M1 はリアクションとコメントを出さない
export function Room({ id, viewer }: { id: string; viewer: Viewer | null }) {
	const { store, send, missing } = useRoom(id);
	const [, navigate] = useLocation();
	// 聴衆の消音は自分の聞こえだけ（音声は別の issue）
	const [hearingOff, setHearingOff] = useState(false);

	useEffect(() => {
		if (store.ended) navigate("/");
	}, [store.ended, navigate]);

	if (missing) return <Redirect to="/" />;
	const s = store.state;
	if (!s) return null;

	const now = Math.floor(Date.now() / 1000);
	const role = s.you.role;
	const full = s.speakers.length >= STAGE_MAX;
	const me = s.speakers.find((x) => x.did === s.you.did);

	let acts: ReactNode;
	if (role === "listener") {
		const hand = !viewer ? null : full ? (
			<div className="minichip full">
				<span>
					<Icon name="hand" small />
					話し手は満席
				</span>
			</div>
		) : (
			// 申請のシートと同意は #13
			<button type="button" className="act hand">
				<Icon name="hand" />
				話したい
			</button>
		);
		acts = (
			<div className="acts2">
				{viewer ? (
					<span className="sp" />
				) : (
					<div className="anon-line">
						<span>
							ログインなしで聴いています
							<br />
							<Link href="/login">Bluesky でログイン</Link>
						</span>
					</div>
				)}
				{hand}
				<button
					type="button"
					className="act"
					aria-pressed={hearingOff}
					onClick={() => setHearingOff(!hearingOff)}
				>
					<Icon name={hearingOff ? "voloff" : "vol"} />
					{hearingOff ? "消音中" : "消音"}
				</button>
				<Link className="act leave" href="/">
					<Icon name="door" />
					退室
				</Link>
			</div>
		);
	} else {
		// 登壇中は、自分のマイクが主な操作になる
		const micOn = !!me && !me.muted;
		acts = (
			<div className="acts">
				<div className="side" />
				<button
					type="button"
					className={micOn ? "bigbtn" : "bigbtn ghost"}
					aria-pressed={micOn}
					disabled={!me}
					onClick={() => me && send({ t: "mute.set", muted: !me.muted })}
				>
					<Icon name={micOn ? "mic" : "micoff"} />
					{micOn ? "マイク オン" : "マイク オフ"}
				</button>
				<div className="side r">
					{role === "host" ? (
						<EndButton
							listenerCount={s.listenerCount}
							onEnd={() => send({ t: "room.end" })}
						/>
					) : (
						<Link className="act leave" href="/">
							<Icon name="door" />
							退室
						</Link>
					)}
				</div>
			</div>
		);
	}

	return (
		<div className="room">
			<div className="room-main">
				<header className="rhead">
					<Link className="iconbtn" href="/" aria-label="一覧へ">
						<Icon name="down" />
					</Link>
					<div className="t">
						<h1 className="clamp2">{s.room.title}</h1>
						<div className="meta">
							<span className="mk live">LIVE</span>
							<span className="bar">｜</span>
							<span className="shrink">{scopeLabel(s.room.visibility)}</span>
							<span className="dot" />
							<span>
								聴衆&nbsp;<span className="num">{fmt(s.listenerCount)}</span>
							</span>
							<span className="dot" />
							<span>
								経過&nbsp;
								<span className="num">{elapsed(s.room.startedAt, now)}</span>
							</span>
						</div>
					</div>
				</header>
				<div className="rbody">
					<div className="inner-col">
						<div className="sec">
							<div className="label">
								<span className={full ? "full" : ""}>
									話し手{" "}
									<span className="num">
										{s.speakers.length}/{STAGE_MAX}
									</span>
									{full && "・満席"}
								</span>
							</div>
							<Speakers speakers={s.speakers} />
						</div>
						{role === "host" && (
							<div className="sec">
								<Requests
									state={s}
									now={now}
									approve={(did) => send({ t: "mic.approve", did })}
									reject={(did) => send({ t: "mic.reject", did })}
								/>
							</div>
						)}
					</div>
				</div>
				<div className="ctrl">{acts}</div>
			</div>
		</div>
	);
}
