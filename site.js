"use strict";
// Downloads: put the address of a release here and its button opens by itself.
const DOWNLOADS = { windows: "https://flipperengine-license.pages.dev/download/windows", linux: "https://flipperengine-license.pages.dev/download/linux" };
for (const a of document.querySelectorAll("[data-dl]")) {
  const url = DOWNLOADS[a.dataset.dl];
  if (!url) continue;
  a.href = url;
  a.removeAttribute("aria-disabled");
  a.querySelector("small").remove();
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const moves = !calm.matches;
if (moves) document.documentElement.classList.add("moves");
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = t => 1 - (1 - clamp(t)) ** 4;

// ---- the eye: the same layers the program draws, lids over a ball whose iris moves on its own ----
const FRAMES = 30, SMALL = innerWidth * Math.min(devicePixelRatio, 2) < 1000;
const WIDTH = SMALL ? 600 : 960, HEIGHT = WIDTH / 1.5, K = WIDTH / 960, LENS = 483 * K;
const DIR = `eye/${SMALL ? "s" : "l"}/`;
const lids = [], parts = {};
const load = name => { const i = new Image(); i.src = DIR + name + ".webp"; return i.decode().then(() => i); };
const plane = () => { const c = document.createElement("canvas"); c.width = WIDTH; c.height = HEIGHT; return c.getContext("2d"); };

class Eye {
  constructor() { this.out = plane(); this.lid = plane(); this.last = ""; }
  /** open 0..1, look -1..1, pupil about 1 */
  draw(open, lookX = 0, lookY = 0, pupil = 1) {
    const state = [open.toFixed(4), lookX.toFixed(3), lookY.toFixed(3), pupil.toFixed(3)].join();
    if (state === this.last) return this.out.canvas;
    this.last = state;
    const at = clamp(open) * (FRAMES - 1), i = Math.floor(at), part = at - i, l = this.lid, g = this.out;
    // Two frames added up by their share is the exact frame in between.
    l.globalCompositeOperation = "copy"; l.globalAlpha = 1 - part; l.drawImage(lids[i], 0, 0, WIDTH, HEIGHT);
    if (part > 0) { l.globalCompositeOperation = "lighter"; l.globalAlpha = part; l.drawImage(lids[i + 1], 0, 0, WIDTH, HEIGHT); }
    g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, WIDTH, HEIGHT);
    if (at > .375) {
      const x = WIDTH / 2 + lookX * 46 * K, y = 326 * K + lookY * 26 * K, p = LENS * pupil;
      g.drawImage(parts.ball, 0, 0, WIDTH, HEIGHT);
      g.globalCompositeOperation = "source-atop";
      g.drawImage(parts.iris, x - LENS / 2, y - LENS / 2, LENS, LENS);
      g.drawImage(parts.pupil, x - p / 2, y - p / 2, p, p);
      g.drawImage(parts.gloss, lookX * 14 * K, lookY * 8 * K, WIDTH, HEIGHT);
      g.globalCompositeOperation = "source-over";
    }
    g.drawImage(l.canvas, 0, 0);
    return g.canvas;
  }
}

/** Lids on a spring, a gaze that follows, and blinks. */
class Motion {
  constructor() { Object.assign(this, { open: 0, speed: 0, x: 0, y: 0, pupil: 1, wide: 0, blink: 1, next: 4, time: 0, wander: [0, 0], turn: 0 }); }
  step(dt, target, look, focus = 1, stiff = 90) {
    this.time += dt;
    const damp = stiff > 300 ? 34 : 2 * Math.sqrt(stiff);
    for (let left = dt; left > 0; left -= .004) {
      const s = Math.min(left, .004);
      this.speed += ((target - this.open) * stiff - this.speed * damp) * s; this.open += this.speed * s;
      this.wide += ((focus + .025 * Math.sin(this.time * 1.1) - this.pupil) * 70 - this.wide * 9) * s; this.pupil += this.wide * s;
    }
    this.blink = 1;
    if (target > .3 && stiff < 300 && this.time > this.next) {
      this.blink = Math.abs((this.time - this.next) / .1 - 1);
      if (this.time > this.next + .2) { this.blink = 1; this.next = this.time + 2.5 + Math.random() * 4.5; }
    }
    if (!look) {
      // Nobody moves the mouse: it looks around by itself.
      if (this.time > this.turn) { this.turn = this.time + 1.2 + Math.random() * 2.6; this.wander = Math.random() < .35 ? [0, 0] : [(Math.random() - .5) * 1.5, (Math.random() - .5) * .8]; }
      look = this.wander;
    }
    const f = 1 - Math.exp(-dt * (stiff > 300 ? 40 : 8));
    this.x += (clamp(look[0], -1, 1) - this.x) * f; this.y += (clamp(look[1], -1, 1) - this.y) * f;
  }
  paint(eye) { return eye.draw(this.open * this.blink, this.x, this.y, clamp(this.pupil, .6, 1.4)); }
}

