// The PC engine's plate layout (engine/plate_engine.py), ported line for line so the phone shows what the PC
// will build: the same sizes, outlines, fitting, shrinking, wrapping, decorations and messages. Letter widths
// come from metrics.json (made from the PC's fonts by engine/make_phone_metrics.py). Keep the two in step.
"use strict";
(function () {
  const SIZES = {
    "Keyring":     { L: 70,  W: 30, fixing: "hole",  material: "PLA" },
    "Luggage tag": { L: 105, W: 45, fixing: "slot",  material: "PETG" },
    "Desk plaque": { L: 130, W: 45, fixing: "stand", material: "PLA" },
  };
  const SHAPES = ["Rounded rectangle", "Rectangle", "Oval", "Trapezoid"];
  const MATERIALS = ["PLA", "PETG"], LETTERING = ["Raised", "Flush"], FACE_DOWN = ["Back", "Front"];
  const BORDERS = ["None", "Border"];
  const PALETTE = { Black: "#000000", White: "#FFFFFF", Grey: "#8E9089", Red: "#C12E1F",
                    Yellow: "#F4EE2A", Orange: "#FF6A13", Blue: "#0A2989", Green: "#00AE42" };
  const PLATE_DEFAULTS = { size: "Keyring", shape: "Rounded rectangle", material: "", lettering: "Raised",
                           face_down: "Back", border: "None" };
  const EDGE = 0.9, GAP = 0.8, KEEP_OUT = 0.6;

  // ---------------------------------------------------------------- fonts (measurements only)
  class Font {
    constructor(table, missing) { this.t = table; this.missing = missing; }
    has(ch) { return ch in this.t; }
    measure(text, h) {  // [advance, ink x0, ink x1, ink y0, ink y1] in mm, from the start on the baseline
      let x = 0, ink = [Infinity, -Infinity, Infinity, -Infinity];
      for (const ch of text) {
        const m = this.t[ch];
        if (m) {
          if (ch !== " ") ink = [Math.min(ink[0], x + m[1]), Math.max(ink[1], x + m[2]), Math.min(ink[2], m[3]), Math.max(ink[3], m[4])];
          x += m[0];
        } else x += this.missing;
      }
      if (ink[0] === Infinity) ink = [0, 0, 0, 0];
      return [x * h, ink[0] * h, ink[1] * h, ink[2] * h, ink[3] * h];
    }
  }

  // ---------------------------------------------------------------- outline maths (tool/plate_core.py)
  function shapeParams(size, shape) {
    const W = size.W, r2 = v => Math.round(v * 100) / 100;
    if (shape === "Rectangle") return [0, 1];
    if (shape === "Oval") return [0, W / 2 - 0.05];
    if (shape === "Trapezoid") return [r2(0.12 * W), r2(0.08 * W)];
    return [0, r2(0.1 * W)];
  }

  function outline(L, W, taper, r, nArc = 12) {
    const pts = [[-L / 2, -(W / 2 - taper)], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2 - taper]];
    const out = [];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = a => Math.hypot(a[0], a[1]);
    for (let i = 0; i < 4; i++) {
      const p = pts[i], a = pts[(i + 3) % 4], b = pts[(i + 1) % 4];
      let u = sub(a, p), v = sub(b, p);
      u = [u[0] / len(u), u[1] / len(u)]; v = [v[0] / len(v), v[1] / len(v)];
      const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2;
      let bis = [u[0] + v[0], u[1] + v[1]]; bis = [bis[0] / len(bis), bis[1] / len(bis)];
      const c = [p[0] + bis[0] * r / Math.sin(half), p[1] + bis[1] * r / Math.sin(half)];
      const d = r / Math.tan(half);
      const t0 = [p[0] + u[0] * d, p[1] + u[1] * d], t1 = [p[0] + v[0] * d, p[1] + v[1] * d];
      const a0 = Math.atan2(t0[1] - c[1], t0[0] - c[0]);
      let a1 = Math.atan2(t1[1] - c[1], t1[0] - c[0]);
      while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
      while (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
      for (let k = 0; k < nArc; k++) {
        const t = a0 + (a1 - a0) * k / (nArc - 1);
        out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]);
      }
    }
    return out;
  }

  function insideDepth(poly, x, y) {  // distance inside the (convex, anticlockwise) outline, negative outside
    let d = Infinity, inside = true;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const abx = b[0] - a[0], aby = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * abx + (y - a[1]) * aby) / Math.max(abx * abx + aby * aby, 1e-12)));
      d = Math.min(d, Math.hypot(x - (a[0] + t * abx), y - (a[1] + t * aby)));
      if (abx * (y - a[1]) - aby * (x - a[0]) < -1e-9) inside = false;
    }
    return inside ? d : -d;
  }

  function xLimit(poly, ys, margin, side) {
    let lo = Infinity, hi = -Infinity;
    for (const p of poly) { lo = Math.min(lo, p[0]); hi = Math.max(hi, p[0]); }
    const n = Math.floor((hi - lo) / 0.05);
    const ok = i => ys.every(y => insideDepth(poly, lo + i * 0.05, y) >= margin);
    if (side < 0) { for (let i = 0; i < n; i++) if (ok(i)) return lo + i * 0.05; }
    else { for (let i = n - 1; i >= 0; i--) if (ok(i)) return lo + i * 0.05; }
    return 0;
  }

  function fixings(sizeName, L, W) {
    const f = SIZES[sizeName].fixing, s = W / 30;
    if (f === "hole") return { kind: "hole", x: -L / 2 + 5.5, r: 2.5, keepOut: [["circle", -L / 2 + 5.5, 0, 2.5, "fb"]], lead: -L / 2 + 11 };
    if (f === "slot") {
      const x = -L / 2 + 7.5, w = 5, ln = 18;
      return { kind: "slot", x, w, ln, keepOut: [["box", x - w / 2, -ln / 2, x + w / 2, ln / 2, "fb"]], lead: x + w / 2 + 3.5 };
    }
    const magx = L / 2 - 14 * s, magd = 10.4;
    return { kind: "stand", magx, magd, keepOut: [["circle", magx, 0, magd / 2, "b"], ["circle", -magx, 0, magd / 2, "b"]], lead: -L / 2 + 6 * s };
  }

  // ---------------------------------------------------------------- order helpers
  function linesOf(text, keepCase) {
    if (Array.isArray(text)) text = text.filter(t => String(t).trim()).join(" / ");
    const out = String(text ?? "").split("|").map(p => p.trim()).filter(Boolean);
    return keepCase ? out : out.map(p => p.toUpperCase());
  }
  const fieldDef = (design, key) => design.fields.find(f => f.key === key) || { key };
  function fieldText(design, fields, key) {
    const f = fieldDef(design, key);
    let v = fields[key] ?? "";
    if (f.type === "nations") v = (Array.isArray(v) ? v : String(v).split("/")).map(x => String(x).trim()).filter(Boolean).join(" / ");
    return linesOf(v, f.keep_case);
  }
  function decorNames(designs) { return designs.decorations.flatMap(([, g]) => g.map(e => e[0])); }
  function decorEntry(designs, name) {
    const want = String(name || "").trim().toLowerCase();
    for (const [, g] of designs.decorations) for (const e of g) if (e[0].toLowerCase() === want) return e;
    return null;
  }
  function plateOf(order) {
    const p = { ...PLATE_DEFAULTS };
    for (const [k, v] of Object.entries(order.plate || {})) if (v) p[k] = v;
    if (!p.material) p.material = SIZES[p.size].material;
    return p;
  }
  function validate(order, designs) {
    const d = designs.byId[order.design];
    if (!d) return [`Unknown design: ${order.design}`];
    const errors = [], fields = order.fields || {};
    for (const f of d.fields) {
      const lines = fieldText(d, fields, f.key);
      if (f.required && !lines.length) errors.push(`${f.label} is empty`);
      if (lines.length > (f.max_lines || 1) && !["choice", "nations", "decoration"].includes(f.type))
        errors.push(`${f.label}: at most ${f.max_lines || 1} line(s)`);
    }
    const p = plateOf(order);
    if (p.face_down === "Front" && p.lettering === "Raised") errors.push("Front face down needs flush lettering");
    return errors;
  }
  function coloursOf(design, order) {
    const c = {};
    for (const [k, , d] of design.colours) c[k] = d;
    for (const [k, v] of Object.entries(order.colours || {})) if (v in PALETTE && k in c) c[k] = v;
    return c;
  }
  function title(order, designs) {  // as the PC names an order: required fields and the first name, no phone numbers
    const d = designs.byId[order.design];
    if (!d) return "?";
    const keys = d.fields.filter(f => f.required || f.key === "first").map(f => f.key);
    return keys.map(k => fieldText(d, order.fields || {}, k).join(" ")).filter(Boolean).join(" ") || "(no name)";
  }

  // ---------------------------------------------------------------- layout
  class Plate {
    constructor(p) {
      this.p = p;
      this.size = SIZES[p.size];
      this.L = this.size.L; this.W = this.size.W;
      this.s = this.W / 30;
      this.k = p.shape === "Trapezoid" ? 0.86 : 1;
      [this.taper, this.r] = shapeParams(this.size, p.shape);
      this.outline = outline(this.L, this.W, this.taper, this.r);
      this.border = p.border !== "None";
      this.bi = 0.8 * this.s; this.bw = 1.0 * this.s;
      const g = this.border ? this.bi + this.bw + 0.4 * this.s : 0;
      this.f = (this.W - 2 * g) / this.W;
      this.sk = this.s * this.k * this.f;
      this.textOutline = g ? outline(this.L - 2 * g, this.W - 2 * g, this.taper * this.f, Math.max(this.r - g, 0.5)) : this.outline;
      this.fix = fixings(p.size, this.L, this.W);
      this.keepOut = this.fix.keepOut; this.lead = this.fix.lead;
    }
    span(y0, y1, insetL, insetR) {
      const ys = [y0, (y0 + y1) / 2, y1];
      const left = Math.max(this.lead, xLimit(this.textOutline, ys, Math.max(EDGE, insetL * this.s * this.f), -1));
      const right = xLimit(this.textOutline, ys, Math.max(EDGE, insetR * this.s * this.f), +1);
      return [left, right];
    }
  }

  class Placed {
    constructor(id, colour, fontKey, face = "front") {
      Object.assign(this, { id, colour, fontKey, face, lines: [], box: null });
    }
    setBox(fnt) {
      const xs = [], ys = [];
      for (const [text, x, b, h, align] of this.lines) {
        const [adv, x0, x1, y0, y1] = fnt.measure(text, h);
        const off = { left: 0, right: -adv, center: -adv / 2 }[align];
        xs.push(x + off + x0, x + off + x1); ys.push(b + y0, b + y1);
      }
      this.box = xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null;
    }
  }

  function splitWords(text, k) {
    const w = text.split(/\s+/);
    let best = [text], bestLen = Infinity;
    const rec = (start, left, parts) => {
      if (left === 1) {
        const all = [...parts, w.slice(start).join(" ")];
        const longest = Math.max(...all.map(p => p.length));
        if (longest < bestLen) { best = all; bestLen = longest; }
        return;
      }
      for (let c = start + 1; c <= w.length - left + 1; c++) rec(c, left - 1, [...parts, w.slice(start, c).join(" ")]);
    };
    rec(0, k, []);
    return best;
  }
  function splitBalanced(line) {
    const w = line.split(/\s+/);
    if (w.length < 2) return [line];
    let best = 1, bestLen = Infinity;
    for (let i = 1; i < w.length; i++) {
      const l = Math.max(w.slice(0, i).join(" ").length, w.slice(i).join(" ").length);
      if (l < bestLen) { best = i; bestLen = l; }
    }
    return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
  }
  function baselines(n, h, step, y, valign) {
    const d = step * h, out = [];
    for (let i = 0; i < n; i++) {
      if (valign === "bottom") out.push(y + (n - 1 - i) * d);
      else if (valign === "top") out.push(y - h - i * d);
      else if (valign === "middle") out.push(y - (h - (n - 1) * d) / 2 - i * d);
      else out.push(y - i * d);
    }
    return out;
  }
  const decorGap = g => Math.max(1.2 * GAP, 0.3 * g);
  const pct = v => `${Math.round(v * 100)}%`;
  const fmt = v => String(Math.round(v * 10) / 10);

  class Layout {
    constructor(order, designs, fonts) {
      this.designs = designs; this.fonts = fonts;
      this.design = designs.byId[order.design];
      this.fields = order.fields || {};
      this.p = plateOf(order);
      this.plate = new Plate(this.p);
      this.colours = coloursOf(this.design, order);
      this.placed = []; this.notes = []; this.problems = [];
      this.decor = this.decorChoice();
      this.reserve = null;
      for (const el of this.design.elements) {
        const kind = el.type || "text";
        const beside = this.decor && this.decor.mode !== "back" && el.id === this.decor.target;
        if (beside) this.reserveForDecor(el);
        if (kind === "stack") this.placeStack(el);
        else if (kind === "glyphs") {
          const n = parseInt(String(this.fields[el.count] ?? "0").replace(/\D/g, ""), 10) || 0;
          if (n) this.placeText(el.id, Array(n).fill(el.glyph), el, "Stars");
        } else {
          const lines = fieldText(this.design, this.fields, el.field);
          if (lines.length) this.placeText(el.id, lines, el, fieldDef(this.design, el.field).label);
        }
        if (beside) { this.reserve = null; this.placeDecor(el.id); }
      }
      this.placeBack();
    }
    font(key) { return this.fonts[key]; }

    decorChoice() {
      const spec = this.design.decor, name = String(this.fields.decor || "").trim();
      if (!spec || !name || name.toLowerCase() === "none") return null;
      const e = decorEntry(this.designs, name);
      if (!e) return null;
      const pf = fieldDef(this.design, "decor_place");
      const place = this.fields.decor_place || pf.default || Object.keys(spec.places)[0];
      const mode = spec.places[place] ?? Object.values(spec.places)[0];
      return { char: String.fromCodePoint(parseInt(e[1], 16)), name: e[0], mode, target: spec.target,
               size: spec.size ?? 0.8, min: e[2] ?? 3 };
    }
    decorHint() { return this.decor && this.decor.mode !== "back" ? `, or put the ${this.decor.name.toLowerCase()} on the back` : ""; }
    tooFine(g, limit) {
      const d = this.decor;
      if (Math.max(g, d.min) <= limit + 1e-6) return false;
      const where = d.mode !== "back" ? "choose On the back, or another symbol" : "choose another symbol";
      this.problems.push(`The ${d.name.toLowerCase()} is too fine to print smaller than ${d.min} mm and there is only room for ${limit.toFixed(1)} mm here: ${where}`);
      return true;
    }
    firstH(el) { return (el.type === "stack" ? el.lines[0].h : el.h) * this.plate.sk; }
    reserveForDecor(el) {
      const d = this.decor;
      const g = Math.min(Math.max(d.size * this.firstH(el), d.min), this.firstH(el));
      const [, x0, x1] = this.font("symbol").measure(d.char, g);
      const r = (x1 - x0) + decorGap(g) + 0.3 * GAP;
      this.reserve = { left: ["left", "both"].includes(d.mode) ? r : 0, right: ["right", "both"].includes(d.mode) ? r : 0 };
    }
    placeDecor(target) {
      const d = this.decor;
      const pieces = this.placed.filter(p => p.box && (p.id === target || p.id.startsWith(target + "_")));
      if (!pieces.length) { this.notes.push(`No decoration: its ${target} line is empty`); return; }
      const box = [Math.min(...pieces.map(p => p.box[0])), Math.min(...pieces.map(p => p.box[1])),
                   Math.max(...pieces.map(p => p.box[2])), Math.max(...pieces.map(p => p.box[3]))];
      const top = pieces[0].lines[0][3];
      if (this.tooFine(d.size * top, top)) return;
      const g = Math.max(d.size * top, d.min);
      const fnt = this.font("symbol");
      const [, x0, x1, y0, y1] = fnt.measure(d.char, g);
      const b = (box[1] + box[3]) / 2 - (y0 + y1) / 2;
      const sides = { both: ["left", "right"], left: ["left"], right: ["right"] }[d.mode];
      for (const side of sides) {
        const x = side === "left" ? box[0] - decorGap(g) - x1 : box[2] + decorGap(g) - x0;
        const p = new Placed(`decor_${side}`, "decor", "symbol");
        p.lines = [[d.char, x, b, g, "left"]];
        p.setBox(fnt);
        const [left, right] = this.plate.span(p.box[1], p.box[3], 1.2, 1.2);
        const clash = this.placed.some(o => o.face === "front" && o.box && !pieces.includes(o)
          && o.box[0] < p.box[2] + GAP / 2 && p.box[0] < o.box[2] + GAP / 2
          && o.box[1] < p.box[3] + GAP / 2 && p.box[1] < o.box[3] + GAP / 2);
        if (p.box[0] < left - 0.05 || p.box[2] > right + 0.05 || clash) {
          this.problems.push(`No room for the ${d.name.toLowerCase()} ${side} of the text: choose another place`);
          continue;
        }
        this.placed.push(p);
      }
    }
    room(y0, y1, el, anchor, me) {
      let [left, right] = this.plate.span(y0, y1, anchor !== "right" ? (el.inset ?? 1.2) : 1.2, anchor === "right" ? (el.inset ?? 1.2) : 1.2);
      const t = this.decor ? this.decor.target : null;
      if (this.reserve && me && (me.id === t || me.id.startsWith(`${t}_`))) { left += this.reserve.left; right -= this.reserve.right; }
      for (const o of this.placed) {
        if (o === me || o.face !== "front" || !o.box) continue;
        if (o.box[1] - GAP < y1 && o.box[3] + GAP > y0) {
          const mid = anchor === "center" ? (left + right) / 2 : (anchor === "left" ? left : right);
          const near = 2.0 * this.plate.sk;
          if (anchor === "left" && o.box[0] > left + near) right = Math.min(right, o.box[0] - GAP);
          else if (anchor === "right" && o.box[2] < right - near) left = Math.max(left, o.box[2] + GAP);
          else if (anchor === "center") {
            if ((o.box[0] + o.box[2]) / 2 >= mid) right = Math.min(right, o.box[0] - GAP);
            else left = Math.max(left, o.box[2] + GAP);
          }
        }
      }
      return [left, right];
    }
    fitLines(lines, h, step, y, valign, el, fnt, me) {
      const xmode = el.x || "left";
      const rows = baselines(lines.length, h, step, y, valign).map((b, i) => {
        const m = fnt.measure(lines[i], h);
        return [lines[i], b, m, this.room(b + m[3], b + m[4], el, xmode, me)];
      });
      const edgeL = Math.max(...rows.map(r => r[3][0])), edgeR = Math.min(...rows.map(r => r[3][1]));
      const out = []; let need = 1;
      for (const [text, b, [adv, x0, x1], [left, right]] of rows) {
        let x;
        if (xmode === "left") { x = edgeL; need = Math.min(need, (right - x) / Math.max(x1, 1e-6)); }
        else if (xmode === "right") { x = edgeR + (adv - x1); need = Math.min(need, (edgeR - left) / Math.max(x1 - x0, 1e-6)); }
        else { x = (left + right) / 2 - ((x0 + x1) / 2 - adv / 2); need = Math.min(need, (right - left) / Math.max(x1 - x0, 1e-6)); }
        out.push([text, x, b, h, xmode]);
      }
      return [out, need];
    }
    placeText(eid, lines, el, label, colour) {
      const sk = this.plate.sk, fkey = el.font || "text", fnt = this.font(fkey);
      const me = new Placed(eid, colour || el.colour, fkey);
      this.placed.push(me);
      let h = el.h * sk, step = el.line_step ?? 1.3;
      const y = (el.y || 0) * sk, valign = el.valign || "baseline";
      let scale = 1, need = 1;
      for (let i = 0; i < 4; i++) {
        [me.lines, need] = this.fitLines(lines, h * scale, step, y, valign, el, fnt, me);
        me.setBox(fnt);
        if (need >= 0.999) break;
        if (el.wrap && lines.length === 1 && lines[0].split(/\s+/).length > 1) {
          lines = splitBalanced(lines[0]);
          h = el.wrap.h * sk; step = el.wrap.line_step ?? step;
          this.notes.push(`${label || eid} split onto two lines`);
          continue;
        }
        scale = Math.max(el.min_scale ?? 0.8, scale * need * 0.995);
      }
      if (need < 0.999) this.problems.push(`${label || eid} is too long for the plate: shorten it${this.decorHint()}`);
      else if (scale < 0.999) this.notes.push(`${label || eid} made smaller (${pct(scale)})`);
      return me;
    }
    placeStack(el) {
      const sk = this.plate.sk;
      const rows = el.lines.map(ln => [ln, fieldText(this.design, this.fields, ln.field)]).filter(([, t]) => t.length);
      if (!rows.length) return;
      const hs = rows.map(([ln]) => ln.h * sk), scales = rows.map(() => 1);
      let placed = [];
      const gap = el.gap ?? 0.5;
      for (let it = 0; it < 3; it++) {
        for (const p of placed) this.placed.splice(this.placed.indexOf(p), 1);
        placed = [];
        let heights = hs.map((h, i) => h * scales[i]);
        let total = heights.reduce((a, b) => a + b, 0) + heights.slice(1).reduce((a, h) => a + gap * h, 0);
        const v = Math.min(1, (el.max_h ?? 24) * sk / total);
        heights = heights.map(h => h * v); total *= v;
        let b = (el.y || 0) * sk + total / 2 - heights[0];
        let done = true;
        rows.forEach(([ln, text], i) => {
          const h = heights[i];
          if (i) b -= gap * h + h;
          const sub = { ...el, h: h / sk, y: b / sk, valign: "baseline", min_scale: ln.min_scale ?? 0.7 };
          const fkey = ln.font || "text", fnt = this.font(fkey);
          const me = new Placed(`${el.id}_${ln.field}`, ln.colour, fkey);
          let need;
          [me.lines, need] = this.fitLines([text.join(" ")], h, 1.3, b, "baseline", sub, fnt, me);
          me.setBox(fnt);
          this.placed.push(me); placed.push(me);
          if (need < 0.999) {
            let nw = scales[i] * need * 0.995;
            if (nw < (ln.min_scale ?? 0.7)) nw = ln.min_scale ?? 0.7;
            if (nw < scales[i] - 1e-3) { scales[i] = nw; done = false; }
          }
        });
        if (done) break;
      }
      rows.forEach(([ln], i) => {
        const me = placed[i], lab = fieldDef(this.design, ln.field).label || ln.field;
        const [left, right] = this.room(me.box[1], me.box[3], { ...el }, el.x || "left", me);
        if (me.box[0] < left - 0.05 || me.box[2] > right + 0.05) this.problems.push(`${lab} is too long for the plate: shorten it${this.decorHint()}`);
        else if (scales[i] < 0.999) this.notes.push(`${lab} made smaller (${pct(scales[i])})`);
      });
    }
    placeBack() {
      const back = this.designs.back || {};
      const lines = fieldText(this.design, this.fields, back.field || "back");
      const decor = this.decor && this.decor.mode === "back" ? this.decor : null;
      if (!lines.length && !decor) return;
      const pl = this.plate, s = pl.s, L = pl.L, W = pl.W;
      const stand = pl.size.fixing === "stand";
      const freeL = stand ? -L / 2 + 16 * s : pl.lead, freeR = stand ? L / 2 - 16 * s : L / 2 - 2 * s;
      const sym = this.font("symbol");
      if (!lines.length) {
        let g = (W - 2 * pl.taper - 8 * s) * 0.85;
        let [, x0, x1] = sym.measure(decor.char, g);
        g *= Math.min(1, 0.6 * (freeR - freeL) / Math.max(x1 - x0, 1e-6));
        if (this.tooFine(g, g)) return;
        let y0, y1;
        [, x0, x1, y0, y1] = sym.measure(decor.char, g);
        const p = new Placed("decor_back", "decor", "symbol", "back");
        p.lines = [[decor.char, (freeL + freeR) / 2 - (x0 + x1) / 2, -(y0 + y1) / 2, g, "left"]];
        this.placed.push(p);
        return;
      }
      const fitted = (fl, fr) => {
        const options = [lines];
        if (lines.length === 1) for (const k of [2, 3, 4]) if (lines[0].split(/\s+/).length >= k) options.push(splitWords(lines[0], k));
        return options.map(ls => this.fitBack(ls, fl, fr)).reduce((a, b) => (b[0] > a[0] ? b : a));
      };
      let [h, rows, shrunk] = fitted(freeL, freeR);
      let g = 0;
      if (decor) {
        const n = rows.length;
        g = Math.max(Math.min(h * (1 + (n - 1) * 1.36), 9 * s) * 0.8, decor.min);
        const [, x0, x1] = sym.measure(decor.char, g);
        const r = (x1 - x0) + decorGap(g) + 0.3 * GAP;
        const ys = [-g / 2, -g / 4, 0, g / 4, g / 2];
        const symL = Math.max(freeL, xLimit(pl.outline, ys, EDGE + 0.3, -1));
        const symR = Math.min(freeR, xLimit(pl.outline, ys, EDGE + 0.3, +1));
        [h, rows, shrunk] = fitted(symL + r, symR - r);
      }
      if (rows.length > lines.length) this.notes.push(`Back text wrapped onto ${rows.length} lines`);
      if (shrunk) this.notes.push("Back text made smaller");
      const me = new Placed("back", back.colour || "back", "text", "back");
      me.lines = rows.map(([t, b, x]) => [t, x, b, h, "center"]);
      me.setBox(this.font("text"));
      this.placed.push(me);
      if (decor) {
        const box = me.box, roomH = W - 2 * pl.taper - 8 * s;
        if (this.tooFine(Math.min(g, (box[3] - box[1]) * 1.1), roomH)) return;
        g = Math.min(Math.max(Math.min(g, (box[3] - box[1]) * 1.1), decor.min), roomH);
        const [, x0, x1, y0, y1] = sym.measure(decor.char, g);
        const b = (box[1] + box[3]) / 2 - (y0 + y1) / 2;
        for (const side of ["left", "right"]) {
          const x = side === "left" ? box[0] - decorGap(g) - x1 : box[2] + decorGap(g) - x0;
          const p = new Placed(`decor_back_${side}`, "decor", "symbol", "back");
          p.lines = [[decor.char, x, b, g, "left"]];
          this.placed.push(p);
        }
      }
    }
    fitBack(lines, freeL, freeR) {
      const pl = this.plate, s = pl.s, W = pl.W, n = lines.length;
      const avail = W - 2 * pl.taper - 8 * s;
      let h = Math.min(9 * s, avail / (1 + (n - 1) * 1.36));
      const fnt = this.font("text"), start = h;
      let rows = [];
      for (let it = 0; it < 6; it++) {
        const bs = baselines(n, h, 1.36, 0, "middle");
        let need = 1; rows = [];
        lines.forEach((t, i) => {
          const b = bs[i];
          const [adv, x0, x1, y0, y1] = fnt.measure(t, h);
          const ys = [-(b + y0), -(b + y1)];
          ys.push((ys[0] + ys[1]) / 2);
          let left = Math.max(freeL, xLimit(pl.outline, ys, EDGE + 0.3, -1));
          const right = Math.min(freeR, xLimit(pl.outline, ys, EDGE + 0.3, +1));
          for (const z of pl.keepOut) if (z[5]?.includes?.("b") && z[0] === "box" && z[3] < 0) left = Math.max(left, z[3] + KEEP_OUT);
          rows.push([t, b, (left + right) / 2 - ((x0 + x1) / 2 - adv / 2)]);
          need = Math.min(need, (right - left) / Math.max(x1 - x0, 1e-6));
        });
        if (need >= 0.999) break;
        h *= need * 0.995;
      }
      return [h, rows, h < start * 0.999];
    }
  }

  function prepare(designs, metrics) {
    designs.byId = Object.fromEntries(designs.designs.map(d => [d.id, d]));
    return { text: new Font(metrics.text, metrics.missing), symbol: new Font(metrics.symbol, metrics.missing) };
  }

  window.Plates = { SIZES, SHAPES, MATERIALS, LETTERING, FACE_DOWN, BORDERS, PALETTE, PLATE_DEFAULTS,
                    Layout, prepare, validate, plateOf, coloursOf, fieldText, fieldDef, decorNames, decorEntry,
                    title, outline, linesOf };
})();
