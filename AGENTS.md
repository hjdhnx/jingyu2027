# AGENTS.md — 鲸遇维护手册

给接手维护的 AI（未来的我）：先读本文件 + README.md，即可恢复上下文。

## 架构

- `client/` — 单一 React 源码：`App.tsx` 界面与骑行引擎、`game.ts` 数据/存档/VERSION 单一源、`save-adapter.ts` 存档适配（空间后端/VPM localStorage `jingyu2027-save-v1`）、`assets/poster.webp` 主视觉、`assets/bg-dusk.webp`+`assets/bg-night.webp` 傍晚/夜路场景背景、`assets/rider-sprite.webp` 鲸鱼娘透明精灵。构建静态分离产物同时供 Muse 空间（slug jing-yu-2）与 VPM，禁止第二套 UI、禁止人工双边同步。
- `module/` — 影视＋/鲸落影视 VPM 模块工程，模块 ID `io.github.hjdhnx.jingyu2027`（注意与《鲸语》`io.github.hjdhnx.jingyu` 区分，仓库名 jingyu2027 避开同音冲突）。
- `vodplus-sdk/` — 随仓 SDK（jar 以 base64 存，CI 还原）。
- `client/build-vpm.mjs` — Bun 构建分离产物进模块 assets（入口 game.html 相对路径、IIFE 经典脚本、引用自检）；`tools/smoke.mjs` jsdom 真实加载冒烟走玩家全流程（公告→首页→零资源兑换→骑行换道/摇铃→朋友事件→秘密观景点→结算→存档落盘+老存档延续）。
- 发布：GitHub CI（`.github/workflows/module.yml`）构建，产物 `jingyu2027-v<版本>-any.vpm` 发 Release `module-v<版本>`；再更新鲸落插件市场 `hjdhnx/JLPlay-market` 的 `market/catalog.json` 中 jingyu2027 条目（kind=vpm，真实 size/sha256，最多保留 3 版、旧版进 archive）。Muse 空间版同步更新，存档保留。三处同版才算发完。

## 玩法铁律（主人 2026-12-31 定）

1. 治愈向：无战斗、无失败惩罚；水洼石子只轻轻减速。夜路「一点点小害怕」靠安心值/车灯/萤火虫/摇铃/小伙伴化解，绝不做恐怖惊吓。
2. 必做清单不得删减：骑行收集、沿途遇见、七段路线、遇见2027（许愿瓶/烟花/每日一骑心情）、收集兑换装扮、纵深透视画面、傍晚→夜路、秘密小路/夜里遇见。
3. 分离文件构建：html/css/js/图片分离，禁止 base64 单 HTML。Q 版卡通美术，短名字，Release 附件英文文件名，包内带 module-icon 且 manifest 有 icon。
4. 游戏内公告入口+新版本弹窗+宣传图必须能在游戏里看到；版本号界面可见；入口第一眼可见；数值统一 fmt 格式；存档清洗不设货币上限。
5. 发版前真实加载要发的那份 VPM 产物冒烟（tools/smoke.mjs），倍速（连点版本号 5 次开自测倍速，或 window.__jingyu2027Test 钩子）走玩家路径：换道收集、事件选择、章节解锁、兑换、许愿、结算、存档重开、零资源点击、连点。
