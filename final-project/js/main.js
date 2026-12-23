const LANGS = ["ru", "ky", "en"];
const NUMBER_LOCALE = { ru: "ru-RU", ky: "ru-RU", en: "en-US" };

const SITE_URL = "https://mercymed.kg";
const PAGE = document.body.dataset.page || "home";
const asset = (src) => src;

const DATA = DEFAULT_DATA;
const railMobile = matchMedia("(max-width: 860px)");
const $ = (id) => document.getElementById(id);
let lang = detectLang();
let fitNav = () => {};

function detectLang() {
  const fromUrl = new URLSearchParams(location.search).get("lang");
  if (LANGS.includes(fromUrl)) return fromUrl;
  try {
    const saved = localStorage.getItem("lang");
    if (LANGS.includes(saved)) return saved;
  } catch {}
  const browser = (navigator.language || "").slice(0, 2);
  return LANGS.includes(browser) ? browser : "ru";
}

const CLINIC_TEXT = { info_address_v: "address", c_address_v: "addressFull", info_hours_v: "hours", c_hours_v: "hoursFull", info_price_v: "price" };
// On the real site the addresses have no ".html": /doctors instead of /doctors.html, / instead of /index.html.
// Only servers known to serve doctors.html for /doctors get the short form: GitHub Pages, and mercymed.kg
// (Apache with the .htaccess next to index.html). Everywhere else (opened from disk, VS Code Live Server,
// any other local server) the links keep ".html", so they always work.
const CLEAN_URLS = /(^|\.)(github\.io|mercymed\.kg|onrender\.com)$|^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const cleanPath = (file) => (!CLEAN_URLS ? file : file === "index.html" ? "./" : file.replace(/\.html$/, ""));

function pageUrl(hash = location.hash) {
  const url = new URL(location.href);
  if (CLEAN_URLS) url.pathname = url.pathname.replace(/\/index(\.html)?$/, "/").replace(/\.html$/, "");
  url.searchParams.set("lang", lang);
  url.hash = hash;
  return url;
}

const t = (key) => (CLINIC_TEXT[key] ? DATA.clinic[CLINIC_TEXT[key]]?.[lang] : I18N[lang][key] ?? I18N.ru[key]) ?? "";
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (n) => n.toLocaleString(NUMBER_LOCALE[lang]);
const plural = (n, word) => PLURAL[lang](n, WORDS[word][lang]);
const waLink = (text) => `https://wa.me/${DATA.clinic.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
const telHref = () => `tel:${DATA.clinic.phone.replace(/[^\d+]/g, "")}`;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const scrollBehavior = () => (reducedMotion() ? "auto" : "smooth");

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const PERSON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
// if the small copy (name-200.webp) is missing, the full photo is used; if that fails too, a silhouette
const photoFallback = `onerror="if(this.srcset){this.removeAttribute('srcset')}else{this.replaceWith(document.createRange().createContextualFragment(PERSON_SVG))}"`;

/* ---------- services ---------- */

let activeService = 0;

function serviceDetail(s) {
  const [title, text] = s[lang];
  const doctors = DATA.doctors.filter((d) => d.services.includes(s.id));
  const facts = [
    s.audience && `<div><dt>${t("svc_audience")}</dt><dd>${esc(s.audience[lang])}</dd></div>`,
    s.price && `<div><dt>${t("svc_price")}</dt><dd>${esc(s.price[lang])}</dd></div>`,
  ].filter(Boolean).join("");
  const people = doctors.length ? `
    <a class="svc__doctors" href="doctors.html?spec=${esc(s.id)}">
      <span>${t("svc_doctors")}</span>
      <ul class="avatars">${doctors.map((d) => `<li>${d.photo ? `<img src="${esc(d.photo)}" alt="${esc(d.name[lang])}" loading="lazy" ${photoFallback}>` : PERSON_SVG}</li>`).join("")}</ul>
    </a>` : "";
  // only consultations can be booked directly; tests and scans are ordered by a doctor
  const action = s.book
    ? `<a class="btn btn--primary" href="booking.html?service=${esc(s.id)}">${t("doc_book")} <span class="arrow" aria-hidden="true">→</span></a>`
    : `<p class="svc__by-doctor">${t("svc_by_doctor")}</p>
       <a class="btn btn--secondary" href="${esc(waLink(t("wa_service_q").replace("{service}", title)))}" target="_blank" rel="noopener">${icon("message").replace('class="icon"', 'class="icon icon--btn"')}${t("svc_ask")}</a>`;
  return `
    ${icon(s.icon)}
    <h3>${esc(title)}</h3>
    <p class="svc__text">${esc(text)}</p>
    ${facts ? `<dl class="svc__facts">${facts}</dl>` : ""}
    ${people}
    ${action}`;
}

function renderServices() {
  const list = $("svcList");
  if (!list) return;
  activeService = Math.min(activeService, DATA.services.length - 1);
  list.innerHTML = DATA.services.map((s, i) => `
    <li class="svc__item" id="svc-${esc(s.id)}">
      <button type="button" class="svc__tab" aria-expanded="${i === activeService}" aria-controls="svc-body-${i}" data-i="${i}">
        <span class="svc__num">${String(i + 1).padStart(2, "0")}</span>${icon(s.icon)}<span class="svc__name">${esc(s[lang][0])}</span>
      </button>
      <div class="svc__body" id="svc-body-${i}">${serviceDetail(s)}</div>
    </li>`).join("");
  $("svcPanel").innerHTML = serviceDetail(DATA.services[activeService]);
}

function renderTiles() {
  const list = $("svcTiles");
  if (!list) return;
  $("tilesMore").textContent = t("tiles_more").replace("{n}", DATA.services.length);
  list.innerHTML = DATA.services.map((s) => `
    <li class="reveal">
      <a class="tile" href="services.html#${esc(s.id)}">
        ${icon(s.icon)}
        <span class="tile__name">${esc(s[lang][0])}</span>
        ${s.audience ? `<span class="tile__meta">${esc(s.audience[lang])}</span>` : ""}
      </a>
    </li>`).join("");
}

function setupServices() {
  const list = $("svcList");
  if (!list) return;
  const panel = $("svcPanel");
  const select = (i, { scroll = false } = {}) => {
    activeService = i;
    list.querySelectorAll(".svc__tab").forEach((b) => b.setAttribute("aria-expanded", b.dataset.i === String(i)));
    panel.innerHTML = serviceDetail(DATA.services[i]);
    localizeLinks(panel);
    panel.classList.remove("is-changing");
    void panel.offsetWidth;
    panel.classList.add("is-changing");
    // only move the page when the opened service would otherwise be out of sight
    const item = list.children[i];
    if (scroll && item.getBoundingClientRect().top > innerHeight * 0.5) item.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };
  list.addEventListener("click", (e) => {
    const tab = e.target.closest(".svc__tab");
    if (!tab) return;
    const i = Number(tab.dataset.i);
    if (railMobile.matches && tab.getAttribute("aria-expanded") === "true") {
      tab.setAttribute("aria-expanded", "false");
      return;
    }
    select(i);
    history.replaceState(history.state, "", pageUrl(`#${DATA.services[i].id}`));
  });
  // services.html#lab opens that service. On a computer it shows in the panel beside the list,
  // so the page stays at the top; on a phone (accordion) it scrolls to the opened service.
  // List items have ids svc-<id>, so the browser itself does not jump down to #lab.
  const fromHash = () => {
    const i = DATA.services.findIndex((s) => `#${s.id}` === location.hash);
    if (i >= 0) select(i, { scroll: railMobile.matches });
  };
  addEventListener("hashchange", fromHash);
  fromHash();
}

