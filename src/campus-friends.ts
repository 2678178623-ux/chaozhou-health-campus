import * as T from 'three';
import type { CombatEvent } from './combat-types';
import { createMascot, type MascotId } from './mascot';
import { walkPlaces } from './walk-places';
import { campusCollisionWorld } from './campus-colliders';

/** 校园好友社交：与参考视频同款的「名人卡 + 5 颗好感红心 + 送份礼物」互动。 */
export const friendGifts = [
  { id: 'chips', name: '原味薯片' },
  { id: 'cookies', name: '草莓饼干' },
  { id: 'notes', name: '潮卫手记' },
] as const;

/** 玩家走到好友身边多近会出现「交谈」提示。 */
export const FRIEND_RADIUS = 3.8;
/** 好友回头看向玩家的距离。 */
const NOTICE_RADIUS = 11;
const STORAGE_KEY = 'chaozhou-campus-friends-v1';

export type FriendDef = {
  id: string;
  name: string;
  club: string;
  /** 驻扎在哪个校园地点旁（对应 walk-places 的 id）；坐标为到达点 + offset。 */
  placeId: string;
  mascot: MascotId;
  offset: [number, number];
  heading: number;
  /** 初始好感（1–5）。 */
  aff: number;
  /** 最喜欢的礼物下标（送对了 +2 心，其余 +1 心）。 */
  prefer: number;
  lines: string[];
  gifts: [string, string, string];
  friend: string;
};

