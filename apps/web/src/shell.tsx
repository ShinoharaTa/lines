import { useEffect, useState } from "react";
import { Link } from "wouter";
import type { Viewer } from "./api";

// アイコン（docs/design/mock.html と同じ線画）
const ICONS = {
	radio:
		'<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 010 8.4M7.8 16.2a6 6 0 010-8.4M19 5a10 10 0 010 14M5 19A10 10 0 015 5"/>',
	users:
		'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M21.5 20a6.5 6.5 0 00-4-6"/>',
	person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
	plus: '<path d="M12 5v14M5 12h14"/>',
	gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
	chevr: '<path d="M9 6l6 6-6 6"/>',
	back: '<path d="M15 18l-6-6 6-6"/>',
	down: '<path d="M6 9l6 6 6-6"/>',
	mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
	micoff:
		'<path d="M3 3l18 18"/><path d="M9 9v2a3 3 0 005.1 2.1M15 9.3V6a3 3 0 00-5.7-1.3"/><path d="M19 11a7 7 0 01-1.3 4M5 11a7 7 0 0010.5 6M12 18v3"/>',
	vol: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14"/>',
	voloff: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/>',
	door: '<path d="M14 4h4a2 2 0 012 2v12a2 2 0 01-2 2h-4"/><path d="M10 16l-4-4 4-4M6 12h10"/>',
	hand: '<path d="M18 11V6a2 2 0 00-4 0"/><path d="M14 10V4a2 2 0 00-4 0v2"/><path d="M10 10.5V6a2 2 0 00-4 0v8"/><path d="M18 8a2 2 0 114 0v6a8 8 0 01-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 012.8-2.8L7 15"/>',
	power: '<path d="M12 3v9"/><path d="M6.3 6.3a8 8 0 1011.4 0"/>',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, small }: { name: IconName; small?: boolean }) {
	return (
		<svg
			className={small ? "ico s" : "ico"}
			viewBox="0 0 24 24"
			aria-hidden="true"
			// biome-ignore lint/security/noDangerouslySetInnerHtml: 固定の SVG パスだけを入れる
			dangerouslySetInnerHTML={{ __html: ICONS[name] }}
		/>
	);
}

// 画像の無いアバターは、名前から決めた色に頭文字を載せる
const HUES = [
	"#f5a524",
	"#ff9b6a",
	"#e8c27a",
	"#d7a6ff",
	"#8fcf8a",
	"#7fc8e8",
	"#f08fa8",
	"#c9b38f",
	"#ffb3a0",
	"#a8d8c4",
];
function hue(s: string) {
	let h = 0;
	for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
	return HUES[h % HUES.length];
}

export function Avatar({ name, size }: { name: string; size: number }) {
	return (
		<span
			className="av"
			style={{
				width: size,
				height: size,
				background: hue(name),
				fontSize: Math.round(size * 0.42),
			}}
		>
			{name.replace(/^@/, "").charAt(0).toUpperCase()}
		</span>
	);
}

export type Tab = "rooms" | "following" | "me";

export function Topbar({ on, viewer }: { on: Tab; viewer: Viewer | null }) {
	return (
		<header className="topbar">
			<Link className="logo" href="/">
				LINES
			</Link>
			<nav className="desk-nav">
				<Link href="/" className={on === "rooms" ? "on" : ""}>
					聴く
				</Link>
				{viewer && (
					<>
						<Link href="/following" className={on === "following" ? "on" : ""}>
							フォロー中
						</Link>
						<Link href="/me" className={on === "me" ? "on" : ""}>
							自分
						</Link>
					</>
				)}
			</nav>
			<div className="sp" />
			{viewer ? (
				<>
					<Link className="hbtn" href="/create">
						<Icon name="plus" />
						ルームを開く
					</Link>
					<Link className="d-av" href="/me" aria-label="自分">
						<Avatar name={viewer.handle} size={28} />
					</Link>
				</>
			) : (
				<Link className="hbtn login" href="/login">
					Bluesky でログイン
				</Link>
			)}
		</header>
	);
}

// スマホの下ナビ。未ログインでは出さない
export function Tabbar({ on, viewer }: { on: Tab; viewer: Viewer | null }) {
	if (!viewer) return null;
	const tab = (t: Tab, href: string, icon: IconName, label: string) => (
		<Link
			className={on === t ? "tab on" : "tab"}
			href={href}
			aria-current={on === t ? "page" : undefined}
		>
			<Icon name={icon} />
			{label}
		</Link>
	);
	return (
		<nav className="tabbar" aria-label="メイン">
			{tab("rooms", "/", "radio", "聴く")}
			{tab("following", "/following", "users", "フォロー中")}
			{tab("me", "/me", "person", "自分")}
		</nav>
	);
}

// 取得関数の結果を持つ。読み込み中は undefined
export function useLoaded<T>(load: () => Promise<T>): T | undefined {
	const [value, setValue] = useState<T>();
	useEffect(() => {
		let alive = true;
		load().then((v) => {
			if (alive) setValue(v);
		});
		return () => {
			alive = false;
		};
	}, [load]);
	return value;
}
