export interface Lookups {
  version: string;
  championIds: Record<string, string>;
  spellIds: Record<string, string>;
}

interface DdragonList {
  version: string;
  data: Record<string, { id: string; key: string }>;
}

export function buildLookups(champions: DdragonList, summoners: DdragonList): Lookups {
  const spellIds: Record<string, string> = {
    summonermark: "SummonerSnowball",
    summonerignite: "SummonerDot",
  };
  for (const id of Object.keys(summoners.data)) spellIds[id.toLowerCase()] ??= id;
  return {
    version: champions.version,
    championIds: Object.fromEntries(Object.values(champions.data).map((c) => [c.key, c.id])),
    spellIds,
  };
}

type Icon = { kind: string; id: string };
type Mention = Icon & { name: string; key: string | null };
type Paragraph = (string | Mention)[];
type Slot = Icon & { name: string };
type Stats = { winRate: number; pickRate: number };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(raw: string): string {
  return raw.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    const name = entity.toLowerCase();
    if (name.startsWith("#x")) return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith("#")) return String.fromCodePoint(parseInt(name.slice(1), 10));
    return ENTITIES[name] ?? match;
  });
}

function attr(el: Element, name: string): string {
  return decode(el.getAttribute(name) ?? "");
}

function pct(text: string): number {
  return parseFloat(text.replace(/%$/, ""));
}

function count(text: string): number {
  return parseInt(text.replace(/\D/g, ""), 10);
}

class TextNodes {
  private buffer = "";
  readonly nodes: string[] = [];

  add(chunk: Text) {
    this.buffer += chunk.text;
    if (chunk.lastInTextNode) {
      this.nodes.push(decode(this.buffer));
      this.buffer = "";
    }
  }

  get stripped() {
    return this.nodes
      .map((node) => node.trim())
      .filter(Boolean)
      .join("");
  }
}

function text(onDone: (value: string) => void): HTMLRewriterElementContentHandlers {
  let capture: TextNodes | null = null;
  return {
    element(el) {
      const own = new TextNodes();
      capture = own;
      el.onEndTag(() => onDone(own.stripped));
    },
    text(chunk) {
      capture?.add(chunk);
    },
  };
}

function firstOnly(): () => boolean {
  let seen = false;
  return () => {
    if (seen) return false;
    seen = true;
    return true;
  };
}

function championKey(src: string): string {
  const match = /\/champion\/(\d+)\.png/.exec(src);
  if (!match) throw new Error(`no champion key in ${src}`);
  return match[1];
}

