// Connects the score pad page to the Blood rules in pad.wasm. Every decision (which box is next,
// what a digit does, whether the round can be saved) is made there; this only moves values.
document.documentElement.classList.add("js");

const EMPTY = -1000, HEAD = 4;
const KEYS = { Backspace: 10, Delete: 10, Enter: 11, "-": 12, "−": 12 };
const START = 13, TAP = 100;

async function pad(form) {
  const { instance } = await WebAssembly.instantiateStreaming(fetch(form.dataset.wasm));
  const wasm = instance.exports;
  const issues = JSON.parse(form.dataset.issues);
  const target = Number(form.dataset.target);
  const save = form.querySelector("[type=submit]"), status = form.querySelector(".status");
  const rows = [...form.querySelectorAll("li")];
  const show = (n) => String(n).replace("-", "−");
  const parse = (text) => (/^\s*[-−]?\d{1,2}\s*$/.test(text) ? Number(text.replace("−", "-")) : EMPTY);
  let boxes, state, ptr = 0, size = 0, untouched = "revision" in form.dataset;

  const view = () => new Int32Array(wasm.memory.buffer, ptr, size);
  const press = (key) => { wasm.pad_press(ptr, size, key); if (key < START) untouched = false; draw(); };

  // Switching between cards and totals starts a fresh buffer from that mode's boxes.
  function load() {
    const total = form.elements.mode.value === "total";
    boxes = [...form.querySelectorAll(total ? ".t.box" : ".c.box")];
    if (ptr) wasm.blood_free(ptr, size * 4);
    size = HEAD + boxes.length;
    ptr = wasm.blood_alloc(size * 4, 16) >>> 0;
    view().set([total ? 1 : 0, EMPTY, 0, 0, ...boxes.map((box) => parse(box.value))]);
    form.querySelector("[data-key='12']").disabled = !total;
    press(START);
  }

  function draw() {
    state = view();
    const at = state[1];
    boxes.forEach((box, i) => {
      const value = state[HEAD + i];
      box.value = value !== EMPTY ? show(value) : i === at && state[3] ? "−" : "";
      box.classList.toggle("on", i === at);
      box.classList.toggle("neg", value !== EMPTY && value < 0);
      box.classList.toggle("zero", value === 0 && box.name.startsWith("b"));
    });
    rows.forEach((row, seat) => {
      const points = wasm.pad_points(ptr, size, seat), known = points !== EMPTY;
      const gets = row.querySelector(".gets"), then = row.querySelector(".then");
      gets.textContent = known ? (points > 0 ? "+" : "") + show(points) : "·";
      gets.className = "gets fig c " + (known ? (points < 0 ? "neg" : "pos") : "");
      const next = Number(row.dataset.total) + points;
      then.textContent = known ? ` → ${show(next)}${next >= target ? " ⚑" : ""}` : "";
    });
    const issue = wasm.pad_issue(ptr, size);
    const left = boxes.filter((_, i) => state[HEAD + i] === EMPTY).length;
    status.textContent = issue > 1 ? issues[issue] : at === EMPTY && untouched ? "Tap a box to change a score" : "";
    status.classList.toggle("neg", issue > 1);
    save.disabled = issue !== 0 || untouched;
    save.textContent = save.dataset.label + (left ? ` · ${left} ${left === 1 ? "box" : "boxes"} to go` : "");
    if (at !== EMPTY && document.activeElement !== boxes[at]) boxes[at].focus({ preventScroll: true });
    if (at !== EMPTY) boxes[at].scrollIntoView({ block: "nearest" });
    else if (boxes.includes(document.activeElement)) save.focus({ preventScroll: true });
  }

  form.querySelectorAll(".box").forEach((box) => {
    box.inputMode = "none";
    box.addEventListener("focus", () => {
      const i = boxes.indexOf(box);
      if (i >= 0 && state[1] !== i) press(TAP + i);
    });
    box.addEventListener("input", () => { view()[HEAD + boxes.indexOf(box)] = parse(box.value); untouched = false; draw(); });
    box.addEventListener("keydown", (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = /^\d$/.test(event.key) ? Number(event.key) : KEYS[event.key];
      if (key === undefined) return;
      event.preventDefault();
      if (event.key === "Enter" && !save.disabled) form.requestSubmit(save);
      else press(key);
    });
  });
  form.querySelector(".grid").addEventListener("pointerdown", (event) => event.preventDefault());
  form.querySelector(".grid").addEventListener("click", (event) => {
    const key = event.target.closest("[data-key]");
    if (key) press(Number(key.dataset.key));
  });
  form.addEventListener("change", (event) => { if (event.target.name === "mode") load(); });
  form.addEventListener("submit", () => {
    for (const box of form.querySelectorAll(".box")) box.value = box.value.replace("−", "-");
    save.disabled = true;
    save.textContent = "Saving round…";
  });
  load();
}

