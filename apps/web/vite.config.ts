import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [react()],
	server: {
		host: "127.0.0.1",
		port: 5173,
		strictPort: true,
		// API は worker（wrangler dev）へ流す
		proxy: {
			"/api": "http://127.0.0.1:8787",
		},
	},
	preview: {
		host: "127.0.0.1",
	},
});
