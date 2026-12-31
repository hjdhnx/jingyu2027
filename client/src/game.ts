// 《鲸遇》数据与存档：傍晚海边骑单车的治愈游戏，遇见 2027。
// 单一 React 源码双供 Muse 空间与 VPM 模块；版本号单一源在此。
// 无战斗、无失败惩罚：水洼石子只轻轻减速，收集与遇见是全部乐趣。

export const VERSION = "1.0.0";
export const SAVE_KEY = "jingyu2027-save-v1";

/** 全界面统一数值格式（W/M/B，2 位小数去尾零）。 */
export function fmt(n: number): string {
  const v = Math.floor(Math.abs(n));
  const sign = n < 0 ? "-" : "";
  if (v < 10000) return sign + String(v);
  const units: Array<[number, string]> = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e4, "W"],
  ];
  for (const [base, unit] of units) {
    if (v >= base) {
      const s = (v / base).toFixed(2).replace(/\.?0+$/, "");
      return sign + s + unit;
    }
  }
  return sign + String(v);
}

export type Currency = "glow" | "shell" | "petal" | "star";

export const CURRENCIES: Record<Currency, { name: string; emoji: string }> = {
  glow: { name: "晚霞光点", emoji: "🌇" },
  shell: { name: "贝壳", emoji: "🐚" },
  petal: { name: "花瓣", emoji: "🌸" },
  star: { name: "星星", emoji: "⭐" },
};

export interface Chapter {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  distance: number; // 米
  sky: [string, string, string]; // 天空渐变
  sea: string;
  tree: string; // 两旁树的 emoji
  drops: Currency[]; // 本段主要掉落
  events: string[]; // 朋友事件 id（按路程触发）
  postcard: string; // 完成本段得明信片 id
  secret: string; // 秘密观景点纪念物 id（夜里的小路口出现）
  secretName: string;
  secretText: string;
}

