const TEXT = {
  hello: "Hello. I will show you how to play.",
  bots: "You need at least two opponents. Add two bots.", goal: "Everyone gets a pile of cards. Get rid of yours first to win.",
  say: "Players take turns to count up the hours and lay a card. Type 1 and press Enter to say 01:00 and lay your card.", sayt: "Players take turns to count up the hours and lay a card. Tap 1, then the purple key, to say 01:00 and lay your card.",
  hit: "Bot #2 said 03:00, and its card shows 03:00: everyone hits the stop card! Press S.", hitt: "Bot #2 said 03:00, and its card shows 03:00: everyone hits the stop card! Tap Hit.",
  report: "Bot #2 said 12:00, but it should have been 10:00. Press E to report the mistake!", reportt: "Bot #2 said 12:00, but it should have been 10:00. Tap Error to report the mistake!",
  read: "Put the new card in the reader, and the screen shows what the rule does.", readm: "Open the new rule to see what it does.",
  shred: "Uh oh, this rule looks a bit difficult. Let's get rid of it in the shredder.", shredm: "Uh oh, this rule looks a bit difficult. Let's get rid of it.",
  random: "Much better. This adds a random rule instead.", settings: "Everything else can be changed in the lobby settings.",
  button: "This is the button for mistakes. Someone always makes one.", card: "And this is the stop card. Be quick when everyone hits it.",
};
const NAMES = { bots: "Add bots", goal: "Your pile", say: "The time", hit: "The hit", report: "The mistake", read: "New rule", shred: "The shredder", settings: "Settings", random: "Random rule", button: "The button", card: "The card" };
const IDEAS = { peek: "1: Peeks in", wake: "2: Wakes up", roll: "3: Rolls in" };
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const keys = (label, list) => {
  const row = el("div", "keys", label ? `<span>${label}</span>` : "");
  for (const [name, act, pressed] of list) { const b = el("button", "", name); b.onclick = () => act(b); if (pressed !== undefined) b.setAttribute("aria-pressed", pressed); row.append(b); }
  return row;
};
const choose = (row, b) => { for (const o of row.children) if (o.tagName === "BUTTON") o.setAttribute("aria-pressed", o === b); };
const live = [], NS = "http://www.w3.org/2000/svg";
const seen = new IntersectionObserver((all) => all.forEach((e) => { const p = e.target.player; p.on = e.isIntersecting; if (p.on && !p.begun && e.intersectionRatio > 0.35) { p.begun = true; p.begin?.(); } }), { threshold: [0, 0.4] });

/** a game screen with the character in it */
class Player {
  constructor(mount, { view, u, flat = null, img, props, idea = "peek", bubble = 300, through = false, wall = false }) {
    Object.assign(this, { mount, view, u, flat, img, idea, bubbleWidth: bubble, through, still: false, playing: false, t: 0 });
    this.root = el("div", "view"); this.root.player = this;
    this.build(wall, props); mount.append(this.root); live.push(this); seen.observe(this.root);
    addEventListener("resize", () => this.fit()); this.fit();
  }
  build(wall, props) {
    const { w, h } = this.view, { u } = this;
    this.root.replaceChildren(); this.stage = el("div", `stage ${this.flat ? `flat ${this.flat}` : "pixel"}`); this.stage.style.cssText = `width:${w}px;height:${h}px`; this.root.append(this.stage);
    this.w = Math.ceil(w / u); this.h = Math.ceil(h / u);
    if (wall) { const c = el("canvas"), a = new Art(this.w, this.h); [c.width, c.height] = [this.w, this.h]; a.wall(); c.getContext("2d").putImageData(a.img, 0, 0); this.stage.append(c); }
    else { this.pic = el("img"); this.pic.alt = "The game"; this.stage.append(this.pic); }
    for (const p of props ?? []) { const i = el("img", "prop"); i.src = p.src; i.alt = ""; i.style.cssText = `left:${p.at[0]}px;top:${p.at[1]}px;width:${p.at[2]}px;height:${p.at[3]}px`; this.stage.append(i); }
    this.dimmer = document.createElementNS(NS, "svg"); this.dimmer.setAttribute("class", "dimmer"); this.dimmer.setAttribute("viewBox", `0 0 ${w} ${h}`); this.stage.append(this.dimmer);
    if (this.flat) { this.svg = document.createElementNS(NS, "svg"); this.svg.setAttribute("class", "actor"); this.svg.setAttribute("viewBox", `0 0 ${w / u} ${h / u}`); this.stage.append(this.svg); }
    else { this.canvas = el("canvas", "actor"); [this.canvas.width, this.canvas.height] = [this.w, this.h]; this.canvas.style.cssText = `width:${this.w * u}px;height:${this.h * u}px`; this.ctx = this.canvas.getContext("2d"); this.art = new Art(this.w, this.h); this.stage.append(this.canvas); }
    this.bubble = el("div", "bubble"); this.stage.append(this.bubble);
    this.rig = new Rig({ w: w / u, h: h / u, idea: this.idea, still: this.still });
  }
  fit() { const k = this.root.clientWidth / this.view.w || 1; this.root.style.height = `${this.view.h * k}px`; this.stage.style.transform = `scale(${k})`; }
  picture(name) { if (this.pic) { const src = this.img(name); if (!this.pic.src.endsWith(src)) this.pic.src = src; } }