// A game open on several phones follows the one that is scoring.
function follow(url, seen) {
  setInterval(async () => {
    if (document.hidden) return;
    await renew();
    const now = await fetch(url).then((r) => (r.ok ? r.text() : seen), () => seen);
    if (now !== seen) location.reload();
  }, 5000);
}

// Clerk's session tokens last a minute. A page left open longer renews its token before it sends
// anything, so a round that took a while to enter still saves.
const clerk = document.documentElement.dataset.clerk;
const cookie = (name) => document.cookie.split("; ").find((c) => c.startsWith(name + "="))?.slice(name.length + 1);
let renewed = -Infinity, renewing;
const current = () => !clerk || performance.now() - renewed < 40000;
// Several callers share one request. A failure is left to the server, which asks for a new sign-in.
const renew = () => current() ? undefined : (renewing ??= fetchToken().catch(() => {}).finally(() => { renewing = undefined; }));

async function fetchToken() {
  const [, body] = (cookie("__session") ?? "").split(".");
  if (!body) return;
  const claims = JSON.parse(atob(body.replace(/-/g, "+").replace(/_/g, "/")));
  const url = new URL(`https://${clerk}/v1/client/sessions/${claims.sid}/tokens`);
  const browser = cookie("__clerk_db_jwt");
  if (browser) url.searchParams.set("__clerk_db_jwt", browser);
  const answer = await fetch(url, {
    method: "POST", credentials: "include", signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({ organization_id: claims.o?.id ?? claims.org_id ?? "" }),
  });
  if (!answer.ok) return;
  document.cookie = `__session=${(await answer.json()).jwt}; path=/; secure; samesite=lax`;
  renewed = performance.now();
}

// Only the browser can accept an invitation. Then the form opens the Circle like any other.
for (const invited of document.querySelectorAll("[data-invitation]")) {
  invited.addEventListener("submit", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const button = invited.querySelector("button");
    button.disabled = true;
    button.textContent = "Joining…";
    await renew();
    const [, body] = (cookie("__session") ?? "").split(".");
    const url = new URL(`https://${clerk}/v1/me/organization_invitations/${invited.dataset.invitation}/accept`);
    const browser = cookie("__clerk_db_jwt");
    if (browser) url.searchParams.set("__clerk_db_jwt", browser);
    try {
      url.searchParams.set("_clerk_session_id", JSON.parse(atob(body.replace(/-/g, "+").replace(/_/g, "/"))).sid);
      const answer = await fetch(url, { method: "POST", credentials: "include", signal: AbortSignal.timeout(10000) });
      if (!answer.ok) throw new Error();
      invited.submit();
    } catch {
      button.disabled = false;
      button.textContent = "Try again";
    }
  });
}

// Renewing as the page opens means a form sent soon after has nothing to wait for.
if (document.querySelector("form[method=post]")) renew();
let sending = false;
addEventListener("pageshow", () => { sending = false; });
document.addEventListener("submit", async (event) => {
  if (event.target.method !== "post") return;
  if (sending) return event.preventDefault();
  sending = true;
  if (current()) return;
  event.preventDefault();
  await renew();
  event.target.submit();
});

