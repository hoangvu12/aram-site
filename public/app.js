const CDRAGON = "https://raw.communitydragon.org/latest/game/assets";

let tierList = null;
const champions = new Map();

const winPercent = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pickPercent = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("vi-VN");
const relative = new Intl.RelativeTimeFormat("vi-VN", { numeric: "auto" });

const app = document.getElementById("app");

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function iconUrl({ kind, id }) {
  if (kind === "asset") return `${CDRAGON}/${id}`;
  if (kind === "ability") {
    const [championKey, ability] = id.split("/");
    return `https://cdn.communitydragon.org/latest/champion/${championKey}/ability-icon/${ability}`;
  }
  return `https://ddragon.leagueoflegends.com/cdn/${tierList.assetVersion}/img/${kind}/${id}.png`;
}

function icon(ref, size) {
  return `<img class="icon icon--${ref.kind}" src="${iconUrl(ref)}" width="${size}" height="${size}" alt="" loading="lazy" decoding="async" />`;
}

function tierClass(tier) {
  return `tier tier--${tier.toLowerCase().replace("+", "plus")}`;
}

function tierBadge(tier) {
  return `<span class="badge ${tierClass(tier)}">${esc(tier)}</span>`;
}

function mention(m) {
  return `<span class="mention">${icon(m, 18)}<strong>${esc(m.name)}</strong>${m.key ? ` <kbd>${esc(m.key)}</kbd>` : ""}</span>`;
}

function truncated(text, className = "") {
  return `<span class="truncate ${className}" data-text="${esc(text)}"><span hidden="until-found">${esc(text)}</span></span>`;
}

function richText(paragraphs, className) {
  return paragraphs
    .map((parts) => `<p class="${className}">${parts.map((part) => (typeof part === "string" ? esc(part) : mention(part))).join("")}</p>`)
    .join("");
}

function updatedAgo(iso) {
  const hours = Math.round((new Date(iso) - Date.now()) / 3_600_000);
  return Math.abs(hours) < 24 ? relative.format(hours, "hour") : relative.format(Math.round(hours / 24), "day");
}