function renderPlans() {
  const list = $("plansList");
  if (!list) return;
  list.innerHTML = DATA.plans.map((p) => {
    const [title, text] = p[lang];
    return `<article class="column reveal">${icon(p.icon)}<h3>${esc(title)}</h3><p>${esc(text)}</p></article>`;
  }).join("");
}

/* ---------- doctors ---------- */

let teamFilter = new URLSearchParams(location.search).get("spec") || "";

// a doctor without a photo gets their initials on the brand tint instead of a grey silhouette
const initials = (d) => d.name[lang].split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
function doctorPhoto(d, sizes) {
  const small = /.webp$/.test(d.photo || "") ? d.photo.replace(/.webp$/, "-200.webp") : "";
  const srcset = sizes && small ? ` srcset="${esc(small)} 200w, ${esc(d.photo)} 400w" sizes="${sizes}"` : "";
  return d.photo
    ? `<img src="${esc(d.photo)}"${srcset} alt="${esc(d.name[lang])}" width="400" height="400" loading="lazy" decoding="async" ${photoFallback}>`
    : `<span class="doctor__initials" aria-hidden="true">${esc(initials(d))}</span>`;
}

// about page: the two founders, each opens their profile
function renderFounders() {
  const box = $("founders");
  if (!box) return;
  box.innerHTML = ["jonathan", "makhabat"]
    .map((id) => DATA.doctors.find((d) => d.id === id))
    .filter(Boolean)
    .map((d) => `<li><a class="founder" href="doctors.html#${esc(d.id)}" data-doctor="${esc(d.id)}">
        <span class="founder__photo">${doctorPhoto(d, "56px").replace(/alt="[^"]*"/, 'alt=""')}</span>
        <span class="founder__text"><strong>${esc(d.name[lang])}</strong><small>${esc(d.role[lang])}</small></span>
      </a></li>`)
    .join("");
}

// about page: a grid of the team's photos; each opens that doctor's profile
function renderMosaic() {
  const box = $("teamMosaic");
  if (!box) return;
  box.innerHTML = DATA.doctors
    .filter((d) => d.photo)
    .slice(0, 9)
    .map((d) => `<li><a href="doctors.html#${esc(d.id)}" data-doctor="${esc(d.id)}" title="${esc(d.name[lang])}">${doctorPhoto(d, "(max-width: 860px) 31vw, 200px")}</a></li>`)
    .join("");
}

function doctorCard(d, compact) {
  const name = esc(d.name[lang]);
  const id = esc(d.id);
  const photo = doctorPhoto(d, compact ? "(max-width: 560px) 72vw, (max-width: 860px) 62vw, 220px" : "(max-width: 860px) 96px, 260px");
  // the doctors page has no h2 above the list, so card titles are h2 there
  const h = PAGE === "doctors" ? "h2" : "h3";
  const book = `<a class="doctor__book" href="booking.html?doctor=${id}">${t("doc_book")} <span class="arrow" aria-hidden="true">→</span></a>`;
  if (compact) {
    return `
      <li class="doctor doctor--compact reveal">
        <a class="doctor__photo" href="doctors.html#${id}" data-doctor="${id}" tabindex="-1" aria-hidden="true">${photo}</a>
        <h3><a href="doctors.html#${id}" data-doctor="${id}">${name}</a></h3>
        <p class="doctor__role">${esc(d.role[lang])}</p>
        <div class="doctor__foot">${book}</div>
      </li>`;
  }
  const meta = [];
  if (+d.years) meta.push(`${WORDS.experience[lang]} ${d.years} ${plural(d.years, "years")}`);
  if (+d.rating) meta.push(`★ ${num(d.rating)} · ${d.reviews} ${plural(d.reviews, "reviews")}`);
  return `
    <li class="doctor reveal" id="${id}">
      <a class="doctor__photo" href="#doctor/${id}" data-doctor="${id}" tabindex="-1" aria-hidden="true">${photo}</a>
      <div class="doctor__body">
        <${h} class="doctor__name"><a href="#doctor/${id}" data-doctor="${id}">${name}</a></${h}>
        <p class="doctor__role">${esc(d.role[lang])}</p>
        ${d.bio ? `<p class="doctor__bio">${esc(d.bio[lang])}</p>` : ""}
        <div class="doctor__foot">
          ${meta.length ? `<p class="doctor__meta">${meta.join("<br>")}</p>` : ""}
          <div class="doctor__links">${book}<a class="doctor__more" href="#doctor/${id}" data-doctor="${id}">${t("doc_more")}</a></div>
        </div>
      </div>
    </li>`;
}

function renderTeam() {
  const list = $("teamList");
  if (!list) return;
  const compact = list.classList.contains("team--compact");
  let doctors = DATA.doctors;
  if (PAGE === "international") doctors = doctors.filter((d) => d.intl);
  if (PAGE === "doctors" && teamFilter) doctors = doctors.filter((d) => d.services.includes(teamFilter));
  list.innerHTML = doctors.map((d) => doctorCard(d, compact)).join("");
}

function renderTeamFilter() {
  const box = $("teamFilter");
  if (!box) return;
  const specs = DATA.services
    .map((s) => ({ id: s.id, ic: s.icon, name: s[lang][0], count: DATA.doctors.filter((d) => d.services.includes(s.id)).length }))
    .filter((s) => s.count);
  if (!specs.some((s) => s.id === teamFilter)) teamFilter = "";
  // the same icon and name as on the services page, so a direction looks the same everywhere
  const chip = (id, ic, name, count) => `<button type="button" class="chip" data-spec="${esc(id)}" aria-pressed="${id === teamFilter}">${icon(ic)}${esc(name)} <span class="chip__count">${count}</span></button>`;
  box.innerHTML = chip("", "users", t("filter_all"), DATA.doctors.length) + specs.map((s) => chip(s.id, s.ic, s.name, s.count)).join("");
}

function setupTeamFilter() {
  const box = $("teamFilter");
  if (!box) return;
  box.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    teamFilter = chip.dataset.spec;
    box.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", c === chip));
    renderTeam();
    localizeLinks($("teamList"));
    $("teamList").querySelectorAll(".reveal").forEach((el) => el.classList.add("is-visible", "no-delay"));
    const url = pageUrl("");
    if (teamFilter) url.searchParams.set("spec", teamFilter);
    else url.searchParams.delete("spec");
    history.replaceState(history.state, "", url);
  });
  // doctors.html#lukas: scroll to that doctor and highlight the card
  const target = location.hash ? document.getElementById(location.hash.slice(1)) : null;
  if (target?.classList.contains("doctor")) {
    target.classList.add("is-target");
    requestAnimationFrame(() => target.scrollIntoView({ block: "center" }));
  }
}

/* ---------- doctor profile ---------- */

const DOCTOR_HASH = /^#doctor\/([\w-]+)$/;

function doctorMeta(d) {
  const items = [];
  if (+d.years) items.push(`${WORDS.experience[lang]} ${d.years} ${plural(d.years, "years")}`);
  if (+d.rating) items.push(`★ ${num(d.rating)} · ${d.reviews} ${plural(d.reviews, "reviews")}`);
  if (d.intl) items.push(t("doc_intl"));
  return items;
}

