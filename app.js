// Name Plates: a phone order form for the PC's Name Plate Generator.
// Orders stay on this phone (localStorage) until "Send" shares them as one CSV file, which goes into the
// OneDrive "Plate Orders" folder; the PC imports it into its queue. The option lists below must match
// tool/plate_core.py on the PC.
"use strict";

const TIERS = ["Standard", "IPTL", "Domain Director"];
const STARS = { "Standard": 0, "IPTL": 1, "Domain Director": 2 };
const SIZES = {
  "Keyring":     { L: 70,  W: 30, fixing: "hole",  material: "PLA" },
  "Luggage tag": { L: 105, W: 45, fixing: "slot",  material: "PETG" },
  "Desk plaque": { L: 130, W: 45, fixing: "stand", material: "PLA" },
};
const SHAPES = ["Rounded rectangle", "Rectangle", "Oval", "Trapezoid"];
const MATERIALS = ["PLA", "PETG"];
const LETTERING = ["Raised", "Flush"];
const FACE_DOWN = ["Back", "Front"];
const PALETTE = {
  Black: "#000000", White: "#FFFFFF", Grey: "#8E9089", Red: "#C12E1F",
  Yellow: "#F4EE2A", Orange: "#FF6A13", Blue: "#0A2989", Green: "#00AE42",
};
const ELEMENTS = [  // key, label (as the PC's CSV column "<label> colour"), default
  ["plate", "Plate", "Black"], ["name", "Name", "Grey"], ["role", "Role", "Grey"],
  ["nation", "Nationality", "Red"], ["projects", "Projects", "Grey"], ["stars", "Rank stars", "Yellow"],
  ["back", "Back text", "Yellow"],
];
const NATIONS = ["NZL", "AUS", "GBR", "ITA", "USA", "CAN", "IRL", "ZAF", "FRA", "DEU", "ESP", "NLD", "FJI",
  "WSM", "TON", "IND", "PHL", "CHN", "JPN", "KOR"];
const CSV_COLUMNS = ["Surname", "First name", "Role", "Nationality", "Second nationality", "Projects",
  "Back text", "Plate type", "Size", "Shape", "Material", "Lettering", "Face down", "Quantity",
  ...ELEMENTS.map(e => `${e[1]} colour`), "Order ID"];

const KEY_ORDERS = "plates.orders", KEY_LAST = "plates.last";
const $ = s => document.querySelector(s);
const form = $("#form");
let colours = {};
let editingId = null;

// ---------------------------------------------------------------- storage
const loadOrders = () => JSON.parse(localStorage.getItem(KEY_ORDERS) || "[]");
const saveOrders = list => { localStorage.setItem(KEY_ORDERS, JSON.stringify(list)); renderOrders(); };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

// ---------------------------------------------------------------- form
function fillSelect(name, options) {
  const el = form.elements[name];
  el.innerHTML = options.map(o => `<option>${o}</option>`).join("");
}

function buildForm() {
  fillSelect("tier", TIERS);
  fillSelect("size", Object.keys(SIZES));
  fillSelect("shape", SHAPES);
  fillSelect("material", MATERIALS);
  fillSelect("lettering", LETTERING);
  fillSelect("face_down", FACE_DOWN);
  $("#nations").innerHTML = NATIONS.map(n => `<option value="${n}">`).join("");
  $("#colours").innerHTML = ELEMENTS.map(([key, label]) => `
    <div class="colour"><span>${label}</span><div class="chips" data-key="${key}">
      ${Object.entries(PALETTE).map(([n, hex]) =>
        `<button type="button" class="chip" data-colour="${n}" title="${n}" aria-label="${label}: ${n}"
           style="background:${hex}"></button>`).join("")}
    </div></div>`).join("");
  $("#colours").addEventListener("click", e => {
    const b = e.target.closest(".chip");
    if (!b) return;
    setColour(b.parentElement.dataset.key, b.dataset.colour);
    draw();
  });
  form.elements.size.addEventListener("change", () => {
    form.elements.material.value = SIZES[form.elements.size.value].material;
  });
  form.elements.face_down.addEventListener("change", () => {
    if (form.elements.face_down.value === "Front") form.elements.lettering.value = "Flush";
  });
  form.elements.lettering.addEventListener("change", () => {
    if (form.elements.lettering.value === "Raised") form.elements.face_down.value = "Back";
  });
  form.addEventListener("input", draw);
  form.addEventListener("submit", saveOrder);
  $("#clear").addEventListener("click", () => resetForm(true));
}

