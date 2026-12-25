/*
 * What it does with its words, step by step. `c` is the step as it is laid out: say (the bubble comes up),
 * heard(k) (waits until that part of the words is out), point(n) (calmly over to the n-th thing), rest (the things after
 * the first), bots (their cards), show (what must stay readable).
 */
const ACTS = {
  // friendly: at you first, then over to the button
  bots: (r, c) => [c.say, c.heard(0.62), c.point(0), r.feel("focus"), r.wait(0.7), c.rest(), r.glance(0.7)],
  // round the table, and down at your own pile
  goal: (r, c) => [c.say, r.look(c.bots[1], 0.18), r.turned(c.bots[1], { much: 0.6 }), r.wait(0.15), r.look(c.bots[0], 0.18), r.turned(c.bots[0], { much: 0.6 }), c.heard(0.6), c.point(0), r.feel("keen"), c.heard(1), r.feel("happy"), r.wait(0.9), r.feel("focus")],
  // its own hands show the time you are to say
  say: (r, c) => [c.say, c.heard(0.2), r.do(() => { r.hands = [30, 0]; }), c.heard(0.56), c.point(0), r.feel("focus"), r.wait(1), c.rest(), c.heard(1), r.glance(0.6)],
  // the whisper: close up, aside at the bot, back at you
  hit: (r, c) => [r.feel("whisper"), c.say, r.wait(0.3), r.look(middle(c.show[0]), 0.2, 3), r.turned(middle(c.show[0]), { much: 0.5 }), r.wait(0.35), r.look(middle(c.show[1]), 0.35, 3), c.heard(0.62), r.look(null, 0.2, 3), r.back({ pace: 0.5 }), c.heard(0.86), r.feel("wide"), r.wait(0.15), c.point(0), r.feel("focus"), r.wait(1), r.do(() => r.blink(2))],
  // wide eyes, and its hands run backwards
  machine: (r, c) => [r.feel("wide"), c.say, r.look(middle(c.on(0)), 0.15), c.point(0), c.heard(0.35), r.do(() => { r.wind = [1.2, -1]; }), r.wait(1.3), r.feel("rest"), r.look(null, 0.2), r.puzzled(-1, 0.8), r.again()],
  // a mistake: its picture jumps. No, no; and then it really means it (1 of 2)
  report: (r, c) => [r.do(() => { r.eye.glitch = 0.9; r.mood = "cross"; }), c.say, r.look(middle(c.show[0]), 0.2), r.turned(middle(c.show[0]), { much: 0.6 }), c.heard(0.3), r.look(middle(c.show[1]), 0.3), c.heard(0.48), r.look(null, 0.1), r.back({ pace: 0.6 }), r.feel("narrow"), r.shake(), c.heard(0.72), c.point(0), r.tap(2), r.feel("focus"), r.wait(1.1), r.glance(0.6)],
  // Yay: its eye shuts into ^. Then down to the matter
  reported: (r, c) => [r.do(() => { r.mood = "joy"; r.hands = "up"; }), c.say, c.heard(0.3), r.wait(0.35), r.feel("rest"), r.do(() => { r.hands = "time"; }), c.heard(0.4), c.point(0), r.feel("focus"), c.heard(1), r.glance(0.7)],
  "new-rule": (r, c) => [r.do(() => { r.mood = "joy"; r.hands = "up"; }), c.say, r.nod(), c.heard(0.45), r.wait(0.4), r.feel("rest"), c.point(0), r.feel("keen"), c.heard(1), r.wait(0.6), r.glance(0.6)],
  "own-seen": (r, c) => [r.feel("joy"), c.say, c.heard(0.3), r.wait(0.4), r.feel("rest"), c.point(0), r.glance(0.7)],
  end: (r, c) => [r.do(() => { r.mood = "joy"; r.hands = "up"; }), c.say, c.heard(0.45), r.wait(0.3), r.feel("rest"), r.do(() => { r.hands = "time"; }), c.point(0), r.feel("focus"), c.heard(1), r.glance(0.8)],
  // you have won (2 of 2)
  win: (r, c) => [r.feel("wide"), c.say, c.heard(0.2), r.feel("keen"), r.nod(), c.heard(0.72), c.point(0), r.tap(2), r.wait(1), r.feel("keen")],
  // from the card to the reader
  read: (r, c) => [r.feel("keen"), c.say, c.point(0), c.heard(0.42), c.rest(), r.feel("focus"), c.heard(1), r.glance(0.6)],
  // reads it, gets a fright (the only one), and does not want it here
  shred: (r, c) => [r.feel("narrow"), r.look(c.lines[0], 0.16), r.turned(c.lines[0], { much: 0.66 }), c.lines.slice(1, 4).map((p) => r.look(p, 0.17)), r.back({ pace: 0.9 }), c.say, r.recoil(), r.feel("cross"), r.look(null, 0.2), c.heard(0.6), c.point(0), c.heard(1), r.wait(0.9), r.feel("focus"), c.rest(), r.feel("keen")],
  random: (r, c) => [r.feel("happy"), c.say, r.nod(), c.heard(0.42), r.do(() => r.blink()), c.point(0), r.feel("focus"), r.wait(1), r.glance(0.7)],
  // peers at the hatch, its head to one side
  keyhole: (r, c) => [c.say, r.look(middle(c.on(0)), 0.2), r.puzzled(1, 0.3), c.point(0), r.feel("narrow"), r.wait(1), r.feel("keen"), r.wait(0.4), r.glance(0.9)],
  // a hand runs round, as if it went through them all
  settings: (r, c) => [c.say, r.feel("think"), c.heard(0.5), c.point(0), r.feel("focus"), r.wait(0.9), r.feel("happy"), r.glance(0.8), r.feel("rest"), r.again()],
  button: (r, c) => [c.say, c.heard(0.4), c.point(0), r.feel("focus"), c.heard(1), r.feel("flat"), r.glance(1), r.feel("focus")],
  card: (r, c) => [r.feel("whisper"), c.say, r.wait(0.3), r.look([r.w, 40], 0.5, 2), r.look(null, 0.2, 2), c.heard(0.85), r.feel("rest"), c.point(0), r.feel("keen")],
};
