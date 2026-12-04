import { useCallback, useEffect, useState } from "react";

// アプリの色。auto は OS の設定に従う
export type AppTheme = "auto" | "light" | "dark";

export const APP_THEMES: [AppTheme, string][] = [
	["auto", "自動"],
	["light", "ライト"],
	["dark", "ダーク"],
];

const STORAGE_KEY = "lines.appTheme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

export function loadAppTheme(): AppTheme {
	try {
		const v = localStorage.getItem(STORAGE_KEY);
		if (v === "light" || v === "dark" || v === "auto") return v;
	} catch {
		// localStorage が使えない環境では既定に戻す
	}
	return "auto";
}

function saveAppTheme(theme: AppTheme) {
	try {
		localStorage.setItem(STORAGE_KEY, theme);
	} catch {
		// 保存できなくても、その場の切り替えは効かせる
	}
}

function osIsDark() {
	return window.matchMedia?.(DARK_QUERY).matches ?? false;
}

// <html data-theme> と、ブラウザの枠の色（theme-color）を合わせる
export function applyAppTheme(theme: AppTheme) {
	document.documentElement.dataset.theme = theme;
	const dark = theme === "dark" || (theme === "auto" && osIsDark());
	document
		.querySelector('meta[name="theme-color"]')
		?.setAttribute("content", dark ? "#161615" : "#ffffff");
}

export function useAppTheme() {
	const [theme, setTheme] = useState<AppTheme>(loadAppTheme);

	useEffect(() => {
		applyAppTheme(theme);
		if (theme !== "auto") return;
		const mq = window.matchMedia?.(DARK_QUERY);
		const onChange = () => applyAppTheme("auto");
		mq?.addEventListener("change", onChange);
		return () => mq?.removeEventListener("change", onChange);
	}, [theme]);

	const change = useCallback((next: AppTheme) => {
		saveAppTheme(next);
		setTheme(next);
	}, []);

	return [theme, change] as const;
}
