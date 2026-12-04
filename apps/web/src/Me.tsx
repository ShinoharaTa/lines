import { Link } from "wouter";
import type { Viewer } from "./api";
import { Avatar, Icon, Tabbar, Topbar } from "./shell";
import { APP_THEMES, type AppTheme } from "./theme";

function Account({ viewer, size }: { viewer: Viewer; size: number }) {
	return (
		<>
			<Avatar name={viewer.handle} size={size} />
			<div className="b">
				<div className="t">{viewer.displayName}</div>
				<div className="d trunc">@{viewer.handle}</div>
			</div>
		</>
	);
}

// 自分。録音は M1 に入れないので出さない
export function Me({ viewer }: { viewer: Viewer }) {
	return (
		<>
			<Topbar on="me" viewer={viewer} />
			<main className="page">
				<div className="form">
					<h1 className="h1">自分</h1>
					<div className="sgroup first">
						<div className="li">
							<Account viewer={viewer} size={40} />
						</div>
					</div>
					<div className="sgroup">
						<div className="gh">配信する</div>
						<Link className="li" href="/create">
							<Icon name="plus" />
							<div className="b">
								<div className="t">ルームを開く</div>
								<div className="d">タイトルと公開範囲を決めて開始</div>
							</div>
							<span className="chev">
								<Icon name="chevr" small />
							</span>
						</Link>
					</div>
					<div className="sgroup">
						<div className="gh">アカウント</div>
						<Link className="li" href="/settings">
							<Icon name="gear" />
							<div className="b">
								<div className="t">設定</div>
								<div className="d">アプリの色</div>
							</div>
							<span className="chev">
								<Icon name="chevr" small />
							</span>
						</Link>
					</div>
				</div>
			</main>
			<Tabbar on="me" viewer={viewer} />
		</>
	);
}

export function Settings({
	viewer,
	theme,
	onTheme,
}: {
	viewer: Viewer;
	theme: AppTheme;
	onTheme: (t: AppTheme) => void;
}) {
	return (
		<>
			<Topbar on="me" viewer={viewer} />
			<main className="page">
				<div className="form">
					<div className="backhead">
						<Link className="iconbtn" href="/me" aria-label="自分へ戻る">
							<Icon name="back" />
						</Link>
						<h1 className="h1">設定</h1>
					</div>
					<div className="sgroup">
						<div className="gh">Bluesky アカウント</div>
						<div className="li">
							<Account viewer={viewer} size={36} />
						</div>
					</div>
					<div className="sgroup">
						<div className="gh">表示</div>
						<div className="li">
							<div className="b">
								<div className="t">アプリの色</div>
								<div className="d">自動は端末の設定に合わせます</div>
							</div>
							{/* biome-ignore lint/a11y/useSemanticElements: モックと同じ押し切りボタンの組 */}
							<span className="seg" role="group" aria-label="アプリの色">
								{APP_THEMES.map(([k, label]) => (
									<button
										key={k}
										type="button"
										aria-pressed={theme === k}
										onClick={() => onTheme(k)}
									>
										{label}
									</button>
								))}
							</span>
						</div>
					</div>
				</div>
			</main>
			<Tabbar on="me" viewer={viewer} />
		</>
	);
}
