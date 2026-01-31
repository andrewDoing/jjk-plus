import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";

import { runTests } from "@vscode/test-electron";
import { execJJPromise } from "./utils";

async function main() {
  try {
    const grepIndex = process.argv.findIndex((arg) => arg === "--grep" || arg === "-g");
    if (grepIndex !== -1 && process.argv[grepIndex + 1]) {
      process.env.TEST_GREP = process.argv[grepIndex + 1];
    }

    // The folder containing the Extension Manifest package.json
    // Passed to `--extensionDevelopmentPath`
    const extensionDevelopmentPath = path.resolve(__dirname, "../../");

    // The path to the extension test runner script (output from esbuild)
    // Passed to --extensionTestsPath
    const extensionTestsPath = path.resolve(__dirname, "./runner.js");

    const testRepoPath = await fs.mkdtemp(path.join(os.tmpdir(), "jjk-test-"));

    console.log(`Creating test repo in ${testRepoPath}`);
    try {
      await execJJPromise("init --git", {
        cwd: testRepoPath,
      });
    } catch (err) {
      console.warn("jj init --git failed; falling back to jj git init", err);
      await execJJPromise("git init", {
        cwd: testRepoPath,
      });
    }

    process.env.JJ_TEST_REPO = testRepoPath;

    // Download VS Code, unzip it and run the integration test
    await runTests({
      extensionDevelopmentPath,
      extensionTestsPath,
      launchArgs: [testRepoPath],
    });
  } catch (err) {
    console.error(err);
    console.error("Failed to run tests");
    process.exit(1);
  }
}

void main();