function fillDoctor(d) {
  const dialog = $("doctorModal");
  dialog.dataset.id = d.id;
  $("doctorModalMedia").innerHTML = doctorPhoto(d);
  $("doctorModalRole").textContent = d.role[lang];
  $("doctorModalName").textContent = d.name[lang];
  const facts = doctorMeta(d);
  if (d.langs?.length) facts.push(`${t("doc_langs")}: ${d.langs.map((l) => t(`lng_${l}`)).join(", ")}`);
  $("doctorModalFacts").innerHTML = facts.map((m) => `<li>${esc(m)}</li>`).join("");
  $("doctorModalBio").textContent = d.bio?.[lang] || "";
  const services = DATA.services.filter((s) => d.services.includes(s.id));
  $("doctorModalSvc").innerHTML = services.length
    ? `<h3>${t("doc_directions")}</h3><ul>${services.map((s) => `<li><a class="chip" href="services.html#${esc(s.id)}">${icon(s.icon)}${esc(s[lang][0])}</a></li>`).join("")}</ul>`
    : "";
  const book = $("doctorModalBook");
  book.textContent = t("doc_book_with");
  book.setAttribute("href", `booking.html?doctor=${d.id}`);
  delete book.dataset.href;
  $("doctorModalAsk").href = waLink(t("wa_doctor_q").replace("{name}", d.name[lang]));
  localizeLinks(dialog);
}

function setupDoctorModal() {
  const dialog = $("doctorModal");
  if (!dialog || typeof dialog.showModal !== "function") return;
  const close = setupDialog(dialog);
  let pushed = false;
  const find = (id) => DATA.doctors.find((d) => d.id === id);

  const open = (d, push) => {
    fillDoctor(d);
    if (!dialog.open) dialog.showModal();
    const hash = `#doctor/${d.id}`;
    if (location.hash === hash) return;
    if (push) history.pushState({ doctor: d.id }, "", pageUrl(hash));
    else history.replaceState({ doctor: d.id }, "", pageUrl(hash));
    pushed = push;
  };

  document.addEventListener("click", (e) => {
    const link = e.target.closest("[data-doctor]");
    if (!link || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const d = find(link.dataset.doctor);
    if (!d) return;
    e.preventDefault();
    open(d, true);
  });
  dialog.addEventListener("close", () => {
    if (!DOCTOR_HASH.test(location.hash)) return;
    if (pushed) history.back();
    else history.replaceState(null, "", pageUrl(""));
    pushed = false;
  });
  addEventListener("popstate", () => {
    const d = find(location.hash.match(DOCTOR_HASH)?.[1]);
    if (d) open(d, false);
    else if (dialog.open) {
      pushed = false;
      close();
    }
  });
  const initial = find(location.hash.match(DOCTOR_HASH)?.[1]);
  if (initial) open(initial, false);
}

/* ---------- news ---------- */

const KY_MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];

function formatNewsDate(iso) {
  const date = new Date(iso);
  if (lang === "ky") return `${date.getDate()}-${KY_MONTHS[date.getMonth()]}, ${date.getFullYear()}`;
  return date.toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
}

let newsShown = [];

function newsMedia(n) {
  return n.image
    ? `<img src="${esc(asset(n.image))}" alt="" loading="lazy" onerror="this.replaceWith(document.createRange().createContextualFragment(icon('news')))">`
    : icon(n.icon || "news");
}

function fromInstagram(post) {
  const [title, ...rest] = (post.caption || "").split("\n");
  const text = rest.join("\n").trim();
  return {
    id: `ig-${post.id}`,
    date: post.timestamp.slice(0, 10),
    image: post.media_type === "VIDEO" ? post.thumbnail_url : post.media_url,
    source: "instagram",
    permalink: post.permalink,
    ...Object.fromEntries(LANGS.map((l) => [l, [title, text]])),
  };
}

function allNews() {
  const posts = typeof INSTAGRAM === "undefined" ? [] : INSTAGRAM.posts.map(fromInstagram);
  return [...DATA.news, ...posts].sort((a, b) => b.date.localeCompare(a.date));
}

// Live posts from a Behold JSON feed (CLINIC.instagramFeed). The answer is kept in the browser for 6 hours,
// so one visitor is one feed request a few times a day at most (the free plan counts requests).
// Without a feed link, or if the feed cannot be reached, the posts in js/instagram.js stay.
const IG_CACHE_KEY = "igFeed";
const IG_CACHE_HOURS = 6;

function fromBehold(feed) {
  const posts = (feed.posts || []).map((p) => ({
    id: p.id,
    caption: p.prunedCaption || p.caption || "",
    media_type: "IMAGE",
    media_url: p.sizes?.medium?.mediaUrl || p.sizes?.small?.mediaUrl || p.thumbnailUrl || p.mediaUrl,
    permalink: p.permalink,
    timestamp: p.timestamp,
  })).filter((p) => p.media_url && p.timestamp);
  return { username: feed.username || DATA.clinic.instagram, sample: false, posts };
}

async function loadInstagramFeed() {
  const url = DATA.clinic.instagramFeed;
  if (!url || typeof INSTAGRAM === "undefined") return;
  const apply = (feed) => {
    if (!feed?.posts?.length) return;
    Object.assign(INSTAGRAM, feed);
    renderNews();
    renderInstagramBadge();
    observeReveal(document.querySelectorAll("#newsList .reveal:not(.is-visible)"));
    updateRails();
  };
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(IG_CACHE_KEY)); } catch {}
  if (cached?.url === url) apply(cached.feed);
  if (cached?.url === url && Date.now() - cached.time < IG_CACHE_HOURS * 3600e3) return;
  try {
    const res = await fetch(url);
    if (!res.ok) return;
    const feed = fromBehold(await res.json());
    try { localStorage.setItem(IG_CACHE_KEY, JSON.stringify({ url, time: Date.now(), feed })); } catch {}
    apply(feed);
  } catch {}
}

function renderInstagramBadge() {
  const badge = $("igBadge");
  if (!badge) return;
  const latest = allNews().find((n) => n.source === "instagram");
  badge.hidden = !latest;
  if (!latest) return;
  badge.href = `#news/${encodeURIComponent(latest.id)}`;
  badge.innerHTML = `
    <img src="${esc(asset(latest.image))}" alt="" width="48" height="48">
    <span><b>@${esc(INSTAGRAM.username)}</b><small>${t("ig_badge")} · ${formatNewsDate(latest.date)}</small></span>
    <span class="arrow" aria-hidden="true">→</span>`;
}

function renderNews() {
  const list = $("newsList");
  if (!list) return;
  newsShown = allNews().slice(0, 8);
  $("news").hidden = !newsShown.length;
  list.innerHTML = newsShown.map((n, i) => {
    const [title, text] = n[lang].map(esc);
    const source = n.source === "instagram" ? ` · <span class="news__source">${icon("instagram")}Instagram</span>` : "";
    return `
      <article class="news__item reveal">
        <div class="news__media">${newsMedia(n)}</div>
        <p class="news__meta"><time datetime="${n.date}">${formatNewsDate(n.date)}</time>${source}</p>
        <h3><button type="button" class="news__open" data-news="${i}">${title}</button></h3>
        <p>${text}</p>
        <span class="news__more" aria-hidden="true">${t("news_more")} <span class="arrow">→</span></span>
      </article>`;
  }).join("");
}

function setupDialog(dialog) {
  const close = () => {
    if (!dialog.open || dialog.classList.contains("is-closing")) return;
    if (reducedMotion()) return dialog.close();
    dialog.classList.add("is-closing");
    dialog.addEventListener("animationend", () => {
      dialog.classList.remove("is-closing");
      dialog.close();
    }, { once: true });
  };
  dialog.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", close));
  dialog.addEventListener("click", (e) => e.target === dialog && close());
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  return close;
}

