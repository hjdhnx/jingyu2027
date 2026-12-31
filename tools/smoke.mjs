// 发版冒烟：真实加载 build-vpm 分离产物（game.html + assets），jsdom 走玩家路径：
// 1) 新玩家：公告弹窗（含宣传图）→ 关闭 → 首页 7 段路线、版本号、入口齐全；
// 2) 出发骑行：换道、摇铃、倍速自测钩子推进、朋友事件二选一、秘密观景点、
//    结算解锁下一段、存档落盘；
// 3) 老存档种子载入：收集物/解锁/愿望原样延续，零报错、按钮全有标签。
// 用法：node tools/smoke.mjs [产物目录]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";

const dist = process.argv[2] ?? "client/dist-vpm";
const info = JSON.parse(await readFile(join(dist, "build-info.json"), "utf8"));
console.log(`smoke: ${dist} v${info.version}，${info.files.length} files`);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webp": "image/webp",
  ".json": "application/json",
  ".png": "image/png",
};
const server = createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "");
    const data = await readFile(join(dist, path || "game.html"));
    res.writeHead(200, { "content-type": MIME[extname(path)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const problems = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadPage(seedSave) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => {
    if (!/Not implemented/.test(e.message)) errors.push(e.message);
  });
  const dom = await JSDOM.fromURL(`${base}/game.html`, {
    resources: "usable",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      window.addEventListener("error", (e) => errors.push(e.message));
      if (seedSave) window.localStorage.setItem("jingyu2027-save-v1", JSON.stringify(seedSave));
      window.scrollTo = () => {};
      if (!window.matchMedia)
        window.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
    },
  });
  return { dom, errors };
}

function buttons(dom) {
  return [...dom.window.document.querySelectorAll("button")];
}
function clickText(dom, text) {
  const btn = buttons(dom).find((b) => b.textContent.includes(text) && !b.disabled);
  if (!btn) {
    problems.push(`找不到可点按钮「${text}」`);
    console.log("DEBUG buttons:", buttons(dom).map((b) => b.textContent.trim()).join(" | "));
    console.log("DEBUG text:", (dom.window.document.body.textContent ?? "").slice(0, 600));
    return false;
  }
  btn.click();
  return true;
}
async function waitFor(dom, pred, label, timeout = 12000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (pred(dom.window.document.body.textContent ?? "")) return true;
    await sleep(200);
  }
  problems.push(`等待超时：${label}`);
  return false;
}
function checkCommon(dom, errors, label) {
  const text = dom.window.document.body.textContent ?? "";
  const empty = buttons(dom).filter((b) => !b.textContent.trim() && !b.getAttribute("aria-label"));
  if (errors.length) problems.push(`${label} 报错: ${errors.join(" | ")}`);
  if (empty.length) problems.push(`${label} 有 ${empty.length} 个无标签按钮`);
  if (!text.includes(`v${info.version}`)) problems.push(`${label} 界面找不到版本号 v${info.version}`);
  const imgs = [...dom.window.document.querySelectorAll("img")];
  if (imgs.length === 0) problems.push(`${label} 界面没有图片`);
  for (const img of imgs) {
    if (!img.getAttribute("src")) problems.push(`${label} 有图片缺 src`);
  }
  return text;
}

