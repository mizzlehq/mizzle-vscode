// The .mizzle formatter, the same rules as `mizzle format` (mizzle/kit/dsl.py,
// format_mizzle). Used when `mizzle lsp` is not available. Text inside ( ) is SQL and
// stays as written; only spaces, indents and blank lines change.

// Outside ( ) a comment starts with //. Inside ( ) the text is SQL: -- starts a comment
// there and // does not (mizzle F34, F35); not inside a $$ string, a /* */ comment (kept)
// or an E'' string (G05). A name there may have any letters and $ (G11). The `u` flag and
// \p{...} classes stand in for Python's Unicode \w and \d; [^\n] for Python's ".".
const W = String.raw`\p{L}\p{N}_` // Python \w
const NAME_START = String.raw`[\p{L}\p{Nl}\p{No}_]` // Python [^\W\d]
const TEXT = String.raw`"(?:[^"\\\n]|\\[^\n])*"`
const TOKENS = String.raw`(?<nl>\n)|(?<ws>[ \t\r]+)|COMMENT|(?<str>${TEXT}|'(?:[^'\n]|'')*')|(?<quoted>\x60(?:[^\x60\n]|\x60\x60)*\x60)|(?<num>\p{Nd}+(?:\.\p{Nd}+)?)|(?<name>NAME)|(?<op>->|@@|::|[@{}()[\],?.:;=+*/<>!|%#~&^$-])`
// PostgreSQL block comments nest. As in mizzle: three levels deep, an open one runs to the
// end of the text ($ without the m flag is Python's \Z).
const LEVEL = String.raw`/\*(?:[^*/]|\*(?!/)|/(?!\*)INNER)*(?:\*/|$)`
const BLOCK = LEVEL.replace("INNER", () => `|${LEVEL.replace("INNER", () => `|${LEVEL}`)}`).replace(
  "INNER",
  "",
)
const DOLLAR = String.raw`\$(?<tag>(?:${NAME_START}[${W}]*)?)\$[\s\S]*?(?:\$\k<tag>\$|$)`
const E_STRING = String.raw`[Ee]'(?:[^'\\\n]|\\[^\n]|'')*'`
const TOKEN = new RegExp(
  TOKENS.replace("COMMENT", "(?<comment>//[^\\n]*)").replace("NAME", "[A-Za-z_][A-Za-z0-9_]*"),
  "uy",
)
const SQL_TOKEN = new RegExp(
  TOKENS.replace(
    "COMMENT",
    () => `(?<sql>${DOLLAR}|${BLOCK}|${E_STRING})|(?<comment>--[^\\n]*)`,
  ).replace("NAME", () => `${NAME_START}(?:[${W}$\\uFEFF]|[^\\x00-\\x7F\\x85\\s])*`),
  "uy",
)

// What Python's rstrip() takes off: not U+FEFF, but U+0085 and U+001C to U+001F.
// biome-ignore lint/suspicious/noControlCharactersInRegex: Python counts them as spaces
const TRAILING = /(?:(?!\uFEFF)[\s\x1C-\x1F\x85])+$/u

type Token = { kind: string; text: string; start: number }

/** The tokens of text that starts inside `depth` ( ); a character that fits no token is
 * skipped (mizzle _scan). */
function tokens(line: string, depth: number): Token[] {
  const found: Token[] = []
  let at = 0
  while (at < line.length) {
    const re = depth > 0 ? SQL_TOKEN : TOKEN
    re.lastIndex = at
    const m = re.exec(line)
    if (m === null || m.groups === undefined) {
      at += (line.codePointAt(at) ?? 0) > 0xffff ? 2 : 1
      continue
    }
    const kind = Object.keys(m.groups).find((k) => m.groups?.[k] !== undefined) ?? ""
    if (kind === "op" && (m[0] === "(" || m[0] === ")")) depth += m[0] === "(" ? 1 : -1
    found.push({ kind, text: m[0], start: at })
    at = re.lastIndex
  }
  return found
}

/** Per line: how much of its start is the rest of a $$ string or block comment from an
 * earlier line (mizzle _carried, G05), or null when the text cannot be read. The ( ) and
 * { } are checked here, on the whole text as mizzle's reader reads it: line by line, a
 * block comment nested deeper than it reads may close on one line but not across lines,
 * and the formatter then counts as mizzle format does. */