export const CHAPTERS: Chapter[] = [
  {
    id: "lane", name: "林荫道", emoji: "🌳",
    desc: "两旁是高高的树，晚霞从叶缝里漏下来，风里有青草香。",
    distance: 600, sky: ["#7fb2e8", "#f7b267", "#ffd9a0"], sea: "#5b8fd6",
    tree: "🌳", drops: ["glow", "petal", "glow", "shell"],
    events: ["gull", "cat"], postcard: "pc-lane", secret: "sv-secret-lane", secretName: "秘密·树洞信箱",
    secretText: "林荫道深处有一棵老树，树洞里塞满了没寄出的信。你把晚霞光点放进去，风替大家读了一遍。",
  },
  {
    id: "seawall", name: "海边长堤", emoji: "🌊",
    desc: "长堤伸进海里，浪花在脚边碎成一捧捧光。",
    distance: 750, sky: ["#6d9fe0", "#f49ac1", "#ffc98b"], sea: "#4a7fc9",
    tree: "🌴", drops: ["shell", "glow", "shell", "petal"],
    events: ["turtle", "crab"], postcard: "pc-seawall", secret: "sv-secret-seawall", secretName: "秘密·退潮小岛",
    secretText: "退潮时海里露出一小片沙洲，贝壳在月光下排成一条小路，只通向安静。",
  },
  {
    id: "lighthouse", name: "灯塔坡", emoji: "🗼",
    desc: "缓坡向上，灯塔的光一圈一圈扫过海面，像在打招呼。",
    distance: 800, sky: ["#5b7fd4", "#e88bb0", "#ffb37e"], sea: "#3f6fb8",
    tree: "🌲", drops: ["glow", "star", "glow", "shell"],
    events: ["keeper", "gull2"], postcard: "pc-lighthouse", secret: "sv-secret-lighthouse", secretName: "秘密·灯塔背面",
    secretText: "灯塔背面有一级没人坐的台阶，坐在这里，灯光扫不到，只有星星看得见你。",
  },
  {
    id: "village", name: "渔村", emoji: "🏘️",
    desc: "渔船靠岸，炊烟和鱼干的香气一起飘，家家亮起暖黄的灯。",
    distance: 850, sky: ["#4f6fc4", "#d97ba6", "#ffa26b"], sea: "#35609f",
    tree: "🌳", drops: ["petal", "shell", "glow", "petal"],
    events: ["grandma", "cat2"], postcard: "pc-village", secret: "sv-secret-village", secretName: "秘密·渔村后巷",
    secretText: "后巷尽头是一面爬满花的墙，墙上挂着渔村孩子们画的鲸鱼。",
  },
  {
    id: "blossom", name: "花树隧道", emoji: "🌸",
    desc: "花枝在头顶连成隧道，骑过去，花瓣落满车篮。",
    distance: 900, sky: ["#6a6fc0", "#e58bb4", "#ffb8a2"], sea: "#3a5f9e",
    tree: "🌸", drops: ["petal", "petal", "glow", "star"],
    events: ["fox", "turtle2"], postcard: "pc-blossom", secret: "sv-secret-blossom", secretName: "秘密·花树秋千",
    secretText: "花树隧道最深处藏着一架秋千，荡起来的时候，花瓣和星星一起落。",
  },
  {
    id: "starbridge", name: "星空桥", emoji: "🌉",
    desc: "天完全暗下来，桥下是海，桥上是星河，车铃声很轻很远。",
    distance: 950, sky: ["#1d2a5e", "#4a4a8e", "#8e6bb8"], sea: "#24356e",
    tree: "🌲", drops: ["star", "glow", "star", "shell"],
    events: ["whale", "keeper2"], postcard: "pc-starbridge", secret: "sv-secret-starbridge", secretName: "秘密·桥下回声",
    secretText: "在桥下摇一下车铃，回声会绕海湾一圈，带回来小鲸鱼的回应。",
  },
  {
    id: "plaza2027", name: "2027广场", emoji: "🎆",
    desc: "路的尽头是广场和烟花。把愿望放进瓶子，遇见 2027。",
    distance: 1000, sky: ["#232a63", "#6b4a9e", "#e88bb0"], sea: "#2a3a7a",
    tree: "🎄", drops: ["star", "petal", "glow", "star"],
    events: ["whale2", "grandma2"], postcard: "pc-2027", secret: "sv-secret-2027", secretName: "秘密·广场许愿树",
    secretText: "广场角落有一棵挂满许愿牌的树，你的愿望也悄悄挂在了最高的那根枝上。",
  },
];

export interface FriendEvent {
  id: string;
  who: string;
  emoji: string;
  text: string;
  choices: [
    { label: string; reply: string; give: Partial<Record<Currency, number>> },
    { label: string; reply: string; give: Partial<Record<Currency, number>> },
  ];
  souvenir: string; // 纪念物 id
}