  // -------- its words
  words(step, place) {
    const text = TEXT[step.text], b = this.bubble;
    b.style.width = `${this.bubbleWidth}px`;
    b.innerHTML = `<p>${text.split(" ").map((w) => `<i>${w}</i>`).join(" ")}</p>${step.plain ? "" : `<div class="foot"><u>Skip</u>${step.next ? '<span class="next">Next</span>' : ""}</div>`}`;
    if (!place) return [b.offsetWidth / this.u, b.offsetHeight / this.u];
    b.style.left = `${Math.round(place.bubble[0] * this.u)}px`; b.style.top = `${Math.round(place.bubble[1] * this.u)}px`;
    this.tail(place);
  }
  /** on the edge that is nearest to its head, towards it */
  tail({ bubble: [x, y, w, h], near: from, at: [to] }) {
    const near = { hx: (from.hx + to.hx) / 2, hy: (from.hy + to.hy) / 2 }; // between where it talks and where it points from
    const { u } = this, px = this.flat ? 1 : 3, dx = Math.max(x - near.hx, near.hx - x - w), dy = Math.max(y - near.hy, near.hy - y - h);
    const side = dx > dy ? (near.hx < x ? "left" : "right") : near.hy < y ? "top" : "bottom", along = side === "left" || side === "right";
    const at = clamp(((along ? near.hy - y : near.hx - x) * u), 26, (along ? h : w) * u - 26), s = document.createElementNS(NS, "svg");
    s.setAttribute("class", "tail"); s.setAttribute("viewBox", "-7 -7 14 9"); const turn = { top: 0, right: 90, bottom: 180, left: 270 }[side];
    const edge = this.flat ? 0 : -3, pos = { top: [at, edge], bottom: [at, h * u - (this.flat ? 0 : 3)], left: [edge, at], right: [w * u - (this.flat ? 0 : 3), at] }[side];
    s.style.cssText = `width:${14 * (this.flat ? 2 : 3)}px;height:${9 * (this.flat ? 2 : 3)}px;left:${pos[0] - 7 * (this.flat ? 2 : 3)}px;top:${pos[1] - 7 * (this.flat ? 2 : 3)}px;transform-origin:50% ${(7 / 9) * 100}%;transform:rotate(${turn}deg)`;
    if (this.flat) s.innerHTML = `<path d="M-6 1L0 -6L6 1Z" fill="${this.flat === "light" ? "#fff" : "#32295f"}"/>`;
    else { let r = ""; for (let i = 0; i < 6; i++) r += `<rect x="${-i - 1}" y="${i - 6}" width="${2 * i + 2}" height="1" fill="#07050c"/>` + (i ? `<rect x="${-i}" y="${i - 6}" width="${2 * i}" height="1" fill="#1d1630"/>` : ""); s.setAttribute("shape-rendering", "crispEdges"); s.innerHTML = r + `<rect x="-5" y="0" width="10" height="2" fill="#1d1630"/>`; }
    this.bubble.append(s);
  }
  talk() {
    const all = [...this.bubble.querySelectorAll("i")], r = this.rig;
    this.bubble.classList.add("on"); let n = 0; const each = r.still ? 0 : 62;
    clearInterval(this.saying); r.loud = 1;
    if (r.still) { all.forEach((i) => i.classList.add("said")); r.loud = 0; return; }
    this.saying = setInterval(() => { all[n++]?.classList.add("said"); if (n >= all.length) { clearInterval(this.saying); r.loud = 0; } }, each);
  }
  hush() { clearInterval(this.saying); this.rig.loud = 0; this.bubble.classList.remove("on"); this.dimmer.classList.remove("on"); }
  dark(step, targets) {
    const { w, h } = this.view, holes = [...targets, ...(step.hole ?? step.show ?? [])].map(([x, y, a, b]) => `<rect x="${x - 6}" y="${y - 6}" width="${a + 12}" height="${b + 12}" rx="${this.flat ? 14 : 4}" fill="#000"/>`).join("");
    this.id ??= `m${live.indexOf(this)}`;
    this.dimmer.innerHTML = `<mask id="${this.id}"><rect width="${w}" height="${h}" fill="#fff"/>${holes}</mask><rect width="${w}" height="${h}" fill="rgb(5 3 10)" opacity="${step.dim ?? 0.66}" mask="url(#${this.id})"/>`;
    this.dimmer.classList.add("on");
  }