const newsId = (n) => n.id || n.date;
const NEWS_HASH = /^#news\/(.+)$/;

function setupNews() {
  const dialog = $("newsModal");
  if (!dialog || typeof dialog.showModal !== "function") return;
  const close = setupDialog(dialog);
  let pushed = false;

  const open = (n, push) => {
    fillNews(n);
    if (!dialog.open) dialog.showModal();
    const hash = `#news/${encodeURIComponent(newsId(n))}`;
    if (location.hash === hash) return;
    if (push) history.pushState({ news: newsId(n) }, "", pageUrl(hash));
    else history.replaceState({ news: newsId(n) }, "", pageUrl(hash));
    pushed = push;
  };
  const fromHash = () => {
    const id = location.hash.match(NEWS_HASH)?.[1];
    return id && allNews().find((n) => newsId(n) === decodeURIComponent(id));
  };

  $("newsList").addEventListener("click", (e) => {
    const item = e.target.closest(".news__item");
    if (item) open(newsShown[item.querySelector("[data-news]").dataset.news], true);
  });
  $("igBadge")?.addEventListener("click", (e) => {
    const n = allNews().find((x) => `#news/${encodeURIComponent(newsId(x))}` === e.currentTarget.getAttribute("href"));
    if (!n) return;
    e.preventDefault();
    open(n, true);
  });
  dialog.addEventListener("close", () => {
    if (!NEWS_HASH.test(location.hash)) return;
    if (pushed) history.back();
    else history.replaceState(null, "", pageUrl(""));
    pushed = false;
  });
  addEventListener("popstate", () => {
    const n = fromHash();
    if (n) open(n, false);
    else if (dialog.open) {
      pushed = false;
      close();
    }
  });

  const initial = fromHash();
  if (initial) open(initial, false);
}

function fillNews(n) {
  const [title, text] = n[lang];
  const media = $("newsModalMedia");
  media.innerHTML = newsMedia(n);
  media.classList.toggle("promo__media--icon", !n.image);
  const date = $("newsModalDate");
  date.textContent = formatNewsDate(n.date);
  date.dateTime = n.date;
  $("newsModalTitle").textContent = title;
  $("newsModalText").textContent = text;
  $("newsModal").dataset.id = newsId(n);
  const link = $("newsModalLink");
  link.hidden = !n.permalink;
  if (n.permalink) link.href = n.permalink;
}

/* ---------- shared bits ---------- */

function renderPromo() {
  const [text, cta] = DATA.promo[lang];
  $("promoText").textContent = text;
  const link = $("promoCta");
  link.textContent = cta;
  link.setAttribute("href", DATA.promo.link);
  delete link.dataset.href;
}

// The promo is a slim line above the header: it never covers the page,
// and once closed it stays closed for the rest of the visit.
function setupPromo() {
  const bar = $("promo");
  let closed = false;
  try { closed = !!sessionStorage.getItem("promoClosed"); } catch {}
  if (!DATA.promo.enabled || closed) return;
  bar.hidden = false;
  $("promoClose").addEventListener("click", () => {
    bar.hidden = true;
    try { sessionStorage.setItem("promoClosed", "1"); } catch {}
  });
}

function renderContacts() {
  document.querySelectorAll(".js-phone").forEach((a) => {
    a.textContent = DATA.clinic.phone;
    a.href = telHref();
  });
  document.querySelectorAll(".js-tel").forEach((a) => (a.href = telHref()));
  document.querySelectorAll(".js-phone-text").forEach((el) => (el.textContent = DATA.clinic.phone));
  document.querySelectorAll(".js-email").forEach((a) => {
    a.textContent = DATA.clinic.email;
    a.href = `mailto:${DATA.clinic.email}`;
  });
  document.querySelectorAll(".js-mailto").forEach((a) => (a.href = `mailto:${DATA.clinic.email}`));
  document.querySelectorAll(".js-email-text").forEach((el) => (el.textContent = DATA.clinic.email));
  // every WhatsApp link opens a chat with a short starter message; booking goes through the form
  document.querySelectorAll(".js-wa").forEach((a) => {
    a.href = waLink(a.dataset.wa ? t(a.dataset.wa) : "");
    a.target = "_blank";
    a.rel = "noopener";
  });
}

function renderFaq() {
  const list = $("faqList");
  if (!list) return;
  list.innerHTML = DATA.faq.map((f) => {
    const [q, a] = f[lang];
    return `<details class="faq__item"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`;
  }).join("");
}

// Internal links keep the chosen language: services.html → services.html?lang=en
function localizeLinks(root = document) {
  root.querySelectorAll("a[href]").forEach((a) => {
    const raw = a.dataset.href ?? a.getAttribute("href");
    if (!/^[a-z-]+\.html(?:[?#]|$)/.test(raw)) return;
    a.dataset.href = raw;
    const url = new URL(raw, location.href);
    url.searchParams.set("lang", lang);
    a.setAttribute("href", `${cleanPath(raw.split(/[?#]/)[0])}${url.search}${url.hash}`);
  });
}

function setupCopy() {
  const button = $("copyPhone");
  if (!button) return;
  button.addEventListener("click", async () => {
    const number = DATA.clinic.phone.replace(/\s/g, "");
    try {
      await navigator.clipboard.writeText(number);
    } catch {
      // older browsers and some in-app browsers: copy through a hidden text field
      const field = Object.assign(document.createElement("textarea"), { value: number, readOnly: true });
      field.style.cssText = "position:fixed;opacity:0";
      document.body.append(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) return;
    }
    const label = button.querySelector("span");
    button.classList.add("is-done");
    label.textContent = t("c_copied");
    button.querySelector("use").setAttribute("href", "#i-check");
    setTimeout(() => {
      button.classList.remove("is-done");
      label.textContent = t("c_copy");
      button.querySelector("use").setAttribute("href", "#i-copy");
    }, 2000);
  });
}

/* ---------- language ---------- */

const CANON_SLUG = (document.querySelector('link[rel="canonical"]')?.getAttribute("href") || "").replace(/^.*?\/(ru|ky|en)\//, "");

function applyLang(next, { animate = false } = {}) {
  const run = () => {
    lang = next;
    document.documentElement.lang = lang;
    document.title = PAGE === "home" ? t("meta_title") : t(`title_${PAGE}`);
    if (PAGE === "home") document.querySelector('meta[name="description"]').content = t("meta_desc");

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-attr]").forEach((el) => {
      const [attr, key] = el.dataset.i18nAttr.split(":");
      el.setAttribute(attr, t(key));
    });
    document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-checked", b.dataset.lang === lang));
    const LANG_INFO = { ru: ["ru", "RU", "Русский"], ky: ["kg", "KG", "Кыргызча"], en: ["en", "EN", "English"] };
    document.querySelectorAll("[data-lang-box]").forEach((box) => {
      const [flag, code, name] = LANG_INFO[lang];
      box.querySelector(".lang__flag").src = `img/flags/${flag}.svg`;
      box.querySelector(".lang__code").textContent = code;
      box.querySelector(".lang__toggle").setAttribute("aria-label", `${t("lang_label")}: ${name}`);
    });
    const readEnglish = $("readEnglish");
    if (readEnglish) readEnglish.hidden = lang === "en";

    renderContacts();
    renderServices();
    renderTiles();
    renderPlans();
    renderTeamFilter();
    renderTeam();
    renderFounders();
    renderMosaic();
    renderBookingOptions();
    renderFaq();
    renderNews();
    renderInstagramBadge();
    renderPromo();
    const openNews = document.querySelector("#newsModal[open]");
    const shown = openNews && allNews().find((n) => newsId(n) === openNews.dataset.id);
    if (shown) fillNews(shown);
    const openDoctor = document.querySelector("#doctorModal[open]");
    const doctor = openDoctor && DATA.doctors.find((d) => d.id === openDoctor.dataset.id);
    if (doctor) fillDoctor(doctor);
    renderWhenQuick();
    renderReadMore();
    localizeLinks();
    observeReveal(document.querySelectorAll(".reveal:not(.is-visible)"));
    updateRails();
    fitNav();

    try { localStorage.setItem("lang", lang); } catch {}
    history.replaceState(history.state, "", pageUrl());
    document.querySelector('link[rel="canonical"]').href = `${SITE_URL}/${lang}/${CANON_SLUG}`;
    document.querySelector('meta[property="og:url"]').content = `${SITE_URL}/${lang}/${CANON_SLUG}`;
  };

  if (!animate || reducedMotion()) return run();
  document.body.classList.add("is-switching");
  setTimeout(() => {
    run();
    document.querySelectorAll(".reveal").forEach((el) => el.classList.add("is-visible", "no-delay"));
    document.body.classList.remove("is-switching");
  }, 200);
}

/* ---------- motion and rails ---------- */

const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add("is-visible");
    revealObserver.unobserve(entry.target);
  });
}, { rootMargin: "0px 0px -8% 0px" });

