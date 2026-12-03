/*
 * Progressive enhancement for the static (GitHub Pages) reading snapshot.
 *
 * The exported HTML already contains the verses, transliterations and glosses.
 * This script only:
 *  - applies the query-string view state,
 *  - loads the word panels on demand,
 *  - swaps the verse list for the pre-rendered grammar view,
 *  - keeps chapter links, corpus tabs and the chapter form in sync.
 */
(() => {
  // biome-ignore lint/suspicious/noRedundantUseStrict: classic script, not a module
  "use strict";

  const html = document.documentElement;
  if (!html.classList.contains("static-reading")) return;

  const base =
    html.dataset.base && html.dataset.base !== "/"
      ? html.dataset.base.replace(/\/+$/, "")
      : "";
  const corpus = html.dataset.corpus || "";
  const book = html.dataset.book || "";
  const chapter = html.dataset.chapter || "";
  const params = new URLSearchParams(location.search);
  const state = {
    translit: params.get("translit") === "1",
    gloss: params.get("gloss") === "1",
    grammar: params.get("grammar") === "1",
  };
  const toggleNames = ["translit", "gloss", "grammar"];

  function positiveInteger(value) {
    if (value === null) return null;
    const text = value.trim();
    if (!/^\d+$/.test(text)) return null;
    const number = Number(text);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
  }

  function lastVerseNumber() {
    let last = 0;
    for (const verse of document.querySelectorAll(".verse[id^='v']")) {
      const number = Number(verse.id.slice(1));
      if (Number.isSafeInteger(number) && number > last) last = number;
    }
    return last;
  }

  function readRange() {
    const from = positiveInteger(params.get("from"));
    const to = positiveInteger(params.get("to"));
    if (from === null && to === null) return null;

    const last = lastVerseNumber();
    if (last < 1) return null;

    let start = from ?? 1;
    let end = to ?? start;
    if (start > end) [start, end] = [end, start];
    start = Math.min(Math.max(start, 1), last);
    end = Math.min(Math.max(end, 1), last);
    if (start > end) [start, end] = [end, start];
    return { from: start, to: end };
  }

  function referenceOf(range) {
    if (!range) return null;
    return range.from === range.to
      ? String(range.from)
      : `${range.from}–${range.to}`;
  }

  function applyRange(range) {
    for (const verse of document.querySelectorAll(
      ".verse[id^='v'], .grammar-verse[id^='v']",
    )) {
      const number = Number(verse.id.slice(1));
      verse.hidden =
        range !== null && (number < range.from || number > range.to || !number);
    }
  }

  function syncRange(range) {
    for (const form of document.querySelectorAll("form.chapter-jump")) {
      const fromInput = form.querySelector('input[name="from"]');
      const toInput = form.querySelector('input[name="to"]');
      if (fromInput) fromInput.value = range ? String(range.from) : "";
      if (toInput) toInput.value = range ? String(range.to) : "";
    }

    const header = document.querySelector(".reading-header");
    if (!header) return;

    const chapterSpan = header.querySelector(".reading-title__chapter");
    const baseChapter = chapterSpan?.dataset.chapter || chapter;
    const rangeReference = referenceOf(range);
    if (chapterSpan) {
      chapterSpan.textContent = rangeReference
        ? `${baseChapter}:${rangeReference}`
        : baseChapter;
    }

    const meta = header.querySelector(".reading-header__meta");
    const total = Number(header.dataset.total) || lastVerseNumber();
    const edition = meta?.dataset.edition || "";
    if (meta) {
      meta.textContent = `${edition}${total} versículos`;
    }

    const reference = header.dataset.reference || baseChapter;
    const suffix = header.dataset.titleSuffix || "";
    document.title = range
      ? `${reference}:${rangeReference}${suffix}`
      : `${reference}${suffix}`;
  }

  function setToggle(url, key, on) {
    if (on) {
      url.searchParams.set(key, "1");
    } else {
      url.searchParams.delete(key);
    }
  }

  function toggleHref(key) {
    const url = new URL(location.href);
    setToggle(url, key, !state[key]);
    return `${url.pathname}${url.search}${url.hash}`;
  }

  function applyGrammarVisibility() {
    const slot = document.querySelector(".grammar-slot");
    const verses = document.querySelector(".verses");
    if (slot instanceof HTMLElement) slot.hidden = !state.grammar;
    if (verses instanceof HTMLElement) verses.hidden = state.grammar;
  }

  function syncChrome() {
    html.classList.toggle("show-translit", state.translit);
    html.classList.toggle("show-gloss", state.gloss);
    html.classList.toggle("show-grammar", state.grammar);

    const hint = document.querySelector(".reading-tools__hint");
    if (hint) {
      const text = state.grammar
        ? hint.dataset.hintGrammar
        : hint.dataset.hintReading;
      if (text) hint.textContent = text;
    }

    for (const control of document.querySelectorAll(
      "[data-toggle], [data-toggle-key]",
    )) {
      const key = control.dataset.toggle || control.dataset.toggleKey;
      if (!key || !(key in state)) continue;
      control.classList.toggle("tool-link--active", state[key]);
      if (control instanceof HTMLButtonElement) {
        control.setAttribute("aria-pressed", String(state[key]));
      }
      const label = state[key]
        ? control.dataset.hideLabel
        : control.dataset.showLabel;
      if (label) {
        const labelNode = control.querySelector(".tool-link__label");
        if (labelNode) {
          labelNode.textContent = label;
        } else {
          control.textContent = label;
        }
      }
      if (control instanceof HTMLAnchorElement) {
        control.setAttribute("href", toggleHref(key));
      } else if (
        control instanceof HTMLButtonElement &&
        control.dataset.bound !== "1"
      ) {
        control.dataset.bound = "1";
        control.addEventListener("click", (event) => {
          event.preventDefault();
          state[key] = !state[key];
          const url = new URL(location.href);
          setToggle(url, key, state[key]);
          history.replaceState(
            null,
            "",
            `${url.pathname}${url.search}${url.hash}`,
          );
          syncChrome();
          applyRange(readRange());
          if (key === "grammar") {
            if (state.grammar) {
              loadGrammar(readRange());
            }
            applyGrammarVisibility();
          }
        });
      }
    }
  }

  async function fetchGzip(url) {
    const response = await fetch(url, { credentials: "same-origin" });
    if (!response.ok) {
      throw new Error(`No se pudo cargar ${url} (HTTP ${response.status})`);
    }
    if (typeof DecompressionStream === "undefined" || !response.body) {
      throw new Error("Este navegador no puede descomprimir los datos.");
    }
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).text();
  }

  const dataBase = `${base}/data`;
  const dataPath = `${dataBase}/panels/${encodeURIComponent(corpus)}/${encodeURIComponent(book)}/${encodeURIComponent(chapter)}.json.gz`;
  const grammarPath = `${dataBase}/grammar/${encodeURIComponent(corpus)}/${encodeURIComponent(book)}/${encodeURIComponent(chapter)}.html.gz`;

  let panelsPromise = null;
  function loadPanels() {
    if (!panelsPromise) {
      panelsPromise = fetchGzip(dataPath).then((text) => JSON.parse(text));
    }
    return panelsPromise;
  }

  function panelFor(word) {
    return word.querySelector(":scope > .word__panel");
  }

  function ensurePanel(word) {
    const monad = word.dataset.monad;
    if (!monad) return;

    const existing = panelFor(word);
    if (existing) return;

    const panel = document.createElement("div");
    panel.className = "word__panel word__panel--loading";
    panel.id = `word-panel-${monad}`;
    panel.dataset.loading = "1";
    panel.dataset.wordPanel = monad;
    panel.lang = "es";
    panel.dir = "ltr";
    panel.tabIndex = -1;
    panel.textContent = "Cargando…";
    word.append(panel);
    word
      .querySelector(":scope > .word__trigger")
      ?.setAttribute("aria-describedby", panel.id);

    loadPanels()
      .then((map) => {
        const markup = map[monad];
        if (!markup) {
          panel.remove();
          return;
        }
        const holder = document.createElement("div");
        holder.innerHTML = markup;
        const fresh = holder.firstElementChild;
        if (fresh) {
          panel.replaceWith(fresh);
        } else {
          panel.remove();
        }
      })
      .catch((error) => {
        console.error(error);
        panel.remove();
      });
  }

  document.addEventListener(
    "pointerover",
    (event) => {
      if (!(event.target instanceof Element)) return;
      const word = event.target.closest(".word");
      if (word instanceof HTMLElement) ensurePanel(word);
    },
    { passive: true },
  );

  document.addEventListener("focusin", (event) => {
    if (!(event.target instanceof Element)) return;
    const word = event.target.closest(".word");
    if (word instanceof HTMLElement) ensurePanel(word);
  });

  let grammarPromise = null;
  function loadGrammar(range) {
    if (grammarPromise) return grammarPromise;

    const verses = document.querySelector(".verses");
    if (!verses) return Promise.resolve();

    const loader = document.createElement("p");
    loader.className = "static-loading";
    loader.textContent = "Cargando gramática…";
    verses.insertAdjacentElement("beforebegin", loader);

    grammarPromise = fetchGzip(grammarPath)
      .then((markup) => {
        loader.remove();
        const slot = document.createElement("div");
        slot.className = "grammar-slot";
        slot.innerHTML = markup;
        verses.insertAdjacentElement("beforebegin", slot);
        applyGrammarVisibility();
        applyRange(range);
      })
      .catch((error) => {
        console.error(error);
        loader.textContent = "No se pudo cargar la gramática.";
        loader.classList.add("static-loading--error");
        html.classList.remove("show-grammar");
        verses.hidden = false;
      });

    return grammarPromise;
  }

  const range = readRange();
  syncChrome();
  applyRange(range);
  syncRange(range);

  if (state.grammar) {
    loadGrammar(range);
  }
})();
