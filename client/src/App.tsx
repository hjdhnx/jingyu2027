// 《鲸遇》主界面与骑行玩法。单一 React 源码双供空间/VPM，存档走 SaveAdapter。
// 治愈向：无战斗、无失败；水洼石子只轻轻减速。收集、遇见、许愿、遇见2027。
// v1.0.1 骑行重做：真·伪3D向前骑行（canvas）——路面分段滚动、两边插画景物
// 从消失点生成透视放大掠过、收集物与世界同速接近；远景只保留天空/落日/海面。
// v1.0.2 鲸鱼娘真骑行动画：6 帧踩踏精灵（双腿交替/头发裙摆鲸尾飘动）+
// canvas 轮辐/气门芯/曲柄层随速度真旋转，禁止整图抖动冒充骑行。
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  CHAPTERS, CURRENCIES, DECORS, EVENTS, KEEPSAKES, MOOD_LINES, VERSION,
  fmt, parseSave, todayKey,
  type Chapter, type Currency, type Save,
} from "./game";
import type { SaveAdapter } from "./save-adapter";
import posterImg from "./assets/poster.webp";
import bgDuskImg from "./assets/bg-dusk.webp";
import bgNightImg from "./assets/bg-night.webp";
import riderF0 from "./assets/rider-f0.webp";
import riderF1 from "./assets/rider-f1.webp";
import riderF2 from "./assets/rider-f2.webp";
import riderF3 from "./assets/rider-f3.webp";
import riderF4 from "./assets/rider-f4.webp";
import riderF5 from "./assets/rider-f5.webp";
const RIDER_FRAMES = [riderF0, riderF1, riderF2, riderF3, riderF4, riderF5];
import treeAImg from "./assets/tree-a.webp";
import treeBImg from "./assets/tree-b.webp";
import treeBlossomImg from "./assets/tree-blossom.webp";
import treePineImg from "./assets/tree-pine.webp";
import lampImg from "./assets/lamp.webp";
import benchImg from "./assets/bench.webp";
import signImg from "./assets/sign.webp";
import bushImg from "./assets/bush.webp";
import fenceImg from "./assets/fence.webp";
import skyDuskImg from "./assets/sky-dusk.webp";
import skyNightImg from "./assets/sky-night.webp";
import fgFlowersImg from "./assets/fg-flowers.webp";

type Screen = "home" | "ride" | "album" | "decor" | "wish";

interface RideItem {
  id: number;
  lane: number;
  wz: number; // 世界坐标（与景物同一条路），z = wz - worldZ 为前方距离
  kind: "collect" | "puddle" | "stone" | "firefly" | "secret";
  cur?: Currency;
}

/** 骑行模拟共享状态：50ms 逻辑 tick 写、canvas rAF 读并平滑插值。 */
interface RideSim {
  worldZ: number;
  speed: number; // 世界单位/秒，与里程速率/倍速/减速/摇铃一致
  darkness: number;
  lane: number;
  paused: boolean;
  chapterIdx: number;
  items: RideItem[];
  bellAt: number;
  slowed: boolean;
  holding: boolean; // 长按加速中（场景/加速键长按）
  holdBoost: number; // 长按加速倍率，平滑升降（1→1.85→1），无体力惩罚
  darkOverride?: number; // 自测钩子指定天色（录夜路段/验收用），正常游玩不用
}

const RIDER_Z = 3; // 骑手所在世界深度，收集物到此判定
const SPAWN_Z = 55; // 收集物在消失点附近生成
const GROUP_SPACING = 8.5; // 两边景物组间距（世界单位），正常速度约 0.7-1.2 秒掠过一组

interface RideState {
  chapter: Chapter;
  dist: number;
  lane: number;
  items: RideItem[];
  slowUntil: number;
  eventStage: number; // 已触发几个朋友事件
  activeEvent: string | null;
  eventReply: string | null;
  collected: Record<Currency, number>;
  met: string[];
  finished: boolean;
  toast: string;
  comfort: number; // 安心值 0-100：夜路小害怕靠车灯/萤火虫/摇铃/伙伴化解，永不失败
  secretSpawned: boolean;
  activeSecret: boolean;
  secretPending: boolean;
  bellAt: number;
}

const LANE_X = [21, 50, 79];
let itemSeq = 1;

