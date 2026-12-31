// VPM / 独立静态产物构建（v1.2.2 单源码双产物，与《鲸语》同架构）。
//
// 与空间版 client/build.mjs（SDK buildClient）同一份 React 源码
// （App/小游戏/美术）、同一套 Bun.build 配置口径：分离文件产物
// html+css+js+img、相对路径 ./assets/...、不内嵌 base64。区别只有入口
// 与宿主兼容处理：
// - 入口：空间版 index.html → main.tsx（后端存档）；VPM 版 vpm.html →
//   main.vpm.tsx（localStorage 'jingyu2027-save-v1' 老档迁移延续）。
// - 脚本格式：VPM 用 IIFE 经典脚本（format:"iife"），不用 type="module"。
//   Android WebView 以 file:// 或自定义 scheme 加载模块 assets 时，
//   module 脚本受 CORS 限制可能整页白屏；经典脚本无此问题。经典脚本
//   无 defer 语义，故后处理把 script 标签移到 </body> 前（根节点已解析）
//   并去掉 crossorigin（file:// 下 CORS 模式同样可能拦截子资源）。
// - 双入口名：同时产出 index.html 与 game.html（内容 identical）。
//   VPM 宿主历史上加载 assets/game.html，静态托管认 index.html，
//   两边都给，宿主改不改入口名都能跑，localStorage 同源 key 不变。
//
// 构建末尾自检（任一不过直接 exit 非零，CI 不许带病打包）：
// html/js/css 里每个 ./assets/... 引用都必须在产物里真实存在；
// 禁 data:image base64 内嵌、禁绝对路径 /assets/、禁 type="module"/
// crossorigin 残留；JS 必须含 game.ts 的 VERSION 与存档 key，
// 且不许泄漏空间 SDK 代码。另写 build-info.json（版本号+文件清单）
// 供 CI 校验包内版本与清单 diff。
//
// 用法（在仓库根目录）：bun client/build-vpm.mjs [outdir]
// 默认输出 client/dist-vpm/，整目录拷进 VPM 模块 assets 即可
// （旧原生 JS 的 index.html/style.css/js/ 全部删除，不许混包）；
// 传参可指定输出目录（如 CI 临时目录做清单 diff）。
// 仓库 CI 依赖（与空间 package.json 同版本）：react / react-dom /
// tailwindcss / tailwindcss-safe-area / bun-plugin-tailwind@0.0.15。
import { readdir, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";

const OUTDIR = process.argv[2] ?? "./client/dist-vpm";
const ENTRY = "./client/vpm.html";

// 版本号单一源：game.ts 的 VERSION，构建时读出写进 build-info
const gameSrc = await Bun.file("./client/src/game.ts").text();
const version = gameSrc.match(/export const VERSION = "([^"]+)"/)?.[1];
if (!version) throw new Error("build-vpm: game.ts 里找不到 VERSION");

await rm(OUTDIR, { force: true, recursive: true });