// ---- 1) 新玩家全流程 ----
{
  const { dom, errors } = await loadPage(null);
  await waitFor(dom, (t) => t.includes("遇见2027") && t.includes("出发骑行"), "新玩家公告弹窗");
  let text = checkCommon(dom, errors, "新玩家公告");
  if (!text.includes("秘密观景点")) problems.push("公告缺秘密观景点说明");
  clickText(dom, "出发骑行");
  await waitFor(dom, (t) => t.includes("骑行路线") && t.includes("林荫道"), "首页路线");
  text = checkCommon(dom, errors, "新玩家首页");
  for (const name of ["林荫道", "海边长堤", "灯塔坡", "渔村", "花树隧道", "星空桥", "2027广场", "图鉴", "装扮", "许愿瓶", "每日一骑"]) {
    if (!text.includes(name)) problems.push(`首页缺「${name}」`);
  }
  // 零资源兑换点击（装扮页）
  clickText(dom, "装扮");
  await waitFor(dom, (t) => t.includes("装扮小店"), "装扮页");
  clickText(dom, "兑换");
  await sleep(400);
  text = dom.window.document.body.textContent ?? "";
  if (!text.includes("收集物还不够")) problems.push("零资源兑换没有友好提示");
  clickText(dom, "返回");
  await waitFor(dom, (t) => t.includes("骑行路线"), "回首页");

  // 出发骑行 + 倍速自测
  const hook = dom.window.__jingyu2027Test;
  if (!hook) problems.push("缺自测钩子 __jingyu2027Test");
  clickText(dom, "出发");
  await waitFor(dom, (t) => t.includes("安心") && t.includes("摇铃"), "骑行画面");
  checkCommon(dom, errors, "骑行画面");
  clickText(dom, "向左");
  clickText(dom, "向右");
  clickText(dom, "摇铃");
  // 长按加速：按住「长按加速」键速度明显提升，松开平滑回落
  const holdBtn = buttons(dom).find((b) => (b.textContent ?? "").includes("长按加速"));
  if (!holdBtn) problems.push("骑行画面缺长按加速键");
  else {
    await sleep(600);
    const speedBefore = hook?.rideSim()?.speed ?? 0;
    holdBtn.dispatchEvent(new dom.window.Event("pointerdown", { bubbles: true }));
    await sleep(900);
    const simHold = { ...hook?.rideSim() };
    if (!(simHold?.holdBoost > 1.4)) problems.push(`长按加速倍率未提升 holdBoost=${simHold?.holdBoost}`);
    if (!(simHold?.speed > speedBefore * 1.3)) problems.push(`长按加速速度未明显提升 ${speedBefore} -> ${simHold?.speed}`);
    holdBtn.dispatchEvent(new dom.window.Event("pointerup", { bubbles: true }));
    await sleep(900);
    const simAfter = { ...hook?.rideSim() };
    if (!(simAfter?.holdBoost < 1.25)) problems.push(`松开后未减速回落 holdBoost=${simAfter?.holdBoost}`);
    console.log(`长按加速: speed ${speedBefore.toFixed(1)} -> ${simHold?.speed.toFixed(1)} (x${simHold?.holdBoost.toFixed(2)}) -> 松开 x${simAfter?.holdBoost.toFixed(2)}`);
  }
  hook?.setTestMode(true);
  // 朋友事件（35%）→ 二选一 → 继续
  await waitFor(dom, (t) => t.includes("遇见了"), "朋友事件", 20000);
  const choiceBtn = buttons(dom).find((b) => b.className.includes("jy-primary"));
  if (choiceBtn) choiceBtn.click(); else problems.push("朋友事件没有二选一按钮");
  await waitFor(dom, (t) => t.includes("继续骑行"), "事件回复");
  clickText(dom, "继续骑行");
  // 第二个事件或秘密观景点（55%/70%），逐个处理直到结算
  const deadline = Date.now() + 40000;
  let settled = false;
  while (Date.now() < deadline) {
    const t = dom.window.document.body.textContent ?? "";
    if (t.includes("骑完啦")) { settled = true; break; }
    if (t.includes("秘密·")) { clickText(dom, "把这份安静收好"); }
    else if (t.includes("遇见了") && t.includes("继续骑行")) { clickText(dom, "继续骑行"); }
    else if (t.includes("遇见了")) {
      const b = buttons(dom).find((x) => x.className.includes("jy-primary"));
      if (b) b.click();
    }
    await sleep(300);
  }
  if (!settled) problems.push("倍速骑行未到达结算");
  text = checkCommon(dom, errors, "结算");
  if (!text.includes("明信片")) problems.push("结算缺明信片");
  clickText(dom, "回家休息");
  await waitFor(dom, (t) => t.includes("骑行路线"), "结算后回首页");
  await sleep(600);
  const stored = JSON.parse(dom.window.localStorage.getItem("jingyu2027-save-v1") ?? "null");
  if (!stored) problems.push("存档未落盘");
  else {
    if (!stored.completed?.includes("lane")) problems.push("存档未记录完成林荫道");
    if (stored.unlocked < 1) problems.push("存档未解锁下一段");
    if (!stored.keepsakes?.includes("pc-lane")) problems.push("存档缺明信片 pc-lane");
    if (stored.seenAnnounce !== info.version) problems.push("公告已读未存档");
    console.log(`新玩家全流程: completed=${stored.completed} unlocked=${stored.unlocked} keepsakes=${stored.keepsakes?.length} rides=${stored.rides}`);
  }
  dom.window.close();
}

// ---- 2) 老存档延续 ----
{
  const seed = {
    v: 1, rev: 7,
    cur: { glow: 12345, shell: 88, petal: 66, star: 44 },
    unlocked: 3, completed: ["lane", "seawall", "lighthouse"],
    keepsakes: ["pc-lane", "sv-feather"], decorOwned: ["bell"], decorOn: ["bell"],
    wish: "2027 一起看晚霞", rides: 9, totalMeters: 6543,
    dailyDate: "", dailyDone: false, mood: "", seenAnnounce: info.version,
    metFriends: ["gull"],
  };
  const { dom, errors } = await loadPage(seed);
  await waitFor(dom, (t) => t.includes("骑行路线"), "老存档首页");
  const text = checkCommon(dom, errors, "老存档");
  if (!text.includes("1.23W")) problems.push("老存档晚霞光点 12345 未按统一格式显示 1.23W");
  if (!text.includes("渔村")) problems.push("老存档首页缺渔村");
  clickText(dom, "许愿瓶");
  await waitFor(dom, (t) => t.includes("瓶中愿望"), "许愿瓶老愿望");
  const t2 = dom.window.document.body.textContent ?? "";
  if (!t2.includes("2027 一起看晚霞")) problems.push("老存档愿望未延续");
  dom.window.close();
}