export function App({ saveAdapter }: { saveAdapter: SaveAdapter }) {
  const [save, setSave] = useState<Save | null>(null);
  const [screen, setScreen] = useState<Screen>("home");
  const [ride, setRide] = useState<RideState | null>(null);
  const [showAnnounce, setShowAnnounce] = useState(false);
  const [toast, setToast] = useState("");
  const [conflict, setConflict] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [fireworks, setFireworks] = useState(0);
  const baseRevRef = useRef(0);
  const saveRef = useRef<Save | null>(null);
  const rideRef = useRef<RideState | null>(null);
  const simRef = useRef<RideSim>({
    worldZ: 0, speed: 0, darkness: 0, lane: 1, paused: true,
    chapterIdx: 0, items: [], bellAt: 0, slowed: false, holding: false, holdBoost: 1,
  });
  const versionTaps = useRef(0);
  const appliedRef = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  }, []);

  // 载入存档
  useEffect(() => {
    let alive = true;
    saveAdapter.load().then(({ data }) => {
      if (!alive) return;
      const parsed = parseSave(data);
      baseRevRef.current = parsed.rev;
      saveRef.current = parsed;
      setSave(parsed);
      if (parsed.seenAnnounce !== VERSION) setShowAnnounce(true);
    }).catch(() => {
      if (!alive) return;
      const fresh = parseSave(null);
      saveRef.current = fresh;
      setSave(fresh);
      setShowAnnounce(true);
    });
    return () => { alive = false; };
  }, [saveAdapter]);

  const persistChain = useRef<Promise<void>>(Promise.resolve());
  const persist = useCallback((next: Save) => {
    // 串行落盘：快速连点/连续奖励不会因 rev 竞态误报冲突
    persistChain.current = persistChain.current.then(async () => {
      const rev = baseRevRef.current + 1;
      const data = JSON.stringify({ ...next, rev });
      try {
        const res = await saveAdapter.put({ data, baseRev: baseRevRef.current });
        if (res.ok) baseRevRef.current = rev;
        else if (res.conflict) setConflict(true);
      } catch {
        showToast("存档保存失败，请检查存储空间");
      }
    });
  }, [saveAdapter, showToast]);

  const updateSave = useCallback((fn: (s: Save) => Save) => {
    setSave((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      saveRef.current = next;
      persist(next);
      return next;
    });
  }, [persist]);

  const give = useCallback((gain: Partial<Record<Currency, number>>) => {
    updateSave((s) => {
      const cur = { ...s.cur };
      (Object.keys(gain) as Currency[]).forEach((k) => { cur[k] += gain[k] ?? 0; });
      return { ...s, cur };
    });
  }, [updateSave]);

  // ---------- 骑行 ----------
  const startRide = useCallback((chapter: Chapter) => {
    appliedRef.current = false;
    const chapterIdx = CHAPTERS.findIndex((x) => x.id === chapter.id);
    simRef.current = {
      worldZ: 0, speed: 0, darkness: Math.min(0.88, chapterIdx * 0.09),
      lane: 1, paused: false, chapterIdx, items: [], bellAt: 0, slowed: false, holding: false, holdBoost: 1,
    };
    // 开局路上预置收集物（远近错落），一出发就有光迎面而来
    const seedItems: RideItem[] = Array.from({ length: 6 }, (_, i) => {
      const lane = Math.floor(Math.random() * 3);
      const wz = 11 + i * 7.5 + Math.random() * 3;
      if (i === 4) return { id: itemSeq++, lane, wz, kind: "puddle" as const };
      const cur = chapter.drops[Math.floor(Math.random() * chapter.drops.length)] ?? "glow";
      return { id: itemSeq++, lane, wz, kind: "collect" as const, cur };
    });
    simRef.current.items = seedItems;
    const fresh: RideState = {
      chapter, dist: 0, lane: 1, items: seedItems, slowUntil: 0,
      eventStage: 0, activeEvent: null, eventReply: null,
      collected: { glow: 0, shell: 0, petal: 0, star: 0 },
      met: [], finished: false, toast: "",
      comfort: 72, secretSpawned: false, activeSecret: false, secretPending: false, bellAt: 0,
    };
    rideRef.current = fresh; // 同步给 tick，防下一 tick 用旧状态覆盖新一段
    setRide(fresh);
    setScreen("ride");
  }, []);

  const finishRide = useCallback((r: RideState, completed: boolean) => {
    if (appliedRef.current) return;
    appliedRef.current = true;
    const idx = CHAPTERS.findIndex((c) => c.id === r.chapter.id);
    const today = todayKey();
    updateSave((s) => {
      const cur = { ...s.cur };
      (Object.keys(r.collected) as Currency[]).forEach((k) => { cur[k] += r.collected[k]; });
      let { unlocked, dailyDone, dailyDate } = s;
      const completedList = [...s.completed];
      const keepsakes = [...s.keepsakes];
      if (completed) {
        if (!completedList.includes(r.chapter.id)) completedList.push(r.chapter.id);
        if (!keepsakes.includes(r.chapter.postcard)) keepsakes.push(r.chapter.postcard);
        unlocked = Math.max(unlocked, Math.min(CHAPTERS.length - 1, idx + 1));
        if (dailyDate !== today || !dailyDone) {
          dailyDate = today; dailyDone = true; cur.glow += 10;
        }
      }
      return {
        ...s, cur, unlocked, dailyDone, dailyDate,
        completed: completedList, keepsakes,
        rides: s.rides + 1,
        totalMeters: s.totalMeters + Math.floor(r.dist),
      };
    });
    if (completed && r.chapter.id === "plaza2027") setFireworks((n) => n + 1);
  }, [updateSave]);

  // 骑行主循环：里程/收集物/两边景物共用同一世界坐标，速度严格一致。
  // 逻辑 50ms 一 tick 写 simRef，canvas rAF 读 simRef 平滑插值绘制。
  useEffect(() => { rideRef.current = ride; }, [ride]);
  useEffect(() => {
    if (screen !== "ride") return;
    let lastTick = Date.now();
    const timer = setInterval(() => {
      const tickNow = Date.now();
      const tickDt = Math.min(0.12, Math.max(0.02, (tickNow - lastTick) / 1000));
      lastTick = tickNow;
      const prev = rideRef.current;
      const sim = simRef.current;
      if (!prev || prev.finished || prev.activeEvent || prev.activeSecret) {
        sim.paused = true;
        sim.speed = 0;
        sim.holding = false;
        sim.holdBoost = 1;
        if (prev) { sim.lane = prev.lane; sim.items = prev.items; }
        return;
      }
      if (prev.secretPending) {
        const next = { ...prev, secretPending: false, activeSecret: true };
        rideRef.current = next;
        setRide(next);
        sim.paused = true;
        sim.speed = 0;
        return;
      }
      const now = Date.now();
      const slowed = now < prev.slowUntil;
      const bellBoost = now - prev.bellAt < 2500 && prev.bellAt > 0 ? 1.25 : 1;
      const dt = tickDt; // 真实 elapsed：卡顿/节流时世界速度仍与时间一致
      // 长按加速：平滑升到 1.85 倍、松开平滑回落；世界/里程/踩踏/轮转同速，无惩罚
      const holdTarget = sim.holding ? 1.85 : 1;
      sim.holdBoost += (holdTarget - sim.holdBoost) * Math.min(1, dt * 3.2);
      if (Math.abs(sim.holdBoost - holdTarget) < 0.01) sim.holdBoost = holdTarget;
      const speedMul = (testMode ? 12 : 1) * (slowed ? 0.4 : 1) * bellBoost * sim.holdBoost;
      const baseRate = prev.chapter.distance / 55; // 约55秒一段
      const dist = prev.dist + baseRate * speedMul * dt;
      // 世界速度与里程同比例（倍速视觉封顶 ×5 防频闪，逻辑里程仍 ×12）
      const visualSpeed = baseRate * 0.66 * Math.min(speedMul, 5);
      const prevWorldZ = sim.worldZ;
      sim.worldZ += visualSpeed * dt;
      sim.speed = visualSpeed;
      sim.paused = false;
      sim.lane = prev.lane;
      sim.slowed = slowed;
      sim.bellAt = prev.bellAt;
      // 时间推进：傍晚金色→暮色→夜路（章节越后、路程越深，天色越暗）
      const chapterIdx = CHAPTERS.findIndex((x) => x.id === prev.chapter.id);
      sim.chapterIdx = chapterIdx;
      const darkness = sim.darkOverride ?? Math.min(0.88, chapterIdx * 0.09 + (dist / prev.chapter.distance) * 0.5);
      sim.darkness = darkness;
      let comfort = prev.comfort;
      if (darkness > 0.45) comfort = Math.max(18, comfort - dt * 1.6); // 一点点小害怕，但有车灯兜底
      else comfort = Math.min(100, comfort + dt * 2);

      // 朋友事件触发（35% / 70%）：世界停住，恢复后继续
      const marks = [0.35, 0.7];
      const stage = prev.eventStage;
      if (stage < prev.chapter.events.length && dist >= prev.chapter.distance * (marks[stage] ?? 0.9)) {
        const next = { ...prev, dist, activeEvent: prev.chapter.events[stage] ?? null, eventReply: null, eventStage: stage + 1 };
        rideRef.current = next;
        setRide(next);
        sim.paused = true;
        sim.speed = 0;
        sim.items = prev.items;
        return;
      }

      // 生成物品（消失点附近，与景物同速接近）
      const items: RideItem[] = [...prev.items];
      let secretSpawned = prev.secretSpawned;
      if (!secretSpawned && dist >= prev.chapter.distance * 0.55) {
        secretSpawned = true;
        items.push({ id: itemSeq++, lane: Math.floor(Math.random() * 3), wz: sim.worldZ + SPAWN_Z, kind: "secret" });
      }
      if (darkness > 0.4 && Math.random() < 0.028 * (dt / 0.05)) {
        items.push({ id: itemSeq++, lane: Math.floor(Math.random() * 3), wz: sim.worldZ + SPAWN_Z, kind: "firefly" });
      }
      if (Math.random() < 0.046 * (dt / 0.05) * (testMode ? 2 : 1)) {
        const lane = Math.floor(Math.random() * 3);
        const roll = Math.random();
        if (roll < 0.2) {
          items.push({ id: itemSeq++, lane, wz: sim.worldZ + SPAWN_Z, kind: Math.random() < 0.5 ? "puddle" : "stone" });
        } else {
          const drops = prev.chapter.drops;
          const cur = drops[Math.floor(Math.random() * drops.length)] ?? "glow";
          items.push({ id: itemSeq++, lane, wz: sim.worldZ + SPAWN_Z, kind: "collect", cur });
        }
      }

      // 碰撞：物品世界坐标越过骑手深度时判定（与画面位置严格一致）
      const collected = { ...prev.collected };
      let slowUntil = prev.slowUntil;
      let toastMsg = prev.toast;
      let secretHit = false;
      const kept = items.filter((it) => {
        const zPrev = it.wz - prevWorldZ;
        const zNow = it.wz - sim.worldZ;
        if (zNow < -4) return false;
        if (zPrev > RIDER_Z && zNow <= RIDER_Z && (it.lane === prev.lane || it.kind === "secret")) {
          if (it.kind === "firefly") {
            comfort = Math.min(100, comfort + 14);
            toastMsg = "🪲 萤火虫绕着车灯飞，安心 +14";
            return false;
          }
          if (it.kind === "secret") {
            toastMsg = "✨ 发现秘密小路口…";
            secretHit = true;
            return false;
          }
          if (it.kind === "collect" && it.cur) {
            collected[it.cur] += 1;
            toastMsg = `${CURRENCIES[it.cur].emoji} +1`;
            return false;
          }
          if (it.kind !== "collect" && now >= slowUntil) {
            slowUntil = now + 1400;
            toastMsg = it.kind === "puddle" ? "💦 轻轻溅起水花，慢一点也没关系" : "🪨 小石子，轻轻绕开就好";
            return false;
          }
        }
        return true;
      });

      const finished = dist >= prev.chapter.distance;
      const next: RideState = {
        ...prev, dist: Math.min(dist, prev.chapter.distance),
        items: kept, collected, slowUntil, toast: toastMsg, finished,
        comfort, secretSpawned, secretPending: secretHit || prev.secretPending,
      };
      sim.items = kept;
      if (finished) { sim.paused = true; sim.speed = 0; }
      rideRef.current = next;
      setRide(next);
      if (finished) setTimeout(() => finishRide(next, true), 0);
    }, 50);
    return () => clearInterval(timer);
  }, [screen, testMode, finishRide]);

  const moveLane = useCallback((dir: -1 | 1) => {
    const prev = rideRef.current;
    if (!prev) return;
    const lane = Math.max(0, Math.min(2, prev.lane + dir));
    simRef.current.lane = lane;
    const next = { ...prev, lane };
    rideRef.current = next;
    setRide(next);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (screen !== "ride") return;
      if (e.key === "ArrowLeft") moveLane(-1);
      if (e.key === "ArrowRight") moveLane(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, moveLane]);

  // 隐藏自测钩子（倍速走玩家路径用，不在界面宣传）
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__jingyu2027Test = {
      version: VERSION,
      save: () => saveRef.current,
      ride: () => ride,
      rideSim: () => simRef.current,
      setDarkness: (v: number | undefined) => { simRef.current.darkOverride = v; },
      setHold: (h: boolean) => { simRef.current.holding = h; },
      startRide: (i: number) => { const c = CHAPTERS[i]; if (c) startRide(c); },
      moveLane,
      setTestMode,
    };
  }, [ride, startRide, moveLane]);

  if (!save) {
    return <div className="jy-loading">🌇 正在推车出门…</div>;
  }

  const today = todayKey();
  const dailyDoneToday = save.dailyDate === today && save.dailyDone;
  const moodToday = save.dailyDate === today && save.mood ? save.mood : MOOD_LINES[new Date().getDate() % MOOD_LINES.length];
  const equipped = DECORS.filter((d) => save.decorOn.includes(d.id));

  const tapVersion = () => {
    versionTaps.current += 1;
    if (versionTaps.current >= 5) {
      versionTaps.current = 0;
      setTestMode((t) => !t);
      showToast(testMode ? "自测倍速已关" : "🚀 自测倍速开（×12）");
    }
  };

  const closeAnnounce = () => {
    setShowAnnounce(false);
    updateSave((s) => ({ ...s, seenAnnounce: VERSION }));
  };

  return (
    <div className="jy-app">
      {conflict && (
        <div className="jy-conflict" role="alert">
          存档已被另一个页面更新，为防回档已暂停保存，请刷新页面继续旅程。
        </div>
      )}
      {toast && <div className="jy-toast" role="status">{toast}</div>}
      {fireworks > 0 && <Fireworks key={fireworks} />}

      {screen === "home" && (
        <main className="jy-home">
          <header className="jy-hero">
            <img className="jy-poster" src={posterImg} alt="鲸遇主视觉：鲸鱼娘傍晚海边骑单车" />
            <div className="jy-hero-bar">
              <div>
                <h1 className="jy-title">鲸遇</h1>
                <p className="jy-subtitle">傍晚 · 海边 · 骑单车 · 遇见2027</p>
              </div>
              <div className="jy-hero-actions">
                <button type="button" className="jy-announce-btn" onClick={() => setShowAnnounce(true)}>
                  📣 公告{save.seenAnnounce !== VERSION && <span className="jy-dot" aria-label="有新公告" />}
                </button>
                <button type="button" className="jy-version" onClick={tapVersion} aria-label={`版本 v${VERSION}`}>
                  v{VERSION}{testMode ? " 🚀" : ""}
                </button>
              </div>
            </div>
            {equipped.length > 0 && (
              <div className="jy-equipped" aria-label="已装扮">
                {equipped.map((d) => <span key={d.id} title={d.name}>{d.emoji}</span>)}
              </div>
            )}
          </header>

          <section className="jy-currencies" aria-label="收集物">
            {(Object.keys(CURRENCIES) as Currency[]).map((k) => (
              <div key={k} className="jy-cur">
                <span className={`jy-cur-dot cur-${k}`} aria-hidden="true" />
                <strong>{fmt(save.cur[k])}</strong>
                <small>{CURRENCIES[k].name}</small>
              </div>
            ))}
          </section>

          <section className="jy-daily">
            <div>
              <strong>🌅 每日一骑</strong>
              <p>{dailyDoneToday ? "今天已经骑过啦，明天见。" : "完成任意一段骑行，得晚霞光点 ×10"}</p>
              <p className="jy-mood">💭 {moodToday}</p>
            </div>
            <span className={dailyDoneToday ? "jy-daily-done" : "jy-daily-todo"}>
              {dailyDoneToday ? "✓ 已完成" : "待骑行"}
            </span>
          </section>

          <nav className="jy-entries" aria-label="主要入口">
            <button type="button" onClick={() => setScreen("album")}>📖 图鉴<br /><small>{fmt(save.keepsakes.length)}/{fmt(KEEPSAKES.length)}</small></button>
            <button type="button" onClick={() => setScreen("decor")}>🎀 装扮<br /><small>{fmt(save.decorOwned.length)}/{fmt(DECORS.length)}</small></button>
            <button type="button" onClick={() => setScreen("wish")}>🍾 许愿瓶<br /><small>{save.wish ? "已许愿" : "写愿望"}</small></button>
          </nav>

          <h2 className="jy-section-title">🚲 骑行路线（{fmt(save.completed.length)}/{fmt(CHAPTERS.length)} 段）</h2>
          <section className="jy-chapters">
            {CHAPTERS.map((c, i) => {
              const locked = i > save.unlocked;
              const done = save.completed.includes(c.id);
              return (
                <article key={c.id} className={`jy-chapter${locked ? " locked" : ""}`}>
                  <div className="jy-chapter-thumb">
                    <img src={i >= 4 ? bgNightImg : bgDuskImg} alt="" />
                    {locked && <span className="jy-lock">🔒</span>}
                  </div>
                  <div className="jy-chapter-body">
                    <strong>{i + 1}. {c.name}{done ? " ✓" : ""}</strong>
                    <p>{locked ? `完成「${CHAPTERS[i - 1]?.name}」后解锁` : c.desc}</p>
                    <small>{fmt(c.distance)} 米 · 收集 {c.drops.map((d) => CURRENCIES[d].emoji).join("")}</small>
                  </div>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => startRide(c)}
                  >
                    {locked ? "未解锁" : done ? "再骑一次" : "出发"}
                  </button>
                </article>
              );
            })}
          </section>
          <p className="jy-footer">
            已骑行 {fmt(save.rides)} 次 · 累计 {fmt(save.totalMeters)} 米 · 遇见朋友 {fmt(save.metFriends.length)} 位
          </p>
        </main>
      )}

      {screen === "ride" && ride && (
        <RideScreen
          ride={ride}
          simRef={simRef}
          equipped={equipped.map((d) => d.emoji)}
          testMode={testMode}
          onMove={moveLane}
          onHoldChange={(h) => { simRef.current.holding = h; }}
          onChoose={(choiceIdx) => {
            const ev = ride.activeEvent ? EVENTS[ride.activeEvent] : null;
            if (!ev || ride.eventReply) return;
            const choice = ev.choices[choiceIdx];
            if (!choice) return;
            give(choice.give);
            updateSave((s) => ({
              ...s,
              keepsakes: s.keepsakes.includes(ev.souvenir) ? s.keepsakes : [...s.keepsakes, ev.souvenir],
              metFriends: s.metFriends.includes(ev.id) ? s.metFriends : [...s.metFriends, ev.id],
            }));
            setRide((prev) => prev ? { ...prev, eventReply: choice.reply, met: [...prev.met, ev.who], comfort: Math.min(100, prev.comfort + 20) } : prev);
          }}
          onContinue={() => setRide((prev) => prev ? { ...prev, activeEvent: null, eventReply: null } : prev)}
          onQuit={() => { finishRide(ride, false); setScreen("home"); setRide(null); showToast("已回家休息，收集物都带回来啦"); }}
          onHome={() => { setScreen("home"); setRide(null); }}
          onAgain={() => startRide(ride.chapter)}
          onNext={() => {
            const idx = CHAPTERS.findIndex((c) => c.id === ride.chapter.id);
            const next = CHAPTERS[idx + 1];
            if (next) startRide(next); else { setScreen("home"); setRide(null); }
          }}
          hasNext={CHAPTERS.findIndex((c) => c.id === ride.chapter.id) < CHAPTERS.length - 1}
          onTestFinish={() => setRide((prev) => prev ? { ...prev, dist: prev.chapter.distance - 1 } : prev)}
          onBell={() => {
            const prev = rideRef.current;
            if (!prev || Date.now() - prev.bellAt < 2500) return;
            const next = { ...prev, bellAt: Date.now(), comfort: Math.min(100, prev.comfort + 9), toast: "🔔 叮铃——树影里的小伙伴也听见啦，安心 +9" };
            rideRef.current = next;
            simRef.current.bellAt = next.bellAt;
            setRide(next);
          }}
          onSecretDone={() => {
            updateSave((s) => ({
              ...s,
              keepsakes: s.keepsakes.includes(ride.chapter.secret) ? s.keepsakes : [...s.keepsakes, ride.chapter.secret],
            }));
            give({ star: 5, glow: 5 });
            setRide((prev) => prev ? { ...prev, activeSecret: false, comfort: Math.min(100, prev.comfort + 25) } : prev);
          }}
          onTestCollect={() => setRide((prev) => prev ? {
            ...prev,
            collected: {
              glow: prev.collected.glow + 10, shell: prev.collected.shell + 10,
              petal: prev.collected.petal + 10, star: prev.collected.star + 10,
            },
          } : prev)}
        />
      )}

      {screen === "album" && (
        <main className="jy-page">
          <PageHead title="📖 图鉴" onBack={() => setScreen("home")} />
          <h3>明信片（{fmt(KEEPSAKES.filter((k) => k.kind === "postcard" && save.keepsakes.includes(k.id)).length)}/7）</h3>
          <div className="jy-grid">
            {KEEPSAKES.filter((k) => k.kind === "postcard").map((k) => (
              <KeepsakeCard key={k.id} k={k} owned={save.keepsakes.includes(k.id)} />
            ))}
          </div>
          <h3>纪念物（{fmt(KEEPSAKES.filter((k) => k.kind === "souvenir" && save.keepsakes.includes(k.id)).length)}/{fmt(KEEPSAKES.filter((k) => k.kind === "souvenir").length)}）</h3>
          <div className="jy-grid">
            {KEEPSAKES.filter((k) => k.kind === "souvenir").map((k) => (
              <KeepsakeCard key={k.id} k={k} owned={save.keepsakes.includes(k.id)} />
            ))}
          </div>
          <h3>秘密观景点（{fmt(KEEPSAKES.filter((k) => k.kind === "secret" && save.keepsakes.includes(k.id)).length)}/{fmt(KEEPSAKES.filter((k) => k.kind === "secret").length)}）</h3>
          <div className="jy-grid">
            {KEEPSAKES.filter((k) => k.kind === "secret").map((k) => (
              <KeepsakeCard key={k.id} k={k} owned={save.keepsakes.includes(k.id)} />
            ))}
          </div>
          <p className="jy-hint">骑行途中停下来和朋友聊聊天，就能收到纪念物；骑完一段路，得一张明信片；每段路中途留意 ✨，那是只在傍晚和夜里出现的秘密小路口。</p>
        </main>
      )}

      {screen === "decor" && (
        <main className="jy-page">
          <PageHead title="🎀 装扮小店" onBack={() => setScreen("home")} />
          <section className="jy-currencies" aria-label="收集物">
            {(Object.keys(CURRENCIES) as Currency[]).map((k) => (
              <div key={k} className="jy-cur">
                <span className={`jy-cur-dot cur-${k}`} aria-hidden="true" /><strong>{fmt(save.cur[k])}</strong>
                <small>{CURRENCIES[k].name}</small>
              </div>
            ))}
          </section>
          <div className="jy-decor-list">
            {DECORS.map((d) => {
              const owned = save.decorOwned.includes(d.id);
              const on = save.decorOn.includes(d.id);
              const costText = (Object.entries(d.cost) as Array<[Currency, number]>)
                .map(([k, v]) => `${CURRENCIES[k].emoji}×${fmt(v)}`).join(" ");
              return (
                <article key={d.id} className="jy-decor">
                  <div className="jy-decor-emoji">{d.emoji}</div>
                  <div className="jy-chapter-body">
                    <strong>{d.name}{on ? " · 装扮中" : ""}</strong>
                    <p>{d.desc}</p>
                    <small>{owned ? "已拥有" : `兑换需要 ${costText}`}</small>
                  </div>
                  {owned ? (
                    <button type="button" onClick={() => updateSave((s) => ({
                      ...s,
                      decorOn: on ? s.decorOn.filter((x) => x !== d.id) : [...s.decorOn, d.id],
                    }))}>{on ? "取下" : "装扮上"}</button>
                  ) : (
                    <button type="button" onClick={() => {
                      const afford = (Object.entries(d.cost) as Array<[Currency, number]>)
                        .every(([k, v]) => save.cur[k] >= v);
                      if (!afford) { showToast(`收集物还不够哦，需要 ${costText}，再骑一段吧 🚲`); return; }
                      updateSave((s) => {
                        if (s.decorOwned.includes(d.id)) return s; // 连点防重复扣
                        const cur = { ...s.cur };
                        (Object.entries(d.cost) as Array<[Currency, number]>).forEach(([k, v]) => { cur[k] -= v; });
                        return { ...s, cur, decorOwned: [...s.decorOwned, d.id], decorOn: [...s.decorOn, d.id] };
                      });
                      showToast(`🎀 兑换成功：${d.name}，已经装扮上啦`);
                    }}>兑换</button>
                  )}
                </article>
              );
            })}
          </div>
        </main>
      )}

      {screen === "wish" && (
        <WishPage
          save={save}
          onBack={() => setScreen("home")}
          onSaveWish={(wish) => { updateSave((s) => ({ ...s, wish })); showToast("🍾 愿望放进许愿瓶啦，2027 会听见的"); }}
          onMood={(mood) => updateSave((s) => ({ ...s, mood, dailyDate: s.dailyDate === today ? s.dailyDate : today, dailyDone: s.dailyDate === today ? s.dailyDone : false }))}
          onFireworks={() => setFireworks((n) => n + 1)}
        />
      )}

      {showAnnounce && (
        <div className="jy-modal-mask" role="dialog" aria-modal="true" aria-label="游戏公告">
          <div className="jy-modal">
            <img className="jy-announce-img" src={posterImg} alt="鲸遇宣传图" />
            <h2>🐳 鲸遇 v{VERSION} · 遇见2027</h2>
            <p>傍晚，海边，骑单车。鲸鱼娘沿着两旁有树的海边小路，骑向 2027。</p>
            <ul>
              <li>🚲 v1.0.2 鲸鱼娘真骑起来了：双脚交替踩踏板、车轮辐条真转动、头发裙摆鲸尾随风飘，摇铃加速时踩踏和轮转一起变快；长按屏幕或「长按加速」键还能持续加速，松开慢慢回到正常速度；骑行场景全屏沉浸升级：巨型晚霞积云、前景花丛从镜头边掠过、树影光斑流动</li>
              <li>🌅 真·向前骑行：路面、树影、路灯、花丛从远处迎面掠过，夜里路灯光圈依次亮起、萤火虫向后飘</li>
              <li>🚲 7 段路线：林荫道 → 海边长堤 → 灯塔坡 → 渔村 → 花树隧道 → 星空桥 → 2027广场</li>
              <li>🌇 左右换道收集晚霞光点、贝壳、花瓣、星星；水洼石子只轻轻减速，绝不失败</li>
              <li>🕊️ 沿途遇见海鸥、乌龟爷爷、小橘猫、小鲸鱼，聊天得纪念物与明信片</li>
              <li>🎀 收集物兑换车篮花、铃铛、围巾等装扮；🍾 许愿瓶写下 2027 的愿望</li>
              <li>🌅 每日一骑 + 心情一句，终点广场有烟花等你</li>
              <li>🌙 傍晚会慢慢变成夜路：有一点点小害怕，但车灯、萤火虫、车铃和小伙伴会把安心一点点找回来</li>
              <li>✨ 每段路藏着一个秘密观景点，只在暮色里出现</li>
            </ul>
            <button type="button" className="jy-primary" onClick={closeAnnounce}>出发骑行 🚲</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PageHead({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="jy-page-head">
      <button type="button" onClick={onBack}>← 返回</button>
      <h2>{title}</h2>
      <span className="jy-version-static">v{VERSION}</span>
    </header>
  );
}

function KeepsakeCard({ k, owned }: { k: (typeof KEEPSAKES)[number]; owned: boolean }) {
  return (
    <article className={`jy-keepsake${owned ? "" : " locked"}`}>
      <div className="jy-keepsake-emoji">{owned ? k.emoji : "❔"}</div>
      <strong>{owned ? k.name : "还没遇见"}</strong>
      <p>{owned ? k.desc : "骑行途中会遇见的"}</p>
    </article>
  );
}

function WishPage({ save, onBack, onSaveWish, onMood, onFireworks }: {
  save: Save;
  onBack: () => void;
  onSaveWish: (w: string) => void;
  onMood: (m: string) => void;
  onFireworks: () => void;
}) {
  const [draft, setDraft] = useState(save.wish);
  const [moodIdx, setMoodIdx] = useState(() => Math.floor(Math.random() * MOOD_LINES.length));
  return (
    <main className="jy-page">
      <PageHead title="🍾 许愿瓶" onBack={onBack} />
      <img className="jy-wish-img" src={posterImg} alt="鲸遇宣传图" />
      <p className="jy-hint">把 2027 的愿望写下来，放进许愿瓶。骑到 2027 广场时，烟花会替你把愿望说给星星听。</p>
      <label className="jy-wish-label" htmlFor="jy-wish-input">我的 2027 愿望</label>
      <textarea
        id="jy-wish-input"
        className="jy-wish-input"
        value={draft}
        maxLength={200}
        rows={3}
        placeholder="例如：2027 年，陪重要的人一起看一次海边晚霞。"
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="jy-row">
        <button type="button" className="jy-primary" onClick={() => onSaveWish(draft.trim())}>
          {save.wish ? "更新愿望 🍾" : "放进许愿瓶 🍾"}
        </button>
        <button type="button" onClick={onFireworks}>🎆 放烟花</button>
      </div>
      {save.wish && <p className="jy-wish-saved">🍾 瓶中愿望：{save.wish}</p>}

      <h3>💭 今日心情一句</h3>
      <p className="jy-mood-big">{MOOD_LINES[moodIdx]}</p>
      <div className="jy-row">
        <button type="button" onClick={() => setMoodIdx((i) => (i + 1) % MOOD_LINES.length)}>换一句</button>
        <button type="button" className="jy-primary" onClick={() => onMood(MOOD_LINES[moodIdx] ?? "")}>就这句，记下来</button>
      </div>
    </main>
  );
}

function Fireworks() {
  const bursts = Array.from({ length: 7 }, (_, i) => ({
    left: 8 + i * 13,
    top: 8 + (i % 3) * 12,
    delay: i * 0.35,
    emoji: ["🎆", "🎇", "✨", "🎆", "🌟", "🎇", "🎆"][i],
  }));
  return (
    <div className="jy-fireworks" aria-hidden="true">
      {bursts.map((b, i) => (
        <span key={i} style={{ left: `${b.left}%`, top: `${b.top}%`, animationDelay: `${b.delay}s` }}>{b.emoji}</span>
      ))}
    </div>
  );
}

function RideScreen(props: {
  ride: RideState;
  simRef: RefObject<RideSim>;
  equipped: string[];
  testMode: boolean;
  hasNext: boolean;
  onMove: (dir: -1 | 1) => void;
  onHoldChange: (holding: boolean) => void;
  onChoose: (i: number) => void;
  onContinue: () => void;
  onQuit: () => void;
  onHome: () => void;
  onAgain: () => void;
  onNext: () => void;
  onTestFinish: () => void;
  onTestCollect: () => void;
  onBell: () => void;
  onSecretDone: () => void;
}) {
  const { ride } = props;
  const c = ride.chapter;
  const progress = Math.min(100, (ride.dist / c.distance) * 100);
  const ev = ride.activeEvent ? EVENTS[ride.activeEvent] : null;
  const touchX = useRef<number | null>(null);
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swiped = useRef(false);
  const setHold = (h: boolean) => { setHolding(h); props.onHoldChange(h); };
  const pressStart = (x: number) => {
    touchX.current = x;
    swiped.current = false;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    // 按住 220ms 才算长按加速，短按/滑动不误触；加速中滑动仍可换道
    holdTimer.current = setTimeout(() => { if (!swiped.current) setHold(true); }, 220);
  };
  const pressMove = (x: number) => {
    const start = touchX.current;
    if (start == null) return;
    if (x - start > 28) { props.onMove(1); touchX.current = x; swiped.current = true; }
    else if (start - x > 28) { props.onMove(-1); touchX.current = x; swiped.current = true; }
  };
  const pressEnd = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    touchX.current = null;
    setHold(false);
  };
  const slowed = Date.now() < ride.slowUntil;
  const chapterIdx = CHAPTERS.findIndex((x) => x.id === c.id);
  const darkness = Math.min(0.88, chapterIdx * 0.09 + (ride.dist / c.distance) * 0.5);
  const phase = darkness < 0.3 ? "傍晚" : darkness < 0.55 ? "暮色" : "夜路";

  return (
    <main className="jy-ride">
      <header className="jy-ride-head">
        <button type="button" onClick={props.onQuit}>← 回家</button>
        <img className="jy-ride-thumb" src={darkness > 0.5 ? bgNightImg : bgDuskImg} alt={`${c.name}风景`} />
        <div className="jy-ride-title">
          <strong>{c.emoji} {c.name}</strong>
          <small>{fmt(ride.dist)}/{fmt(c.distance)} 米 · v{VERSION}</small>
        </div>
        <div className="jy-comfort" aria-label={`安心值 ${Math.floor(ride.comfort)}`}>
          <span>{phase} 💛安心</span>
          <div className="jy-comfort-bar"><div style={{ width: `${ride.comfort}%` }} /></div>
          <strong>{fmt(ride.comfort)}</strong>
        </div>
        <div className="jy-ride-collected" aria-label="本段收集">
          {(Object.keys(CURRENCIES) as Currency[]).map((k) => (
            <span key={k} className="jy-ride-cur"><span className={`jy-cur-dot small cur-${k}`} />{fmt(ride.collected[k])}</span>
          ))}
        </div>
      </header>
      <div className="jy-progress" role="progressbar" aria-valuenow={Math.floor(progress)} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${progress}%` }} />
        <span className="jy-progress-bike" style={{ left: `${progress}%` }}>🚲</span>
      </div>

      <div
        className="jy-scene"
        onPointerDown={(e) => pressStart(e.clientX)}
        onPointerMove={(e) => pressMove(e.clientX)}
        onPointerUp={pressEnd}
        onPointerCancel={pressEnd}
        onPointerLeave={pressEnd}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* 真·伪3D向前骑行：canvas 世界（路面/景物/收集物/鲸鱼娘同速流动） */}
        <RideCanvas simRef={props.simRef} chapter={c} />
        <div className="jy-scene-vignette" aria-hidden="true" />
        {props.equipped.length > 0 && (
          <div className="jy-rider-decor" aria-label="已装扮">
            {props.equipped.map((e, i) => <span key={i}>{e}</span>)}
          </div>
        )}
        {slowed && <div className="jy-slow" style={{ left: `${LANE_X[ride.lane]}%` }}>💦</div>}

        {ride.toast && <div className="jy-ride-toast" role="status">{ride.toast}</div>}
        {holding && <div className="jy-ride-toast" role="status">🚲💨 加速中…松开就慢下来</div>}
        <p className="jy-ride-hint">{darkness > 0.55 ? "夜路有点安静，收集萤火虫、摇铃，长按屏幕加速，车灯会陪你" : "左右滑动换道 · 长按屏幕加速，收集路上的光，留意秘密小路口"}</p>
      </div>

      <div className="jy-ride-controls">
        <button type="button" onClick={() => props.onMove(-1)} aria-label="向左换道">◀ 向左</button>
        <button type="button" onClick={props.onBell} aria-label="摇车铃">🔔 摇铃</button>
        <button
          type="button"
          className={holding ? "jy-hold-active" : undefined}
          aria-label="长按加速"
          aria-pressed={holding}
          onPointerDown={(e) => { e.preventDefault(); setHold(true); }}
          onPointerUp={() => setHold(false)}
          onPointerCancel={() => setHold(false)}
          onPointerLeave={() => setHold(false)}
          onContextMenu={(e) => e.preventDefault()}
        >🚲 长按加速</button>
        {props.testMode && (
          <>
            <button type="button" onClick={props.onTestCollect}>🚀+收集</button>
            <button type="button" onClick={props.onTestFinish}>🚀到终点</button>
          </>
        )}
        <button type="button" onClick={() => props.onMove(1)} aria-label="向右换道">向右 ▶</button>
      </div>

      {ev && (
        <div className="jy-modal-mask" role="dialog" aria-modal="true" aria-label={`遇见${ev.who}`}>
          <div className="jy-modal jy-event">
            <div className="jy-event-emoji">{ev.emoji}</div>
            <h2>遇见了 {ev.who}</h2>
            <p>{ev.text}</p>
            {!ride.eventReply ? (
              <div className="jy-event-choices">
                {ev.choices.map((choice, i) => (
                  <button key={i} type="button" className="jy-primary" onClick={() => props.onChoose(i)}>
                    {choice.label}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <p className="jy-event-reply">{ride.eventReply}</p>
                <p className="jy-hint">🎁 纪念物已收进图鉴</p>
                <button type="button" className="jy-primary" onClick={props.onContinue}>继续骑行 🚲</button>
              </>
            )}
          </div>
        </div>
      )}

      {ride.activeSecret && (
        <div className="jy-modal-mask" role="dialog" aria-modal="true" aria-label="秘密观景点">
          <div className="jy-modal jy-event">
            <div className="jy-event-emoji">✨</div>
            <h2>{c.secretName}</h2>
            <p>{c.secretText}</p>
            <p className="jy-hint">🎁 纪念物已收进图鉴 · ⭐+5 🌇+5 · 安心 +25</p>
            <button type="button" className="jy-primary" onClick={props.onSecretDone}>把这份安静收好，继续骑 🚲</button>
          </div>
        </div>
      )}

      {ride.finished && (
        <div className="jy-modal-mask" role="dialog" aria-modal="true" aria-label="本段结算">
          <div className="jy-modal">
            <div className="jy-event-emoji">{c.id === "plaza2027" ? "🎆" : "🌇"}</div>
            <h2>{c.name} · 骑完啦</h2>
            {c.id === "plaza2027"
              ? <p>烟花在头顶绽开，许愿瓶里的愿望被星星听见了。遇见 2027，新的一年会很好的 🐳</p>
              : <p>{c.desc}</p>}
            <ul className="jy-settle">
              {(Object.keys(CURRENCIES) as Currency[]).map((k) => (
                <li key={k}>{CURRENCIES[k].emoji} {CURRENCIES[k].name} +{fmt(ride.collected[k])}</li>
              ))}
              <li>📮 明信片「{c.name}」已收进图鉴</li>
              {ride.met.length > 0 && <li>💛 遇见了 {ride.met.join("、")}</li>}
              <li>🌅 每日一骑完成，晚霞光点 +10</li>
            </ul>
            <div className="jy-event-choices">
              {props.hasNext && (
                <button type="button" className="jy-primary" onClick={props.onNext}>下一段 ▶</button>
              )}
              <button type="button" onClick={props.onAgain}>再骑一次</button>
              <button type="button" onClick={props.onHome}>回家休息</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

// ================= 真·伪3D骑行引擎（canvas） =================
// 世界坐标 z：0 在镜头脚下，越大越远（消失点）。路面分段、两边景物、
// 收集物、粒子全部按同一 worldZ 流动，速度与里程/倍速/减速/摇铃一致；
// 远景只保留插画天空/落日/海面（bg 上半部），路面与两边被流动世界覆盖。

type SpriteKind = "tree-a" | "tree-b" | "tree-blossom" | "tree-pine" | "lamp" | "bench" | "sign" | "bush" | "fence";
const SPRITE_SRC: Record<SpriteKind, string> = {
  "tree-a": treeAImg, "tree-b": treeBImg, "tree-blossom": treeBlossomImg,
  "tree-pine": treePineImg, lamp: lampImg, bench: benchImg, sign: signImg,
  bush: bushImg, fence: fenceImg,
};
// 精灵在镜头脚下（f=1、场景高 540）时的基准高度 px
const SPRITE_H: Record<SpriteKind, number> = {
  "tree-a": 472, "tree-b": 452, "tree-blossom": 448, "tree-pine": 462,
  lamp: 388, bench: 188, sign: 268, bush: 172, fence: 136,
};
const TREE_KINDS: SpriteKind[] = ["tree-a", "tree-b", "tree-blossom", "tree-pine"];
// 每段路线两边主景物权重（种类轮换、左右错落）
const SCENERY: Array<Array<[SpriteKind, number]>> = [
  [["tree-a", 0.44], ["tree-b", 0.3], ["tree-blossom", 0.1], ["bush", 0.16]], // 林荫道
  [["tree-b", 0.3], ["tree-a", 0.18], ["fence", 0.22], ["bush", 0.3]], // 海边长堤
  [["tree-pine", 0.46], ["tree-a", 0.24], ["tree-b", 0.14], ["bush", 0.16]], // 灯塔坡
  [["tree-a", 0.34], ["tree-b", 0.22], ["bush", 0.26], ["fence", 0.18]], // 渔村
  [["tree-blossom", 0.58], ["tree-a", 0.16], ["bush", 0.26]], // 花树隧道
  [["tree-pine", 0.56], ["tree-a", 0.18], ["bush", 0.14], ["fence", 0.12]], // 星空桥
  [["tree-blossom", 0.34], ["tree-pine", 0.26], ["tree-a", 0.2], ["bush", 0.2]], // 2027广场
];

const imgCache = new Map<string, HTMLImageElement>();
function loadImg(src: string): HTMLImageElement {
  let img = imgCache.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    imgCache.set(src, img);
  }
  return img;
}
const darkCache = new Map<string, HTMLCanvasElement>();
/** 夜色版精灵（预渲染靛蓝罩染），绘制时按天色 alpha 叠加。 */
function darkVersion(src: string, strength: number): HTMLCanvasElement | null {
  const key = `${src}|${strength}`;
  const hit = darkCache.get(key);
  if (hit) return hit;
  const img = loadImg(src);
  if (!img.complete || img.naturalWidth === 0) return null;
  const cv = document.createElement("canvas");
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const cx = cv.getContext("2d");
  if (!cx) return null;
  cx.drawImage(img, 0, 0);
  cx.globalCompositeOperation = "source-atop";
  cx.fillStyle = `rgba(28,36,86,${strength})`;
  cx.fillRect(0, 0, cv.width, cv.height);
  darkCache.set(key, cv);
  return cv;
}

function hash(n: number, salt: number): number {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function hexRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mixColor(a: string, b: string, t: number, alpha = 1): string {
  const ca = hexRgb(a);
  const cb = hexRgb(b);
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return `rgba(${r},${g},${bl},${alpha})`;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

interface SceneryEnt {
  z: number;
  side: number;
  kind: SpriteKind;
  offset: number;
  flip: boolean;
}

function pickScenery(n: number, side: number, chapterIdx: number): SceneryEnt | null {
  const z = n * GROUP_SPACING;
  // 路灯左右交替：每 4 组一侧一盏，夜里光圈依次掠过
  if (n % 4 === (side < 0 ? 0 : 2)) {
    return { z, side, kind: "lamp", offset: 1.25, flip: side > 0 };
  }
  const r = hash(n, side < 0 ? 11 : 23);
  if (side < 0 && r < 0.055) return { z, side, kind: "bench", offset: 1.52, flip: false };
  if (r >= 0.055 && r < 0.105) return { z, side, kind: "sign", offset: side > 0 ? 1.3 : 1.46, flip: side > 0 };
  const table = SCENERY[Math.min(chapterIdx, SCENERY.length - 1)] ?? SCENERY[0]!;
  let acc = 0;
  let kind: SpriteKind = "tree-a";
  const roll = hash(n, side < 0 ? 31 : 47);
  for (const [k, w] of table) {
    acc += w;
    if (roll <= acc) { kind = k; break; }
  }
  // 右侧岸线在 offset≈1.5，景物必须落在岸上，不能漂到海面
  const offset = TREE_KINDS.includes(kind)
    ? (side > 0 ? 1.24 + hash(n, 67) * 0.14 : 1.44 + hash(n, 53) * 0.3)
    : 1.18 + hash(n, side < 0 ? 59 : 71) * 0.2;
  return { z, side, kind, offset, flip: hash(n, side < 0 ? 73 : 83) > 0.5 };
}

function RideCanvas({ simRef, chapter }: { simRef: RefObject<RideSim>; chapter: Chapter }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chapterRef = useRef(chapter);
  chapterRef.current = chapter;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return; // jsdom 等无 canvas 环境直接跳过，逻辑不受影响
    for (const src of [...Object.values(SPRITE_SRC), bgDuskImg, bgNightImg, skyDuskImg, skyNightImg, fgFlowersImg, ...RIDER_FRAMES]) loadImg(src);

    const st = {
      w: 366, h: 540, dpr: 1,
      dispZ: simRef.current.worldZ, dark: simRef.current.darkness,
      lane: simRef.current.lane - 1, lean: 0,
      time: 0, pedal: 0, last: performance.now(),
    };
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      st.w = Math.max(280, rect.width);
      st.h = Math.max(360, rect.height);
      st.dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(st.w * st.dpr);
      canvas.height = Math.round(st.h * st.dpr);
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    let raf = 0;
    const frame = (nowMs: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - st.last) / 1000));
      st.last = nowMs;
      const sim = simRef.current;
      if (sim.worldZ < st.dispZ - 6) st.dispZ = sim.worldZ; // 新一段路重置
      const speed = sim.paused ? 0 : sim.speed;
      st.dispZ += speed * dt;
      st.dispZ += (sim.worldZ - st.dispZ) * Math.min(1, dt * 2.6);
      st.dark += (sim.darkness - st.dark) * Math.min(1, dt * 1.7);
      const laneTarget = sim.lane - 1;
      const lanePrev = st.lane;
      st.lane += (laneTarget - st.lane) * Math.min(1, dt * 6.5);
      st.lean = Math.max(-0.16, Math.min(0.16, (st.lane - lanePrev) / Math.max(dt, 0.001) * 0.045));
      st.time += dt;
      st.pedal += dt * (sim.paused ? 0 : Math.min(2.4, speed * 0.16)); // 踩踏圈/秒，与世界速度成比例，暂停冻结
      draw(ctx, st, sim, chapterRef.current);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [simRef]);

  return (
    <canvas
      ref={canvasRef}
      className="jy-canvas"
      role="img"
      aria-label="鲸鱼娘沿海边林荫道向前骑行，两边树木路灯向后掠过"
    />
  );
}

interface DrawState {
  w: number; h: number; dpr: number;
  dispZ: number; dark: number; lane: number; lean: number;
  time: number; pedal: number;
}

function draw(ctx: CanvasRenderingContext2D, st: DrawState, sim: RideSim, chapter: Chapter) {
  const { w: W, h: H } = st;
  const d = clamp01(st.dark);
  const dispZ = st.dispZ;
  const time = st.time;
  ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
  // 镜头感：呼吸浮动+微摆+换道跟随倾斜；长按加速轻微前压（推近）
  const boost = sim.holdBoost ?? 1;
  const camScale = 1.015 + (boost - 1) * 0.035;
  ctx.translate(W / 2 + Math.sin(time * 0.7) * 2.2, H * 0.72 + Math.sin(time * 0.95) * 2.6);
  ctx.rotate(st.lean * 0.12 + Math.sin(time * 0.55) * 0.0022);
  ctx.scale(camScale, camScale);
  ctx.translate(-W / 2, -H * 0.72);

  const horizon = H * 0.47;
  // 轻微弯道：远处路心左右摆，近处不动，不晕
  const curve = ((Math.sin(dispZ * 0.011) + 0.55 * Math.sin(dispZ * 0.0043 + 1.7)) / 1.55) * W * 0.06;
  const fOf = (z: number) => 1 / (1 + Math.max(z, -2.6) * 0.14);
  const yOf = (f: number) => horizon + (H - horizon) * 1.12 * f;
  const halfOf = (f: number) => W * 0.46 * Math.pow(f, 0.92);
  const centerOf = (f: number) =>
    W / 2 + curve * Math.pow(1 - Math.min(f, 1), 2) - st.lane * W * 0.032 * Math.min(f, 1);
  const xOf = (z: number, offset: number) => {
    const f = fOf(z);
    return centerOf(f) + offset * halfOf(f);
  };
  const scaleOf = (f: number) => Math.pow(f, 0.95) * (H / 540);

  // ---- 天空远景：插画背景上半部（落日/云/右侧海面），夜图随天色交叉淡化 ----
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizon * 1.15);
  skyGrad.addColorStop(0, mixColor(chapter.sky[0], "#141c48", d));
  skyGrad.addColorStop(0.62, mixColor(chapter.sky[1], "#3a3568", d));
  skyGrad.addColorStop(1, mixColor(chapter.sky[2], "#6b4a7a", d));
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  const drawFar = (src: string, alpha: number) => {
    const img = loadImg(src);
    if (!img.complete || img.naturalWidth === 0 || alpha <= 0.003) return;
    // 全幅远景插画：巨型积云天空占上半屏+远海/远山/灯塔；近处路面/两边由流动世界覆盖。
    // 远景视差极慢（curve/lane 只带一点），与近景 rushing 拉开纵深。
    const destW = W * 1.12;
    const destH = destW * (img.naturalHeight / img.naturalWidth);
    const dx = (W - destW) / 2 - curve * 0.3 - st.lane * 5;
    const dy = horizon - destH * 0.62;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, dx, dy, destW, destH);
    ctx.restore();
  };
  drawFar(skyDuskImg, 1);
  drawFar(skyNightImg, clamp01((d - 0.2) / 0.48));

  // 地平线雾光：远景与流动地面衔接
  const haze = ctx.createLinearGradient(0, horizon - 34, 0, horizon + 30);
  haze.addColorStop(0, "rgba(255,214,170,0)");
  haze.addColorStop(0.55, `rgba(255,205,165,${0.32 * (1 - d * 0.6)})`);
  haze.addColorStop(1, "rgba(255,205,165,0)");
  ctx.fillStyle = haze;
  ctx.fillRect(0, horizon - 34, W, 64);

  // 星星（夜里渐显）+ 海鸥（傍晚）
  const starAlpha = clamp01((d - 0.42) * 1.9);
  if (starAlpha > 0.02) {
    for (let i = 0; i < 80; i++) {
      const sx = hash(i, 101) * W;
      const sy = hash(i, 103) * horizon * 0.82;
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 2.2 + i * 1.7));
      ctx.fillStyle = `rgba(255,250,220,${starAlpha * tw * 0.9})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 0.7 + hash(i, 107) * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const gullAlpha = clamp01(1 - d * 1.6) * 0.8;
  if (gullAlpha > 0.02) {
    ctx.strokeStyle = `rgba(96,72,96,${gullAlpha})`;
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const gx = (((time * (0.009 + i * 0.0035) + i * 0.37) % 1.3) - 0.15) * W;
      const gy = H * (0.14 + i * 0.055) + Math.sin(time * 0.9 + i * 2.1) * 6;
      const span = 11 + i * 3.5;
      const flap = Math.sin(time * 6 + i * 2.4) * 4.5;
      ctx.beginPath();
      ctx.moveTo(gx - span, gy + flap);
      ctx.quadraticCurveTo(gx - span * 0.4, gy - 4, gx, gy);
      ctx.quadraticCurveTo(gx + span * 0.4, gy - 4, gx + span, gy + flap);
      ctx.stroke();
    }
  }
  // 落日余晖 + 远海波光
  const sunX = W / 2 + curve * 0.5;
  if (d < 0.85) {
    const glow = ctx.createRadialGradient(sunX, horizon, 2, sunX, horizon, W * 0.42);
    glow.addColorStop(0, `rgba(255,214,150,${0.5 * (1 - d)})`);
    glow.addColorStop(1, "rgba(255,214,150,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, horizon - W * 0.42, W, W * 0.84);
  }
  for (let i = 0; i < 26; i++) {
    const gx = W * (0.56 + hash(i, 113) * 0.42);
    const gy = horizon - H * 0.085 + hash(i, 127) * H * 0.08;
    const len = 5 + hash(i, 131) * 17;
    const a = Math.max(0, 0.16 + 0.34 * Math.sin(time * 2.6 + i * 2.39)) * (1 - d * 0.35);
    ctx.strokeStyle = d > 0.55 ? `rgba(188,214,255,${a})` : `rgba(255,220,165,${a})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + len, gy);
    ctx.stroke();
  }

  // ---- 地面：左草地、右海面+岸边草带（全部随世界流动纹理） ----
  const groundGrad = ctx.createLinearGradient(0, horizon, 0, H);
  groundGrad.addColorStop(0, mixColor("#7cc24e", "#2a3a5e", d));
  groundGrad.addColorStop(1, mixColor("#3f8f3a", "#1d2a4a", d));
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizon, W, H - horizon);

  // 右侧海面（透视多边形，岸线在 offset≈1.58 处汇聚到消失点）
  const seaGrad = ctx.createLinearGradient(0, horizon, 0, H);
  seaGrad.addColorStop(0, mixColor("#e8a37c", "#2a3a7a", d));
  seaGrad.addColorStop(0.25, mixColor(chapter.sea, "#24356e", d * 0.85));
  seaGrad.addColorStop(1, mixColor("#4a7fc9", "#1a2650", d));
  ctx.fillStyle = seaGrad;
  ctx.beginPath();
  ctx.moveTo(xOf(90, 1.5), horizon + 1);
  ctx.lineTo(W + 4, horizon + 1);
  ctx.lineTo(W + 4, H + 4);
  ctx.lineTo(xOf(-2.6, 1.5), H + 4);
  ctx.closePath();
  ctx.fill();
  // 岸边草带 + 沙色路肩（右）
  const strip = (offA: number, offB: number, color: string) => {
    const zs = [90, 42, 22, 12, 6, 2, -2.6];
    ctx.fillStyle = color;
    ctx.beginPath();
    zs.forEach((z, i) => {
      const x = xOf(z, offA);
      const y = yOf(fOf(z));
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    [...zs].reverse().forEach((z) => ctx.lineTo(xOf(z, offB), yOf(fOf(z))));
    ctx.closePath();
    ctx.fill();
  };
  strip(1.16, 1.5, mixColor("#5da843", "#26355c", d));
  strip(1.0, 1.16, mixColor("#eac79e", "#4a4460", d));
  strip(-1.16, -1.0, mixColor("#eac79e", "#4a4460", d));

  // 地面流动纹理：草花斑点（左/岸边）+ 海面碎光（右），近快远慢
  const mStart = Math.floor(dispZ / 3.4);
  for (let m = mStart + 28; m >= mStart; m--) {
    for (let k = 0; k < 3; k++) {
      const z = m * 3.4 + hash(m, 139 + k) * 2.4 - dispZ;
      if (z < -2 || z > 92) continue;
      const f = fOf(z);
      const y = yOf(f);
      const side = hash(m, 149 + k) > 0.42 ? 1 : -1;
      const off = 1.1 + hash(m, 151 + k) * 1.65;
      const x = xOf(z, side * off);
      if (x < -8 || x > W + 8) continue;
      if (side > 0 && off > 1.66) {
        // 海面碎光横线
        const len = (7 + hash(m, 157 + k) * 20) * f + 2;
        const a = 0.2 + 0.3 * (0.5 + 0.5 * Math.sin(time * 3 + m * 1.31 + k));
        ctx.strokeStyle = d > 0.55 ? `rgba(190,216,255,${a})` : `rgba(255,226,175,${a})`;
        ctx.lineWidth = Math.max(1, 2.2 * f);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y);
        ctx.stroke();
      } else {
        const colors = ["#ffb8d1", "#fff3f8", "#ffd166", "#a8d97c"];
        ctx.fillStyle = mixColor(colors[Math.floor(hash(m, 163 + k) * 4)] ?? "#ffb8d1", "#33406e", d * 0.75, 0.85);
        ctx.beginPath();
        ctx.ellipse(x, y, Math.max(0.9, 5.2 * f), Math.max(0.6, 2.8 * f), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // ---- 路面：透视分段滚动（明暗带/路边线/车道虚线/铺装纹理） ----
  const SEG = GROUP_SPACING / 2;
  const bandStart = Math.floor((dispZ - 3) / SEG);
  const roadA = mixColor("#eda76f", "#4d4764", d);
  const roadB = mixColor("#dd9257", "#423d58", d);
  for (let i = bandStart + 24; i >= bandStart; i--) {
    const zFar = (i + 1) * SEG - dispZ;
    const zNear = i * SEG - dispZ;
    if (zFar < -2.4) continue;
    const fFar = fOf(zFar);
    const fNear = fOf(zNear);
    const yFar = yOf(fFar);
    const yNear = yOf(fNear);
    const quad = (offL: number, offR: number, color: string, skew = 0) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(xOf(zFar, offL), yFar);
      ctx.lineTo(xOf(zFar, offR), yFar);
      ctx.lineTo(xOf(zNear, offR) + skew * halfOf(fNear), yNear);
      ctx.lineTo(xOf(zNear, offL) + skew * halfOf(fNear), yNear);
      ctx.closePath();
      ctx.fill();
    };
    // 两侧草地明暗带同速流动（近快远慢的地面参照）
    if (((i % 2) + 2) % 2 === 0) {
      quad(-3.2, -1.16, mixColor("#57a63e", "#24345a", d, 0.55));
      quad(1.16, 1.5, mixColor("#57a63e", "#24345a", d, 0.55));
    }
    quad(-1, 1, i % 2 === 0 ? roadA : roadB);
    // 树影横扫带（每 5 段一道斜影，流动感强）
    if (((i % 5) + 5) % 5 === 2) {
      quad(-1, 1, `rgba(70,52,96,${0.1 * (1 - d * 0.5)})`, 0.14);
    }
    // 晚霞树影光斑（dappled light）：暖金光点随路面扫过
    if (d < 0.8) {
      for (let k = 0; k < 2; k++) {
        const zz = zNear + hash(i, 281 + k) * SEG;
        const ff = fOf(zz);
        const xx = xOf(zz, -0.8 + hash(i, 283 + k) * 1.6);
        const rr = Math.max(2, 26 * ff);
        const gg = ctx.createRadialGradient(xx, yOf(ff), 0, xx, yOf(ff), rr);
        gg.addColorStop(0, `rgba(255,205,130,${0.34 * (1 - d)})`);
        gg.addColorStop(1, "rgba(255,205,130,0)");
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.ellipse(xx, yOf(ff), rr, rr * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 路边线
    const edge = mixColor("#fff3d9", "#9791b8", d, 0.92);
    quad(-1, -0.955, edge);
    quad(0.955, 1, edge);
    // 车道虚线（隔段出现，向镜头流动）
    if (((i % 2) + 2) % 2 === 0) {
      const dash = mixColor("#fff8e6", "#d5cfee", d, 0.88);
      quad(-1 / 3 - 0.022, -1 / 3 + 0.022, dash);
      quad(1 / 3 - 0.022, 1 / 3 + 0.022, dash);
    }
    // 铺装横缝 + 路面斑点纹理
    ctx.strokeStyle = `rgba(120,72,60,${0.16 * (1 - d * 0.4)})`;
    ctx.lineWidth = Math.max(0.6, 1.6 * fFar);
    ctx.beginPath();
    ctx.moveTo(xOf(zFar, -1), yFar);
    ctx.lineTo(xOf(zFar, 1), yFar);
    ctx.stroke();
    for (let k = 0; k < 3; k++) {
      const z = zNear + hash(i, 167 + k) * SEG;
      const f = fOf(z);
      const x = xOf(z, -0.88 + hash(i, 173 + k) * 1.76);
      ctx.fillStyle = `rgba(255,236,205,${0.14 * (1 - d * 0.5)})`;
      ctx.beginPath();
      ctx.ellipse(x, yOf(f), Math.max(0.7, 4.2 * f), Math.max(0.4, 1.7 * f), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- 两边景物清单（确定性生成，左右错落） ----
  const ents: SceneryEnt[] = [];
  const nStart = Math.floor((dispZ - 4) / GROUP_SPACING);
  for (let n = nStart; n <= nStart + 13; n++) {
    for (const side of [-1, 1]) {
      const ent = pickScenery(n, side, sim.chapterIdx);
      if (ent) ents.push({ ...ent, z: ent.z - dispZ });
      // 低矮景物（花丛/栅栏）错半组间距补上，近处掠过感更密
      if (hash(n, side < 0 ? 179 : 181) < 0.82) {
        const lowKind: SpriteKind = side > 0
          ? (hash(n, 191) < 0.52 ? "fence" : "bush")
          : (hash(n, 193) < 0.78 ? "bush" : "fence");
        ents.push({
          z: n * GROUP_SPACING + GROUP_SPACING / 2 - dispZ,
          side, kind: lowKind,
          offset: 1.15 + hash(n, side < 0 ? 197 : 199) * 0.15,
          flip: hash(n, side < 0 ? 211 : 223) > 0.5,
        });
      }
    }
  }
  const visibleEnts = ents.filter((e) => e.z > -2.2 && e.z < 96);

  // 树影扫路面 + 路灯光池（先于精灵，压在路面上）
  for (const e of visibleEnts) {
    const f = fOf(e.z);
    const baseY = yOf(f);
    const x = xOf(e.z, e.side * e.offset);
    if (TREE_KINDS.includes(e.kind) && e.z < 42) {
      const fNear = fOf(e.z - 5.5);
      ctx.fillStyle = `rgba(66,50,96,${0.17 * (1 - d * 0.55) * clamp01(1 - e.z / 46)})`;
      ctx.beginPath();
      ctx.moveTo(x - halfOf(f) * 0.1, baseY);
      ctx.lineTo(x + halfOf(f) * 0.1, baseY);
      ctx.lineTo(x - e.side * halfOf(fNear) * 0.72, yOf(fNear));
      ctx.lineTo(x - e.side * halfOf(fNear) * 1.12, yOf(fNear));
      ctx.closePath();
      ctx.fill();
    }
    if (e.kind === "lamp" && d > 0.18) {
      const rx = halfOf(f) * 0.62;
      const pool = ctx.createRadialGradient(x - e.side * halfOf(f) * 0.3, baseY, 1, x - e.side * halfOf(f) * 0.3, baseY, rx);
      pool.addColorStop(0, `rgba(255,206,130,${0.34 * d})`);
      pool.addColorStop(1, "rgba(255,206,130,0)");
      ctx.save();
      ctx.translate(x - e.side * halfOf(f) * 0.3, baseY);
      ctx.scale(1, 0.24);
      ctx.translate(-(x - e.side * halfOf(f) * 0.3), -baseY);
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.arc(x - e.side * halfOf(f) * 0.3, baseY, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---- 画家排序：景物 + 收集物 + 鲸鱼娘（远→近） ----
  type Drawable =
    | { z: number; kind: "ent"; ent: SceneryEnt }
    | { z: number; kind: "item"; item: RideItem }
    | { z: number; kind: "rider" };
  const sortKey = (dr: Drawable) =>
    dr.kind === "ent" && dr.z < RIDER_Z ? RIDER_Z + 0.1 + (RIDER_Z - dr.z) * 0.01 : dr.z;
  const drawables: Drawable[] = [
    ...visibleEnts.map((ent) => ({ z: ent.z, kind: "ent" as const, ent })),
    ...sim.items
      .map((item) => ({ z: item.wz - dispZ, kind: "item" as const, item }))
      .filter((x) => x.z > -2 && x.z < 72),
    { z: RIDER_Z, kind: "rider" as const },
  ].sort((a, b) => sortKey(b) - sortKey(a));

  const drawSprite = (src: string, cx: number, baseY: number, height: number, flip: boolean, darkAlpha: number, strength = 0.62) => {
    const img = loadImg(src);
    if (!img.complete || img.naturalWidth === 0) return;
    const width = height * (img.naturalWidth / img.naturalHeight);
    ctx.save();
    if (flip) {
      ctx.translate(cx, 0);
      ctx.scale(-1, 1);
      ctx.translate(-cx, 0);
    }
    ctx.drawImage(img, cx - width / 2, baseY - height, width, height);
    if (darkAlpha > 0.02) {
      const dark = darkVersion(src, strength);
      if (dark) {
        ctx.globalAlpha = darkAlpha;
        ctx.drawImage(dark, cx - width / 2, baseY - height, width, height);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  };

  for (const dr of drawables) {
    if (dr.kind === "ent") {
      const e = dr.ent;
      const f = fOf(e.z);
      const baseY = yOf(f);
      const x = xOf(e.z, e.side * e.offset);
      const height = SPRITE_H[e.kind] * scaleOf(f);
      if (x < -height || x > W + height) continue;
      // 脚下小影子
      ctx.fillStyle = `rgba(66,50,96,${0.2 * (1 - d * 0.4)})`;
      ctx.beginPath();
      ctx.ellipse(x, baseY, height * 0.2, Math.max(1, height * 0.035), 0, 0, Math.PI * 2);
      ctx.fill();
      drawSprite(SPRITE_SRC[e.kind], x, baseY, height, e.flip, d * 0.82);
      if (e.kind === "lamp") {
        // 灯头光圈：夜里依次掠过
        const headY = baseY - height * 0.93;
        const r = Math.max(6, 105 * scaleOf(f)) * (0.4 + d * 0.85);
        const glow = ctx.createRadialGradient(x, headY, 1, x, headY, r);
        glow.addColorStop(0, `rgba(255,226,160,${0.24 + 0.52 * d})`);
        glow.addColorStop(0.35, `rgba(255,205,130,${0.1 + 0.26 * d})`);
        glow.addColorStop(1, "rgba(255,205,130,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, headY, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (dr.kind === "item") {
      drawItem(ctx, dr.item, dr.z, { W, H, d, time, fOf, yOf, xOf, scaleOf });
    } else {
      drawRider(ctx, st, sim, { W, H, d, fOf, yOf, xOf });
    }
  }

  // ---- 空气粒子：花瓣（傍晚飘）/ 萤火虫（夜里向后飘），与世界同速 ----
  for (let i = 0; i < 24; i++) {
    const cycle = 66;
    const z = (((hash(i, 227) * cycle - dispZ * 0.94) % cycle) + cycle) % cycle - 2;
    const f = fOf(z);
    const offset = -1.65 + hash(i, 229) * 3.3;
    const x = xOf(z, offset) + Math.sin(time * 1.6 + i * 2.3) * 9 * f;
    const y = yOf(f) - (0.16 + hash(i, 233) * 0.8) * halfOf(f) * 0.95 + Math.sin(time * 2.1 + i * 1.9) * 5 * f;
    if (d < 0.72) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(time * 1.8 + i);
      ctx.fillStyle = `rgba(255,184,209,${0.8 * (1 - d)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(1, 4.6 * f), Math.max(0.7, 2.8 * f), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (d > 0.3) {
      const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 3.1 + i * 2.7));
      const r = Math.max(1.1, 3.4 * f);
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
      glow.addColorStop(0, `rgba(253,255,184,${0.85 * d * pulse})`);
      glow.addColorStop(1, "rgba(190,242,100,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---- 前景 rushing 层：虚化花丛从镜头左右/底部边缘高速掠过（速度感关键） ----
  {
    const fg = loadImg(fgFlowersImg);
    if (fg.complete && fg.naturalWidth > 0) {
      for (let i = 0; i < 6; i++) {
        const cycle = 34;
        const ph = (((i * 11.3 - dispZ) % cycle) + cycle) % cycle / cycle; // 0远→1近
        if (ph < 0.45) continue;
        const t = (ph - 0.45) / 0.55;
        const side = i % 2 === 0 ? -1 : 1;
        const size = W * (0.34 + t * 0.85);
        const cx = W / 2 + side * (W * 0.34 + t * W * 0.42);
        const cy = H * (0.62 + t * 0.48);
        ctx.save();
        ctx.globalAlpha = Math.min(0.92, t * 1.6) * (1 - d * 0.35);
        if (side > 0) { ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.translate(-cx, 0); }
        ctx.drawImage(fg, cx - size / 2, cy - size / 2, size, size);
        ctx.restore();
      }
    }
    // 花瓣/光点向镜头后方 streaming（加速时拉长）
    for (let i = 0; i < 26; i++) {
      const cycle = 26;
      const ph = (((hash(i, 307) * cycle - dispZ * (0.9 + hash(i, 311) * 0.5)) % cycle) + cycle) % cycle / cycle;
      const side = hash(i, 313) > 0.5 ? 1 : -1;
      const px = W / 2 + side * (0.08 + ph * 0.55) * W * (0.4 + hash(i, 317));
      const py = horizon + ph * ph * (H - horizon) * 1.05 + Math.sin(time * 3 + i) * 4;
      const len = (2 + ph * 10) * (0.7 + (boost - 1) * 1.6);
      ctx.strokeStyle = d > 0.55 ? `rgba(255,240,190,${0.25 + ph * 0.5})` : `rgba(255,183,213,${0.3 + ph * 0.55})`;
      ctx.lineWidth = 1.4 + ph * 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + side * len * 0.7, py + len);
      ctx.stroke();
    }
  }

  // 倍速/摇铃加速时的边缘风速线（克制，不晕）
  if (!sim.paused && sim.speed > 9.5) {
    ctx.strokeStyle = `rgba(255,248,232,${Math.min(0.38, (sim.speed - 9.5) * 0.03)})`;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const yy = ((hash(i, 239) * H + dispZ * 26) % H);
      const xx = side < 0 ? W * 0.04 : W * 0.96;
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.lineTo(xx - side * W * 0.05, yy + H * 0.045);
      ctx.stroke();
    }
  }
}

interface Proj {
  W: number; H: number; d: number; time: number;
  fOf: (z: number) => number;
  yOf: (f: number) => number;
  xOf: (z: number, offset: number) => number;
  scaleOf: (f: number) => number;
}

const ORB_COLORS: Record<Currency, [string, string, string]> = {
  glow: ["#fff6d8", "#ffb37e", "#ff8fab"],
  shell: ["#ffffff", "#ffd9e8", "#f2a7c3"],
  petal: ["#fff0f5", "#ffb8d1", "#ff8fab"],
  star: ["#fffbe0", "#ffe08a", "#f2b04e"],
};

function drawItem(ctx: CanvasRenderingContext2D, item: RideItem, z: number, p: Proj) {
  const f = p.fOf(z);
  const s = p.scaleOf(f);
  const laneOff = (item.lane - 1) * 0.58;
  const x = p.xOf(z, laneOff);
  const baseY = p.yOf(f);
  const bob = Math.sin(p.time * 3.2 + item.id * 1.37) * 3.2 * Math.max(s, 0.25);
  // 地面影子
  ctx.fillStyle = `rgba(66,50,96,${0.18 * (1 - p.d * 0.35)})`;
  ctx.beginPath();
  ctx.ellipse(x, baseY, Math.max(2, 17 * s), Math.max(1, 4.4 * s), 0, 0, Math.PI * 2);
  ctx.fill();

  if (item.kind === "collect" && item.cur) {
    const r = Math.max(3.5, 22 * s);
    const cy = baseY - 30 * s - r * 0.4 + bob;
    const [c0, c1, c2] = ORB_COLORS[item.cur];
    const glow = ctx.createRadialGradient(x, cy, 1, x, cy, r * 2.7);
    glow.addColorStop(0, "rgba(255,226,170,0.55)");
    glow.addColorStop(1, "rgba(255,226,170,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, cy, r * 2.7, 0, Math.PI * 2);
    ctx.fill();
    const orb = ctx.createRadialGradient(x - r * 0.35, cy - r * 0.35, r * 0.15, x, cy, r);
    orb.addColorStop(0, c0);
    orb.addColorStop(0.58, c1);
    orb.addColorStop(1, c2);
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = Math.max(0.8, r * 0.09);
    ctx.stroke();
    drawOrbIcon(ctx, item.cur, x, cy, r * 0.58);
  } else if (item.kind === "secret") {
    // 秘密小路口：路边木牌 + 光圈 + 浮动星光，任何车道经过都遇见
    const sideOff = laneOff + (item.lane === 0 ? -0.66 : 0.66);
    const sx = p.xOf(z, sideOff);
    const ringR = Math.max(4, 34 * s);
    ctx.strokeStyle = `rgba(160,216,255,${0.55 + 0.3 * Math.sin(p.time * 4)})`;
    ctx.lineWidth = Math.max(1, 3 * s);
    ctx.beginPath();
    ctx.ellipse(x, baseY, ringR, ringR * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
    const img = loadImg(signImg);
    if (img.complete && img.naturalWidth > 0) {
      const height = 250 * s;
      const width = height * (img.naturalWidth / img.naturalHeight);
      ctx.drawImage(img, sx - width / 2, baseY - height, width, height);
      const dark = darkVersion(signImg, 0.62);
      if (dark && p.d > 0.02) {
        ctx.save();
        ctx.globalAlpha = p.d * 0.82;
        ctx.drawImage(dark, sx - width / 2, baseY - height, width, height);
        ctx.restore();
      }
    }
    for (let i = 0; i < 5; i++) {
      const a = p.time * 2.4 + i * (Math.PI * 2 / 5);
      const px = sx + Math.cos(a) * 30 * s;
      const py = baseY - 150 * s + Math.sin(a) * 34 * s;
      drawSparkle(ctx, px, py, Math.max(2, 8 * s), "rgba(190,228,255,0.95)");
    }
    drawSparkle(ctx, x, baseY - 64 * s + bob, Math.max(3, 13 * s), "rgba(255,240,190,0.98)");
  } else if (item.kind === "firefly") {
    const cy = baseY - 34 * s + bob * 1.6;
    const r = Math.max(2, 8.5 * s);
    const pulse = 0.7 + 0.3 * Math.sin(p.time * 5 + item.id);
    const glow = ctx.createRadialGradient(x, cy, 0, x, cy, r * 3.6);
    glow.addColorStop(0, `rgba(253,255,184,${0.95 * pulse})`);
    glow.addColorStop(0.4, `rgba(217,249,157,${0.5 * pulse})`);
    glow.addColorStop(1, "rgba(190,242,100,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, cy, r * 3.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.kind === "puddle") {
    const rx = Math.max(4, 42 * s);
    const grad = ctx.createRadialGradient(x - rx * 0.3, baseY - rx * 0.08, 1, x, baseY, rx);
    grad.addColorStop(0, mixColor("#ffe3c2", "#8fb6e8", p.d, 0.92));
    grad.addColorStop(0.55, mixColor("#9ec9ee", "#4a6fb8", p.d, 0.85));
    grad.addColorStop(1, mixColor("#6d9fd8", "#33498a", p.d, 0.8));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, baseY, rx, rx * 0.27, 0, 0, Math.PI * 2);
    ctx.fill();
    const ripple = (p.time * 0.7 + item.id * 0.23) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - ripple)})`;
    ctx.lineWidth = Math.max(0.7, 1.8 * s);
    ctx.beginPath();
    ctx.ellipse(x, baseY, rx * ripple, rx * 0.27 * ripple, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // 小石子
    const r = Math.max(2.5, 19 * s);
    const grad = ctx.createRadialGradient(x - r * 0.35, baseY - r * 0.75, r * 0.15, x, baseY - r * 0.4, r * 1.15);
    grad.addColorStop(0, mixColor("#efe8de", "#8f8ab0", p.d));
    grad.addColorStop(0.6, mixColor("#c0b2a2", "#5d5878", p.d));
    grad.addColorStop(1, mixColor("#96887a", "#423d58", p.d));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x - r, baseY);
    ctx.quadraticCurveTo(x - r * 1.05, baseY - r * 0.95, x - r * 0.3, baseY - r * 1.08);
    ctx.quadraticCurveTo(x + r * 0.55, baseY - r * 1.2, x + r * 0.95, baseY - r * 0.55);
    ctx.quadraticCurveTo(x + r * 1.08, baseY - r * 0.1, x + r * 0.8, baseY);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function drawOrbIcon(ctx: CanvasRenderingContext2D, cur: Currency, x: number, y: number, r: number) {
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  if (cur === "star") {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 === 0 ? r : r * 0.46;
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (cur === "glow") {
    ctx.beginPath();
    ctx.arc(x, y + r * 0.28, r * 0.52, Math.PI, 0);
    ctx.fill();
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      const a = Math.PI + (i / 4) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.72, y + r * 0.28 + Math.sin(a) * r * 0.72);
      ctx.lineTo(x + Math.cos(a) * r * 0.98, y + r * 0.28 + Math.sin(a) * r * 0.98);
      ctx.stroke();
    }
  } else if (cur === "petal") {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * r * 0.48, y + Math.sin(a) * r * 0.48, r * 0.42, r * 0.3, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(x, y, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 贝壳：扇形 + 放射纹
    ctx.beginPath();
    ctx.moveTo(x, y + r * 0.75);
    ctx.arc(x, y + r * 0.75, r * 1.05, Math.PI * 1.08, Math.PI * 1.92);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(242,167,195,0.9)";
    ctx.lineWidth = Math.max(0.8, r * 0.12);
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (1.14 + i * 0.18);
      ctx.beginPath();
      ctx.moveTo(x, y + r * 0.75);
      ctx.lineTo(x + Math.cos(a) * r * 1.0, y + r * 0.75 + Math.sin(a) * r * 1.0);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawRider(
  ctx: CanvasRenderingContext2D,
  st: DrawState,
  sim: RideSim,
  p: { W: number; H: number; d: number; fOf: (z: number) => number; yOf: (f: number) => number; xOf: (z: number, o: number) => number },
) {
  const f = p.fOf(RIDER_Z);
  const baseY = p.yOf(f);
  const x = p.xOf(RIDER_Z, st.lane * 0.58);
  const height = p.H * 0.325;
  const frameIdx = ((Math.floor(st.pedal * RIDER_FRAMES.length) % RIDER_FRAMES.length) + RIDER_FRAMES.length) % RIDER_FRAMES.length;
  const frameSrc = RIDER_FRAMES[frameIdx]!;
  const img = loadImg(frameSrc);
  const width = img.complete && img.naturalWidth > 0
    ? height * (img.naturalWidth / img.naturalHeight)
    : height * 0.85;
  const speedFactor = sim.paused ? 0 : Math.min(1.4, 0.45 + sim.speed / 11);
  // 身体只随踩踏极轻起伏（帧动画本身已含腿/发/裙摆动作），不再整图抖动
  const bob = Math.sin(st.pedal * Math.PI * 4) * 1.3 * speedFactor;
  const sway = Math.sin(st.pedal * Math.PI * 2) * 0.006 * speedFactor;

  // 长影子（向左下拖，傍晚最长，夜里变淡）
  ctx.save();
  ctx.translate(x - width * 0.16, baseY + 4);
  ctx.rotate(0.1);
  const shadow = ctx.createRadialGradient(0, 0, 2, 0, 0, width * 0.72);
  shadow.addColorStop(0, `rgba(70,48,86,${0.42 - p.d * 0.18})`);
  shadow.addColorStop(1, "rgba(70,48,86,0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(0, 0, width * 0.72, height * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 车灯光锥（向前方路面投，夜里最亮，摇铃时脉冲）
  const bellPulse = sim.bellAt > 0 && Date.now() - sim.bellAt < 2500
    ? 1 + 0.35 * Math.sin(Date.now() / 90)
    : 1;
  const lampX = x + width * 0.3;
  const lampY = baseY - height * 0.42 + bob;
  const coneAlpha = (0.1 + p.d * 0.5) * bellPulse;
  const cone = ctx.createLinearGradient(lampX, lampY, x, p.H * 0.5);
  cone.addColorStop(0, `rgba(255,232,170,${coneAlpha})`);
  cone.addColorStop(1, "rgba(255,232,170,0)");
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(lampX, lampY);
  ctx.lineTo(x - width * 0.52, p.H * 0.52);
  ctx.lineTo(x + width * 0.72, p.H * 0.52);
  ctx.closePath();
  ctx.fill();
  const lampGlow = ctx.createRadialGradient(lampX, lampY, 1, lampX, lampY, width * 0.62 * bellPulse);
  lampGlow.addColorStop(0, `rgba(255,238,190,${0.28 + p.d * 0.5})`);
  lampGlow.addColorStop(1, "rgba(255,238,190,0)");
  ctx.fillStyle = lampGlow;
  ctx.beginPath();
  ctx.arc(lampX, lampY, width * 0.62 * bellPulse, 0, Math.PI * 2);
  ctx.fill();

  if (!img.complete || img.naturalWidth === 0) return;
  ctx.save();
  ctx.translate(x, baseY + bob);
  ctx.rotate(st.lean + sway);
  ctx.drawImage(img, -width / 2, -height, width, height);
  if (p.d > 0.02) {
    const dark = darkVersion(frameSrc, 0.5);
    if (dark) {
      ctx.globalAlpha = p.d * 0.55;
      ctx.drawImage(dark, -width / 2, -height, width, height);
      ctx.globalAlpha = 1;
    }
  }
  // 车轮真转：辐条层+气门芯按轮转角连续旋转（轮转=踩踏×传动比），与世界速度成比例。
  // 坐标为 6 帧精灵配准后的归一化轮轴（帧间车架/轮毂位置一致）。
  const wheelAngle = st.pedal * Math.PI * 2 * 2.2;
  const wheels = [
    { cx: 0.316, cy: 0.875, rx: 0.124, ry: 0.105 }, // 后轮
    { cx: 0.860, cy: 0.825, rx: 0.104, ry: 0.116 }, // 前轮
  ];
  for (const wh of wheels) {
    const cx = -width / 2 + wh.cx * width;
    const cy = -height + wh.cy * height;
    const rx = wh.rx * width;
    const ry = wh.ry * height;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.lineCap = "round";
    for (let i = 0; i < 14; i++) {
      const a = wheelAngle + (i / 14) * Math.PI * 2;
      ctx.strokeStyle = i % 7 === 0 ? "rgba(255,183,213,0.95)" : "rgba(96,128,156,0.62)";
      ctx.lineWidth = i % 7 === 0 ? Math.max(1.4, width * 0.008) : Math.max(0.8, width * 0.004);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
      ctx.stroke();
    }
    // 气门芯小珠：转到哪一眼可见
    const va = wheelAngle + 0.7;
    ctx.fillStyle = "#ff8fb8";
    ctx.beginPath();
    ctx.arc(cx + Math.cos(va) * rx * 0.92, cy + Math.sin(va) * ry * 0.92, Math.max(2, width * 0.014), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(90,120,148,0.95)";
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, width * 0.016), 0, Math.PI * 2);
    ctx.fill();
  }
  // 曲柄/踏板与脚同步：角度取当前帧中心相位，踏板落在鞋底
  const crankAngle = (frameIdx + 0.5) / RIDER_FRAMES.length * Math.PI * 2 + 0.5;
  const crankX = -width / 2 + 0.559 * width;
  const crankY = -height + 0.875 * height;
  const crankRx = width * 0.052;
  const crankRy = height * 0.044;
  ctx.strokeStyle = "rgba(84,112,140,0.95)";
  ctx.lineWidth = Math.max(1.6, width * 0.01);
  ctx.lineCap = "round";
  for (const sgn of [1, -1]) {
    const px = crankX + Math.cos(crankAngle) * crankRx * sgn;
    const py = crankY + Math.sin(crankAngle) * crankRy * sgn;
    ctx.beginPath();
    ctx.moveTo(crankX, crankY);
    ctx.lineTo(px, py);
    ctx.stroke();
    ctx.fillStyle = "#7a5a44";
    ctx.fillRect(px - width * 0.026, py - 1.5, width * 0.052, 3);
  }
  ctx.fillStyle = "#5f7f9c";
  ctx.beginPath();
  ctx.arc(crankX, crankY, Math.max(2.2, width * 0.018), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