/** 九位社团好友：每人一句开场、一组轮换台词、三种礼物回应和一句「好朋友」专属台词。 */
export const friendDefs: FriendDef[] = [
  {
    id: 'wang', name: '王凯山', club: '摄影社', placeId: 'main-gate', mascot: 'jiaozi', offset: [-4.8, 2.6], heading: 0.5, aff: 3, prefer: 0,
    lines: ['又见面啦，{me}！今天准备去哪儿逛？', '牌楼校门这一带逆光最好看，金漆字会发亮。', '等我攒够照片，想把整个校园拍成一组四季。', '沿着中轴往前走就是图书馆，风从湖面吹过来特别舒服。'],
    gifts: ['谢谢！咔嚓一声，好脆。你也来一片吧。', '草莓饼干！包装都这么好看，我得先拍一张。', '《潮卫手记》！里面还有牌楼的照片，太珍贵了。'],
    friend: '相机里存了好多你的照片，改天洗出来送你！',
  },
  {
    id: 'lv', name: '吕鹏昆', club: '读书会', placeId: 'library', mascot: 'jiaozi', offset: [-4.6, 3.4], heading: 0.9, aff: 2, prefer: 2,
    lines: ['又见面啦，{me}！今天准备去哪儿逛？', '我刚在图书馆前的台阶上读完一章《潮卫记》，风一吹，字都活了。', '读书会每周五在图书馆门口摆摊，你来吗？', '借出去的书总会自己走回来，你信不信？'],
    gifts: ['薯片？咔嚓咔嚓……读书的时候确实需要一点脆响。', '草莓饼干配热茶正好，我给你留了一块。', '《潮卫手记》？让我先翻翻有没有写湖心亭的那一页。谢谢！'],
    friend: '下次读书会，我把靠窗的位置留给你。',
  },
  {
    id: 'yu', name: '余思远', club: '羽毛球社', placeId: 'badminton-court', mascot: 'doubao', offset: [4.6, 3.2], heading: -0.9, aff: 2, prefer: 0,
    lines: ['嘿，{me}！要不要来打一局？', '我每天放学都在羽毛球场练高远球，风大也拦不住。', '球拍线又松了，等比赛打完就去重拉。', '看我这球——啪！压线。'],
    gifts: ['薯片！打完球最需要补充能量，谢啦。', '草莓饼干太可爱了，我都舍不得拆。', '《潮卫手记》？正好，我想看看老球场的照片。'],
    friend: '下次上场，我让你先发球！',
  },
  {
    id: 'zhou', name: '周予安', club: '篮球社', placeId: 'courts', mascot: 'xiaodaidai', offset: [4.2, 3.8], heading: -0.7, aff: 2, prefer: 0,
    lines: ['嘿，{me}！要不要来投两个？', '我每天放学都在室外球场练三分，风大也拦不住。', '球鞋又磨平了，等比赛打完就换一双。', '看我这球——唰！空心入网。'],
    gifts: ['薯片！打完球最需要补充能量，谢啦。', '草莓饼干太可爱了，我都舍不得拆。', '《潮卫手记》？正好，我想看看老球场的照片。'],
    friend: '以后球场上见到你，我可要传球给你！',
  },
  {
    id: 'man', name: '林小满', club: '美术社', placeId: 'stadium', mascot: 'doubao', offset: [4.8, 2.8], heading: -1.1, aff: 2, prefer: 2,
    lines: ['早呀，{me}！我在画足球场的光影。', '看台的线条到了下午会排成一条金线，特别好看。', '美术社在体育馆走廊有个小画架，路过可以来看看。', '今天只画了三笔，但风帮我改了第四笔。'],
    gifts: ['薯片袋的颜色好亮，我要把它画进静物里！', '草莓饼干……粉粉的，像刚调出来的颜料。谢谢！', '《潮卫手记》的封面排版真讲究，借我临摹一下。'],
    friend: '给你画了张小像，就夹在《潮卫手记》里啦。',
  },
  {
    id: 'chen', name: '陈知夏', club: '音乐社', placeId: 'canteen-1', mascot: 'xiaodaidai', offset: [-5.4, 3.0], heading: 1.0, aff: 2, prefer: 1,
    lines: ['听见了吗，{me}？饭堂门口刚才有回声。', '我把校歌改成了吉他版，社团展演想弹给大家听。', '练琴的地方就在第一饭堂旁边的长廊，那里拢音。', '写歌就像逛校园，走着走着就有旋律了。'],
    gifts: ['薯片成了我的节拍器，咔嚓、咔嚓、咔嚓。', '草莓饼干甜甜的，让我想起副歌那一段。', '《潮卫手记》里夹着一枚旧书签，正好当我的吉他拨片。'],
    friend: '展演那天，第一排给你留座！',
  },
  {
    id: 'cai', name: '蔡思远', club: '电竞社', placeId: 'dorm-4', mascot: 'naiwa', offset: [4.8, 4.2], heading: -0.6, aff: 2, prefer: 0,
    lines: ['{me}！来一局不？我们社团就在实训楼三楼。', '别看我总在宿舍楼下遛弯，手速可没落下。', '电竞社新配了六台机子，键盘声特别好听。', '赢了不骄傲，输了不甩锅，这是我们社规。'],
    gifts: ['薯片！开黑必备，我先替队友谢过。', '草莓饼干？这配色让我想起我的粉色键盘。', '《潮卫手记》里居然有校史，看完我要去竞技场试试！'],
    friend: '下回开黑，我喊你一起上分！',
  },
  {
    id: 'xu', name: '许知夏', club: '天文社', placeId: 'gate', mascot: 'doubao', offset: [4.4, 3.2], heading: 0.7, aff: 2, prefer: 1,
    lines: ['嘘，{me}，别把云吵散了，今晚我要看木星。', '校名石这边视野最开阔，是我们天文社的秘密机位。', '每到这个时节，校门上空的启明星就特别亮。', '如果你也喜欢看星星，天文社随时欢迎你。'],
    gifts: ['薯片这种星空形状的零食，最适合夜观时吃。', '草莓饼干！边看星星边吃，甜到心里。', '《潮卫手记》？我把它当成我的观星日志。'],
    friend: '今晚的星图，我讲给你听一整个小时！',
  },
  {
    id: 'zhou2', name: '周师傅', club: '门卫室', placeId: 'teaching', mascot: 'xiaodaidai', offset: [4.6, 4.4], heading: 0.3, aff: 3, prefer: 1,
    lines: ['同学早，进校门记得刷卡，雨天路滑慢点走。', '我在这片校园守了十八年，每年新生来都这么热闹。', '晚上六点半关校门，别在操场上玩太晚喽。', '你们这届孩子有礼貌，我瞧着就高兴。'],
    gifts: ['哎哟，还给我带薯片，你们自己留着吃！', '草莓饼干给我孙女留着，她准喜欢。', '《潮卫手记》？好，好，我把学校的故事也写进去。'],
    friend: '以后路过教学楼，跟我打个招呼就行！',
  },
];

type SavedFriend = { a?: number; t?: boolean };
type SavedState = Record<string, SavedFriend>;

function loadState(): SavedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) as unknown : null;
    return parsed && typeof parsed === 'object' ? parsed as SavedState : {};
  } catch { return {}; }
}
function saveState(state: SavedState) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* 隐私模式下不保存 */ }
}

