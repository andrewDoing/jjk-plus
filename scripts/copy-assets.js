const path = require("path");
const fs = require("fs/promises");

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function copyFile(src, dest) {
  await ensureDir(path.dirname(dest));
  await fs.copyFile(src, dest);
}

async function copyDir(src, dest) {
  await ensureDir(dest);
  await fs.cp(src, dest, { recursive: true });
}

async function copyCodicons() {
  const codiconsSrc = path.resolve(
    __dirname,
    "../node_modules/@vscode/codicons/dist",
  );
  const codiconsDest = path.resolve(__dirname, "../dist/codicons");
  await copyDir(codiconsSrc, codiconsDest);
}

async function copyFakeeditor() {
  const fakeeditorSrc = path.resolve(
    __dirname,
    "../src/fakeeditor/zig-out/bin",
  );
  const fakeeditorDest = path.resolve(
    __dirname,
    "../dist/fakeeditor/zig-out/bin",
  );
  await copyDir(fakeeditorSrc, fakeeditorDest);
}

async function main() {
  const root = path.resolve(__dirname, "..");

  await copyDir(
    path.join(root, "src/webview"),
    path.join(root, "dist/webview"),
  );
  await copyFile(
    path.join(root, "src/config.toml"),
    path.join(root, "dist/config.toml"),
  );
  await copyCodicons();
  await copyFakeeditor();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
