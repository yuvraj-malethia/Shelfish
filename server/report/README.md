# Shelfish message service

`worker.mjs` is a small Cloudflare Worker. Report a problem, Suggest an idea
and Tell us what you think inside Shelfish send their message here, and the
Worker files it as an issue in a **private** inbox repository as
**shelfish-reports[bot]**. It runs on Cloudflare's free plan.

Why a service in the middle: posting an issue needs a GitHub key, and a key
inside a public app can be pulled out by anyone. The key lives only in
Cloudflare's secret settings.

## What it accepts

`POST /report` with JSON:
`{ app: "shelfish", kind?, version, system, title, body, email?, log? }`

`kind` is `problem`, `idea` or `feedback` (missing = `problem`, for older
versions). It becomes the issue's label, next to `from-app`; any other kind
is refused, so nobody can invent labels.

- Size limits: title 120, body 4,000, log 8,000 characters.
- At most 5 reports a day from one connection. It keeps only a one-way hash
  of the address and the day, which is deleted after two days.
- The optional email is written into the issue ("Answer to:"), so it can be
  answered. That is why the inbox repository must be **private**. Nothing
  else keeps it.
- `APP_ORIGINS`: the web addresses whose pages may send messages, separated by
  spaces (the phone's web app, e.g. `https://phone.example.com`, no slash at
  the end). Without it only the PC app can send.
- `REPORTS_OFF = "1"` turns reports off at once. Shelfish then offers GitHub
  instead.

Answers: `200 { number, url }`, `400 bad`, `413 too-big`, `429 limit`,
`502 busy`, `503 off`.

## Counts (anonymous usage numbers)

`POST /count` takes the one small message that Shelfish's counting file
(`src/counting/counting.js`) sends once a day while counting is on:
`{ id, version, system, shelf, used }`. Exactly those five fields; anything
else is refused (400). `id` is a random 8-character number made on the
device. No address is kept, not even a hash: one device has one row a day,
and a second message that day replaces it.

Every Monday the Worker writes last week's totals as one issue in the inbox
(label `counts`): how many devices, how many new, each day, which parts were
opened and by how many devices, versions, systems, shelf sizes. Then it
deletes counts older than 90 days. `COUNTS_OFF = "1"` stops taking counts at
once (Shelfish quietly tries again the next day).

Setting it up (once, only when you decide to turn it on):

1. Storage & Databases → D1 → Create: `shelfish-counts`. The Worker makes
   its own table on the first message.
2. In the Worker: Settings → Bindings → Add → D1 database, variable name
   `COUNTS`, database `shelfish-counts`.
3. In the Worker: Settings → Trigger events → Add → Cron Triggers:
   `0 6 * * 1` (Mondays 06:00 UTC).
4. In the inbox repository add a label `counts` (without it the summary is
   still posted, just without a label).
5. Paste the new `worker.mjs` and Deploy.

Answers: `200 { ok: true }`, `400 bad`, `413 too-big`, `502 busy`, `503 off`.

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
   - `REPO` (Text): `yuvraj-malethia/shelfish-inbox` (private).
   - `GITHUB_APP_KEY` (**Secret**): paste the whole `.pem` file, then delete
     the file from your Downloads.
5. The Worker's address (`https://shelfish-reports.<name>.workers.dev`) goes
   into `REPORT_URL` in `src/main.js`.

To read messages: open the inbox repository's Issues (signed in as its
owner). Labels `problem`, `idea` and `feedback` sort them; an email someone
left is in the issue under "Answer to:".

## Tests

`tests/report-worker-test.js` runs this file against a fake GitHub, with a
made-up key and a fake KV list.