  // -------- a step: over to it, the words, and then it points
  layout(step) {
    const s = (r) => r.map((v) => v / this.u);
    return plan({ w: this.view.w / this.u, h: this.view.h / this.u, targets: step.t.map(s), keep: (step.keep ?? step.show ?? []).map(s), keepLater: step.later?.map(s), soft: (step.soft ?? []).map(s), bubble: this.words(step), through: this.through });
  }
  step(i, fresh = false) {
    const step = this.view.steps[i], r = this.rig; this.at = i; this.hush(); this.picture(step.img); this.mark?.(i);
    const place = this.layout(step), aim = (n) => step.t[n].map((v) => v / this.u); this.words(step, place); this.place = place;
    if (!fresh) r.stop();
    if (!r.here) { this.rig.home = clamp(place.near.x, 60, r.w - 60); r.enter(); }
    else if (!fresh && (r.q.up < -1 || r.q.frame > 0 || r.q.rail < 10)) { r.pose = REST(clamp(r.q.x, 20, r.w - 20)); r.add(r.settle()); }
    r.add(r.do(() => { r.aim = null; r.hands = "time"; Object.assign(r.want, { px: 0, py: 0.1, size: 1, glow: 0.75 }); r.here = true; }), r.to(place.near), step.cross ? r.shake() : [],
      r.do(() => { this.talk(); this.dark(step, [step.t[0]]); }), r.wait(0.75), r.do(() => { r.aim = aim(0); r.hands = "point"; }), r.to(place.at[0]), r.tap(2));
    for (let n = 1; n < step.t.length; n++) r.add(r.wait(2.2), r.do(() => { if (step.then) this.picture(step.then); this.dark(step, step.then ? [step.t[0]] : step.both ? step.t : [step.t[n]]); r.aim = aim(n); }), r.to(place.at[n]), r.tap(2));
    return this;
  }
  play() {
    this.playing = true; const n = this.view.steps.length;
    const one = (i) => { if (i >= n) { this.leave(); this.playing = false; this.mark?.(-1); return; } this.step(i, this.rig.todo.length > 0); this.hold = { left: 2.6 + this.view.steps[i].t.length * 1.2, then: () => { const r = this.rig; if (this.view.steps[i].glad) { this.hush(); r.stop(); r.aim = null; r.add(r.bob()); } one(i + 1); } }; };
    this.hold = null; one(0);
  }
  /** (if it is there already it goes first, the way it came) */
  enter() { this.hush(); this.hold = null; const r = this.rig; if (r.here && !r.still) { r.leave(); r.add(r.wait(0.35), r.do(() => setTimeout(() => this.enter()))); return; } r.idea = this.idea; r.home = r.w / 2; r.enter(); }
  leave() { this.hush(); this.hold = null; this.rig.idea = this.idea; this.rig.leave(); }
  frame(dt) {
    const r = this.rig; r.step(dt);
    if (this.hold && !r.now && !r.todo.length && (this.hold.left -= dt) <= 0) { const f = this.hold.then; this.hold = null; f(); }
    const t0 = performance.now(); this.draw(); window.cost = (window.cost ?? 0) * 0.95 + (performance.now() - t0) * 0.05;
  }
  draw() {
    if (this.flat) this.svg.innerHTML = drawFlat(this.rig, this.flat);
    else { this.art.clear(); drawPixels(this.art, this.rig); this.ctx.putImageData(this.art.img, 0, 0); }
  }
}
/** the rows of keys that every place has */
function controls(p, { still = true } = {}) {
  const ideas = keys("Entrance", Object.entries(IDEAS).map(([k, name]) => [name, (b) => { choose(ideas, b); p.idea = k; p.playing = false; p.enter(); }, k === p.idea]));
  const out = el("button", "", "Leave"); out.onclick = () => { p.playing = false; p.leave(); }; ideas.append(out);
  if (still) { const s = el("button", "", "Animations off"); s.setAttribute("aria-pressed", false); s.onclick = () => { p.still = p.rig.still = !p.still; s.setAttribute("aria-pressed", p.still); }; ideas.append(s); }
  return ideas;
}
function stepsRow(p) {
  const row = el("div"); 
  p.rows = () => {
    const k = keys("Steps", [["Play all", () => p.play()], ...p.view.steps.map((s, i) => [NAMES[s.id], () => { p.hold = null; p.step(i); }, false])]);
    p.mark = (i) => [...k.querySelectorAll("button")].forEach((b, n) => n && b.setAttribute("aria-pressed", n - 1 === i)); row.replaceChildren(k);
  };
  p.rows(); return row;
}