// What is already on screen when the page opens is shown at once (no slide-in),
// so a page never jumps on arrival; the animation is for content scrolled into view.
let firstRender = true;

function observeReveal(elements) {
  elements.forEach((el) => {
    if (firstRender && el.getBoundingClientRect().top < innerHeight) {
      el.classList.add("is-visible", "is-instant");
      return;
    }
    const siblings = [...el.parentElement.children].filter((c) => c.classList.contains("reveal"));
    el.style.setProperty("--i", Math.min(siblings.indexOf(el), 6));
    revealObserver.observe(el);
  });
}

function railIndex(list) {
  const items = list.children;
  if (items.length < 2) return 0;
  if (list.scrollLeft + list.clientWidth >= list.scrollWidth - 2) return items.length - 1;
  const step = items[1].offsetLeft - items[0].offsetLeft;
  return Math.min(items.length - 1, Math.round(list.scrollLeft / step));
}

function updateRails() {
  document.querySelectorAll(".rail-dots").forEach((dots) => {
    const list = $(dots.dataset.rail);
    const count = list.children.length;
    if (dots.children.length !== count) {
      dots.innerHTML = Array.from({ length: count }, (_, i) => `<button type="button" aria-label="${i + 1} / ${count}"><span></span></button>`).join("");
    }
    const active = railIndex(list);
    [...dots.children].forEach((b, i) => b.toggleAttribute("aria-current", i === active));
  });
  // arrows show that the row scrolls sideways; centred on the card photo
  document.querySelectorAll(".rail-arrow").forEach((arrow) => {
    const list = $(arrow.dataset.rail);
    const scrolls = railMobile.matches && list.scrollWidth > list.clientWidth + 2;
    const atEnd = arrow.dataset.dir === "1"
      ? list.scrollLeft + list.clientWidth >= list.scrollWidth - 2
      : list.scrollLeft <= 2;
    arrow.hidden = !scrolls || atEnd;
    const media = list.firstElementChild?.firstElementChild;
    if (media) arrow.style.top = `${media.offsetTop + media.offsetHeight / 2}px`;
  });
}

function setupRails() {
  document.querySelectorAll(".rail-dots").forEach((dots) => {
    const list = $(dots.dataset.rail);
    let ticking = false;
    list.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        updateRails();
        ticking = false;
      });
    }, { passive: true });
    dots.addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (!button) return;
      const item = list.children[[...dots.children].indexOf(button)];
      list.scrollTo({ left: item.offsetLeft - list.firstElementChild.offsetLeft, behavior: scrollBehavior() });
    });
  });
  document.querySelectorAll(".rail-arrow").forEach((arrow) => {
    arrow.addEventListener("click", () => {
      const list = $(arrow.dataset.rail);
      const items = list.children;
      const next = items[Math.max(0, Math.min(items.length - 1, railIndex(list) + Number(arrow.dataset.dir)))];
      list.scrollTo({ left: next.offsetLeft - list.firstElementChild.offsetLeft, behavior: scrollBehavior() });
    });
  });
  document.querySelectorAll(".rail").forEach(dragToScroll);
  railMobile.addEventListener("change", updateRails);
  addEventListener("resize", updateRails, { passive: true });
  addEventListener("load", updateRails);
}

// Touch screens swipe a rail natively; with a mouse (a narrow desktop window)
// the row can be dragged the same way. A drag never counts as a click on a card.
function dragToScroll(list) {
  const scrollable = () => railMobile.matches && list.scrollWidth > list.clientWidth + 2;
  const sync = () => list.classList.toggle("is-draggable", scrollable());
  sync();
  railMobile.addEventListener("change", sync);
  addEventListener("resize", sync, { passive: true });

  let startX = 0, startLeft = 0, startIndex = 0, down = false, dragged = false;
  list.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !scrollable()) return;
    down = true;
    dragged = false;
    startX = e.clientX;
    startLeft = list.scrollLeft;
    startIndex = railIndex(list);
  });
  list.addEventListener("pointermove", (e) => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (!dragged && Math.abs(dx) < 6) return;
    if (!dragged) {
      dragged = true;
      list.setPointerCapture(e.pointerId);
      list.classList.add("is-dragging");
    }
    list.scrollLeft = startLeft - dx;
  });
  const end = (e) => {
    if (!down) return;
    down = false;
    if (!dragged) return;
    list.classList.remove("is-dragging");
    // settle on a card: a short flick moves one card in the drag direction
    const dx = e.clientX - startX;
    const items = list.children;
    let i = railIndex(list);
    if (Math.abs(dx) > 40 && i === startIndex) i += dx < 0 ? 1 : -1;
    i = Math.max(0, Math.min(items.length - 1, i));
    list.style.scrollSnapType = "none";
    list.scrollTo({ left: items[i].offsetLeft - items[0].offsetLeft, behavior: scrollBehavior() });
    setTimeout(() => (list.style.scrollSnapType = ""), 450);
  };
  list.addEventListener("pointerup", end);
  list.addEventListener("pointercancel", end);
  list.addEventListener("click", (e) => {
    if (!dragged) return;
    dragged = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  list.addEventListener("dragstart", (e) => e.preventDefault());
}

/* ---------- booking ---------- */

function maskDate(value) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join(".");
}

function isValidDob(value) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  if (!match) return false;
  const [, d, m, y] = match.map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d && y >= 1900 && date <= new Date();
}

// +996… must be a full Kyrgyz number (12 digits), 0… a local one (10),
// a bare 9-digit number is local without the 0; other countries: 8–15 digits.
function isValidPhone(value) {
  if (!/^\+?[\d\s().-]+$/.test(value)) return false;
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("996")) return digits.length === 12;
  if (value.startsWith("+")) return digits.length >= 8 && digits.length <= 15;
  if (digits.startsWith("0")) return digits.length === 10;
  return digits.length === 9;
}

