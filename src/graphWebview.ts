import * as vscode from "vscode";
import * as fs from "node:fs";
import type { JJRepository } from "./repository";
import path from "node:path";
import { logger } from "./logger";

type Message = {
  command: string;
  changeId?: string;
  selectedNodes?: string[];
  message?: string;
  stack?: string;
};

export class ChangeNode {
  label: string;
  description: string;
  tooltip: string;
  contextValue: string;
  parentChangeIds?: string[];
  branchType?: string;
  bookmarks?: string[];
  constructor(
    label: string,
    description: string,
    tooltip: string,
    contextValue: string,
    parentChangeIds?: string[],
    branchType?: string,
    bookmarks?: string[],
  ) {
    this.label = label;
    this.description = description;
    this.tooltip = tooltip;
    this.contextValue = contextValue;
    this.parentChangeIds = parentChangeIds;
    this.branchType = branchType;
    this.bookmarks = bookmarks;
  }
}

export class JJGraphWebview implements vscode.WebviewViewProvider {
  subscriptions: {
    dispose(): unknown;
  }[] = [];

  public panel?: vscode.WebviewView;
  public repository: JJRepository;
  public selectedNodes: Set<string> = new Set();

  constructor(
    private readonly extensionUri: vscode.Uri,
    repo: JJRepository,
    private readonly context: vscode.ExtensionContext,
  ) {
    this.repository = repo;

    // Register the webview provider
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider("jjGraphWebview", this, {
        webviewOptions: {
          retainContextWhenHidden: true,
        },
      }),
    );
  }

  public async resolveWebviewView(
    webviewView: vscode.WebviewView,
  ): Promise<void> {
    this.panel = webviewView;
    this.panel.title = `Source Control Graph (${path.basename(this.repository.repositoryRoot)})`;

    logger.debug(
      `JJGraphWebview: resolveWebviewView start for ${this.repository.repositoryRoot}`,
    );

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    try {
      webviewView.webview.html = this.getWebviewContent(webviewView.webview);
      logger.debug("JJGraphWebview: webview HTML set");
    } catch (error: unknown) {
      logger.error(
        `JJGraphWebview: failed to set webview HTML: ${error as string}`,
      );
      throw error;
    }

    await new Promise<void>((resolve, reject) => {
      const messageListener = webviewView.webview.onDidReceiveMessage(
        (message: Message) => {
          if (message.command === "webviewReady") {
            logger.debug("JJGraphWebview: webviewReady received");
            messageListener.dispose();
            resolve();
          }
          if (message.command === "webviewError") {
            const details = message.stack
              ? `${message.message}\n${message.stack}`
              : message.message;
            logger.error(`JJGraphWebview: webview error: ${details}`);
          }
        },
      );
      webviewView.onDidDispose(() => {
        messageListener.dispose();
        reject(new Error("JJGraphWebview: disposed before ready"));
      });
    });

    webviewView.webview.onDidReceiveMessage(async (message: Message) => {
      switch (message.command) {
        case "editChange":
          try {
            if (!message.changeId) {
              logger.warn("JJGraphWebview: editChange missing changeId");
              return;
            }
            await this.repository.editRetryImmutable(message.changeId);
          } catch (error: unknown) {
            vscode.window.showErrorMessage(
              `Failed to switch to change: ${error as string}`,
            );
            logger.error(
              `JJGraphWebview: editChange failed: ${error as string}`,
            );
          }
          break;
        case "selectChange":
          this.selectedNodes = new Set(message.selectedNodes ?? []);
          vscode.commands.executeCommand(
            "setContext",
            "jjGraphView.nodesSelected",
            message.selectedNodes?.length ?? 0,
          );
          break;
        case "webviewError":
          logger.error(
            `JJGraphWebview: webview error: ${message.message ?? "unknown"}`,
          );
          if (message.stack) {
            logger.error(`JJGraphWebview: webview stack: ${message.stack}`);
          }
          break;
      }
    });

    try {
      await this.refresh();
      logger.debug("JJGraphWebview: initial refresh complete");
    } catch (error: unknown) {
      logger.error(
        `JJGraphWebview: initial refresh failed: ${error as string}`,
      );
      throw error;
    }
  }

  public async setSelectedRepository(repo: JJRepository) {
    const prevRepo = this.repository;
    this.repository = repo;
    if (this.panel) {
      this.panel.title = `Source Control Graph (${path.basename(this.repository.repositoryRoot)})`;
    }
    if (prevRepo.repositoryRoot !== repo.repositoryRoot) {
      await this.refresh();
    }
  }

  public async refresh() {
    if (!this.panel) {
      return;
    }

    logger.debug("JJGraphWebview: refresh start");

    const graphLogTemplate = `
      concat(
        change_id.short(),
        " ",
        author.email(),
        " ",
        author.timestamp().format("%Y-%m-%d %H:%M:%S"),
        " bookmarks:",
        bookmarks
          .map(|b| if(b.remote(), b.name() ++ "@" ++ b.remote(), b.name()))
          .join(","),
        " ",
        commit_id.short(),
        "\n",
        description.first_line(),
        "\n"
      )
    `.trim();

    const graphLogTemplateLocalBookmarks = `
      concat(
        change_id.short(),
        " ",
        author.email(),
        " ",
        author.timestamp().format("%Y-%m-%d %H:%M:%S"),
        " bookmarks:",
        local_bookmarks.map(|b| b.name()).join(","),
        " ",
        commit_id.short(),
        "\n",
        description.first_line(),
        "\n"
      )
    `.trim();

    const graphLogTemplateNoBookmarks = `
      concat(
        change_id.short(),
        " ",
        author.email(),
        " ",
        author.timestamp().format("%Y-%m-%d %H:%M:%S"),
        " ",
        commit_id.short(),
        "\n",
        description.first_line(),
        "\n"
      )
    `.trim();

    let changes: ChangeNode[] = [];
    let workingCopyId = "";
    try {
      let logOutput: string;
      try {
        logOutput = await this.repository.log("::", graphLogTemplate);
      } catch (error: unknown) {
        const message = String(error);
        if (message.includes("bookmarks")) {
          logger.warn(
            "JJGraphWebview: JJ template bookmarks unsupported; retrying with local_bookmarks",
          );
          try {
            logOutput = await this.repository.log(
              "::",
              graphLogTemplateLocalBookmarks,
            );
          } catch (localError: unknown) {
            const localMessage = String(localError);
            if (localMessage.includes("local_bookmarks")) {
              logger.warn(
                "JJGraphWebview: JJ template local_bookmarks unsupported; retrying without bookmarks",
              );
              logOutput = await this.repository.log(
                "::",
                graphLogTemplateNoBookmarks,
              );
            } else {
              throw localError;
            }
          }
        } else {
          throw error;
        }
      }

      changes = parseJJLog(logOutput);
      changes = await this.getChangeNodesWithParents(changes);

      const status = await this.repository.getStatus(true);
      workingCopyId = status.workingCopy.changeId;
    } catch (error: unknown) {
      logger.error(`JJGraphWebview: refresh failed: ${error as string}`);
      vscode.window.showErrorMessage(
        `Failed to refresh graph: ${error as string}`,
      );
      return;
    }

    this.selectedNodes.clear();
    this.panel.webview.postMessage({
      command: "updateGraph",
      changes: changes,
      workingCopyId,
      preserveScroll: true,
    });
    logger.debug("JJGraphWebview: refresh complete");
  }

  private getWebviewContent(webview: vscode.Webview) {
    // In development, files are in src/webview
    // In production (bundled extension), files are in dist/webview
    const webviewPath = this.extensionUri.fsPath.includes("extensions")
      ? "dist"
      : "src";

    const cssPath = vscode.Uri.joinPath(
      this.extensionUri,
      webviewPath,
      "webview",
      "graph.css",
    );
    const cssUri = webview.asWebviewUri(cssPath);

    const codiconPath = vscode.Uri.joinPath(
      this.extensionUri,
      webviewPath === "dist"
        ? "dist/codicons"
        : "node_modules/@vscode/codicons/dist",
      "codicon.css",
    );
    const codiconUri = webview.asWebviewUri(codiconPath);

    const htmlPath = vscode.Uri.joinPath(
      this.extensionUri,
      webviewPath,
      "webview",
      "graph.html",
    );
    if (!fs.existsSync(htmlPath.fsPath)) {
      logger.error(
        `JJGraphWebview: missing webview HTML at ${htmlPath.fsPath}`,
      );
    }
    let html = fs.readFileSync(htmlPath.fsPath, "utf8");

    // Replace placeholders in the HTML
    html = html.replace("${cssUri}", cssUri.toString());
    html = html.replace("${codiconUri}", codiconUri.toString());

    return html;
  }

  private async getChangeNodesWithParents(
    changeNodes: ChangeNode[],
  ): Promise<ChangeNode[]> {
    const output = await this.repository.log(
      "::", // get all changes
      `
        if(root,
          "root()",
          concat(
            self.change_id().short(),
            " ",
            parents.map(|p| p.change_id().short()).join(" "),
            "\n"
          )
        )
        `,
      50,
      false,
    );

    const lines = output.split("\n");

    // Build a map of change IDs to their parent IDs
    const parentMap = new Map<string, string[]>();

    for (const line of lines) {
      // Extract only alphanumeric strings from the line
      const ids = line.match(/[a-zA-Z0-9]+/g) || [];
      if (ids.length < 1) {
        continue;
      }

      // Check for root() after cleaning up symbols
      if (ids[0] === "root") {
        continue;
      }

      const [changeId, ...parentIds] = ids;
      if (!changeId) {
        continue;
      }

      // Take only the first 8 characters of each ID
      parentMap.set(
        changeId.substring(0, 8),
        parentIds.map((id) => id.substring(0, 8)),
      );
    }

    // Assign parents to nodes using the map
    const res = changeNodes.map((node) => {
      if (node.contextValue) {
        node.parentChangeIds = parentMap.get(node.contextValue) || [];
      }
      return node;
    });

    return res;
  }

  areChangeNodesEqual(a: ChangeNode[], b: ChangeNode[]): boolean {
    if (a.length !== b.length) {
      return false;
    }

    return a.every((nodeA, index) => {
      const nodeB = b[index];
      return (
        nodeA.label === nodeB.label &&
        nodeA.tooltip === nodeB.tooltip &&
        nodeA.description === nodeB.description &&
        nodeA.contextValue === nodeB.contextValue &&
        JSON.stringify(nodeA.bookmarks ?? []) ===
          JSON.stringify(nodeB.bookmarks ?? [])
      );
    });
  }

  dispose() {
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
  }
}

