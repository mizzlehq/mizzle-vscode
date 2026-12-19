# mizzle for VS Code

Support for `.mizzle` schema files of [mizzle](https://github.com/mizzlehq/mizzle), a typed
async ORM for PostgreSQL. See the
[schema language guide](https://mizzle.readthedocs.io/en/latest/guide/schema-language/).

- **Colors** for tables, columns, types, attributes, enums and views. The query of a view
  gets SQL colors.
- **Errors as you type**, with the line, from `mizzle lsp`.
- **Format Document** (and format on save), the same layout as `mizzle format`.
- **Completion** for types, `@` attributes, `@@` rules, and table and column names after `->`.
- **Go to definition**: Ctrl+click a table, column or enum name to jump to it.
- **File icon** for `.mizzle` files.

## Setup

Install mizzle in your project (0.4.1 or newer):

```bash
pip install mizzle   # or: uv add mizzle
```

The extension starts `mizzle lsp`. If your project uses uv and `mizzle` is not on your
PATH, set this in `.vscode/settings.json`:

```json
{
  "mizzle.server.command": ["uv", "run", "mizzle", "lsp"]
}
```

Without mizzle, the extension still colors and formats `.mizzle` files, but shows no
errors. In a workspace you have not trusted (VS Code's Restricted Mode), it does not start
`mizzle lsp` either: a workspace's own settings could name any command.

To format on save:

```json
{
  "[mizzle]": { "editor.formatOnSave": true }
}
```

## Settings

| Setting | Default | What it does |
|---|---|---|
| `mizzle.server.command` | `["mizzle", "lsp"]` | The command that starts the language server. |
| `mizzle.server.enabled` | `true` | Use `mizzle lsp`. Off: format without it, no errors. |

Command: **mizzle: Restart language server**.

## Develop

```bash
pnpm install
pnpm test          # formatter (same output as mizzle format) and colors
pnpm run check     # types and lint
pnpm run package   # builds mizzle-<version>.vsix
code --install-extension mizzle-0.1.0.vsix
```

## Release

Set the version in `package.json` and `CHANGELOG.md`, then push a tag `v<version>`. The
Release workflow publishes to the VS Code Marketplace with Trusted Publishing (no stored
token; the policy on the `mizzlehq` publisher names `release.yml`) and, when the secret
`OVSX_PAT` is set, to Open VSX.

## License

[MIT](LICENSE)