// Tells the server what was opened and used, and what broke. The server decides what to keep and who
// it was: here a visitor is only a random id, handed over once when they sign in and then forgotten.
const signedIn = "player" in document.documentElement.dataset;
const remembered = (name, make) => {
  try {
    const kept = localStorage.getItem(name);
    if (kept || !make) return kept ?? "";
    const made = make();
    localStorage.setItem(name, made);
    return made;
  } catch { return ""; }
};
// PostHog wants a visit's id to begin with the time it began. Half an hour away starts another.
function visit() {
  const now = Date.now(), [id, last] = remembered("blitzer_visit").split(" ");
  const time = now.toString(16).padStart(12, "0");
  const ours = id && now - last < 1800000 ? id : `${time.slice(0, 8)}-${time.slice(8)}-7${crypto.randomUUID().slice(15)}`;
  try { localStorage.setItem("blitzer_visit", `${ours} ${now}`); } catch { /* private browsing */ }
  return ours;
}
function tell(what) {
  try {
    const visitor = remembered("blitzer_visitor", signedIn ? null : () => crypto.randomUUID());
    const from = document.referrer && new URL(document.referrer).host;
    const body = JSON.stringify({
      visitor, visit: visit(), path: location.pathname, device: matchMedia("(pointer: coarse)").matches ? "Mobile" : "Desktop",
      from: from === location.host ? "" : from, ...what,
    });
    fetch("/seen", { method: "POST", body, keepalive: true }).then((r) => {
      if (r.ok && signedIn && visitor) localStorage.removeItem("blitzer_visitor");
    }).catch(() => {});
  } catch { /* never in the way of the page */ }
}
let broken = 0;
function broke(error) {
  if (++broken > 5) return;
  const frames = String(error?.stack ?? "").split("\n").flatMap((line) => {
    const at = line.match(/^\s*(?:at )?(.*?)[ @(]*((?:https?|wasm):[^\s)]+?):(\d+)(?::(\d+))?\)?$/);
    return at ? [{ function: at[1] || "?", filename: at[2], lineno: Number(at[3]), colno: Number(at[4] ?? 0) }] : [];
  });
  tell({ fault: { kind: error?.name ?? "Error", message: String(error?.message ?? error), place: "", frames: frames.slice(0, 30).reverse() } });
}
addEventListener("error", (event) => { if (event.error) broke(event.error); });
addEventListener("unhandledrejection", (event) => broke(event.reason));
Promise.resolve(renew()).then(() => tell({ name: "$pageview" }));
addEventListener("pagehide", () => tell({ name: "$pageleave" }));
document.addEventListener("click", (event) => {
  const used = event.target.closest("[data-event]");
  if (!used) return;
  const { section, round_number } = used.dataset, name = used.dataset.event;
  tell({ name, facts: section ? { section, destination: used.getAttribute("href") } : { round_number: Number(round_number) } });
});

const form = document.querySelector("form[data-wasm]");
if (form) pad(form);
const live = document.querySelector("[data-follow]");
if (live) follow(live.dataset.follow, live.dataset.version);

// Asks the server for something the language model writes. Gives whether it worked, and the text.
async function written(url, options) {
  await renew();
  try {
    const answer = await fetch(url, options);
    return [answer.ok, await answer.text()];
  } catch {
    return [false, "Couldn't reach Blitzer. Please try again."];
  }
}

// The story of a finished game may still have to be written. Without one the page says nothing.
const tale = document.querySelector("[data-story]");
if (tale) {
  tale.hidden = false;
  written(tale.dataset.story).then(([ok, text]) => {
    if (ok) tale.querySelector(".told").textContent = text;
    else tale.hidden = true;
  });
}

