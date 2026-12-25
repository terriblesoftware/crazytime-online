const TEXT = {
  bots: "Let's start a new game. You need at least two opponents. Add two bots.", goal: "Everyone gets a pile of cards. Get rid of yours first to win.",
  say: "Players take turns to count up the hours and lay a card. Type *1* and press *Enter* to say 01:00 and lay your card.", sayt: "Players take turns to count up the hours and lay a card. Tap *1*, then the *purple key*, to say 01:00 and lay your card.",
  hit: "Bot #2 said *03:00*, and its card shows *03:00*: everyone hits the stop card! Press *S*.", hitt: "Bot #2 said *03:00*, and its card shows *03:00*: everyone hits the stop card! Tap *Hit*.",
  report: "Bot #2 said *12:00*, but it should have been *10:00*. Press *E* to report the mistake!", reportt: "Bot #2 said *12:00*, but it should have been *10:00*. Tap *Error* to report the mistake!",
  read: "Put the new card in the reader, and the screen shows what the rule does.", readm: "Open the new rule to see what it does.",
  shred: "Huh, this rule looks pretty difficult. Let's get rid of it. To do so, click on the *rule shredder*.", shredm: "Huh, this rule looks pretty difficult. Let's get rid of it.",
  machine: "A time machine! From now on you count backwards.",
  win: "It's your turn again, and you have no cards left. Press *W* to say you won!", wint: "It's your turn again, and you have no cards left. Tap *\"I won!\"*",
  keyhole: "Behind this hatch you can make your own rules.", keyholem: "You can also make your own rules.",
  random: "Much better. Press this button to add a random rule instead.", settings: "Everything else can be changed in the lobby settings.",
  reported: "Bot #2 picks up the cards. If you report a mistake that nobody made, you pick them up yourself.",
  "new-rule": "You won, well done! After every match, a new rule is added to the game.",
  "own-seen": "Your rule is in the game. You can go back now.",
  end: "You're ready to play on your own! Whenever you want to leave the lobby, use this button.",
  button: "Bot #2 said *12:00*, but it should have been *10:00*. Press *E* to report the mistake!", card: "Bot #2 said *03:00*, and its card shows *03:00*: everyone hits the stop card! Press *S*.",
};
const NAMES = { bots: "Add bots", goal: "Your pile", say: "The time", hit: "The hit", report: "The mistake", read: "New rule", shred: "The shredder", settings: "Settings", random: "Random rule", machine: "Time machine", win: "I won!", reported: "Yay, reported", "new-rule": "Yay, you won!", end: "The end", keyhole: "The hatch", button: "The button", card: "The card" };
const IDEAS = { peek: "Peeks in (the game's)", wake: "Wakes up", roll: "Rolls in" };
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const keys = (label, list) => {
  const row = el("div", "keys", label ? `<span>${label}</span>` : "");
  for (const [name, act, pressed] of list) { const b = el("button", "", name); b.onclick = () => act(b); if (pressed !== undefined) b.setAttribute("aria-pressed", pressed); row.append(b); }
  return row;
};
const choose = (row, b) => { for (const o of row.children) if (o.tagName === "BUTTON") o.setAttribute("aria-pressed", o === b); };
const live = [], NS = "http://www.w3.org/2000/svg";
const seen = new IntersectionObserver((all) => all.forEach((e) => { const p = e.target.player; p.on = e.isIntersecting; if (p.on && !p.begun && e.intersectionRatio > 0.35) { p.begun = true; p.begin?.(); } }), { threshold: [0, 0.4] });