/** 界面层使用的只读好友状态。 */
export type FriendView = {
  id: string; name: string; club: string; place: string; placeName: string;
  aff: number; isFriend: boolean; talked: boolean;
  /** 打开面板时的开场白（未成为好朋友时为第一句轮换台词）。 */
  greeting: string;
};
export type FriendNear = FriendView & { distance: number };
export type FriendChatResult = { line: string; aff: number; leveled: boolean; becameFriend: boolean; isFriend: boolean; first: boolean };
export type FriendGiftResult =
  | { ok: false; reason: 'friend' }
  | { ok: true; line: string; love: boolean; aff: number; becameFriend: boolean; isFriend: boolean; gift: string };

export type FriendCombatResult = {
  id: string;
  name: string;
  downed: boolean;
  hits: number;
  source: 'punch' | 'rocket' | 'gatling';
  distance?: number;
  hp: number;
  maxHp: number;
  damage: number;
  /** 仅当这一击把对方打倒时为 true。 */
  knockedDown: boolean;
  x: number;
  z: number;
};

function fill(text: string) { return text.replace(/\{me\}/g, '同学'); }
function placeName(id: string) { return walkPlaces.find(p => p.id === id)?.name ?? '校园'; }

export function createCampusFriends(ground: (x: number, z: number) => number, reduced: boolean) {
  const group = new T.Group();
  group.name = 'campus-friends';
  group.visible = false;
  const saved = loadState();
  type Entry = {
    def: FriendDef; model: ReturnType<typeof createMascot>; root: T.Group; arm: T.Group; head: T.Group; armRest: number;
    x: number; z: number; baseY: number; home: number; phase: number;
    cheer: number; aff: number; talked: boolean; lineIdx: number;
    combatHits: number; downedFor: number; knockbackX: number; knockbackZ: number;
    fallX: number; fallZ: number; hitFlash: number;
  };
  const entries: Entry[] = friendDefs.map((def, index) => {
    const spot = walkPlaces.find(p => p.id === def.placeId);
    const x = (spot?.start[0] ?? 0) + def.offset[0];
    const z = (spot?.start[2] ?? 0) + def.offset[1];
    const model = createMascot(def.mascot, `${def.id}-friend-model`);
    const root = new T.Group();
    root.name = `friend-${def.id}`;
    model.group.scale.setScalar(1.04 + (index % 3) * 0.06);
    model.group.position.y = .18;
    root.add(model.group);
    const arm = model.group.getObjectByName('right-arm') as T.Group;
    const head = model.group.getObjectByName('head') as T.Group;
    // Imported GLB arms rest tilted in an A-pose; gestures are offsets from that rest angle.
    const armRest = (arm.userData.restZ as number | undefined) ?? 0;
    const baseY = ground(x, z);
    root.position.set(x, baseY, z);
    root.rotation.y = def.heading;
    group.add(root);
    const record = saved[def.id];
    return {
      def, model, root, arm, head, armRest, x, z, baseY, home: def.heading, phase: index * .41, cheer: 0,
      aff: Math.min(5, Math.max(1, Math.round(record?.a ?? def.aff))),
      talked: !!record?.t, lineIdx: 0,
      combatHits: 0, downedFor: 0, knockbackX: 0, knockbackZ: 0, fallX: 0, fallZ: 0, hitFlash: 0,
    };
  });

  function persist() {
    const state: SavedState = {};
    for (const e of entries) state[e.def.id] = { a: e.aff, t: e.talked };
    saveState(state);
  }
  function view(e: Entry): FriendView {
    return { id: e.def.id, name: e.def.name, club: e.def.club, place: e.def.placeId, placeName: placeName(e.def.placeId), aff: e.aff, isFriend: e.aff >= 5, talked: e.talked,
      greeting: fill(e.aff >= 5 ? e.def.friend : e.def.lines[0]) };
  }
  function find(id: string) { return entries.find(e => e.def.id === id) ?? null; }
  function list(): FriendView[] { return entries.map(view); }
  function get(id: string): FriendView | null { const e = find(id); return e ? view(e) : null; }

  function animateCombat(e: Entry, dt: number) {
    if (e.downedFor > 0) {
      e.downedFor = Math.max(0, e.downedFor - dt);
      e.root.position.x += e.knockbackX * dt;
      e.root.position.z += e.knockbackZ * dt;
      const fixed = campusCollisionWorld().resolveCircle(e.root.position.x, e.root.position.z, .42, undefined, 2);
      e.root.position.x = fixed.x; e.root.position.z = fixed.z;
      const drag = Math.exp(-dt * 3.8);
      e.knockbackX *= drag;
      e.knockbackZ *= drag;
      e.root.position.y = ground(e.root.position.x, e.root.position.z) + .56;
      e.root.rotation.x = T.MathUtils.damp(e.root.rotation.x, e.fallX, 14, dt);
      e.root.rotation.z = T.MathUtils.damp(e.root.rotation.z, e.fallZ, 14, dt);
      e.arm.rotation.set(-.2, 0, e.armRest + (e.fallZ < 0 ? -.45 : .45));
      e.model.group.position.y = .04;
      if (e.downedFor === 0) {
        e.combatHits = 0;
        e.root.position.y = ground(e.root.position.x, e.root.position.z);
        e.root.rotation.x = e.root.rotation.z = 0;
        e.root.rotation.y = e.home;
        e.arm.rotation.set(0, 0, e.armRest);
        e.model.group.position.y = .18;
      }
      return true;
    }
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.root.position.x += e.knockbackX * dt;
    e.root.position.z += e.knockbackZ * dt;
    const fixed = campusCollisionWorld().resolveCircle(e.root.position.x, e.root.position.z, .42, undefined, 2);
    e.root.position.x = fixed.x; e.root.position.z = fixed.z;
    const drag = Math.exp(-dt * 7);
    e.knockbackX *= drag;
    e.knockbackZ *= drag;
    if (Math.abs(e.knockbackX) + Math.abs(e.knockbackZ) > .04) {
      e.root.position.y = ground(e.root.position.x, e.root.position.z);
      return true;
    }
    return false;
  }

  const combatEvents: CombatEvent[] = [];
  function recordCombat(e: Entry, result: FriendCombatResult): FriendCombatResult {
    combatEvents.push({
      id: result.id, name: result.name, role: 'friend', roleLabel: e.def.club,
      source: result.source === 'punch' ? 'fist' : result.source,
      damage: result.damage, hp: result.hp, maxHp: result.maxHp,
      downed: result.downed, knockedDown: result.knockedDown, x: result.x, z: result.z,
      ...(result.distance === undefined ? {} : { distance: result.distance }),
    });
    if (combatEvents.length > 24) combatEvents.shift();
    return result;
  }

  function applyCombatHit(e: Entry, source: FriendCombatResult['source'], impulse: T.Vector3): FriendCombatResult {
    if (e.downedFor > 0) {
      e.knockbackX += impulse.x * .45;
      e.knockbackZ += impulse.z * .45;
      e.downedFor = Math.max(e.downedFor, 1.1);
      return { id: e.def.id, name: e.def.name, downed: true, hits: e.combatHits, source,
        hp: 0, maxHp: 3, damage: 0, knockedDown: false, x: e.root.position.x, z: e.root.position.z };
    }
    const damage = source === 'rocket' ? 3 : 1;
    e.combatHits += damage;
    e.cheer = 0;
    e.hitFlash = .24;
    e.knockbackX += impulse.x;
    e.knockbackZ += impulse.z;
    const downed = e.combatHits >= 3;
    if (downed) {
      e.downedFor = 3.2;
      e.fallX = impulse.z >= 0 ? 1.34 : -1.34;
      e.fallZ = impulse.x >= 0 ? -.24 : .24;
      e.knockbackX += impulse.x * .8;
      e.knockbackZ += impulse.z * .8;
      e.root.position.y = ground(e.root.position.x, e.root.position.z) + .56;
    }
    return { id: e.def.id, name: e.def.name, downed, hits: e.combatHits, source,
      hp: Math.max(0, 3 - e.combatHits), maxHp: 3, damage, knockedDown: downed,
      x: e.root.position.x, z: e.root.position.z };
  }

  function raycastWeapon(origin: T.Vector3, direction: T.Vector3, maxDistance: number) {
    if (!group.visible) return null;
    const ray = new T.Raycaster(origin, direction.clone().normalize(), 0, maxDistance);
    const candidates = entries.filter(e => e.root.visible && e.downedFor <= 0).map(e => e.root);
    if (!candidates.length) return null;
    const hit = ray.intersectObjects(candidates, true)[0];
    if (!hit) return null;
    let root: T.Object3D | null = hit.object;
    while (root && !entries.some(e => e.root === root)) root = root.parent;
    const entry = root ? entries.find(e => e.root === root) : undefined;
    return entry ? { entry, distance: hit.distance } : null;
  }

  /** 只探测武器射线是否命中好友，不触发受击，用于与人群目标比较远近。 */
  function weaponHitDistance(origin: T.Vector3, direction: T.Vector3, maxDistance = 160): number | null {
    return raycastWeapon(origin, direction, maxDistance)?.distance ?? null;
  }

  /** A direct ray hit staggers the nearest friend; rocket impacts knock them down immediately. */
  function hitByWeapon(origin: T.Vector3, direction: T.Vector3, weapon: 'rocket' | 'gatling', maxDistance = 160): FriendCombatResult | null {
    const found = raycastWeapon(origin, direction, maxDistance);
    if (!found) return null;
    const impulse = direction.clone().normalize().multiplyScalar(weapon === 'rocket' ? 7.6 : 2.4);
    return recordCombat(found.entry, { ...applyCombatHit(found.entry, weapon, impulse), distance: found.distance });
  }

  function findPunchTarget(playerX: number, playerZ: number, heading: number) {
    if (!group.visible) return null;
    const forwardX = Math.sin(heading), forwardZ = Math.cos(heading);
    let nearest: Entry | null = null;
    let nearestDistance = Infinity;
    for (const e of entries) {
      if (!e.root.visible || e.downedFor > 0) continue;
      const dx = e.root.position.x - playerX, dz = e.root.position.z - playerZ;
      const distance = Math.hypot(dx, dz);
      const forward = dx * forwardX + dz * forwardZ;
      const side = Math.abs(dx * forwardZ - dz * forwardX);
      if (distance <= 2.7 && forward > -.15 && side < .92 && distance < nearestDistance) {
        nearest = e;
        nearestDistance = distance;
      }
    }
    return nearest ? { entry: nearest, distance: nearestDistance } : null;
  }

  /** 只探测拳头范围内最近的好友，不触发受击。 */
  function punchDistance(playerX: number, playerZ: number, heading: number): number | null {
    return findPunchTarget(playerX, playerZ, heading)?.distance ?? null;
  }

  /** Punches the nearest classmate within arm's reach and in front of the player. */
  function punch(playerX: number, playerZ: number, heading: number): FriendCombatResult | null {
    const found = findPunchTarget(playerX, playerZ, heading);
    if (!found) return null;
    const forwardX = Math.sin(heading), forwardZ = Math.cos(heading);
    const impulse = new T.Vector3(forwardX, 0, forwardZ).multiplyScalar(1.15);
    return recordCombat(found.entry, applyCombatHit(found.entry, 'punch', impulse));
  }

  /** 每帧更新：待机呼吸、回头看向玩家、被送礼后挥手蹦跳；返回身边最近的可交谈好友。 */
  function update(time: number, dt: number, feet: T.Vector3 | null): FriendNear | null {
    if (!feet) {
      group.visible = false;
      for (const e of entries) {
        animateCombat(e, dt);
        if (e.cheer !== 0) { e.cheer = 0; e.arm.rotation.set(0, 0, e.armRest); e.root.rotation.z = 0; e.root.position.y = e.baseY; }
        if (!reduced) e.model.animate(0, false);
      }
      return null;
    }
    group.visible = true;
    let near: FriendNear | null = null;
    for (const e of entries) {
      const knocked = animateCombat(e, dt);
      const dx = feet.x - e.root.position.x, dz = feet.z - e.root.position.z, d = Math.hypot(dx, dz);
      if (d > 120) continue;
      const target = d < NOTICE_RADIUS ? Math.atan2(dx, dz) : e.home;
      const diff = Math.atan2(Math.sin(target - e.root.rotation.y), Math.cos(target - e.root.rotation.y));
      if (!knocked) e.root.rotation.y += reduced ? diff : diff * (1 - Math.exp(-(d < NOTICE_RADIUS ? 6 : 2) * dt));
      e.model.animate(reduced || knocked ? 0 : time + e.phase, false);
      if (!knocked) e.model.group.position.y = .18 + (reduced || d > 70 ? 0 : Math.sin(time * 1.7 + e.phase) * .012);
      e.head.rotation.x = reduced || d > 8 || knocked ? 0 : Math.sin(time * 2.1 + e.phase) * .045;
      if (e.cheer > 0 && !knocked) {
        e.cheer = Math.max(0, e.cheer - dt);
        const wave = reduced ? 1 : Math.min(1, e.cheer / .3);
        const wobble = reduced ? 0 : Math.sin(time * 11);
        e.arm.rotation.x = -.2 * wave;
        e.arm.rotation.z = e.armRest - .92 * wave * (.8 + .2 * wobble);
        e.root.position.y = e.baseY + (reduced ? 0 : Math.abs(Math.sin((1.5 - e.cheer) * 6.5)) * .09 * wave);
        e.root.rotation.z = reduced ? 0 : Math.sin(time * 9 + e.phase) * .035 * wave;
        if (e.cheer === 0) { e.arm.rotation.set(0, 0, e.armRest); e.root.rotation.z = 0; e.root.position.y = e.baseY; }
      }
      if (d <= FRIEND_RADIUS && (!near || d < near.distance)) near = { ...view(e), distance: d };
    }
    return near;
  }

  /** 聊一聊：首次聊天好感 +1；成为好朋友后轮流说专属台词。 */
  function chat(id: string): FriendChatResult | null {
    const e = find(id);
    if (!e) return null;
    e.lineIdx++;
    const def = e.def;
    const before = e.aff;
    if (e.aff >= 5) {
      const line = e.lineIdx % 2 === 0 ? def.friend : def.lines[e.lineIdx % def.lines.length];
      e.cheer = Math.max(e.cheer, .7);
      return { line: fill(line), aff: e.aff, leveled: false, becameFriend: false, isFriend: true, first: false };
    }
    const first = !e.talked;
    e.talked = true;
    const line = fill(def.lines[e.lineIdx % def.lines.length]);
    if (first) e.aff = Math.min(5, e.aff + 1);
    e.cheer = Math.max(e.cheer, .8);
    if (e.aff !== before) persist();
    return { line, aff: e.aff, leveled: e.aff > before, becameFriend: before < 5 && e.aff >= 5, isFriend: e.aff >= 5, first };
  }

  /** 送一份礼物：喜欢的礼物 +2 心，其余 +1 心；好感满 5 后不再收礼。 */
  function give(id: string, giftIndex: number): FriendGiftResult | null {
    const e = find(id);
    if (!e || giftIndex < 0 || giftIndex >= friendGifts.length) return null;
    if (e.aff >= 5) return { ok: false, reason: 'friend' };
    const def = e.def;
    const gift = friendGifts[giftIndex];
    const love = def.prefer === giftIndex;
    const before = e.aff;
    e.aff = Math.min(5, e.aff + (love ? 2 : 1));
    e.talked = true;
    e.cheer = 1.5;
    persist();
    return { ok: true, line: fill(def.gifts[giftIndex]), love, aff: e.aff, becameFriend: before < 5 && e.aff >= 5, isFriend: e.aff >= 5, gift: gift.name };
  }

  function picked(ray: T.Raycaster) { return group.visible && ray.intersectObject(group, true).length > 0; }
  /** 挑战期间临时隐藏某个好友（如宿舍加特林扫射时让出外卖架旁的站位）。 */
  function setHidden(id: string, hidden: boolean) { const e = find(id); if (e) e.root.visible = !hidden; }
  function reset() { combatEvents.length = 0; for (const e of entries) { e.cheer = 0; e.combatHits = 0; e.downedFor = 0; e.knockbackX = e.knockbackZ = 0; e.fallX = e.fallZ = 0; e.hitFlash = 0; e.arm.rotation.set(0, 0, e.armRest); e.root.position.set(e.x, e.baseY, e.z); e.root.rotation.set(0, e.home, 0); e.model.group.position.y = .18; } }

  return {
    group, update, chat, give, get, list, picked, setHidden, reset, hitByWeapon, punch,
    weaponHitDistance, punchDistance,
    /** 取出自上次清空以来的好友受击事件，供 HUD 与好友 / 人群统一反馈。 */
    drainEvents() { return combatEvents.splice(0, combatEvents.length); },
    /** 附近好友站位，供测试与地图标注使用。 */
    spots: () => entries.map(e => ({ id: e.def.id, name: e.def.name, x: e.x, z: e.z })),
    dispose() { for (const e of entries) e.model.dispose(); group.clear(); },
  };
}

export type CampusFriends = ReturnType<typeof createCampusFriends>;