const recap = document.querySelector("[data-recap]");
if (recap) {
  const button = recap.querySelector("button"), told = recap.querySelector(".told"), voice = window.speechSynthesis;
  let text = "";
  recap.hidden = false;
  const stop = () => { voice?.cancel(); button.textContent = "Play again"; };
  const speak = () => {
    if (!voice) { button.hidden = true; return; }
    voice.cancel();
    const line = new SpeechSynthesisUtterance(text);
    line.onend = () => { button.textContent = "Play again"; };
    voice.speak(line);
    button.textContent = "Stop";
  };
  button.addEventListener("click", async () => {
    if (text) return button.textContent === "Stop" ? stop() : speak();
    button.disabled = true;
    button.textContent = "Writing…";
    const [ok, said] = await written(recap.dataset.recap, { method: "POST" });
    button.disabled = false;
    button.textContent = "Play recap";
    told.textContent = said;
    told.hidden = false;
    if (ok) { text = said; speak(); }
  });
  addEventListener("pagehide", () => voice?.cancel());
}

const chat = document.querySelector("[data-chat]");
if (chat) {
  const log = chat.querySelector(".log"), ask = chat.querySelector("form"), box = ask.elements.ask, messages = [];
  const say = (text, kind) => {
    const line = document.createElement("p");
    line.className = "said " + kind;
    line.textContent = text;
    log.append(line);
    log.scrollTop = log.scrollHeight;
    return line;
  };
  const send = async (question) => {
    if (!question.trim() || box.disabled) return;
    chat.querySelector(".asks")?.remove();
    say(question, "mine");
    box.value = "";
    box.disabled = true;
    const waiting = say("Thinking…", "");
    messages.push({ role: "user", content: question });
    const [ok, text] = await written(chat.dataset.chat, { method: "POST", body: JSON.stringify({ messages }) });
    waiting.textContent = text;
    if (ok) messages.push({ role: "assistant", content: text });
    else { waiting.classList.add("bad"); messages.pop(); }
    log.scrollTop = log.scrollHeight;
    box.disabled = false;
    box.focus();
  };
  ask.addEventListener("submit", (event) => { event.preventDefault(); send(box.value); });
  log.addEventListener("click", (event) => { if (event.target.matches(".chip")) send(event.target.textContent); });
}

const odds = document.querySelector("[data-odds]");
if (odds) {
  written(odds.dataset.odds).then(([ok, html]) => { if (ok) { odds.innerHTML = html; odds.hidden = false; } });
}

for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const text = button.previousElementSibling;
    try {
      await navigator.clipboard.writeText(text.textContent);
      button.textContent = "Copied";
    } catch {
      getSelection().selectAllChildren(text);
    }
  });
}

for (const button of document.querySelectorAll("[data-prints]")) {
  button.addEventListener("click", () => {
    tell({ name: "printable_print_clicked", facts: { printable: button.dataset.prints } });
    document.body.dataset.printing = button.dataset.prints;
    addEventListener("afterprint", () => delete document.body.dataset.printing, { once: true });
    print();
  });
}

// The calculator adds up with the score pad's rules, over the same buffer.
async function calculator(calc) {
  const { instance } = await WebAssembly.instantiateStreaming(fetch(calc.dataset.calc));
  const wasm = instance.exports, rows = [...calc.querySelectorAll("li")], shown = calc.querySelector(".row output");
  const [fewer, more] = [calc.querySelector("[data-fewer]"), calc.querySelector("[data-more]")];
  let players = 4;
  function draw() {
    const boxes = rows.slice(0, players).flatMap((row) => [...row.querySelectorAll(".box")]);
    const size = HEAD + boxes.length, ptr = wasm.blood_alloc(size * 4, 16) >>> 0;
    new Int32Array(wasm.memory.buffer, ptr, size).set([0, EMPTY, 0, 0, ...boxes.map((box) => (box.value ? Number(box.value) : EMPTY))]);
    rows.forEach((row, seat) => {
      row.hidden = seat >= players;
      if (row.hidden) return;
      const points = wasm.pad_points(ptr, size, seat), gets = row.querySelector(".gets");
      gets.textContent = points === EMPTY ? "" : (points > 0 ? "+" : "") + String(points).replace("-", "−");
      gets.classList.toggle("neg", points !== EMPTY && points < 0);
    });
    calc.querySelector("[role=status]").textContent =
      wasm.pad_issue(ptr, size) === 2 ? "Nobody has 0 left yet. A round ends when someone empties their Blitz pile." : "";
    wasm.blood_free(ptr, size * 4);
    shown.textContent = players;
    fewer.disabled = players === 2;
    more.disabled = players === rows.length;
  }
  calc.addEventListener("input", () => tell({ name: "score_calculator_used", facts: { player_count: players } }), { once: true });
  calc.addEventListener("input", ({ target }) => {
    if (target.matches(".box")) {
      const digits = target.value.replace(/\D/g, "");
      target.value = digits && Math.min(target.dataset.most, digits);
    }
    draw();
  });
  fewer.addEventListener("click", () => { players--; draw(); });
  more.addEventListener("click", () => { players++; draw(); });
  calc.querySelector("[data-clear]").addEventListener("click", () => {
    for (const box of calc.querySelectorAll(".box")) box.value = "";
    draw();
  });
  draw();
}
const calc = document.querySelector("[data-calc]");
if (calc) calculator(calc);

