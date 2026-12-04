import type { D1Migration } from "cloudflare:test";
import type { Env as WorkerEnv } from "../src/index";

// cloudflare:workers の env に、本体のバインディングとテスト用のバインディングを載せる
declare global {
	namespace Cloudflare {
		interface Env extends WorkerEnv {
			TEST_MIGRATIONS: D1Migration[];
		}
	}
}