const mouse = { x: 0, y: 0, at: -1e9 };
addEventListener("pointermove", e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.at = performance.now(); }, { passive: true });
const gaze = (cx, cy) => performance.now() - mouse.at < 5000 ? [(mouse.x - cx) / Math.min(innerWidth * .42, 520), (mouse.y - cy) / 300] : null;

/** Runs draw(dt) only while the element is on the screen; once, when the visitor wants no motion. */
function whileSeen(el, draw) {
  let on = false, last = 0;
  const tick = now => { if (!on) return; const dt = Math.min(.05, (now - last) / 1000); last = now; draw(dt); requestAnimationFrame(tick); };
  if (calm.matches) { draw(0); addEventListener("resize", () => draw(0)); return; }
  new IntersectionObserver(([e]) => { if (e.isIntersecting === on) return; on = e.isIntersecting; if (on) { last = performance.now(); requestAnimationFrame(tick); } }).observe(el);
}
function fit(canvas, ctx) {
  const d = Math.min(devicePixelRatio, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
  ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h);
  return [w, h];
}

// ---- the room: stars, rays of the iris, the ring and the lights that run on it ----
const room = document.getElementById("room"), rg = room.getContext("2d"), seat = document.getElementById("eye");
const stars = Array.from({ length: 150 }, () => [Math.random(), Math.random(), Math.random() ** 3, Math.random() * 6.28]);
const halo = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) { const f = i / 10; r.addColorStop(f, `rgba(255,255,255,${clamp((Math.exp(-f * f * 3.2) - .0408) / .9592)})`); } g.fillStyle = r; g.fillRect(0, 0, 128, 128); return c; })();
const rays = (() => {
  const c = document.createElement("canvas"), R = 700; c.width = c.height = R * 2;
  const g = c.getContext("2d"); g.translate(R, R);
  for (let i = 0; i < 420; i++) {
    const a = i / 420 * 6.283 + Math.random() * .02, from = R * (.3 + Math.random() * .12), to = R * (.5 + Math.random() ** 2 * .5), s = Math.random();
    const l = g.createLinearGradient(Math.cos(a) * from, Math.sin(a) * from, Math.cos(a) * to, Math.sin(a) * to);
    l.addColorStop(0, "rgba(255,255,255,0)"); l.addColorStop(.25, `rgba(255,255,255,${.05 + .2 * s * s})`); l.addColorStop(1, "rgba(255,255,255,0)");
    g.strokeStyle = l; g.lineWidth = .6 + 1.6 * s * s; g.beginPath(); g.moveTo(Math.cos(a) * from, Math.sin(a) * from); g.lineTo(Math.cos(a + .03) * to, Math.sin(a + .03) * to); g.stroke();
  }
  return c;
})();
const glow = (g, x, y, size, alpha) => { if (alpha > .004) { g.globalAlpha = clamp(alpha); g.drawImage(halo, x - size / 2, y - size / 2, size, size); g.globalAlpha = 1; } };

const hero = new Eye(), motion = new Motion();
let ready = false, rush = 0, age = 0, awake = 0, along = 0, pace = .35, shine = 0, alert = false, fright = 0, darts = [0, 0], dartAt = 0;