// A phone's photo is far bigger than the page needs, so it is shrunk before it is sent.
async function shrink(file) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height));
  const canvas = new OffscreenCanvas(Math.round(picture.width * scale), Math.round(picture.height * scale));
  canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
}

const photo = document.querySelector("[data-photo]");
if (photo) {
  const { photo: file, caption, round } = photo.elements;
  const [seen, problem, button] = ["img", "[role=alert]", "button"].map((part) => photo.querySelector(part));
  file.addEventListener("change", () => {
    URL.revokeObjectURL(seen.src);
    seen.hidden = !file.files[0];
    if (file.files[0]) seen.src = URL.createObjectURL(file.files[0]);
  });
  photo.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    button.textContent = "Uploading…";
    problem.textContent = "";
    const body = await shrink(file.files[0]).catch(() => null);
    const about = new URLSearchParams({ caption: caption.value, round: round.value });
    const [ok, said] = body ? await written(`${photo.dataset.photo}?${about}`, { method: "POST", body }) : [false, "That photo couldn't be read. Try a JPEG or PNG."];
    if (ok) return location.reload();
    problem.textContent = said;
    button.disabled = false;
    button.textContent = "Upload";
  });
}

// Sends something through the phone's share sheet, or copies it. Gives how, or nothing when the
// player changed their mind.
async function send(what, file) {
  try {
    if (file && navigator.canShare?.({ files: [file] })) return await navigator.share({ ...what, files: [file] }), "image";
    if (navigator.share) return await navigator.share(what), "link";
    await navigator.clipboard.writeText([what.text, what.url].filter(Boolean).join(" "));
    return "copy";
  } catch (error) {
    if (error.name === "AbortError") return "";
    throw error;
  }
}