export const EVENTS: Record<string, FriendEvent> = {
  gull: {
    id: "gull", who: "海鸥阿白", emoji: "🕊️",
    text: "一只海鸥落在车把上，歪头看你：「今天的晚霞，值不值得慢慢骑？」",
    choices: [
      { label: "值得，陪我一段吧", reply: "阿白扑棱着翅膀跟了一路，临走抖落一片带着光的羽毛。", give: { glow: 8 } },
      { label: "分你一块小饼干", reply: "阿白叼着饼干飞向海面，在浪尖上给你留了几枚贝壳。", give: { shell: 6 } },
    ],
    souvenir: "sv-feather",
  },
  cat: {
    id: "cat", who: "路边的小橘猫", emoji: "🐱",
    text: "小橘猫蹲在路灯下，尾巴卷成一个问号，好像在等谁。",
    choices: [
      { label: "蹲下来摸摸它", reply: "它把脑袋蹭进你掌心，呼噜声比车铃还软。", give: { petal: 6 } },
      { label: "把花瓣撒给它玩", reply: "小橘猫扑着花瓣打滚，爪子勾出一颗亮晶晶的光点。", give: { glow: 6 } },
    ],
    souvenir: "sv-catbell",
  },
  turtle: {
    id: "turtle", who: "乌龟爷爷", emoji: "🐢",
    text: "乌龟爷爷慢悠悠地横过长堤：「年轻人，赶路的人看不见海。」",
    choices: [
      { label: "陪爷爷慢慢走", reply: "你们一起看了很久的浪，爷爷送你一枚他珍藏的老贝壳。", give: { shell: 10 } },
      { label: "请教长寿秘诀", reply: "「多看晚霞，少生气。」爷爷笑着，壳上落满晚霞光。", give: { glow: 10 } },
    ],
    souvenir: "sv-oldshell",
  },
  crab: {
    id: "crab", who: "小螃蟹横横", emoji: "🦀",
    text: "小螃蟹横着走过来，钳子夹着一朵小花，举得高高的。",
    choices: [
      { label: "接过小花别在车篮上", reply: "横横开心地吐泡泡，泡泡里映着整片晚霞。", give: { petal: 8 } },
      { label: "和它比赛横着走", reply: "你输啦，但横横把沙滩上的贝壳都推给了你。", give: { shell: 8 } },
    ],
    souvenir: "sv-crabflower",
  },
  keeper: {
    id: "keeper", who: "灯塔守望者", emoji: "🧓",
    text: "守塔的老人提着马灯：「小姑娘，每晚骑车的人里，你的车铃最好听。」",
    choices: [
      { label: "摇一摇车铃给他听", reply: "铃声混着灯塔的光，老人眯起眼，像听见了年轻时的海。", give: { star: 5 } },
      { label: "帮他擦亮马灯", reply: "马灯亮起来，照出一小片星星似的光点。", give: { glow: 12 } },
    ],
    souvenir: "sv-lamp",
  },
  gull2: {
    id: "gull2", who: "海鸥阿白（又见面啦）", emoji: "🕊️",
    text: "阿白在灯塔顶上喊你：「从这儿看，海和天是连在一起的！」",
    choices: [
      { label: "停下来一起看", reply: "海天相接的地方，晚霞正慢慢变成星星。", give: { star: 6 } },
      { label: "朝它挥挥手继续骑", reply: "阿白一路护送，翅膀扇下星星点点的光。", give: { glow: 8, star: 2 } },
    ],
    souvenir: "sv-feather2",
  },
  grandma: {
    id: "grandma", who: "渔村的阿婆", emoji: "👵",
    text: "阿婆在门口晒鱼干，招手：「骑累了吧？进来喝碗热汤。」",
    choices: [
      { label: "喝一碗热汤", reply: "汤里有海的味道。阿婆往你车篮里塞了一把花瓣糖。", give: { petal: 10 } },
      { label: "帮阿婆收鱼干", reply: "阿婆笑得眼睛眯成线，送你一串贝壳风铃。", give: { shell: 10 } },
    ],
    souvenir: "sv-soup",
  },
  cat2: {
    id: "cat2", who: "小橘猫和它的朋友", emoji: "🐈",
    text: "小橘猫带着三只小伙伴排排坐在路边，像在给你开欢送会。",
    choices: [
      { label: "挨个摸摸头", reply: "四声呼噜叠在一起，是渔村傍晚最好听的合唱。", give: { glow: 10 } },
      { label: "分它们小鱼干", reply: "猫咪们叼来一朵朵小花，堆满了你的车篮。", give: { petal: 10 } },
    ],
    souvenir: "sv-catbell2",
  },
  fox: {
    id: "fox", who: "花树下的小狐狸", emoji: "🦊",
    text: "小狐狸坐在花雨里，尾巴尖沾着花瓣：「你也是来收集春天尾巴的吗？」",
    choices: [
      { label: "和它一起接花瓣", reply: "花瓣落满肩头，小狐狸说这叫「被春天抱了一下」。", give: { petal: 12 } },
      { label: "把光点分它一半", reply: "小狐狸把光点藏进尾巴，跑起来像拖着一条小星河。", give: { star: 6 } },
    ],
    souvenir: "sv-foxpetal",
  },
  turtle2: {
    id: "turtle2", who: "乌龟爷爷（花树下）", emoji: "🐢",
    text: "乌龟爷爷在花树下打盹，壳上落了一层花瓣，像盖了条花被子。",
    choices: [
      { label: "轻轻给他盖好花被", reply: "爷爷在梦里咂咂嘴，壳缝里滑出一颗星星。", give: { star: 7 } },
      { label: "在他旁边坐一会儿", reply: "什么都不做，看花落。原来安静也是一种收集。", give: { glow: 10, petal: 5 } },
    ],
    souvenir: "sv-oldshell2",
  },
  whale: {
    id: "whale", who: "小鲸鱼", emoji: "🐳",
    text: "桥下的海面忽然亮起来——小鲸鱼跃出水面，喷泉里全是星星。",
    choices: [
      { label: "朝它摇车铃", reply: "小鲸鱼跟着铃声游了一段，尾巴拍起一片星光。", give: { star: 10 } },
      { label: "把愿望小声告诉它", reply: "它眨眨眼沉下去，愿望被海稳稳接住了。", give: { glow: 12 } },
    ],
    souvenir: "sv-whalestar",
  },
  keeper2: {
    id: "keeper2", who: "灯塔守望者（桥头）", emoji: "🧓",
    text: "老人站在桥头望星星：「灯塔的光是给船的，星星的光是给骑车的人的。」",
    choices: [
      { label: "陪他数星星", reply: "数到一百颗的时候，有一颗轻轻落进你的车篮。", give: { star: 9 } },
      { label: "把晚霞光点送他", reply: "老人把光点挂在马灯上：「这样，夜里也有晚霞了。」", give: { shell: 8, glow: 6 } },
    ],
    souvenir: "sv-lamp2",
  },
  whale2: {
    id: "whale2", who: "小鲸鱼和鲸鱼妈妈", emoji: "🐋",
    text: "广场边的海湾里，小鲸鱼和妈妈一起跃出水面，烟花在它们头顶绽开。",
    choices: [
      { label: "把许愿瓶举向它们", reply: "鲸鱼妈妈的歌声低低传来，像在说：2027，会很好的。", give: { star: 12 } },
      { label: "和它们一起看烟花", reply: "烟花、花瓣、星星一起落下来，你什么都接住了。", give: { petal: 8, star: 6 } },
    ],
    souvenir: "sv-whalestar2",
  },
  grandma2: {
    id: "grandma2", who: "阿婆和渔村的大家", emoji: "🎉",
    text: "渔村的大家都来到广场，阿婆端着热汤：「新的一年，也要常来骑车啊。」",
    choices: [
      { label: "和大家干杯（热汤）", reply: "热气腾腾的笑声里，2027 悄悄走近了一步。", give: { glow: 14 } },
      { label: "把收集的花瓣撒向大家", reply: "花瓣雨落在每个人肩上，这是你给 2027 的见面礼。", give: { petal: 10, star: 5 } },
    ],
    souvenir: "sv-soup2",
  },
};

