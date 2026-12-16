// Name Plates: a phone order form for the PC's Name Plate Generator.
// The designs come from designs.json, the same file the PC engine reads, and layout.js lays the plate out as
// the PC will. Orders stay on this phone (localStorage) until "Send" shares them as one CSV file, which goes
// into the OneDrive "Plate Orders" folder; the PC imports it into its queue.
"use strict";

const P = window.Plates;
const KEY_ORDERS = "plates.orders", KEY_LAST = "plates.last2";
const STARS = { "Standard": "0", "IPTL": "1", "Domain Director": "2" };
const NATIONS = ["NZL", "AUS", "GBR", "ITA", "USA", "CAN", "IRL", "ZAF", "FRA", "DEU", "ESP", "NLD", "FJI",
  "WSM", "TON", "IND", "PHL", "CHN", "JPN", "KOR"];
const TEXT_FONT = '"Arial Narrow", "Roboto Condensed", "sans-serif-condensed", "Liberation Sans Narrow", sans-serif';
const SYMBOL_FONT = '"Segoe UI Symbol", "Noto Sans Symbols 2", "Noto Sans Symbols", "Noto Color Emoji", sans-serif';
const STEP_NAMES = ["Design", "Words", "Colours", "Finish"];

const $ = s => document.querySelector(s);
const form = $("#form");
let designs, fonts;
let state = null;            // {design, fields, plate, colours, quantity}
let step = 0, side = "front", editingId = null, lastLayout = null;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const design = () => designs.byId[state.design];
const loadLast = () => JSON.parse(localStorage.getItem(KEY_LAST) || "{}");

// ---------------------------------------------------------------- orders on this phone
function fromLegacy(o) {  // an order saved by the first version of this app (Team plate only)
  const i = o.info;
  return {
    id: o.id, created: o.created, sent: o.sent, sentAt: o.sentAt, design: "f1",
    fields: { surname: i.surname, first: i.first, role: i.role, nation: (i.nations || []).filter(Boolean),
              projects: i.projects, back: i.back, stars: STARS[i.tier] || "0" },
    plate: { size: i.size, shape: i.shape, material: i.material, lettering: i.lettering,
             face_down: i.face_down, border: i.border || "None" },
    colours: o.colours || {}, quantity: o.quantity || 1,
  };
}
const loadOrders = () => JSON.parse(localStorage.getItem(KEY_ORDERS) || "[]").map(o => (o.info ? fromLegacy(o) : o));
const saveOrders = list => { localStorage.setItem(KEY_ORDERS, JSON.stringify(list)); renderOrders(); };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

// ---------------------------------------------------------------- the order being made
function defaultValue(f) {
  if (f.type === "choice") return f.default ?? f.options[0];
  if (f.type === "decoration") return "None";
  if (f.type === "nations") return ["NZL"];
  return "";
}

function useDesign(id, keepFields = true) {
  const d = designs.byId[id];
  const old = keepFields && state ? state.fields : {};
  const fields = {};
  for (const f of d.fields) {
    let v = old[f.key];
    if (f.type === "choice" && !f.options.includes(v)) v = undefined;
    fields[f.key] = v ?? defaultValue(f);
  }
  const mem = loadLast()[id] || {};
  state = {
    design: id, fields,
    plate: { ...P.PLATE_DEFAULTS, ...(d.plate || {}), ...(mem.plate || {}) },
    colours: { ...Object.fromEntries(d.colours.map(([k, , c]) => [k, c])), ...(mem.colours || {}) },
    quantity: state && keepFields ? state.quantity : 1,
    customer: state ? state.customer || "" : "",  // kept for the next plate too (a team is one customer)
    price: state ? state.price || "" : "",
    mobile: state ? state.mobile || "" : "",
  };
  if (!state.plate.material) state.plate.material = P.SIZES[state.plate.size].material;
  side = "front";
  renderAll();
}

function order() {
  return { design: state.design, fields: { ...state.fields }, plate: { ...state.plate },
           colours: { ...state.colours }, quantity: state.quantity,
           customer: (state.customer || "").trim(), price: (state.price || "").trim().replace(/^\$/, ""),
           mobile: (state.mobile || "").trim() };
}

// ---------------------------------------------------------------- step 1: design, size, shape
function renderDesigns() {
  $("#designs").innerHTML = designs.designs.map(d => `
    <button type="button" class="card${d.id === state.design ? " on" : ""}" data-design="${d.id}">
      <b>${esc(d.label)}</b><span>${esc(d.about || "")}</span></button>`).join("");
}
$("#designs").addEventListener("click", e => {
  const b = e.target.closest("[data-design]");
  if (!b || b.dataset.design === state.design) return;
  useDesign(b.dataset.design);
});

