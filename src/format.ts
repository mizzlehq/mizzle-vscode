// The .mizzle formatter, the same rules as `mizzle format` (mizzle/kit/dsl.py,
// format_mizzle). Used when `mizzle lsp` is not available. Text inside ( ) is SQL and
// stays as written; only spaces, indents and blank lines change.

// Outside ( ) a comment starts with //. Inside ( ) the text is SQL: -- starts a comment
// there and // does not (mizzle F34, F35).
const TOKENS = String.raw`(?<nl>\n)|(?<ws>[ \t\r]+)|(?<comment>COMMENT[^\n]*)|(?<str>"(?:[^"\\\n]|\\.)*"|'(?:[^'\n]|'')*')|(?<quoted>\`(?:[^\`\n]|\`\`)*\`)|(?<num>\d+(?:\.\d+)?)|(?<name>[A-Za-z_][A-Za-z0-9_]*)|(?<op>->|@@|::|[@{}()[\],?.:;=+*/<>!|%#~&^$-])`
const TOKEN = new RegExp(TOKENS.replace("COMMENT", "//"), "y")
const SQL_TOKEN = new RegExp(TOKENS.replace("COMMENT", "--"), "y")

type Token = { kind: string; text: string }

/** The tokens of one line that starts inside `depth` ( ), or null when a character fits
 * no token. */
function tokens(line: string, depth: number): Token[] | null {
  const found: Token[] = []
  let at = 0
  while (at < line.length) {
    const re = depth > 0 ? SQL_TOKEN : TOKEN
    re.lastIndex = at
    const m = re.exec(line)
    if (m === null || m.groups === undefined) return null
    const kind = Object.keys(m.groups).find((k) => m.groups?.[k] !== undefined) ?? ""
    if (kind === "op" && (m[0] === "(" || m[0] === ")")) depth += m[0] === "(" ? 1 : -1
    found.push({ kind, text: m[0] })
    at = re.lastIndex
  }
  return found
}

const width = (text: string): number => [...text].length

const pad = (text: string, to: number): string => text + " ".repeat(Math.max(0, to - width(text)))

/** The formatted text, or null when the file cannot be read (it is then left as it is). */
export function formatMizzle(source: string): string | null {
  const text = source.replace(/^\uFEFF/, "") // a byte order mark (mizzle F40)
  const out: [string, boolean][] = [] // [line, kept as written]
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

  for (const raw of text.split("\n")) {
    const toks = tokens(raw, parens)
    if (toks === null) return null
    if (parens > 0) {
      // inside ( ): SQL, as written; a { or } after the ")" counts too (mizzle F36)
      flush()
      out.push([raw, true])
      for (const t of toks) {
        if (t.kind !== "op") continue
        if (t.text === "(" || t.text === ")") parens += t.text === "(" ? 1 : -1
        else if ((t.text === "{" || t.text === "}") && parens === 0)
          braces += t.text === "{" ? 1 : -1
      }
      if (parens < 0 || braces < 0) return null
      continue
    }
    const parts: string[] = []
    let depth = braces
    let first = ""
    let gap = true
    for (const t of toks) {
      const tok = t.kind === "comment" ? t.text.trimEnd() : t.text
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
      if (t.kind === "op") {
        if (tok === "(" || tok === ")") parens += tok === "(" ? 1 : -1
        else if ((tok === "{" || tok === "}") && parens === 0) braces += tok === "{" ? 1 : -1
      }
      if (parens < 0 || braces < 0) return null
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
  if (braces !== 0 || parens !== 0) return null
  const lines: string[] = []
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
      (last === undefined || last === "" || last.endsWith("{") || next.startsWith("}"))
    ) {
      return
    }
    lines.push(line)
  })
  while (lines.at(-1) === "") lines.pop()
  return `${lines.join("\n")}\n`
}
