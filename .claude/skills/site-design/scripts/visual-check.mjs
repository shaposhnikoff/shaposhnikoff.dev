#!/usr/bin/env node
/**
 * Render real pages in headless Chrome, save screenshots and audit the layout.
 *
 * Usage:
 *   node visual-check.mjs [--out DIR] [--base URL] [--widths 320,672] [--themes light,dark]
 *                         [--font-step 3] [--menu] [--full] [PATH ...]
 *
 * Without --base the script builds the site with Hugo into a temporary directory
 * and serves it itself, so it never touches public/ or a running dev server.
 * Defaults cover both sides of every breakpoint, in both themes.
 * No npm dependencies: needs Node 22+ (global WebSocket), Hugo and Chrome.
 * Exit code: 0 clean, 1 findings, 2 could not run.
 */
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const DEFAULT_PATHS = ["/", "/cv/", "/ham/", "/devops/", "/projects/", "/projects/kvpass/", "/blog/",
  "/blog/article-04-addressing-vlan-design/", "/blog/article-21-monitoring-alerts/", "/contact/"];
const CHROME_CANDIDATES = [process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".xml": "application/xml", ".txt": "text/plain" };
const CONCURRENCY = 4;
const COMMAND_TIMEOUT_MS = 10000;

function parseArgs(argv) {
  const opts = { widths: [320, 671, 672, 1055, 1056, 1312], themes: ["light", "dark"], fontStep: 0, menu: false, full: false, paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") opts.out = resolve(argv[++i]);
    else if (a === "--base") opts.base = argv[++i].replace(/\/$/, "");
    else if (a === "--widths") opts.widths = argv[++i].split(",").map(Number);
    else if (a === "--themes") opts.themes = argv[++i].split(",");
    else if (a === "--font-step") opts.fontStep = Number(argv[++i]);
    else if (a === "--menu") opts.menu = true;
    else if (a === "--full") opts.full = true;
    else if (a.startsWith("--")) throw new Error(`Unknown option ${a}`);
    else opts.paths.push(a);
  }
  if (!opts.paths.length) opts.paths = DEFAULT_PATHS;
  opts.out ??= mkdtempSync(join(tmpdir(), "site-design-shots-"));
  return opts;
}

function serve(dir) {
  const server = createServer((req, res) => {
    let file = normalize(join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (!file.startsWith(dir)) return res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) return res.writeHead(404).end("not found");
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

async function launchChrome(profile) {
  const bin = CHROME_CANDIDATES.find((p) => p && existsSync(p));
  if (!bin) throw new Error("Chrome not found; set CHROME_PATH");
  const proc = spawn(bin, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const url = await new Promise((ok, fail) => {
    let buf = "";
    const timer = setTimeout(() => fail(new Error("Chrome did not start in 20 s")), 20000);
    proc.stderr.on("data", (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\S+)/);
      if (m) { clearTimeout(timer); ok(m[1]); }
    });
    proc.on("exit", () => { clearTimeout(timer); fail(new Error("Chrome exited early")); });
  });
  return { proc, url };
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = () => fail(new Error("CDP connection failed")); });
  let id = 0;
  const pending = new Map();
  const waiters = new Map();
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id) {
      const p = pending.get(msg.id);
      if (!p) return; // answered after its timeout
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.fail(new Error(msg.error.message)); else p.ok(msg.result);
    } else {
      const key = `${msg.sessionId}:${msg.method}`;
      waiters.get(key)?.();
      waiters.delete(key);
    }
  };
  return {
    send: (method, params = {}, sessionId) => new Promise((ok, fail) => {
      const own = ++id;
      const timer = setTimeout(() => { pending.delete(own); fail(new Error(`${method} timed out`)); }, COMMAND_TIMEOUT_MS);
      pending.set(own, { ok, fail, timer });
      ws.send(JSON.stringify({ id: own, method, params, sessionId }));
    }),
    once: (method, sessionId) => new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(new Error(`${method} timed out`)), 15000);
      waiters.set(`${sessionId}:${method}`, () => { clearTimeout(timer); ok(); });
    }),
    close: () => ws.close(),
  };
}

