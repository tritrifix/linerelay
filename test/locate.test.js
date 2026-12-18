"use strict";

// Logique du bouton « Me localiser » : app.js est exécuté avec un DOM et un
// Leaflet factices, sans navigateur ni réseau.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SOURCE = fs.readFileSync(path.join(__dirname, "../public/app.js"), "utf8");

function element() {
  const classes = new Set();
  return {
    textContent: "",
    style: {},
    value: "",
    dataset: {},
    disabled: false,
    attributes: {},
    handlers: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c), on),
    },
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k]; },
    addEventListener(type, fn) { this.handlers[type] = fn; },
    appendChild() {},
    querySelector: () => null,
  };
}

function load({ secure = true, geolocation, prefs = {}, dark = false, small = false } = {}) {
  const stored = { ...prefs };
  const elements = new Map();
  const views = [];
  const drawn = [];
  const fetched = [];
  let button;
  let menuButton;

  const layer = (kind, args) => {
    const self = new Proxy(
      {},
      {
        get: (_, name) => {
          if (name === "then") return undefined;
          if (name === "addTo") return () => (drawn.push({ kind, args }), self);
          if (name === "clearLayers") return () => ((drawn.length = 0), self);
          if (name === "setView") return (...a) => (views.push(a), self);
          if (name === "getZoom") return () => 13;
          if (name === "on") return () => self;
          return () => self;
        },
      }
    );
    return self;
  };
  const L = new Proxy(
    {
      control: () => {
        const control = { addTo: () => control.onAdd && control.onAdd() };
        return control;
      },
      DomUtil: {
        create: (tag, className) => {
          const el = element();
          if (className === "locate-btn") button = el;
          if (className === "menu-btn") menuButton = el;
          return el;
        },
      },
      DomEvent: { disableClickPropagation() {}, on: (el, type, fn) => el.addEventListener(type, fn) },
    },
    { get: (target, name) => target[name] || ((...args) => layer(name, args)) }
  );
  L.control.zoom = () => layer("zoom", []);

  const context = {
    L,
    console,
    document: {
      getElementById: (id) => elements.get(id) || elements.set(id, element()).get(id),
      createElement: element,
      querySelector: () => null,
      documentElement: element(),
      addEventListener() {},
    },
    window: { isSecureContext: secure, addEventListener() {}, matchMedia: (q) => ({ matches: q.includes("color-scheme") ? dark : small }) },
    navigator: { geolocation },
    localStorage: {
      getItem: (k) => stored[k] ?? null,
      setItem: (k, v) => (stored[k] = v),
      removeItem: (k) => delete stored[k],
    },
    fetch: (url) => (fetched.push(url), new Promise(() => {})),
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
  };
  vm.runInNewContext(SOURCE, context);
  return {
    click: () => button.handlers.click(),
    el: (id) => context.document.getElementById(id),
    press: (id) => context.document.getElementById(id).handlers.click(),
    menuButton: () => menuButton,
    choose: (value) => context.document.getElementById("theme-" + value).handlers.change(),
    theme: () => context.document.documentElement.dataset.theme,
    stored,
    button: () => button,
    notice: () => context.document.getElementById("notice").textContent,
    views,
    drawn,
    fetched,
  };
}

function fakeGeolocation() {
  const calls = [];
  return {
    calls,
    watched: 0,
    getCurrentPosition(ok, ko, options) { calls.push({ ok, ko, options }); },
    watchPosition() { this.watched += 1; },
  };
}

const POSITION = { coords: { latitude: 47.32, longitude: 5.04, accuracy: 40 } };

test("succès : une demande, marqueur et précision, carte recentrée, rien sur le réseau", () => {
  const geo = fakeGeolocation();
  const ui = load({ geolocation: geo });
  const before = ui.fetched.length;
  ui.click();
  assert.strictEqual(geo.calls.length, 1);
  assert.strictEqual(ui.button().classList.contains("busy"), true);
  geo.calls[0].ok(POSITION);
  assert.strictEqual(ui.button().classList.contains("busy"), false);
  assert.strictEqual(ui.drawn.filter((d) => d.kind === "circle" || d.kind === "marker").length, 2);
  assert.strictEqual(JSON.stringify(ui.views.at(-1)), "[[47.32,5.04],15]");
  assert.strictEqual(ui.fetched.length, before);
  assert.strictEqual(geo.watched, 0);
});

