import type { CampusBuilding, Category, CameraPose } from './types';

export const categories: { id: Category; name: string; color: string }[] = [
  { id: 'landmark', name: '校园地标', color: '#2c766f' },
  { id: 'academic', name: '教学实训', color: '#6380a4' },
  { id: 'living', name: '生活服务', color: '#bd8e56' },
  { id: 'sports', name: '体育运动', color: '#7f985f' },
];

// Positions describe an outdoor interpretation of the supplied photographs.
// X runs across campus, Z increases toward the entrance, and Y points upward.
// Dimensions and floor counts are visual estimates; see docs/reference-sources.md.
export const buildings: CampusBuilding[] = [
  {
    id: 'gate', planNumber: 30, name: '校门', aliases: ['校名石校门', '校门与校名石', '门口迎新', '学长学姐'], shortName: '校门', category: 'landmark', kind: 'gate',
    position: [-290, 0, 320], width: 95, depth: 24, floors: 1, accent: '#b98f69',
    description: '以黄褐色校名石、门卫房和入口闸机组成的校园入口，后方可见培训中心。',
    image: '/media/gate-aerial.webp', photoCaption: '西侧入口实景航拍 · 校名石与闸机；用于入口外观参考，未核实为总平图30号校门', featured: true,
  },
  {
    id: 'main-gate', name: '牌楼校门', shortName: '牌楼大门', aliases: ['新校门','校门碑','大校门','门口迎新','学长学姐'],category: 'landmark',kind: 'gate',
    position: [341,0,-125],width:78,depth:26,floors:1,rotation:Math.PI/2,
    description: '沿图书馆桥头轴线通向校外的牌楼入口，四根方形门柱承托校名横梁，两侧设门卫房，门前道路向左右延伸。',
    image:'/media/main-gate-real.webp',photoCaption:'用户补充视频二画面 · 牌楼式大门、校名横梁与两侧门卫房',featured:true,
  },
  {
    id: 'library', planNumber: 9, name: '图书馆', shortName: '图书馆', category: 'landmark', kind: 'library',
    position: [95, 0, -125], width: 126, depth: 82, floors: 5, rotation: -Math.PI / 2, accent: '#ac997a',
    aliases: ['学术交流中心', '屋顶花园', '图书馆中庭', '自习区', '书吧'],
    description: '图书馆的弧形柱廊与玻璃门厅面向跨渠桥和升旗台，绕到另一面是学术交流中心和扇形屋顶花园。正门穿过玻璃门厅可步入一层：入口通道有红绿防撞条与闸机，两层通高的中庭里设总服务台、大屏、电梯、自助借还书机与期刊架，北侧是深灰裸顶的安静自习区，南侧是木格书架墙围合的休闲阅览区与书吧，内设卫生间。开放时间周二至周日 8:30—21:30、周一闭馆；入馆请保持安静、手机静音，不占座，食品饮料（瓶装水除外）与危险品勿带入。',
    image: '/media/library-forecourt-real.webp', photoCaption: '用户补充视频一画面 · 图书馆圆弧、跨渠桥与三杆升旗台', featured: true,
  },
  {
    id: 'teaching', planNumber: 1, name: '教学楼', aliases: ['教学楼组团', '教学楼教室', '教室', 'P1 小教室', 'P3 中阶梯教室', 'P4 大阶梯教室'], shortName: '教学楼', category: 'academic', kind: 'courtyard',
    position: [-105, 0, -140], width: 115, depth: 64, floors: 5, accent: '#bda45f',
    description: '浅色楼体围绕内院展开，外廊、连廊与外挂楼梯串联教学空间。一层设有可步入的教室场景：西翼 P1 小教室（6 排 × 7 列单人课桌、墨绿窗帘与推拉绿板）、P3 中阶梯教室（六排阶梯长桌、中央过道、整墙墨绿窗帘与后区不锈钢护栏）、东翼 P4 大阶梯教室（十三排扇形弧排、双投影幕夹绿板），由一层大厅与中庭两侧门厅串联。',
    image: '/media/teaching.webp', photoCaption: '教学楼实景 · 浅色外廊与组团庭院', featured: true,
  },
  ...([
    [-20, -60], [20, 40], [60, 140], [240, 34], [240, -68], [240, -182],
  ] as const).map(([x, z], index): CampusBuilding => ({
    id: `training-${index + 1}`, planNumber: index + 2, name: `实训楼${'①②③④⑤⑥'[index]}`, shortName: `实训${'①②③④⑤⑥'[index]}`,
    category: 'academic', kind: 'courtyard', position: [x, 0, z], width: 72, depth: 68,
    floors: 5, accent: '#9ca4a5',
    description: index === 4
      ? '补充航拍中可见“实训楼⑤”标识、浅色横向窗带与深灰色底层；组团位置和尺度仍按校园布局作视觉估计。'
      : '米白色体量与连续水平窗带构成实训区的立面语言，组团之间保留步行与绿化空间。',
    image: `/media/training-${index + 1}-aerial.webp`,
    photoCaption: index === 0 || index === 4
      ? `实训楼${'①②③④⑤⑥'[index]}实景航拍 · 画面可读楼号`
      : `实训区航拍 · 依据总平图对应${'①②③④⑤⑥'[index]}号楼`,
    featured: index === 0,
  })),
  {
    id: 'admin', planNumber: 8, name: '行政后勤楼', shortName: '行政后勤楼', aliases: ['行政楼'], category: 'academic', kind: 'courtyard',
    position: [240, 0, -273], width: 72, depth: 68, floors: 5, accent: '#9ca4a5',
    description: '总平图标注为行政后勤楼，航拍立面可见“行政楼”标识，与第二食堂相邻。',
    image: '/media/admin-aerial.webp', photoCaption: '行政后勤楼航拍 · 立面可读“行政楼”标识',
  },
  ...([-280, -350, -420] as const).flatMap((z, row) =>
    ([-110, -30, 50] as const).map((x, column): CampusBuilding => {
      const number = column * 3 + row + 1;
      return {
        id: `dorm-${number}`, planNumber: number + 10, name: `学生宿舍${'①②③④⑤⑥⑦⑧⑨'[number - 1]}`, shortName: `宿舍${'①②③④⑤⑥⑦⑧⑨'[number - 1]}`,
        category: 'living', kind: 'slab', position: [x, 0, z], width: 60, depth: 30,
        floors: 6, rotation: Math.PI / 2, accent: '#c99e68',
        description: number === 4
          ? '照片可见“学生宿舍④”标识，浅色外廊与橙黄色竖向体块构成宿舍立面。'
          : '宿舍组团采用平行排列的条形楼体，浅色外墙与暖色端部形成连续的生活区。',
        image: number === 4 ? '/media/dormitory.webp' : '/media/living-aerial.webp',
        photoCaption: number === 4 ? '学生宿舍④实景 · 画面可读楼号' : '学生生活区组团航拍 · 编号对照总平图',
        featured: number === 4,
      };
    }),
  ),
  {
    id: 'dorm-10', planNumber: 20, name: '学生宿舍⑩', shortName: '宿舍⑩', category: 'living', kind: 'slab',
    position: [130, 0, -350], width: 60, depth: 30, floors: 6, rotation: Math.PI / 2,
    accent: '#c99e68', description: '位于宿舍组团东侧的生活建筑，编号与总平图中的学生宿舍⑩对应。',
    image: '/media/living-aerial.webp', photoCaption: '学生生活区组团航拍 · 编号对照总平图',
  },
  {
    id: 'staff-dorm', planNumber: 21, name: '教师宿舍', shortName: '教师宿舍', category: 'living', kind: 'slab',
    position: [130, 0, -430], width: 54, depth: 30, floors: 6, rotation: Math.PI / 2,
    accent: '#bb9770', description: '总平图标注于生活区北侧，与学生宿舍⑩相邻。',
    image: '/media/living-aerial.webp', photoCaption: '生活区整体航拍 · 教师宿舍位置对照总平图',
  },
  {
    aliases: ['第一饭堂', '一饭', '饭堂1', '自动售卖机', '自助售货机', '买东西'],
    id: 'canteen-1', planNumber: 10, name: '第一食堂', shortName: '食堂 1', category: 'living', kind: 'canteen',
    position: [10, 0, -200], width: 60, depth: 34, floors: 3, accent: '#c3ac86',
    description: '位于图书馆靠学生宿舍的一侧，临近生活区道路，周边留有步行空间。',
    image: '/media/canteen-1-aerial.webp', photoCaption: '第一食堂区域参考航拍 · 模型位置按用户最新说明调整至图书馆靠宿舍一侧',
  },
  {
    aliases: ['第二饭堂', '二饭', '饭堂2'],
    id: 'canteen-2', planNumber: 22, name: '第二食堂', shortName: '食堂 2', category: 'living', kind: 'canteen',
    position: [240, 0, -354], width: 72, depth: 50, floors: 3, accent: '#c3ac86',
    description: '位于东侧组团北端，航拍可读“第二食堂”标识，与行政后勤楼相邻。',
    image: '/media/canteen-2-aerial.webp', photoCaption: '第二食堂实景航拍 · 画面可读建筑名称',
  },
  {
    id: 'gym', planNumber: 28, name: '体育馆', shortName: '体育馆', category: 'sports', kind: 'hall',
    position: [-350, 0, 235], width: 100, depth: 75, floors: 2, accent: '#9aa7a1',
    description: '入口附近的体育建筑，与田径场、足球场看台共同构成校园体育区域。',
    image: '/media/gym-aerial.webp', photoCaption: '体育馆实景航拍 · 与田径运动场相邻',
  },
  {
    id: 'training-center', planNumber: 29, name: '培训中心', shortName: '培训中心', category: 'academic', kind: 'slab',
    position: [-210, 0, 255], width: 110, depth: 80, floors: 5, accent: '#a8a99f',
    description: '从校名石向里望，培训中心在右侧。玻璃幕墙和竖向遮阳板沿两翼展开，楼顶设红色校名，低层附楼朝向景观山。',
    image: '/media/training-center-real.webp', photoCaption: '培训中心实景 · 校门照片中的可读建筑标识',
  },
  {
    id: 'stadium', planNumber: 27, name: '足球场看台', shortName: '运动场·看台', aliases: ['田径运动场', '运动场', '体育场'], category: 'sports', kind: 'stadium',
    position: [-325, 0, 50], width: 130, depth: 220, floors: 0, accent: '#b96355',
    description: '总平图27号为足球场看台。本体育区域同时展示红色田径跑道、绿色足球场及看台后方带泳道的露天泳池。',
    image: '/media/grandstand-aerial.webp', photoCaption: '足球场看台实景航拍 · 浅灰顶棚与分色座椅', featured: true,
  },
  {
    id: 'courts', name: '室外球场', shortName: '球场', category: 'sports', kind: 'courts',
    position: [-240, 0, -115], width: 150, depth: 96, floors: 0, accent: '#5c9487',
    aliases: ['网球场', '篮球场', '羽毛球场'],
    description: '靠近跑道的是红绿相间的篮球区，隔着通道是三片网球场和两排蓝绿色羽毛球场。夜间可看到高杆照明。',
    image: '/media/courts.webp', photoCaption: '室外球场实景 · 围网与多片分色运动场地',
  },
];

export const overviewPose: CameraPose = { position: [800, 820, 910], target: [-15, 0, -45] };
export const tourStops: string[] = ['gate', 'stadium', 'teaching', 'training-2', 'library', 'dorm-4'];