// Draws a picture of a result or a year, in the shape phones show largest in a chat.
async function poster(canvas, picture) {
  await Promise.all(["700 80px Fraunces", "400 34px Inter", "700 34px Inter"].map((font) => document.fonts.load(font)));
  const [wide, tall, left, right] = [1080, 1350, 88, 992];
  canvas.width = wide;
  canvas.height = tall;
  const draw = canvas.getContext("2d"), cream = "#fff7ea";
  draw.fillStyle = "#290806";
  draw.fillRect(0, 0, wide, tall);
  const text = (words, x, y, font, { alpha = 1, align = "left", room = right - left } = {}) => {
    draw.font = font;
    draw.globalAlpha = alpha;
    draw.fillStyle = cream;
    draw.textAlign = align;
    let shown = words;
    while (shown && draw.measureText(shown === words ? words : shown + "…").width > room) shown = [...shown].slice(0, -1).join("");
    draw.fillText(shown === words ? words : shown.trimEnd() + "…", x, y);
    draw.globalAlpha = 1;
  };
  const rule = (y) => { draw.globalAlpha = 0.22; draw.fillStyle = cream; draw.fillRect(left, y, right - left, 2); draw.globalAlpha = 1; };
  const bar = (y, part, color, alpha) => {
    draw.globalAlpha = alpha;
    draw.fillStyle = color;
    draw.beginPath();
    draw.roundRect(left, y, Math.max(14, (right - left) * part), 14, 7);
    draw.fill();
    draw.globalAlpha = 1;
  };
  text(picture.kicker.toUpperCase(), left, 112, "400 28px Inter", { alpha: 0.7 });
  const size = [104, 88, 76, 64, 54].find((px) => { draw.font = `700 ${px}px Fraunces`; return draw.measureText(picture.title).width <= right - left; }) ?? 54;
  text(picture.title, left, 232, `700 ${size}px Fraunces`);
  text(picture.sub, left, 296, "400 38px Inter", { alpha: 0.8 });
  let y = 350;
  const across = picture.numbers.length === 3 ? 3 : 2, column = (right - left) / across;
  picture.numbers.forEach((item, i) => {
    const x = left + (i % across) * column, top = y + Math.floor(i / across) * 200;
    text(item.value, x, top + 100, "700 112px Fraunces", { room: column - 20 });
    text(item.label, x, top + 150, "400 34px Inter", { alpha: 0.8, room: column - 20 });
  });
  y += Math.ceil(picture.numbers.length / across) * 200;
  const lines = tall - 130 - picture.lines.length * 78;
  const step = Math.min(116, (lines - y - 20) / Math.max(1, picture.rows.length + (picture.more ? 0.5 : 0)));
  for (const row of picture.rows) {
    text(row.name, left, y + 40, "400 34px Inter", { room: 620 });
    text(row.value, right, y + 40, "700 34px Inter", { align: "right" });
    bar(y + 56, 1, cream, 0.22);
    if (row.part > 0) bar(y + 56, row.part / 100, row.color || cream, 1);
    y += step;
  }
  if (picture.more) text(picture.more, left, y + 26, "400 26px Inter", { alpha: 0.7 });
  picture.lines.forEach((line, i) => {
    const top = lines + i * 78;
    rule(top);
    text(line.label, left, top + 50, "400 34px Inter", { alpha: 0.75, room: 250 });
    text(line.value, left + 274, top + 50, "700 34px Inter", { room: right - left - 274 });
  });
  rule(tall - 130);
  text("Scored with Blitzer", left, tall - 72, "400 30px Inter", { alpha: 0.8 });
  text("blitzer.fun", right, tall - 72, "700 30px Inter", { align: "right" });
  return new Promise((done) => canvas.toBlob(done, "image/png"));
}

for (const share of document.querySelectorAll("[data-poster]")) {
  const [canvas, button, status] = ["canvas", "button", "[role=status]"].map((part) => share.querySelector(part));
  const { file: name, text, link, counts, scope } = share.dataset;
  // The share sheet only opens within a moment of the tap, so the picture is drawn beforehand.
  let file;
  poster(canvas, JSON.parse(share.dataset.poster)).then((blob) => {
    file = new File([blob], name, { type: "image/png" });
    if (scope && !navigator.canShare?.({ files: [file] })) button.textContent = "Save the picture";
  }).catch(broke);
  button.addEventListener("click", async () => {
    try {
      let method = "download";
      if (scope && file && !navigator.canShare?.({ files: [file] })) {
        const save = document.createElement("a");
        save.href = URL.createObjectURL(file);
        save.download = name;
        save.click();
        setTimeout(() => URL.revokeObjectURL(save.href), 10000);
      } else method = await send({ text, url: link }, file);
      if (!method) return;
      button.textContent = { copy: "Link copied", download: "Saved" }[method] ?? "Shared";
      tell({ name: counts, facts: { scope, method } });
    } catch {
      status.textContent = "Couldn't share. Copy the address from your browser instead.";
    }
  });
}

for (const button of document.querySelectorAll("[data-invites]")) {
  button.addEventListener("click", async () => {
    try {
      const method = await send({ text: button.dataset.text, url: button.dataset.invites });
      if (!method) return;
      button.textContent = method === "copy" ? "Copied" : "Sent";
      tell({ name: "game_over_guest_invite", facts: { method } });
    } catch {
      button.textContent = "Couldn't share";
    }
  });
}