const PLATE_OPTIONS = { size: Object.keys(P.SIZES), shape: P.SHAPES, material: P.MATERIALS,
                        lettering: P.LETTERING, face_down: P.FACE_DOWN };
function renderPlate() {
  document.querySelectorAll(".seg[data-plate]").forEach(seg => {
    const k = seg.dataset.plate;
    seg.innerHTML = PLATE_OPTIONS[k].map(o =>
      `<button type="button" data-val="${esc(o)}" class="${state.plate[k] === o ? "on" : ""}">${esc(o === "Rounded rectangle" ? "Rounded" : o)}</button>`).join("");
  });
  $("#border").checked = state.plate.border === "Border";
}
form.addEventListener("click", e => {
  const b = e.target.closest(".seg[data-plate] button");
  if (!b) return;
  const k = b.closest(".seg").dataset.plate, v = b.dataset.val, p = state.plate;
  p[k] = v;
  if (k === "size") p.material = P.SIZES[v].material;
  if (k === "face_down" && v === "Front") p.lettering = "Flush";
  if (k === "lettering" && v === "Raised") p.face_down = "Back";
  renderPlate();
  draw();
});
$("#border").addEventListener("change", e => {
  state.plate.border = e.target.checked ? "Border" : "None";
  renderColours();
  draw();
});

// ---------------------------------------------------------------- step 2: the design's words
function decorationSelect(f, v) {
  const groups = designs.decorations.map(([g, items]) => `<optgroup label="${esc(g)}">${items.map(e =>
    `<option value="${esc(e[0])}"${e[0] === v ? " selected" : ""}>${String.fromCodePoint(parseInt(e[1], 16))}  ${esc(e[0])}</option>`).join("")}</optgroup>`);
  return `<label>${esc(f.label)}<select data-key="${f.key}"><option value="None">None</option>${groups.join("")}</select></label>`;
}

function nationsInput(f, v) {
  const list = Array.isArray(v) ? v : String(v || "").split("/").map(s => s.trim()).filter(Boolean);
  const one = (n, code) => {
    code = (code || "").toUpperCase();
    const listed = code === "" ? n === 1 : NATIONS.includes(code);
    return `<label>${n === 0 ? esc(f.label) : "Second"}
      <select data-nation="${n}">${n === 1 ? '<option value="">None</option>' : ""}
        ${NATIONS.map(c => `<option${c === code ? " selected" : ""}>${c}</option>`).join("")}
        <option value="other"${listed ? "" : " selected"}>Other…</option></select>
      <input data-nation-other="${n}" placeholder="3-letter code" maxlength="3" autocapitalize="characters"
        value="${listed ? "" : esc(code)}"${listed ? " hidden" : ""}></label>`;
  };
  return `<div class="pair" data-key="${f.key}" data-type="nations">${one(0, list[0] || "")}${one(1, list[1] || "")}</div>`;
}

function renderFields() {
  const d = design();
  $("#words-title").textContent = d.label;
  $("#fields").innerHTML = d.fields.map(f => {
    const v = state.fields[f.key];
    if (f.type === "nations") return nationsInput(f, v);
    if (f.type === "decoration") return decorationSelect(f, v);
    if (f.type === "choice") {
      const hide = f.key === "decor_place" && (state.fields.decor || "None") === "None";
      return `<div class="field"${hide ? " hidden" : ""} data-wrap="${f.key}"><h3>${esc(f.label)}</h3>
        <div class="seg" data-key="${f.key}">${f.options.map(o =>
          `<button type="button" data-val="${esc(o)}" class="${o === v ? "on" : ""}">${esc(o)}</button>`).join("")}</div></div>`;
    }
    return `<label>${esc(f.label)}${f.required ? ' <span class="req">*</span>' : ""}
      <input data-key="${f.key}" value="${esc(v || "")}"${f.keep_case ? "" : ' autocapitalize="characters"'}
        ${f.key === "phone" ? 'inputmode="tel"' : ""}>
      ${f.hint ? `<small>${esc(f.hint)}</small>` : ""}</label>`;
  }).join("");
}

function readNations(wrap) {
  const get = n => {
    const sel = wrap.querySelector(`[data-nation="${n}"]`), other = wrap.querySelector(`[data-nation-other="${n}"]`);
    other.hidden = sel.value !== "other";
    return (sel.value === "other" ? other.value : sel.value).trim().toUpperCase();
  };
  return [get(0), get(1)].filter(Boolean);
}