export interface Keepsake {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  kind: "postcard" | "souvenir" | "secret";
}

export const KEEPSAKES: Keepsake[] = [
  { id: "pc-lane", name: "明信片·林荫道", emoji: "🌳", desc: "树影和晚霞一起落在车把上。", kind: "postcard" },
  { id: "pc-seawall", name: "明信片·海边长堤", emoji: "🌊", desc: "浪花把光碎成一捧一捧。", kind: "postcard" },
  { id: "pc-lighthouse", name: "明信片·灯塔坡", emoji: "🗼", desc: "灯塔的光，一圈一圈打招呼。", kind: "postcard" },
  { id: "pc-village", name: "明信片·渔村", emoji: "🏘️", desc: "炊烟、鱼干和暖黄的灯。", kind: "postcard" },
  { id: "pc-blossom", name: "明信片·花树隧道", emoji: "🌸", desc: "花瓣落满车篮的那一段路。", kind: "postcard" },
  { id: "pc-starbridge", name: "明信片·星空桥", emoji: "🌉", desc: "桥下是海，桥上是星河。", kind: "postcard" },
  { id: "pc-2027", name: "明信片·2027广场", emoji: "🎆", desc: "路的尽头是烟花，遇见 2027。", kind: "postcard" },
  { id: "sv-feather", name: "阿白的羽毛", emoji: "🪶", desc: "带着晚霞光的一片羽毛。", kind: "souvenir" },
  { id: "sv-catbell", name: "小橘猫的铃铛", emoji: "🔔", desc: "摇一摇，有呼噜声。", kind: "souvenir" },
  { id: "sv-oldshell", name: "爷爷的老贝壳", emoji: "🐚", desc: "听得见很多年前的浪。", kind: "souvenir" },
  { id: "sv-crabflower", name: "横横的小花", emoji: "🌼", desc: "小螃蟹举得高高的那朵。", kind: "souvenir" },
  { id: "sv-lamp", name: "守塔人的马灯", emoji: "🏮", desc: "照亮过很多个傍晚。", kind: "souvenir" },
  { id: "sv-feather2", name: "海天相接的羽毛", emoji: "🪶", desc: "从灯塔顶上飘下来的。", kind: "souvenir" },
  { id: "sv-soup", name: "阿婆的热汤碗", emoji: "🍲", desc: "碗底刻着小小的鲸鱼。", kind: "souvenir" },
  { id: "sv-catbell2", name: "猫咪合唱团徽章", emoji: "🐾", desc: "四声呼噜的证明。", kind: "souvenir" },
  { id: "sv-foxpetal", name: "小狐狸的花瓣", emoji: "🌸", desc: "被春天抱过的证据。", kind: "souvenir" },
  { id: "sv-oldshell2", name: "花被子贝壳", emoji: "🐚", desc: "沾着花香的老贝壳。", kind: "souvenir" },
  { id: "sv-whalestar", name: "小鲸鱼的星星", emoji: "⭐", desc: "从喷泉里捞上来的。", kind: "souvenir" },
  { id: "sv-lamp2", name: "挂着晚霞的马灯", emoji: "🏮", desc: "夜里也有晚霞了。", kind: "souvenir" },
  { id: "sv-whalestar2", name: "鲸鱼妈妈的歌", emoji: "🎵", desc: "2027，会很好的。", kind: "souvenir" },
  { id: "sv-soup2", name: "2027 干杯碗", emoji: "🥣", desc: "和大家一起迎新年的碗。", kind: "souvenir" },
  { id: "sv-secret-lane", name: "秘密·树洞信箱", emoji: "🌳", desc: "没寄出的信，风替大家读了一遍。", kind: "secret" },
  { id: "sv-secret-seawall", name: "秘密·退潮小岛", emoji: "🏝️", desc: "只在夜里露出来的小沙洲。", kind: "secret" },
  { id: "sv-secret-lighthouse", name: "秘密·灯塔背面", emoji: "🗼", desc: "只有星星看得见你的台阶。", kind: "secret" },
  { id: "sv-secret-village", name: "秘密·渔村后巷", emoji: "🐳", desc: "墙上画满了孩子们的鲸鱼。", kind: "secret" },
  { id: "sv-secret-blossom", name: "秘密·花树秋千", emoji: "🌸", desc: "荡起来，花瓣和星星一起落。", kind: "secret" },
  { id: "sv-secret-starbridge", name: "秘密·桥下回声", emoji: "🌉", desc: "车铃的回声带回小鲸鱼的回应。", kind: "secret" },
  { id: "sv-secret-2027", name: "秘密·广场许愿树", emoji: "🎋", desc: "愿望挂在最高的那根枝上。", kind: "secret" },
];

