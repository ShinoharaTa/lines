import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// 適用済みのものは飛ばされるので、テストファイルごとに呼んでよい
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
