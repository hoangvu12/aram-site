const CDRAGON = "https://raw.communitydragon.org/latest/game/assets";

const TAKEN_KEY = "aram:taken";

let tierList = null;
let augmentList = null;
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
        <h3 class="rarity__title rarity--${rarity}">${esc(g.title)}</h3>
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

function playstyleBody(p, text, isOpen = () => false) {
  return `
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
                            <details class="fold"${isOpen(combo) ? " open" : ""}>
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
            }`;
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
            ${playstyleBody(p, text)}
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
      <table class="table">
        <thead>
          <tr>
            <th scope="col" id="${key}-title" class="table__title">${esc(text.sections[key])}</th>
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
        ${pickerSection()}
        ${buildsSection(c, winRate)}
        ${playstylesSection(c)}
        ${augmentsSection(c, winRate)}
      </div>
      <aside class="layout__side">
        ${table(c, "boots", winRate)}
        ${table(c, "spells", winRate)}
        ${table(c, "items", winRate)}
      </aside>
    </div>`;
  wireTabs();
  wirePicker(c);
  const art = app.querySelector(".backdrop__art");
  if (art.complete) art.classList.add("is-loaded");
  else art.addEventListener("load", () => art.classList.add("is-loaded"), { once: true });
}

function fold(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
}

function loadTaken(slug) {
  const saved = JSON.parse(localStorage.getItem(TAKEN_KEY) ?? "null");
  return saved?.slug === slug ? saved.names : [];
}

function saveTaken(slug, names) {
  localStorage.setItem(TAKEN_KEY, JSON.stringify({ slug, names }));
}

function pickerSection() {
  const placeholder = esc(augmentList.text.searchPlaceholder);
  return `
    <section class="picker" aria-label="${placeholder}" data-picker>
      <div class="picker__field">
        <input type="text" role="combobox" aria-expanded="false" aria-controls="picker-options" aria-autocomplete="list"
          aria-label="${placeholder}" autocomplete="off" spellcheck="false" placeholder="${placeholder}" data-picker-input />
        <kbd class="picker__shortcut" aria-hidden="true">/</kbd>
        <ul role="listbox" id="picker-options" class="picker__options" data-picker-options hidden></ul>
      </div>
      <div data-picker-taken></div>
      <div data-picker-match></div>
    </section>`;
}

function wirePicker(c) {
  const root = app.querySelector("[data-picker]");
  const input = root.querySelector("[data-picker-input]");
  const options = root.querySelector("[data-picker-options]");
  const winRate = winRateFor(c);
  const championIcon = icon({ kind: "champion", id: c.id }, 16);
  const rateLabel = esc(`${c.text.winRate} ${c.name}`);
  const byName = new Map(augmentList.augments.map((a) => [a.name, a]));
  const searchable = augmentList.augments.map((a) => ({ a, folded: fold(a.name) }));
  const champStats = new Map(Object.values(c.augments).flatMap((g) => g.list.map((a) => [a.name, a.winRate])));
  const combos = c.playstyles.flatMap((p) => p.combos.map((combo) => ({ tier: combo.tier, names: combo.name.split(" + ") })));

  let taken = loadTaken(c.slug);
  let results = [];
  let active = 0;

  const comboHints = (name) =>
    combos
      .filter((k) => k.names.includes(name))
      .map((k) => {
        const complete = k.names.every((n) => n === name || taken.includes(n));
        const partners = k.names
          .filter((n) => n !== name)
          .map((n) => `<span class="combo-hint__partner">${icon(byName.get(n), 16)}${esc(n)}</span>`)
          .join("");
        return `<span class="combo-hint${complete ? " combo-hint--complete" : ""}">${k.tier ? tierBadge(k.tier) : ""}${partners}</span>`;
      })
      .join("");

  const championRate = (name) => {
    const rate = champStats.get(name);
    return `<span class="result__rate${rate === undefined ? " result__rate--none" : ""}" title="${rateLabel}">${championIcon}${
      rate === undefined ? "—" : winRate(rate)
    }</span>`;
  };

  const renderResults = () => {
    options.hidden = !results.length;
    input.setAttribute("aria-expanded", String(!options.hidden));
    options.innerHTML = results
      .map((a, i) => {
        const hints = comboHints(a.name);
        return `
          <li role="option" id="picker-option-${i}" class="result" aria-selected="${i === active}" data-option="${esc(a.name)}">
            ${icon(a, 32)}
            <span class="result__main">
              <span class="result__name">${esc(a.name)}</span>
              ${hints ? `<span class="result__combos">${hints}</span>` : ""}
            </span>
            ${tierBadge(a.tier)}
            ${championRate(a.name)}
          </li>`;
      })
      .join("");
    if (results.length) input.setAttribute("aria-activedescendant", `picker-option-${active}`);
    else input.removeAttribute("aria-activedescendant");
  };

  const setActive = (index) => {
    active = index;
    for (const [i, option] of [...options.children].entries()) option.setAttribute("aria-selected", String(i === active));
    input.setAttribute("aria-activedescendant", `picker-option-${active}`);
  };

  const renderTaken = () => {
    root.querySelector("[data-picker-taken]").innerHTML = taken.length
      ? `
        <div class="taken">
          <ul class="taken__list" aria-label="Đã chọn">
            ${taken
              .map(
                (n) => `
                <li class="taken__chip">
                  ${icon(byName.get(n), 20)}<span>${esc(n)}</span>
                  <button type="button" class="taken__remove pressable" data-untake="${esc(n)}" aria-label="Bỏ ${esc(n)}">×</button>
                </li>`,
              )
              .join("")}
          </ul>
          <button type="button" class="taken__reset" data-reset>Ván mới</button>
        </div>`
      : "";
  };

  const renderMatch = () => {
    const best = c.playstyles
      .map((p) => ({
        p,
        hits: new Set(p.combos.flatMap((k) => k.name.split(" + ")).filter((n) => taken.includes(n))).size,
        named: taken.filter((n) => p.name.includes(n)).length,
      }))
      .filter((s) => s.hits)
      .sort((x, y) => y.hits - x.hits || y.named - x.named)[0];
    const usesTaken = (combo) => combo.name.split(" + ").some((n) => taken.includes(n));
    root.querySelector("[data-picker-match]").innerHTML = best
      ? `
        <article class="match">
          <h3 class="match__head">${tierBadge(best.p.tier)}<span>${esc(best.p.name)}</span></h3>
          <div class="match__body">${playstyleBody(best.p, c.text, usesTaken)}</div>
        </article>`
      : "";
  };

  const search = () => {
    const query = fold(input.value.trim());
    const place = (s) => (s.folded.startsWith(query) ? 0 : s.folded.includes(` ${query}`) ? 1 : 2);
    results = query
      ? searchable
          .filter((s) => !taken.includes(s.a.name) && s.folded.includes(query))
          .sort((x, y) => place(x) - place(y))
          .slice(0, 6)
          .map((s) => s.a)
      : [];
    active = 0;
    renderResults();
  };

  const updateTaken = (names) => {
    taken = names;
    saveTaken(c.slug, taken);
    renderTaken();
    renderMatch();
  };

  const take = (name) => {
    input.value = "";
    updateTaken([...taken, name]);
    search();
  };

  input.addEventListener("input", search);
  input.addEventListener("focus", search);
  input.addEventListener("blur", () => {
    results = [];
    renderResults();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!results.length) return;
      e.preventDefault();
      setActive((active + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (e.key === "Enter" && results.length) {
      e.preventDefault();
      take(results[active].name);
    } else if (e.key === "Escape") {
      input.value = "";
      search();
    }
  });
  options.addEventListener("mousedown", (e) => {
    const option = e.target.closest("[data-option]");
    if (!option) return;
    e.preventDefault();
    take(option.dataset.option);
  });
  options.addEventListener("mousemove", (e) => {
    const option = e.target.closest("[data-option]");
    const index = option ? [...options.children].indexOf(option) : -1;
    if (index >= 0 && index !== active) setActive(index);
  });
  root.addEventListener("click", (e) => {
    const target = e.target.closest("button");
    if (!target) return;
    if (target.dataset.untake) {
      updateTaken(taken.filter((n) => n !== target.dataset.untake));
      input.focus();
    } else if (target.hasAttribute("data-reset")) {
      updateTaken([]);
      input.focus();
    }
  });

  renderTaken();
  renderMatch();
  input.focus({ preventScroll: true });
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
    if (slug) {
      const [champion, augments] = await Promise.all([loadChampion(slug), augmentList ?? getJson("/api/augments")]);
      augmentList = augments;
      renderChampion(champion);
    } else renderTierList();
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
document.addEventListener("keydown", (e) => {
  if (e.key !== "/" || e.target.closest("input, textarea")) return;
  const input = app.querySelector("[data-picker-input]");
  if (!input) return;
  e.preventDefault();
  input.focus();
});
wireTruncationTooltip();
route();
