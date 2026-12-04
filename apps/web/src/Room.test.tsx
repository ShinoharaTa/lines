// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

beforeEach(() => {
	vi.resetModules();
});
afterEach(cleanup);

// URL を決めてから読み込む（例データは読み込み時の ?as などを見る）
async function renderAt(url: string) {
	window.history.replaceState(null, "", url);
	const { App } = await import("./App");
	await act(async () => {
		render(<App />);
	});
}

const button = (name: string) => screen.getByRole("button", { name });

test("聴衆: 話したい・消音・退室を出し、申請の欄は出さない", async () => {
	await renderAt("/rooms/r1");
	expect(
		await screen.findByRole("heading", {
			name: "AT Protocol 勉強会 #12 Lexicon 入門",
		}),
	).toBeTruthy();
	expect(screen.getByText("4/6")).toBeTruthy();
	expect(button("話したい")).toBeTruthy();
	expect(screen.getByRole("link", { name: "退室" })).toBeTruthy();
	expect(screen.queryByText(/マイク申請/)).toBeNull();

	fireEvent.click(button("消音"));
	expect(button("消音中").getAttribute("aria-pressed")).toBe("true");
});

test("満席のルームでは、聴衆に「話し手は満席」を出す", async () => {
	await renderAt("/rooms/r3");
	expect(await screen.findByText("話し手は満席")).toBeTruthy();
	expect(screen.getByText("6/6")).toBeTruthy();
	expect(screen.queryByRole("button", { name: "話したい" })).toBeNull();
});

test("話し手: 中央のマイクで自分のミュートを切り替える", async () => {
	await renderAt("/rooms/r1?as=speaker");
	const mic = await screen.findByRole("button", { name: "マイク オフ" });
	await act(async () => {
		fireEvent.click(mic);
		await new Promise((r) => setTimeout(r, 0));
	});
	expect(button("マイク オン").getAttribute("aria-pressed")).toBe("true");
	expect(screen.getByRole("link", { name: "退室" })).toBeTruthy();
});

test("ホスト: 申請を承認すると話し手に加わり、却下すると消える", async () => {
	await renderAt("/rooms/r0");
	expect(await screen.findByText(/^マイク申請/)).toBeTruthy();
	expect(screen.getByText("4/6")).toBeTruthy();

	await act(async () => {
		fireEvent.click(button("hana の申請を承認"));
		await new Promise((r) => setTimeout(r, 0));
	});
	expect(screen.getByText("5/6")).toBeTruthy();
	expect(
		screen.queryByRole("button", { name: "hana の申請を承認" }),
	).toBeNull();

	await act(async () => {
		fireEvent.click(button("tomo の申請を却下"));
		await new Promise((r) => setTimeout(r, 0));
	});
	expect(screen.getByText("申請はありません")).toBeTruthy();
	expect(screen.getByText("5/6")).toBeTruthy();
});

test("ホスト: 申請が 3 件以上なら 2 件だけ出し、残りはシートで見る", async () => {
	await renderAt("/rooms/r0?many");
	const more = await screen.findByRole("button", { name: "ほか 10 件" });
	expect(screen.getAllByRole("button", { name: /の申請を承認$/ })).toHaveLength(
		2,
	);
	await act(async () => {
		fireEvent.click(more);
	});
	const sheet = await screen.findByRole("dialog");
	expect(sheet.textContent).toContain("nao.example");
	// シートが開いている間、後ろの画面は支援技術から隠れる
	expect(screen.getAllByRole("button", { name: /の申請を承認$/ })).toHaveLength(
		12,
	);
});

test("ホスト: 満席なら承認できない", async () => {
	await renderAt("/rooms/r3?as=host");
	expect(
		await screen.findByText(
			"満席のため承認できません。話し手を聴衆に戻すと承認できます。",
		),
	).toBeTruthy();
	expect((button("hana の申請を承認") as HTMLButtonElement).disabled).toBe(
		true,
	);
});

test("ルームを開く: 公開範囲を選んで開くと、ホストとしてルームに入る", async () => {
	await renderAt("/create");
	const start = button("ルームを開始") as HTMLButtonElement;
	expect(start.disabled).toBe(true);

	fireEvent.change(screen.getByLabelText("タイトル"), {
		target: { value: "新しい部屋" },
	});
	fireEvent.click(screen.getByLabelText("相互フォローのみ"));
	expect(
		(screen.getByLabelText("相互フォローのみ") as HTMLInputElement).checked,
	).toBe(true);
	await act(async () => {
		fireEvent.click(start);
	});

	expect(
		await screen.findByRole("heading", { name: "新しい部屋" }),
	).toBeTruthy();
	expect(window.location.pathname).toMatch(/^\/rooms\//);
	expect(screen.getByText("相互フォローのみ")).toBeTruthy();
	expect(screen.getByText("1/6")).toBeTruthy();
	expect(screen.getByText("申請はありません")).toBeTruthy();
	expect(button("マイク オン")).toBeTruthy();
});

test("無いルームは一覧へ戻し、お知らせを出す", async () => {
	await renderAt("/rooms/nope");
	expect(
		await screen.findByRole("heading", { name: "開催中のルーム" }),
	).toBeTruthy();
	expect(await screen.findByText("ルームが見つかりません")).toBeTruthy();
});

test("ホストが終了すると一覧に戻り、お知らせを出す", async () => {
	await renderAt("/rooms/r0");
	await act(async () => {
		fireEvent.click(await screen.findByRole("button", { name: "終了" }));
	});
	await act(async () => {
		fireEvent.click(await screen.findByRole("button", { name: "終了する" }));
		await new Promise((r) => setTimeout(r, 0));
	});
	expect(
		await screen.findByRole("heading", { name: "開催中のルーム" }),
	).toBeTruthy();
	expect(await screen.findByText("ルームは終了しました")).toBeTruthy();
	expect(screen.queryByText("深夜の個人開発もくもく会")).toBeNull();
});

test("未ログインでルームを開くと、元の URL を持ってログインへ送る", async () => {
	await renderAt("/rooms/r1?anon");
	expect(window.location.pathname).toBe("/login");
	expect(new URLSearchParams(window.location.search).get("next")).toBe(
		"/rooms/r1?anon",
	);
});