function setColour(key, name) {
  colours[key] = name;
  document.querySelectorAll(`.chips[data-key="${key}"] .chip`).forEach(c =>
    c.classList.toggle("on", c.dataset.colour === name));
}

function resetForm(keepPlate) {
  const last = JSON.parse(localStorage.getItem(KEY_LAST) || "{}");
  editingId = null;
  $("#save").textContent = "Save order";
  for (const n of ["surname", "first", "role", "nation2", "projects"]) form.elements[n].value = "";
  form.elements.nation1.value = "NZL";
  form.elements.quantity.value = 1;
  const plate = keepPlate ? last.plate || {} : {};
  form.elements.tier.value = "Standard";
  form.elements.size.value = plate.size || "Keyring";
  form.elements.shape.value = plate.shape || "Rounded rectangle";
  form.elements.material.value = plate.material || SIZES[form.elements.size.value].material;
  form.elements.lettering.value = plate.lettering || "Raised";
  form.elements.face_down.value = plate.face_down || "Back";
  form.elements.back.value = plate.back ?? "";
  for (const [key, , def] of ELEMENTS) setColour(key, (last.colours || {})[key] || def);
  draw();
}

function readForm() {
  const f = form.elements;
  return {
    info: {
      surname: f.surname.value.trim(), first: f.first.value.trim(), role: f.role.value.trim(),
      nations: [f.nation1.value.trim().toUpperCase(), f.nation2.value.trim().toUpperCase()],
      projects: f.projects.value.trim(), back: f.back.value.trim(),
      tier: f.tier.value, size: f.size.value, shape: f.shape.value, material: f.material.value,
      lettering: f.lettering.value, face_down: f.face_down.value,
    },
    colours: { ...colours },
    quantity: Math.max(1, Math.min(50, parseInt(f.quantity.value, 10) || 1)),
  };
}

function loadIntoForm(order) {
  const f = form.elements, i = order.info;
  f.surname.value = i.surname; f.first.value = i.first; f.role.value = i.role;
  f.nation1.value = i.nations[0] || ""; f.nation2.value = i.nations[1] || "";
  f.projects.value = i.projects; f.back.value = i.back;
  for (const k of ["tier", "size", "shape", "material", "lettering", "face_down"]) f[k].value = i[k];
  f.quantity.value = order.quantity;
  for (const [key, , def] of ELEMENTS) setColour(key, order.colours[key] || def);
  draw();
}

function problems(o) {
  const i = o.info, out = [];
  if (!i.surname) out.push("Surname is empty");
  if (!i.first) out.push("First name is empty");
  if (!i.role) out.push("Role is empty");
  if (!i.nations[0]) out.push("Nationality is empty");
  if (i.role.split("|").filter(s => s.trim()).length > 2) out.push("Role: at most two lines");
  if (i.projects.split("|").filter(s => s.trim()).length > 2) out.push("Projects: at most two lines");
  if (i.back.split("|").filter(s => s.trim()).length > 4) out.push("Back text: at most four lines");
  if (i.face_down === "Front" && i.lettering === "Raised") out.push("Front face down needs flush lettering");
  return out;
}

