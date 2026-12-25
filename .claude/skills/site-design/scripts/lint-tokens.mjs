#!/usr/bin/env node
/**
 * Reject design values that bypass the tokens in static/css/main.css.
 *
 * Usage:
 *   node lint-tokens.mjs          lint the stylesheet, templates and content
 *   node lint-tokens.mjs --hook   same, as a Claude Code PostToolUse hook: reads the
 *                                 event from stdin and stays silent for unrelated files
 *
 * Exit code: 0 clean, 1 violations (2 in hook mode, which feeds them back to Claude).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const CSS = "static/css/main.css";
const BREAKPOINTS = new Set(["672px", "1056px", "1312px", "1584px"]);

/** Token families: which properties they govern and which token names may be used there. */
const RULES = [
  { name: "spacing", props: /^(margin|padding)(-|$)|^(row-|column-)?gap$|^(top|right|bottom|left|inset)(-|$)|^outline-offset$|^text-underline-offset$/, tokens: /^--(s-\d|page-inset|page-bleed|size-header)$/ },
  { name: "font-size", props: /^font-size$/, tokens: /^--(fs-[\w-]+|font-scale)$/ },
  { name: "font-weight", props: /^font-weight$/, tokens: /^--fw-[\w-]+$/ },
  { name: "line-height", props: /^line-height$/, tokens: /^--lh-[\w-]+$/ },
  { name: "letter-spacing", props: /^letter-spacing$/, tokens: /^--ls-[\w-]+$/ },
  { name: "radius", props: /^border(-\w+)*-radius$/, tokens: /^--radius(-\w+)?$/ },
  { name: "size", props: /^(min-|max-)?(width|height|inline-size|block-size)$|^flex-basis$|^grid-template-(columns|rows)$/, tokens: /^--(w-[\w-]+|size-[\w-]+|s-\d)$/ },
];
const LENGTH = /(?<![\w.#-])-?(?:\d+\.?\d*|\.\d+)(px|rem|em|ch|ex|vw|vh|pt|cm|mm|in)\b/g;
const COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lch|lab)\(/i;

const violations = [];
const report = (file, line, rule, text) => violations.push(`${file}:${line} [${rule}] ${text}`);

/** Blank out a region but keep newlines, so reported line numbers stay right. */
const blank = (text) => text.replace(/[^\n]/g, " ");

function blockEnd(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return i + 1;
  }
  return css.length;
}

function lintCss(file) {
  let css = readFileSync(join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, blank);
  const lineOf = (i) => css.slice(0, i).split("\n").length;

  // Paper has its own density, so the print block is the one exemption.
  for (let m; (m = /@media print\s*\{/.exec(css)); ) {
    const end = blockEnd(css, m.index + m[0].length - 1);
    css = css.slice(0, m.index) + blank(css.slice(m.index, end)) + css.slice(end);
  }

  for (const m of css.matchAll(/@media([^{]+)\{/g)) {
    for (const [value] of m[1].matchAll(LENGTH)) {
      if (!BREAKPOINTS.has(value)) report(file, lineOf(m.index), "breakpoint", `${value} is not one of ${[...BREAKPOINTS].join(", ")}`);
    }
  }

  const defined = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  for (const m of css.matchAll(/(?<=[{;]\s*)([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)) {
    const [, prop, raw] = m;
    const value = raw.trim().replace(/\s+/g, " ");
    const line = lineOf(m.index);
    for (const [, token] of value.matchAll(/var\((--[\w-]+)/g)) {
      if (!defined.has(token) && token !== "--font-scale") report(file, line, "unknown-token", `${prop}: ${token} is not defined`);
    }
    if (prop.startsWith("--")) continue;
    if (COLOR.test(value)) report(file, line, "color", `${prop}: ${value}`);
    const rule = RULES.find((r) => r.props.test(prop));
    if (!rule) continue;
    for (const [, token] of value.matchAll(/var\((--[\w-]+)/g)) {
      if (defined.has(token) && !rule.tokens.test(token)) report(file, line, rule.name, `${prop} uses ${token} from another token family`);
    }
    for (const [literal] of value.matchAll(LENGTH)) {
      const number = parseFloat(literal);
      const hairline = literal === "1px" && /gap$/.test(prop);
      const viewport = /v[wh]$/.test(literal) && Math.abs(number) === 100;
      if (number !== 0 && !hairline && !viewport) report(file, line, rule.name, `${prop}: ${value}`);
    }
    if (/^(font-weight|line-height)$/.test(prop) && /^[\d.]+$/.test(value)) report(file, line, rule.name, `${prop}: ${value}`);
    if (rule.name === "radius" && /%/.test(value)) report(file, line, rule.name, `${prop}: ${value}`);
  }
}

function* walk(dir, ext) {
  for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = join(dir, e.name);
    if (e.isDirectory()) yield* walk(path, ext);
    else if (ext.test(e.name)) yield path;
  }
}

/** Inline styles are how one-off values sneak in, so templates and content carry none. */
function lintMarkup(file) {
  const text = readFileSync(join(ROOT, file), "utf8")
    .replace(/^(`{3,}|~{3,})[\s\S]*?^\1/gm, blank)
    .replace(/`[^`\n]*`/g, blank);
  for (const m of text.matchAll(/<[a-z][^<>]*\sstyle\s*=|<style[\s>]/gi)) {
    report(file, text.slice(0, m.index).split("\n").length, "inline-style", "move it to a class in main.css");
  }
}

function hookTargetsDesign() {
  try {
    const event = JSON.parse(readFileSync(0, "utf8"));
    const file = relative(ROOT, resolve(event.cwd ?? ROOT, event.tool_input?.file_path ?? ""));
    return file === CSS || /^layouts\/.*\.html$|^content\/.*\.(md|html)$/.test(file);
  } catch {
    return false;
  }
}

const hook = process.argv.includes("--hook");
if (hook && !hookTargetsDesign()) process.exit(0);

if (existsSync(join(ROOT, CSS))) lintCss(CSS);
for (const file of walk("layouts", /\.html$/)) lintMarkup(file);
for (const file of walk("content", /\.(md|html)$/)) lintMarkup(file);

if (violations.length) {
  console.error(`${violations.length} design token violation(s). Use the scales in DESIGN.md, or add a token there first.\n${violations.join("\n")}`);
  process.exit(hook ? 2 : 1);
}
if (!hook) console.log("Design tokens: clean");