const BOOKING_FIELDS = ["firstName", "lastName", "dob", "phone"];

function fieldError(name, value) {
  if (!value) return name === "dob" || name === "phone" ? `f_err_${name}_empty` : `f_err_${name}`;
  if (name === "dob" && !isValidDob(value)) return "f_err_dob";
  if (name === "phone" && !isValidPhone(value)) return "f_err_phone";
  return "";
}

// Optional doctor / service pickers; values are ids, so a choice survives a language switch.
function renderBookingOptions() {
  const doctor = $("fDoctor");
  if (!doctor) return;
  const service = $("fService");
  const keepDoctor = doctor.value;
  const keepService = service.value;
  doctor.innerHTML = `<option value="">${esc(t("f_doctor_any"))}</option>` +
    DATA.doctors.map((d) => `<option value="${esc(d.id)}" data-sub="${esc(d.role[lang])}" data-photo="${esc(d.photo || "")}">${esc(d.name[lang])}</option>`).join("");
  service.innerHTML = `<option value="">${esc(t("f_service_any"))}</option>` +
    DATA.services.filter((s) => s.book).map((s) => `<option value="${esc(s.id)}" data-icon="${esc(s.icon)}">${esc(s[lang][0])}</option>`).join("");
  doctor.value = keepDoctor;
  service.value = keepService;
  customSelects.forEach((c) => c.sync());
  updatePreview();
}

/* Custom dropdown: the native <select> stays (hidden) for the form data,
   the visible part is a button + listbox that looks the same in every browser. */
const customSelects = [];

function enhanceSelect(select) {
  const label = select.closest(".field").querySelector(".field__label");
  const box = document.createElement("div");
  box.className = "select";
  box.innerHTML = `
    <button type="button" class="select__button" aria-haspopup="listbox" aria-expanded="false">
      <span class="select__value"></span>
      <svg class="select__chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>
    </button>
    <ul class="select__list" role="listbox" tabindex="-1" hidden></ul>`;
  select.before(box);
  select.classList.add("select__native");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
  const button = box.querySelector(".select__button");
  const list = box.querySelector(".select__list");
  const value = box.querySelector(".select__value");
  list.id = `${select.id}-list`;
  button.setAttribute("aria-controls", list.id);
  let active = 0;

  const optionHtml = (o) => {
    const media = o.dataset.photo
      ? `<img src="${esc(o.dataset.photo)}" alt="" width="40" height="40" loading="lazy">`
      : o.dataset.icon ? icon(o.dataset.icon) : o.value ? "" : `<span class="select__any">${icon(select.name === "doctor" ? "users" : "chat")}</span>`;
    return `${media ? `<span class="select__media">${media}</span>` : ""}<span class="select__text"><span>${esc(o.text)}</span>${o.dataset.sub ? `<small>${esc(o.dataset.sub)}</small>` : ""}</span>`;
  };
  const sync = () => {
    const o = select.selectedOptions[0];
    value.innerHTML = o ? optionHtml(o) : "";
    box.classList.toggle("is-empty", !select.value);
    button.setAttribute("aria-label", `${label.textContent.trim()}: ${o ? o.text : ""}`);
  };
  const setActive = (i) => {
    const items = list.children;
    active = Math.max(0, Math.min(items.length - 1, i));
    [...items].forEach((li, n) => li.classList.toggle("is-active", n === active));
    list.setAttribute("aria-activedescendant", items[active].id);
    items[active].scrollIntoView({ block: "nearest" });
  };
  const open = () => {
    customSelects.forEach((c) => c !== api && c.close());
    list.innerHTML = [...select.options].map((o, i) => `
      <li role="option" id="${select.id}-opt-${i}" aria-selected="${o.selected}" data-i="${i}">${optionHtml(o)}<svg class="select__check" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></li>`).join("");
    list.hidden = false;
    box.classList.add("is-open");
    document.body.classList.add("is-picking");
    button.setAttribute("aria-expanded", "true");
    setActive(select.selectedIndex);
    list.focus({ preventScroll: true });
    // if the list does not fit below the field, bring the field up under the header
    // (never further), so the whole list is visible without scrolling the page
    const r = list.getBoundingClientRect();
    const room = innerHeight - 16;
    if (r.bottom > room) {
      const headerH = document.querySelector(".header")?.getBoundingClientRect().bottom || 0;
      const maxUp = button.getBoundingClientRect().top - headerH - 12;
      scrollBy({ top: Math.min(r.bottom - room, maxUp), behavior: scrollBehavior() });
    }
  };
  const close = (focus = false) => {
    if (list.hidden) return;
    list.hidden = true;
    box.classList.remove("is-open");
    document.body.classList.remove("is-picking");
    button.setAttribute("aria-expanded", "false");
    if (focus) button.focus();
  };
  const choose = (i) => {
    select.selectedIndex = i;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    sync();
    close(true);
  };

  // Remember whether the list was open when the press started: on phones and in Safari
  // a tap does not focus the button, so the list may already have closed by the click.
  let wasOpen = false;
  button.addEventListener("pointerdown", () => (wasOpen = !list.hidden));
  button.addEventListener("click", (e) => {
    const openBefore = e.detail ? wasOpen : !list.hidden; // detail 0 = keyboard
    wasOpen = false;
    if (openBefore) close();
    else open();
  });
  button.addEventListener("keydown", (e) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      open();
    }
  });
  list.addEventListener("click", (e) => {
    e.preventDefault(); // the field is a <label>: without this a click would reopen the list
    const li = e.target.closest("li");
    if (li) choose(Number(li.dataset.i));
  });
  list.addEventListener("mousemove", (e) => {
    const li = e.target.closest("li");
    if (li && Number(li.dataset.i) !== active) setActive(Number(li.dataset.i));
  });
  let typed = "";
  let typedTimer;
  list.addEventListener("keydown", (e) => {
    const keys = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: list.children.length - 1, PageDown: active + 5, PageUp: active - 5 };
    if (e.key in keys) {
      e.preventDefault();
      setActive(keys[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "Tab") {
      close();
    } else if (e.key.length === 1) {
      // type the first letters to jump to an option
      typed += e.key.toLowerCase();
      clearTimeout(typedTimer);
      typedTimer = setTimeout(() => (typed = ""), 600);
      const i = [...select.options].findIndex((o) => o.text.toLowerCase().startsWith(typed));
      if (i >= 0) setActive(i);
    }
  });
  // pointerdown, not click: iOS sends no click for taps on plain text or empty space
  document.addEventListener("pointerdown", (e) => !box.contains(e.target) && close());
  // keyboard focus moving elsewhere closes it; a tap (relatedTarget null) is handled above
  list.addEventListener("focusout", (e) => e.relatedTarget && !box.contains(e.relatedTarget) && close());

  const api = { sync, close, button };
  customSelects.push(api);
  sync();
  return api;
}

// The live preview shows the exact WhatsApp message that the button will send.
function bookingMessage(form, { preview = false } = {}) {
  const data = Object.fromEntries(new FormData(form));
  const v = (name) => data[name]?.trim() || (preview ? "…" : "");
  const lines = [
    t("wa_hello"),
    "",
    `${t("wa_first")}: ${v("firstName")}`,
    `${t("wa_last")}: ${v("lastName")}`,
    `${t("wa_dob")}: ${v("dob")}`,
    `${t("wa_phone")}: ${v("phone")}`,
  ];
  const doctor = DATA.doctors.find((d) => d.id === data.doctor);
  const service = DATA.services.find((s) => s.id === data.service);
  if (data.who) lines.push(`${t("wa_who")}: ${t(data.who)}`);
  if (doctor) lines.push(`${t("wa_doctor_l")}: ${doctor.name[lang]}`);
  if (service) lines.push(`${t("wa_service_l")}: ${service[lang][0]}`);
  if (data.when?.trim()) lines.push(`${t("wa_when")}: ${data.when.trim()}`);
  if (data.comment?.trim()) lines.push("", `${t("wa_comment")}: ${data.comment.trim()}`);
  return lines.join("\n");
}