function saveOrder(e) {
  e.preventDefault();
  const o = readForm();
  const bad = problems(o);
  if (bad.length) return toast(bad.join(" · "));
  localStorage.setItem(KEY_LAST, JSON.stringify({
    plate: { size: o.info.size, shape: o.info.shape, material: o.info.material, lettering: o.info.lettering,
             face_down: o.info.face_down, back: o.info.back },
    colours: o.colours }));
  const list = loadOrders();
  // an edited order gets a new id, so the PC queues the new version even if the old one was sent
  const record = { id: newId(), created: new Date().toISOString(), sent: false, ...o };
  const at = list.findIndex(x => x.id === editingId);
  if (at >= 0) list[at] = record; else list.unshift(record);
  saveOrders(list);
  toast(`Saved ${o.info.surname.toUpperCase()} ${o.info.first.toUpperCase()}${o.quantity > 1 ? " ×" + o.quantity : ""}`);
  resetForm(true);
}

// ---------------------------------------------------------------- orders list
function renderOrders() {
  const list = loadOrders();
  const unsent = list.filter(o => !o.sent).length;
  $("#badge").hidden = !unsent;
  $("#badge").textContent = unsent;
  $("#orders-empty").hidden = list.length > 0;
  $("#send").disabled = !unsent;
  $("#send").textContent = unsent ? `Send ${unsent} new order${unsent > 1 ? "s" : ""} to OneDrive` : "Nothing new to send";
  $("#orders").innerHTML = list.map(o => {
    const i = o.info;
    const what = [i.size, i.shape, i.tier !== "Standard" ? i.tier : "", i.material,
      o.quantity > 1 ? `×${o.quantity}` : ""].filter(Boolean).join(" · ");
    return `<li data-id="${o.id}">
      <div class="who">${esc(i.surname.toUpperCase())} ${esc(i.first.toUpperCase())}</div>
      <div class="state ${o.sent ? "sent" : "new"}">${o.sent ? "Sent" : "New"}</div>
      <div class="what">${esc(i.role.replace(/\|/g, " "))}${i.projects ? " · " + esc(i.projects.replace(/\|/g, "/")) : ""}<br>${esc(what)}</div>
      <div class="row-actions">
        <button data-act="edit">Edit</button><button data-act="copy">Copy</button>${o.sent ? '<button data-act="resend">Send again</button>' : ""}<button data-act="delete">Delete</button>
      </div></li>`;
  }).join("");
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

$("#orders").addEventListener("click", e => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const id = b.closest("li").dataset.id;
  const list = loadOrders();
  const o = list.find(x => x.id === id);
  if (b.dataset.act === "resend") {  // back to New: the PC skips it if the first send did arrive
    saveOrders(list.map(x => x.id === id ? { ...x, sent: false } : x));
    toast("Marked as new: press Send");
    return;
  }
  if (b.dataset.act === "delete") {
    if (confirm(`Delete the order for ${o.info.surname.toUpperCase()}?` + (o.sent ? " (It has been sent: this only removes it from the phone.)" : ""))) {
      saveOrders(list.filter(x => x.id !== id));
    }
    return;
  }
  loadIntoForm(o);
  if (b.dataset.act === "edit") {
    editingId = id;
    $("#save").textContent = "Save changes";
  } else {
    editingId = null;
    form.elements.surname.value = "";
    form.elements.first.value = "";
    $("#save").textContent = "Save order";
  }
  show("new");
  form.elements.surname.focus();
});

// ---------------------------------------------------------------- sending
function csvCell(v) {
  v = String(v ?? "");
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function toCsv(orders) {
  const rows = [CSV_COLUMNS];
  for (const o of orders) {
    const i = o.info;
    rows.push([i.surname, i.first, i.role, i.nations[0], i.nations[1], i.projects, i.back, i.tier, i.size,
      i.shape, i.material, i.lettering, i.face_down, o.quantity, ...ELEMENTS.map(e => o.colours[e[0]] || e[2]),
      o.id]);
  }
  return "﻿" + rows.map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

async function send() {
  const list = loadOrders();
  const unsent = list.filter(o => !o.sent);
  if (!unsent.length) return;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 13);
  const name = `plate-orders_${stamp}_${unsent.length}.csv`;
  const file = new File([toCsv(unsent)], name, { type: "text/csv" });
  let delivered = false;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      delivered = true;
    } catch (err) {
      if (err.name === "AbortError") return toast("Not sent");
    }
  }
  if (!delivered) {  // no file sharing here: download it, to move into OneDrive > Plate Orders
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast("Downloaded: move it into OneDrive > Plate Orders");
  } else {
    toast(`Sent ${unsent.length} order${unsent.length > 1 ? "s" : ""}`);
  }
  const ids = new Set(unsent.map(o => o.id));
  saveOrders(list.map(o => ids.has(o.id) ? { ...o, sent: true, sentAt: new Date().toISOString() } : o));
}
$("#send").addEventListener("click", send);