$("#fields").addEventListener("input", e => {
  const t = e.target;
  const nat = t.closest('[data-type="nations"]');
  if (nat) state.fields[nat.dataset.key] = readNations(nat);
  else if (t.dataset.key) state.fields[t.dataset.key] = t.value;
  if (t.dataset.key === "decor") {
    const wrap = $('[data-wrap="decor_place"]');
    if (wrap) wrap.hidden = t.value === "None";
    showSide(state.fields.decor_place === "On the back" ? "back" : "front");
  }
  draw();
});
$("#fields").addEventListener("change", e => {
  if (e.target.matches("[data-nation]") && e.target.value === "other") {
    e.target.closest("label").querySelector("[data-nation-other]").focus();
  }
});
$("#fields").addEventListener("click", e => {
  const b = e.target.closest(".seg[data-key] button");
  if (!b) return;
  const key = b.closest(".seg").dataset.key;
  state.fields[key] = b.dataset.val;
  b.closest(".seg").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
  if (key === "decor_place") showSide(b.dataset.val === "On the back" ? "back" : "front");
  draw();
});
// show the side being worked on: the back text on the back, everything else on the front
$("#fields").addEventListener("focusin", e => {
  const k = e.target.dataset.key;
  if (k) showSide(k === "back" ? "back" : (k === "decor" && state.fields.decor_place === "On the back" ? "back" : "front"));
});

// ---------------------------------------------------------------- step 3: colours (only those in use)
function coloursInUse() {
  const used = new Set(["plate"]);
  if (state.plate.border === "Border") used.add("border");
  for (const p of lastLayout ? lastLayout.placed : []) used.add(p.colour);
  return design().colours.filter(([k]) => used.has(k));
}
function renderColours() {
  const rows = coloursInUse();
  $("#colours").innerHTML = rows.map(([key, label]) => `
    <div class="colour"><span>${esc(label)}</span><div class="chips" data-key="${key}">
      ${Object.entries(P.PALETTE).map(([n, hex]) => `<button type="button" class="chip${state.colours[key] === n ? " on" : ""}"
         data-colour="${n}" title="${n}" aria-label="${esc(label)}: ${n}" style="background:${hex}"></button>`).join("")}
    </div></div>`).join("") +
    (rows.length < 3 ? '<p class="note">Colours for the words appear here once they are filled in.</p>' : "");
}
$("#colours").addEventListener("click", e => {
  const b = e.target.closest(".chip");
  if (!b) return;
  const key = b.parentElement.dataset.key;
  state.colours[key] = b.dataset.colour;
  b.parentElement.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c === b));
  if (key === "back") showSide("back");
  else if (key !== "plate") showSide("front");
  draw();
});

// ---------------------------------------------------------------- prices (prices.json): list price by size, a bulk
// discount when one customer has enough plates waiting, and a price typed on the order wins over both
let prices = null;
const money = n => "$" + (Math.round(n * 100) % 100 ? n.toFixed(2) : String(Math.round(n)));
function customerPlates(o, list) {  // plates on unsent orders for this customer, counting o once
  const who = (o.customer || "").trim().toLowerCase();
  let n = o.quantity || 1;
  if (!who) return n;
  for (const x of list) {
    if (!x.sent && x.id !== o.id && (x.customer || "").trim().toLowerCase() === who) n += x.quantity || 1;
  }
  return n;
}
function priceOf(o, list = loadOrders()) {
  const qty = o.quantity || 1;
  if (o.price) {
    const each = Number(o.price);
    return isFinite(each) && each >= 0 ? { each, total: each * qty, custom: true, note: "your price" } : null;
  }
  const base = prices && prices.each[P.plateOf(o).size];
  if (base == null) return null;
  const b = prices.bulk, n = customerPlates(o, list), bulk = !!b && n >= b.min;
  const each = Math.round(base * (bulk ? 1 - b.off : 1) * 100) / 100;
  return { each, total: each * qty, custom: false, bulk, plates: n,
           note: bulk ? `${Math.round(b.off * 100)}% off, ${n} plates${o.customer ? ` for ${o.customer}` : ""}` : "list price" };
}

// ---------------------------------------------------------------- step 4: finish
form.elements.customer.addEventListener("input", e => { state.customer = e.target.value; renderSummary(); });
form.elements.price.addEventListener("input", e => { state.price = e.target.value; renderSummary(); });
form.elements.mobile.addEventListener("input", e => { state.mobile = e.target.value; });
form.elements.quantity.addEventListener("input", () => {
  state.quantity = Math.max(1, Math.min(50, parseInt(form.elements.quantity.value, 10) || 1));
  renderSummary();
});
document.querySelectorAll("[data-q]").forEach(b => b.addEventListener("click", () => {
  state.quantity = Math.max(1, Math.min(50, state.quantity + Number(b.dataset.q)));
  form.elements.quantity.value = state.quantity;
  renderSummary();
}));

