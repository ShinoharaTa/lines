import { useState } from "react";
import { useLocation } from "wouter";
import { createRoom, type Viewer, type Visibility } from "./api";
import { VISIBILITY_LABEL } from "./Rooms";
import { Icon, Topbar } from "./shell";

const TITLE_MAX = 80;

// 公開範囲と、その下に添える説明
const SCOPES: [Visibility, string][] = [
	["public", "未ログインでも聴ける"],
	["followers", ""],
	["mutuals", ""],
	["link", "一覧に出ない"],
];

// ルームを開く。録音・告知・スライド・部屋のイメージは M1 に入れないので出さない
export function Create({ viewer }: { viewer: Viewer }) {
	const [, navigate] = useLocation();
	const [title, setTitle] = useState("");
	const [scope, setScope] = useState<Visibility>("public");
	const [busy, setBusy] = useState(false);
	const ready = title.trim().length > 0 && !busy;

	const back = () => {
		if (history.length > 1) history.back();
		else navigate("/me");
	};
	const submit = async () => {
		if (!ready) return;
		setBusy(true);
		const id = await createRoom({ title: title.trim(), visibility: scope });
		navigate(`/rooms/${id}`);
	};

	return (
		<>
			<Topbar on="me" viewer={viewer} />
			<main className="page">
				<div className="form">
					<div className="backhead">
						<button
							type="button"
							className="iconbtn"
							aria-label="戻る"
							onClick={back}
						>
							<Icon name="back" />
						</button>
						<h1 className="h1">ルームを開く</h1>
					</div>
					<div className="field">
						<label className="lbl" htmlFor="room-title">
							タイトル
						</label>
						<textarea
							id="room-title"
							className="tinput"
							rows={1}
							placeholder="タイトル"
							maxLength={TITLE_MAX}
							value={title}
							// タイトルは 1 行にする
							onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
						/>
						<div className="hint num">
							{title.length}/{TITLE_MAX}
						</div>
					</div>
					<div className="field" role="radiogroup" aria-labelledby="room-scope">
						<div className="lbl" id="room-scope">
							公開範囲
						</div>
						{SCOPES.map(([k, d]) => (
							<label key={k} className={scope === k ? "opt on" : "opt"}>
								<input
									type="radio"
									className="vh"
									name="visibility"
									value={k}
									checked={scope === k}
									onChange={() => setScope(k)}
								/>
								<span className="dot" />
								<span>{VISIBILITY_LABEL[k]}</span>
								{d && <span className="d">{d}</span>}
							</label>
						))}
					</div>
					<div className="submit-bar">
						<button
							type="button"
							className="bigbtn"
							disabled={!ready}
							onClick={submit}
						>
							ルームを開始
						</button>
					</div>
				</div>
			</main>
		</>
	);
}