function updatePreview() {
  const out = $("waPreview");
  const form = $("bookingForm");
  if (!out || !form) return;
  const time = new Date().toLocaleTimeString(lang === "en" ? "en-GB" : "ru-RU", { hour: "2-digit", minute: "2-digit" });
  out.innerHTML = `${esc(bookingMessage(form, { preview: true }))
    .replace(/^(.+?): (…)$/gm, '$1: <span class="wa-preview__gap">$2</span>')}<span class="wa-preview__time">${time}</span>`;
}

const WHEN_KEYS = ["when_asap", "when_today", "when_tomorrow", "when_morning", "when_afternoon"];
const whenParts = (value) => value.split(",").map((p) => p.trim()).filter(Boolean);

function renderWhenQuick() {
  const box = $("whenQuick");
  if (!box) return;
  const parts = whenParts($("fWhen").value);
  box.innerHTML = WHEN_KEYS.map((key) => `<button type="button" class="chip chip--sm" data-when="${key}" aria-pressed="${parts.includes(t(key))}">${esc(t(key))}</button>`).join("");
}

// Tapping a quick pick adds it to "When is convenient?" (or takes it out again);
// the field stays free text, so anything else can still be typed.
function setupWhenQuick(form) {
  const box = $("whenQuick");
  if (!box) return;
  const sync = () => {
    const parts = whenParts(form.when.value);
    box.querySelectorAll("[data-when]").forEach((b) => b.setAttribute("aria-pressed", parts.includes(t(b.dataset.when))));
  };
  box.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-when]");
    if (!chip) return;
    const word = t(chip.dataset.when);
    let parts = whenParts(form.when.value);
    // "as soon as possible" does not combine with a day; a day replaces it
    const days = ["when_asap", "when_today", "when_tomorrow"].map(t);
    if (parts.includes(word)) parts = parts.filter((p) => p !== word);
    else {
      if (days.includes(word)) parts = parts.filter((p) => !days.includes(p));
      parts.push(word);
    }
    // typed text first, then the picks in a natural order: "Tomorrow, Morning"
    const order = WHEN_KEYS.map(t);
    const rank = (p) => (order.includes(p) ? order.indexOf(p) + 1 : 0);
    parts.sort((x, y) => rank(x) - rank(y));
    form.when.value = parts.join(", ").slice(0, form.when.maxLength);
    sync();
    updatePreview();
  });
  form.when.addEventListener("input", sync);
}

function setupBooking() {
  const form = $("bookingForm");
  if (!form) return;
  const error = $("formError");
  const show = (name, key) => {
    form[name].setAttribute("aria-invalid", !!key);
    $(`err-${name}`).textContent = key ? t(key) : "";
  };

  // "Book" on a doctor or a service links here as booking.html?doctor=… or ?service=…
  const params = new URLSearchParams(location.search);
  [["doctor", form.doctor], ["service", form.service]].forEach(([key, select]) => {
    const custom = enhanceSelect(select);
    const value = params.get(key);
    if (!value || ![...select.options].some((o) => o.value === value)) return;
    select.value = value;
    custom.sync();
    custom.button.classList.add("is-prefilled");
  });

  setupWhenQuick(form);

  // "Who is the patient" is optional: tapping the chosen chip again clears it
  form.querySelectorAll('input[name="who"]').forEach((radio) => {
    let was = false;
    radio.closest("label").addEventListener("pointerdown", () => (was = radio.checked));
    radio.addEventListener("click", () => {
      if (!was) return;
      radio.checked = false;
      was = false;
      updatePreview();
    });
  });

  form.dob.addEventListener("input", () => {
    form.dob.value = maskDate(form.dob.value);
  });

  form.addEventListener("input", (e) => {
    if (BOOKING_FIELDS.includes(e.target.name)) show(e.target.name, "");
    error.textContent = "";
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const errors = BOOKING_FIELDS.map((name) => [name, fieldError(name, data[name].trim())]);
    errors.forEach(([name, key]) => show(name, key));
    const invalid = errors.filter(([, key]) => key).map(([name]) => name);

    if (invalid.length) {
      // one summary line only when the whole form is empty
      error.textContent = BOOKING_FIELDS.every((name) => !data[name].trim()) ? t("f_err_required") : "";
      form[invalid[0]].focus();
      return;
    }
    error.textContent = "";
    window.open(waLink(bookingMessage(form)), "_blank", "noopener");
  });

  form.addEventListener("input", updatePreview);
  form.addEventListener("change", updatePreview);
  // the comment box grows with its text instead of showing a resize handle
  const grow = () => {
    form.comment.style.height = "auto";
    form.comment.style.height = `${form.comment.scrollHeight + 2}px`;
  };
  form.comment.addEventListener("input", grow);
  updatePreview();
}

/* ---------- contact page: "Write to us" opens WhatsApp with the message ready ---------- */

function setupContactForm() {
  const form = $("contactForm");
  if (!form) return;
  const errors = { name: "err-name", message: "err-message", phone: "err-cphone" };
  const show = (name, key) => {
    form[name].setAttribute("aria-invalid", !!key);
    $(errors[name]).textContent = key ? t(key) : "";
  };
  const check = (name, value) => {
    if (name === "name") return value ? "" : "cf_err_name";
    if (name === "message") return value ? "" : "cf_err_msg";
    return value && !isValidPhone(value) ? "f_err_phone" : "";
  };
  form.addEventListener("input", (e) => e.target.name in errors && show(e.target.name, ""));
  form.message.addEventListener("input", () => {
    form.message.style.height = "auto";
    form.message.style.height = `${form.message.scrollHeight + 2}px`;
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const found = ["name", "phone", "message"].map((name) => [name, check(name, (data[name] || "").trim())]);
    found.forEach(([name, key]) => show(name, key));
    const first = found.find(([, key]) => key);
    if (first) {
      form[first[0]].focus();
      return;
    }
    const lines = [
      t("cf_hello"),
      "",
      `${t("cf_l_topic")}: ${t(data.topic)}`,
      `${t("cf_l_name")}: ${data.name.trim()}`,
      data.phone.trim() ? `${t("cf_l_phone")}: ${data.phone.trim()}` : null,
      "",
      data.message.trim(),
    ].filter((line) => line !== null);
    window.open(waLink(lines.join("\n")), "_blank", "noopener");
  });
}

/* ---------- header ---------- */

