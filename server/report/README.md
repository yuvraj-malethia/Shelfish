# Shelfish report service

`worker.mjs` is a small Cloudflare Worker. "Report a problem" inside Shelfish
sends a report here, and the Worker posts it as an issue on GitHub as
**shelfish-reports[bot]**. It runs on Cloudflare's free plan.

Why a service in the middle: posting an issue needs a GitHub key, and a key
inside a public app can be pulled out by anyone. The key lives only in
Cloudflare's secret settings.

## What it accepts

`POST /report` with JSON:
`{ app: "shelfish", version, system, title, body, email?, log? }`

- Size limits: title 120, body 4,000, log 8,000 characters.
- At most 5 reports a day from one connection. It keeps only a one-way hash
  of the address and the day, which is deleted after two days.
- The optional email never goes into the issue. It is kept in the private KV
  list as `email:<issue number>`.
- `REPORTS_OFF = "1"` turns reports off at once. Shelfish then offers GitHub
  instead.

Answers: `200 { number, url }`, `400 bad`, `413 too-big`, `429 limit`,
`502 busy`, `503 off`.

## Setting it up (once)

1. **GitHub App.** GitHub → Settings → Developer settings → GitHub Apps → New.
   - Name: `Shelfish Reports`. Homepage: the Shelfish website.
   - Webhook: off.
   - Permissions: Repository → **Issues: Read and write**. Nothing else.
   - Where can it be installed: only on this account.
   - Create it, note the **App ID**, then **Generate a private key** (a `.pem`
     file downloads).
   - **Install App** → only the Shelfish repository.
2. **Cloudflare.** Make a free account, then Workers & Pages → Create →
   Worker. Name it `shelfish-reports`, then Deploy. Edit code → paste
   `worker.mjs` → Deploy.
3. **KV list.** Storage & Databases → KV → Create: `shelfish-reports`. In the
   Worker: Settings → Bindings → Add → KV namespace, variable name `REPORTS`.
4. **Settings.** In the Worker: Settings → Variables and Secrets:
   - `GITHUB_APP_ID` (Text): the App ID.
   - `REPO` (Text): `yuvraj-malethia/Shelfish`.
   - `GITHUB_APP_KEY` (**Secret**): paste the whole `.pem` file, then delete
     the file from your Downloads.
5. The Worker's address (`https://shelfish-reports.<name>.workers.dev`) goes
   into `REPORT_URL` in `src/main.js`.

To read an email someone left: Cloudflare → KV → `shelfish-reports` → look
up `email:<issue number>`.

## Tests

`tests/report-worker-test.js` runs this file against a fake GitHub, with a
made-up key and a fake KV list.
