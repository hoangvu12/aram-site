# aram-site

A dark, minimal reader for [playaram.gg](https://playaram.gg)'s ARAM Mayhem tier list and champion builds.

Live at **[aram.nguyenvu.dev](https://aram.nguyenvu.dev)**.

On a champion page, type an augment you're offered. The result shows playaram's tier for it, its win rate on that champion, and its combos, marked when you already took the partner. Press Enter to take it. Once your picks match a playstyle, the whole playstyle shows below them: summary, combos, items and tips.

![Augment picker](screenshots/picker.png)
![Tier list](screenshots/tier-list.png)
![Champion page](screenshots/champion.png)
![Playstyle](screenshots/playstyle.png)

## How it works

A Cloudflare Worker fetches playaram.gg's champion and augment pages, parses them with `HTMLRewriter`, and returns JSON. Results are cached for an hour and refreshed in the background. The frontend in `public/` is plain HTML, CSS and JS.

All text and stats come from playaram.gg unchanged. Icons and splash art come from Riot's Data Dragon.

## Run it

```sh
npm install
npm run dev
```

To deploy your own copy, set `account_id` and `routes` in `wrangler.jsonc`, then run `npm run deploy`.

Not affiliated with playaram.gg or Riot Games.
