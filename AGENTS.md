# AGENTS.md — 鲸遇维护手册

给接手维护的 AI（未来的我）：先读本文件 + README.md，即可恢复上下文。

## 架构

- `client/` — 单一 React 源码：`App.tsx` 界面与骑行引擎、`game.ts` 数据/存档/VERSION 单一源、`save-adapter.ts` 存档适配（空间后端/VPM localStorage `jingyu2027-save-v1`）、`assets/poster.webp` 主视觉、`assets/bg-dusk.webp`+`assets/bg-night.webp` 傍晚/夜路远景（只取上半部天空/落日/海面）、`assets/rider-f0..f5.webp` 鲸鱼娘 6 帧踩踏精灵（源图 `tools/art-src/` 绿幕逐帧编辑抠图，帧间车架/轮毂配准）、`assets/tree-*.webp`/`lamp`/`bench`/`sign`/`bush`/`fence` 两边景物插画精灵（源图 `tools/art-src/` 精灵表白底抠图）。构建静态分离产物同时供 Muse 空间（slug jing-yu-2）与 VPM，禁止第二套 UI、禁止人工双边同步。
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

## v1.0.1 骑行重做（2026-12-31 主人批评静态背景没代入感）

- 真·伪3D向前骑行（`App.tsx` 内 canvas 引擎）：路面透视分段滚动（明暗带/路边线/车道虚线/铺装纹理/树影横扫）、两边景物确定性生成从消失点透视放大掠过（左右错落、种类按章节轮换、路灯左右交替）、收集物/水洼/石子/秘密路口/萤火虫与世界同速接近判定、轻微弯道、夜里路灯光圈+光池依次掠过、萤火虫向后飘、海面波光、海鸥、星星。
- 世界坐标单一源：逻辑 tick（真实 elapsed dt）写 `simRef`（worldZ/speed/darkness/items），canvas rAF 平滑插值；速度与里程/倍速（视觉封顶×5）/减速/摇铃加速（×1.25，2.5s）一致；事件/秘密/结算暂停世界。景物组间距 8.5 世界单位，正常速度约 0.75-1.18 秒掠过一组。
- 自测钩子新增 `rideSim()` / `setDarkness(v)`（录夜路段验收用）。录制脚本与证据在 `~/workspace/jingyu2027-release/`（record.mjs、ride-v101.gif/mp4、帧差图）。
- 注意：startRide/moveLane/onBell 必须同步写 rideRef，否则下一 tick 会用旧状态覆盖（曾致切章节被回滚）。

## v1.0.2 鲸鱼娘真骑行动画（2026-12-31 主人批评单车是静态图抖动）

- 禁止整图上下抖动冒充骑行。鲸鱼娘为 6 帧踩踏精灵（`rider-f0..f5.webp`）：双腿交替、脚在踏板、头发/裙摆/鲸尾逐帧飘动；帧率由踩踏相位 `st.pedal`（圈/秒 = 视觉速度×0.16，封顶 2.4，暂停冻结）驱动，与世界流动/摇铃加速/减速同比例。
- 车轮真转：canvas 辐条层+粉色气门芯按轮转角（踩踏×2.2 传动比）连续旋转，轮轴归一化坐标后轮 (0.316,0.875)、前轮 (0.860,0.825)；曲柄/踏板层按当前帧相位绘制落在鞋底。身体只保留极轻起伏（1.3px）。
- 验收必须附全景录屏 + 鲸鱼娘局部放大 GIF（看清踩踏与辐条转动），证据在 `~/workspace/jingyu2027-release/ride-v102*.gif/mp4`，录制脚本 `record.mjs`（seed seenAnnounce 随版本更新）。
- 长按加速（主人 2026-12-31 追加，并入 v1.0.2）：长按场景 220ms 或「长按加速」键，`holdBoost` 平滑 1→1.85、松开回落，世界/里程/收集/踩踏/轮转同速，风速线同步；滑动换道不误触、加速中可换道，事件/结算暂停清 holding；无体力惩罚。冒烟含长按/松开用例。
- 治愈场景升级（主人 2026-12-31 发参考视频批评太 low，并入 v1.0.2）：骑行全屏沉浸（无卡片框、HUD 半透明悬浮胶囊、按钮悬浮底部）；远景 `sky-dusk/sky-night.webp` 巨型积云天空+远海灯塔（视差极慢）；前景 `fg-flowers.webp` 虚化花丛从镜头边缘 rushing+花瓣 streaming；路面 dappled 树影光斑、饱和草地/海面；镜头呼吸浮动+换道倾斜+长按前压。验收附参考帧并排自查图。