export interface Decor {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  cost: Partial<Record<Currency, number>>;
}

export const DECORS: Decor[] = [
  { id: "basket-flower", name: "车篮小花束", emoji: "💐", desc: "车篮里永远有一束新鲜的花。", cost: { petal: 20 } },
  { id: "bell", name: "金色小铃铛", emoji: "🔔", desc: "铃声清脆，海鸥都爱听。", cost: { glow: 30 } },
  { id: "scarf", name: "晚霞色围巾", emoji: "🧣", desc: "骑起来在风里飘，像一小片晚霞。", cost: { glow: 25, petal: 15 } },
  { id: "shell-chime", name: "贝壳风铃", emoji: "🎐", desc: "挂在车把上，风一吹是海的声音。", cost: { shell: 30 } },
  { id: "star-lamp", name: "星星车灯", emoji: "🌟", desc: "天黑了也不怕，车灯是颗小星星。", cost: { star: 20 } },
  { id: "whale-plush", name: "小鲸鱼玩偶", emoji: "🐳", desc: "坐在车篮里陪你骑完全程。", cost: { shell: 20, star: 10 } },
  { id: "ribbon", name: "海蓝蝴蝶结", emoji: "🎀", desc: "系在发尾，和鲸鱼尾巴很配。", cost: { petal: 25, glow: 10 } },
  { id: "firework-flag", name: "2027 小旗", emoji: "🚩", desc: "插在车尾，迎风招展：遇见 2027！", cost: { star: 15, glow: 20 } },
];