const NAME = "??:??";
/** its words, one <i> each; *…* is red. The marks may stand around several words */
const spoken = (text) => { let on = false; return text.split(" ").map((w) => `<i>${w.split("*").map((part, n) => { if (n) on = !on; return on && part ? `<strong>${part}</strong>` : part; }).join("")}</i>`).join(" "); };
/** air around the words, in css px, that belongs to them: the dark patch lies there, and nothing else may */
const AIR = 12;
/** a game screen with the character in it */
class Player {
  constructor(mount, { view, u, flat = null, img, props, idea = "peek", bubble = 340, wall = false }) {
    Object.assign(this, { mount, view, u, flat, img, idea, bubbleWidth: bubble, still: false, playing: false, says: null });
    this.root = el("div", "view"); this.root.player = this; this.listen();
    this.build(wall, props); mount.append(this.root); live.push(this); seen.observe(this.root);
    addEventListener("resize", () => this.fit()); this.fit();
  }
  build(wall, props) {
    const { w, h } = this.view, { u } = this, was = this.rig;
    this.root.replaceChildren(); this.stage = el("div", `stage ${this.flat ? `flat ${this.flat}` : "pixel"}${this.view.w < 500 ? " phone" : ""}`); this.stage.style.cssText = `width:${w}px;height:${h}px`; this.root.append(this.stage);
    this.w = Math.ceil(w / u); this.h = Math.ceil(h / u);
    if (wall) { const c = el("canvas"), a = new Art(this.w, this.h); [c.width, c.height] = [this.w, this.h]; a.wall(); c.getContext("2d").putImageData(a.img, 0, 0); this.stage.append(c); }
    else { this.pic = el("img"); this.pic.alt = "The game"; this.stage.append(this.pic); }
    for (const p of props ?? []) { const i = el("img", "prop"); i.src = p.src; i.alt = ""; i.style.cssText = `left:${p.at[0]}px;top:${p.at[1]}px;width:${p.at[2]}px;height:${p.at[3]}px`; this.stage.append(i); }
    this.dimmer = document.createElementNS(NS, "svg"); this.dimmer.setAttribute("class", "dimmer"); this.dimmer.setAttribute("viewBox", `0 0 ${w} ${h}`); this.stage.append(this.dimmer);
    if (this.flat) { this.svg = document.createElementNS(NS, "svg"); this.svg.setAttribute("class", "actor"); this.svg.setAttribute("viewBox", `0 0 ${w / u} ${h / u}`); this.stage.append(this.svg); }
    else { this.canvas = el("canvas", "actor"); [this.canvas.width, this.canvas.height] = [this.w, this.h]; this.canvas.style.cssText = `width:${this.w * u}px;height:${this.h * u}px`; this.ctx = this.canvas.getContext("2d"); this.art = new Art(this.w, this.h); this.stage.append(this.canvas); }
    this.bubble = el("div", "bubble"); this.stage.append(this.bubble);
    this.rig = new Rig({ w: w / u, h: h / u, idea: this.idea, still: this.still }); if (was) this.rig.onpoke = was.onpoke;
  }
  fit() { const k = (this.k = this.root.clientWidth / this.view.w || 1); this.root.style.height = `${this.view.h * k}px`; this.stage.style.transform = `scale(${k})`; }
  picture(name) { if (this.pic && name) { const src = this.img(name); if (!this.pic.src.endsWith(src)) this.pic.src = src; } }

