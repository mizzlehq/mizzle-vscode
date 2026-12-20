import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { test } from "node:test"
import oniguruma from "vscode-oniguruma"
import textmate from "vscode-textmate"

const require = createRequire(import.meta.url)
await oniguruma.loadWASM(readFileSync(require.resolve("vscode-oniguruma/release/onig.wasm")).buffer)

const registry = new textmate.Registry({
  onigLib: Promise.resolve({
    createOnigScanner: (patterns: string[]) => new oniguruma.OnigScanner(patterns),
    createOnigString: (text: string) => new oniguruma.OnigString(text),
  }),
  loadGrammar: async (scope: string) =>
    scope === "source.mizzle"
      ? textmate.parseRawGrammar(
          readFileSync(new URL("../syntaxes/mizzle.tmLanguage.json", import.meta.url), "utf8"),
          "mizzle.tmLanguage.json",
        )
      : null,
})
const grammar = await registry.loadGrammar("source.mizzle")

/** The innermost scope of each token, as [text, scope] pairs (spaces left out). */
function scopes(source: string): [string, string][] {
  let stack = textmate.INITIAL
  const found: [string, string][] = []
  for (const line of source.split("\n")) {
    const result = grammar?.tokenizeLine(line, stack)
    if (result === undefined) throw new Error("no grammar")
    for (const t of result.tokens) {
      const text = line.slice(t.startIndex, t.endIndex).trim()
      if (text) found.push([text, t.scopes.at(-1) ?? ""])
    }
    stack = result.ruleStack
  }
  return found
}

const scopeOf = (source: string, text: string): string | undefined =>
  scopes(source).find(([t]) => t === text)?.[1]

test("tables, columns, types and attributes", () => {
  const source = [
    "// people",
    'table auth.users @comment("x") {',
    "  id    serial       @id",
    "  email varchar(255)? @default(lower('A'))",
    "  org   integer -> orgs.id",
    '  @@index(email) @name("i")',
    "}",
  ].join("\n")
  assert.equal(scopeOf(source, "// people"), "comment.line.double-slash.mizzle")
  assert.equal(scopeOf(source, "table"), "keyword.other.mizzle")
  assert.equal(scopeOf(source, "auth.users"), "entity.name.type.mizzle")
  assert.equal(scopeOf(source, "id"), "variable.other.property.mizzle")
  assert.equal(scopeOf(source, "serial"), "support.type.mizzle")
  assert.equal(scopeOf(source, "varchar"), "support.type.mizzle")
  assert.equal(scopeOf(source, "255"), "constant.numeric.mizzle")
  assert.equal(scopeOf(source, "?"), "keyword.operator.optional.mizzle")
  assert.equal(scopeOf(source, "default"), "entity.other.attribute-name.mizzle")
  assert.equal(scopeOf(source, "lower"), "entity.name.function.mizzle")
  assert.equal(scopeOf(source, "A"), "string.quoted.single.mizzle")
  assert.equal(scopeOf(source, "->"), "keyword.operator.arrow.mizzle")
  assert.equal(scopeOf(source, "orgs.id"), "entity.name.type.mizzle")
  assert.equal(scopeOf(source, "@@"), "punctuation.definition.attribute.mizzle")
  assert.equal(scopeOf(source, "index"), "entity.other.attribute-name.mizzle")
})

test("enums, roles and views", () => {
  const source = [
    "enum role { admin, `odd one` }",
    "role app_user @login",
    "view active { id integer } as (",
    "  select id from users",
    ")",
  ].join("\n")
  assert.equal(scopeOf(source, "enum"), "keyword.other.mizzle")
  assert.equal(scopeOf(source, "admin"), "variable.other.enummember.mizzle")
  assert.equal(scopeOf(source, "`odd one`"), "variable.other.enummember.mizzle")
  assert.equal(scopeOf(source, "app_user"), "entity.name.type.mizzle")
  assert.equal(scopeOf(source, "as"), "keyword.other.mizzle")
  assert.equal(scopeOf(source, "select id from users"), "meta.embedded.block.sql")
})

test("inside ( ), -- is a SQL comment and // is SQL", () => {
  const source = [
    "table t {",
    "  a int @default(",
    "    0 -- zero (kept)",
    "  )",
    "  b int @default(1)",
    "  @@check(a // 2 > 0)",
    "}",
  ].join("\n")
  assert.equal(scopeOf(source, "-- zero (kept)"), "comment.line.double-dash.mizzle")
  // The ")" in the comment closed nothing: the attribute ends on the next line.
  assert.equal(scopeOf(source, ")"), "punctuation.section.parens.end.mizzle")
  assert.equal(scopeOf(source, "b"), "variable.other.property.mizzle")
  assert.notEqual(scopeOf(source, "//"), "comment.line.double-slash.mizzle")
})

test("inside ( ), $$ strings, /* */ comments and E'' strings hold -- and )", () => {
  const source = [
    "table t {",
    "  a text @default($$ -- not ) $$)",
    "  b text @default($tag$ two",
    "    -- lines ) $tag$)",
    "  c int @default(0 /* x ) /* nested -- */ */)",
    "  d text @default(E'it\\'s -- )')",
    "  @@check(prix_é > 0 AND naïve$x(1) > 0)",
    "  e int",
    "}",
  ].join("\n")
  assert.equal(scopeOf(source, "-- not )"), "string.quoted.other.dollar.mizzle")
  assert.equal(scopeOf(source, "-- lines )"), "string.quoted.other.dollar.mizzle")
  assert.equal(scopeOf(source, "x )"), "comment.block.mizzle")
  assert.equal(scopeOf(source, "nested --"), "comment.block.mizzle")
  assert.equal(scopeOf(source, "\\'"), "constant.character.escape.mizzle")
  assert.equal(scopeOf(source, "s -- )"), "string.quoted.single.mizzle")
  assert.equal(scopeOf(source, "naïve$x"), "entity.name.function.mizzle")
  // Each ")" in a string or comment closed nothing: e is still a column.
  assert.equal(scopeOf(source, "e"), "variable.other.property.mizzle")
  assert.equal(
    scopes(source).some(([, s]) => s === "comment.line.double-dash.mizzle"),
    false,
  )
})