// ---- 3) 富存档：兑换装扮、写许愿、终点段烟花结算 ----
{
  const seed = {
    v: 1, rev: 3,
    cur: { glow: 500, shell: 500, petal: 500, star: 500 },
    unlocked: 6, completed: ["lane", "seawall", "lighthouse", "village", "blossom", "starbridge"],
    keepsakes: [], decorOwned: [], decorOn: [], wish: "",
    rides: 6, totalMeters: 5000, dailyDate: "", dailyDone: false, mood: "",
    seenAnnounce: info.version, metFriends: [],
  };
  const { dom, errors } = await loadPage(seed);
  await waitFor(dom, (t) => t.includes("骑行路线"), "富存档首页");
  clickText(dom, "装扮");
  await waitFor(dom, (t) => t.includes("装扮小店"), "装扮页2");
  clickText(dom, "兑换"); // 车篮小花束 petal20
  clickText(dom, "兑换"); // 连点防重复扣：第二次点到下一个或已拥有
  await sleep(500);
  let stored = JSON.parse(dom.window.localStorage.getItem("jingyu2027-save-v1") ?? "null");
  if (!stored?.decorOwned?.includes("basket-flower")) problems.push("兑换装扮未入存档");
  if (stored && stored.cur.petal > 480) problems.push(`兑换未扣花瓣: ${stored.cur.petal}`);
  clickText(dom, "返回");
  await waitFor(dom, (t) => t.includes("骑行路线"), "回首页2");
  clickText(dom, "许愿瓶");
  await waitFor(dom, (t) => t.includes("我的 2027 愿望"), "许愿页");
  const ta = dom.window.document.querySelector("textarea");
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value").set;
  setter.call(ta, "2027 陪家人看海边晚霞");
  ta.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  clickText(dom, "放进许愿瓶");
  await sleep(500);
  stored = JSON.parse(dom.window.localStorage.getItem("jingyu2027-save-v1") ?? "null");
  if (stored?.wish !== "2027 陪家人看海边晚霞") problems.push(`愿望未存档: ${stored?.wish}`);
  clickText(dom, "返回");
  await waitFor(dom, (t) => t.includes("2027广场"), "回首页3");
  const hook = dom.window.__jingyu2027Test;
  hook?.setTestMode(true);
  hook?.startRide(6);
  await waitFor(dom, (t) => t.includes("安心"), "终点段骑行");
  const deadline = Date.now() + 40000;
  let settled = false;
  while (Date.now() < deadline) {
    const t = dom.window.document.body.textContent ?? "";
    if (t.includes("骑完啦")) { settled = true; break; }
    if (t.includes("秘密·")) clickText(dom, "把这份安静收好");
    else if (t.includes("遇见了") && buttons(dom).some((b) => b.textContent.includes("继续骑行"))) clickText(dom, "继续骑行");
    else if (t.includes("遇见了")) {
      const b = buttons(dom).find((x) => x.className.includes("jy-primary"));
      if (b) b.click();
    }
    await sleep(300);
  }
  if (!settled) problems.push("终点段未结算");
  const t = checkCommon(dom, errors, "终点结算");
  if (!t.includes("遇见 2027")) problems.push("终点结算缺遇见2027文案");
  await sleep(600);
  stored = JSON.parse(dom.window.localStorage.getItem("jingyu2027-save-v1") ?? "null");
  if (!stored?.completed?.includes("plaza2027")) problems.push("存档未记录完成2027广场");
  if (!stored?.keepsakes?.includes("pc-2027")) problems.push("存档缺2027明信片");
  console.log(`富存档: decor=${stored?.decorOwned} wish=${stored?.wish} completed=${stored?.completed?.length}/7`);
  dom.window.close();
}

server.close();
if (problems.length) {
  console.error(`smoke 失败 ${problems.length} 项:`);
  for (const p of problems) console.error(" -", p);
  process.exit(1);
}
console.log("smoke 全过：新玩家公告→首页→零资源兑换→骑行换道/摇铃/长按加速→朋友事件→秘密/结算→存档落盘；老存档延续；零报错、按钮全有标签、版本号可见。");