function renderPrice() {  // the Price box: empty = the list price, shown greyed in the box
  const o = { ...order(), id: editingId };
  const auto = priceOf({ ...o, price: "" });
  form.elements.price.placeholder = auto ? `${money(auto.each)} (auto)` : "Optional, e.g. 15";
  const pr = priceOf(o), q = o.quantity || 1;
  $("#price-note").textContent = !pr ? "" :
    `${money(pr.each)} each${q > 1 ? `, ${money(pr.total)} for ${q}` : ""} (${pr.note})`
    + (pr.custom ? ". Clear the box for the list price." : prices && !pr.bulk ? `. ${Math.round(prices.bulk.off * 100)}% off at ${prices.bulk.min}+ plates for one customer.` : "");
}

function renderSummary() {
  renderPrice();
  const o = order(), d = design(), p = P.plateOf(o);
  const bad = [...P.validate(o, designs), ...(lastLayout ? lastLayout.problems : [])];
  const notes = lastLayout ? lastLayout.notes : [];
  $("#summary").innerHTML = `
    <div><b>${esc(P.title(o, designs))}</b></div>
    <div class="notes">${esc(d.label)} · ${esc(p.size)} · ${esc(p.shape)} · ${esc(p.material)}${p.border === "Border" ? " · border" : ""}</div>
    ${bad.map(t => `<div class="problem">⚠ ${esc(t)}</div>`).join("")}
    ${notes.length ? `<div class="notes">${esc(notes.join(" · "))}</div>` : ""}`;
}

// ---------------------------------------------------------------- steps and the bottom bar
function goStep(n) {
  step = Math.max(0, Math.min(3, n));
  document.querySelectorAll(".step").forEach(s => { s.hidden = Number(s.dataset.step) !== step; });
  document.querySelectorAll("#steps button").forEach(b => b.classList.toggle("on", Number(b.dataset.step) === step));
  $("#prev").disabled = step === 0;
  $("#next").textContent = step === 3 ? (editingId ? "Save changes" : "Save order") : `${STEP_NAMES[step + 1]} ›`;
  if (step === 2) renderColours();
  if (step === 3) { form.elements.quantity.value = state.quantity; renderSummary(); }
  window.scrollTo(0, 0);
}
$("#steps").addEventListener("click", e => { const b = e.target.closest("[data-step]"); if (b) goStep(Number(b.dataset.step)); });
$("#prev").addEventListener("click", () => goStep(step - 1));
$("#next").addEventListener("click", () => (step === 3 ? saveOrder() : goStep(step + 1)));
$("#clear").addEventListener("click", () => {
  if (!confirm("Clear the words of this order?")) return;
  editingId = null;
  state.fields = {};
  useDesign(state.design, false);
  goStep(1);
});

function renderAll() {
  renderDesigns();
  renderPlate();
  renderFields();
  draw();
  if (step === 2) renderColours();
  if (step === 3) renderSummary();
}

// hide the bottom bar and shrink the preview while the keyboard is up
document.addEventListener("focusin", e => {
  if (e.target.matches('input:not([type="checkbox"])')) document.body.classList.add("typing");
});
document.addEventListener("focusout", () => setTimeout(() => {
  if (!document.activeElement || !document.activeElement.matches('input:not([type="checkbox"])')) document.body.classList.remove("typing");
}, 80));