function ring(g, front, cx, cy, size, open) {
  const wide = size * .597, tall = size * .171, X = a => cx + Math.sin(a) * wide, Y = a => cy + size * .009 + Math.cos(a) * tall - Math.sin(a) * wide * .15;
  for (let i = 0; i < 48; i++) {
    const from = (front ? -.5 : .5) * Math.PI + Math.PI * i / 48, to = from + Math.PI / 48, mid = (from + to) / 2;
    const back = Math.abs(Math.atan2(Math.sin(mid), Math.cos(mid))) / Math.PI, there = clamp((open * 1.15 - back) * 8), near = (Math.cos(mid) + 1) / 2;
    g.lineWidth = .9 + .8 * near; g.strokeStyle = `rgba(246,246,247,${(.1 + (.42 + .38 * shine) * near * near) * there})`;
    g.beginPath(); g.moveTo(X(from), Y(from)); g.lineTo(X(to), Y(to)); g.stroke();
  }
  for (let n = 0; n < 3; n++) {
    const head = -along + n * Math.PI * 2 / 3, tail = .16 + pace * .14;
    for (let i = 21; i >= 0; i--) {
      const a = head + tail * i / 21, deep = Math.cos(a);
      if (deep >= 0 !== front) continue;
      const near = (deep + 1) / 2, fade = (1 - i / 22) ** 2 * (.35 + .65 * near) * open, dot = (1.7 + 2.2 * near) * (1 - .6 * i / 21);
      g.strokeStyle = g.fillStyle = `rgba(246,246,247,${fade})`;
      if (!i) { glow(g, X(a), Y(a), dot * 16, (.4 + .45 * shine) * fade); g.beginPath(); g.arc(X(a), Y(a), dot / 2, 0, 7); g.fill(); }
      else { const b = a - tail / 21; g.lineWidth = dot * .8; g.beginPath(); g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); g.stroke(); }
    }
  }
}

function paintRoom(dt) {
  const still = calm.matches, [w, h] = fit(room, rg), at = seat.getBoundingClientRect(), top = room.getBoundingClientRect().top;
  const cx = at.left + at.width / 2, cy = at.top - top + at.height * .51, size = at.width;
  age += dt; if (ready) awake += dt;
  const gone = clamp(-top / (h * .62)), opened = still ? 1 : easeOut((age - .15) / 1.3);
  if (still) { if (ready) { motion.open = .62; } }
  else {
    fright = Math.max(0, fright - dt);
    if (fright && age > dartAt) { dartAt = age + .09 + Math.random() * .2; darts = [(Math.random() - .5) * 1.7, (Math.random() - .5) * .8]; }
    // Shut until its pictures are here, then it wakes. It shuts again as the page leaves it.
    const target = awake < .5 ? .01 : fright ? 1 : (alert ? .86 : .62) * (1 - gone) + .01;
    motion.step(dt, target, fright ? darts : gaze(cx, cy + top), alert || fright ? .8 : 1, fright ? 900 : awake < 1.6 ? 60 : 90);
    pace += ((fright ? 7.5 : alert ? 2.2 : .35) - pace) * (1 - Math.exp(-dt * 2.6)); shine += ((alert || fright ? 1 : 0) - shine) * (1 - Math.exp(-dt * 5)); along += (pace + Math.abs(rush) * 1.6) * dt;
    room.parentElement.style.setProperty("--sheen", (motion.y * 7 + motion.x * 4).toFixed(1) + "%");
  }
  const lit = clamp(motion.open * motion.blink / .62, 0, 1.4);
  glow(rg, cx, cy, size * 2.1, .045 + .03 * lit);
  rg.save(); rg.translate(cx, cy); rg.rotate(along * .05); rg.globalAlpha = clamp(.16 + .5 * lit + .3 * shine) * opened * .62; const r = size * (.98 + .05 * lit + .05 * shine); rg.drawImage(rays, -r, -r, r * 2, r * 2); rg.restore();
  for (const [sx, sy, big, off] of stars) {
    const near = .25 + .75 * big; let x = sx - (motion.x * .012 + along * .006) * near, y = sy - motion.y * .012 * near + gone * .12 * near; x -= Math.floor(x); y -= Math.floor(y);
    const s = 1 + 1.8 * big; rg.fillStyle = `rgba(246,246,247,${(.16 + .6 * big) * (.7 + .3 * Math.sin(age * (.6 + big) + off))})`; rg.beginPath(); rg.arc(x * w, y * h, s / 2, 0, 7); rg.fill();
  }
  ring(rg, false, cx, cy, size, opened);
  if (ready) {
    const shake = fright ? 5 * Math.exp(-(1.5 - fright) * 5) + .6 : 0;
    rg.globalAlpha = still ? 1 : clamp(awake / .5);
    rg.drawImage(motion.paint(hero), cx - size / 2 + shake * Math.sin(age * 83), cy - size * .34 + shake * Math.cos(age * 71), size, size / 1.5); rg.globalAlpha = 1;
  }
  ring(rg, true, cx, cy, size, opened);
}
whileSeen(room, paintRoom);
document.getElementById("download").addEventListener("pointerover", () => alert = true);
document.getElementById("download").addEventListener("pointerout", () => alert = false);
seat.addEventListener("click", () => { fright = 1.5; });

