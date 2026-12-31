// 《鲸遇》主界面与骑行玩法。单一 React 源码双供空间/VPM，存档走 SaveAdapter。
// 治愈向：无战斗、无失败；水洼石子只轻轻减速。收集、遇见、许愿、遇见2027。
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CHAPTERS, CURRENCIES, DECORS, EVENTS, KEEPSAKES, MOOD_LINES, VERSION,
  fmt, parseSave, todayKey,
  type Chapter, type Currency, type Save,
} from "./game";
import type { SaveAdapter } from "./save-adapter";
import posterImg from "./assets/poster.webp";
import bgDuskImg from "./assets/bg-dusk.webp";
import bgNightImg from "./assets/bg-night.webp";
import riderSprite from "./assets/rider-sprite.webp";

type Screen = "home" | "ride" | "album" | "decor" | "wish";

interface RideItem {
  id: number;
  lane: number;
  y: number; // 0-100，纵向位置 %
  kind: "collect" | "puddle" | "stone" | "firefly" | "secret";
  py?: number;
  cur?: Currency;
  taken?: boolean;
}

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
// 花瓣/萤火虫粒子（固定参数避免每帧重排）
const PARTICLES = Array.from({ length: 16 }, (_, i) => ({
  left: (i * 61) % 96 + 2,
  delay: (i * 1.37) % 9,
  dur: 7 + ((i * 53) % 5),
  size: 5 + ((i * 29) % 5),
}));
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
    setRide({
      chapter, dist: 0, lane: 1, items: [], slowUntil: 0,
      eventStage: 0, activeEvent: null, eventReply: null,
      collected: { glow: 0, shell: 0, petal: 0, star: 0 },
      met: [], finished: false, toast: "",
      comfort: 72, secretSpawned: false, activeSecret: false, secretPending: false, bellAt: 0,
    });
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

  // 骑行主循环
  useEffect(() => {
    if (screen !== "ride" || !ride || ride.finished || ride.activeEvent || ride.activeSecret) return;
    const timer = setInterval(() => {
      setRide((prev) => {
        if (!prev || prev.finished || prev.activeEvent || prev.activeSecret) return prev;
        if (prev.secretPending && !prev.activeSecret) {
          return { ...prev, secretPending: false, activeSecret: true };
        }
        const now = Date.now();
        const slowed = now < prev.slowUntil;
        const speedMul = (testMode ? 12 : 1) * (slowed ? 0.4 : 1);
        const dt = 0.05;
        const distRate = (prev.chapter.distance / 55) * speedMul; // 约55秒一段
        const dist = prev.dist + distRate * dt;
        const fall = 26 * speedMul * dt; // 物品下落 %/tick
        // 时间推进：傍晚金色→暮色→夜路（章节越后、路程越深，天色越暗）
        const chapterIdx = CHAPTERS.findIndex((x) => x.id === prev.chapter.id);
        const darkness = Math.min(0.88, chapterIdx * 0.09 + (dist / prev.chapter.distance) * 0.5);
        let comfort = prev.comfort;
        if (darkness > 0.45) comfort = Math.max(18, comfort - dt * 1.6); // 一点点小害怕，但有车灯兜底
        else comfort = Math.min(100, comfort + dt * 2);

        // 朋友事件触发（35% / 70%）
        const marks = [0.35, 0.7];
        const stage = prev.eventStage;
        if (stage < prev.chapter.events.length && dist >= prev.chapter.distance * (marks[stage] ?? 0.9)) {
          return { ...prev, dist, activeEvent: prev.chapter.events[stage] ?? null, eventReply: null, eventStage: stage + 1 };
        }

        // 生成物品
        let items: RideItem[] = prev.items.map((it) => ({ ...it, y: it.y + fall, py: it.y }));
        let secretSpawned = prev.secretSpawned;
        if (!secretSpawned && dist >= prev.chapter.distance * 0.55) {
          secretSpawned = true;
          items.push({ id: itemSeq++, lane: Math.floor(Math.random() * 3), y: -6, kind: "secret" });
        }
        if (darkness > 0.4 && Math.random() < 0.05) {
          items.push({ id: itemSeq++, lane: Math.floor(Math.random() * 3), y: -6, kind: "firefly" });
        }
        if (Math.random() < 0.055 * (testMode ? 2 : 1)) {
          const lane = Math.floor(Math.random() * 3);
          const roll = Math.random();
          if (roll < 0.2) {
            items.push({ id: itemSeq++, lane, y: -6, kind: Math.random() < 0.5 ? "puddle" : "stone" });
          } else {
            const drops = prev.chapter.drops;
            const cur = drops[Math.floor(Math.random() * drops.length)] ?? "glow";
            items.push({ id: itemSeq++, lane, y: -6, kind: "collect", cur });
          }
        }

        // 碰撞（骑手 y≈78）
        const collected = { ...prev.collected };
        let slowUntil = prev.slowUntil;
        let toastMsg = prev.toast;
        items = items.filter((it) => {
          if (it.y > 104) return false;
          if (!it.taken && (it.py ?? it.y) <= 86 && it.y >= 72 && (it.lane === prev.lane || it.kind === "secret")) {
            if (it.kind === "firefly") {
              comfort = Math.min(100, comfort + 14);
              toastMsg = "🪲 萤火虫绕着车灯飞，安心 +14";
              return false;
            }
            if (it.kind === "secret") {
              toastMsg = "✨ 发现秘密小路口…";
              setTimeout(() => setRide((p2) => p2 ? { ...p2, secretPending: true } : p2), 0);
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
          items, collected, slowUntil, toast: toastMsg, finished,
          comfort, secretSpawned,
        };
        if (finished) setTimeout(() => finishRide(next, true), 0);
        return next;
      });
    }, 50);
    return () => clearInterval(timer);
  }, [screen, ride?.finished, ride?.activeEvent, ride?.activeSecret, testMode, finishRide]); // eslint-disable-line react-hooks/exhaustive-deps

  const moveLane = useCallback((dir: -1 | 1) => {
    setRide((prev) => prev ? { ...prev, lane: Math.max(0, Math.min(2, prev.lane + dir)) } : prev);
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
          equipped={equipped.map((d) => d.emoji)}
          testMode={testMode}
          onMove={moveLane}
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
          onBell={() => setRide((prev) => {
            if (!prev || Date.now() - prev.bellAt < 2500) return prev;
            return { ...prev, bellAt: Date.now(), comfort: Math.min(100, prev.comfort + 9), toast: "🔔 叮铃——树影里的小伙伴也听见啦，安心 +9" };
          })}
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
  equipped: string[];
  testMode: boolean;
  hasNext: boolean;
  onMove: (dir: -1 | 1) => void;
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
  const slowed = Date.now() < ride.slowUntil;
  const chapterIdx = CHAPTERS.findIndex((x) => x.id === c.id);
  const darkness = Math.min(0.88, chapterIdx * 0.09 + (ride.dist / c.distance) * 0.5);
  const phase = darkness < 0.3 ? "傍晚" : darkness < 0.55 ? "暮色" : "夜路";
  const paused = Boolean(ride.activeEvent || ride.activeSecret || ride.finished);

  return (
    <main className="jy-ride">
      <header className="jy-ride-head">
        <button type="button" onClick={props.onQuit}>← 回家</button>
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
        onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          const end = e.changedTouches[0]?.clientX;
          touchX.current = null;
          if (start == null || end == null) return;
          if (end - start > 24) props.onMove(1);
          else if (start - end > 24) props.onMove(-1);
        }}
      >
        {/* 真场景美术：傍晚/夜路同构图双图随天色交叉淡化，缓慢推镜视差 */}
        <img className={`jy-bg${paused ? " paused" : ""}`} src={bgDuskImg} alt="" aria-hidden="true" />
        <img
          className={`jy-bg jy-bg-night${paused ? " paused" : ""}`}
          src={bgNightImg}
          alt=""
          aria-hidden="true"
          style={{ opacity: Math.max(0, Math.min(1, (darkness - 0.22) / 0.45)) }}
        />
        <div className="jy-scene-vignette" aria-hidden="true" />
        {/* 车道引导线：从消失点汇聚，虚线向近处流动 */}
        <svg className="jy-lanes" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line x1="47" y1="58" x2="6" y2="100" />
          <line x1="50" y1="58" x2="50" y2="100" />
          <line x1="53" y1="58" x2="94" y2="100" />
        </svg>
        {/* 飘落花瓣（傍晚）/ 萤火虫（夜里）粒子层 */}
        <div className="jy-particles" aria-hidden="true">
          {PARTICLES.map((pt, i) => (
            <span
              key={i}
              className={darkness > 0.5 ? "jy-particle firefly" : "jy-particle petal"}
              style={{
                left: `${pt.left}%`,
                animationDelay: `${pt.delay}s`,
                animationDuration: `${pt.dur}s`,
                width: pt.size, height: pt.size,
              }}
            />
          ))}
        </div>

        {ride.items.map((it) => {
          // 透视映射：远处靠近消失点且小，近处散开且大
          const f = Math.pow(Math.max(0, Math.min(1, it.y / 85)), 0.75);
          const x = 50 + (LANE_X[it.lane]! - 50) * f;
          const top = 54 + it.y * 0.38;
          const scale = 0.32 + 0.95 * f;
          const fade = it.y > 96 ? Math.max(0, 1 - (it.y - 96) / 8) : 1;
          return (
            <div
              key={it.id}
              className={`jy-item kind-${it.kind}${it.cur ? ` cur-${it.cur}` : ""}`}
              style={{ left: `${x}%`, top: `${top}%`, transform: `translate(-50%,-50%) scale(${scale})`, opacity: fade }}
              aria-hidden="true"
            >
              {it.kind === "collect" && it.cur
                ? <span className="jy-orb">{CURRENCIES[it.cur].emoji}</span>
                : it.kind === "secret"
                  ? <span className="jy-orb secret">✨</span>
                  : it.kind === "firefly"
                    ? <span className="jy-firefly-dot" />
                    : it.kind === "puddle"
                      ? <span className="jy-puddle" />
                      : <span className="jy-stone" />}
            </div>
          );
        })}

        <div className="jy-rider" style={{ left: `${LANE_X[ride.lane]}%` }}>
          <div className="jy-lamp-glow" style={{ opacity: 0.15 + darkness * 0.85 }} aria-hidden="true" />
          <div className="jy-long-shadow" aria-hidden="true" />
          <img src={riderSprite} alt="鲸鱼娘骑单车" />
          {props.equipped.length > 0 && (
            <div className="jy-rider-decor">{props.equipped.map((e, i) => <span key={i}>{e}</span>)}</div>
          )}
          {slowed && <div className="jy-slow">💦</div>}
        </div>

        {ride.toast && <div className="jy-ride-toast" role="status">{ride.toast}</div>}
        <p className="jy-ride-hint">{darkness > 0.55 ? "夜路有点安静，收集萤火虫、摇铃，车灯会陪你" : "左右滑动换道，收集路上的光，留意秘密小路口"}</p>
      </div>

      <div className="jy-ride-controls">
        <button type="button" onClick={() => props.onMove(-1)} aria-label="向左换道">◀ 向左</button>
        <button type="button" onClick={props.onBell} aria-label="摇车铃">🔔 摇铃</button>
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
