import { Link, Redirect, Route, Switch } from "wouter";
import { fetchViewer, type Viewer } from "./api";
import { Create } from "./Create";
import { Me, Settings } from "./Me";
import { Notices } from "./notice";
import { Room } from "./Room";
import { Rooms } from "./Rooms";
import { type Tab, Tabbar, Topbar, useLoaded } from "./shell";
import { useAppTheme } from "./theme";

// まだ作っていない画面（ログイン: #6）
function Pending({
	viewer,
	on,
	title,
}: {
	viewer: Viewer | null;
	on: Tab;
	title: string;
}) {
	return (
		<>
			<Topbar on={on} viewer={viewer} />
			<main className="page">
				<div className="form">
					<h1 className="h1">{title}</h1>
					<div className="empty-state pending-page">
						<p>この画面は準備中です。</p>
						<Link className="btn tight" href="/">
							開催中のルームを見る
						</Link>
					</div>
				</div>
			</main>
			<Tabbar on={on} viewer={viewer} />
		</>
	);
}

// ログインのあとに戻る先を next に持たせる（ログインは #6）
function toLogin() {
	const next = window.location.pathname + window.location.search;
	return `/login?next=${encodeURIComponent(next)}`;
}

export function App() {
	const [theme, setTheme] = useAppTheme();
	// undefined は読み込み中、null は未ログイン
	const viewer = useLoaded(fetchViewer);
	if (viewer === undefined) return null;

	return (
		<>
			<Switch>
				<Route path="/">
					<Rooms viewer={viewer} following={false} />
				</Route>
				<Route path="/rooms/:id">
					{/* M1 はルームに入るのにログインが要る */}
					{(params) =>
						viewer ? (
							<Room key={params.id} id={params.id} />
						) : (
							<Redirect to={toLogin()} replace />
						)
					}
				</Route>
				<Route path="/login">
					<Pending viewer={viewer} on="rooms" title="Bluesky でログイン" />
				</Route>
				{/* ここから下はログインしている人だけ */}
				{viewer && (
					<>
						<Route path="/following">
							<Rooms viewer={viewer} following />
						</Route>
						<Route path="/me">
							<Me viewer={viewer} />
						</Route>
						<Route path="/settings">
							<Settings viewer={viewer} theme={theme} onTheme={setTheme} />
						</Route>
						<Route path="/create">
							<Create viewer={viewer} />
						</Route>
					</>
				)}
				{/* 未ログインで開けない画面と、無い URL は一覧へ */}
				<Redirect to="/" />
			</Switch>
			<Notices />
		</>
	);
}
