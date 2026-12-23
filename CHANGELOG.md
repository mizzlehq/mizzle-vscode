# Changelog

## Unreleased

- Inside `( )`, `--` starts a SQL comment and `//` is SQL, as in mizzle; colors and
  formatting follow.
- Inside `( )`, `$$` / `$tag$` strings, nested `/* */` comments and `E'...'` strings
  may hold `--` and `)`, and names may use any letters and `$`, as in mizzle; colors and
  formatting follow.
- Formatting a file with CRLF line endings gives LF line endings, as `mizzle format`.
- Names with combining marks (Hindi, Thai) and comments that end in an unusual space
  character format as in `mizzle format`.
- Formatting looks at the last `{` outside a comment when it removes a blank line, as
  `mizzle format`.

## 0.1.2

- `.mizzle` files get the mizzle icon in the file explorer.
- The README lists completion and go to definition (from mizzle 0.4.1).

## 0.1.1

- The Marketplace name is Mizzle.

## 0.1.0

- Colors for `.mizzle` files; SQL colors in view queries.
- Errors as you type and formatting through `mizzle lsp`.
- Formatting without mizzle installed, the same layout as `mizzle format`.