// ---------------------------------------------------------------- preview
const canvas = $("#preview"), ctx = canvas.getContext("2d");
const probe = document.createElement("canvas").getContext("2d");
const FONT = '"Arial Narrow", "sans-serif-condensed", "Roboto Condensed", "Liberation Sans Narrow", sans-serif';
const CAP = 0.716;  // cap height per em of the font

function shapeParams(size, shape) {
  const W = size.W;
  if (shape === "Rectangle") return [0, 1];
  if (shape === "Oval") return [0, W / 2 - 0.05];
  if (shape === "Trapezoid") return [0.12 * W, 0.08 * W];
  return [0, 0.1 * W];
}

function outlinePath(L, W, taper, r) {  // in mm, y up
  const p = [[-L / 2, -(W / 2 - taper)], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2 - taper]];
  const path = new Path2D();
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(p[3], p[0]);
  path.moveTo(...start);
  for (let i = 0; i < 4; i++) path.arcTo(...p[i], ...p[(i + 1) % 4], r);
  path.closePath();
  return path;
}

function insideBy(path, x, y, m) {
  for (let a = 0; a < 16; a++) {
    const t = a * Math.PI / 8;
    if (!probe.isPointInPath(path, x + m * Math.cos(t), y + m * Math.sin(t))) return false;
  }
  return probe.isPointInPath(path, x, y);
}

function xLimit(path, L, ys, m, side) {
  let best = null;
  for (let x = -L / 2; x <= L / 2; x += 0.1) {
    if (ys.every(y => insideBy(path, x, y, m))) {
      if (side < 0) return x;
      best = x;
    }
  }
  return best ?? 0;
}

const lines = s => (s || "").split("|").map(t => t.trim().toUpperCase()).filter(Boolean);