// ---- pictures of the eye, nearest first: it can wake while the rest is on its way ----
Promise.all([...Array.from({ length: FRAMES }, (_, i) => load("lids-" + String(i).padStart(2, "0")).then(p => lids[i] = p)), ...["ball", "iris", "pupil", "gloss"].map(n => load(n).then(p => parts[n] = p))]).then(() => {
  ready = true;
  if (calm.matches) paintRoom(0);
  const one = new Eye();
  for (const c of document.querySelectorAll(".steps canvas")) {
    const g = c.getContext("2d"), want = +c.dataset.open, m = new Motion(); c.width = WIDTH; c.height = HEIGHT;
    m.next = 2 + Math.random() * 4;
    whileSeen(c, dt => {
      if (calm.matches) m.open = want; else { const b = c.getBoundingClientRect(); m.step(dt, want * clamp((innerHeight * .92 - b.top - b.height / 2) / (innerHeight * .38)) + .008, gaze(b.left + b.width / 2, b.top + b.height / 2)); }
      g.globalCompositeOperation = "copy"; g.drawImage(m.paint(one), 0, 0);
    });
  }
  const bed = document.getElementById("sleeper"), bg = bed.getContext("2d"), dream = new Eye(), m = new Motion(); let up = false, until = 0;
  bed.width = WIDTH; bed.height = HEIGHT;
  bed.addEventListener("pointerenter", () => up = true); bed.addEventListener("pointerleave", () => up = false); bed.addEventListener("click", () => until = m.time + 3);
  whileSeen(bed, dt => {
    const b = bed.getBoundingClientRect(); if (!calm.matches) m.step(dt, up || m.time < until ? .6 : .012 + .012 * Math.sin(m.time * 1.5), gaze(b.left + b.width / 2, b.top + b.height / 2));
    bg.globalCompositeOperation = "copy"; bg.drawImage(m.paint(dream), 0, 0);
  });
}).catch(e => console.error("The pictures of the eye did not load", e));