test("un second appui pendant la recherche ne relance pas de demande", () => {
  const geo = fakeGeolocation();
  const ui = load({ geolocation: geo });
  ui.click();
  ui.click();
  assert.strictEqual(geo.calls.length, 1);
});

test("chaque erreur a son message et réactive le bouton", () => {
  for (const [code, message] of [[1, /refusée/], [2, /indisponible/], [3, /trop de temps/], [99, /indisponible/]]) {
    const geo = fakeGeolocation();
    const ui = load({ geolocation: geo });
    const before = ui.views.length;
    ui.click();
    geo.calls[0].ko({ code });
    assert.match(ui.notice(), message);
    assert.strictEqual(ui.button().classList.contains("busy"), false);
    assert.strictEqual(ui.views.length, before);
  }
});

test("page non sécurisée ou navigateur sans géolocalisation : message, aucune demande", () => {
  const geo = fakeGeolocation();
  const insecure = load({ secure: false, geolocation: geo });
  insecure.click();
  assert.match(insecure.notice(), /https/);
  assert.strictEqual(geo.calls.length, 0);

  const missing = load();
  missing.click();
  assert.match(missing.notice(), /ne permet pas/);
});

test("thème : système par défaut, puis choix clair ou sombre mémorisé", () => {
  const ui = load({ dark: true });
  assert.strictEqual(ui.theme(), "dark");
  assert.strictEqual(ui.el("theme-auto").checked, true);
  ui.choose("light");
  assert.strictEqual(ui.theme(), "light");
  assert.strictEqual(ui.stored["linerelay.theme"], "light");
  ui.choose("auto");
  assert.strictEqual(ui.theme(), "dark");
  const again = load({ prefs: { "linerelay.theme": "dark" } });
  assert.strictEqual(again.theme(), "dark");
  assert.strictEqual(again.el("theme-dark").checked, true);
  assert.strictEqual(load({ prefs: { "linerelay.theme": "inconnu" } }).theme(), "light");
});

test("menu des réglages : fermé au départ, ouvert puis refermé par son bouton", () => {
  const ui = load();
  assert.strictEqual(ui.el("menu").hidden, true);
  ui.menuButton().handlers.click();
  assert.strictEqual(ui.el("menu").hidden, false);
  assert.strictEqual(ui.menuButton().attributes["aria-expanded"], "true");
  ui.menuButton().handlers.click();
  assert.strictEqual(ui.el("menu").hidden, true);
});

test("légende : ouverte sur grand écran, fermée sur petit, choix mémorisé", () => {
  const big = load();
  assert.strictEqual(big.el("legend").classList.contains("open"), true);
  big.press("legend-toggle");
  assert.strictEqual(big.stored["linerelay.legend"], "closed");
  assert.strictEqual(load({ small: true }).el("legend").classList.contains("open"), false);
  assert.strictEqual(load({ small: true, prefs: { "linerelay.legend": "open" } }).el("legend").classList.contains("open"), true);
});

test("barre supérieure : réduction et réouverture mémorisées", () => {
  const ui = load();
  ui.press("topbar-toggle");
  assert.strictEqual(ui.el("topbar").classList.contains("collapsed"), true);
  assert.strictEqual(ui.el("topbar-toggle").attributes["aria-expanded"], "false");
  const again = load({ prefs: ui.stored });
  assert.strictEqual(again.el("topbar").classList.contains("collapsed"), true);
  again.press("topbar-toggle");
  assert.strictEqual(again.el("topbar").classList.contains("collapsed"), false);
});

test("légende : seulement ce qui est affiché sur la carte", () => {
  const shown = (ui) => ["line", "velodi", "me"].filter((k) => ui.el("legend").classList.contains("show-" + k));
  const geo = fakeGeolocation();
  const ui = load({ geolocation: geo });
  assert.deepStrictEqual(shown(ui), []);
  ui.click();
  geo.calls[0].ok(POSITION);
  assert.deepStrictEqual(shown(ui), ["me"]);
});

test("légende : chaque entrée est rattachée au bon affichage", () => {
  const html = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
  const entries = html.match(/<div data-for="[a-z]+"[\s\S]*?<\/div>/g);
  const kind = (text) => entries.find((e) => e.includes(text)).match(/data-for="([a-z]+)"/)[1];
  for (const text of ["lg-line", "lg-stop", "lg-bus", "Flèche pleine", "Flèche creuse", "Sans flèche"]) {
    assert.strictEqual(kind(text), "line", text);
  }
  assert.strictEqual(kind("lg-velodi"), "velodi");
  assert.strictEqual(kind("lg-me"), "me");
});