function iconOf(src: string, lookups: Lookups): Icon {
  const path = decode(src).replace(/^\/cdn-cgi\/image\/[^/]+\/media\//, "");
  const file = path.slice(path.lastIndexOf("/") + 1).replace(/\.png$/, "");
  if (path.startsWith("item/")) return { kind: "item", id: file };
  if (path.startsWith("ability/")) return { kind: "ability", id: path.slice("ability/".length).replace(/\.png$/, "") };
  if (path.startsWith("spell/")) {
    const id = lookups.spellIds[file.replaceAll("_", "")];
    if (!id) throw new Error(`unknown spell ${path}`);
    return { kind: "spell", id };
  }
  if (path.startsWith("game-asset/assets/")) return { kind: "asset", id: path.slice("game-asset/assets/".length) };
  throw new Error(`unknown icon ${path}`);
}

function finishParagraph(parts: Paragraph): Paragraph {
  const collapsed = parts.map((part) => (typeof part === "string" ? part.replace(/\s+/g, " ") : part));
  const first = collapsed[0];
  if (typeof first === "string") collapsed[0] = first.trimStart();
  const last = collapsed.at(-1);
  if (typeof last === "string") collapsed[collapsed.length - 1] = last.trimEnd();
  return collapsed.filter((part) => part !== "");
}

function meta(rewriter: HTMLRewriter, scope: string) {
  const dts: string[] = [];
  const dds: { text: string; datetime: string | null }[] = [];
  rewriter
    .on(`${scope} dt`, text((value) => dts.push(value)))
    .on(`${scope} dd`, {
      element() {
        dds.push({ text: "", datetime: null });
      },
    })
    .on(`${scope} dd`, text((value) => (dds[dds.length - 1].text = value)))
    .on(`${scope} dd time`, {
      element(el) {
        dds[dds.length - 1].datetime = attr(el, "datetime");
      },
    });
  return () => Object.fromEntries(dts.map((label, i) => [label, dds[i]]));
}

const SECTIONS: [string, string][] = [
  ["augments", "Lõi nâng cấp"],
  ["builds", "Build trang bị"],
  ["playstyles", "Lối chơi"],
  ["items", "Trang bị khác"],
  ["boots", "Giày"],
  ["spells", "Phép bổ trợ"],
];

interface Build {
  name: string;
  winRate: number | null;
  core: Slot[];
  items: Slot[];
  extras: Slot[];
}

interface Combo {
  name: string;
  tier: string | null;
  augments: Icon[];
  text: Paragraph[];
}

interface Tip {
  title: string;
  text: Paragraph[];
}

interface Playstyle {
  name: string;
  tier: string;
  summary: Paragraph[];
  combos: Combo[];
  items: Slot[];
  tips: Tip[];
}

type Row = { icons: Icon[]; name: string } & Partial<Stats>;
type Augment = Icon & { name: string } & Partial<Stats>;

export async function parseChampion(page: Response, slug: string, lookups: Lookups) {
  const rewriter = new HTMLRewriter();
  let pageTitle = "";
  let name = "";
  const crumbs: string[] = [];
  const head = { key: "", tier: null as string | null, winRate: "", winRateTitle: "", games: "", gamesTitle: "" };
  const headMeta = meta(rewriter, ".cb-head");

  const sections: Record<string, string> = {};
  let sectionKey: string | null = null;
  const labels = {
    winRate: null as string | null,
    pickRate: null as string | null,
    core: null as string | null,
    combos: null as string | null,
    recommendedItems: null as string | null,
    tips: null as string | null,
  };

  const augments: Record<string, { title: string; list: Augment[] }> = {};
  let rarity: { title: string; list: Augment[] } | null = null;
  let augment: Augment | null = null;

  const builds: Build[] = [];
  const boots = new Map<Build, Slot>();
  let build: Build | null = null;
  let slot: Slot | null = null;

  const playTiers: string[] = [];
  const playstyles: Playstyle[] = [];
  let playstyle: Playstyle | null = null;
  let combo: Combo | null = null;
  let tip: Tip | null = null;
  let rich: Paragraph[] | null = null;
  let paragraph: Paragraph | null = null;
  let paragraphText = "";
  let mention: Mention | null = null;

  const rows: Record<string, Row[]> = { items: [], boots: [], spells: [] };
  let row: Row | null = null;

  const openSlot = (list: Slot[]) => (el: Element) => {
    const own = { name: "" } as Slot;
    list.push(own);
    slot = own;
    el.onEndTag(() => {
          slot = null;
        });
  };

  const firstHeadImg = firstOnly();
  const firstHeadTier = firstOnly();
  const firstWr = firstOnly();
  const firstPick = firstOnly();
  const firstCoreLabel = firstOnly();
  const firstCombos = firstOnly();
  const firstItems = firstOnly();
  const firstTips = firstOnly();
  const firstCurrent = firstOnly();

  rewriter
    .on("title", text((value) => (pageTitle = value)))
    .on(".crumbs__item", text((value) => crumbs.push(value)))
    .on(".crumbs__current", text((value) => firstCurrent() && (name = value)))
    .on(".cb-head img", {
      element(el) {
        if (firstHeadImg()) head.key = championKey(attr(el, "src"));
      },
    })
    .on(".cb-head .cb-tier", text((value) => firstHeadTier() && (head.tier = value)))
    .on(".cb-head__wr", {
      element(el) {
        head.winRateTitle = attr(el, "title");
      },
    })
    .on(".cb-head__wr", text((value) => (head.winRate = value)))
    .on(".cb-head__games", {
      element(el) {
        head.gamesTitle = attr(el, "title");
      },
    })
    .on(".cb-head__games", text((value) => (head.games = value)))
    .on(".cb-stats__wr", {
      element(el) {
        if (firstWr()) labels.winRate = attr(el, "title");
      },
    })
    .on(".cb-stats__pick", {
      element(el) {
        if (firstPick()) labels.pickRate = attr(el, "title");
      },
    })
    .on(".bt-slot--core .bt-slot__label", text((value) => firstCoreLabel() && (labels.core = value)))
    .on(".ps-combos", {
      element(el) {
        if (firstCombos()) labels.combos = attr(el, "aria-label");
      },
    })
    .on(".ps-items", {
      element(el) {
        if (firstItems()) labels.recommendedItems = attr(el, "aria-label");
      },
    })
    .on(".ps-tips", {
      element(el) {
        if (firstTips()) labels.tips = attr(el, "aria-label");
      },
    })
    .on("section.cb-section", {
      element(el) {
        el.onEndTag(() => {
          sectionKey = null;
        });
      },
    })
    .on(
      "h2.cb-section__title",
      text((value) => {
        const key = SECTIONS.find(([, prefix]) => value.startsWith(prefix))?.[0] ?? null;
        sectionKey = key && !(key in sections) ? key : null;
        if (sectionKey) sections[sectionKey] = value;
      }),
    )

    .on("#build-core-options .cb-rarity", {
      element(el) {
        const name = attr(el, "class")
          .split(/\s+/)
          .find((c) => c.startsWith("cb-rarity--"));
        if (!name) return;
        rarity = { title: "", list: [] };
        augments[name.slice("cb-rarity--".length)] = rarity;
      },
    })
    .on("#build-core-options .cb-rarity__title", text((value) => rarity && (rarity.title = value)))
    .on("#build-core-options li.cb-core", {
      element(el) {
        const own = { name: "" } as Augment;
        rarity?.list.push(own);
        augment = own;
        el.onEndTag(() => {
          augment = null;
        });
      },
    })
    .on("#build-core-options li.cb-core img", {
      element(el) {
        if (augment && !augment.kind) Object.assign(augment, iconOf(attr(el, "src"), lookups));
      },
    })
    .on("#build-core-options .cb-core__name", text((value) => augment && (augment.name = value)))
    .on("#build-core-options li.cb-core .cb-stats__wr", text((value) => augment && (augment.winRate = pct(value))))
    .on("#build-core-options li.cb-core .cb-stats__pick", text((value) => augment && (augment.pickRate = pct(value))))

    .on('[role="tab"] .cb-tier', text((value) => sectionKey === "playstyles" && playTiers.push(value)))
    .on('[role="tabpanel"]', {
      element() {
        build = null;
        playstyle = null;
        if (sectionKey === "builds") {
          build = { name: "", winRate: null, core: [], items: [], extras: [] };
          builds.push(build);
        } else if (sectionKey === "playstyles" && playstyles.length < playTiers.length) {
          playstyle = { name: "", tier: playTiers[playstyles.length], summary: [], combos: [], items: [], tips: [] };
          playstyles.push(playstyle);
        }
      },
    })
    .on(
      ".bt-panel__name",
      text((value) => {
        if (build) build.name = value;
        if (playstyle) playstyle.name = value;
      }),
    )
    .on(".bt-kpi", text((value) => build && build.winRate === null && (build.winRate = pct(value))))
    .on(".bt-strip--items .bt-slot", {
      element(el) {
        if (!build) return;
        openSlot(attr(el, "class").split(/\s+/).includes("bt-slot--core") ? build.core : build.items)(el);
      },
    })
    .on(".bt-strip--extra .bt-slot", {
      element(el) {
        if (!build) return;
        if (!attr(el, "class").split(/\s+/).includes("bt-slot--boot")) return openSlot(build.extras)(el);
        if (boots.has(build)) return;
        const own: Slot[] = [];
        openSlot(own)(el);
        boots.set(build, own[0]);
      },
    })
    .on(".ps-items .bt-slot", {
      element(el) {
        if (playstyle) openSlot(playstyle.items)(el);
      },
    })
    .on(".bt-slot img", {
      element(el) {
        if (slot && !slot.kind) Object.assign(slot, iconOf(attr(el, "src"), lookups));
      },
    })
    .on(".bt-slot__name", text((value) => slot && (slot.name = value)))

    .on(".ps-combo", {
      element(el) {
        if (!playstyle) return;
        const own: Combo = { name: "", tier: null, augments: [], text: [] };
        playstyle.combos.push(own);
        combo = own;
        el.onEndTag(() => {
          combo = null;
        });
      },
    })
    .on(".ps-combo__name", text((value) => combo && (combo.name = value)))
    .on(".ps-combo .cb-tier", text((value) => combo && combo.tier === null && (combo.tier = value)))
    .on(".ps-combo__icons img", {
      element(el) {
        combo?.augments.push(iconOf(attr(el, "src"), lookups));
      },
    })
    .on(".ps-tip", {
      element(el) {
        if (!playstyle) return;
        const own: Tip = { title: "", text: [] };
        playstyle.tips.push(own);
        tip = own;
        el.onEndTag(() => {
          tip = null;
        });
      },
    })
    .on(".ps-tip__title", text((value) => tip && (tip.title = value)))
    .on(".ps-text", {
      element(el) {
        const owner = tip ?? combo;
        if (!owner || owner.text.length) return;
        const own: Paragraph[] = [];
        owner.text = own;
        rich = own;
        el.onEndTag(() => {
          rich = null;
        });
      },
    })
    .on(".bt-panel__sub", {
      element(el) {
        if (!playstyle || playstyle.summary.length) return;
        rich = playstyle.summary;
        el.onEndTag(() => {
          rich = null;
        });
      },
    })
    .on("li.cb-row", {
      element(el) {
        if (!sectionKey || !(sectionKey in rows)) return;
        const own: Row = { icons: [], name: "" };
        rows[sectionKey].push(own);
        row = own;
        el.onEndTag(() => {
          row = null;
        });
      },
    })
    .on("li.cb-row .cb-icons img", {
      element(el) {
        row?.icons.push(iconOf(attr(el, "src"), lookups));
      },
    })
    .on(".cb-row__name", text((value) => row && (row.name = value)))
    .on("li.cb-row .cb-stats__wr", text((value) => row && (row.winRate = pct(value))))
    .on("li.cb-row .cb-stats__pick", text((value) => row && (row.pickRate = pct(value))));

  for (const scope of [".ps-text", ".bt-panel__sub"]) {
    rewriter
      .on(`${scope} p`, {
        element(el) {
          if (!rich) return;
          const own: Paragraph = [];
          paragraph = own;
          paragraphText = "";
          el.onEndTag(() => {
            rich?.push(finishParagraph(own));
            paragraph = null;
          });
        },
        text(chunk) {
          if (!paragraph || mention) return;
          paragraphText += chunk.text;
          if (!chunk.lastInTextNode) return;
          const value = decode(paragraphText);
          paragraphText = "";
          const last = paragraph.at(-1);
          if (typeof last === "string") paragraph[paragraph.length - 1] = last + value;
          else paragraph.push(value);
        },
      })
      .on(`${scope} p .ps-mention`, {
        element(el) {
          if (!paragraph) return;
          const own = { name: "", key: null } as Mention;
          paragraph.push(own);
          mention = own;
          el.onEndTag(() => {
            mention = null;
          });
        },
      })
      .on(`${scope} .ps-mention img`, {
        element(el) {
          if (mention && !mention.kind) Object.assign(mention, iconOf(attr(el, "src"), lookups));
        },
      })
      .on(`${scope} .ps-mention strong`, text((value) => mention && (mention.name = value)))
      .on(`${scope} .ps-mention .ps-key`, text((value) => mention && (mention.key = value)));
  }

  await rewriter.transform(page).arrayBuffer();

  const id = lookups.championIds[head.key];
  if (!id) throw new Error(`unknown champion key "${head.key}" on ${slug}`);
  const metaByLabel = headMeta();

  return {
    slug,
    id,
    name,
    tier: head.tier,
    winRate: pct(head.winRate),
    games: count(head.games),
    patch: metaByLabel["Phiên bản"].text,
    updated: metaByLabel["Cập nhật"].datetime,
    text: {
      pageTitle,
      back: crumbs.length > 2 ? crumbs[1] : null,
      championWinRate: head.winRateTitle,
      games: head.gamesTitle,
      patch: "Phiên bản",
      updated: "Cập nhật",
      sections,
      ...labels,
    },
    augments,
    builds: builds.map((b) => ({ ...b, extras: [...(boots.has(b) ? [boots.get(b)!] : []), ...b.extras] })),
    playstyles,
    items: rows.items,
    boots: rows.boots,
    spells: rows.spells,
  };
}

interface TierChampion {
  slug: string;
  id: string;
  name: string;
  search: string;
  classes: string[];
  winRate: number;
}

export async function parseTierList(page: Response, lookups: Lookups) {
  const rewriter = new HTMLRewriter();
  let pageTitle = "";
  let heading = "";
  let search = "";
  let searchPlaceholder = "";
  let classesLabel = "";
  let countTemplate = "";
  const headMeta = meta(rewriter, ".sp__head");
  const classes: { value: string; label: string }[] = [];
  const tiers: { tier: string; label: string; champions: TierChampion[] }[] = [];
  let card: TierChampion | null = null;

  const firstHeading = firstOnly();
  const firstChipGroup = firstOnly();

  rewriter
    .on("title", text((value) => (pageTitle = value)))
    .on(".sp__head h1", text((value) => firstHeading() && (heading = value)))
    .on('label[for="tl-search"]', text((value) => (search = value)))
    .on("#tl-search", {
      element(el) {
        searchPlaceholder = attr(el, "placeholder");
      },
    })
    .on(".sp__chip-group", {
      element(el) {
        if (firstChipGroup()) classesLabel = attr(el, "aria-label");
      },
    })
    .on("[data-tl-count]", {
      element(el) {
        countTemplate = attr(el, "data-tl-count-template");
      },
    })
    .on("[data-tl-class]", {
      element(el) {
        classes.push({ value: attr(el, "data-tl-class"), label: "" });
      },
    })
    .on("[data-tl-class]", text((value) => (classes[classes.length - 1].label = value)))
    .on("[data-tl-block]", {
      element() {
        tiers.push({ tier: "", label: "", champions: [] });
      },
    })
    .on("[data-tl-block] .sp__band", {
      element(el) {
        tiers[tiers.length - 1].label = attr(el, "aria-label");
      },
    })
    .on("[data-tl-block] .sp__band-badge", text((value) => (tiers[tiers.length - 1].tier = value)))
    .on("[data-tl-card]", {
      element(el) {
        const own: TierChampion = {
          slug: "",
          id: "",
          name: "",
          search: attr(el, "data-card-name"),
          classes: attr(el, "data-card-tags").split(/\s+/).filter(Boolean),
          winRate: NaN,
        };
        tiers[tiers.length - 1].champions.push(own);
        card = own;
        el.onEndTag(() => {
          card = null;
        });
      },
    })
    .on("[data-tl-card] a", {
      element(el) {
        if (card && !card.slug) card.slug = attr(el, "href").split("/").at(-1) ?? "";
      },
    })
    .on("[data-tl-card] img", {
      element(el) {
        if (card && !card.id) card.id = lookups.championIds[championKey(attr(el, "src"))] ?? "";
      },
    })
    .on(".champ-card__name", text((value) => card && (card.name = value)))
    .on(".champ-card__wr", text((value) => card && (card.winRate = pct(value))));

  await rewriter.transform(page).arrayBuffer();

  const metaByLabel = headMeta();
  if (!tiers.length) throw new Error("tier list has no tiers");

  return {
    patch: metaByLabel["Phiên bản"].text,
    updated: metaByLabel["Cập nhật"].datetime,
    games: count(metaByLabel["Số trận"].text),
    text: {
      pageTitle,
      heading,
      patch: "Phiên bản",
      updated: "Cập nhật",
      games: "Số trận",
      search,
      searchPlaceholder,
      classes: classesLabel,
      count: countTemplate,
    },
    classes,
    tiers,
  };
}

type TierAugment = Icon & { name: string; rarity: string; tier: string } & Stats;

export async function parseAugmentTierList(page: Response, lookups: Lookups) {
  const rewriter = new HTMLRewriter();
  let searchPlaceholder = "";
  const rarities: Record<string, string> = {};
  let rarity: string | null = null;
  let tier = "";
  const augments: TierAugment[] = [];
  let card: TierAugment | null = null;

  rewriter
    .on("[data-cores-search]", {
      element(el) {
        searchPlaceholder = attr(el, "placeholder");
      },
    })
    .on("[data-cores-rarity]", {
      element(el) {
        rarity = attr(el, "data-cores-rarity") || null;
      },
    })
    .on("[data-cores-rarity]", text((value) => rarity && (rarities[rarity] = value)))
    .on("[data-cores-block] .sp__band-badge", text((value) => (tier = value)))
    .on("[data-core-name]", {
      element(el) {
        const own: TierAugment = {
          kind: "asset",
          id: "",
          name: "",
          rarity: attr(el, "data-core-rarity"),
          tier,
          winRate: NaN,
          pickRate: NaN,
        };
        augments.push(own);
        card = own;
        el.onEndTag(() => {
          card = null;
        });
      },
    })
    .on("[data-core-name] img", {
      element(el) {
        if (card) Object.assign(card, iconOf(attr(el, "src"), lookups));
      },
    })
    .on(".core-card__name", text((value) => card && (card.name = value)))
    .on(".core-card__wr", text((value) => card && (card.winRate = pct(value))))
    .on(".core-card__pick", text((value) => card && (card.pickRate = pct(value))));

  await rewriter.transform(page).arrayBuffer();

  if (!augments.length) throw new Error("augment tier list has no augments");
  return { text: { searchPlaceholder, rarities }, augments };
}
