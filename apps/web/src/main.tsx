import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { applyAppTheme, loadAppTheme } from "./theme";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root が見つからない");

// 保存した色を描画の前に当てて、ちらつきを防ぐ
applyAppTheme(loadAppTheme());

createRoot(root).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