/** Runs inside the page. Returns a list of { rule, detail }. */
function audit() {
  const out = [];
  const add = (rule, detail) => out.push({ rule, detail });
  const vw = document.documentElement.clientWidth;
  const name = (el) => el.tagName.toLowerCase() + (el.classList.length ? "." + [...el.classList].join(".") : "") +
    ` "${(el.textContent || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 30)}"`;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && r.right > 0;
  };
  const scrolls = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return true;
    }
    return false;
  };
  const all = [...document.body.querySelectorAll("*")].filter(visible);

  // 1. Nothing may push the page sideways.
  if (document.documentElement.scrollWidth > vw) add("overflow", `page is ${document.documentElement.scrollWidth}px wide in a ${vw}px viewport`);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 && !scrolls(el) && !el.closest("svg")) add("overflow", `${name(el)} ends at ${Math.round(r.right)}px`);
  }

  // 2. Text must not be clipped by its own box.
  for (const el of all) {
    const s = getComputedStyle(el);
    if (s.overflowX === "hidden" && el.scrollWidth > el.clientWidth + 1 && el.children.length === 0) add("clipped", name(el));
  }

  // 3. Key lines: top-level blocks start on the shared left edge of their container.
  const edge = (el) => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft);
  const wraps = [...document.querySelectorAll(".wrap")].filter(visible);
  if (wraps.length) {
    const ref = edge(wraps[0]);
    for (const w of wraps) if (Math.abs(edge(w) - ref) > 1) add("key-line", `${name(w)} starts at ${edge(w)}px, header at ${ref}px`);
  }
  const head = document.querySelector(".article-head");
  const body = document.querySelector(".single-body, .article-head ~ .prose");
  if (head && body) {
    const d = head.getBoundingClientRect().left - body.getBoundingClientRect().left;
    if (Math.abs(d) > 1) add("key-line", `article title and body are ${Math.round(d)}px apart`);
  }

  // 4. Touch targets: standalone controls, not links inside running text.
  const min = vw < 672 ? 44 : 24;
  for (const el of document.querySelectorAll("button, .nav a, .brand")) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height < min - 0.5 || (el.tagName === "BUTTON" && r.width < min - 0.5)) {
      add("target-size", `${name(el)} is ${Math.round(r.width)}x${Math.round(r.height)}, minimum ${min}`);
    }
  }

  // 5. Hierarchy: one h1, no skipped levels, sizes never grow with depth.
  const hs = [...document.querySelectorAll("main :is(h1,h2,h3,h4)")].filter(visible);
  const h1 = hs.filter((h) => h.tagName === "H1").length;
  if (h1 !== 1) add("hierarchy", `${h1} h1 elements`);
  let prev = 0;
  const sizes = {};
  for (const h of hs) {
    const level = Number(h.tagName[1]);
    if (prev && level > prev + 1) add("hierarchy", `h${prev} is followed by ${name(h)}`);
    prev = level;
    sizes[level] = Math.max(sizes[level] ?? 0, parseFloat(getComputedStyle(h).fontSize));
  }
  const levels = Object.keys(sizes).map(Number).sort();
  for (let i = 1; i < levels.length; i++) {
    if (sizes[levels[i]] > sizes[levels[i - 1]]) add("hierarchy", `h${levels[i]} (${sizes[levels[i]]}px) is larger than h${levels[i - 1]} (${sizes[levels[i - 1]]}px)`);
  }

  // 6. Text: minimum size and WCAG AA contrast, measured on rendered colors.
  const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  const rgba = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const backdrop = (el) => {
    const layers = [];
    for (let p = el; p; p = p.parentElement) {
      const c = rgba(getComputedStyle(p).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] === 1) break;
    }
    return layers.reverse().reduce((acc, c) => over(c, acc), [255, 255, 255, 1]);
  };
  const lum = (c) => c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const seen = new Set();
  for (const el of all) {
    if (el.closest("[aria-hidden=true], :disabled, .skip-link, svg")) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const s = getComputedStyle(el);
    const size = parseFloat(s.fontSize);
    const label = el.className && typeof el.className === "string" ? `.${el.className.split(" ")[0]}` : `${el.parentElement.className ? "." + String(el.parentElement.className).split(" ")[0] + " > " : ""}${el.tagName.toLowerCase()}`;
    if (size < 12 - 0.01) { const k = `s${label}`; if (!seen.has(k)) { seen.add(k); add("text-size", `${label} is ${size.toFixed(1)}px, minimum 12`); } }
    const bg = backdrop(el);
    const a = lum(over(rgba(s.color), bg));
    const b = lum(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const need = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < need) { const k = `c${label}`; if (!seen.has(k)) { seen.add(k); add("contrast", `${label} is ${ratio.toFixed(2)}:1, needs ${need}:1`); } }
  }
  return out;
}

