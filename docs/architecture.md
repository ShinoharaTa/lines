# LINES 実装の設計（M1）

最終更新: 2026-12-04。仕様は `docs/spec.md`、見た目は `docs/design/mock.html`。

## 構成

- pnpm モノレポ: `apps/web`（React + Vite の SPA）/ `apps/worker`（Hono の Cloudflare Worker）/ `packages/shared`（web と worker で共有する型）。
- 1 Worker に同居させる: Workers Static Assets で web を配り、`/api/*` と WebSocket は Worker で受ける。
- 保存先: D1（ユーザー・セッション・ルーム一覧・関係のキャッシュ）、Durable Objects（1 ルーム 1 DO。WebSocket Hibernation を使う）。
- 音声: 話し手同士は P2P メッシュ（最大 6 人。STUN は Cloudflare の公開 STUN）。聴衆へは Cloudflare Realtime SFU。SFU の API は Worker が代わりに呼び、秘密の鍵はブラウザに出さない。
- ドメイン: まず workers.dev で始める。ホスト名は設定値にする（OAuth の client_id、did:web、aud に使う）。

## 認証

- Bluesky OAuth はブラウザで完結させる（`@atproto/oauth-client-browser`、public client）。scope は `atproto transition:generic`。
  - 本番: `https://<host>/client-metadata.json` を client_id にする。ローカル: loopback client にする。
  - Bluesky 側のセッションは 2 週間ごとに再ログインになる（public client の制約）。
- LINES のサーバは、ログインした人の DID を次の手順で確かめる。
  1. ブラウザが PDS の `com.atproto.server.getServiceAuth` でサービス認証 JWT を取る（aud = `did:web:<host>#lines`、lxm を指定、期限 60 秒）。
  2. Worker が、iss の DID 文書の `#atproto` 鍵で署名を検証し、aud・exp・jti も確かめる。署名は ES256K が主で、WebCrypto では検証できないため、JS のライブラリを使う。
  3. 検証が通ったら、LINES 自前の Cookie セッション（D1。期限 14 日）を発行する。以降の API と WS は Cookie で通し、Worker が DID を DO に渡す。
- `/.well-known/did.json` を Worker から配り、did:web を名乗る。
- 上の手順が PDS で通らなかったときの代わり: Worker が出した nonce を、利用者に putRecord で書いてもらう方式（ユーザーの承認が要る）。

## 公開範囲

- 4 種: `public` / `followers` / `mutuals` / `link`。
- フォロー関係は、公開 AppView の `app.bsky.graph.getRelationships` で引く（認証は要らない）。
  - actor = ホスト、others = 入室者。`followedBy` があればフォロワー。`following` もあれば相互フォロー。
  - 一覧用のまとめ判定は actor = 閲覧者、others = ホスト群（30 件ずつ）。向きが逆なので `following` があればフォロワー。`followedBy` もあれば相互フォロー。
  - app.bsky の lexicon の正本は bluesky-social/bsky に移った: https://github.com/bluesky-social/bsky/tree/main/lexicons/app/bsky/graph
- 判定は、Worker が WS を upgrade する前に 1 回行う。結果は D1 の `rel_cache` に、入室者がホストをフォローしている結果は 10 分、していない結果は 60 秒置く。AppView が失敗したら入室を断る。
- 一覧には、入れる人にだけ出す。`link` は一覧に出さず、推測できない room id で守る。
- SFU の受信を中継する前にも、Worker がその人が入室済みかを確かめる。

## ルームのふるまい

- ホストの接続が切れたら、そのルームはすぐ終わる（`room.ended` の reason は `host`）。
- 同じ DID が新しく接続したら、新しい接続を残す（古い接続には `error: replaced` を送る）。
- 話し手はホストを含めて最大 6 人。7 人目は `stage_full` で断る。
- 聴衆数は、DO が alarm で 30〜60 秒ごとに D1 へ書き戻す。

## D1（時刻は epoch 秒の INTEGER）

