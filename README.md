# Paki Gang Tournament V3

A public VALORANT tournament hub with private administrator accounts, teams and player rosters, match scores, and an automatically advancing single-elimination bracket that fits any number of teams (4 to 64 seeds).

## Start locally

Use Node.js 24 LTS. In PowerShell, use `npm.cmd` if the execution policy blocks `npm.ps1`.

```sh
npm install
npm run admin:create
npm run dev
```

The admin command asks for a username and a password (12–128 characters, hidden while typing). It creates the session signing key in ignored `.env.local` if needed. Restart an already running app after the first setup. Open http://localhost:3000/signin and log in. Public visitors do not need an account. Google OAuth is not required.

## Admin accounts

Run `npm run admin:create` again for each additional admin. Reusing an existing username resets its password and revokes its previous sessions. Run `npm run admin:remove` to revoke an admin; the last admin cannot be removed. These commands run on the server that hosts the data. There is no public admin signup and no default password. All provisioned admins can manage the tournament.

Passwords use salted scrypt hashes. Sessions expire after eight hours. Login attempts are limited per username and globally over a 15-minute window. Each protected page and server mutation checks the current account; removed accounts and previous password versions lose access.

## Managing the tournament

The admin page (`/admin`) is one bracket view with a side panel.

- **Seeding:** drag a team by its ⠿ handle onto another slot in the same round to swap them (or click ⠿, then click the target; Esc cancels; works with keyboard and touch). Members always move with their team. Moves are a draft until you press **Save seeding**; the bar lists exactly which results the new seeding clears. This works in every round. In later rounds the whole branch moves: the earlier matches a team won to get there go with it, keeping their results and times (and taking the match IDs of their new place). A match keeps its result when the same teams still meet in it; otherwise it and its later rounds reset, and it keeps the time of its place in the bracket. Dragging never records a win: teams advance to the next round from results only.
- **Teams & members:** click a team (or **+ Add team**) to rename it and add/remove up to two players plus one substitute (Enter adds; pasting several lines adds each). Renaming or member edits keep results; **Remove team** shows which results it clears before confirming. Player names / Riot IDs are public.
- **Matches:** click a match header to set map wins (steppers or one-click final results), status, and time. BO1 finishes 1–0; the BO3 final 2–0 or 2–1. Completed results advance winners; if a correction changes a winner, the save button names the later results it clears. After saving a completed result, use **Copy for Discord** in the match panel to copy the announcement and paste it into your channel. Nothing is posted automatically.
- **Event details:** shown in the side panel whenever no match or team is open.
- The header shows *All changes live*, *Unsaved changes*, *Saving…*, or *Offline*. With nothing unsaved, changes from other admins load automatically; with a draft open you are offered **Load latest** instead, and stale saves are rejected server-side. Leaving the page with unsaved edits asks first.
- Public pages poll roughly every two seconds while visible and online, and back off after errors. Unchanged polls return an empty 204. Each server instance shares a one-second snapshot across polling requests; admin saves still read and write storage directly.

## Discord match channels

Match channels use the existing `DISCORD_BOT_TOKEN` and go in the same category as the existing match channel. The bot needs access to the reference channel, the registration channel, and the ability to manage private channels. Set `DISCORD_MATCH_CATEGORY_ID` only if you want to use a different category or remove the reference channel.

In `/admin`, open a match and click **Add channel** once both teams are known. New channels deny `@everyone` and grant access only to the two dedicated `Skirmish team · …` roles. The bot needs **Manage Roles** to create and assign them. It verifies that each role contains exactly the Discord members tagged on the **Teammates** line of the team's approved registration. The Riot ID rosters must match the bracket; ambiguous or missing registrations or mismatched roles prevent creation. Discord server administrators retain access. The panel links to the channel; **Delete channel** asks for confirmation before permanently removing the channel and its messages. The controls manage channels created by the app, not manually created channels. They do not post scheduling polls or change bracket results.

## Discord registration import

The admin page can read team sign-ups from a Discord channel and draw the bracket at random. Only posts with a ✅ reaction are imported. Posts look like:

```
Team Name: Ballerinas
Teammates: @Zap @tamatar khan
IGN: ZAP#5032 GHO7T#7777
```

`Teamname :`, `TeamName:` and Riot IDs separated by commas or spaces (with or without the `IGN:` label) are all accepted. The Riot IDs become the team's public member list.

Setup (once):

1. At https://discord.com/developers/applications create an application, open **Bot**, press **Reset Token** and copy the token. On the same page turn on **Message Content Intent**.
2. Under **OAuth2 → URL Generator** tick `bot`, then **View Channels** and **Read Message History**. Open the generated URL and add the bot to your server. Make sure it can see the registration channel.
3. In Discord enable *Settings → Advanced → Developer Mode*, right-click the channel and choose **Copy Channel ID**.
4. Add to `.env.local` on the server (see `.env.example`), then restart the app:
   ```
   DISCORD_BOT_TOKEN=your-bot-token
   DISCORD_CHANNEL_ID=123456789012345678
   # optional: only these users' ✅ counts (right-click user → Copy User ID)
   DISCORD_APPROVER_IDS=111111111111111111,222222222222222222
   ```
   Without `DISCORD_APPROVER_IDS`, any ✅ counts, including one a team adds to its own post.

