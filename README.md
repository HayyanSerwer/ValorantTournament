# Paki Gang — Community Clash

A minimal, responsive Valorant tournament website built with Next.js App Router and React.

## Run locally

Install Node.js 20.9 or later (Node.js 24 LTS recommended), then run:

```sh
npm install
npm run dev
```

Open http://localhost:3000. For production, run `npm run build` followed by `npm start`.

## Features

- Near-black and graphite tournament hub with red accents, compact match rows, and an original CSS event banner.
- Keyboard-accessible overview, schedule, teams, and rules tabs.
- Eight placeholder team slots, proposed rules, filterable match listings, and an unconfirmed playoff bracket.
- Roster draft dialog with five-player validation and local device storage.
- Responsive phone and desktop layouts and reduced-motion support.

## Customize

Edit tournament content and example teams in `app/page.js`, styles in `app/globals.css`, and metadata in `app/layout.js`. Google Fonts load when online, with local font fallbacks.

Before a real event, confirm format, dates, region, rules, and eligibility. Connect registration to a backend before accepting entries: roster drafts currently stay in browser storage and are not submitted. Add the actual Discord invite when available.
