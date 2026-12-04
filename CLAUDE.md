# LINES

仕様は `docs/spec.md`、見た目の決定とモックは `docs/design/`。

## 構成

```
apps/web         React + Vite + TypeScript の SPA
apps/worker      Hono の Cloudflare Worker。/api/* を受け、apps/web/dist を Workers Static Assets で配る
packages/shared  web と worker で共有する型（@lines/shared）
```

- pnpm ワークスペース。TypeScript は strict（`tsconfig.base.json` を各パッケージが継承）。
- lint / format は Biome（`biome.json`。`docs/` は対象外）。
- テストは vitest。worker は `@cloudflare/vitest-plugin` で workerd の中で動く。
- `apps/worker/wrangler.jsonc` の D1 は有効（バインディング `DB`）。Durable Objects は雛形のみ（コメント）。

## コマンド（リポジトリ直下で）

```bash
export PATH=$HOME/.nvm/versions/node/v24.20.0/bin:$PATH   # または source ~/.nvm/nvm.sh
pnpm install
pnpm dev         # web: http://127.0.0.1:5173 / worker: http://127.0.0.1:8787（/api は Vite の proxy で worker へ）
pnpm lint        # biome check（直すときは pnpm format）
pnpm typecheck   # 各パッケージで tsc
pnpm test        # 各パッケージで vitest run
pnpm build       # apps/web を apps/web/dist にビルド
```

- 最小のテストは、変えたパッケージの中で `pnpm test`（例: `cd apps/worker && pnpm test`）。
- D1 のマイグレーションは `apps/worker/migrations/NNNN_*.sql`。ローカルへの適用は `cd apps/worker && pnpm exec wrangler d1 migrations apply lines --local`。
  テストでは vitest の setupFiles（`test/apply-migrations.ts`）が毎回適用する。
- ビルドを worker から配って確かめる: `pnpm build` のあと `cd apps/worker && pnpm exec wrangler dev --ip 127.0.0.1 --port 8787`。

## 環境の罠

- Node は nvm の v24。非対話シェルに PATH が通っていないので、毎回 nvm を読み込むか PATH を足す。
  Claude Code のワークツリー隔離下では `source` が拒否されるので、上の `export PATH=...` を使う。
- pnpm は corepack 経由（`packageManager` で版を固定）。`npm i -g pnpm` はしない。
- `pnpm-workspace.yaml` の `minimumReleaseAge` で、公開から 2 週間経っていない版は入らない。
  ビルドスクリプトを許すパッケージは同じファイルの `allowBuilds`（esbuild / workerd）。
- `wrangler dev` は `assets.directory`（`apps/web/dist`）が無いと起動しない。worker の `dev` スクリプトが先に `mkdir -p` している。
- `compatibility_date` は vitest-plugin 同梱の workerd が対応する日付を超えるとテストが動かない。
- dev サーバは 127.0.0.1 にバインドする。止めるときは `ss -ltnp` で PID を見て `kill <pid>`
  （wrangler は node の親と workerd の子が残ることがある。`pkill -f` は使わない）。
- Cloudflare へのデプロイ・ログインはまだしない。