function carried(text: string): number[] | null {
  const lines = text.split("\n")
  const starts = [0]
  for (const line of lines) starts.push(starts[starts.length - 1] + line.length + 1)
  const found = lines.map(() => 0)
  const toks = tokens(text, 0)
  if (toks.reduce((sum, t) => sum + t.text.length, 0) !== text.length) return null // skipped
  let parens = 0
  let braces = 0
  for (const t of toks) {
    if (t.kind === "op" && (t.text === "(" || t.text === ")")) parens += t.text === "(" ? 1 : -1
    else if (t.kind === "op" && (t.text === "{" || t.text === "}") && parens === 0)
      braces += t.text === "{" ? 1 : -1
    if (parens < 0 || braces < 0) return null
    if (t.kind !== "sql" || !t.text.includes("\n")) continue
    const end = t.start + t.text.length
    for (let n = starts.findIndex((s) => s > t.start); n < lines.length && starts[n] < end; n++)
      found[n] = Math.min(end - starts[n], lines[n].length)
  }
  return parens === 0 && braces === 0 ? found : null
}

const width = (text: string): number => [...text].length

const pad = (text: string, to: number): string => text + " ".repeat(Math.max(0, to - width(text)))

/** The formatted text, or null when the file cannot be read (it is then left as it is). */
export function formatMizzle(source: string): string | null {
  const text = source.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n") // BOM (F40); one line ending (H29)
  const out: [string, boolean][] = [] // [line, kept as written]
  const opens = new Set<number>() // lines of out that end in {, before any comment
  const group: [number, string, string[]][] = [] // a run of column lines
  let braces = 0
  let parens = 0
  let block = ""

  const flush = (): void => {
    if (group.length > 0) {
      const widths = [0, 1].map((k) => Math.max(...group.map(([, , parts]) => width(parts[k]))))
      for (const [i, indent, parts] of group) {
        const padded = parts.map((w, k) => (k < 2 && k + 1 < parts.length ? pad(w, widths[k]) : w))
        out[i] = [indent + padded.join(" "), false]
      }
    }
    group.length = 0
  }

  const track = (kind: string, tok: string): void => {
    if (kind !== "ws" && kind !== "comment") {
      opens.delete(out.length) // a comment may end in { too
      if (kind === "op" && tok === "{") opens.add(out.length)
    }
    if (kind !== "op") return
    if (tok === "(" || tok === ")") parens += tok === "(" ? 1 : -1
    else if ((tok === "{" || tok === "}") && parens === 0) braces += tok === "{" ? 1 : -1
  }

  const skip = carried(text)
  if (skip === null) return null
  for (const [n, raw] of text.split("\n").entries()) {
    const toks = tokens(raw.slice(skip[n]), parens)
    if (parens > 0) {
      // inside ( ): SQL, as written; a { or } after the ")" counts too (mizzle F36)
      flush()
      for (const t of toks) track(t.kind, t.text)
      out.push([raw, true])
      continue
    }
    const parts: string[] = []
    let depth = braces
    let first = ""
    let gap = true
    for (const t of toks) {
      const tok = t.kind === "comment" ? t.text.replace(TRAILING, "") : t.text
      if (t.kind === "ws" && parens === 0) {
        gap = true
        continue
      }
      if (first === "") {
        first = t.kind === "op" || t.kind === "name" ? tok : `<${t.kind}>`
        if (first === "}") depth -= 1
      }
      if (gap) parts.push(tok)
      else parts[parts.length - 1] += tok
      gap = false
      track(t.kind, tok)
    }
    if (parts.length === 0) {
      flush()
      out.push(["", false])
      continue
    }
    if (depth === 0 && ["table", "view", "enum", "role"].includes(first)) block = first
    const indent = "  ".repeat(Math.max(depth, 0))
    out.push([indent + parts.join(" "), false])
    const column =
      depth === 1 &&
      (block === "table" || block === "view") &&
      !["@", "@@", "}", "<comment>"].includes(first) &&
      parts.length >= 2 &&
      parens === 0
    if (column) group.push([out.length - 1, indent, parts])
    else flush()
  }
  flush()
  const lines: string[] = []
  let lastOut = -1 // where the last of lines is in out
  out.forEach(([line, kept], i) => {
    const next =
      out
        .slice(i + 1)
        .find(([n]) => n !== "")?.[0]
        .trimStart() ?? ""
    const last = lines.at(-1)
    if (
      !kept &&
      line === "" &&
      (last === undefined || last === "" || opens.has(lastOut) || next.startsWith("}"))
    ) {
      return
    }
    lines.push(line)
    lastOut = i
  })
  while (lines.at(-1) === "") lines.pop()
  return `${lines.join("\n")}\n`
}