function statList(entries) {
  return `<dl class="stats__list">${entries.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
}

function timeAgo(iso) {
  return `<time datetime="${iso}">${updatedAgo(iso)}</time>`;
}


function renderTierList() {
  const { text } = tierList;
  document.title = text.pageTitle;
  const total = tierList.tiers.reduce((sum, t) => sum + t.champions.length, 0);
  app.innerHTML = `
    <header class="hero">
      <h1>${esc(text.heading)}</h1>
      <div class="stats">
        ${statList([
          [text.patch, esc(tierList.patch)],
          [text.updated, timeAgo(tierList.updated)],
          [text.games, integer.format(tierList.games)],
        ])}
      </div>
    </header>
    <div class="filters">
      <label class="search">
        <span class="visually-hidden">${esc(text.search)}</span>
        <input type="search" autocomplete="off" placeholder="${esc(text.searchPlaceholder)}" data-search />
      </label>
      <div role="group" aria-label="${esc(text.classes)}" class="chips">
        ${tierList.classes
          .map(
            (c, i) =>
              `<button type="button" class="chip pressable" aria-pressed="${i === 0}" data-class="${esc(c.value)}">${esc(c.label)}</button>`,
          )
          .join("")}
      </div>
      <p class="filters__count muted" data-count aria-live="polite"></p>
    </div>
    <div class="tiers">
      ${tierList.tiers
        .map(
          (t) => `
          <section class="tier-band" data-band>
            <h2 aria-label="${esc(t.label)}"><span class="${tierClass(t.tier)}" aria-hidden="true">${esc(t.tier)}</span></h2>
            <ul class="champions">
              ${t.champions.map(championCard).join("")}
            </ul>
          </section>`,
        )
        .join("")}
    </div>`;

  const search = app.querySelector("[data-search]");
  const chips = [...app.querySelectorAll("[data-class]")];
  const countEl = app.querySelector("[data-count]");
  let selectedClass = "";

  const filter = () => {
    const query = search.value.trim().toLowerCase();
    let shown = 0;
    for (const band of app.querySelectorAll("[data-band]")) {
      let bandShown = 0;
      for (const card of band.querySelectorAll("[data-card]")) {
        const match =
          card.dataset.search.includes(query) && (!selectedClass || card.dataset.classes.split(" ").includes(selectedClass));
        card.hidden = !match;
        bandShown += match;
      }
      band.hidden = bandShown === 0;
      shown += bandShown;
    }
    const filtered = query || selectedClass;
    countEl.textContent = filtered ? text.count.replace("__V__", shown).replace("__T__", total) : "";
  };

  search.addEventListener("input", filter);
  for (const chip of chips) {
    chip.addEventListener("click", () => {
      selectedClass = chip.dataset.class;
      for (const c of chips) c.setAttribute("aria-pressed", String(c === chip));
      filter();
    });
  }
}

function championCard(c) {
  const body = `
    ${icon({ kind: "champion", id: c.id }, 40)}
    ${truncated(c.name)}
    <span class="champion__wr">${winPercent.format(c.winRate)}%</span>`;
  const attrs = `data-card data-search="${esc(c.search)}" data-classes="${esc(c.classes.join(" "))}"`;
  return `<li ${attrs}><a class="champion pressable" href="#/${c.slug}">${body}</a></li>`;
}


function winRateFor(champion) {
  return (value) => {
    const delta = value - champion.winRate;
    const tone = delta >= 2 ? "good" : delta <= -2 ? "bad" : "even";
    return `<span class="wr wr--${tone}">${winPercent.format(value)}%</span>`;
  };
}

function tabs(id, entries) {
  return `
    <div role="tablist" aria-labelledby="${id}-title" class="tabs">
      ${entries
        .map(
          (e, i) => `
          <button type="button" role="tab" class="tab pressable" id="${id}-tab-${i}" aria-controls="${id}-panel-${i}"
            aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${e.label}</button>`,
        )
        .join("")}
    </div>
    ${entries
      .map(
        (e, i) => `
        <div role="tabpanel" id="${id}-panel-${i}" aria-labelledby="${id}-tab-${i}" ${i === 0 ? "" : "hidden"}>${e.panel}</div>`,
      )
      .join("")}`;
}

function slot(ref) {
  return `<li class="slot">${icon(ref, 48)}<span class="slot__name">${esc(ref.name)}</span></li>`;
}

function coreSlot(ref, coreLabel) {
  return `
    <li class="slot slot--core">
      ${icon(ref, 48)}
      <span class="slot__name">${esc(ref.name)}<span class="visually-hidden"> (${esc(coreLabel)})</span></span>
    </li>`;
}

function buildsSection(c, winRate) {
  if (!c.builds.length) return "";
  const { text } = c;
  const panel = (b) => `
    <div class="build">
      <ol class="slots">
        ${b.core.map((item) => coreSlot(item, text.core)).join("")}
        ${b.items.map((item) => slot(item)).join("")}
      </ol>
      <ul class="slots">${b.extras.map((item) => slot(item)).join("")}</ul>
    </div>`;
  return `
    <section class="section" aria-labelledby="build-title">
      <h2 id="build-title" class="visually-hidden">${esc(text.sections.builds)}</h2>
      ${tabs(
        "build",
        c.builds.map((b) => ({
          label: `
            <span class="tab__icons">${b.core.map((item) => icon(item, 28)).join("")}</span>
            <span class="tab__text">${truncated(b.name)}${winRate(b.winRate)}</span>`,
          panel: panel(b),
        })),
      )}
    </section>`;
}

function augmentsSection(c, winRate) {
  const groups = Object.entries(c.augments);
  if (!groups.length) return "";
  const { text } = c;
  const columns = groups.map(
    ([rarity, g]) => `
      <div class="rarity">
        <h3 class="rarity__title rarity__title--${rarity}">${esc(g.title)}</h3>
        <ol class="ranked">
          ${g.list
            .map(
              (a) => `
              <li class="ranked__row">
                ${icon(a, 28)}
                ${truncated(a.name, "ranked__name")}
                ${winRate(a.winRate)}
              </li>`,
            )
            .join("")}
        </ol>
      </div>`,
  );
  return `
    <section class="section augments" aria-labelledby="augments-title">
      <h2 id="augments-title" class="visually-hidden">${esc(text.sections.augments)}</h2>
      <div class="rarities">${columns.join("")}</div>
    </section>`;
}

function playstylesSection(c) {
  if (!c.playstyles.length) return "";
  const { text } = c;
  const rows = c.playstyles.map((p) => {
    const lead = p.combos[0]?.augments.slice(0, 2) ?? [];
    return `
      <li>
        <details class="playstyle">
          <summary class="playstyle__head">
            ${tierBadge(p.tier)}
            <span class="stack">${lead.map((a) => icon(a, 28)).join("")}</span>
            <span class="playstyle__name">${esc(p.name)}</span>
          </summary>
          <div class="playstyle__body">
            ${p.summary.length ? `<div class="playstyle__summary">${richText(p.summary, "prose")}</div>` : ""}
            ${
              p.combos.length
                ? `<div class="group group--combos">
                    <h4>${esc(text.combos)}</h4>
                    <ul class="folds">
                      ${p.combos
                        .map(
                          (combo) => `
                          <li>
                            <details class="fold">
                              <summary class="fold__head combo__head">
                                ${tierBadge(combo.tier)}
                                <span class="stack">${combo.augments.map((a) => icon(a, 24)).join("")}</span>
                                <span class="fold__title">${esc(combo.name)}</span>
                              </summary>
                              <div class="fold__body">${richText(combo.text, "prose")}</div>
                            </details>
                          </li>`,
                        )
                        .join("")}
                    </ul>
                  </div>`
                : ""
            }
            ${
              p.items.length
                ? `<div class="group group--items">
                    <h4>${esc(text.recommendedItems)}</h4>
                    <ul class="slots">${p.items.map((item) => slot(item)).join("")}</ul>
                  </div>`
                : ""
            }
            ${
              p.tips.length
                ? `<div class="group group--tips">
                    <h4>${esc(text.tips)}</h4>
                    <ul class="folds">
                      ${p.tips
                        .map(
                          (t) => `
                          <li>
                            <details class="fold">
                              <summary class="fold__head"><span class="fold__title">${esc(t.title)}</span></summary>
                              <div class="fold__body">${richText(t.text, "prose")}</div>
                            </details>
                          </li>`,
                        )
                        .join("")}
                    </ul>
                  </div>`
                : ""
            }
          </div>
        </details>
      </li>`;
  });
  return `
    <section class="section" aria-labelledby="playstyles-title">
      <h2 id="playstyles-title" class="visually-hidden">${esc(text.sections.playstyles)}</h2>
      <ul class="playstyles">${rows.join("")}</ul>
    </section>`;
}

function table(c, key, winRate) {
  const rows = c[key];
  if (!rows.length) return "";
  const { text } = c;
  const maxPick = Math.max(...rows.map((r) => r.pickRate));
  return `
    <section class="section" aria-labelledby="${key}-title">
      <h2 id="${key}-title" class="label">${esc(text.sections[key])}</h2>
      <table class="table">
        <thead>
          <tr>
            <th scope="col"><span class="visually-hidden">${esc(text.sections[key])}</span></th>
            <th scope="col">${esc(text.winRate)}</th>
            <th scope="col">${esc(text.pickRate)}</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
              <tr>
                <th scope="row">
                  <span class="table__item">
                    <span class="table__icons">${r.icons.map((i) => icon(i, 28)).join("")}</span>
                    ${truncated(r.name)}
                  </span>
                </th>
                <td>${winRate(r.winRate)}</td>
                <td>
                  <span class="pick" title="${pickPercent.format(r.pickRate)}%" style="--fill: ${r.pickRate / maxPick}">
                    <span class="visually-hidden">${pickPercent.format(r.pickRate)}%</span>
                  </span>
                </td>
              </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </section>`;
}

function backdrop(c) {
  return `
    <div class="backdrop" aria-hidden="true">
      <img class="backdrop__art" src="https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.id}_0.jpg" alt="" />
    </div>`;
}

function renderChampion(c) {
  const { text } = c;
  const winRate = winRateFor(c);
  document.title = text.pageTitle;
  app.innerHTML = `
    ${backdrop(c)}
    ${text.back ? `<a class="back" href="#/">${esc(text.back)}</a>` : ""}
    <header class="hero">
      <h1 class="hero__name">${esc(c.name)}</h1>
      <div class="stats">
        ${c.tier ? `<span class="stats__tier ${tierClass(c.tier)}">${esc(c.tier)}</span>` : ""}
        ${statList([
          [text.championWinRate, `${winPercent.format(c.winRate)}%`],
          [text.games, integer.format(c.games)],
          [text.patch, esc(c.patch)],
          [text.updated, timeAgo(c.updated)],
        ])}
      </div>
    </header>
    <div class="layout">
      <div class="layout__main">
        ${buildsSection(c, winRate)}
        ${playstylesSection(c)}
        ${augmentsSection(c, winRate)}
      </div>
      <aside class="layout__side">
        ${table(c, "boots", winRate)}
        ${table(c, "spells", winRate)}
        ${table(c, "items", winRate)}
      </aside>
    </div>
    <footer class="footer muted"><a href="${c.source}">playaram.gg</a></footer>`;
  wireTabs();
  const art = app.querySelector(".backdrop__art");
  if (art.complete) art.classList.add("is-loaded");
  else art.addEventListener("load", () => art.classList.add("is-loaded"), { once: true });
}

function wireTabs() {
  for (const list of app.querySelectorAll('[role="tablist"]')) {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const select = (tab) => {
      for (const t of tabs) {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      }
    };
    list.addEventListener("click", (e) => {
      const tab = e.target.closest('[role="tab"]');
      if (tab) select(tab);
    });
    list.addEventListener("keydown", (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      const edge = { Home: 0, End: tabs.length - 1 }[e.key];
      if (step === undefined && edge === undefined) return;
      e.preventDefault();
      const current = tabs.indexOf(document.activeElement);
      const next = tabs[edge ?? (current + step + tabs.length) % tabs.length];
      select(next);
      next.focus();
    });
  }
}


function wireTruncationTooltip() {
  const tip = document.createElement("div");
  tip.className = "tooltip";
  tip.setAttribute("aria-hidden", "true");
  document.body.append(tip);
  let target = null;
  let openTimer;
  let coolTimer;
  let warm = false;

  const open = () => {
    const box = target.getBoundingClientRect();
    tip.textContent = target.dataset.text;
    tip.style.left = `${box.left}px`;
    tip.style.top = `${box.top}px`;
    tip.toggleAttribute("data-instant", warm);
    tip.toggleAttribute("data-open", true);
    warm = true;
  };

  const close = () => {
    clearTimeout(openTimer);
    target = null;
    tip.removeAttribute("data-open");
    coolTimer = setTimeout(() => (warm = false), 300);
  };

  document.addEventListener("pointerover", (e) => {
    const el = e.target.closest(".truncate");
    if (el === target) return;
    if (target) close();
    if (!el || el.scrollWidth <= el.clientWidth) return;
    clearTimeout(coolTimer);
    target = el;
    if (warm) open();
    else openTimer = setTimeout(open, 400);
  });
  window.addEventListener("scroll", () => target && close(), { passive: true });
}


async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw Object.assign(new Error(`${url} answered ${res.status}`), { status: res.status });
  return res.json();
}

function loadChampion(slug) {
  if (!champions.has(slug)) {
    const pending = getJson(`/api/champions/${slug}`);
    pending.catch(() => champions.delete(slug));
    champions.set(slug, pending);
  }
  return champions.get(slug);
}

function renderError() {
  app.innerHTML = `
    <div class="error" role="alert">
      <p>Không tải được dữ liệu từ playaram.gg.</p>
      <button type="button" class="chip chip--outline pressable" data-retry>Thử lại</button>
    </div>`;
  app.querySelector("[data-retry]").addEventListener("click", route);
}

async function route() {
  const slug = location.hash.replace(/^#\/?/, "");
  app.setAttribute("aria-busy", "true");
  try {
    tierList ??= await getJson("/api/tier-list");
    if (slug) renderChampion(await loadChampion(slug));
    else renderTierList();
  } catch (err) {
    console.error(err);
    if (err.status === 404) location.hash = "#/";
    else renderError();
  } finally {
    app.removeAttribute("aria-busy");
  }
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", route);
wireTruncationTooltip();
route();
