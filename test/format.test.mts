import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { test } from "node:test"
import { formatMizzle } from "../src/format.ts"

// Each fixture's .out file is what `mizzle format` (Python) gives for its .in file.
const dir = new URL("fixtures/", import.meta.url)

for (const name of readdirSync(dir).filter((f) => f.endsWith(".in.mizzle"))) {
  test(`same as mizzle format: ${name}`, () => {
    const expected = readFileSync(new URL(name.replace(".in.", ".out."), dir), "utf8")
    assert.equal(formatMizzle(readFileSync(new URL(name, dir), "utf8")), expected)
    assert.equal(formatMizzle(expected), expected)
  })
}

test("a file it cannot read is left as it is", () => {
  assert.equal(formatMizzle("table t {\n  a integer\n"), null) // no closing brace
  assert.equal(formatMizzle("table t {\n  a integer @default(now()\n}\n"), null) // no closing )
  assert.equal(formatMizzle('table t {\n  a text @comment("open\n}\n'), null) // open string
  assert.equal(formatMizzle("table t { a integer } }"), null)
})
