# AI Ready Tools Extension

Saved prompts for [Claude](https://claude.ai), [ChatGPT](https://chatgpt.com),
[Microsoft Copilot](https://copilot.com) and
[Google Gemini](https://gemini.google.com), one click away in a sidebar.
Clicking a button types the prompt into that site's chat box for you to
check. **Nothing is ever sent automatically.**

No API keys or extra accounts are needed: the extension works inside the
sites you already sign in to.

## For testers

Thanks for helping test! You don't need to install anything except Chrome.

### 1. Install it

1. **Download** this repository: the green **Code** button at the top of
   this page → **Download ZIP**.
   (Or download just the extension:
   [`aire-extension-tester.zip`](https://github.com/airecore/AIRE-Claude-Extension/releases/download/tester-latest/aire-extension-tester.zip).)
2. **Unzip it** into a normal folder you'll keep, such as `C:\AIRE` on
   Windows. **Avoid OneDrive and Downloads:** OneDrive can keep files
   online-only, and Chrome then can't read them.
3. In Chrome, go to **`chrome://extensions`**.
4. Turn on **Developer mode** (switch in the top-right corner).
5. Click **Load unpacked** and choose the **`extension`** folder inside
   what you unzipped (or the `aire-extension-tester` folder, if you used
   the second link). The right folder has `manifest.json` directly in it.
6. Click the puzzle-piece icon in Chrome's toolbar and **pin** AIRE.

Don't move or delete the folder afterwards: Chrome runs the extension
from it.

> **"Manifest file is missing or unreadable"?** You chose the wrong
> folder. Pick the `extension` folder inside the download, not the
> top-level `AIRE-Claude-Extension-main` folder.

### 2. Sign in

1. Open Claude, ChatGPT, Copilot or Gemini and click the **AIRE** icon in
   the toolbar. The sidebar opens.
2. Click **⚙ Settings** → **Sign in**, and use your work email.

Please stay signed in while testing, so any problems you hit are sent to
the team automatically.

### 3. Try everything

- **+ Add prompt** to make a button, then click it to put the prompt into
  the chat box. Try it in Claude, ChatGPT, Copilot and Gemini.
- Edit, delete and drag buttons to reorder them; make tabs; try
  **Sort by most used**.
- Settings → **Export prompts** and **Import prompts**.
- If you're in an organisation, try the shared Team prompts too.
- **Training rooms:** signed in, Settings → **Start a training room**. In
  another browser profile, **Join room** with the code and any name, then
  send prompts from the first and watch them arrive in the second.

Try to break it: odd inputs, lots of buttons, quick clicking, reloading
pages.

### 4. Report problems and ideas

Settings → **Send feedback or report a problem**. Say what you clicked,
what you expected and what happened. Leave **Attach my recent activity**
ticked, as it helps us find the cause.

Errors are also reported automatically. The tester build never sends your
prompts, buttons or AI conversations.

### 5. Getting a new version

When you're told there's an update:

1. Download again the same way (Code → **Download ZIP**, or the zip link)
   and unzip it.
2. Replace your old folder with the new one, in the same place.
3. In `chrome://extensions`, click the **reload** icon on AIRE's card,
   then reload your AI chat tabs.

Your buttons are kept. (Removing the extension from Chrome would delete
them, so use reload instead.)

### If something isn't working

- **"Reload the page and try again"**: reload the chat page.
  This happens to tabs that were open before the extension was installed
  or updated.
- **"Couldn't find …'s chat box"**: open a normal chat on that site (not
  its settings or projects pages) and try again. If it keeps happening,
  report it: the site may have changed its layout.
- **"Open Claude, ChatGPT, Copilot or Gemini to use this prompt"**: the
  tab in front isn't one of those sites. Switch to one and click again.
- **Sign-in fails**: your buttons still work without it. Report it from
  Settings → **Send feedback or report a problem**, or tell the team.

---

# Everything else: developers and admins

## About

- **Personal buttons** work with no sign-in and no backend; they are
  stored only in the browser (`chrome.storage.local`).
- **Organisations** (optional): sign in to get a shared, admin-managed
  prompt library, invites, membership and admin analytics. This part
  talks to the hosted backend — see [Organisations](#organisations).

Version **1.0.2** (set in `package.json`; `pnpm run bump` raises it) — feature-complete, tested, and prepared for the Chrome
Web Store. What is still needed before submitting is listed in
[Before launch](#before-launch--what-is-still-needed).

## Where everything lives

| Piece | Location |
|---|---|
| Code | https://github.com/airecore/AIRE-Claude-Extension (`main` branch) |
| Backend (API + privacy policy) | Vercel project `claude-extension` on the company Vercel team (Pro), live at https://claude-extension-xi.vercel.app. Deploys automatically on every push to `main`. |
| Database | Neon Postgres (connection string in the Vercel `DATABASE_URL` variable) |
| Sign-in | Clerk development instance `innocent-lamb-6401.clerk.accounts.dev` (to be replaced by a production instance on the company domain before launch) |
| Privacy policy | https://claude-extension-xi.vercel.app/privacy.html (source: `backend/public/privacy.html`) |
| Store listing text and answers | [`CHROMEWEBSTORE.md`](CHROMEWEBSTORE.md) |
| Tester build download | GitHub Releases → **Tester build (latest)** (`tester-latest`), rebuilt on every push to `main` |
| Tester QA dashboard | https://claude-extension-xi.vercel.app/qa.html (needs the `QA_DASHBOARD_KEY`); tester feedback also opens GitHub issues labelled `tester-feedback` in the private `airecore/AIRE-QA-Feedback` repository |

---

## Tester build: how it's published

`extension/` in this repository is the ready-to-load tester build, so
**Code → Download ZIP** works for testers. Don't edit it by hand. After
changing the extension, run `pnpm run build:extension` and commit the
updated `extension/` folder together with your change, so the download
always matches `main`. `backend/vercel.json` skips the Vercel deploy for
pushes that don't touch `backend/`.

The tester zip linked above is built by
`.github/workflows/tester-build.yml` and published to the **Tester build
(latest)** release (tag `tester-latest`) on every push to `main`. You can
also run it by hand from the Actions tab. The link at the top always
points to the newest one. Send testers the link to this README's
[For testers](#for-testers) section.

## Install it for development

### Developers: build from source

You need **Node.js 22 LTS** (20 also works), **pnpm 9+** and **git**.

```bash
git clone https://github.com/airecore/AIRE-Claude-Extension.git
cd AIRE-Claude-Extension
pnpm install
pnpm run build
```

Then in Chrome:

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top-right)
3. Click **Load unpacked**
4. Select the **`dist/`** folder (not the repo root)

Open a Claude, ChatGPT, Copilot or Gemini tab and click the extension's
toolbar icon to open the sidebar.

**Getting the latest version** (no need to clone again): in the same
folder, run

```bash
pnpm run update
```

It pulls the latest code, installs any new packages and rebuilds `dist/`.
Then click the reload icon on the extension's card in
`chrome://extensions` and reload the chat tab. Chrome keeps loading
the same `dist/` folder, so your buttons and sign-in are kept.

Organisation sign-in uses the shared live backend; nothing needs
configuring.

**Installing the prerequisites:**

- **Windows:** install [Node.js 22 LTS](https://nodejs.org) and
  [Git for Windows](https://git-scm.com/download/win), then run
  `corepack enable`.
- **macOS:** `brew install node@22 pnpm git`
- **Linux:** install Node 22 (for example with `nvm install 22`), then
  `corepack enable`.

### If organisation sign-in fails (developer builds)

Personal buttons keep working either way.

- **"Reload the page and try again"** — reload the chat tab.
  The extension only connects to tabs opened after it was loaded or
  reloaded.
- **`redirect_uri_mismatch`, or the sign-in page shows a 404** — the
  extension ID's redirect URI is missing from Clerk. See
  [Clerk sign-in](#2-clerk-sign-in).

---

## Setting up the services from scratch

The live setup above is already done. These steps are for recreating it
(for example for the production switch). The extension ID is pinned
(`key` in `manifest.config.ts`), so every developer build has the same ID
(`fhaeedmmhjjkhnopifppigddjbbmdegh`) and needs the same single redirect
URI.

### 1. Backend (Vercel + Neon)

1. Create a **Neon** Postgres database and run `backend/schema.sql` in
   the Neon SQL Editor. The file is safe to re-run; re-run it whenever it
   changes so new tables, constraints and policies are applied. The
   `DATABASE_URL` role must be a plain non-superuser without
   `BYPASSRLS`, otherwise row-level security is bypassed.
2. Create a **Vercel** project from this repo with **Root Directory =
   `backend`**. It deploys on every push to `main`.
3. Set these environment variables (Vercel → Settings → Environment
   Variables), then redeploy:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Neon connection string |
   | `SESSION_JWT_SECRET` | output of `openssl rand -hex 32`; signs the 14-day session tokens |
   | `CLERK_ISSUER` | the Clerk instance origin, e.g. `https://innocent-lamb-6401.clerk.accounts.dev` (same as `CLERK_DOMAIN` with `https://`) |
   | `CLERK_OAUTH_CLIENT_ID` | from Clerk → OAuth Applications |

   Do **not** set `CLERK_OAUTH_CLIENT_SECRET`. The Clerk OAuth application
   must be **Public (PKCE)**. If sign-in fails with "Client authentication
   failed", the application is set to Confidential: switch it to Public in
   Clerk and redeploy.

4. Put the deployed URL in **`src/shared/api-base.ts`** (`API_BASE_URL`)
   and commit. The manifest's host permissions are generated from it.

### 2. Clerk sign-in

All sign-in goes through one Clerk OAuth application, which offers
whichever methods are turned on in Clerk (Google, Microsoft, GitHub,
email code, enterprise SSO).

1. Clerk Dashboard → **Configure → OAuth Applications → New application**.
   Type **Public (PKCE)**. Scopes `openid email profile`. Redirect URI
   (exact, including the trailing slash):
   ```
   https://<extension-id>.chromiumapp.org/
   ```
   For developer builds the ID is `fhaeedmmhjjkhnopifppigddjbbmdegh`.
   The Chrome Web Store build gets its own ID on first upload; add that
   redirect URI as well.
2. Put the instance host in `CLERK_DOMAIN` and the client ID in
   `CLERK_OAUTH_CLIENT_ID` in **`src/shared/auth/providers.ts`**, and
   commit.
3. Set `CLERK_ISSUER` and `CLERK_OAUTH_CLIENT_ID` in Vercel and redeploy.
4. Turn on the sign-in methods you want under **Social Connections** and
   **SSO Connections**. No code change is needed.

### 3. Tester QA logging

1. Re-run `backend/schema.sql` in the Neon SQL Editor (adds the
   `qa_events` and `qa_feedback` tables).
2. In Vercel → Settings → Environment Variables, add:

   | Variable | Value |
   |---|---|
   | `QA_DASHBOARD_KEY` | output of `openssl rand -hex 24`; the password for `/qa.html` |
   | `QA_GITHUB_TOKEN` | a GitHub fine-grained personal access token for the feedback repository only, with **Issues: Read and write** (optional; without it feedback is saved but no issues are opened) |
   | `QA_GITHUB_REPO` | `airecore/AIRE-QA-Feedback` (also the default if unset). It is currently **public**, by choice: anyone on the internet can read the issues. Testers' emails are never included, and the feedback form warns testers their message may be public. Make it private (repo Settings → Change visibility) to limit it to people with access. |

3. Redeploy. Open `/qa.html` and enter the key.

### Secrets

No secrets are stored in this repo. Client IDs and the public key in
`manifest.config.ts` are public by design. `SESSION_JWT_SECRET`,
`DATABASE_URL`, `QA_DASHBOARD_KEY`, `QA_GITHUB_TOKEN` and any Clerk
secret key live only in Vercel environment variables. There is no `.env` file to create.

---

## Using it

- **Add a button:** sidebar → **+ Add prompt** → choose **Prompt** or
  **Skill** → enter a name and the text to insert. For a skill, the text
  is the slash command itself (e.g. `/doc-summary`); claude.ai's own
  autocomplete takes over after insertion. Skills are a Claude feature;
  on the other sites the text is typed in as it is.
- **Run a button:** click its name. The text is typed into the chat box
  of the site in front (Claude, ChatGPT, Copilot or Gemini) and nothing
  else happens. You press Send.
- **Reorder:** drag a prompt, press Alt+Up / Alt+Down on it, or use Move
  up / Move down in its ⋯ menu.
- **Narrow window:** Chrome and Edge set a minimum side panel width.
  Settings → **Narrow window** opens the panel in a slimmer window.
- **Tabs:** sort buttons into tabs (Writing, Code, …).
- **Export / import:** Settings → **Export prompts** saves all your buttons
  to a JSON file; **Import prompts** adds buttons from a JSON file to your
  list.

### Demo data

`examples/showcase.json` — 20 sample buttons across 5 tabs. Settings →
Import prompts → pick the file.

`examples/org-seed.sql` — fills Manage Organisation (shared tabs and
prompts, a sample roster, usage and run counts) for an existing
organisation. The comment at the top of the file says which value to
fill in before running it in the Neon SQL Editor.

---

## Training rooms

For live classes. A trainer (any signed-in account) starts a room from
Settings → **Start a training room**, or **Join room** → *Start a training
room*. The room gets a code like `AIRE-7K2QX`.

- **Show code on projector** opens a separate window with the code in
  large type and a live count of who has joined. **Copy join link** gives
  a link to a page (`/join.html?code=…`) with the code and the steps.
- **Attendees need no account.** They click **Join room**, type the code
  and a name. Signed-in people join the same way (their name is filled in
  from their account); their email and usage are never shared with the
  trainer.
- Prompts the trainer sends appear at the top of every attendee's sidebar
  within about 5 seconds, marked **New** until used. The trainer sees
  who is here and "Used by 12 of 15" for each prompt, and can remove a
  prompt or a person.
- Attendees can **Keep these prompts** (copied into a tab of their own)
  and **Leave room**. A room closes after 24 hours or when the trainer
  clicks **End room**, and is deleted a week after that.
- Code: `backend/api/rooms.ts` (trainer), `backend/api/room.ts`
  (attendee), `src/shared/rooms.ts`, `src/sidepanel/room-controller.ts`
  and `RoomViews.ts`. Tables are at the end of `backend/schema.sql`.

## Organisations

Signing in is optional; personal buttons never need it.

- **Signing in gives you a personal account.** Nothing else happens: no
  organisation is created and no join request is sent. Settings says
  "Personal account".
- **Invites are how people join.** An admin invites anyone by email. The
  invitee sees "<admin> invited you to join <org>" in the sidebar and in
  Settings the next time they open it, and **accepts or declines**.
- **Creating an organisation is optional:** Settings → **Create an
  organisation** makes you its **admin**. If your company email domain
  already has an organisation, it sends that organisation a join request
  ("Wants to join") for an admin to approve, instead of creating a second
  one. Public email domains (`gmail.com`, `outlook.com`, …) never match
  each other, so each of those creates its own organisation. Nobody is added to an organisation, or has
  their usage shared, without accepting.
- **Leaving:** a member can leave, a requester can cancel and an invitee
  can decline, from Settings. Leaving or being removed deletes that
  person's usage data and run counts for the organisation. The last
  admin must promote someone else before leaving.
- **Admins** get **Manage Organisation** in Settings: approve or decline
  join requests, invite people, cancel invites, remove members, promote
  or demote admins, manage shared tabs and prompts, and see per-member
  usage and prompt-run analytics. An organisation always keeps at least
  one admin.
- **Shared tabs:** members see the organisation's shared prompts as tabs
  next to their personal ones.
- **Usage limits (off):** the usage box on the chat sites, and sharing
  usage percentages with admins, are switched off. Build with
  `AIRE_USAGE=1` to turn them back on, and restore the usage wording in
  `CHROMEWEBSTORE.md` and `backend/public/privacy.html` first.

Security: every admin action is checked **on the server**. The backend
works out the caller's email from their verified sign-in token and
re-checks their membership on every request; the extension cannot claim
an email, organisation or role. Organisations are isolated from each
other by Postgres row-level security (`FORCE ROW LEVEL SECURITY`). Every
API route is rate-limited (`backend/lib/with-rate-limit.ts`, stored in
the `rate_limits` table), with sign-in limited per IP before any token
is verified.

---

## Tester QA logging

The tester build (every build except `pnpm run build:store`) reports
back to the team so testers can try to break it before the store
submission. The Chrome Web Store build leaves all of this out:
`vite.config.ts` switches it off, and `build:store` fails if any QA code
is left in the bundle.

What it collects, only while the tester is **signed in**:

- **Defects, automatically.** Every `console.error` in the side panel,
  service worker and content script (the extension already logs every
  caught failure that way), plus uncaught errors and unhandled promise
  rejections. Each one includes the message, stack trace, build label and
  browser version. The content script only reports its own errors, never
  the site's, and reports "couldn't find …'s chat box" as a named
  `insert_input_not_found` defect tagged with the site.
- **Feature usage.** A fixed list of events (button run and sent, tab
  created, import, sign-in, admin actions…) with a few plain props such as
  the button type. The list is in `src/shared/qa/events.ts`.
- **Feedback.** Settings → **Send feedback or report a problem**: a type,
  a description and, if ticked, the tester's own last 40 events from the
  past 24 hours.

It never collects prompt text, button contents or anything from an AI
conversation, and console arguments that are objects are recorded only as
`[object]`.

Events are queued in `chrome.storage.local` (also while signed out or
offline, up to 500), and the side panel sends them every minute in
batches of 50. Rows older than 90 days are deleted automatically.

Where to read it:

- **`/qa.html`** on the backend (works on a phone). It shows defects
  grouped by cause, a feedback inbox, feature usage, a list of
  **features not yet tried**, testers with their build and browser, and
  activity by day.
- **GitHub issues** in the private
  [`airecore/AIRE-QA-Feedback`](https://github.com/airecore/AIRE-QA-Feedback)
  repository (see below).

### The `AIRE-QA-Feedback` repository

It holds no code: it exists only so tester feedback lands somewhere the
team can discuss, assign and close it. Its main page only shows a README;
the reports are under its **Issues** tab. It is public, so anyone can
read the issues; testers are told this in the feedback form, and their
emails are never included.

- **What creates an issue:** each report a tester sends from Settings →
  **Send feedback or report a problem**. The issue has their message (in a
  code block), the type (`bug`, `enhancement` or `question` label, plus
  `tester-feedback`), the build and browser, and their recent activity if
  they ticked the box. Their email is left out; it's on the dashboard.
- **What doesn't:** automatic error reports. Those are grouped on the
  dashboard instead, so one bug hit 50 times doesn't open 50 issues.
- **How it's connected:** the backend opens issues with a fine-grained
  GitHub token (`QA_GITHUB_TOKEN` in Vercel) that can only read and write
  issues in this one repository. Because the repository belongs to the
  `airecore` organisation, an organisation owner must approve the token
  once (organisation **Settings** → **Personal access tokens** →
  **Pending requests**). Until then, feedback still reaches the
  dashboard but no issues are opened.
- **Checking it works:** send a test from the extension. On the
  dashboard, a report with a **GitHub issue** link means it worked; one
  without a link means the token isn't approved yet, has expired, or
  `QA_GITHUB_REPO` doesn't match the repository name.
- **Who can see it:** anyone added to the repository (its **Settings** →
  **Collaborators and teams**). Use **Watch** → **All Activity** to be
  notified of each new report.
- **Token expiry:** the token expires after the period chosen when it was
  made (90 days). Before then, regenerate it and update `QA_GITHUB_TOKEN`
  in Vercel, then redeploy.

Every build is labelled `<version>+<commit>` (for example
`1.0.0+3f2a1b4`), shown in Settings, so every report says exactly which
build it came from.

---

## Development

```bash
pnpm install
pnpm run dev        # Vite dev build, watch mode
pnpm run build      # typecheck + production build to dist/
pnpm test           # extension unit tests (Vitest)
pnpm run typecheck  # typecheck only

cd backend && pnpm install && pnpm test && pnpm run typecheck
```

`build.mjs` (`node build.mjs`) runs the same typecheck and build without
pnpm.

### Architecture

- **`src/shared/sites.ts`** — the supported sites (Claude, ChatGPT,
  Copilot, Gemini) and their addresses. It drives the manifest's host
  permissions, where the content script runs and where the side panel
  is offered.
- **`src/background/service-worker.ts`** — enables the side panel on
  those sites' tabs.
- **`src/content/`** — runs on those sites. `site-inputs.ts` is the
  content script's copy of the site list with each site's chat-box
  markers (a test keeps it matched to `sites.ts`); `claude-adapter.ts`
  finds the chat box and inserts text (never sends); `usage-widget.ts`
  draws the usage box, with each site's source in `site-usage.ts`; `content-script.ts` handles messages from the sidebar and
  detects when an inserted prompt is actually sent (for analytics).
- **`src/sidepanel/`** — the sidebar UI (plain TypeScript + DOM).
  `render.ts` builds the page for the current state; `main.ts` is the
  controller.
- **`src/shared/`** — shared model and services: button storage,
  export/import (`backup.ts`), sign-in (`auth/`, OAuth with PKCE plus the
  backend session token) and the `org-*` client modules. `qa/` is the
  tester QA logging (queue, error capture, event list, feedback client);
  `src/content/qa-report.ts` is the content script's dependency-free
  version, which forwards its defects to the service worker.
- **`backend/`** — Vercel serverless API over Neon Postgres. `lib/`
  verifies tokens and resolves the caller's organisation and role; `api/`
  holds one file per route group. See `backend/README.md`.

## Testing

- **Unit tests:** `tests/` (extension) and `backend/lib/*.test.ts`
  (backend).
- **End-to-end:** `e2e/` runs the real built extension in a real
  Chromium with Playwright: button management, tabs, keyboard reorder,
  export/import, the admin, member, join-request and invite views
  (against a mocked backend), and prompt insertion and send detection
  on each site (`e2e/chat-sites.spec.ts`: local copies of the Claude,
  ChatGPT, Copilot and Gemini chat boxes served at their real addresses,
  so Chrome itself injects the real content script).

  ```bash
  pnpm run build          # e2e loads dist/
  pnpm run e2e:install    # one time: downloads Playwright's Chromium
  pnpm run e2e
  ```

  It opens visible Chromium windows while it runs (Chrome extensions
  cannot run headless).
- **Manual live check:** [`docs/qa-checklist.md`](docs/qa-checklist.md)
  covers what automated tests cannot reach: real Clerk sign-in, the live
  backend and the real Claude, ChatGPT, Copilot and Gemini pages. Run it
  before each release.
- **CI** (`.github/workflows/ci.yml`) runs typecheck, all tests, the
  build and the e2e suite on every push and pull request to `main`.
  `.github/workflows/tester-build.yml` then publishes the tester zip to
  the **Tester build (latest)** release on every push to `main` (or run
  it by hand from the Actions tab).

## Publishing to the Chrome Web Store

```bash
pnpm run build:store                     # creates aire-extension-<version>.zip (no pinned key) to upload
pnpm run build && pnpm run store-assets  # regenerates screenshots + promo tile in store-assets/
```

Everything the Developer Dashboard asks for (descriptions, permission
justifications, data-use answers, assets) is in
[`CHROMEWEBSTORE.md`](CHROMEWEBSTORE.md).

## Known limitations

- **Each site's chat box can change.** Insertion depends on the markers
  in `src/content/site-inputs.ts` (several per site, plus general
  fallbacks). If a site redesigns its chat box beyond all of them, the
  extension shows "couldn't find …'s chat box" and needs a code update.
- **Adding a site** means an entry in `src/shared/sites.ts` and
  `src/content/site-inputs.ts`, and a case in `e2e/chat-sites.spec.ts`.
- **Usage differs by site** (when switched on). Claude: live percentages. Gemini: only its
  Usage page shows them, so the box keeps the numbers from the last time
  that page was opened (its refresh button opens it). ChatGPT: uses left
  per feature, with no percentage, so it isn't sent to the admin
  dashboard. Copilot: no usage shown anywhere, so no box.
- **Usage table migration (2026-11).** `usage_snapshots` gained a `site`
  column; re-run `backend/schema.sql` in Neon before deploying.
- **Demo font.** The bundled Alfabet font files are a demo licence with
  most punctuation removed (system font is used for those characters).
  The store build leaves them out and uses the system font. After adding
  the licensed files, build with `AIRE_LICENSED_FONTS=1`.

---

## Before launch — what is still needed

The code is finished. These items need a decision or an account from the
company owner before the extension can be submitted to the Chrome Web
Store.

1. **A web address for sign-in.** A subdomain of the company domain (for
   example `auth.getaiready.now`), plus access to the domain's DNS
   settings so Clerk's production records can be added. This replaces
   the Clerk test instance.
2. **A company Chrome Web Store developer account.** Registered at
   https://chrome.google.com/webstore/devconsole with a company Google
   account (one-off US$5 fee), with the developer added to it. Also
   needed:
   - the **publisher name** shown on the store page
   - a **contact email** that is monitored (Google sends review and
     policy notices there, and it goes in the privacy policy)
3. **The licensed Alfabet font files**, if the extension should use the
   brand font. Otherwise it uses a standard system font.
4. **Who can install it:**
   - **Company only** — only the company's Google Workspace accounts
     (requires Google Workspace)
   - **Unlisted** — anyone with the link; not shown in search
   - **Public** — anyone can find it in the store

### Then, to submit

1. Create the Clerk **production** instance on the sign-in domain, add
   its DNS records, turn on the sign-in methods, and create a **Public
   (PKCE)** OAuth application. Under Organizations, leave **"Force
   organization selection"** off (or turn Organizations off entirely):
   the extension keeps its own organisations, and with it on, Clerk
   makes every new account create one and the sign-in window doesn't
   return to the extension.
2. Update `src/shared/auth/providers.ts` (`CLERK_DOMAIN`,
   `CLERK_OAUTH_CLIENT_ID`) and the Vercel variables `CLERK_ISSUER` and
   `CLERK_OAUTH_CLIENT_ID`; redeploy.
3. Fill
   the publisher details in `CHROMEWEBSTORE.md`.
4. Swap in the licensed font (if provided) and run
   `pnpm run build && pnpm run store-assets` to refresh the screenshots.
5. Remove the test data from the database (the test organisation and
   test accounts, and optionally `qa_events` / `qa_feedback`).
6. `pnpm run build:store` and upload the zip to the developer dashboard
   as a **draft**. Copy the extension ID the store assigns, and add
   `https://<that-id>.chromiumapp.org/` as a redirect URI in the Clerk
   OAuth application.
7. Fill in the listing from `CHROMEWEBSTORE.md`, choose the visibility,
   and **submit for review** (usually a few days).
8. Once approved, share the store link with the team. Each person
   installs it, opens Claude, ChatGPT, Copilot or Gemini, and signs in with their work email to
   join the organisation.