// ---------------------------------------------------------------- saving
function saveOrder() {
  const o = order();
  const errors = P.validate(o, designs);
  if (errors.length) { toast(errors.join(" · ")); goStep(1); return; }
  const problems = lastLayout ? lastLayout.problems : [];
  if (problems.length && !confirm(`The PC will not build this yet:\n\n${problems.join("\n")}\n\nSave it anyway?`)) return;
  const last = loadLast();
  last[o.design] = { plate: o.plate, colours: o.colours };
  localStorage.setItem(KEY_LAST, JSON.stringify(last));
  const list = loadOrders();
  // an edited order gets a new id, so the PC queues the new version even if the old one was sent
  // a new or changed order needs a fresh proof and approval
  const record = { id: newId(), created: new Date().toISOString(), sent: false, proofAt: null, approvedAt: null, ...o };
  const at = list.findIndex(x => x.id === editingId);
  if (at >= 0) list[at] = record; else list.unshift(record);
  saveOrders(list);
  toast(`Saved ${P.title(o, designs)}${o.quantity > 1 ? " ×" + o.quantity : ""}`);
  // ready for the next one: same design, plate and colours; the back text stays too (often the same for a team)
  editingId = null;
  const keepBack = state.fields.back;
  state.fields = {};
  useDesign(o.design, false);
  if (keepBack) { state.fields.back = keepBack; renderFields(); draw(); }
  goStep(1);
  if (at >= 0) show("orders");  // a changed order: back to the list, where Text proof is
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
  const when = t => new Date(t).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  $("#orders").innerHTML = list.map(o => {
    const d = designs.byId[o.design], p = P.plateOf(o);
    const pr = !o.sent || o.price ? priceOf(o, list) : null;  // a sent order's bulk count is no longer known
    const priced = pr ? `${money(pr.each)} each${pr.custom ? " (your price)" : pr.bulk ? " (bulk)" : ""}` : "";
    const what = [d ? d.label : o.design, p.size, p.shape, p.material, o.quantity > 1 ? `×${o.quantity}` : "",
                  o.customer ? `for ${o.customer}` : "", o.mobile ? `📱 ${o.mobile}` : "", priced]
      .filter(Boolean).join(" · ");
    const [cls, label] = o.sent ? ["sent", "Sent"] : o.approvedAt ? ["ok", "Approved"] : o.proofAt ? ["wait", "Proof sent"] : ["new", "New"];
    const proof = o.approvedAt ? `Approved ${when(o.approvedAt)}` : o.proofAt ? `Proof sent ${when(o.proofAt)}, waiting for a yes` : "";
    return `<li data-id="${o.id}">
      <div class="who">${esc(P.title(o, designs))}</div>
      <div class="state ${cls}">${label}</div>
      <div class="what">${esc(what)}${proof ? `<br>${esc(proof)}` : ""}</div>
      <div class="row-actions">
        ${o.sent ? "" : `${o.mobile ? '<button data-act="proof">Text proof</button>' : '<button data-act="mobile">Add mobile</button>'}<button data-act="approve"${o.approvedAt ? ' class="on"' : ""}>${o.approvedAt ? "Approved ✓" : "Approved"}</button>`}
        <button data-act="edit">Edit</button><button data-act="copy">Copy</button>${o.sent ? '<button data-act="resend">Send again</button>' : ""}<button data-act="delete">Delete</button>
      </div></li>`;
  }).join("");
}

$("#orders").addEventListener("click", e => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const id = b.closest("li").dataset.id;
  const list = loadOrders();
  const o = list.find(x => x.id === id);
  if (b.dataset.act === "proof") { sendProof(o); return; }
  if (b.dataset.act === "approve") {
    if (o.approvedAt && !confirm(`Take the approval off ${P.title(o, designs)}?`)) return;
    saveOrders(list.map(x => (x.id === id ? { ...x, approvedAt: x.approvedAt ? null : new Date().toISOString() } : x)));
    return;
  }
  if (b.dataset.act === "resend") {  // back to New: the PC skips it if the first send did arrive
    saveOrders(list.map(x => (x.id === id ? { ...x, sent: false } : x)));
    toast("Marked as new: press Send");
    return;
  }
  if (b.dataset.act === "delete") {
    if (confirm(`Delete the order for ${P.title(o, designs)}?` + (o.sent ? " (It has been sent: this only removes it from the phone.)" : ""))) {
      saveOrders(list.filter(x => x.id !== id));
    }
    return;
  }
  state = { design: o.design, fields: { ...o.fields }, plate: { ...P.PLATE_DEFAULTS, ...o.plate },
            colours: { ...o.colours }, quantity: o.quantity || 1, customer: o.customer || "", price: o.price || "",
            mobile: o.mobile || "" };
  useDesign(o.design, true);  // fills in anything the design has gained since
  state.plate = { ...state.plate, ...o.plate };
  state.colours = { ...state.colours, ...o.colours };
  if (b.dataset.act === "edit" || b.dataset.act === "mobile") editingId = id;
  else {  // a copy for someone else: same everything, the names cleared
    editingId = null;
    for (const f of design().fields) if (f.required || f.key === "first") state.fields[f.key] = "";
  }
  if (b.dataset.act === "copy") state.customer = state.mobile = "";  // a copy is usually for someone else
  form.elements.customer.value = state.customer;
  form.elements.mobile.value = state.mobile;
  form.elements.price.value = state.price;
  renderAll();
  show("new");
  if (b.dataset.act === "mobile") {  // straight to the Mobile box; Save brings it back with Text proof
    goStep(3);
    form.elements.mobile.focus();
  } else goStep(1);
});

// ---------------------------------------------------------------- sending (one CSV, as the PC imports it)
const PLATE_COLUMNS = [["size", "Size"], ["shape", "Shape"], ["material", "Material"], ["lettering", "Lettering"],
                       ["face_down", "Face down"], ["border", "Border"]];
