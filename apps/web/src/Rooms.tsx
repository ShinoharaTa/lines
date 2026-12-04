import type { ReactNode } from "react";
import { Link } from "wouter";
import {
	fetchRooms,
	type RoomSummary,
	type Viewer,
	type Visibility,
} from "./api";
import { Avatar, Icon, Tabbar, Topbar, useLoaded } from "./shell";

export const VISIBILITY_LABEL: Record<Visibility, string> = {
	public: "全体公開",
	followers: "フォロワーのみ",
	mutuals: "相互フォローのみ",
	link: "リンクを知る人のみ",
};

export const fmt = (n: number) => n.toLocaleString();

// 経過時間を h:mm で出す
export function elapsed(startedAt: number, now: number) {
	const min = Math.max(0, Math.floor((now - startedAt) / 60));
	return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
}

// 一覧の 1 行。M1 の部屋のテーマは「テーマなし」だけなので、アプリの色で塗る
function RoomRow({ room, now }: { room: RoomSummary; now: number }) {
	const talker = room.speakers[room.talking] ?? room.speakers[0] ?? "";
	const others = room.speakers.length - 1;
	const el = elapsed(room.startedAt, now);
	const scope = VISIBILITY_LABEL[room.visibility];
	return (
		<Link className="row" href={`/rooms/${room.id}`}>
			<span className="cnt num">
				{fmt(room.listenerCount)}
				<small>聴衆</small>
			</span>
			<span className="body">
				<h3 className="clamp2">{room.title}</h3>
				<span className="talking">
					<Avatar name={talker} size={20} />
					<span className="trunc">
						<b>{talker}</b> が話しています
					</span>
					{others > 0 && <span className="more">ほか {others} 人</span>}
				</span>
				<span className="meta m-only">
					<span>
						経過&nbsp;<span className="num">{el}</span>
					</span>
					<span className="dot" />
					<span>{scope}</span>
				</span>
			</span>
			<span className="c-spk">
				<span className="tk">
					<Avatar name={talker} size={22} />
					<span className="trunc">
						<b>{talker}</b> が話しています
					</span>
				</span>
				{others > 0 && (
					<span className="avs">
						{room.speakers
							.filter((_, i) => i !== room.talking)
							.map((n) => (
								<Avatar key={n} name={n} size={18} />
							))}
					</span>
				)}
			</span>
			<span className="c-el num">{el}</span>
			<span className="c-scope">{scope}</span>
		</Link>
	);
}

function RoomRows({ rooms }: { rooms: RoomSummary[] }) {
	const now = Math.floor(Date.now() / 1000);
	return (
		<div className="guide">
			<div className="gh">
				<span>聴衆</span>
				<span>ルーム</span>
				<span>話している人</span>
				<span>経過</span>
				<span>公開範囲</span>
			</div>
			{rooms.map((r) => (
				<RoomRow key={r.id} room={r} now={now} />
			))}
		</div>
	);
}

// 聴く（全体）とフォロー中で共通の一覧
export function Rooms({
	viewer,
	following,
}: {
	viewer: Viewer | null;
	following: boolean;
}) {
	const all = useLoaded(fetchRooms);
	const tab = following ? "following" : "rooms";
	const list = all ? (following ? all.filter((r) => r.followed) : all) : [];
	const fol = list.filter((r) => r.followed);
	const rest = list.filter((r) => !r.followed);
	const total = list.reduce((a, r) => a + r.listenerCount, 0);

	let body: ReactNode;
	if (!all) body = null;
	else if (!list.length)
		body = following ? (
			<div className="empty-state">
				<p>フォロー中の人が話しているルームはありません。</p>
				<Link className="btn tight" href="/">
					開催中のルームを見る
				</Link>
			</div>
		) : (
			<div className="empty-state">
				<p>開催中のルームはありません。</p>
				{viewer && (
					<Link className="btn tight" href="/create">
						<Icon name="plus" small />
						ルームを開く
					</Link>
				)}
			</div>
		);
	else if (following || !viewer || !fol.length)
		body = <RoomRows rooms={list} />;
	else
		body = (
			<>
				<div className="sect">
					<b>フォロー中の人が話しています</b>
					<span className="num">{fol.length}</span>
				</div>
				<RoomRows rooms={fol} />
				<div className="sect">
					<b>ほかのルーム</b>
					<span className="num">{rest.length}</span>
				</div>
				<RoomRows rooms={rest} />
			</>
		);

	return (
		<>
			<Topbar on={tab} viewer={viewer} />
			<main className="page">
				{!viewer && (
					<div className="login-line">
						<span>
							ログインなしで聴けます。全体公開のルームだけ表示しています。
						</span>
					</div>
				)}
				<div className="pagehead">
					{!following && <span className="mk live">LIVE</span>}
					<h1 className="h1">{following ? "フォロー中" : "開催中のルーム"}</h1>
					<span className="sp" />
					{list.length > 0 && (
						<span className="meta">
							<span className="num">{list.length}</span>&nbsp;件
							<span className="dot" />
							聴衆&nbsp;<span className="num">{fmt(total)}</span>&nbsp;人
						</span>
					)}
				</div>
				{body}
			</main>
			<Tabbar on={tab} viewer={viewer} />
		</>
	);
}