const result = await Bun.build({
  entrypoints: [ENTRY],
  outdir: OUTDIR,
  minify: true,
  format: "iife",
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [tailwindPlugin],
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  throw new Error("build-vpm failed; see logged diagnostics");
}

// Bun 把导入的美术写到 assets/<name>-<hash>.<ext>，但 JS/CSS 里的引用是
// 裸的 ./<name>-<hash>.<ext>（缺 assets/ 前缀），相对文档解析会 404。
// 与 SDK buildClient 同一处理：只给裸美术 URL 补 ./assets/ 前缀
// （幂等：./assets/<f> 不含 ./<f>，chunk 引用不受影响）。
const assetFiles = result.outputs
  .filter((output) => output.kind === "asset")
  .map((output) => basename(output.path));
for (const output of result.outputs) {
  if (!/\.(js|css|html)$/.test(output.path)) continue;
  let text = await output.text();
  let changed = false;
  for (const name of assetFiles) {
    const bare = `./${name}`;
    if (text.includes(bare)) {
      text = text.split(bare).join(`./assets/${name}`);
      changed = true;
    }
  }
  if (changed) {
    await Bun.write(output.path, text);
  }
}

// 入口 html 后处理：经典脚本化 + 双入口名。
// Bun 产出的标签形如：
//   <link rel="stylesheet" crossorigin href="./assets/vpm-<hash>.css">
//   <script type="module" crossorigin src="./assets/vpm-<hash>.js"></script>
// 去 crossorigin；script 去 type="module" 并移到 </body> 前。
let html = await Bun.file(join(OUTDIR, "vpm.html")).text();
html = html.replace(/\s+crossorigin(?=[\s>])/g, "");
const scriptTag = html.match(/<script[^>]*\bsrc="\.\/assets\/[^"]+\.js"[^>]*><\/script>/)?.[0];
if (!scriptTag) throw new Error("build-vpm: 入口 html 里找不到 JS script 标签");
const classicScript = scriptTag.replace(/\s+type="module"/, "");
html = html.replace(scriptTag, "").replace("</body>", `    ${classicScript}\n  </body>`);
await Bun.write(join(OUTDIR, "index.html"), html);
await Bun.write(join(OUTDIR, "game.html"), html);
await rm(join(OUTDIR, "vpm.html"), { force: true });

// ---- 构建自检：引用全存在、无 base64、无绝对路径、版本/key 在包内 ----
const problems = [];
const outAssets = new Set(await readdir(join(OUTDIR, "assets")));
const texts = { "index.html": html };
for (const name of outAssets) {
  if (/\.(js|css)$/.test(name)) {
    texts[name] = await Bun.file(join(OUTDIR, "assets", name)).text();
  }
}
for (const [file, text] of Object.entries(texts)) {
  for (const ref of text.matchAll(/\.\/assets\/([A-Za-z0-9._-]+)/g)) {
    if (!outAssets.has(ref[1])) problems.push(`${file} 引用缺失文件 ./assets/${ref[1]}`);
  }
  if (text.includes("data:image")) problems.push(`${file} 含 data:image base64 内嵌`);
  if (/["'(]\/assets\//.test(text)) problems.push(`${file} 含绝对路径 /assets/ 引用`);
}
if (/type="module"|crossorigin/.test(html)) {
  problems.push("index.html 残留 type=module/crossorigin（WebView file:// 风险）");
}
const jsText = Object.entries(texts)
  .filter(([name]) => name.endsWith(".js"))
  .map(([, text]) => text)
  .join("\n");
if (!jsText.includes(version)) problems.push(`JS 里找不到版本号 ${version}`);
if (!jsText.includes("jingyu2027-save-v1")) problems.push("JS 里找不到存档 key jingyu2027-save-v1");
if (/hatch-space|spaceQueryClient/.test(jsText)) problems.push("JS 泄漏空间 SDK 代码");
const webpCount = [...outAssets].filter((name) => name.endsWith(".webp")).length;
if (webpCount === 0) problems.push("产物里没有 webp 美术文件");
if (problems.length > 0) {
  for (const problem of problems) console.error(`build-vpm 自检失败：${problem}`);
  throw new Error(`build-vpm 自检 ${problems.length} 项失败，拒绝打包`);
}

// build-info.json：CI 拿它断言包内版本、与空间产物清单 diff
const files = [
  "game.html",
  "index.html",
  ...[...outAssets].sort().map((name) => `assets/${name}`),
];
await Bun.write(
  join(OUTDIR, "build-info.json"),
  JSON.stringify({ name: "jingyu2027", version, entry: "game.html", files }, null, 2) + "\n",
);

console.log(
  `build-vpm: v${version}，${files.length + 1} files -> ${OUTDIR}` +
    `（index.html+game.html 双入口，assets/${outAssets.size} 文件含 ${webpCount} webp，自检全过）`,
);
