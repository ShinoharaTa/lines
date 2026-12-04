import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [
		cloudflareTest(async () => {
			// migrations/*.sql を Node 側で読み、テスト用のバインディングで workerd に渡す。
			// 適用は test/apply-migrations.ts（setupFiles）で行う
			const migrations = await readD1Migrations("./migrations");
			return {
				wrangler: { configPath: "./wrangler.jsonc" },
				miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
			};
		}),
	],
	test: {
		setupFiles: ["./test/apply-migrations.ts"],
	},
});