// ---- the looks of the menu ----
const menu = document.getElementById("menu"), stage = document.getElementById("stage"), tabs = [...menu.querySelectorAll("[role=tab]")];
async function pick(tab, focus) {
  if (tab.getAttribute("aria-selected") === "true") { if (focus) tab.focus(); return; }
  const next = stage.querySelector(`[data-look=${tab.dataset.look}]`), at = stage.getBoundingClientRect(), x = at.left + at.width * .5, y = at.top + at.height * .405;
  if (calm.matches || !document.startViewTransition || y < 0 || y > innerHeight) return dress(tab, focus);
  next.loading = "eager"; await next.decode().catch(() => {});
  // The new look opens out of the pupil and takes the whole page with it.
  menu.classList.add("swap");
  const t = document.startViewTransition(() => dress(tab, focus)), far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${at.width * .046}px at ${x}px ${y}px)`, `circle(${at.width * .04}px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`], offset: [0, .2, .3, 1], easing: ["ease-out", "ease-in-out", "cubic-bezier(.6,0,.2,1)"] }, { duration: 950, pseudoElement: "::view-transition-new(root)" })).catch(() => {});
  t.finished.finally(() => menu.classList.remove("swap"));
}
function dress(tab, focus) {
  menu.dataset.look = tab.dataset.look; stage.setAttribute("aria-labelledby", tab.id);
  for (const t of tabs) { const on = t === tab; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; }
  for (const i of stage.children) { const on = i.dataset.look === tab.dataset.look; i.classList.toggle("on", on); i.setAttribute("aria-hidden", !on); if (on) i.loading = "eager"; }
  if (focus) tab.focus();
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => pick(t));
  t.addEventListener("keydown", e => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); pick(tabs[(i + by + tabs.length) % tabs.length], true); } });
});

// ---- snow ----
const snow = document.getElementById("snow"), sg = snow.getContext("2d"), flakes = Array.from({ length: 130 }, () => [Math.random(), Math.random(), .3 + Math.random() ** 2, Math.random() * 6.28]);
let wind = 0;
whileSeen(snow, dt => {
  const [w, h] = fit(snow, sg); wind += dt;
  for (const f of flakes) {
    f[1] += dt * (.055 - rush * .11) * (.4 + f[2]); if (f[1] > 1.02) { f[1] = -.02; f[0] = Math.random(); } else if (f[1] < -.04) { f[1] = 1.02; f[0] = Math.random(); }
    sg.fillStyle = `rgba(255,255,255,${.75 * clamp(f[2], .2, .9) * clamp(Math.min(f[1] * 5, (1 - f[1]) * 5))})`; sg.beginPath(); sg.arc((f[0] + Math.sin(wind * .5 + f[3]) * .012) * w, f[1] * h, .8 + 1.9 * f[2], 0, 7); sg.fill();
  }
});

// ---- from one place to another: the eye shuts over the page and opens somewhere else ----
const lidsOver = document.createElement("canvas"); lidsOver.id = "lids"; lidsOver.setAttribute("aria-hidden", "true"); document.body.append(lidsOver);
const cover = lidsOver.getContext("2d");
function paintLids(open) {
  const [w, h] = fit(lidsOver, cover), mid = h * .5, sag = Math.min(h * .1, w * .09) * (1 - open);
  const edge = (side, by) => { cover.beginPath(); for (let i = 0; i <= 60; i++) { const u = i / 30 - 1, y = mid + sag * (1 - u * u) + side * (h * .78 * open * (1.16 - .46 * u * u) + by); i ? cover.lineTo(i / 60 * w, y) : cover.moveTo(0, y); } };
  for (const side of [-1, 1]) {
    edge(side, 0); cover.lineTo(w, side < 0 ? -h : h * 2); cover.lineTo(0, side < 0 ? -h : h * 2); cover.closePath(); cover.fillStyle = "#050506"; cover.fill();
    // folds of chrome that follow the rim
    for (const [by, wide, light] of [[74, 46, .1], [44, 22, .26], [23, 9, .65], [9, 13, .24], [1.5, 3, 1]]) {
      const shine = cover.createLinearGradient(0, 0, w, 0), c = (at, v) => shine.addColorStop(at, `rgba(246,246,248,${v * light})`);
      c(0, 0); c(.16, .25); c(.36, side < 0 ? 1 : .5); c(.52, .3); c(.7, side < 0 ? .85 : 1); c(.88, .2); c(1, 0);
      edge(side, by); cover.strokeStyle = shine; cover.lineWidth = wide; cover.stroke();
    }
  }
}
let blinking = false;
function blink(go) {
  if (calm.matches) return go();
  if (blinking) return; blinking = true; lidsOver.style.display = "block";
  let start, gone = false; const SHUT = 270, HOLD = 70, OPEN = 560;
  const tick = now => {
    start ??= now; const t = now - start;
    if (t < SHUT) paintLids(1 - (t / SHUT) ** 2.2);
    else {
      if (!gone) { paintLids(0); gone = true; go(); start = now - SHUT; }
      else if (t > SHUT + HOLD) { const p = (t - SHUT - HOLD) / OPEN; if (p >= 1) { lidsOver.style.display = "none"; blinking = false; return; } paintLids(p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2); }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="#"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const to = document.getElementById(a.hash.slice(1)); if (!to) return;
  e.preventDefault();
  blink(() => { history.pushState(null, "", a.hash); to.scrollIntoView({ behavior: "instant", block: "start" }); to.tabIndex = -1; to.focus({ preventScroll: true }); });
});

// ---- the two 3D scenes: fetched shortly before they are seen ----
const NAMES = ["Crystals, anchors and totems", "Small helpers that work on their own", "See the players others miss", "Light, crystals and everything that shines", "The menu, its looks and your friends", "Aim and timing for close fights", "What the world does when someone falls", "Modules you marked with the middle button"];
const soon = (el, start) => new IntersectionObserver((seen, o) => { if (seen.some(e => e.isIntersecting)) { o.disconnect(); start().catch(e => { el.closest("section").classList.add("flat"); console.error("The 3D model did not start", e); }); } }, { rootMargin: "700px" }).observe(el);
const guiStage = document.getElementById("gui-stage"), partTabs = [...document.querySelectorAll(".parts button")];
let model = null, wanted = 0;
function mark(i) {
  wanted = i; partTabs.forEach((t, n) => { t.setAttribute("aria-selected", n === i); t.tabIndex = n === i ? 0 : -1; });
  document.getElementById("gui-line").textContent = NAMES[i]; guiStage.setAttribute("aria-labelledby", "part-" + i);
}
partTabs.forEach((t, i) => {
  t.addEventListener("click", () => { mark(i); model?.show(i); });
  t.addEventListener("keydown", e => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); const n = partTabs[(i + by + 8) % 8]; n.focus(); n.click(); } });
});
const pictures = new Promise(done => { const look = () => ready ? done() : setTimeout(look, 60); look(); });
soon(guiStage, async () => {
  const [{ gui }] = await Promise.all([import("./depth.js"), pictures]), canvas = guiStage.querySelector("canvas");
  model = await gui(canvas, { eye: new Eye(), motion: new Motion(), gaze, onSection: mark, calm: () => calm.matches });
  guiStage.classList.add("ready"); if (wanted) model.show(wanted); whileSeen(canvas, model.draw);
});
const cast = document.querySelector(".cast canvas");
soon(cast, async () => {
  const { makers } = await import("./depth.js"), scene = await makers(cast, ["skins/qwestal.png", "skins/cefoure.png"], { mouse, calm: () => calm.matches });
  whileSeen(cast, scene.draw);
});

const nav = document.querySelector("nav"), links = [...nav.querySelectorAll(".links a")], places = links.map(a => document.getElementById(a.hash.slice(1)));
const spot = document.createElement("i"); spot.className = "spot"; document.body.append(spot);
function over() {
  nav.style.setProperty("--read", clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)));
  nav.classList.toggle("over", scrollY > innerHeight * .75);
  let here = -1; places.forEach((p, i) => { if (p.getBoundingClientRect().top < innerHeight * .45) here = i; });
  links.forEach((a, i) => i === here ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
  const b = links[here]?.getBoundingClientRect(); spot.style.opacity = b?.width ? 1 : 0; if (b?.width) spot.style.transform = `translateX(${b.left + b.width / 2}px)`;
}

// ---- everything opens the way the eye does, while it comes up the page ----
const openers = moves ? [...document.querySelectorAll(".head, #makers .wrap, .trio figure, .looks, .parts, .steps li, .log article, .cast, footer")] : [];
const opened = new IntersectionObserver(seen => { for (const e of seen) if (e.isIntersecting) { e.target.classList.add("seen"); opened.unobserve(e.target); } }, { rootMargin: "0px 0px -14% 0px", threshold: .05 });
for (const el of openers) { el.classList.add("shut"); opened.observe(el); }
document.querySelectorAll(".parts button, .looks button, .log li").forEach(el => el.style.setProperty("--i", [...el.parentElement.children].indexOf(el)));
// These follow the scroll itself, forward and back.
const follow = moves ? [[guiStage, .98, .5], [stage, .98, .5], [document.querySelector(".dusk"), 1, 1.6], [document.getElementById("christmas"), 1, 1.6]] : [];
let asked = false, wasAt = scrollY, wasWhen = 0;
function scrolled(now) {
  asked = false; over();
  const tops = follow.map(([el]) => el.getBoundingClientRect().top);
  follow.forEach(([el, from, way], i) => { const p = clamp((innerHeight * from - tops[i]) / (innerHeight * way)); el.style.setProperty("--p", p.toFixed(4)); el.classList.toggle("whole", p === 1); });
  const dt = Math.max(8, now - wasWhen); if (dt < 200) rush += (clamp((scrollY - wasAt) / dt / 2.2, -2.5, 2.5) - rush) * .35; wasAt = scrollY; wasWhen = now;
}
const ask = () => { if (!asked) { asked = true; requestAnimationFrame(scrolled); } };
addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask); addEventListener("load", ask); scrolled(0);
if (moves) setInterval(() => { if (Math.abs(rush) > .002 && performance.now() - wasWhen > 40) rush *= .8; }, 40);

// ---- every press: the button gives way, and an iris bursts open under the finger ----
const PRESS = "a, button";
function burst(x, y, el) {
  const i = document.createElement("i"), b = el.getBoundingClientRect(), light = el.matches(".metal, .parts [aria-selected=true]");
  i.className = "burst"; i.setAttribute("aria-hidden", "true"); i.style.cssText = `left:${x}px;top:${y}px;color:${getComputedStyle(el.closest("section") || document.body).color};--size:${clamp(b.width * 1.3, 130, 260)}px`;
  document.body.append(i); i.onanimationend = e => { if (e.target === i) i.remove(); };
  // and a wave of light runs through the button itself
  const wave = document.createElement("span"); wave.className = "wave"; wave.setAttribute("aria-hidden", "true"); wave.style.cssText = `--x:${x - b.left}px;--y:${y - b.top}px;color:${light ? "#0e0e10" : "currentColor"}`;
  if (el.matches(".metal, .glass, .parts button")) { el.append(wave); wave.onanimationend = () => wave.remove(); }
}
if (moves) {
  let held = null;
  const let_go = () => { if (!held) return; const el = held; held = null; el.animate([{ scale: .93 }, { scale: 1.045, offset: .38 }, { scale: .988, offset: .68 }, { scale: 1 }], { duration: 520, easing: "ease-out" }); el.classList.remove("held"); };
  addEventListener("pointerdown", e => { const el = e.button === 0 && e.target.closest?.(PRESS); if (!el) return; let_go(); held = el; el.classList.add("held"); burst(e.clientX, e.clientY, el); }, { passive: true });
  for (const end of ["pointerup", "pointercancel", "blur"]) addEventListener(end, let_go);
  // From the keyboard there is no finger: it opens in the middle.
  addEventListener("click", e => { const el = e.detail === 0 && e.target.closest?.(PRESS); if (!el) return; const b = el.getBoundingClientRect(); held = el; burst(b.left + b.width / 2, b.top + b.height / 2, el); let_go(); }, true);
}
for (const a of document.querySelectorAll("[data-dl]")) a.addEventListener("click", () => {
  if (!a.href || a.classList.contains("sent")) return;
  const label = a.firstChild, name = label.data; a.style.minWidth = a.offsetWidth + "px"; a.classList.add("sent"); label.data = "Starting"; if (moves) fright = 1.1;
  setTimeout(() => { label.data = name; a.classList.remove("sent"); a.style.minWidth = ""; }, 2600);
});