export function parseJJLog(output: string): ChangeNode[] {
  const lines = output.split("\n");
  const changeNodes: ChangeNode[] = [];

  for (let i = 0; i < lines.length; i += 2) {
    const oddLine = lines[i];
    let evenLine = lines[i + 1] || "";

    if (!oddLine?.trim() && !evenLine.trim()) {
      continue;
    }

    let changeId = "";
    if (i % 2 === 0) {
      // Check if the line is odd-numbered (0-based index, so 0, 2, 4... are odd lines)
      const match = oddLine.match(/\b([a-zA-Z0-9]+)\b/); // Match the first group of alphanumeric characters
      if (match) {
        changeId = match[1];
      }
    }

    if (!changeId) {
      continue;
    }

    // Match the first alphanumeric character or opening parenthesis and everything after it
    const match = evenLine.match(/([a-zA-Z0-9(].*)/);
    const description = match ? match[1] : "";

    // Remove the description from the even line
    if (description) {
      evenLine = evenLine.replace(description, "");
    }

    const emailMatch = oddLine.match(
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/,
    );
    const timestampMatch = oddLine.match(
      /\b\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\b/,
    );
    const symbolsMatch = oddLine.match(/^[^a-zA-Z0-9(]+/);
    const commitIdMatch = oddLine.match(/([a-zA-Z0-9]{8})$/);
    const bookmarksMatch = oddLine.match(/bookmarks:([^\s]*)/);
    const bookmarks = bookmarksMatch?.[1]
      ? bookmarksMatch[1].split(",").filter(Boolean)
      : [];

    // Add this: Find first occurrence of @, ○, or ◆
    const branchTypeMatch = symbolsMatch
      ? symbolsMatch[0].match(/[@○◆]/)
      : null;
    const branchType = branchTypeMatch ? branchTypeMatch[0] : undefined;
    const formattedLine = `${description}${changeId === "zzzzzzzz" ? "root()" : ""} • ${changeId} • ${commitIdMatch ? commitIdMatch[0] : ""}`;

    // Create a ChangeNode for the odd line with the appended description
    changeNodes.push(
      new ChangeNode(
        formattedLine,
        `${emailMatch ? emailMatch[0] : ""} ${timestampMatch ? timestampMatch[0] : ""}`,
        changeId,
        changeId,
        undefined,
        branchType,
        bookmarks,
      ),
    );
  }
  return changeNodes;
}
