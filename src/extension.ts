import * as vscode from "vscode"
import { LanguageClient, type ServerOptions } from "vscode-languageclient/node"
import { formatMizzle } from "./format.ts"

let client: LanguageClient | undefined
let fallback: vscode.Disposable | undefined

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const log = vscode.window.createOutputChannel("mizzle", { log: true })
  context.subscriptions.push(log, { dispose: () => fallback?.dispose() })
  await start(log)
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (event.affectsConfiguration("mizzle.server")) {
        await stop()
        await start(log)
      }
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(async () => {
      await stop()
      await start(log)
    }),
    vscode.commands.registerCommand("mizzle.restartServer", async () => {
      await stop()
      await start(log)
    }),
  )
}

export async function deactivate(): Promise<void> {
  await stop()
}

async function start(log: vscode.LogOutputChannel): Promise<void> {
  const config = vscode.workspace.getConfiguration("mizzle.server")
  const [command, ...args] = config.get<string[]>("command") ?? ["mizzle", "lsp"]
  // A workspace's own settings (or a program in its folder) could name any command: start
  // nothing there until the workspace is trusted.
  if (!vscode.workspace.isTrusted) {
    log.info("Workspace not trusted: formatting without mizzle lsp, no errors shown.")
  } else if (config.get<boolean>("enabled") !== false && command !== undefined) {
    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
    const server: ServerOptions = { command, args, options: { cwd } }
    let started: LanguageClient | undefined
    try {
      started = new LanguageClient("mizzle", "mizzle", server, {
        documentSelector: [{ language: "mizzle" }],
        outputChannel: log,
      })
      await started.start()
      client = started
      log.info(`Started ${[command, ...args].join(" ")}`)
      return
    } catch (error) {
      log.warn(
        `Could not start ${[command, ...args].join(" ")} (${String(error)}). ` +
          "Formatting without it; install mizzle (pip install mizzle) for errors as you type.",
      )
      await started?.dispose().catch(() => undefined)
    }
  }
  fallback = vscode.languages.registerDocumentFormattingEditProvider("mizzle", {
    provideDocumentFormattingEdits(document) {
      const text = document.getText()
      const formatted = formatMizzle(text)
      if (formatted === null || formatted === text) return []
      const all = new vscode.Range(document.positionAt(0), document.positionAt(text.length))
      return [vscode.TextEdit.replace(all, formatted)]
    },
  })
}

async function stop(): Promise<void> {
  fallback?.dispose()
  fallback = undefined
  await client?.stop().catch(() => undefined)
  client = undefined
}