function csvCell(v) {
  v = String(v ?? "");
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
function toCsv(orders) {
  const fieldCols = [], colourCols = [];
  for (const o of orders) {
    const d = designs.byId[o.design];
    for (const f of d.fields) if (!fieldCols.includes(f.label)) fieldCols.push(f.label);
    for (const [, label] of d.colours) if (!colourCols.includes(`${label} colour`)) colourCols.push(`${label} colour`);
  }
  const head = ["Design", ...fieldCols, ...PLATE_COLUMNS.map(c => c[1]), "Quantity", ...colourCols, "Order ID"];
  const rows = [head];
  for (const o of orders) {
    const d = designs.byId[o.design], p = P.plateOf(o), c = P.coloursOf(d, o);
    const byLabel = {};
    for (const f of d.fields) {
      const v = o.fields[f.key];
      byLabel[f.label] = f.type === "nations" ? (Array.isArray(v) ? v : [v]).filter(Boolean).join(" / ") : (v ?? "");
    }
    for (const [k, label] of d.colours) byLabel[`${label} colour`] = c[k];
    rows.push([d.id, ...fieldCols.map(l => byLabel[l] ?? ""), ...PLATE_COLUMNS.map(([k]) => p[k]), o.quantity || 1,
               ...colourCols.map(l => byLabel[l] ?? ""), o.id]);
  }
  return "﻿" + rows.map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

async function send() {
  const list = loadOrders();
  const unsent = list.filter(o => !o.sent);
  if (!unsent.length) return;
  const waiting = unsent.filter(o => !o.approvedAt);
  if (waiting.length && !confirm(`Not approved yet: ${waiting.map(o => P.title(o, designs)).join(", ")}.\n\n`
                                 + "Send anyway? (Fine for team gifts that need no proof.)")) return;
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
  saveOrders(list.map(o => (ids.has(o.id) ? { ...o, sent: true, sentAt: new Date().toISOString() } : o)));
}
$("#send").addEventListener("click", send);

// ---------------------------------------------------------------- proofs: a picture to text or email to the customer
function proofText(o) {
  const d = designs.byId[o.design], p = P.plateOf(o);
  const bits = [d.label.toLowerCase() === p.size.toLowerCase() ? d.label : `${d.label}, ${p.size.toLowerCase()}`];
  if (o.quantity > 1) bits.push(`${o.quantity} plates`);
  const pr = priceOf(o);
  if (pr) bits.push(proofPrice(o, pr));
  return `${o.customer ? `Hi ${o.customer.split(" ")[0]}, h` : "H"}ere is the proof (picture attached) of your plate "${P.title(o, designs)}": `
       + `${bits.join(", ")}. Please check the spelling and colours. Reply YES to approve it, or tell me what to change.`;
}

function proofPrice(o, pr) {  // "$8 each, $96 for 12 (20% off for 10+ plates)"
  const q = o.quantity || 1;
  return `${money(pr.each)}${q > 1 ? ` each, ${money(pr.total)} for ${q}` : ""}`
       + (pr.bulk ? ` (${Math.round(prices.bulk.off * 100)}% off for ${prices.bulk.min}+ plates)` : "");
}

const proofImage = o => new Promise(r => proofCanvas(o).toBlob(r, "image/png"));
function proofCanvas(o) {
  const lay = new P.Layout(o, designs, fonts);
  const p = P.plateOf(o), d = designs.byId[o.design];
  const front = document.createElement("canvas"), back = document.createElement("canvas");
  paintPlate(front, lay, "front", 1000);
  const hasBack = paintPlate(back, lay, "back", 1000);
  const W = 1080, pad = 40, lineH = 44;
  const size = `${P.SIZES[p.size].L} × ${P.SIZES[p.size].W} mm`;
  const pr = priceOf(o);
  const details = [`${d.label === p.size ? d.label : `${d.label} · ${p.size}`} ${size} · ${p.shape}`,
                   `${lay.colours.plate} plate · ${p.material}${o.quantity > 1 ? ` · ${o.quantity} plates` : ""}`];
  if (pr) details.push(`Price: ${proofPrice(o, pr)}`);
  const H = pad + 70 + 40 + front.height + (hasBack ? 50 + back.height : 0) + 30 + details.length * lineH + 30 + 90 + pad;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#16181b"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#f4ee2a"; g.font = "bold 46px system-ui, sans-serif";
  let y = pad + 46;
  g.fillText("Plate proof", pad, y);
  g.fillStyle = "#eef0f2"; g.font = "32px system-ui, sans-serif";
  g.textAlign = "right"; g.fillText(o.customer || "", W - pad, y); g.textAlign = "left";
  y += 40;
  const label = t => { g.fillStyle = "#9aa1a9"; g.font = "28px system-ui, sans-serif"; g.fillText(t, pad, y + 28); y += 40; };
  label("Front");
  g.drawImage(front, (W - front.width) / 2, y); y += front.height;
  if (hasBack) { y += 10; label("Back"); g.drawImage(back, (W - back.width) / 2, y); y += back.height; }
  y += 30;
  g.fillStyle = "#eef0f2"; g.font = "32px system-ui, sans-serif";
  for (const t of details) { y += lineH; g.fillText(t, pad, y); }
  y += 50;
  g.fillStyle = "#9aa1a9"; g.font = "28px system-ui, sans-serif";
  g.fillText("Colours on screen are a guide. Please check the spelling.", pad, y);
  g.fillStyle = "#f4ee2a"; g.font = "bold 32px system-ui, sans-serif";
  g.fillText("Reply YES to approve, or tell me what to change.", pad, y + 50);
  return c;
}

// A text to the customer's mobile: the picture is saved to the phone (newest in the gallery), then Messages opens
// addressed to them with the words written; attach the picture with + and send. A web app cannot do both in one
// go: a text link carries a number and words but no picture, and Share carries a picture but no number.
// All of it runs straight from the tap, with no waiting: Android only lets a page open another app (Messages)
// while it is still handling the tap, and the first version (picture made, then a 0.9 s pause) was blocked.
function sendProof(o) {
  const number = (o.mobile || "").replace(/[^\d+]/g, "");
  if (number.replace(/\D/g, "").length < 7) {
    toast("Add the customer's mobile first (Edit › Finish)");
    return;
  }
  let png;
  try { png = proofCanvas(o).toDataURL("image/png"); } catch (err) { console.error(err); return toast("Could not draw the proof"); }
  const a = document.createElement("a");
  a.href = png;
  a.download = `proof_${P.title(o, designs).replace(/[^A-Za-z0-9]+/g, "_")}.png`;
  a.click();
  openLink(`sms:${number}?body=${encodeURIComponent(proofText(o))}`);
  saveOrders(loadOrders().map(x => (x.id === o.id ? { ...x, proofAt: new Date().toISOString() } : x)));
  toast("Picture saved. In Messages tap + and pick it, then Send");
}
function openLink(url) {  // a link click, as a tap on a real sms: link would be
  const a = document.createElement("a");
  a.href = url;
  a.click();
}

// ---------------------------------------------------------------- preview
const canvas = $("#preview");
let capRatio = null;
const glyphCache = new Map();

function textCap() {  // the phone's text font: capital height per pixel of font size
  if (!capRatio) {
    const ctx = canvas.getContext("2d");
    ctx.font = `bold 100px ${TEXT_FONT}`;
    capRatio = ctx.measureText("H").actualBoundingBoxAscent / 100 || 0.716;
  }
  return capRatio;
}

function glyph(ch, colour) {  // the symbol as a silhouette in one colour (colour emoji become flat shapes)
  const key = ch + colour;
  if (glyphCache.has(key)) return glyphCache.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 320;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.font = `200px ${SYMBOL_FONT}`;
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.fillStyle = "#888";  // one-colour symbols come out grey; colour emoji keep their own colours
  g.fillText(ch, 160, 160);
  // the ink box from the drawn pixels (Android measures a colour emoji as its whole square), and an emoji's
  // black detail (a football's patches, a camera's lens) kept as gaps, as the printed symbol has them
  const img = g.getImageData(0, 0, 320, 320), a = img.data;
  let x0 = 320, y0 = 320, x1 = -1, y1 = -1;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3] <= 40) continue;
    const p = i / 4, x = p % 320, y = (p - x) / 320;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    a[i + 3] = (0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]) / 255 < 0.2 ? 0 : 255;
  }
  g.putImageData(img, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = colour;
  g.fillRect(0, 0, c.width, c.height);
  const out = x1 < 0 ? { c, sx: 0, sy: 0, sw: 1, sh: 1 } : { c, sx: x0, sy: y0, sw: x1 - x0 + 1, sh: y1 - y0 + 1 };
  glyphCache.set(key, out);
  return out;
}

