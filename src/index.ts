import { buildLookups, parseAugmentTierList, parseChampion, parseTierList, type Lookups } from "./extract";

const PLAYARAM = "https://playaram.gg";
const DDRAGON = "https://ddragon.leagueoflegends.com";
const USER_AGENT = "aram.nguyenvu.dev personal viewer";
const HOUR = 60 * 60 * 1000;
const KEEP_SECONDS = 7 * 24 * 60 * 60;

type TierList = Awaited<ReturnType<typeof parseTierList>> & { assetVersion: string };

const inflight = new Map<string, Promise<unknown>>();

async function upstream(url: string): Promise<Response> {
  const res = await fetch(url, { headers: { "user-agent": USER_AGENT } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res;
}

async function staleWhileRevalidate<T>(key: string, freshFor: number, load: () => Promise<T>, ctx: ExecutionContext): Promise<T> {
  const cache = caches.default;
  const cacheUrl = `https://cache.aram.nguyenvu.dev/${key}`;

  const refresh = () => {
    let pending = inflight.get(key) as Promise<T> | undefined;
    if (!pending) {
      pending = load()
        .then(async (value) => {
          const stored = new Response(JSON.stringify(value), {
            headers: {
              "content-type": "application/json",
              "cache-control": `max-age=${KEEP_SECONDS}`,
              "x-fetched-at": String(Date.now()),
            },
          });
          await cache.put(cacheUrl, stored);
          return value;
        })
        .finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }
    return pending;
  };

  const hit = await cache.match(cacheUrl);
  if (!hit) return refresh();
  if (Date.now() - Number(hit.headers.get("x-fetched-at")) > freshFor) {
    ctx.waitUntil(refresh().catch((err) => console.error(`refreshing ${key} failed`, err)));
  }
  return hit.json<T>();
}

function lookups(ctx: ExecutionContext): Promise<Lookups> {
  return staleWhileRevalidate(
    "ddragon",
    24 * HOUR,
    async () => {
      const [version] = await (await upstream(`${DDRAGON}/api/versions.json`)).json<string[]>();
      const data = `${DDRAGON}/cdn/${version}/data/en_US`;
      const [champions, summoners] = await Promise.all([
        upstream(`${data}/champion.json`).then((res) => res.json<Parameters<typeof buildLookups>[0]>()),
        upstream(`${data}/summoner.json`).then((res) => res.json<Parameters<typeof buildLookups>[1]>()),
      ]);
      return buildLookups(champions, summoners);
    },
    ctx,
  );
}

function tierList(ctx: ExecutionContext): Promise<TierList> {
  return staleWhileRevalidate(
    "tier-list",
    HOUR,
    async () => {
      const lookup = await lookups(ctx);
      return { ...(await parseTierList(await upstream(`${PLAYARAM}/tuong`), lookup)), assetVersion: lookup.version };
    },
    ctx,
  );
}

function champion(slug: string, ctx: ExecutionContext) {
  return staleWhileRevalidate(
    `champion/v2/${slug}`,
    HOUR,
    async () => parseChampion(await upstream(`${PLAYARAM}/tuong/${slug}`), slug, await lookups(ctx)),
    ctx,
  );
}

function augments(ctx: ExecutionContext) {
  return staleWhileRevalidate(
    "augments",
    HOUR,
    async () => parseAugmentTierList(await upstream(`${PLAYARAM}/loi-aram-hon-loan`), await lookups(ctx)),
    ctx,
  );
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "public, max-age=60" } });
}

export default {
  async fetch(request, _env, ctx): Promise<Response> {
    const { pathname } = new URL(request.url);
    try {
      if (pathname === "/api/tier-list") return json(await tierList(ctx));
      if (pathname === "/api/augments") return json(await augments(ctx));
      const slug = /^\/api\/champions\/([a-z0-9]+)$/.exec(pathname)?.[1];
      if (slug) {
        const known = (await tierList(ctx)).tiers.some((t) => t.champions.some((c) => c.slug === slug));
        return known ? json(await champion(slug, ctx)) : json({ error: "unknown champion" }, 404);
      }
      return json({ error: "not found" }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: "playaram is unreachable right now" }, 502);
    }
  },
} satisfies ExportedHandler;