function draw() {
  const o = readForm(), i = o.info, c = { ...o.colours };
  for (const [k, , d] of ELEMENTS) c[k] = PALETTE[c[k] || d];
  const size = SIZES[i.size], L = size.L, W = size.W;
  const s = W / 30, k = i.shape === "Trapezoid" ? 0.86 : 1, sk = s * k;
  const [taper, r] = shapeParams(size, i.shape);
  const path = outlinePath(L, W, taper, r);
  const lead = size.fixing === "hole" ? -L / 2 + 11 : size.fixing === "slot" ? -L / 2 + 13.5 : -L / 2 + 6 * s;
  const top = 12.6 * sk, bottom = -12.5 * sk;
  const textX = Math.max(lead, xLimit(path, L, [top, bottom], 1.2 * s, -1));
  const projX = xLimit(path, L, [bottom, -4 * sk], 2 * s, 1);
  const starX = xLimit(path, L, [12.85 * sk, 7 * sk], 1.5 * s, 1);

  const sc = Math.min((canvas.width - 40) / L, (canvas.height - 60) / W);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(sc, 0, 0, -sc, canvas.width / 2, canvas.height / 2 - 12);  // mm, y up
  ctx.fillStyle = c.plate;
  ctx.fill(path);
  ctx.strokeStyle = "#5a6068";
  ctx.lineWidth = 0.3;
  ctx.stroke(path);
  ctx.fillStyle = "#2c3036";  // the fixing, in the background colour
  if (size.fixing === "hole") {
    ctx.beginPath(); ctx.arc(-L / 2 + 5.5, 0, 2.5, 0, 2 * Math.PI); ctx.fill();
  } else if (size.fixing === "slot") {
    ctx.beginPath(); ctx.roundRect(-L / 2 + 5, -9, 5, 18, 2.5); ctx.fill();
  }

  // text, drawn in mm with y up: flip each string back upright
  const text = (str, x, y, h, colour, align = "left", maxW = Infinity) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, -1);
    let px = h / CAP;
    ctx.font = `bold ${px}px ${FONT}`;
    const w = ctx.measureText(str).width;
    if (w > maxW) { px *= maxW / w; ctx.font = `bold ${px}px ${FONT}`; }
    ctx.fillStyle = colour;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(str, 0, 0);
    ctx.restore();
    return Math.min(w, maxW);
  };
  const width = (str, h) => { ctx.font = `bold ${h / CAP}px ${FONT}`; return ctx.measureText(str).width; };

  const stars = STARS[i.tier];
  const starH = 6 * sk;
  if (stars) for (let n = 0; n < stars; n++) text("★", starX, 12.85 * sk - starH * 0.86 - n * 6.34 * sk, starH, c.stars, "right");
  const nameRoom = (stars ? starX - starH * 1.1 - 0.9 : xLimit(path, L, [top, 7.1 * sk], 1.2 * s, 1)) - textX;
  text(i.surname.toUpperCase() || "SURNAME", textX, 7.1 * sk, 5.5 * sk, c.name, "left", nameRoom);
  text(i.first.toUpperCase() || "FIRST NAME", textX, 1.7 * sk, 4 * sk, c.name, "left", nameRoom);

  const proj = lines(i.projects);
  const projH = 3.5 * sk, projStep = 5.19 * sk;
  let projLeft = Infinity;
  proj.slice().reverse().forEach((t, n) => {
    text(t, projX, bottom + n * projStep, projH, c.projects, "right");
    projLeft = Math.min(projLeft, projX - width(t, projH));
  });
  let role = lines(i.role);
  if (!role.length) role = ["ROLE"];
  const roleRoom = (proj.length === 2 ? projLeft - 0.6 : projX) - textX;
  if (role.length === 1 && width(role[0], 3.5 * sk) > roleRoom) {
    const w = role[0].split(" ");
    if (w.length > 1) {
      let best = 1, bestLen = Infinity;
      for (let n = 1; n < w.length; n++) {
        const len = Math.max(w.slice(0, n).join(" ").length, w.slice(n).join(" ").length);
        if (len < bestLen) { best = n; bestLen = len; }
      }
      role = [w.slice(0, best).join(" "), w.slice(best).join(" ")];
    }
  }
  if (role.length === 1) {
    text(role[0], textX, -3.4 * sk - 1.75 * sk, 3.5 * sk, c.role, "left", roleRoom);
  } else {
    const h = 3.2 * sk;
    text(role[0], textX, 0.3 * sk - h, h, c.role, "left", roleRoom);
    text(role[1], textX, -3.9 * sk - h, h, c.role, "left", roleRoom);
  }
  const nation = i.nations.filter(Boolean).join(" / ") || "NZL";
  text(nation, textX, bottom, 4 * sk, c.nation, "left", (proj.length ? projLeft - 1 : projX) - textX);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#9aa1a9";
  ctx.font = "22px system-ui, sans-serif";
  ctx.textAlign = "left";
  const back = lines(i.back).join(" / ");
  ctx.fillText(back ? `Back: ${back}` : "Back: plain", 10, canvas.height - 8);
}

// ---------------------------------------------------------------- shell
function show(view) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t.dataset.view === view));
  $("#view-new").hidden = view !== "new";
  $("#view-orders").hidden = view !== "orders";
  if (view === "orders") renderOrders();
  window.scrollTo(0, 0);
}
document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => show(t.dataset.view)));

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

buildForm();
resetForm(true);
renderOrders();
if (document.fonts) document.fonts.ready.then(draw);
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
