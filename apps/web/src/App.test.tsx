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
	localStorage.clear();
	delete document.documentElement.dataset.theme;
	vi.resetModules();
});
afterEach(cleanup);

// URL を決めてから読み込む（例データは読み込み時の ?anon を見る）
async function renderAt(url: string) {
	window.history.replaceState(null, "", url);
	const { App } = await import("./App");
	await act(async () => {
		render(<App />);
	});
}

test("一覧に例データのルームと下ナビを出す", async () => {
	await renderAt("/");
	expect(screen.getByRole("heading", { name: "開催中のルーム" })).toBeTruthy();
	expect(screen.getByText("深夜の個人開発もくもく会")).toBeTruthy();
	expect(screen.getByText("フォロー中の人が話しています")).toBeTruthy();
	const nav = screen.getByRole("navigation", { name: "メイン" });
	expect(nav.textContent).toBe("聴くフォロー中自分");
	expect(screen.queryByText("Bluesky でログイン")).toBeNull();
});

test("未ログインでは全体公開だけを出し、ログインの入口を出す", async () => {
	await renderAt("/?anon");
	expect(screen.getByText("Bluesky でログイン")).toBeTruthy();
	expect(screen.queryByText("朝のゆるラジオ")).toBeNull();
	expect(screen.queryByRole("navigation", { name: "メイン" })).toBeNull();
});

test("設定でアプリの色を切り替えると、html に当てて保存する", async () => {
	await renderAt("/settings");
	expect(
		screen.getByRole("button", { name: "自動" }).getAttribute("aria-pressed"),
	).toBe("true");

	const dark = screen.getByRole("button", { name: "ダーク" });
	fireEvent.click(dark);
	expect(dark.getAttribute("aria-pressed")).toBe("true");
	expect(document.documentElement.dataset.theme).toBe("dark");
	expect(localStorage.getItem("lines.appTheme")).toBe("dark");

	fireEvent.click(screen.getByRole("button", { name: "ライト" }));
	expect(document.documentElement.dataset.theme).toBe("light");
	expect(localStorage.getItem("lines.appTheme")).toBe("light");
});

test("保存した色を次に開いたときに使う", async () => {
	localStorage.setItem("lines.appTheme", "dark");
	await renderAt("/settings");
	expect(
		screen.getByRole("button", { name: "ダーク" }).getAttribute("aria-pressed"),
	).toBe("true");
	expect(document.documentElement.dataset.theme).toBe("dark");
});
