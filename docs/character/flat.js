/* The same three, flat, for the minimal look: same poses, no metal. */
const F = { deep: "#161130", dark: "#211a43", body: "#4b3f80", light: "#8375bd", text: "#f5f2ff", red: "#ff6b68", ice: "#8ce8ff", green: "#8fe69e" };
const pt = (cx, cy, r, deg) => [cx + Math.sin((deg * Math.PI) / 180) * r, cy - Math.cos((deg * Math.PI) / 180) * r].map((n) => n.toFixed(2));
const disc = (x, y, r, fill, more = "") => `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${Math.max(0, r).toFixed(2)}" fill="${fill}" ${more}/>`;
const stroke = (d, c, w, more = "") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;

const flatClock = (cx, cy, R, p, t, state) => {
  const k = R / 34, lens = 15.5 * k, sec = Math.floor(t) % 12, here = state === "cross" ? (12 - sec) % 12 : sec;
  let s = disc(cx, cy, R, F.body) + disc(cx, cy, R - 5 * k, F.dark);
  for (let i = 0; i < 12; i++) { const [x, y] = pt(cx, cy, 24.5 * k, i * 30); s += `<circle cx="${x}" cy="${y}" r="${((i % 3 ? 1.1 : 1.9) * k).toFixed(2)}" fill="${F.light}" opacity="${((i === here ? 0.25 : 1) * p.lamp).toFixed(2)}"/>`; }
  for (const [deg, len, w] of [[p.hour, 21, 4.4], [p.minute, 26.5, 2.8]]) s += stroke(`M${pt(cx, cy, 14 * k, deg)}L${pt(cx, cy, len * k, deg)}`, F.text, w * k);
  s += disc(cx, cy, lens, F.deep) + disc(cx + p.px * 1.6 * k, cy + p.py * 1.6 * k, 12.6 * k * p.size, F.red, `opacity="${(0.25 + p.glow * 0.3).toFixed(2)}"`);
  return s + disc(cx + p.px * 4.4 * k, cy + p.py * 4.4 * k, 8.2 * k * p.size, F.red, `opacity="${(0.55 + p.glow * 0.45).toFixed(2)}"`) + disc(cx + p.px * 5.6 * k, cy + p.py * 5.6 * k, 2.7 * k * p.size, F.text);
};
const flatIris = (cx, cy, R, p) => {
  const k = R / 22, hole = (3 + p.open * 10.5) * k, x = cx + p.px * 3 * k, y = cy + p.py * 3 * k, n = 7, tw = p.open * 52;
  let s = disc(cx, cy, R, F.light) + disc(cx, cy, R - 4 * k, F.dark), poly = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 360 + tw, [px, py] = pt(x, y, hole, a), [ex, ey] = pt(cx, cy, R - 4.6 * k, a + 38);
    poly.push(`${px} ${py}`);
    s += stroke(`M${px} ${py}L${ex} ${ey}`, F.body, 1.5 * k);
  }
  s += `<path d="M${poly.join("L")}Z" fill="${F.ice}" stroke="${F.ice}" stroke-width="${1.5 * k}" stroke-linejoin="round"/>`;
  return s + disc(x + p.px * 2 * k, y + p.py * 2 * k, Math.min(hole * 0.62, 5.2 * k), F.deep) + disc(x + p.px * 2 * k - 1.4 * k, y + p.py * 2 * k - 1.6 * k, Math.min(hole * 0.2, 1.5 * k), F.text);
};
const flatScreen = (cx, cy, R, p, t) => {
  const k = R / 25, r = 9.6 * k, x = cx + p.dx * 5 * k + p.px * 2 * k, y = cy + p.dy * 5 * k + p.py * 2 * k;
  let s = disc(cx, cy, R, F.light) + disc(cx + p.px * 1.5 * k, cy + p.py * 1.5 * k, R - 4.5 * k, F.deep), d = "";
  if (p.smile > 0.5) return s + stroke(`M${x - r} ${y + 3 * k}A${r} ${r} 0 0 1 ${x + r} ${y + 3 * k}`, F.green, 3.2 * k);
  if (p.lid > 0.5) return s + stroke(`M${x - r} ${y - k}H${x + r}A${r} ${r} 0 0 1 ${x - r} ${y - k}Z`, F.green, 3 * k) + `<path d="M${x - 3 * k} ${y - k}A${3 * k} ${3 * k} 0 0 0 ${x + 3 * k} ${y - k}Z" fill="${F.green}" transform="translate(0 ${1 * k})"/>`;
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2, q = r + p.wave * k * (Math.sin(a * 5 + t * 21) * 1.5 + Math.sin(a * 8 - t * 34));
    d += `${i ? "L" : "M"}${(x + Math.cos(a) * q).toFixed(2)} ${(y + Math.sin(a) * q).toFixed(2)}`;
  }
  return s + stroke(d + "Z", F.green, 2.6 * k) + disc(x, y, 3 * k, F.green);
};
A.flat = (p, t, state) => `<rect x="44" y="-6" width="62" height="13" rx="5" fill="${F.body}"/>${stroke("M62 6V24M88 6V24", F.light, 5)}${flatClock(75, 54, 34, p, t, state)}`;
B.flat = (p) => {
  const [x, y, a] = B.at(p), on = (f) => `${(75 - Math.sin(a) * f).toFixed(2)} ${(11 + Math.cos(a) * f).toFixed(2)}`;
  return `<rect x="48" y="-6" width="54" height="13" rx="5" fill="${F.body}"/>${stroke(`M${on(0)}L${on(94)}`, F.light, 4.5)}${stroke(`M${on(26)}L${on(27)}`, F.text, 8)}${disc(75, 11, 6, F.body)}${disc(75, 11, 2.2, F.text)}${flatIris(x, y, 22, p)}`;
};
C.flat = (p, t) => {
  const [hx, hy] = [66 + p.x, 78 + p.y], elbow = [104 + p.x * 0.4, 42 + p.y * 0.4];
  return `<rect x="16" y="-6" width="118" height="12" rx="5" fill="${F.body}"/><rect x="54" y="2" width="28" height="13" rx="4" fill="${F.light}"/>${stroke(`M66 14L${elbow}L${hx + 8} ${hy - 6}`, F.body, 9)}${stroke(`M60 14C28 34 30 60 ${hx - 12} ${hy - 10}`, F.body, 3)}${disc(...elbow, 3, F.text)}${disc(67, 13, 3, F.text)}${flatScreen(hx, hy, 25, p, t)}`;
};
/** on a phone there is no room to hang: it sits on the text's upper edge, 60 x 46, its foot at the bottom */
A.perch = (p, t, state) => `<rect x="20" y="40" width="20" height="8" rx="2" fill="${F.body}"/>${flatClock(30, 22, 21, p, t, state)}`;
B.perch = (p) => {
  const a = (-p.swing * 2.2 * Math.PI) / 180, [x, y] = [30 - Math.sin(a) * 28, 44 - Math.cos(a) * 28];
  return `${stroke(`M30 44L${x} ${y}`, F.light, 3.4)}<path d="M18 47L22 38H38L42 47Z" fill="${F.body}"/>${disc(30, 43, 1.8, F.text)}${flatIris(x, y, 14.5, p)}`;
};
C.perch = (p, t) => `${stroke(`M42 46L50 33L${34 + p.x * 0.3} ${22 + p.y * 0.4}`, F.light, 5)}<rect x="34" y="42" width="18" height="6" rx="2" fill="${F.body}"/>${disc(50, 33, 1.8, F.deep)}${flatScreen(25 + p.x * 0.3, 20 + p.y * 0.3, 18, p, t)}`;