| テーブル | 列 | 索引 |
|---|---|---|
| users | did TEXT PK, handle TEXT, display_name TEXT, avatar_url TEXT, updated_at | |
| sessions | id TEXT PK（トークンのハッシュ）, did TEXT, created_at, expires_at | (did), (expires_at) |
| auth_jti | jti TEXT PK, exp | (exp) |
| rooms | id TEXT PK（乱数 22 字）, host_did TEXT, title TEXT, visibility TEXT CHECK(public/followers/mutuals/link), status TEXT CHECK(live/ended), started_at, ended_at NULL, listener_count INTEGER DEFAULT 0, speaker_dids TEXT（JSON）, updated_at | (status, visibility, started_at DESC), (host_did, status) |
| rel_cache | viewer_did TEXT, host_did TEXT, viewer_follows INTEGER, host_follows INTEGER, checked_at | PK (viewer_did, host_did) |

## Room DO の WebSocket メッセージ

本人の DID は Cookie で決まるので、メッセージには載せない。`requests`、`mic.requested`、`mic.withdrawn` はホストにだけ送る。
話している表示は受信音量から端末で判定する（#16）。メッセージには載せない。

```ts
type Role = 'host' | 'speaker' | 'listener';
type Speaker = { did: string; handle: string; displayName: string; avatarUrl: string | null;
  role: 'host' | 'speaker'; muted: boolean; sfu: { sessionId: string; trackName: string } | null };
type MicRequest = { did: string; handle: string; displayName: string; avatarUrl: string | null; requestedAt: number };

type ClientMsg =
  | { t: 'mic.request'; agreedIpExposure: true }
  | { t: 'mic.cancel' }
  | { t: 'mic.approve'; did: string }
  | { t: 'mic.reject'; did: string }
  | { t: 'stage.leave' }
  | { t: 'stage.remove'; did: string }
  | { t: 'mute.set'; muted: boolean }
  | { t: 'rtc.signal'; to: string; kind: 'offer' | 'answer' | 'ice'; data: string }
  | { t: 'sfu.published'; sessionId: string; trackName: string }
  | { t: 'room.end' };

type ServerMsg =
  | { t: 'room.state'; room: { id: string; title: string; visibility: string; hostDid: string; startedAt: number };
      you: { did: string; role: Role }; speakers: Speaker[]; requests: MicRequest[]; listenerCount: number }
  | { t: 'speaker.joined'; speaker: Speaker }
  | { t: 'speaker.left'; did: string }
  | { t: 'speaker.updated'; did: string; muted: boolean; sfu: Speaker['sfu'] }
  | { t: 'mic.requested'; request: MicRequest }
  | { t: 'mic.withdrawn'; did: string }
  | { t: 'mic.result'; approved: boolean }
  | { t: 'role.changed'; role: Role }
  | { t: 'rtc.signal'; from: string; kind: 'offer' | 'answer' | 'ice'; data: string }
  | { t: 'listeners'; count: number }
  | { t: 'room.ended'; reason: 'host' | 'empty' | 'admin' }
  | { t: 'error'; code: 'forbidden' | 'stage_full' | 'bad_message' | 'replaced'; message: string };
```

## M1 の範囲

- 入れるもの: ログイン、ルームを開く（公開範囲 4 種）、マイク申請と承認、話し手の P2P、聴衆が SFU で聴く、一覧、ミニプレイヤー、DTX の実測、dev 環境へのデプロイ。
- 入れないもの: 匿名聴取、録音・編集・PDS への投稿、スライド、OBS、コメント、リアクション、告知の投稿、部屋のテーマ（M1 は「テーマなし」のみ）、ブロックの引き継ぎ、キック以外のモデレーション、通報、800GB の安全弁（一般公開の前に必須）。

## 未確認（issue で確かめる）

- `transition:generic` の OAuth セッションで、独自の aud / lxm を付けた `getServiceAuth` が通るか。
- 公開 AppView のレート制限。
- このサーバから SFU への UDP の疎通。
