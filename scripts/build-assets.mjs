// SPDX-License-Identifier: Apache-2.0
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const buildClientRoot = new URL("../build/client/", import.meta.url);
const distRoot = new URL("../dist/", import.meta.url);

await rm(distRoot, { recursive: true, force: true });
await mkdir(new URL("assets/", distRoot), { recursive: true });
await mkdir(new URL("licenses/", distRoot), { recursive: true });

// 1. Collect compiled Vite assets, deduplicating identical .wasm modules so
// `scoplen-server` receives at most one WebAssembly module.
const rawAssetNames = (await readdir(new URL("assets/", buildClientRoot))).sort();
const wasmCanonicalByHash = new Map();
const wasmAliasMap = new Map();

for (const name of rawAssetNames) {
  if (!/^[A-Za-z0-9_.-]+\.(js|css|woff2|wasm)$/.test(name)) {
    continue;
  }
  const srcUrl = new URL(`assets/${name}`, buildClientRoot);
  if (name.endsWith(".wasm")) {
    const data = await readFile(srcUrl);
    const hash = createHash("sha256").update(data).digest("hex");
    if (wasmCanonicalByHash.has(hash)) {
      wasmAliasMap.set(name, wasmCanonicalByHash.get(hash));
      continue;
    }
    wasmCanonicalByHash.set(hash, name);
  }
  await copyFile(srcUrl, new URL(`assets/${name}`, distRoot));
}

if (wasmAliasMap.size > 0) {
  const distAssetNames = await readdir(new URL("assets/", distRoot));
  for (const name of distAssetNames) {
    if (!name.endsWith(".js")) continue;
    const fileUrl = new URL(`assets/${name}`, distRoot);
    let text = await readFile(fileUrl, "utf8");
    let changed = false;
    for (const [alias, canonical] of wasmAliasMap) {
      if (text.includes(alias)) {
        text = text.replaceAll(alias, canonical);
        changed = true;
      }
    }
    if (changed) await writeFile(fileUrl, text, "utf8");
  }
}

// 2. Discover entry stylesheet(s) and entry.client JS from build/client/index.html,
// and emit a TrustedTypes-clean static index.html with zero inline scripts,
// zero HydratedRouter dangerouslySetInnerHTML scripts, and zero inline styles.
const rawHtml = await readFile(new URL("index.html", buildClientRoot), "utf8");
const stylesheets = [
  ...rawHtml.matchAll(/href="(\/assets\/[A-Za-z0-9_.-]+\.css)"/g),
].map((m) => m[1]);

const distAssetList = await readdir(new URL("assets/", distRoot));
const entryJs = distAssetList.find((name) =>
  /^entry\.client-[A-Za-z0-9_.-]+\.js$/.test(name),
);
if (!entryJs) {
  throw new Error("Compiled entry.client-*.js bundle is missing from dist/assets/");
}
if (stylesheets.length === 0) {
  const fallbackCss = distAssetList.find((name) => name.endsWith(".css"));
  if (!fallbackCss) {
    throw new Error("Compiled CSS stylesheet is missing from dist/assets/");
  }
  stylesheets.push(`/assets/${fallbackCss}`);
}

const cssTags = [...new Set(stylesheets)]
  .map((href) => `    <link rel="stylesheet" href="${href}" />`)
  .join("\n");

const html = `<!DOCTYPE html>
<html lang="en" data-theme="paper" data-scheme="light">
  <head>
    <meta charset="utf-8" />
    <meta name="scoplen-hosted-binding" content="1">
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Scoplen</title>
${cssTags}
  </head>
  <body class="bg-background text-foreground">
    <div id="scoplen-root" class="h-full"></div>
    <script type="module" src="/assets/${entryJs}"></script>
  </body>
</html>
`;

if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) {
  throw new Error("index.html still contains an inline <script>");
}
if (/<style[\s>]/i.test(html) || /\sstyle\s*=/i.test(html)) {
  throw new Error("index.html contains forbidden inline styles");
}
if (/https?:\/\//i.test(html)) {
  throw new Error("index.html references external URLs");
}

await writeFile(new URL("index.html", distRoot), html, "utf8");

// 3. Validate every shipped asset against crates/scoplen-server/src/console.rs.
const entries = [
  "index.html",
  ...(await readdir(new URL("assets/", distRoot))).sort().map((name) => `assets/${name}`),
];
const assets = [];
let total = 0;
let modules = 0;
if (entries.length > 256) throw new Error("too many console assets");
for (const name of entries) {
  if (
    !/^(index\.html|assets\/[A-Za-z0-9_.-]+\.(js|css|woff2|wasm))$/.test(name) ||
    (name.startsWith("assets/") && name.slice("assets/".length).length > 160)
  ) {
    throw new Error(`unsupported console asset: ${name}`);
  }
  const data = await readFile(new URL(name, distRoot));
  total += data.length;
  const wasm = name.endsWith(".wasm");
  if (wasm && ++modules > 1) {
    throw new Error("too many console WebAssembly modules");
  }
  if (
    data.length === 0 ||
    data.length > (wasm ? 8 : 2) * 1024 * 1024 ||
    total > 16 * 1024 * 1024
  ) {
    throw new Error(`console asset exceeds runtime limits: ${name} (${data.length} bytes)`);
  }
  if (name.endsWith(".css")) {
    const css = data.toString("utf8");
    if (/data:(font|application\/font)/i.test(css)) {
      throw new Error(`CSS asset violates font-src 'self' with data: font URI: ${name}`);
    }
  }
  assets.push({
    path: name,
    bytes: data.length,
    sha256: createHash("sha256").update(data).digest("hex"),
  });
}

// 4. Copy third-party & font licenses.
for (const pkg of [
  "react",
  "react-dom",
  "react-router",
  "lucide-react",
  "@fontsource-variable/inter",
  "@fontsource-variable/lora",
  "@fontsource-variable/jetbrains-mono",
]) {
  try {
    await writeFile(
      new URL(`licenses/${pkg.replaceAll("/", "-")}.txt`, distRoot),
      await readFile(new URL(`../node_modules/${pkg}/LICENSE`, import.meta.url)),
    );
  } catch {
    for (const alt of ["LICENSE.md", "LICENSE.txt"]) {
      try {
        await writeFile(
          new URL(`licenses/${pkg.replaceAll("/", "-")}.txt`, distRoot),
          await readFile(new URL(`../node_modules/${pkg}/${alt}`, import.meta.url)),
        );
        break;
      } catch {
        // ignore
      }
    }
  }
}

await writeFile(
  new URL("licenses/scoplen-serif-sc-OFL.txt", distRoot),
  await readFile(new URL("../app/fonts/OFL.txt", import.meta.url)),
);
await writeFile(
  new URL("licenses/scoplen-browser.txt", distRoot),
  await readFile(new URL("../.browser/LICENSE", import.meta.url)),
);

await writeFile(
  new URL("manifest.json", distRoot),
  JSON.stringify({ version: 1, assets }, null, 2) + "\n",
  "utf8",
);

console.log(
  `validated ${assets.length} same-origin console assets (${(total / 1024).toFixed(1)} KiB) in ${fileURLToPath(distRoot)}`,
);
