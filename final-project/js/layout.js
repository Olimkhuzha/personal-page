// Shared parts of every page: notice line, header, mobile action bar and footer.
// Written once here so all pages stay the same; main.js fills in the texts.
(() => {
  const page = document.body.dataset.page || "home";
  const NAV = [
    ["services", "services.html", "nav_services", "pulse"],
    ["doctors", "doctors.html", "nav_team", "users"],
    ["international", "international.html", "nav_international", "globe"],
    ["organisations", "organisations.html", "nav_organisations", "building"],
    ["about", "about.html", "nav_about", "handheart"],
    ["contact", "contact.html", "nav_contact", "pin"],
  ];
  // the icon is shown only in the full-screen phone menu
  const navIcon = (name) => `<span class="nav__icon" aria-hidden="true"><svg class="icon"><use href="#i-${name}"/></svg></span>`;
  const current = (id) => (id === page ? ' aria-current="page"' : "");
  const ARROW = `<svg class="nav__arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
  const navLinks = NAV.map(([id, href, key, ic]) => `<a href="${href}" data-nav="${id}"${current(id)}>${navIcon(ic)}<span data-i18n="${key}"></span>${ARROW}</a>`).join("");
  // language: a dropdown that shows the current flag and code; the list has the full native names
  const LANGS = [["ru", "ru", "Русский"], ["ky", "kg", "Кыргызча"], ["en", "en", "English"]];
  const langMenu = (id) => `
      <div class="lang" data-lang-box translate="no">
        <button type="button" class="lang__toggle" aria-haspopup="true" aria-expanded="false" aria-controls="${id}">
          <span class="flag"><img class="lang__flag" src="img/flags/ru.svg" alt="" width="21" height="15"></span>
          <span class="lang__code">RU</span>
          <svg class="lang__chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>
        </button>
        <ul class="lang__menu" id="${id}" role="menu">
          ${LANGS.map(([l, flag, name]) => `<li role="none"><button type="button" role="menuitemradio" aria-checked="false" data-lang="${l}" lang="${l}"><span class="flag"><img src="img/flags/${flag}.svg" alt="" width="21" height="15"></span>${name}<svg class="lang__check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button></li>`).join("")}
        </ul>
      </div>`;

  const header = `
  <a class="skip" href="#main" data-i18n="skip"></a>
  <div class="notice" id="promo" hidden>
    <div class="container notice__bar">
      <p><span id="promoText"></span> <a id="promoCta" href="services.html#lab"></a></p>
      <button type="button" class="notice__close" id="promoClose" data-i18n-attr="aria-label:promo_close">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
    </div>
  </div>
  <div class="topbar">
    <div class="container topbar__bar">
      <a href="tel:+996770231813" class="topbar__item js-tel"><svg class="icon" aria-hidden="true"><use href="#i-phone"/></svg><span class="js-phone-text"></span></a>
      <span class="topbar__item"><svg class="icon" aria-hidden="true"><use href="#i-clock"/></svg><span data-i18n="info_hours_v"></span></span>
      <a href="contact.html" class="topbar__item topbar__address"><svg class="icon" aria-hidden="true"><use href="#i-pin"/></svg><span data-i18n="info_address_v"></span></a>
      <a class="topbar__item topbar__ig" href="https://www.instagram.com/mercymed.kg/" target="_blank" rel="noopener"><svg class="icon" aria-hidden="true"><use href="#i-instagram"/></svg>@mercymed.kg</a>
      ${langMenu("langMenuTop")}
    </div>
  </div>
  <header class="header">
    <div class="container header__bar">
      <a href="index.html" class="logo"${current("home")}>
        <img class="logo__mark" src="img/logo.svg" alt="" width="40" height="40">
        <span class="logo__text">
          <img class="wordmark" src="img/wordmark.svg" alt="MercyMed" width="121" height="22">
          <span class="logo__sub" data-i18n="logo_sub"></span>
        </span>
      </a>
      <nav class="nav" id="nav" aria-label="Main">
        <div class="nav__links">
          <a href="index.html" class="nav__home"${current("home")}>${navIcon("home")}<span data-i18n="nav_home"></span>${ARROW}</a>
          ${navLinks}
          <a href="booking.html" class="nav__booktile"${current("booking")}>${navIcon("calendar")}<span data-i18n="cta_book"></span>${ARROW}</a>
        </div>
        <div class="nav__extra">
          <div class="nav__quick">
            <a href="tel:+996770231813" class="btn btn--secondary js-tel"><svg class="icon icon--btn" aria-hidden="true"><use href="#i-phone"/></svg><span data-i18n="cta_call"></span></a>
            <a href="#" class="btn btn--secondary js-wa" data-wa="wa_question"><svg class="icon icon--btn" aria-hidden="true"><use href="#i-message"/></svg><span data-i18n="bar_wa"></span></a>
          </div>
          <a class="nav__info" href="contact.html">
            <svg class="icon" aria-hidden="true"><use href="#i-pin"/></svg>
            <span><span data-i18n="info_address_v"></span><small data-i18n="info_hours_v"></small></span>
          </a>
        </div>
      </nav>
      <div class="header__end">
        ${langMenu("langMenu")}
        <a href="booking.html" class="btn btn--primary btn--sm header__cta" data-i18n="cta_book"></a>
        <button type="button" class="burger" id="burger" aria-controls="nav" aria-expanded="false" data-i18n-attr="aria-label:menu_open"><span></span></button>
      </div>
    </div>
  </header>`;

  // floating contact button (bottom right, every page): opens Book / WhatsApp / Call / Instagram
  const fabItem = (attrs, extra, kind, icon, label) => `<li><a ${attrs} class="fab__item ${extra}"><span class="fab__label">${label}</span><span class="fab__icon fab__icon--${kind}"><svg class="icon" aria-hidden="true"><use href="#i-${icon}"/></svg></span></a></li>`;
  const bar = `
  <div class="fab" id="fab">
    <ul class="fab__menu" id="fabMenu" aria-labelledby="fabToggle">
      ${fabItem('href="https://ig.me/m/mercymed.kg" target="_blank" rel="noopener"', "", "ig", "instagram", '<span data-i18n="fab_ig"></span>')}
      ${fabItem('href="tel:+996770231813"', "js-tel", "call", "phone", '<span data-i18n="cta_call"></span>')}
      ${fabItem('href="#" data-wa="wa_question"', "js-wa", "wa", "message", "WhatsApp")}
      ${page === "booking" ? "" : fabItem('href="booking.html"', "", "book", "calendar", '<span data-i18n="cta_book"></span>')}
    </ul>
    <button type="button" class="fab__toggle" id="fabToggle" aria-expanded="false" aria-controls="fabMenu" data-i18n-attr="aria-label:fab_open">
      <svg class="fab__chat" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.9-.9L3 20.5l1.5-4.6A8.2 8.2 0 0 1 3 11.5 8.6 8.6 0 0 1 12 3a8.6 8.6 0 0 1 9 8.5z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/></svg>
      <svg class="fab__x" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </button>
  </div>`;

  const footer = `
  <footer class="footer">
    <div class="container">
      <div class="footer__grid">
        <div class="footer__brand">
          <a href="index.html" class="logo">
            <img class="logo__mark" src="img/logo.svg" alt="" width="36" height="36">
            <span class="logo__text"><img class="wordmark" src="img/wordmark.svg" alt="MercyMed" width="99" height="18"><span class="logo__sub" data-i18n="logo_sub"></span></span>
          </a>
          <p data-i18n="footer_text"></p>
        </div>
        <nav class="footer__col" aria-label="Footer">
          <h3 data-i18n="footer_pages"></h3>
          ${NAV.map(([, href, key]) => `<a href="${href}" data-i18n="${key}"></a>`).join("")}
          <a href="booking.html" data-i18n="booking_title"></a>
        </nav>
        <div class="footer__col footer__col--contacts">
          <h3 data-i18n="footer_contacts"></h3>
          <a href="tel:+996770231813" class="js-phone"></a>
          <a href="mailto:medicalcenter@mercymed.kg" class="js-email"></a>
          <span data-i18n="info_address_v"></span>
          <span data-i18n="info_hours_v"></span>
        </div>
        <div class="footer__col">
          <h3 data-i18n="footer_social"></h3>
          <a href="https://www.instagram.com/mercymed.kg/" target="_blank" rel="noopener">Instagram</a>
          <a href="https://2gis.kg/bishkek/firm/70000001080819179" target="_blank" rel="noopener">2ГИС</a>
          <a href="https://odoctor.kg/clinics/bishkek/mercymed" target="_blank" rel="noopener">odoctor.kg</a>
        </div>
      </div>
      <div class="footer__bottom">
        <p>© <span id="year"></span> MercyMed. <span data-i18n="footer_rights"></span></p>
      </div>
    </div>
  </footer>`;

  // doctor profile: opens from any doctor card on any page
  const doctorModal = `
  <dialog class="promo doc-modal" id="doctorModal" aria-labelledby="doctorModalName">
    <button type="button" class="promo__close" data-close data-i18n-attr="aria-label:promo_close">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </button>
    <div class="promo__media doc-modal__media" id="doctorModalMedia"></div>
    <div class="promo__body doc-modal__body">
      <p class="doc-modal__role" id="doctorModalRole"></p>
      <h2 id="doctorModalName" tabindex="-1" autofocus></h2>
      <ul class="doc-modal__facts" id="doctorModalFacts"></ul>
      <p class="doc-modal__bio" id="doctorModalBio"></p>
      <div class="doc-modal__svc" id="doctorModalSvc"></div>
      <div class="doc-modal__actions">
        <a class="btn btn--primary" id="doctorModalBook" href="booking.html"></a>
        <a class="btn btn--secondary" id="doctorModalAsk" href="#" target="_blank" rel="noopener"><svg class="icon icon--btn" aria-hidden="true"><use href="#i-message"/></svg><span class="lbl-full" data-i18n="doc_ask"></span><span class="lbl-short">WhatsApp</span></a>
        <a class="btn btn--secondary js-tel" href="tel:+996770231813"><svg class="icon icon--btn" aria-hidden="true"><use href="#i-phone"/></svg><span data-i18n="cta_call"></span></a>
      </div>
    </div>
  </dialog>`;

  document.body.insertAdjacentHTML("afterbegin", header);
  document.querySelector("main").insertAdjacentHTML("afterend", footer + bar + doctorModal);
})();