function setupHeader() {
  const burger = $("burger");
  const nav = $("nav");

  const setMenu = (open) => {
    // the full-screen menu starts right under the header, wherever the header is now
    if (open) document.documentElement.style.setProperty("--menu-top", `${Math.max(0, document.querySelector(".header").getBoundingClientRect().bottom)}px`);
    document.body.classList.toggle("nav-open", open);
    burger.setAttribute("aria-expanded", open);
    burger.setAttribute("aria-label", t(open ? "menu_close" : "menu_open"));
  };
  burger.addEventListener("click", () => setMenu(!document.body.classList.contains("nav-open")));
  nav.addEventListener("click", (e) => e.target.closest("a") && setMenu(false));
  addEventListener("keydown", (e) => e.key === "Escape" && setMenu(false));
  // a tap on the dimmed page under the menu closes it
  document.addEventListener("click", (e) => {
    if (document.body.classList.contains("nav-open") && !nav.contains(e.target) && !burger.contains(e.target)) setMenu(false);
  });

  const header = document.querySelector(".header");
  const onScroll = () => header.classList.toggle("is-scrolled", scrollY > 8);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const bar = document.querySelector(".header__bar");
  const fit = () => {
    // phones are always compact; skip re-measuring when the address bar resizes the page
    if (innerWidth < 900 && header.classList.contains("is-compact")) return;
    const ready = header.classList.contains("is-ready");
    header.classList.remove("is-ready", "is-compact");
    header.classList.toggle("is-compact", innerWidth < 900 || bar.scrollWidth > bar.clientWidth + 1);
    if (!header.classList.contains("is-compact")) setMenu(false);
    if (ready) {
      void header.offsetWidth;
      header.classList.add("is-ready");
    }
  };
  addEventListener("resize", fit);
  document.fonts?.ready.then(fit);
  fitNav = fit;
  fit();
  requestAnimationFrame(() => requestAnimationFrame(() => header.classList.add("is-ready")));

  setupLangMenus();
  $("readEnglish")?.addEventListener("click", () => applyLang("en", { animate: true }));

  // the floating contact button steps aside while the keyboard is open
  document.addEventListener("focusin", (e) => e.target.matches("input, select, textarea") && document.body.classList.add("is-typing"));
  document.addEventListener("focusout", () => document.body.classList.remove("is-typing"));

  setupFab();

  $("year").textContent = new Date().getFullYear();
}

// Floating contact button: a tap opens the options above it; a tap outside, Escape or choosing one closes it.
/* ---------- "Read more" for long paragraphs on phones ---------- */

const phoneMq = matchMedia("(max-width: 560px)");

function renderReadMore() {
  document.querySelectorAll("[data-more]").forEach((p, i) => {
    let btn = p.nextElementSibling;
    if (!btn || !btn.classList.contains("more-btn")) {
      if (!p.id) p.id = `more-${i}`;
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = p.classList.contains("reveal") ? "more-btn reveal" : "more-btn";
      btn.setAttribute("aria-controls", p.id);
      btn.addEventListener("click", () => {
        const open = p.classList.toggle("is-clamped") === false;
        btn.setAttribute("aria-expanded", open);
        btn.textContent = t(open ? "read_less" : "read_more");
      });
      p.after(btn);
    }
    p.classList.add("is-clamped");
    btn.setAttribute("aria-expanded", "false");
    btn.textContent = t("read_more");
    btn.hidden = !phoneMq.matches || p.scrollHeight <= p.clientHeight + 2;
  });
}
phoneMq.addEventListener("change", renderReadMore);
if (document.fonts) document.fonts.ready.then(renderReadMore);

function setupFab() {
  const fab = $("fab");
  if (!fab) return;
  const toggle = $("fabToggle");
  const setOpen = (open, { focus = false } = {}) => {
    fab.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", open);
    if (open && focus) fab.querySelector(".fab__item")?.focus();
    if (!open && focus) toggle.focus();
  };
  toggle.addEventListener("click", (e) => setOpen(!fab.classList.contains("is-open"), { focus: e.detail === 0 }));
  fab.querySelectorAll(".fab__item").forEach((a) => a.addEventListener("click", () => setOpen(false)));
  document.addEventListener("pointerdown", (e) => !fab.contains(e.target) && setOpen(false));
  addEventListener("keydown", (e) => e.key === "Escape" && fab.classList.contains("is-open") && setOpen(false, { focus: true }));
}

// Language dropdown: opens on click, arrow keys move through the list, Escape or a click outside closes it.
function setupLangMenus() {
  const boxes = document.querySelectorAll("[data-lang-box]");
  const items = (box) => [...box.querySelectorAll("[data-lang]")];
  const setOpen = (box, open, { focus = false } = {}) => {
    box.classList.toggle("is-open", open);
    const toggle = box.querySelector(".lang__toggle");
    toggle.setAttribute("aria-expanded", open);
    if (open && focus) (items(box).find((b) => b.dataset.lang === lang) || items(box)[0]).focus();
    if (!open && focus) toggle.focus();
  };
  boxes.forEach((box) => {
    const toggle = box.querySelector(".lang__toggle");
    toggle.addEventListener("click", (e) => setOpen(box, !box.classList.contains("is-open"), { focus: e.detail === 0 }));
    toggle.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setOpen(box, true, { focus: true });
      }
    });
    box.querySelector(".lang__menu").addEventListener("keydown", (e) => {
      const list = items(box);
      const i = list.indexOf(document.activeElement);
      const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (move) {
        e.preventDefault();
        list[(i + move + list.length) % list.length].focus();
      } else if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        list[e.key === "Home" ? 0 : list.length - 1].focus();
      } else if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(box, false, { focus: true });
      } else if (e.key === "Tab") setOpen(box, false);
    });
    items(box).forEach((b) => b.addEventListener("click", () => {
      setOpen(box, false, { focus: true });
      if (b.dataset.lang !== lang) applyLang(b.dataset.lang, { animate: true });
    }));
  });
  document.addEventListener("pointerdown", (e) => boxes.forEach((box) => !box.contains(e.target) && setOpen(box, false)));
  addEventListener("keydown", (e) => e.key === "Escape" && boxes.forEach((box) => box.classList.contains("is-open") && setOpen(box, false, { focus: true })));
}

// While a popup or the mobile menu is open, the page behind must not scroll.
// Blocking the input (instead of overflow: hidden) keeps the scrollbar on screen,
// so the page looks the same with and without a popup.
function scrollLockTarget() {
  return document.querySelector("dialog[open]") || (document.body.classList.contains("nav-open") ? $("nav") : null);
}

function guardScroll(e, dy) {
  const box = scrollLockTarget();
  if (!box) return;
  const canScroll = dy < 0 ? box.scrollTop > 0 : box.scrollTop + box.clientHeight < box.scrollHeight - 1;
  if (box.contains(e.target) && canScroll) return;
  if (e.cancelable) e.preventDefault();
}

const SCROLL_KEYS = { ArrowUp: -1, ArrowDown: 1, PageUp: -1, PageDown: 1, Home: -1, End: 1, " ": 1 };
let touchY = 0;
addEventListener("wheel", (e) => guardScroll(e, e.deltaY), { passive: false });
addEventListener("touchstart", (e) => (touchY = e.touches[0].clientY), { passive: true });
addEventListener("touchmove", (e) => guardScroll(e, touchY - e.touches[0].clientY), { passive: false });
addEventListener("keydown", (e) => {
  if (!(e.key in SCROLL_KEYS) || e.target.closest("input, textarea, select")) return;
  if (e.key === " " && e.target.closest("button, a")) return;
  guardScroll(e, SCROLL_KEYS[e.key]);
});

setupHeader();
applyLang(lang);
setupBooking();
setupContactForm();
setupPromo();
setupNews();
setupDoctorModal();
setupServices();
setupTeamFilter();
setupRails();
setupCopy();
loadInstagramFeed();
firstRender = false;
document.documentElement.classList.add("ready");
requestAnimationFrame(() => document.body.classList.add("is-loaded"));