function draw() {
  if (!state) return;
  const o = order();
  let lay = null;
  try { lay = new P.Layout(o, designs, fonts); } catch (err) { console.error(err); }
  lastLayout = lay;
  // nothing typed yet: show the plate with its labels as sample words (only in the picture, not the messages)
  const empty = design().fields.filter(f => f.required && !P.fieldText(design(), o.fields, f.key).length);
  if (empty.length && lay) {
    const sample = order();
    for (const f of empty) sample.fields[f.key] = f.label;
    try { lay = Object.assign(new P.Layout(sample, designs, fonts), { problems: lay.problems, notes: lay.notes }); } catch (err) { /* keep the real one */ }
  }
  const st = $("#status");
  if (lay && lay.problems.length) { st.textContent = "⚠ " + lay.problems[0]; st.className = "bad"; }
  else { st.textContent = lay && lay.notes.length ? lay.notes.join(" · ") : "Tap the plate to turn it over"; st.className = ""; }
  $("#side").textContent = side === "front" ? "Front" : "Back";
  if (lay) paintPlate(canvas, lay, side);
}

// one face of a laid-out plate onto a canvas (the preview, and the proof picture)
function paintPlate(cv, lay, side, cw = 720) {
  const ctx = cv.getContext("2d");
  const pl = lay.plate, L = pl.L, W = pl.W, col = k => P.PALETTE[lay.colours[k]] || "#888";
  const ch = Math.round(cw * (W + 10) / (L + 10));
  if (cv.width !== cw) cv.width = cw;
  if (cv.height !== ch) cv.height = ch;
  const sc = Math.min((cw - 20) / L, (ch - 20) / W), cx = cw / 2, cy = ch / 2;
  const X = x => cx + x * sc, Y = y => cy - y * sc;
  const poly = pts => { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(X(x), Y(y)) : p.moveTo(X(x), Y(y)))); p.closePath(); return p; };

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  const plate = poly(pl.outline);
  ctx.fillStyle = col("plate");
  ctx.fill(plate);
  ctx.strokeStyle = "#5a6068";
  ctx.lineWidth = 1.5;
  ctx.stroke(plate);
  const bg = "#2c3036";
  if (side === "front" && pl.border) {  // the rim, inset from the edge
    const ring = a => P.outline(L - 2 * a, W - 2 * a, pl.taper * (W - 2 * a) / W, Math.max(pl.r - a, 0.2));
    const rim = poly(ring(pl.bi));
    rim.addPath(poly(ring(pl.bi + pl.bw)));
    ctx.fillStyle = col("border");
    ctx.fill(rim, "evenodd");
  }
  const fx = pl.fix;
  ctx.fillStyle = bg;
  if (fx.kind === "hole") { ctx.beginPath(); ctx.arc(X(fx.x), Y(0), fx.r * sc, 0, 2 * Math.PI); ctx.fill(); }
  else if (fx.kind === "slot") { ctx.beginPath(); ctx.roundRect(X(fx.x - fx.w / 2), Y(fx.ln / 2), fx.w * sc, fx.ln * sc, fx.w * sc / 2); ctx.fill(); }
  else if (side === "back") {  // the desk plaque's magnet pockets
    ctx.fillStyle = "rgba(0,0,0,.35)";
    for (const mx of [fx.magx, -fx.magx]) { ctx.beginPath(); ctx.arc(X(mx), Y(0), fx.magd / 2 * sc, 0, 2 * Math.PI); ctx.fill(); }
  }

  for (const p of lay.placed) {
    if (p.face !== side) continue;
    const colour = col(p.colour), fnt = fonts[p.fontKey];
    for (const [text, x, b, h, align] of p.lines) {
      const [adv] = fnt.measure(text, h);
      let start = x + { left: 0, right: -adv, center: -adv / 2 }[align];
      if (p.fontKey === "symbol") {
        for (const c of text) {
          const [a, x0, x1, y0, y1] = fnt.measure(c, h);
          const gl = glyph(c, colour);
          const dw = (x1 - x0) * sc, dh = (y1 - y0) * sc;
          const k = Math.min(dw / gl.sw, dh / gl.sh);  // keep the phone glyph's own proportions
          const w = gl.sw * k, hh = gl.sh * k;
          ctx.drawImage(gl.c, gl.sx, gl.sy, gl.sw, gl.sh, X(start + x0) + (dw - w) / 2, Y(b + y1) + (dh - hh) / 2, w, hh);
          start += a;
        }
        continue;
      }
      ctx.save();
      ctx.font = `bold ${h * sc / textCap()}px ${TEXT_FONT}`;
      const phoneW = ctx.measureText(text).width || 1;
      ctx.translate(X(start), Y(b));
      ctx.scale(adv * sc / phoneW, 1);  // stretch to the PC font's width, so the preview shows the PC's fit
      ctx.fillStyle = colour;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  }
  return lay.placed.some(p => p.face === side);
}

function showSide(s) {
  if (s === side) return;
  side = s;
  draw();
}
const flipOver = () => showSide(side === "front" ? "back" : "front");
$("#preview-wrap").addEventListener("click", flipOver);
$("#flip").addEventListener("click", flipOver);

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
  toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
}

async function boot() {
  const [d, m, pr] = await Promise.all([fetch("designs.json").then(r => r.json()), fetch("metrics.json").then(r => r.json()),
                                        fetch("prices.json").then(r => r.json()).catch(() => null)]);
  designs = d;
  prices = pr;
  fonts = P.prepare(designs, m);
  const first = loadOrders()[0];
  useDesign(first ? first.design : designs.designs[0].id, false);
  goStep(0);
  renderOrders();
  if (document.fonts) document.fonts.ready.then(() => { capRatio = null; glyphCache.clear(); draw(); });
}
boot().catch(err => { console.error(err); toast("Could not load the designs: open the app once with signal"); });
form.addEventListener("submit", e => e.preventDefault());
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