// ---------------------------------------------------------------- the big drawing
{
  const at = document.querySelector("#hero"), button = [210, 474, 150, 150], card = [1040, 500, 104, 104];
  const view = { w: 1368, h: 672, steps: [{ id: "button", t: [button], text: "button", plain: 1, dim: 0.45 }, { id: "card", t: [card], text: "card", plain: 1, dim: 0.45 }] };
  const p = new Player(at, { view, u: 3, wall: true, bubble: 280, props: [{ src: "img/prop-button.webp", at: button }, { src: "img/prop-card.webp", at: card }] });
  window.hero = p; const r = () => p.rig;
  const calm = () => { p.hush(); p.hold = null; const q = r(); if (!q.here) q.enter(); return q; };
  const free = (q) => q.add(q.do(() => { q.aim = null; q.hands = "time"; Object.assign(q.want, { px: 0, py: 0.1, size: 1, glow: 0.75 }); }));
  const over = (x) => () => { const q = calm(); free(q).add(q.to(() => REST(x, x > q.q.x ? -1 : 1))); };
  at.append(controls(p), keys("Goes", [["Left", over(110)], ["Middle", over(228)], ["Right", over(350)],
    ["Stretches down", () => { const q = calm(); free(q).add(q.to(() => ({ x: q.q.x, sy: 62, hx: q.q.x - 4, hy: 62 + 84, gx: 0, gy: 0.35, bend: 1 }))); }], ["Folds up", () => { const q = calm(); free(q).add(q.to(() => REST(q.q.x))); }],
    ["Points at the button", () => p.step(0)], ["Points at the card", () => p.step(1)]]),
  keys("Does", [["Nods", (q) => q.nod(2)], ["Shakes its head", (q) => q.shake()], ["Taps", (q) => q.tap(2)], ["Recoils", (q) => q.recoil()], ["Happy bob", (q) => q.bob()], ["Leans in", (q) => q.lean()], ["Looks round", (q) => q.around()], ["Checks its clock", (q) => q.checkTime()], ["Shifts its weight", (q) => q.shift()], ["Glances at you", (q) => q.glance()]].map(([n, f]) => [n, () => { const q = r(); if (!q.here) q.enter(); q.add(f(q)); }])));
  const moods = { Waiting: (q) => free(q), Talking: (q) => { q.loud = 1; }, Pleased: (q) => q.add(q.do(() => { q.hands = "up"; q.want.size = 1.15; q.want.glow = 1; })), Displeased: (q) => q.add(q.do(() => { q.hands = "down"; q.want.size = 0.62; q.want.glow = 0.55; q.want.lamp = 0.3; q.puff = 0; })) };
  const row = keys("Feels", Object.entries(moods).map(([n, f]) => [n, () => { const q = calm(); q.want.lamp = 1; f(q); }])); at.append(row);
  p.begin = () => { p.enter(); };
}
// ---------------------------------------------------------------- the moods
{
  const at = document.querySelector("#moods");
  const all = [["Waiting", "Shows the real time. Now and then it looks round, checks its clock or moves over a little.", (q) => { q.calm = 1; }],
    ["Talking", "The eye glows with the words.", (q) => { q.loud = 1; q.calm = 1e9; }],
    ["Pointing", "Stretches out. The face and both hands aim at the thing.", (q) => { q.aim = [8, 112, 22, 12]; q.hands = "point"; q.calm = 1.4; q.whim = () => { q.calm = 1.8; q.add(q.tap(2)); }; const pose = { x: 98, sy: SHOULDER, hx: 58, hy: 80, gx: -0.42, gy: 0.35, bend: -1 }; q.add(q.to(pose)); }],
    ["Pleased", "Ten past ten, and a small bob.", (q) => { q.hands = "up"; q.want.size = 1.15; q.want.glow = 1; q.calm = 1; q.whim = () => { q.calm = 2.4; q.add(q.bob(), q.do(() => { q.hands = "up"; q.want.size = 1.15; })); }; }],
    ["Displeased", "Twenty past eight. The eye gets small, and it shakes its head.", (q) => { q.hands = "down"; Object.assign(q.want, { size: 0.62, glow: 0.55, lamp: 0.3 }); q.calm = 1; q.whim = () => { q.calm = 2.6; q.puff = 0; q.add(q.shake()); }; }]];
  for (const [name, what, set] of all) {
    const f = el("figure"), c = el("canvas"), art = new Art(160, 136), q = new Rig({ w: 160, h: 136 }), g = c.getContext("2d"); [c.width, c.height] = [160, 118];
    Object.assign(q.q, solve(REST(80)), { up: 0, rail: 10 }); q.pose = REST(80); q.here = true; Object.assign(q.want, { glow: 0.75, lamp: 1 }); set(q);
    f.append(c, el("figcaption", "", `<b>${name}</b>${what}`)); at.append(f);
    const p = { slow: 2, frame(dt) { q.step(dt); art.clear(); drawPixels(art, q); g.putImageData(art.img, 0, 0); } }; c.player = p; live.push(p); seen.observe(c);
  }
}
// ---------------------------------------------------------------- the classic game
{
  const at = document.querySelector("#game"), head = document.querySelector("#gameHead");
  const make = (size) => ({ view: VIEWS[size], u: size === "big" ? 2 : 1.5, img: (n) => `img/d-${size}-${n}.webp` });
  const p = new Player(at, { ...make("big") }); window.game = p;
  const sizes = keys("Window", [["1440 × 960", (b) => set("big", b), true], ["1280 × 720", (b) => set("small", b), false]]);
  const set = (size, b) => { choose(sizes, b); Object.assign(p, make(size)); p.hold = null; p.id = null; p.build(); p.root.style.width = size === "small" ? "min(1280px, 100%)" : ""; p.root.style.margin = "0 auto"; p.fit(); p.rows(); p.picture("goal"); p.play(); };
  window.setSize = (s) => set(s, sizes.querySelectorAll("button")[s === "big" ? 0 : 1]);
  head.append(sizes, stepsRow(p), controls(p)); p.picture("goal"); p.begin = () => p.play();
}
// ---------------------------------------------------------------- the minimal look
{
  const [left, right] = document.querySelector("#flat").children;
  for (const [mount, name, u, bubble] of [[left, "min", 1.7, 290], [right, "phone", 1, 286]]) {
    let theme = "dark"; const img = (n) => `img/d-${name}${theme === "light" ? "light" : ""}-${n}.webp`;
    const p = new Player(mount, { view: VIEWS[name], u, flat: "dark", img, bubble, through: name === "phone" }); window[name] = p;
    const set = (t, b) => { choose(row, b); const i = p.at ?? 1; p.flat = theme = t; p.hold = null; p.id = null; p.build(); p.fit(); p.picture(p.view.steps[i].img); p.step(i); };
    const row = keys("Theme", [["Dark", (b) => set("dark", b), true], ["Light", (b) => set("light", b), false]]); p.theme = (t) => set(t, row.querySelectorAll("button")[t === "dark" ? 0 : 1]);
    mount.append(stepsRow(p), row, controls(p)); p.picture("goal"); p.begin = () => p.play();
  }
}
let before = performance.now(), tick = 0;
requestAnimationFrame(function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - before) / 1000); before = now; tick++;
  if (window.frozen) return;
  for (const [i, p] of live.entries()) { if (!p.on) continue; if (p.slow) { p.due = (p.due ?? 0) + dt; if ((tick + i) % (p.slow * 2) === 0) { p.frame(p.due); p.due = 0; } } else p.frame(dt); }
});