  // -------- the mouse and the finger. Whatever can be pressed in the game comes before its head
  listen() {
    const at = (e) => { const b = this.root.getBoundingClientRect(); return [(e.clientX - b.x) / this.k / this.u, (e.clientY - b.y) / this.k / this.u]; };
    const free = (p, e) => !e.target.closest("button") && !this.blocks(p);
    this.root.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const p = at(e), r = this.rig, on = r.here && free(p, e) && r.hit(p); r.pointer(p);
      this.root.style.cursor = on ? "pointer" : "";
      // (once when it comes in; the edge is wider on the way out)
      if (on && !this.inside) { this.inside = true; r.notice(p); } else if (this.inside && !r.hit(p, 9)) this.inside = false;
    });
    this.root.addEventListener("pointerleave", () => { this.rig.mouse = null; this.inside = false; });
    this.root.addEventListener("pointerdown", (e) => { this.finger = e.pointerType === "touch"; });
    this.root.addEventListener("click", (e) => {
      const p = at(e), r = this.rig; if (e.target.closest("button")) return;
      if (free(p, e) && r.hit(p, this.finger ? 5 : 0)) r.poke(p); else if (this.finger) r.tapped(p);
    });
  }
  blocks([x, y]) { const s = this.view.steps[this.at ?? -1], [px, py] = [x * this.u, y * this.u]; return (s?.block ?? this.view.block ?? []).some(([a, b, w, h]) => px > a - 3 && py > b - 3 && px < a + w + 3 && py < b + h + 3); }

  // -------- its words
  words(step, place, column = this.bubbleWidth) {
    const b = this.bubble, u = this.u, box = (n) => [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight];
    b.classList.toggle("whisper", !!step.lean); b.style.width = `${place?.column ?? column}px`;
    b.innerHTML = `<span class="name" aria-hidden="true">${NAME}</span><p>${spoken(TEXT[step.text ?? step.id])}</p>${step.plain ? "" : `<div class="foot"><button class="skip">Skip</button>${step.next ? '<button class="next">Next</button>' : ""}</div>`}`;
    // as narrow as its longest line
    const p = b.querySelector("p"), all = [...b.querySelectorAll("i")], wide = () => Math.max(...all.map((i) => i.offsetLeft + i.offsetWidth));
    b.style.width = `${Math.max(wide() + 1, b.querySelector(".next") ? 150 : 0)}px`;
    if (!place) return [(b.offsetWidth + AIR * 2) / u, (b.offsetHeight + AIR * 2) / u];
    const x = Math.round(place.bubble[0] * u) + AIR, y = Math.round(place.bubble[1] * u) + AIR; b.style.left = `${x}px`; b.style.top = `${y}px`;
    b.querySelector(".skip")?.addEventListener("click", () => { this.playing = false; this.leave(); });
    b.querySelector(".next")?.addEventListener("click", () => { if (this.hold) this.hold.left = 0; else this.step(this.at + 1); });
    // the patch: one strip for each line, that run into each other
    const lines = new Map(); for (const i of all) { const [a, t, w, h] = box(i), l = lines.get(t) ?? [a, t, 0, h]; l[2] = a + w - l[0]; lines.set(t, l); }
    // (it follows the lines, but without steps: no strip is much shorter than the longest)
    const strips = [...lines.values()], long = Math.max(...strips.map((l) => l[0] + l[2])), end = (r, least) => Math.max(r, long * least);
    const foot = [...b.querySelectorAll(".skip, .next")].map(box), last = foot.at(-1), name = box(b.querySelector(".name"));
    const rows = [[name[1], name[3], end(name[2], 0.88)], ...strips.map(([a, t, w, h]) => [t, h, end(a + w, 0.95)]), ...(last ? [[foot[0][1], foot[0][3], end(last[0] + last[2], 0.84)]] : [])];
    this.patch = rows.map(([t, h, w]) => `<rect x="${x - 17}" y="${y + t - 9}" width="${w + 34}" height="${h + 18}" rx="20"/>`).join("");
  }
  /** word by word, with a breath after a comma or a full stop: its ring moves with them */
  talk(quiet) { this.bubble.classList.add("on"); const all = [...this.bubble.querySelectorAll("i")]; if (this.rig.still) { all.forEach((i) => i.classList.add("said")); return; } this.says = { all, n: 0, wait: 0.13, slow: quiet ? 1.15 : 1 }; }
  speak(dt) {
    const s = this.says; if (!s || (s.wait -= dt) > 0) return;
    const w = s.all[s.n++]; if (!w) { this.says = null; return; }
    w.classList.add("said"); const t = w.textContent; this.rig.voice = clamp(0.55 + t.length * 0.05, 0, 1);
    s.wait = (/[.!?]$/.test(t) ? 0.33 : /[,:]$/.test(t) ? 0.15 : 0.062) * s.slow;
  }
  hush() { this.says = null; this.bubble.classList.remove("on"); this.dimmer.classList.remove("on"); }
  /** the rest gets dark. More than one thing of a step can stay bright */
  bright(step, n = 0) {
    const { w, h } = this.view, holes = (step.holes?.[Math.min(n, step.holes.length - 1)] ?? [step.t[n], ...(step.show ?? [])]).map(([x, y, a, b]) => `<rect x="${x - 6}" y="${y - 6}" width="${a + 12}" height="${b + 12}" rx="${this.flat ? 14 : 4}" fill="#000"/>`).join("");
    this.id ??= `m${live.indexOf(this)}`;
    this.dimmer.innerHTML = `<mask id="${this.id}"><rect width="${w}" height="${h}" fill="#fff"/>${holes}</mask><rect width="${w}" height="${h}" fill="rgb(5 3 10)" opacity="${step.dim ?? 0.66}" mask="url(#${this.id})"/>${this.patch ? `<filter id="${this.id}b" color-interpolation-filters="sRGB" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="9"/></filter><g mask="url(#${this.id})"><g class="patch" filter="url(#${this.id}b)">${this.patch}</g></g>` : ""}`;
    this.dimmer.classList.add("on");
  }

  // -------- a step: over to it, the words, and then it points
  layout(step) {
    const s = (r) => r.map((v) => v / this.u), all = (l) => (l ?? []).map(s);
    const from = (column) => ({ ...plan({ w: this.view.w / this.u, h: this.view.h / this.u, targets: all(step.t), keep: all(step.keep ?? step.show), keepLater: step.later && all(step.later), soft: all(step.soft), clear: all(step.clear), bubble: this.words(step, null, column), lean: step.lean ?? 1  }), column });
    // (a narrower column of words where the wide one has no good place)
    const wide = from(this.bubbleWidth); if (wide.cost < 110) return wide; const slim = from(this.bubbleWidth * 0.66); return slim.cost + 100 < wide.cost ? slim : wide;
  }
  step(i, { fresh = false, follow = false } = {}) {
    const step = this.view.steps[i], r = this.rig; if (!step) return this; this.at = i; this.hush(); this.picture(step.pics?.[0] ?? step.img); this.mark?.(i);
    const place = this.layout(step), s = (q) => q.map((v) => v / this.u), on = (n) => s(step.t[n]); this.words(step, place); this.place = place;
    if (!fresh) r.stop();
    if (!r.here) { r.home = clamp(place.near.x, 60, r.w - 60); r.enter(); }
    else if (!fresh && (r.q.up < -1 || r.q.frame > 0 || r.q.rail < 10)) { r.pose = REST(clamp(r.q.x, 20, r.w - 20)); r.add(r.settle()); }
    const to = [place.near.hx, place.near.hy], point = (n) => [r.do(() => { this.picture(step.pics?.[n]); this.bright(step, n); }), r.point(on(n), place.at[n])];
    const lines = step.lines ? [0, 1, 2, 3, 4].map((n) => s([step.lines[0] + step.lines[2] * (n % 2 ? 0.95 : 0.05), step.lines[1] + step.lines[3] * (n / 5), 0, 0]).slice(0, 2)) : [];
    const c = { on, n: step.t.length, point, show: (step.show ?? []).map(s), bots: (step.bots ?? []).map((b) => middle(s(b))), lines, say: r.do(() => { this.talk(step.lean); this.bright(step); }), heard: (k) => ({ start: () => () => !this.says || this.says.n >= this.says.all.length * k }), rest: () => step.t.slice(1).map((_, n) => [point(n + 1), r.wait(1)]) };
    r.add(r.do(() => { Object.assign(r, { aim: null, hands: "time", here: true, waited: 0, mood: "rest", guard: [] }); }),
      // what the bots just did, before it says something about it
      follow ? (step.follow ?? []).map((b) => { const p = middle(s(b)); return [r.look(p, 0.12), r.turned(p, { much: 0.5, pace: 0.9, least: 0.18 })]; }) : [],
      // the eye first, then the head, then it goes
      r.look(to, 0.1), r.turned(to, { much: 0.6, pace: 0.9, least: 0.18 }), r.to(place.near, { least: 0.34, pace: 0.95 }), r.look(null, 0.06), r.do(() => { r.guard = [place.bubble, ...step.t.map(s), ...c.show, ...(step.keep ?? []).map(s)]; }),
      ACTS[step.id](r, c));
    return this;
  }
  play() {
    this.playing = true; const n = this.view.steps.length, r = this.rig;
    const one = (i, follow) => { if (i >= n) { this.leave(); this.playing = false; return; } this.step(i, { fresh: r.todo.length > 0, follow }); this.hold = { left: 2, then: () => {
      // you did it right: that pleases it
      const glad = this.view.steps[i].glad; if (glad) { this.hush(); r.stop(); r.add(r.do(() => { r.aim = null; r.gaze = null; r.mood = "happy"; r.hands = glad > 1 ? "up" : "time"; }), r.back(), r.wait(glad > 1 ? 0.8 : 0.45)); } one(i + 1, true); } }; };
    this.hold = null; one(0);
  }
  enter() { this.hush(); this.hold = null; this.at = null; this.mark?.(-1); const r = this.rig; if (r.here && !r.still) { r.leave(); r.add(r.wait(0.35), r.do(() => setTimeout(() => this.enter()))); return; } r.idea = this.idea; r.home = r.w / 2; r.enter(); }
  leave() { this.hush(); this.hold = null; this.at = null; this.mark?.(-1); this.rig.idea = this.idea; this.rig.leave(); }
  frame(dt) {
    const r = this.rig; r.step(dt); this.speak(dt);
    if (this.hold && !r.now && !r.todo.length && !this.says && (this.hold.left -= dt) <= 0) { const f = this.hold.then; this.hold = null; f(); }
    const t0 = performance.now(); this.draw(); window.cost = (window.cost ?? 0) * 0.95 + (performance.now() - t0) * 0.05;
  }
  draw() {
    const r = this.rig;
    if (this.flat) {
      this.svg.innerHTML = drawFlat(r, this.flat); return;
    }
    this.art.clear(); drawPixels(this.art, r);
    this.ctx.putImageData(this.art.img, 0, 0);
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
  const view = { w: 1368, h: 672, block: [button, card], steps: [{ id: "button", t: [button], plain: 1, dim: 0.45, block: [button, card] }, { id: "card", t: [card], plain: 1, dim: 0.45, lean: 1.35, block: [button, card] }] };
  const p = new Player(at, { view, u: 3, wall: true, bubble: 340, props: [{ src: "img/prop-button.webp", at: button }, { src: "img/prop-card.webp", at: card }] });
  window.hero = p; const r = () => p.rig;
  const calm = () => { p.hush(); p.hold = null; p.at = null; const q = r(); if (!q.here) q.enter(); return q; };
  const free = (q) => q.add(q.do(() => { Object.assign(q, { aim: null, hands: "time", gaze: null, mood: "rest", guard: [] }); }));
  const over = (x) => () => { const q = calm(); free(q).add(q.look([x, 74], 0.12), q.turned([x, 74], { much: 0.6 }), q.to(() => REST(x, x > q.q.x ? -1 : 1)), q.look(null, 0)); };
  const does = (f) => () => { const q = calm(); free(q); if (q.pose.sy > 30) q.add(q.to(() => REST(q.q.x))); q.add(f(q)); };
  at.append(controls(p), keys("Goes", [["Left", over(110)], ["Middle", over(228)], ["Right", over(350)],
    ["Stretches down", () => { const q = calm(); free(q).add(q.look([q.q.x, 200], 0.1), q.to(() => ({ x: q.q.x, sy: 62, hx: q.q.x - 4, hy: 146, gx: 0, gy: 0.2, bend: 1 })), q.look(null, 0)); }], ["Folds up", () => { const q = calm(); free(q).add(q.to(() => REST(q.q.x))); }],
    ["Points at the button", () => p.step(0)], ["Whispers, then points", () => p.step(1)]]),
  keys("Does", [["Whispers", (q) => q.secret()], ["Leans in", (q) => q.lean()], ["Looks round", (q) => q.around()], ["Looks up", (q) => q.above()], ["Is puzzled", (q) => q.puzzled()], ["Checks its clock", (q) => q.checkTime()], ["Counts backwards", (q) => q.rewind()], ["Yay", (q) => [q.do(() => { q.mood = "joy"; q.hands = "up"; }), q.wait(1.6), q.do(() => { q.mood = "rest"; q.hands = "time"; })]], ["Nods", (q) => q.nod(2)], ["Shakes its head", (q) => q.shake()], ["Fright", (q) => [q.recoil(), q.feel("rest")]]].map(([n, f]) => [n, does(f)])));
  const kinds = { random: "Anything", glad: "Surprised", squint: "Squints", spin: "Spins its hands", stare: "Unimpressed", cross: "Annoyed", dizzy: "Dizzy" };
  const row = keys("When clicked", Object.entries(kinds).map(([k, name]) => [name, (b) => { choose(row, b); for (const l of live) if (l.rig) l.rig.onpoke = k; const q = r(); if (!q.here) q.enter(); else { const h = forward(q.shown).head; q.dizzy = 0; q.poke([h[0] + 14, h[1] + 6]); } }, k === "random"]));
  at.append(row, el("p", "soft hint", "Move over it or click it, here and in every picture below."));
  p.begin = () => { p.enter(); };
}
/** a head by itself, that goes through a little play of its own */
function bust(mount, { w = 74, h = 66, u = 2, glass = 15, flat = null, play, x = w / 2, y = h / 2 }) {
  const q = new Rig({ w, h: 120, glass }), top = 76 - y, pose = { ...REST(x), hx: x, hy: 76, gx: 0.04, gy: 0.08 };
  Object.assign(q.q, solve(pose), { up: 0, rail: 0 }); Object.assign(q, { pose, here: true, on: 1, whim() { this.calm = 0.2; this.add(play(this)); }, calm: 0.2 });
  let draw, node;
  if (flat) { node = document.createElementNS(NS, "svg"); node.setAttribute("viewBox", `0 ${top} ${w} ${h}`); draw = () => { node.innerHTML = drawFlat(q, flat); }; }
  else { node = el("canvas"); [node.width, node.height] = [w, h]; const art = new Art(w, 120), g = node.getContext("2d"); draw = () => { art.clear(); drawPixels(art, q); g.putImageData(art.img, 0, -top); }; }
  node.style.cssText = `width:${w * u}px;height:${h * u}px`; mount.append(node);
  const p = { slow: 1, bust: q, frame(dt) { q.step(dt); draw(); } }; node.player = p; live.push(p); seen.observe(node); return q;
}
const say = (q, time) => Array.from({ length: Math.round(time / 0.17) }, (_, i) => [q.do(() => { q.voice = i % 7 === 6 ? 0 : 0.55 + Math.random() * 0.45; }), q.wait(0.17)]);
// ---------------------------------------------------------------- how much eye, how much clock
{
  const at = document.querySelector("#faces");
  const play = (q) => { const aim = [q.w + 60, 150, 10, 10]; return [q.feel("rest"), q.wait(0.7), say(q, 1.7), q.look([q.w + 60, 150], 0.18), q.do(() => { q.aim = aim; q.hands = "point"; q.mood = "focus"; }), q.turned([q.w + 60, 150], { much: 0.7 }), q.wait(1), q.do(() => { q.aim = null; q.hands = "up"; q.mood = "happy"; q.gaze = null; }), q.back({ pace: 0.5, least: 0.3 }), q.wait(1.2), q.do(() => { q.hands = "time"; q.mood = "narrow"; }), q.wait(1.1), q.feel("wide"), q.wait(0.8)]; };
  for (const [name, what, glass] of [["More clock", "The hands are long and easy to read, the eye is small.", 12.2], ["Even", "Used on this page. The eye can say something, and the hands still look like hands.", 15], ["More eye", "The eye is the largest, but the hands are only stubs.", 17.6]]) {
    const f = el("figure", glass === 15 ? "mine" : ""), row = el("div", "sizes"); f.append(row); at.append(f);
    bust(row, { u: 3, w: 84, h: 78, glass, play }); const small = el("div", "small"); row.append(small); bust(small, { u: 1.5, w: 84, h: 70, glass, play }); bust(small, { u: 0.9, w: 84, h: 70, glass, play, flat: "dark" });
    f.append(el("figcaption", "", `<b>${name}</b>${what}`));
  }
}
// ---------------------------------------------------------------- what its eye does
{
  const at = document.querySelector("#eyes"), hold = (m, t = 2.1) => (q) => [q.feel("rest"), q.wait(0.8), q.feel(m), q.wait(t)];
  const all = [["Talks", "The ring is the wave of its words.", (q) => [say(q, 2), q.wait(0.9)]], ["Whispers", "Small and soft.", (q) => [q.feel("rest"), q.wait(0.7), q.feel("whisper"), say(q, 1.8), q.wait(0.4)]],
    ["Looks", "The eye first, the head after it.", (q) => [[-1, 0.5], [1, -0.4], [0.7, 1]].map(([x, y]) => { const p = [q.w / 2 + x * 90, 76 + y * 70]; return [q.look(p, 0.24), q.turned(p, { much: 0.78, pace: 0.4 }), q.wait(0.8)]; }).concat([q.look(null, 0.2), q.back({ pace: 0.4 }), q.wait(0.5)])],
    ["Points", "Small and sharp.", (q) => { const p = [q.w / 2 - 70, 140]; return [q.feel("rest"), q.look(null, 0.1), q.do(() => { q.hands = "time"; q.aim = null; }), q.back({ pace: 0.4 }), q.wait(0.8), q.look(p, 0.2), q.do(() => { q.aim = [...p, 4, 4]; q.hands = "point"; q.mood = "focus"; }), q.turned(p, { much: 0.72, pace: 0.4 }), q.wait(1.6)]; }],
    ["Expects", "You are nearly there.", hold("keen")], ["Yay", "Closes happily. Only when something went really well.", hold("joy")], ["Pleased", "", hold("happy")], ["Surprised", "", hold("wide", 1.4)], ["Suspicious", "", hold("narrow")], ["Cross", "", hold("cross")], ["Unimpressed", "", hold("flat")],
    ["Waits for you", "A hand runs round.", hold("think", 3.4)], ["A mistake", "The picture jumps.", (q) => [q.wait(1), q.do(() => { q.eye.glitch = 1; }), q.wait(0.9), q.do(() => { q.eye.glitch = 0.7; }), q.wait(0.9)]],
    ["Blinks", "By itself, never on a beat.", (q) => [q.do(() => q.blink(Math.random() < 0.3 ? 2 : 1)), q.wait(1.2 + Math.random())]], ["On and off", "", (q) => [q.do(() => { q.on = 1; }), q.wait(1.8), q.do(() => { q.on = 0; }), q.wait(1)]]];
  for (const [name, what, play] of all) { const f = el("figure"); bust(f, { play, w: 72, h: 64 }); f.append(el("figcaption", "", `<b>${name}</b>${what}`)); at.append(f); }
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
  for (const [mount, name, u, bubble] of [[left, "min", 1.7, 340], [right, "phone", 1, 280]]) {
    let theme = "dark"; const img = (n) => `img/d-${name}${theme === "light" ? "light" : ""}-${n}.webp`;
    const p = new Player(mount, { view: VIEWS[name], u, flat: "dark", img, bubble }); window[name] = p;
    const set = (t, b) => { choose(row, b); const i = p.at ?? 1; p.flat = theme = t; p.hold = null; p.id = null; p.build(); p.fit(); p.picture(p.view.steps[i].img); p.step(i); };
    const row = keys("Theme", [["Dark", (b) => set("dark", b), true], ["Light", (b) => set("light", b), false]]); p.theme = (t) => set(t, row.querySelectorAll("button")[t === "dark" ? 0 : 1]);
    mount.append(stepsRow(p), row, controls(p)); p.picture("goal"); p.begin = () => p.play();
  }
}
// (its words are measured, so the letters have to be there first)
let before = performance.now(), tick = 0, lettered = false;
Promise.race([Promise.all(["20px Tiny5", "11px Silk", "550 18px Inter", "750 18px Inter"].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))]).then(() => { lettered = window.lettered = true; });
requestAnimationFrame(function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - before) / 1000); before = now; tick++;
  if (window.frozen || !lettered) return;
  for (const [i, p] of live.entries()) { if (!p.on) continue; if (p.slow) { p.due = (p.due ?? 0) + dt; if ((tick + i) % (p.slow * 2) === 0) { p.frame(p.due); p.due = 0; } } else p.frame(dt); }
});