export const MOOD_LINES = [
  "今天的晚霞，值得慢慢骑。",
  "风是甜的，海是暖的。",
  "把烦恼留在上一个路口。",
  "车铃响一声，快乐多一点。",
  "遇见 2027，也遇见更好的自己。",
  "慢慢来，路边的花都在等你。",
  "海浪在数拍子，我在数星星。",
  "傍晚的风，会把愿望吹向远方。",
];

export interface Save {
  v: number;
  rev: number;
  cur: Record<Currency, number>;
  unlocked: number; // 已解锁到第几段（下标，含）
  completed: string[];
  keepsakes: string[];
  decorOwned: string[];
  decorOn: string[];
  wish: string;
  rides: number;
  totalMeters: number;
  dailyDate: string;
  dailyDone: boolean;
  mood: string;
  seenAnnounce: string;
  metFriends: string[];
}

export function newSave(): Save {
  return {
    v: 1, rev: 0,
    cur: { glow: 0, shell: 0, petal: 0, star: 0 },
    unlocked: 0, completed: [], keepsakes: [],
    decorOwned: [], decorOn: [], wish: "",
    rides: 0, totalMeters: 0,
    dailyDate: "", dailyDone: false, mood: "",
    seenAnnounce: "", metFriends: [],
  };
}

const num = (x: unknown): number =>
  typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.floor(x)) : 0;
const strArr = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : [];

/** 存档解析/清洗：不设货币上限（防老上限砍数），未知字段忽略。 */
export function parseSave(raw: string | null): Save {
  const base = newSave();
  if (!raw) return base;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (o.reset) return { ...base, rev: num(o.rev) };
    const cur = (o.cur ?? {}) as Record<string, unknown>;
    return {
      v: 1,
      rev: num(o.rev),
      cur: {
        glow: num(cur.glow), shell: num(cur.shell),
        petal: num(cur.petal), star: num(cur.star),
      },
      unlocked: Math.min(CHAPTERS.length - 1, num(o.unlocked)),
      completed: strArr(o.completed),
      keepsakes: strArr(o.keepsakes),
      decorOwned: strArr(o.decorOwned),
      decorOn: strArr(o.decorOn),
      wish: typeof o.wish === "string" ? o.wish.slice(0, 200) : "",
      rides: num(o.rides),
      totalMeters: num(o.totalMeters),
      dailyDate: typeof o.dailyDate === "string" ? o.dailyDate : "",
      dailyDone: o.dailyDone === true,
      mood: typeof o.mood === "string" ? o.mood.slice(0, 60) : "",
      seenAnnounce: typeof o.seenAnnounce === "string" ? o.seenAnnounce : "",
      metFriends: strArr(o.metFriends),
    };
  } catch {
    return base;
  }
}

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}