Use: **Import from Discord → Fetch registrations**. The fetched list is saved in the database (`registrations.json`), so it is still there after a reload and for other admins. Every new readable ✅ post is ticked; untick teams or fix names, and those choices save automatically. **Fetch again** later picks up new sign-ups, keeps your earlier ticks and name fixes, and drops posts that lost their ✅. Fetching never changes the bracket. When ready, press **Random draw**. The bracket becomes the smallest power of two that seats everyone (5 to 8 teams make 8 seeds, 9 to 16 make 16, up to 64), and empty seeds become **byes**: the draw spreads teams so every first-round match has one, and the lone team advances automatically. The draw appears as a draft on the bracket: drag teams to change who plays whom, **Reshuffle**, or **Cancel**. **Save draw** replaces all seeds and clears existing results. To add teams by hand past the current size, raise **Seeds** in the bracket toolbar first (this clears results; shrinking only works when the removed seeds are empty). Turn byes off with the *Empty seeds are byes* switch while registration is still open. The bot only reads; it never posts and doesn't need to stay online. The token never leaves the server.

## Player ranks

The public **Teams** tab shows each player's current competitive rank with its icon. Ranks come from the unofficial [HenrikDev VALORANT API](https://docs.henrikdev.xyz) (tracker.gg has no public API); icons come from valorant-api.com.

1. Create a free key at https://api.henrikdev.xyz/dashboard (API Keys → Generate New Key).
2. Set `HENRIK_API_KEY` in `.env.local` and in Vercel, then redeploy. Set `VALORANT_REGION` to the most common account region (`ap` by default, or `eu` for Europe) to reduce requests. If a rank lookup misses, the app checks the account's region and retries there if needed.
3. In the admin, press **Fetch ranks**. It looks up every rostered Riot ID a few at a time, waits when the API rate-limits, and saves each batch (`ranks.json`). Visitors on the public **Teams** tab see saved ranks update without reloading. Press **Fetch ranks** again whenever you want fresh ranks; players no longer on a roster are dropped.

Players whose Riot ID can't be found show "No rank found". Check the spelling of their Riot ID in the team's roster.

## Hidden market page

`/revv` shows revvness's daily VALORANT shop, read from Explorant. It isn't
linked from the site and asks search engines not to index it. Set
`EXPLORANT_EMAIL`, `EXPLORANT_PASSWORD` (the organizer's Explorant login, which
has revvness's account linked) and optionally `EXPLORANT_ACCOUNT_ID` in
`.env.local` and in Vercel. The first visit after each 00:00 UTC reset signs in
once and saves the shop to storage; every other visit reads the saved copy.

## Storage and deployment

This version supports one persistent Node.js deployment (including multiple workers sharing the same local disk). Data lives in ignored `data/`: `admins.json`, `login-attempts.json`, and `event.json`. Writes use cross-process file locks and atomic replacement. Back up this directory privately. Never place it in `public/` or commit it.

Set `TOURNAMENT_DATA_DIR` to a persistent writable volume and `AUTH_URL` to the canonical HTTPS origin on the production server. Keep `AUTH_SECRET` private and persistent. `npm run build` then `npm start` starts production.

### Vercel / serverless (Neon Postgres)

Connect a Neon database through Vercel and set its pooled connection string as `DATABASE_URL` for the intended environment. Postgres takes precedence over Redis and local files. Switching backends does not migrate existing data. The app stores its documents in a Postgres table and uses atomic version checks for concurrent updates.

1. Copy the production `DATABASE_URL` securely into the ignored `.env.local`, or pull the production environment with the Vercel CLI. Verify the URL targets the intended database; the following commands modify it.
2. Run `npm run db:setup` to create the storage table, then `npm run admin:create` to create an admin in Postgres. The command should print `Storage: Postgres`.
3. Configure a persistent `AUTH_SECRET`, the public `AUTH_URL`, and Discord variables in Vercel's production environment. An `AUTH_SECRET` created in local `.env.local` is not automatically added to Vercel.
4. Deploy this version. Use a separate database or branch for preview deployments, and initialize it separately. Back up the database privately.

Alternatively, if `DATABASE_URL` is unset, the app uses Upstash Redis when both `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or their `UPSTASH_REDIS_REST_*` equivalents) are set. Otherwise it uses local files, which are not persistent on Vercel.

## Verification

```sh
npm test
npm run build
node tests/http-smoke.mjs
```

The HTTP smoke check starts its own production server on a free port, uses temporary isolated data, and stops it afterwards. It does not change real admin accounts or tournament data.