async function checkPage(cdp, base, opts, { path, width, theme }) {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const call = (m, p) => cdp.send(m, p, sessionId);
  try {
    await call("Page.enable");
    await call("Emulation.setDeviceMetricsOverride", { width, height: width < 672 ? 800 : 900, deviceScaleFactor: 1, mobile: width < 672 });
    await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }, { name: "prefers-reduced-motion", value: "reduce" }] });
    if (opts.fontStep) await call("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("fontStep","${opts.fontStep}")}catch(e){}` });
    const loaded = cdp.once("Page.loadEventFired", sessionId);
    const nav = await call("Page.navigate", { url: base + path });
    if (nav.errorText) throw new Error(`${path}: ${nav.errorText}`);
    await loaded;
    const evaluate = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(`${path}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    };
    const status = await evaluate("performance.getEntriesByType('navigation')[0].responseStatus");
    if (status >= 400) throw new Error(`${path}: HTTP ${status}`);
    await evaluate("document.fonts.ready.then(() => true)");
    if (opts.menu) await evaluate("document.querySelector('[data-nav-burger]')?.click()");
    const findings = await evaluate(`(${audit})()`);
    const slug = path.replace(/^\/|\/$/g, "").replaceAll("/", "_") || "home";
    const suffix = `${opts.menu ? "-menu" : ""}${opts.fontStep ? `-font${opts.fontStep}` : ""}`;
    const file = join(opts.out, `${slug}-${width}-${theme}${suffix}.png`);
    const { cssContentSize } = await call("Page.getLayoutMetrics");
    const height = Math.min(cssContentSize.height, opts.full ? 16000 : 2400);
    const shot = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 } });
    writeFileSync(file, Buffer.from(shot.data, "base64"));
    return { path, width, theme, file, findings };
  } finally {
    await cdp.send("Target.closeTarget", { targetId }).catch(() => {}); // a stuck tab dies with Chrome
  }
}

/** Headless Chrome occasionally drops a reply; a fresh tab recovers. Other errors are real. */
async function checkWithRetry(cdp, base, opts, job) {
  try {
    return await checkPage(cdp, base, opts, job);
  } catch (err) {
    if (!/timed out/.test(err.message)) throw err;
    console.error(`retrying ${job.path}@${job.width}/${job.theme}: ${err.message}`);
    return checkPage(cdp, base, opts, job);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  mkdirSync(opts.out, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), "site-design-"));
  let server, chrome, cdp;
  try {
    let base = opts.base;
    if (!base) {
      const site = join(work, "site");
      execFileSync("hugo", ["--source", ROOT, "--destination", site, "--baseURL", "/", "--buildDrafts", "--noBuildLock", "--quiet"], { stdio: ["ignore", "ignore", "inherit"] });
      server = await serve(site);
      base = `http://127.0.0.1:${server.address().port}`;
    }
    chrome = await launchChrome(join(work, "profile"));
    cdp = await connect(chrome.url);
    const jobs = opts.paths.flatMap((path) => opts.widths.flatMap((width) => opts.themes.map((theme) => ({ path, width, theme }))));
    const results = new Array(jobs.length);
    let next = 0;
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
      while (next < jobs.length) { const i = next++; results[i] = await checkWithRetry(cdp, base, opts, jobs[i]); }
    }));
    // Group equal findings so one shared defect reads as one line.
    const groups = new Map();
    for (const r of results) for (const f of r.findings) {
      const key = `${f.rule}: ${f.detail}`;
      if (!groups.has(key)) groups.set(key, new Set());
      groups.get(key).add(`${r.path}@${r.width}/${r.theme}`);
    }
    for (const [key, where] of groups) console.log(`${key}\n    ${[...where].slice(0, 4).join("  ")}${where.size > 4 ? `  +${where.size - 4}` : ""}`);
    console.log(`\n${results.length} screenshots in ${opts.out}\n${groups.size} distinct findings`);
    return groups.size ? 1 : 0;
  } finally {
    cdp?.close();
    if (chrome && chrome.proc.exitCode === null) {
      const exited = new Promise((ok) => chrome.proc.once("exit", ok));
      chrome.proc.kill();
      await exited;
    }
    server?.close();
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().then((code) => process.exit(code), (err) => { console.error(`visual-check: ${err.message}`); process.exit(2); });
