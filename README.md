# 广东潮州卫生健康职业学院 · 云上校园

[在线体验云上校园](https://2678178623-ux.github.io/chaozhou-health-campus/) · [查看发布记录](https://github.com/2678178623-ux/chaozhou-health-campus/actions)

基于 Vite、TypeScript 与 Three.js 的互动校园网页，依据用户提供的总平图、建筑照片和航拍视频绘制室外校园模型。

当前项目总览见 [最新项目汇总](docs/latest-project-summary.md)，含豆包角色与 WorkBuddy 玩法接入说明。

GitHub Pages 发布步骤见 [部署准备说明](docs/github-pages-deploy.md)。

下文部分历史记录提到本地原始参考素材和渲染包。这些内容不在 GitHub 部署包中，相关目录已加入忽略规则，部署以当前源码和工作流产物为准。

## 2026-12-27 校园漫游与多端适配更新

本次整合了校园时间与天气联动、人群互动、摆渡车站点与碰撞调整。进入校园前会预加载压缩后的豆包等角色模型。手机端增加触控和安全区适配，多标签页打开时会协调音频播放。

## 2026-12-26 加载页流动标语、90→100 逐格真实进度与首开提速

按用户「多一些流动的标语；加载到 90% 要有 91、92、93 直至 100 的真实加载效果；优化别人设备第一次打开很慢」：

- **流动标语**（新模块 `src/loading-screen.ts`、`src/ui.ts` 的 `#loading-slogan`、`src/style.css`）：`LOADING_SLOGANS` 共 10 句校训 / 校园标语，每 2 秒淡出上移 + 淡入切换（`is-switching`），文字用 `background-clip:text` 的绿色流光渐变，进度条填充加一道扫光。加载完成 `finish()` 停在「校园的故事，现在开始。」并加 `is-finale`；`prefers-reduced-motion` 下不轮播、不流光（同时移除了旧规则误加在 `.loading-progress-fill` 上的 `translateX(80%)`）。
- **90→100 真实进度**（`src/mascot-assets.ts`、`src/world.ts`、`src/main.ts`）：角色 GLB 下载 / 解析对应 10→90；`createWorld` 改为 `async`，通过新增的 `callbacks.loading(progress, stage)` 在渲染器就绪（91）、校园建筑（92）、天空天气（93）、街景（94）、漫游场景与角色（95）、图书馆室内（96）、教室与场馆（97）各上报一次，每次用 `nextPaint()`（rAF 后接宏任务让出一帧，后台标签页 150ms 兜底）保证数字真的画出来；`renderer.compileAsync` 四组着色器完成后逐格上报 98、99（队列化并各让出一帧）；`world.ready` 解析后主流程置 100。`preloadMascotAssets()` 改为模块级共享任务 + 进度监听集合，开场页预热与正式加载复用同一次下载，后注册的监听者也能立即拿到当前真实进度。
- **首开提速**：
  - 角色 GLB 用 `@gltf-transform/cli` 重编码（`quantize --quantize-normal 8 --quantize-texcoord 12` + `webp --quality 80`，原文件备份在 `.wb_backup_20261226/characters/`）：五位伙伴 10.67MB → 5.44MB（小呆呆 1.88→1.07、饺子 1.39→0.74、奶娃 1.76→0.98、豆包 2.00→1.17、橘子 3.63→1.49），`lunch-thief.glb` 3.47→1.41MB。几何使用 `KHR_mesh_quantization` 归一化整数、贴图为 `EXT_texture_webp`；`loadTemplate()` 读取后先 `toFloatAttribute()` 还原成浮点再做矩阵变换与蒙皮权重计算。
  - `vite.config.ts` 新增 `preloadSceneAssets()` 构建插件：在 `index.html` 注入 `world` 动态分包的低优先级 `modulepreload` 与五个伙伴 GLB 的 `preload as=fetch`，解析 HTML 时即与主脚本并行下载且不抢开场页优先级（已验证不产生重复请求）。
  - `src/main.ts`：开场选角页出现约 200ms 后后台预热 `import('./world')` 与 `preloadMascotAssets()`，点「开始探索」直接复用（`?view=aerial` 不预热）。
- **验证**：`tests/loading-screen.test.ts` 2 项（轮播、收尾停住）；`tests/ui.test.ts`、`tests/viewpoints.test.ts` 的 `vi.waitFor` 超时放宽到 5 秒（并行跑测时 `data-ready` 偶尔超过原 1 秒）。无头 Edge 4Mbps 限速实测：加载幕布 80→90→91…98→99→100 逐格推进、标语轮播、收尾句正确；每个 GLB 仅请求一次；三维场景正常进入（`imported-*` 蒙皮网格齐全、无控制台错误）。`out/share/` 与 `dist/` 已同步最新构建。

## 2026-12-26 圣诞树专属音效：靠近自动响起「铃儿响叮当」

按用户「两个圣诞树靠近自动有圣诞树专属音效」，给圣诞树加上独立的自动音效（不占用互动按钮，按不按 E，走近都会自动响）：

- 新模块 `src/christmas-sound.ts`：`playChristmasTreeChime(cue)` 用 WebAudio 纯合成铃铛与雪橇铃（不新增音频文件）——六音铃铛短句（E E E— · E E E—）加每拍一簇高频雪橇铃；`duo` 版本加高八度叠奏、完整乐句（E G C D E）与 C 大调低音铺底，对应两棵圣诞树音效范围重叠时的双声部和声。
- 靠近判定 `createChristmasTreeChime()`：按 `CHRISTMAS_TREE_SPOTS` 每棵树 `10.5m × scale` 进入半径触发一次，走远到该半径外 `3.5m` 才重新武装（滞回带内来回走不重复）；同一帧同时进入两棵相邻树的范围自动改播 `duo`。
- 接入 `src/walk-scene.ts`：漫游（未乘车 / 未乘摆渡车 / 未在上下车动画中）每帧调用 `christmasChime.step(x, z)` 自动触发；`stop()` 时 `reset()` 重新武装。
- 验证：`tests/christmas-chime.test.ts` 6 项（进入只响一次与滞回、三棵树的独立范围与缩放半径、两棵相邻树重叠自动 `duo`、`reset` 重新武装、WebAudio 合成单 / 双声部振荡器数量、无 WebAudio 时静默不抛错）；`npx vitest run tests/christmas-chime.test.ts tests/christmas-gifts.test.ts` 通过，`npx tsc --noEmit`、`npm run build` 通过，`dist/` 已同步到 `out/share/`。无头浏览器实测：进入 `?walk=library`（到达点距图书馆前广场树 8.9m）自动触发 1 次（1 个 AudioContext / 24 个振荡器），传送到 42m 外不触发，走回树旁再次触发（累计 2 次 / 48 个振荡器）。

## 2026-12-26 漫游顶栏旗子入口补上「游戏」文字

按用户「旗子旁边加上游戏」，把顶栏的旗子按钮从纯图标改为「旗子 + 游戏」：

- `src/walk-ui.ts`：`data-walk="quests"` 按钮加 `wk-games-button` 类与 `<span>游戏</span>`，`title` / `aria-label` 改为「校园挑战与小游戏」，点击仍打开原挑战列表。
- `src/walk.css`：`.wk-games-button` 用深绿字与白色描边旗子图标，文字 12px / 700；`@container walk (max-width:940px)` 下与「猫咪」一样隐藏文字、只留旗子图标，避免窄屏顶栏挤压。
- 验证：`tests/walk-layout.test.ts` 新增 1 项（标签存在 + 窄屏折叠规则）；`npx vitest run tests/walk-layout.test.ts` 17/17 通过，`npx tsc --noEmit` 无错误，`npx vite build` 后同步到 `dist/` 与 `out/share/`，无头浏览器实机确认顶栏显示「第一人称 · 猫咪 · 游戏 · 相机 · 拔出武器 B」。

## 2026-12-26 校名石校门移除三盏灯 · 摆渡车移至圣诞树旁 · 车轮与停驶优化

按用户「移除指定的三个灯；将这辆车布置在圣诞树旁边，并确保从当前视角看车辆不会遮挡校门口的石头；摆渡车的车轮优化一下，停的时候是不动，要开车轮才动」：

- **门区路灯**：`src/gate-security.ts` 的 `GATE_LAMPS` 移除 `gate-checkpoint-south-east`、`gate-checkpoint-south-west`、`gate-checkpoint-north` 三盏（校名石校门安检通道东南 / 西南 / 北口），保留牌楼校门 4 盏与校名石校门入口广场东侧 1 盏；`src/campus-colliders.ts` 同步删去三根灯杆碰撞盒，避免留下隐形立柱。
- **摆渡车落位**：`src/shuttle.ts` 的静态展示车 `shuttleWestGate` 从 `(-298, 331.8)` / `π/2` 改为 `(-319.6, 333)` / `π`，停在圣诞树西侧铺装、车头朝北、车门朝树与广场；与树底外光环最小间距约 0.95m，与校名石及绿化带完全错开。校门到达点、树前广场与航拍等视线均不穿过车身，校名石文字完整可见。
- **车轮与停驶**：四只车轮改为圆肩轮胎 + 浅色胎侧 + 内凹轮盘 + 镀铬轮圈 + 双面各 5 辐条与 5 颗轮毂螺母 + 青绿中心盖；滚动角按每帧真实位移 `travelled / WHEEL_RADIUS` 累加，只有行驶且实际前进才转动，驻站 / 停车 / 静态展示时完全不转。同时移除待机摇晃并把残余车身倾角收敛到 0，停稳后车身与轮子都不动。
- **验证**：`tests/gate-security.test.ts` 更新为 5 盏灯与三灯移除断言、摆渡车新停靠位；`tests/shuttle.test.ts` 增加车轮结构、静止、树旁落位、视线不遮挡、发车—停站—再发车滚动等断言；聚焦测试 19/19，`npx tsc --noEmit` 无错误，`npx vite build` 成功并同步 `dist/` 到 `out/share/`；无头浏览器从航拍 / 校门正面 / 树前广场实机确认三灯消失、树与车并排、校名石无遮挡、轮毂细节可见。

## 2026-12-25 两处校门 · 入校安检、过闸机与门区路灯

按用户「校门口和石头门那边加上安检和过闸机 还有路灯」，在牌楼校门与校名石校门各建一套可步入的入校安检通道，并在两处门区补上 8 盏莲花球路灯。新模块 `src/gate-security.ts`（`createGateSecurity(reducedMotion)`，只依赖 Three 与 Canvas 2D，无外部资源）。

- **入校安检通道**（每处一套，独立 `gate-security-checkpoint-<id>` 组）：5.7×4.9m 混凝土通道地台（含浅色边线与每条通道入口的黄色等候线）→ 三联不锈钢翼闸（3 台机箱、2 条 1.35m 宽通道；不锈钢机身 + 深色顶盖、进校侧刷卡区与蓝色 NFC 环、顶面状态灯带、透明翼片与不锈钢铰柱）→ 行李 X 光安检机（`xray-scanner`：机壳与深蓝顶盖、「行李安检」进出双面牌、通道口与 10 条铅帘、2.9m 传送带 / 滚筒 / 支腿 / 边梁、置物筐、带屏幕贴图的操作员屏、黄色警示牌与运行灯）→ 通过式安检门（`metal-detector`：双立柱、门楣「安全检查」进出双面牌、两侧 LED 条、顶部信号灯与脚踏板）→ 两侧 5m 不锈钢护栏 → 入口旁「入校安检通道」须知牌（`guide-board`：盾牌徽记、三条提示与严禁危险品警示）。
- **闸机联动**：玩家走到距闸机中线 7m 内（`GATE_OPEN_RADIUS`），该通道 4 片摆翼向进校方向打开（约 77°），机顶状态灯带与安检门 LED / 信号灯由琥珀转绿并随呼吸微亮；离开后自动回位；`reducedMotion` 下瞬时开合。
- **门区路灯**：`GATE_LAMPS` 共 8 盏（牌楼校门 4 盏：门洞南 / 北次间各 1、安检通道入口两角各 1；校名石校门 4 盏：通道东南 / 西南角、通道北口、入口广场东侧），与校园既有路灯同款三球莲花造型（灯杆 + 横臂 + 顶心大球 + 两侧小球），高 7.6m；入夜后灯球自发光（`emissiveIntensity` 0.08 → 2.68）并在地面叠加半径 5.4m 的暖色光晕圆盘，白天完全关闭；不新增任何点光源。
- **落位**（`GATE_CHECKPOINTS` / `checkpointFootprint()`）：牌楼校门通道中心 `(346, -112.5)`、朝向 0（自东侧前庭进校），位于门卫房以北、北门柱以东、圣诞树光晕与打卡牌以外；校名石校门通道中心 `(-287.6, 333.6)`、朝向 `-π/2`（自南侧广场向北进校），位于校名石西南广场、摆渡车停靠位与车道以西，整块地台在同一标高（0.21）。两处均不侵入门卫房、迎新帐篷、道闸摆臂、门柱、打卡牌、圣诞树、摆渡车停靠位、校名石与绿化带及车道（单测以既有实测包围盒逐一断言）。
- **接入**（`src/walk-scene.ts`）：`createGateSecurity(reducedMotion)` 创建并加入漫游场景组，`step()` 在漫游分支与非漫游分支分别调用 `update(dt, time, feet, night)` / `update(dt, time, null, night)`（路灯随昼夜即时点亮 / 熄灭），`dispose()` 统一释放几何、材质与 Canvas 贴图。
- **验证**：新增 `tests/gate-security.test.ts` 6 项（两处通道落位与既有设施无交叠、闸机 / 安检门 / 安检机 / 须知牌 / 护栏构件齐全、靠近开翼变灯与离开复位、`reducedMotion` 瞬时开合、8 盏路灯落位与三球结构 / 昼夜明暗光晕、`dispose` 幂等释放）；`npx vitest run tests/gate-security.test.ts` 6/6，`tests/walk-scene.test.ts`、`tests/campus-interactions.test.ts`、`tests/welcome.test.ts`、`tests/campus-slogan-sign.test.ts`、`tests/campus.test.ts` 共 56 项全部通过，`npx tsc --noEmit` 无错误。实机无头浏览器在 `?walk=main-gate` 到达视角右上（南次间门柱旁）已可见新路灯；通道近景未逐机位截图核对，以单测与落位包围盒为准。

## 2026-12-25 体育馆一层可步入室内场景（按三张实拍照片建模）

按用户给的三张体育馆实拍（青绿地胶 + 场心 28×15m 篮球场 + 四周 8 片羽毛球场；两面长墙与西端墙双层红座椅看台、层间白栏板挂红底白字横幅、上层玻璃栏板 + 不锈钢扶手、下层顶排黑色护栏；东端白墙 4 樘深灰双开门 + 8 面彩色竖幅；深色钢网架 + 压型板屋面 + LED 灯带；便携篮球架、黄柱羽毛球网、乒乓球台、旱地冰壶道）建出一层可步入的室内场景。直接打开：`?walk=gym`（体育馆到达点正对正门，走上台阶按 E 或直接步入）。

- **平面与高度**（`src/gym-interior.ts`）：`GYM_FLOOR_Y = 0.7`（与外壳正门三级台阶顶级齐平）；`GYM_HALL` 记录一层室内 z ±25.86、门洞 x −8.4..3.4、看台前沿 z ±16.05 / x −32.2、层间栏板 z ±21.15、下层 6 排 / 上层 7 排（0.85m 排深、0.42m 踏步、上层平台 4.65m）、屋面 25.2m / 网架下弦 19.55m；`gymInteriorHeight()` 给出楼面 + 看台连续坡度，`gymApronHeight()` 给出馆外台基（0.3）与台阶（0.45 / 0.575 / 0.7），`gymZoneAt()` 返回 正门门厅 / 篮球场 / 羽毛球场 · 综合活动区 / 观众看台，`gymNear()` 给出门口 enter / exit。
- **室内建模**（`createGymInterior()`）：独立 `gym-interior` Group（建筑本地坐标，挂在 `(−350, 0, 235)`），全部程序化几何 + Canvas 贴图、无外部资源；地面一张 4096px 贴图画出青绿地胶与篮球 / 羽毛球全部标线（黄边线、玫红三秒区与中圈、白色罚球圈与羽毛球场线）；白色墙衬 + 壁柱 + 上下两排窗带（144 扇窗扇用贴图实例）、顶部深色檐带；正放四角锥钢网架（上弦 24.9 / 下弦 19.55）+ 压型板屋面 + 15 排 LED 灯带 + 两根通风管与电动分隔幕收纳箱；三面双层看台 4097 个座位（座面 + 靠背两实例）、层间栏板、上层玻璃栏板 + 不锈钢扶手、下层顶排黑色护栏；东端 4 樘深灰双开门与出口指示灯、8 面竖幅（向上向善 / 从严从实 / 明德精业 / 守正创新 / 严慈互济 / 教学相长 / 理实结合 / 学以致用）、两幅长标语与两幅「教职工羽毛球赛」活动横幅（正门一侧被门厅分成左右两幅）；两片便携篮球架（蓝色软包底座、白色悬臂、透明篮板、橙色篮圈 + 篮网、24 秒盒）、8 副黄柱羽毛球网、乒乓球台与两条旱地冰壶道。
- **入口与外壳改造**（`src/entrance-buildings.ts`）：`addGym()` 由实心体改为 0.6m 厚四面墙板 + 挑檐底板 + 一层内收 2.4m 的外墙，正面（−z，面向足球场与漫游到达点）留出 11.8m 宽门洞；原立面玻璃、竖缝、招牌、屋面与测试约束（外包盒、InstancedMesh 数、射线命中）全部保留。室内模块在门洞处装钢框、玻璃侧窗、上亮与两扇敞开的推拉门、地垫、门槛铜条与两侧绿植。
- **采光**：不向场景添加点光源——`selfLit()` 给 `MeshStandardMaterial` 注入一行片元代码，把实例色按比例叠加到自发光项，馆内白天 / 夜间都通透，又避免全校园所有标准材质多循环 6 盏点光源；`setNight()` 只压暗两排窗带并略增玻璃不透明度。
- **漫游接入**（`src/world.ts` / `src/walk-scene.ts` / `src/walk-places.ts` / `src/walk-ui.ts`）：`pavingHeight()` 先判馆内与台基 / 台阶；`nearbyActivity()` 接 `gymNear()`；`Activity` 增 `gym-enter | gym-exit`；`world` 暴露 `enterGym()` / `leaveGym()`（传到 `gymEnterPose()` 门厅内正对场心 / `gymExitPose()` 台阶下回望），门口按 E 或点「进入体育馆（室内）」、门厅内按 E 或点「走出体育馆」；`walk-ui.ts` 新增 `.wk-library#wk-gym` 导览卡显示当前位置。
- **验证**：新增 `tests/gym-interior.test.ts`（8 项：与外壳对齐的平面 / 台基台阶 / 看台连续高度与三面分布 / 分区与进出提示 / 传送机位 / 组结构与实例数（4097 席、13 幅、144 窗）/ 全部网格不参与拾取 / 夜间调光与释放）；`tests/entrance-buildings.test.ts` 与 `tests/snow-cover.test.ts` 保持通过。

## 2026-12-25 图书馆一层可步入室内场景（参考「潮卫图书馆大揭秘 2.0」与「知识与健康交汇的场所」）

按用户给的两篇小红书帖子（文字：开放时间周二至周日 8:30—21:30、周一闭馆，入馆须知六条；实拍：入口玻璃幕墙 + 红绿防撞腰线 + 闸机、两层通高中庭、满天星筒灯、玻璃栏板连廊、白圆柱 + 红蓝宣传画、深灰裸顶 + 悬吊长条灯的自习区、木格书架墙、桶椅圆桌、浅木长桌、书吧藤编吊灯、期刊架、自助借还机、大屏、电梯、总服务台、卫生间、绿帘），把图书馆从「只能看外壳」改成 **可以从正门走进一层** 的场景。直达：[图书馆 · 正门](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=library)。

- **到达与动线**（`src/walk-places.ts`）：图书馆到达点移到玻璃雨棚外的前广场桥头 `(145, -125)`（避开建筑包络与雨棚，原 `139.8` 落在雨棚内），水平望向 `(112, -125)`；前行穿过玻璃门厅 → 11 根不锈钢竖梃与红绿腰线的幕墙线 → 7 根闸机 → 入口通道 → 椭圆中庭，向西依次是总服务台、电梯、自助借还书机、书吧入口，南北两处门洞分别进入安静自习区与休闲阅览区。
- **平面与分区**（`src/library-interior.ts`）：`LIBRARY_PLAN` 以弧形幕墙内缘椭圆 `shell{cx:72.04, cz:-125, a:46.43, b:45.74}` 为准，新增 `shellHalfWidth / atriumHalfWidth / voidHalfWidth`；中庭多边形与二层挑空多边形由半宽函数采样生成，两间阅览室 `64.45–106` 的四个角点都落在椭圆内缘以内。`libraryZoneAt / libraryZoneLabel` 判定 `atrium / quiet / leisure`，`libraryInteriorCeilingAt` 给出 9.55（挑空）/ 4.96（连廊下）/ 4.9（阅览室）标高；`walk-scene.ts` 的 `pavingHeight` 在馆内返回 `LIBRARY_FLOOR_Y = 0.58`，与桥头广场齐平无台阶。
- **入口通道**：通透玻璃门厅后是 17.4m 宽的入口大厅，两侧墙有红/绿通长腰线、墙顶暗藏灯带；北墙挂 `library-notice-board`「入馆须知」（六条全文）与 `library-open-hours`「周二至周日 8:30—21:30」，南墙是四块宣传展板「书香潮卫 / 健康阅读 / 以书为伴 / 悦读悦美」；通道两角墨绿帘，闸机机箱带绿色通行灯与蓝色刷卡区。
- **中庭**：两层通高，9.55m 吊顶与 4.96m 连廊楼板（带挑空多边形）满布暖白筒灯，挑空边缘是玻璃栏板 + 不锈钢扶手 + 深色收边线脚；一根通高白色圆柱；五组桶椅/扶手椅圆桌与三组斜面期刊架。北侧 `(112.6, -135.6)` 是 8.6m 长的总服务台（白色柜体 + 橡木台面与竖条、台面「总服务台 · 借还书处」、台后 9m 橡木屏风墙与「书香满园」卷轴、台前「还书点」箱、两株绿植）；西墙 `x=106.3` 由北向南依次是男/女卫生间门牌与「卫生间 · 饮水处」导向牌、「书籍是人类进步的阶梯」竖幅、4.9×3.2m「读书 读好书 好读书」木格壁龛标语墙、两台客梯（层显、呼梯盒、门套）与「客梯 · 2—5F 阅览区」、4.6×2.58m 的「书香潮卫 · 智慧图书馆」大屏与屏下矮柜、两台自助借还书机（斜屏 + 出卡口 + 感应区）与「自助借还书机」牌；两处门洞上方分别是「安静自习区」「休闲阅览区」分区牌。
- **安静自习区（北）**：深灰裸顶、5×5 盏悬吊长条灯（带吊杆）与两根深灰圆管；4 根白色方柱，每根朝东挂一幅核心价值观竖幅（自由 平等 / 公正 法治 / 爱国 敬业 / 诚信 友善，红蓝相间），其中一根朝西挂「立身以立学为先，立学以读书为本」；5×3 组浅木桌面 + 灰钢腿自习桌与木椅；西墙 16 组、北墙 17 组靠墙书架；东墙内侧挂绿框「读书点亮心灵 书香浸润校园」海报、木质「静 · 保持安静 手机静音」牌与「安静自习区公约」。
- **休闲阅览区与书吧（南）**：木饰隔墙（`x=82`）中间开 `z -106.2..-98.2` 的门洞并挂「书吧 · 休闲阅览」牌，隔墙两侧与书吧内室三面墙排满木格书架；主区两组桶椅圆桌、四张浅木长桌（黑钢腿）、圆地毯与两把扶手椅、小圆桌；南墙新增 3m 余宽的「新书推荐」木框展墙与地面「还书点」箱；西墙内侧是「阅读是最美的姿态」与「有序取放 · 阅后归位 · 还书点」牌；书吧内室是 6m 长桌 + 8 把桶椅 + 3 盏藤编吊灯。
- **文案与开放状态**（`src/library-info.ts`，新建）：`LIBRARY_HOURS`、`LIBRARY_RULES`（6 条：开放时间 / 保持安静 / 违禁物品 / 爱护公物 / 有序取放 / 文明阅读）、`LIBRARY_CARD_TIPS`（4 条一句话提示）、`LIBRARY_POSTERS`、`LIBRARY_SLOGANS`、`LIBRARY_ZONE_LABELS` 与 `libraryOpenState(now)`（周一闭馆 / 8:30 前未开馆 / 开放中 / 21:30 后已闭馆，周日晚上提示次日周一闭馆），牌示、三维展板与 HUD 共用同一份文案。
- **建筑外壳改造**（`src/library.ts`）：`notchedSector()` 让底层幕墙 `crescent-library-glazing`（0.58–9.8m）与首层楼板带 `curved-floor-band`（5.1m）在正门方向（角度 π 附近，世界 `z -134..-116`）开出 `LIBRARY_ENTRANCE_SLOT = 8.96` 的直通槽口，内圈象牙竖肋在槽口范围留空；`library-glass-lobby` 由不透明发光盒改为透明 `MeshPhysicalMaterial`（opacity 0.3、夜间随灯光自发光）。原先填满内院的实心椭圆「学术交流中心」（鼓形体、上层窗、屋顶花园、栏杆、立面字）整体收进 `library-exchange-hall` 分组，由 `src/world.ts` 在玩家走进门厅/中庭/阅览区（`insideLibraryInterior` 或 `x∈(110, 136.9)` 且 `|z+125|<10.7`）时隐藏、回到室外恢复，室外与航拍外观不变。
- **接入**（`src/world.ts` / `src/walk-scene.ts` / `src/data.ts`）：`createWorld` 创建 `createLibraryInterior()` 并加入场景、随 `dispose` 释放；`pavingHeight` 先判馆内；图书馆条目补充别名「图书馆中庭 / 自习区 / 书吧」与含开放时间、入馆须知的简介。
- **HUD 导览卡**（`src/walk-ui.ts` / `src/walk.css`）：靠近正门或在馆内时显示 `.wk-library` 卡片：馆名「潮州卫生健康职业学院图书馆」、开馆状态徽标（每 30 秒按本地时间刷新，闭馆变橙）、当前位置分区（正门 · 玻璃门厅 / 一层中庭 · 总服务台 / 安静自习区 / 休闲阅览区 · 书吧）、开放时间、4 条提示，以及可展开的「入馆须知（6 条）」。
- **验证**：新增 `tests/library-info.test.ts`（4 项：时段与闭馆日、六条须知顺序与关键词、卡片提示/宣传画/分区标签、周一/开馆前/开放中/闭馆后/周日闭馆后的状态）与 `tests/library-interior.test.ts`（10 项：椭圆半宽与中庭/挑空边界、四角点落在椭圆内、分区与吊顶标高、`pavingHeight`、室内地板/吊顶/带挑空的连廊楼板、入口通道三组牌示位置、中庭服务台/大屏/卷轴、自习区四幅柱上海报与竖幅、书吧牌与南墙新书推荐/还书点、全部牌示在馆内且 `dispose` 干净）；`tests/library-architecture.test.ts` 增加椭圆交流中心分组与可隐藏性断言（2 项）；相关 12 个测试文件 79 项全部通过，`npx tsc --noEmit` 对本任务文件无错误；无头浏览器实机截图核对了正门玻璃幕墙与闸机、入口通道须知牌与开放时间牌、中庭（白柱、期刊架、圆桌椅、电梯墙）、安静自习区（长条灯、柱上海报、自习桌、书架墙）、休闲阅览区与书吧内景。


## 2026-12-25 教学楼一层教室 · P1 小教室 / P3 中阶梯教室 / P4 大阶梯教室

按小红书笔记《广东潮州卫职院教室》的三张实拍（P1 小教室、P3 中阶梯教室、P4 大阶梯教室）在三间教室里建出可步入的室内场景，共 574 座。直达：[P1 小教室](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=teaching-p1)、[P3 中阶梯教室](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=teaching-p3)、[P4 大阶梯教室](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=teaching-p4)、[教学楼大厅](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=teaching-hall)；右下角「校园手册」底部也新增了「教学楼 · 教室直达」分组。

- **平面与标高**（`src/teaching-info.ts`，纯数据、不依赖 Three）：西翼自北向南为 P3（后区抬高）、P1、大厅与东侧走廊，走廊北端五级楼梯接 P3 后区平台；东翼为 P4，后区抬高，经中庭东侧九级室外台阶与入口平台进入。地面 `0.32m`、吊顶 `4.92m`；P3 每排升高 `0.16m`（6 排 × 28 座，中央过道），P1 为 6 排 × 7 列单人课桌（42 座），P4 每排升高 `0.13m`（13 排 × 28 座扇形弧排，两翼矢高 `0.9m`）。`teachingFloorHeightAt()` 覆盖三间教室、大厅、楼梯、两级东门台阶、P4 平台与九级台阶，并由 `walk-scene.ts` 的 `pavingHeight()` 接入步行地面；`teachingCameraBlockers()` 给出墙体、吊顶与大厅遮挡盒，供跟随镜头防穿模。
- **室内建模**（`src/teaching-interior.ts`，`createTeachingInterior()`）：独立 `teaching-interior` Group，全部程序化几何 + Canvas 图稿，用 InstancedMesh 合批（surfaces / props / wood / metal / lights / glass / columns / steel-posts），不加载外部资源。P1：左墙大窗与墨绿褶皱窗帘、单人课桌（浅黄木纹桌面 + 白色钢架 + 灰塑椅）、木框推拉绿板、课程表与海报、浅木讲台、悬吊长条灯与嵌入式空调；P3：5 级阶梯平台、6 排阶梯长桌（钢扶手 + 木椅背 + 前挡板）、中央过道、两侧整墙墨绿窗帘与白色壁柱、后区不锈钢护栏、投影幕 + 绿板 + 橙色讲台；P4：12 级弧形平台、13 排扇形弧线课桌椅、前墙双投影幕夹绿板、灰橙讲台、后墙校训与成排吊灯；另含大厅（导览立牌、三幅展板、校训、三块教室灯箱、P1 灯箱与门牌、P3 楼梯扶手与门套）、东门门楣与两级台阶、P4 入口门廊与门楣、中庭导览立牌。
- **接入**：`world.ts` 创建并释放室内组，`enterWalkAt()` 对教室与大厅停靠点切到第一人称并放宽视场；`walk-places.ts` 的 `arrival()` 支持 `teaching-p1|p3|p4|hall` 四个室内机位（不改动 `walkPlaces` 地点集合）；`main.ts` 允许这些目的地直达；`walk-ui.ts` 新增教学楼导览卡（所在教室、座位数、布局、参考照片与特征）、顶栏定位显示当前教室名、校园手册增加教室直达按钮；`data.ts` 的教学楼别名与说明同步补充教室关键词。
- **验证**：新增 `tests/teaching-interior.test.ts`（15 项：落位与分区、座位数由排×列推导、P3/P4 阶梯与楼梯/入口台阶标高及与 `pavingHeight()` 的衔接、到达机位与遮挡盒范围、命名板面/封面对位、InstancedMesh 合批与 `dispose` 释放）；`npx vitest run tests/teaching-interior.test.ts` 15/15 通过，`npx tsc --noEmit` 在本次相关文件中无报错，生产构建已同步到 `dist/`，并用无头浏览器在 `?walk=teaching-p1|p3|p4|hall` 下核对了室内画面与导览卡。

## 2026-12-25 午饭追捕 × 会飞的小偷 · 合并玩法与免模式武器

把「中午那个游戏」（宿舍午饭追捕）与「偷外卖者可以飞行」合并成一个玩法，并让火箭发射器 / 加特林不必先选择「校园破坏模式」就能直接拿出来玩。可从已部署站点进入[学生宿舍④ · 合并玩法](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=dorm-4&game=lunch-flight)（也支持 `?game=lunch-flight` 自动前往宿舍④），或从挑战列表中的「午饭追捕 × 会飞的小偷」卡片、外卖架旁按 `E` 进入。

- **合并规则**（`src/lunch-theft.ts`）：`start(now, thiefCanFly)` 用可选开关把飞行规则接进原有 `配送 → 等待 → 偷餐 → 追捕 → 抓住/逃走` 时序，普通午饭追捕行为完全不变。合并时判定条件与 `src/thief-flight.ts` 一致（携带赃物外卖且判定为偷外卖者），追捕开始后小偷按 `地面 → 起飞中 0.55s → 飞行中 2.6m → 迫降 0.5s → 地面` 状态机升空；HUD 显示判定说明、小偷高度条与飞行稳定度。空中 `capture()` 会拒绝并提示「用武器把他打下来」，落地后捕获半径放宽到 4.6m。新增 `hitByWeapon(damage)` 削减稳定度（3 → 0 迫降）、`flightEnabled / thiefFlight / thiefAltitude / thiefHp / thiefDowned / judgedThief` 状态字段与 `lunchFlightRule` 常量。
- **免模式武器**（`src/campus-demolition.ts`）：把「武器可用」与「校园破坏模式」解耦为 `active`（破坏模式）/ `freeCarry`（自由持械）/ `armed`，新增 `arm(weapon?)`、`holster()` 与 `onShot` 回调。`setWeapon()`、`fire()`、`update()`、`aim()` 改为按 `armed()` 判断；自由持械只放弹道、曳光与命中特效，不给建筑记伤害、不触发坍塌，`cancel()` 结束时还原建筑。`B` 或工具栏旗帜按钮拔出/收起，`1 / 2` 切换两把武器，`J`、开火按钮或轻点画面射击，按住可连射。新增 `.wk-free-weapon` 常驻 HUD（武器切换、状态提示、开火、收起）与 `.wk-weapon-toggle` 工具栏按钮。
- **3D 接入**（`src/walk-scene.ts` / `src/thief-flight-scene.ts` / `src/world.ts`）：`createCampusDemolition` 的第 5 个参数 `onShot` 在开火时把弹道交给合并玩法，射线命中空中偷餐者即调用 `hitByWeapon`（火箭 1 点、加特林 0.34 点）；`thiefFlight.showArena()/updateArena()` 让边界、矮围栏、外卖架目标圈与 NPC 翅膀在合并玩法中显示，玩家本身仍是追捕者；小偷模型与影子按 `thiefAltitude` 抬升/缩放。`world.ts` 暴露 `armFreeWeapon / holsterFreeWeapon / setFreeWeapon / fireFreeWeapon / freeWeaponState / startMergedLunchTheft / lunchFlightArenaActive`，`pointerup` 拾取守卫改用 `demolitionState.armed`，避免持械时点击画面误触发场景交互。
- **UI 与地址栏**：`walk-ui.ts` 新增 `startLunchFlight()` 合并入口、`.wk-merge-hud` 合并状态面板（阶段标签、高度条、稳定度条、动态提示）、键位与点击委托；`main.ts` 支持 `game=lunch-flight` 直达并写回地址栏；`walk.css` 新样式插在末尾三个 `@container walk` 拆除模式查询之前，保持既有布局测试约定。
- **验证**：`tests/campus-demolition.test.ts` 新增 3 项（免模式拔出/切换/开火/收起、自由持械不损坏建筑、与破坏模式互切），`tests/lunch-theft.test.ts` 新增 3 项（仅合并模式可飞、空中抓不到 + 武器击落迫降 + 落地抓捕、cancel/暂停重置）；`npm run build` 通过；`.tools/game-merge.mjs` 无头浏览器全流程验证合并玩法与免模式武器。

## 2026-12-25 「我❤潮卫职」校园打卡牌（校名石校门 · 牌楼校门）

按用户提供的实拍照片，在校园两处门口各立一座宝蓝色楔形打卡牌：西侧 **校名石校门**（`?walk=gate` 到达视角内、迎新帐篷东侧铺装广场边）与东侧 **牌楼校门**（门内北侧前庭、校名横梁与门卫房以南、圣诞树以北）。整座牌子由 `src/campus-slogan-sign.ts` 以纯三维对象建模（`createCampusSloganSigns` 在 `src/world.ts` 中创建、随校园 `dispose` 释放），不靠占位文本或平面贴图。

- **造型与结构**：混凝土垫层 `slogan-foundation-pad`（8.3×0.42×1.8，顶面高出地面 0.02、向下埋入 0.4）→ 宝蓝色楔形基座 `slogan-sign-plinth`（宽 7.4、高 0.68，底深 1.3、顶深 0.42 的梯形剖面挤出，带斜角）→ 正面斜坡牌面 `slogan-face-panel`（沿斜面法线外移 0.035）→ 台面白色立体字 `slogan-letter-我/潮/卫/职`（高 1.1、厚 0.11，靠前 `z=0.07` 立在台面上，背面带钢码 `slogan-letter-cleat`）＋红色爱心 `slogan-heart`（贝塞尔心形挤出、斜角圆润，底部托架 `slogan-heart-mount` 与短柱 `slogan-heart-stem`）→ 后侧钢架 `slogan-support-frame`（两根立柱、上下横撑、两根斜撑、脚板与脚板螺栓，顶部横撑压在台面线以下不穿帮）→ 垫层外露边的 6 颗地脚螺栓 `slogan-anchor-bolt-*`。
- **牌面纹理**：`createFaceTexture` 运行时用 Canvas 2D 绘制 2048×≈205 的宝蓝渐变烤漆底（上浅下沉 + 斜向高光 + 顶亮条/底暗条），白色行楷书法「向上 向善 … 从严 从实」分列两侧，中间圆形白底校徽 `drawSeal` 裁切绘制 `public/media/school-logo.png`（`mediaUrl` 随离线构建内联）；校徽图未加载完成前先画程序回退的绿环白芽，加载完成后异步重绘并 `needsUpdate`。无 Canvas 环境（Node 单测）退化为浅一档蓝漆牌面，不崩溃。
- **立体字轮廓**：`traceGlyph(char)` 把字符在 200×200 Canvas 上栅格化，marching squares 提等值线 → 按坐标拼闭环 → Ramer–Douglas–Peucker 简化 → 归一化为高 1 的居中坐标，按嵌套层数（`pointInPolygon`）区分外轮廓与孔洞（如「潮」的月字旁内孔），再 `Shape + ExtrudeGeometry` 等截面挤出（不用斜角，避免尖锐笔画处自交碎裂）；无 Canvas 时退回同尺寸 `BoxGeometry` 方块字。`heartShape()` 导出心形轮廓供复用。
- **落位与尺寸**：`SLOGAN_SIGN_SPOTS` 定义两处落点与朝向——`gate` 在 `(-255, 328.05)`、yaw `-0.28`（迎新广场铺装内，位于校名石及红字铭牌东南 >12m、迎新帐篷以东约 9m）；`main-gate` 在 `(349.6, -103.2)`、yaw `π/2+0.12`（牌楼门内北侧前庭，避开校名横梁/门柱、迎新帐篷、摆渡车停靠点与车行道）。高度由 `groundHeight(x,z)` 实测（西侧 ≈0.15、东侧 ≈-0.14），缺省回落到落点实测值 `spot.ground`。
- **材质与光照**：全部 `MeshStandardMaterial` 并开启 `castShadow/receiveShadow`：蓝漆 roughness 0.42、牌面 0.66（减少高光泛白）、白字 0.38、红心 0.26、钢架 metalness 0.55、亮钢螺栓 0.6、垫层混凝土 0.84，随日夜/天气光照与玩家视角移动正常明暗变化（夜景可读）。`dispose()` 一次性释放几何体、材质与 Canvas 纹理并移除节点，重复调用安全。
- **验证**：新增 `tests/campus-slogan-sign.test.ts`（6 项：两处落位与地面探针、楔形/斜坡牌面/四字挤出/爱心/钢架/螺栓结构、不侵入校名石·帐篷·摆渡车·车行道且不悬空、dispose 释放、无 Canvas 回退）；`npx tsc --noEmit` 通过；真实预览 `/?walk=gate` 到达视角右侧即见完整蓝牌「向上 向善 [校徽] 从严 从实」＋立体「我❤潮卫职」，`/?walk=main-gate` 前庭北望可见（中远景与黄昏/夜景均正常）。

## 2026-12-25 「偷外卖者可以飞行」· 规则互动玩法（宿舍④）

在「角色漫游 → 校园挑战」中新增「偷外卖者可以飞行」卡片，或直接打开 [学生宿舍④ · 偷外卖者可以飞行](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=dorm-4&game=flight)（也支持 `?game=flight` 自动前往宿舍④）。玩法把「判定决定飞行能力」做成宿舍外卖架旁的实景规则实验，与原有的宿舍午饭追捕、宿舍加特林共用同一片场景。

- **行为判定**（`src/thief-flight.ts`）：`carriesTakeout === true && takeoutIsStolen === true` 才判定为偷外卖者；飞行能力与该判定完全绑定（`canCharacterFly === judgeTakeoutThief`），没有独立飞行开关。阿飞（携带赃物外卖）可飞；小林（没有外卖）与老周（合法订单骑手）不可飞。按 `1 / 2 / 3` 或点角色页签可切换身份，按 `G` 或点「归还外卖 · 撤销判定 / 改判为偷外卖者」实时改判，HUD 与角色翅膀同步更新。
- **飞行状态切换**：`地面 → 起飞中 0.55s → 飞行中（巡航 2.6m）→ 降落中 0.5s → 地面`；`空格` 起飞/降落，过渡态拒绝新指令与水平移动。空中或起飞中被撤销判定立即迫降，落地后不能起飞，除非重新改判。地面按降落、飞行中再起飞都被拒绝。
- **活动边界**（`DORM_WORLD`）：宿舍④西侧 `20m × 24m` 活动区（`x∈[-66,-46]`，`z∈[-290,-266]`），地面与空中都不能越界（夹紧半径 0.75m / 0.9m，撞界有提示与红闪冷却）；中线 `x=-54` 的 **1.25m 矮围栏只挡地面角色**（挡在 `x=-55.2`），飞行 2.6m 可越过；飞行高度上限 3.2m；若正好在围栏正上方迫降，落地时自动推到围栏外侧。偷外卖者飞越围栏并在东侧「外卖架」光圈（中心 `(-50.5,-278)`、半径 2.6m）内降落即潜行成功。
- **3D 表现与反馈**（`src/thief-flight-scene.ts`）：翅膀按判定显示，起飞/飞行时扇动、地面收拢；场内发光虚线边界与四角灯柱、带标牌的 1.25m 矮围栏、脉冲目标圈与悬空光环；起飞扬尘环、升空冲击环、拒绝红圈与镜头抖动、触界边界闪红、潜行成功双层光环；未选中两位角色作为地面参照留在场内。HUD 显示判定依据、能力、状态流、高度条、坐标与距边界距离、事件 Toast、规则自检按钮。
- **验证**：`tests/thief-flight.test.ts` 14 项通过（判定真值表、拒绝原因、过渡态、高度单调与收敛、围栏阻挡/放行、边界夹紧、迫降、改判、潜行条件、reset、默认与宿舍两套场景各 12 条内置自检）；HUD「自检 12/12」与 `runSelfChecks()` 共用同一套断言。

## 2026-12-25 新角色「橘子」（河马头顶橘子）· 复用现有动作体系

在原有 6 位吉祥物末尾新增第 7 个角色「橘子」（id `juzi`，`src/assets/characters/juzi.glb`，源文件为用户提供的 `20261225112926_97f80d4b.glb`）。它不在原有角色名单里插入，原有角色的序号、步态相位、跑道与骑手轮转顺序均保持不变。

- **选角与外观**：`mascotIds` / `mascotNames` 末尾追加 `'juzi'` / `'橘子'`，`selectableMascotIds` 随之变为 6 位可选（sigma-kimi、gaotaiming 仍下线）；`mascotSpecs` 中 id 为 `juzi`、名称「橘子」、模板色 `#f2dc7c`、`detail: 'hippo'`（蓝眼白＋虹膜＋高光、橙色大吻部 `hippo-orange-snout`/`hippo-mouth`、小圆耳、头顶橘子 `head-tangerine` 与果蒂，橙色短裤 `hippo-orange-shorts`），程序化回退与导入模型两条路径都能用。选角卡缩略图 `public/media/mascot-juzi.webp`（225×375，透明底）。选角网格 `.character-grid` 放宽到 880px、gap 12px；`.character-choice` 改为 `1 1 124px` / max-width 168px，6 张卡在桌面端同排、移动端 2×3。
- **模型处理**：原 GLB 是三视图打包（正面 / 侧面 / 背面三段副本共用一张贴图），且约 200 万三角面。生成器裁出正面（按质心 x 直方图取 cutoff −0.185，模型正面朝 +Z，无需 yaw）、居中、脚底对齐 y=0、身高归一 1.92，再用 meshoptimizer 带 UV 权重简化并锁定腰部/下摆顶点（`LOCK=1 LOCK_WAIST=1 UW=2 ERR=0.02`）防止短裤与脸部纹理外溢，得到约 9 万三角面、约 3.46MB 的 `src/assets/characters/juzi.glb`。
- **虚拟骨架适配**（`src/mascot-assets.ts`）：`ImportedId` / `isImportedId` 增加 `juzi`；`SPECS.juzi`：`height 1.85`、`bottom -.087`、`shoulder [.42,.80,-.055]`、`hand [.55,.47,-.055]`、`hip [.245,.335,-.05]`、`foot [.26,.065,-.055]`、`headCenter [0,1.22,-.005]`；`juziWeight` 按身高/横向/深度分区给出躯干、头（含头顶橘子）、左右臂、手、腿、脚权重；`gear`：`helmetScale 1.1 / helmetY .245`、`capScale 1.45 / capY .32`、`scarfScale 2.1 / scarfY -.42`、`guardCapScale 1.32 / guardVisorZ .2`、`badge [-.15,.66,.31]`；步态相位 `phaseOffset.juzi = 6`（即 6×0.43）。生成的骨骼节点契约（jacket / head / left·right-arm(-skin) / left·right-hand / left·right-thigh / left·right-leg-skin / rounded-foot）与骨骼动画 `mascot.animate(elapsed, moving)` 完全沿用其余导入角色，无需新写动作。
- **动作复用范围**：选角后作为玩家角色的待机、行走、奔跑、跳跃、转向跟随；头盔 / 冬帽 / 围巾 / 保安帽 / 徽章挂点；三载具骑行（`mascot-riding.ts` 的橡皮管拉伸、握把 / 踏板 / 方向盘与头盔显隐）；手势交互（place / steal / reach / grab / carry / surrender / lure / first-person）、投篮、雪仗、射击等全部沿用原有配置。
- **既有系统兼容**：百米冲刺 `sprintLaneNames = mascotNames.slice(0, 6)` 维持原来 6 条赛道；`road-traffic.ts` 骑手改为 `castMascotIds[(index + 1) % castMascotIds.length]`（4 人池时与原先结果一致，池扩容后自动轮转进新角色）；`pedestrians.ts`、雪仗、校园好友等按 `castMascotIds` 取模自然纳入橘子，原有角色行为不变。
- **测试**：更新 `tests/mascot-model.test.ts`（7 个吉祥物、橘子名称、hippo 部件）与 `tests/character-selection.test.ts`（6 张可选卡、橘子卡名与缩略图）；新增 `tests/mascot-rig.test.ts`（橘子位于可选池末尾、骨架节点契约与步态数值有限、头/躯干/四肢权重归属与有界、gear 数值齐全）。

## 2026-12-25 宿舍加特林 · 扫射偷外卖的角色

在「角色漫游 → 校园挑战」中新增「宿舍加特林」卡片，或直接打开 [学生宿舍④ · 宿舍加特林](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=dorm-4&game=gatling)（也支持 `?game=gatling` 自动前往宿舍④）。挑战会把你带到学生宿舍④外卖架西侧草坪的固定射位，自动切到第一人称并端起步枪。

- **角色**：`src/assets/characters/lunch-thief.glb` 是用户提供的「偷外卖」角色（带翅膀的人头＋纸袋，减面版约 7 万三角面 / 3.3MB，原件约 200 万面）。常驻站在外卖架旁（`thiefHome = (-51.5, -276.6)`），待机时轻轻摇摆、面向玩家，头顶悬浮「偷外卖的」名称牌；平时走近宿舍④就能看到，挑战期间宿舍④的电竞社好友（蔡思远）暂时让出站位，避免和目标混淆。模型加载失败时保留程序化替身。
- **射击**：沿用肩载加特林挂点，第一人称下枪身缩到 0.58 倍摆在镜头右下方，枪管两遍求解对准准星落点。按住 `J`、长按右下角「按住扫射」按钮连发，轻点画面可单发；每发 6 点伤害（`FIRE_INTERVAL = 0.105s`，角色 120 HP、20 发击倒）。开火时有转子旋转、枪身后坐、枪口火光/星芒、曳光弹、抛壳与常驻枪口点光源闪烁（光源常驻场景只改强度，避免运行时增删灯光触发全场景材质重编译）。
- **打击感**：命中时角色整体（无骨骼，整组变换）闪光泛白、挤压拉伸、后仰并带侧向小踉跄、被击退后弹回原位；命中点生成闪光、冲击环、火星、纸袋/包装碎片与烟尘；每发命中叠加连击、`-6 ×N` 飘字、准星脉冲、命中叉标与 HUD 抖动；屏幕轻微正弦震动随命中叠加并快速衰减（`reducedMotion` 下关闭）。音效使用 `public/media/campus-hit.wav`（命中闷响，随机 0.95–1.07 倍音高）与 `campus-defeat.wav`（击倒下滑音），接入 `campus-audio.ts` 音频池并同步到离线构建脚本。
- **反馈与结算**：HUD 显示血量（≤50% 橙色、≤25% 红色，带滞后掉血条）、命中数、连击、用时与动态提示；第 20 发击倒后角色向前扑倒在草坪上，爆出大量纸屑与火花，弹出「追回外卖！」结算面板（命中/最高连击/用时），可「再来一次」或「结束模式」恢复第三人称与校园 HUD。退出挑战后角色回到外卖架旁待机，校园好友重新出现。
- **实现**：`src/dorm-gatling.ts`（`createDormGatlingFight`，约 1100 行）承载角色、血条/名牌 billboard、命中体积与擦边辅助、枪身、子弹飞行结算、全部粒子与震动；`walk-scene.ts` 接入 `step/aim/update/report`，`world.ts` 暴露 `startDormGatling / restartDormGatling / cancelDormGatling / fireDormGatling / dormGatlingState`，`walk-ui.ts` + `walk.css` 增加 HUD、准星、命中特效与结算样式，`main.ts` 支持 `game=gatling` 直达并写回地址栏，`campus-friends.ts` 增加 `setHidden(id, hidden)`。单测 `tests/dorm-gatling.test.ts` 5 项通过（开火与挂点、命中掉血与血条、震动、脱靶、20 发击倒/倒地/重玩/清理）。

## 2026-12-24 摆渡车队（4 辆）· 手动呼叫 · 上下车动画 · 道路 NPC

在原来的单车摆渡基础上扩成一支车队（`src/shuttle.ts` 的 `createShuttleFleet`，4 个 `createShuttle` 实例）：

- **校门值班车（service）**：牌楼校门内侧迎新帐篷旁，可乘坐、按时刻表发车，也是呼叫时会被调度的车之一；停靠/待命时车门常开。
- **校名石校门展示车（static）**：固定停在 `shuttleWestGate = (-298, 331.8)`，校名石正面朝 +Z，车门常开，纯展示不参与运营、不可乘坐也不响应呼叫。
- **两辆全天巡游车（cruise，起点位于环线 30% 与 66% 处）**：沿 30 站环线不停靠地循环行驶（`startCruise`），只被呼叫时才进站接人；被呼叫到站后停靠等待，60 秒无人上车自动放弃并继续巡游。
- **手动呼叫**：右下角车辆面板新增蓝色「呼叫摆渡车 [C]」按钮（也可以用 C 键）。`fleet.call(x, z)` 按 `travelTo` 取最近、最快能到的那辆可运营车，命中去玩家所在地点对应的站点并加速赶到（`CALL_SPEED = 28`）；若已有别的车在等你/赶来会先 `abandonCall` 再改派。到达后车门打开原地等待，HUD 提示「摆渡车已到 × 站 · 停靠等你上车」，按钮变为「已到站 60s」并带倒计时进度条；赶来途中按钮显示「赶来中 Ns」并有流动光条，提示条给出预计到站时间与车队规模（`fleet { total, cruising, parked }`）。停靠期间玩家走近车门按 E 即可上车。
- **上下车动画**（`src/walk-scene.ts`）：按 E 后不再瞬移，先自动绕到车身外侧走到车门（`doorPath`：远侧先绕过车头/车尾端，再贴近车侧）→ 踏上踏板、身体前倾跨步上车（`climb`，0.52s，相机从步行机位 0.7s 平滑混合到跟车机位）→ 进入车内跟车视角。按 E 按铃到站后：从车门内跨出落到路沿（`alight`，0.46s）→ 往外走两步离开车身（`walkOff`，0.5s，此时镜头切到路沿一侧注视角色下车，不再穿进车身）→ 到站传送接管把角色送到该站对应的漫游地点。中途放弃叫车或超时则回到步行机位。
- **道路 NPC**（新建 `src/road-traffic.ts`，`createRoadTraffic`）：两条环园道路循环线（东侧内环、校门环路，圆角用二次 Bézier），桌面端 12 名、移动端 6 名 NPC 分别骑自行车、电动车、驾驶小汽车靠右行驶：骑手是 Catmull 卡通角色（戴头盔＋专属骑乘姿态），车辆有滚动车轮、转向倾斜、刹车灯与夜间车灯，同环前方 15 单位内有车会减速跟车；`reducedMotion` 下静止不动。`world.ts` 创建并每帧 `traffic.update(...)`，打开弹窗时暂停。
- **其它**：`ShuttleStatus` 新增 `called / waiting / eta / fleet / animating`；`world.ts` 暴露 `callShuttle()`；`walk-ui.ts` 增加呼叫按钮状态与 C 键；`icons.ts` 增加 `bus` 图标；重写并新增单测 `tests/shuttle.test.ts`（9 项：四车位置与角色、巡游位移、30 站全覆盖、车门上车/下车 `dropAt` 时序、整圈逐站、任意站按铃、呼叫调度与改派、60s 超时、再次呼叫重新调度）与 `tests/road-traffic.test.ts`（4 项：人数构成、车辆在环线边界内行驶、最小间距、reducedMotion 静止），全量 `npx vitest run` 313 项通过。

## 2026-12-24 校门口摆渡车首版（单车 · 环校 30 站，每个地点都停靠）

牌楼校门内侧、迎新帐篷旁新增一辆白色＋学院青绿涂装的低多边形校园摆渡车（`src/shuttle.ts` 的 `createShuttle`）：车顶线路牌「校园摆渡车 · 环校 30 站」、侧面「潮卫 · 校园摆渡」、前挡风玻璃与镀铬车头、四排双人座椅与中央过道、扶手立柱、可开合的玻璃车门、四只带轮毂的车轮、前后灯与夜间灯光、软接地阴影，以及司机和两名乘客。车身贴地高度随 `ground()` 铺装高度变化（桥坡、广场台阶用阻尼过渡不跳变），轮子在行驶时滚动，停靠时车门自动打开。

走近车门（约 11 个模型单位）右下角出现「乘坐摆渡车 [E]」按钮，点车身或按 E 上车；上车后漫游角色隐藏、镜头自动跟车，HUD 小条显示「到站 ×× / 开往 ××」、时速与「按 E 下一站下车」。线路是一条环绕全校的单向环线，**`walkPlaces` 的 30 个地点每个都有停靠站**（`shuttleStops`，共 31 个停靠点：牌楼校门始发与终点各一，其余 29 个地点各一）：

牌楼校门 → 图书馆 → 实训楼③ → 景观山 → 实训楼② → 实训楼① → 培训中心 → 校名石校门 → 羽毛球场 → 室外球场 → 足球场 → 体育馆 → 学生宿舍①④⑦ → 学生宿舍③⑥⑨ → 教师宿舍 → 学生宿舍⑩⑧⑤② → 教学楼 → 第一饭堂 → 实训楼⑥⑤④ → 第二饭堂 → 行政后勤楼 → 牌楼校门。

全程约 7 090 模型单位（约 10 分钟一圈），按 Catmull-Rom 等弧长（2 800 段）采样行驶，进站减速、停靠开门、夜间开启前灯。按 E 相当于按下车铃：**在任意一站按铃，到站即下车并自动传送到该站对应的漫游地点**（`dropAt` 为站点 `place`，沿用 `travel()`），空车继续跑余下路程；不按铃则一直坐到终点牌楼校门，在门口下车并恢复标准校门视角，空车在回车位阻尼摆正车头后停好。到站时 HUD 提示「×× 到了 · 按 E 在此下车 · 下一站 ××」，终点提示「环线终点 牌楼校门 到了」。离开漫游或进行其它互动时，空车会把本圈跑完后在门口停好。

接入点：`src/walk-places.ts` 的 `Activity` 增加 `'shuttle'`、`WalkStatus` 增加 `shuttle`；`src/walk-scene.ts` 创建并更新车辆、乘车时用合成机位接管跟随镜头、活动判定与点击拾取；`src/world.ts` 暴露 `boardShuttle / requestShuttleStop / shuttleStatus / shuttleAboard` 并在乘车期间暂停漫游输入；`src/walk-ui.ts` 与 `src/walk.css` 增加乘车按钮文案、下车铃和班次提示条。单测 `tests/shuttle.test.ts` 已随车队升级重写为 9 项，见上一节。[从牌楼校门开始漫游](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=main-gate)，走近右侧车门按 E 即可试乘。


## 2026-12-24 去掉空气墙与建筑空气墙

角色漫游、骑行与自由飞行不再有任何隐形碰撞墙：

- **建筑空气墙**：不再为除校门 / 体育场 / 球场外的建筑生成外扩 0.7 米的碰撞盒，也不再叠加校门、闸机等 `entranceObstacles()`：可以直接穿过楼体、架空层、门廊与校门闸机；`createWalkScene` 收到的 `blockers` 为空，追尾镜头也不会再被建筑碰撞盒顶到角色身后（`src/world.ts` 的 `obstacles` 传空、`canWalk` 恒为 true，移除了 `syncDemolitionBlockers`）。
- **地图边界空气墙**：移除了 `FreeView` 的 `x ∈ [-650, 500]`、`z ∈ [-600, 500]` 坐标夹取，步行、骑行（`drive()` 不再夹取 `nx/nz`）与自由飞行都可以沿当前方向一直走出绘制地形；自由飞行仍保留最低离地 3 米、最高 900 米的高度限制。
- 碰撞机制本身仍保留在 `FreeView` 的 `passage` 回调里，需要时可由调用方传入（现有单测继续用自定义通道验证撞墙逻辑）；校门升降杆、售卖机、射门、好友、猫条等互动按原有拾取与距离逻辑工作。
- 单测：`tests/vehicles.test.ts` 新增步行 / 汽车越过旧地图边界的断言，`tests/free-view.test.ts` 将原「边界夹取」断言改为验证越界后不再被夹取。`npm test` 67 文件 / 299 项全绿，`npx tsc --noEmit` 通过。

## 2026-12-24 其余三个小游戏迁移为完整版（卡丁车 / 裁判 / 火柴人足球）

挑战弹窗里的「卡丁车竞速」「非常公平公正的裁判」「火柴人足球」不再打开旧的 2D 简化画布（`src/campus-mini-games.ts` / `.css` 已删除），统一改用与羽毛球相同的接入方式：比赛期间给 `body` 加 `wk-game-on` 隐藏漫游 HUD、暂停漫游导航与键盘输入，退出时销毁实例并恢复 HUD / 相机焦距 / 地址栏。

- **卡丁车 · 5 圈环场竞速**（`src/kart-model.ts` + `src/kart-match.ts` + `src/kart-match.css`）：直接跑在校园已建成的田径场上（`buildings.ts` 的 stadium：中心 (-325, 50)、跑道外半径 52.65 / 内半径 41.65、直道 109.7，跑道面 y=0.10、内场草皮 y≈0.185）。车模移植完整版 `buildKart`（可喷漆鼻锥 / 侧箱 / 防火墙、号码牌与「小旋风」贴花、桶椅、发动机与双排气、方向盘、驾驶员与头盔、四轮；`createKartModel(paint, { number, suit, stripe })` 可按车手换漆 / 车号 / 赛车服）；物理移植 `updateDrive`（W/S/A/D 或方向键、空格手刹漂移、Shift 氮气），跑道 / 草皮 / 路肩 / 外圈地面分别有不同抓地与极速，外圈为护栏；漂移与滑行会回充氮气槽。逆时针跑 5 圈（按绕场地中心累计转角判定，含逆行提示），**6 车同场**：5 名 NPC 对手（阿杰 #23 红、阿哲 #08 蓝、小满 #11 绿、晓彤 #66 紫、老周 #05 白）沿椭圆中心线巡线行驶，**水平接近**（基础车速 17.00–16.80 m/s、过弯系数 0.962–0.954，极速差不到 1%，起跑反应 0.08–0.26s，名次靠走线 / 变道 / 碰撞拉开），会随机变道并避开前车，带轻量橡皮筋（领先玩家 20m 以上放慢 6%，落后 24m 以上加快 7%）；玩家从发车格最后一格起步。**碰撞**：玩家与 NPC 用圆形碰撞（中心距 2.25），位置分离 + 法向速度冲量（恢复系数 0.46），NPC 被撞会瞬间加速 / 减速、被横推变道并带弹簧回位位移，撞击强度足够时喷出橙 / 黄 / 白火花粒子、两车车身闪光、镜头震动、撞击音效，并提示「砰！撞车了，火花四溅」；NPC 之间也会互相减速让线。HUD 显示圈数 / 名次 / 用时 / 最快圈、速度与氮气条；实时名次按与判圈同一套角度进度计算，超车 / 被超车会弹出提示与音效。起终点线正上方架有 3D 红绿灯龙门架（`src/kart-traffic-light.ts`，黑铁灯箱 + 红黄绿三灯与遮光檐 + 黑白格横幅），与 3 / 2 红灯、1 黄灯、出发绿灯（保持 2.4 秒）同步，倒计时数字上方也有一盏同步进的 HUD 红绿灯；起终点线正上方架有 3D 红绿灯龙门架（`src/kart-traffic-light.ts`，黑铁灯箱 + 红黄绿三灯与遮光檐 + 黑白格横幅），与 3 / 2 红灯、1 黄灯、出发绿灯（保持 2.4 秒）同步，倒计时数字上方也有一盏同步的 HUD 红绿灯；场景内另有 8 个可撞飞并在 7.5 秒后复位的雪糕筒、尾焰 / 白烟 / 扬尘粒子与合成音效。追尾相机支持拖动画面环看、滚轮缩放、松开或双击自动回正、R / J 回到最近赛道中心线。5 圈完赛按名次弹出「冠军 / 亚军 / 季军 / 第 N 名」结算与 6 车名次表（完赛时间 / 与冠军差距 / 未完赛者显示所在圈数），并列出总用时、各圈成绩与最快单圈（含最后一圈），最佳单圈存 `localStorage 'wk_kart_best_lap'`；支持 P / Esc 暂停、重新开始、静音以及触屏左 / 右 + 漂移 / 刹车 / 油门 / 氮气按钮。`world.ts` 新增 `startKartMatch / stopKartMatch / kartMatchActive`，主循环内调用 `kartMatch.update(delta)` + `applyCamera(camera)`，比赛期间跳过 `freeView.update` 避免漫游角色被按键带走。仅运行时挂载测试钩子 `window.__wkKartDebug`（`state / forceLap / ramNpc / finishNpc / setProgress / setRemain / giveItem / useItem / teleportPit / respawn`），退出即删除。
  - **道具与 PIT 维修**（`src/kart-weapons.ts` + `kart-match.ts`）：赛道上 7 个 `?` 道具箱每 6.5 秒刷新，玩家与 NPC 均可拾取；玩家按 `E` / `F` 或点击底部道具槽使用，NPC 拾取后 1.6–4.2 秒自动使用（威力 62%，优先攻击玩家）。五种道具：**加特林**（复用 `campus-demolition.ts` 的六管旋转枪模与 `campus-gatling.wav`，1.15 秒连射 10 发，逐发减速 14% 并轻微推偏）、**火箭炮**（复用火箭发射器与火箭弹模型 + `campus-rocket.wav` / `campus-collapse.wav`，命中减速至 28% 持续 2.8 秒、横向推开 2.4m、6.5m 范围溅射减速）、**雪球**（复用 `snowball-match.ts` 的冰蓝雪球，命中减速至 52% 持续 2.4 秒并抖动）、**侧推**（7.5m 内把对手横向顶开 2.8 车道并减速，带青色冲击波）、**美式拦截**（0.72 秒前冲自动锁敌，撞上后目标减速至 22% 持续 2.1 秒、横向顶开 3 车道，玩家自身也掉速）。所有武器模型随车挂在右侧挂架上，命中会产生火花 / 雪屑 / 爆炸粒子、冲击波圆环、车身闪光、镜头震动与音效。东直道内侧（足球场与跑道之间）新增 **PIT 维修道**：柏油车道 + 黄色 PIT 格 + `PIT STOP` 龙门架 + 轮胎堆工具柜；减速驶入 PIT 格 1.25 秒完成进站，**清除所有减速状态、氮气加满、获得 1.6 秒加速**，12 秒冷却；进站期间有进度条与提示条。被道具减速时顶部提示会引导玩家进 PIT。
- **非常公平公正的裁判**（完整版 `src/games/referee.js`，由 `src/legacy-games.ts` 按需加载）：保留完整 11 人制世界杯小组赛（吹哨 / 1-4 判罚 / VAR 推翻 / 出牌 / 任意球与点球 / 公平指数 / 结算报告），以全屏宿主层挂载 `RefGame.mount`，仅首次进入时加载 `src/games/three-r152.min.js` 与 `hud-ref.css`（退出时卸载临时样式，不影响校园页面）。空格吹哨、数字键判罚、F 继续比赛、V 切镜头、P / Esc 暂停或退出。
- **火柴人足球**（完整版 `src/games/stick.js` + `stick.css`）：保留完整街机 2D 横版 3V3（A/D 移动、W 跳 / 挑射、Shift 冲刺、按住空格 / J 蓄力射门、F / K 传球、S 滑铲、E 换人、P 暂停、M 静音），同样由 `legacy-games.ts` 全屏挂载 `StickGame.mount`，点「退出」销毁实例并回到校园。

入口统一：走到体育场出现金色「卡丁车 · 5 圈道具赛」按钮（羽毛球场仍为「进入 3D 羽毛球对战」）、挑战弹窗四个按钮、以及 URL `?walk=stadium&game=kart|referee|football`（只写 `?game=...` 也会自动前往体育场）；地址栏在比赛期间保留 `game` 参数，退出后清除。`main.ts` 增加 `wk-game-on` 键盘守卫，避免完整版游戏期间 Esc 被校园漫游优先处理。

## 2026-12-24 羽毛球打球引导线 + 校队变强

- **空中球路引导线**：`src/badminton-match.ts` 新增逐帧更新的带状飘带网格（`makeRibbon`，朝向相机的 3D 飘带，端点颜色渐变、可平铺贴地、可虚线），飞行中从羽毛球当前位置沿真实抛物线采样到接球点画成实线并带一个随节奏呼吸的箭头，接球点 → 落点再用虚线延续；已过接球点（漏球）时引导线直接指向落点。颜色随球种变化：低位青 `#7fe6ff`、扣杀橙 `#ffa454`、对手来球黄 `#ffe27a`、我方回球薄荷绿 `#8decce`，与节奏圈 / 落点圈同色系。
- **地面跑位引导线**：来球落点超出接球范围时，从你脚下到该站位的接球点画一条琥珀色脉动贴地线，端点带贴地箭头指向目标点，HUD 副标题同步提示「沿金色引导线跑位 · 后退 S/↓ + 左移 A/←」；到位后自动收起。我方出球时则画一条从击球点到落点的贴地「球路方向」虚线 + 落点箭头（扣杀为橙色），HUD 提示「沿引导线看球路 · 盯住对手的跑位」。暂停 / 换发 / 退出 / 销毁时统一 `hideGuides()` 并在 `dispose()` 里从场景移除全部 3 条飘带与 2 个箭头。
- **校队 AI 加强**（`AI_LEVEL` / `AI_RETURN_CHANCE` / `chooseAiReturn`，均导出便于单测）：移动速度 5.6 → **6.6**、横向覆盖 1.05 → **1.15**、前后覆盖 1.15 → **1.25**；回球概率完美球 0.6 → **0.76**、好球 0.9 → **0.94**、一般球 0.96 → **0.985**、发球 0.92 → **0.96**。回球不再纯随机：按来球类型出球——高点球（高远 / 发球）扣杀 30% / 高远 26% / 吊球 26% / 平抽 18%；平抽快球对抽 42% / 吊网前 30% / 低位挡 28%；低位球与你的扣杀只能低位挡 52% / 平抽 28% / 网前吊 20%（不会反扣）；网前吊球则低位挑后场 48% / 挑高远 30% / 平抽 22%。落点约 58% 打你反方向空档、22% 追身、20% 随机；`doAISwing` 改为先定球路再按球路决定动作（扣杀才起跳、低位 / 接扣杀才压拍），修正原先「动作是扣杀、出球却是高远」的错位。校队发球也更深更快（六成发向你的反方向，z 8.0–9.2、T 1.14–1.28s）。
- 单测见 `tests/badminton-ai-guide.test.ts`（4 项：强度常量与概率、各来球的合法出球分布与数值范围、空档偏好、场内 3 飘带 + 2 箭头的显隐 / 顶点 / 清理）；原有 `tests/badminton-pose.test.ts` 4 项不变。实机冒烟验证扩到 **27 项全过**（新增低位来球青色引导线、不在接球点时的跑位引导、我方出球贴地球路线、扣杀橙色引导线、真实远落点来球的琥珀色跑位线与 HUD 文案）。地址加 `&bmdebug=1` 后新增 `window.__czBadminton.guides()`、`probeGuides(px, pz)`、`forceWideIncoming()`，正常游玩不挂调试钩子。

## 2026-12-24 羽毛球动作重做（起跳扣杀 + 自然低位接球）+ 旁场 NPC 对打

- **动作重做与扣球玩法**：`src/badminton-actor.ts` 的共享姿态驱动 `animateBadmintonActor` 用关键帧区分三种挥拍，纠正了原先「由下往上捞球」的怪异轨迹：`normal` 上手侧身引拍（-2.12）再向前上方挥出收拍；`low` 低位压拍由后下（+0.08）贴地向前上挑（-1.02）；`smash` 起跳后仰把拍高举过顶（-2.62）、向前下方猛扣（-0.42）并落地屈膝缓冲，伴随转体与左手平衡。低位下蹲改为自然弓步（一脚前一脚后、外展收敛、重心只下移 0.11×crouchK、脚底贴地），不再压扁球鞋或劈叉。
- 对战里**可以扣球**：高位来球在完美窗口按空格自动起跳扣杀，也可按 **K / Shift** 或点右下角橙色「扣球」按钮强制起跳下压；低位球按 K 会提示「低位球压拍挑起，不能扣杀」并自动改打低位挑球。扣杀球速快、弧线低平下压（T 0.56–0.68s、H 0.30–0.58），带金白色冲击弧光、镜头震动与专属音效，对手接到高球时也会偶尔起跳扣杀（扣球来球为橙圈，提示压拍挡网）。`src/badminton-match.css` 新增 `.wk-bm-smash` 按钮样式（含手机端适配）。
- **低位球可以接的动作和代码**：`src/badminton-match.ts` 按 `lowIncomingP/A` 与 `lowSwingP/A` 算出 `low/crouch` 目标并阻尼过渡；低位球节奏圈 / 落点圈为青色，成功接起时喷出青色贴地弧光并提示「低位压拍挑球 / 完美低位挑球 / 低位回挡」。完美窗口接起低位球会直接平抽（drive）进攻，好 / 一般窗口继续低位回挡（low）。
- **旁边 NPC 也在打**：`src/badminton-npcs.ts` 在玩家场地左右相邻两片球场（sports-courts 列 1 / 列 3，世界 x = -218.6 / -195.8）各放一对不同配色与号码的球员（羽协 #3、体院 #9、新生 #5、羽协 #8 等），复用同一套球员模型与姿态动画循环「高远 / 低位 / 吊球 / 平抽 / 起跳扣杀」：跑位追球、到位前预生成下一拍并起拍、触球换拍、各自羽毛球与减速抛物线；低位球做弓步压拍、遇到扣杀做压拍挡网、高球也会起跳下压。只在 `start()` 显示、`stop()` 隐藏、`dispose()` 时释放材质与几何，不计分也不干预玩家球权。默认机位即可在画面左右边缘看到旁场球员，拖动画面环看更清楚。
- 单测见 `tests/badminton-pose.test.ts`（4 项，覆盖上手/低位/扣杀三种轨迹与 NPC 循环）；本地实机冒烟含 27 项检查和引导线、跑位提示，地址加 `&bmdebug=1` 后可用 `window.__czBadminton.forceLowIncoming()` / `forceHighIncoming()` / `forceSmashReturn()` / `forceWideIncoming()` / `guides()` / `probeGuides()` 检查姿态、球路与引导线，正常游玩不挂调试钩子。

## 2026-12-24 校园好友互动（聊一聊 · 送份礼物 · 五颗心成为好朋友）

参考抖音「校园漫游」视频，在角色漫游里加入了 9 位可以交谈、送礼的社团好友。每位好友用校园里已有的原创伙伴模型（`src/mascot.ts`）站在对应地点旁，空闲时轻微呼吸，玩家走到 11 米内会转身看过来，靠近到 3.8 米内右下角出现「和好友交谈 [E]」，按 E 或点按钮打开米白色好友卡片：左侧是姓名、社团标签、5 颗好感红心、台词与「聊一聊 空格」「再见 Esc」，右侧是「送份礼物」的三张卡片——1 原味薯片、2 草莓饼干、3 潮卫手记。

| 好友 | 社团 | 地点 | 初始好感 | 偏好礼物 |
| --- | --- | --- | --- | --- |
| 王凯山 | 摄影社 | 牌楼校门 | 3 | 原味薯片 |
| 吕鹏昆 | 读书会 | 图书馆 | 2 | 潮卫手记 |
| 余思远 | 羽毛球社 | 羽毛球场 | 2 | 原味薯片 |
| 周予安 | 篮球社 | 室外球场 | 2 | 原味薯片 |
| 林小满 | 美术社 | 足球场 | 2 | 潮卫手记 |
| 陈知夏 | 音乐社 | 第一饭堂 | 2 | 草莓饼干 |
| 蔡思远 | 电竞社 | 学生宿舍④ | 2 | 原味薯片 |
| 许知夏 | 天文社 | 校名石校门 | 2 | 草莓饼干 |
| 周师傅 | 门卫室 | 教学楼 | 3 | 草莓饼干 |

规则：每位好友第一次「聊一聊」好感 +1，之后每次聊天轮换一句新台词；送礼物时，对方正喜欢的礼物 +2 心，其余礼物 +1 心，卡片上依次显示「选一件送给对方」→「正在递给 XX」→ 递礼时角色挥手蹦跳、面板飘出爱心，随后显示对方的回应；好感点满 5 颗心时卡片提示「已是好朋友」，之后不再收礼，只能聊天（会轮流说专属的好朋友台词）。好感与「是否聊过」保存在浏览器 `localStorage` 的 `chaozhou-campus-friends-v1` 中，刷新后保留；点挑战/小游戏或离开漫游时好友模型随场景复位。

实现见 `src/campus-friends.ts`（好友数据、存档、`createCampusFriends` 的 3D 模型群组与每帧更新、聊天/送礼逻辑、射线拾取）、`src/campus-friends-ui.ts`（好友卡片面板、飘心与提示、空格/E/1-3/Esc 键位）、`src/campus-friends.css`（卡片与动画样式）。接入点：`src/walk-places.ts` 的 `Activity` 增加 `'friend'`、`WalkStatus` 增加 `friend`；`src/walk-scene.ts` 创建 `friends`、在 `step` 里更新并上报最近好友，活动判定里好友优先于迎新/售卖机等地点活动（仍低于猫咪、投篮、闸机保安等具体互动）；`src/world.ts` 暴露 `friends`；`src/walk-ui.ts` 挂载好友面板、在 `interact()`/`command('friend')` 打开卡片、互动按钮文案补充「和好友交谈」；操作说明弹窗新增好友玩法说明。单测见 `tests/campus-friends.test.ts`。

[去牌楼校门找王凯山聊聊](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=main-gate)、[去图书馆找吕鹏昆](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=library)。

## 2026-12-24 羽毛球球员模型升级（圆润卡通运动风）

3D 羽毛球对战里的两名方块球员已换成 `src/badminton-actor.ts` 的卡通球员模型（`createBadmintonActor`，返回结构仍为 `root / body / armL / armR / legL / legR`，跑动摆臂、挥拍、倾斜动画与旧版通用）。头、耳朵、眼白/瞳孔/高光、眉毛、鼻子、微笑嘴、腮红俱全；黄衣 7 号「潮卫」黑短发，白衣 11 号「校队」橙色马尾；球衣有衣领、袖口、护腕、下摆、队徽，短裤有裤脚滚边与侧裤线，白袜带条纹、厚底球鞋；球拍重做为握把 + 底盖 + 拍杆 + 三通 + 椭圆拍框 + 拍线网格 + 半透明拍面。号码和队名用 `CanvasTexture` 贴在球衣背面和胸前（`src/badminton-match.ts` 只在开赛时创建，不影响其它玩法）。

## 2026-12-24 羽毛球升级为 3D 完整版（直接在当前球场里对战）

走到羽毛球场（或直接打开 `?walk=badminton-court`）后，屏幕下方会出现金色的「进入 3D 羽毛球对战」按钮；也可以点右上角旗帜，从「校园挑战 → 羽毛球对战」进入。比赛直接发生在校园原本建好的室外羽毛球场（`src/sports-courts.ts` 3 号列）里，保留球场、球网、围网、灯杆与教学楼实景，不再另建场景，也不再使用覆盖层 iframe（旧的 `public/mini-games/` 覆盖层方案已移除）。

实现见 `src/badminton-match.ts` 与 `src/badminton-match.css`：复用 `world.ts` 的 three 场景和相机，只往场景里添加两名方块球员（黄衣你方、白衣校队）、羽毛球、节奏圈/落点圈与地面阴影；机位锁定在己方发球线后方并随前后跑位推拉。`world.ts` 主循环里由 `badmintonMatch.update(delta)` 推进状态机、`applyCamera(camera)` 接管镜头，并新增 `startBadmintonMatch / stopBadmintonMatch / badmintonMatchActive` 接口（退出时把相机焦距恢复为当前视图原本的值）。`walk-ui.ts` 负责三个入口：场地附近的 `.wk-arena-entry` 金色按钮、挑战弹窗里的「羽毛球对战」、以及 URL `?game=badminton` 直接开赛；对战期间给 `body` 加 `wk-bm-on` 隐藏漫游 HUD，退出后自动恢复。

操作与规则：A/D 左右、W 上前、S 后退（或左下方向键），空格 / J / 点「挥拍」发球与挥拍；绿圈收拢到最小时为完美窗口，黄圈提示你回球后对手的接球点。含低位球（青圈，压低拍面）、完美/好球/普通三档回球、按上一分输赢决定发球方、先到 21 分结算（再来一局 / 返回校园），支持 P 暂停、M 静音、Esc 暂停或退出，以及触屏方向键与挥拍按钮。比赛中在画面上拖动即可围绕球员 360° 环看校园、上下拖动调整俯仰（向上看天/楼、向下俯视球场），滚轮或双指缩放拉近拉远；双击画面、按 R 或从暂停菜单点「视角回正」可恢复发球线后的默认机位。拖动视角时不会带动校园漫游镜头，退出比赛后漫游视角保持原样。其余三个小游戏随后也已迁移为完整版，见上一节。

[直接进入 3D 羽毛球对战](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=badminton-court&game=badminton)。

## 2026-12-23 雪景 2v2 雪仗

选择「雪仗 2v2」后会在校园室外篮球场铺上厚雪，角色会换上冬帽和围巾，地面目标圈标出双方位置。按住 X 或长按「投雪球」可以连续投掷，按 R 捏一组新雪球。命中时会有更明显的雪花爆散、冲击环、对手后仰和短暂硬直，比分弹字与准星脉冲确认命中。被击中时会有镜头震动、红色边缘闪光和手机震动。90 秒内与队友迎战两名对手，先得 12 分获胜。

[直接开始雪仗](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=courts&weather=snow&game=snowball)。

## 独立校园破坏模式

在「角色漫游 → 校园挑战」里选择「校园破坏模式」，从牌楼校门附近开始。角色转向并托住跟随肩部的武器，瞄准与第三人称镜头同步。可选肩载火箭或加特林，按住 J 或长按开火按钮连续发射，鼠标点击画面也可单发。命中会产生火花或强闪、火球、上升黑烟、墙面焦痕与飞散碎块。火箭重击三次可使建筑坍塌，加特林以较快射速持续削减结构耐久。碎块受重力影响落地。退出挑战或离开漫游时，校园建筑恢复原样。电脑可直接试玩，手机可长按开火按钮。

[直接进入校园破坏模式](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=main-gate&game=demolition)。雪仗和校园破坏是两个独立挑战，结束破坏模式不会改变雪仗规则。

## 2026-12-23 宿舍午饭追捕

在角色漫游右上角打开校园挑战，选择「宿舍午饭追捕」。任务会把你带到学生宿舍④外的外卖架，订单尾号为 9527，餐品为香汁排骨饭。外卖送达后会出现偷餐 NPC 并沿宿舍外侧逃跑。用 WASD 和 Shift 奔跑追上他，靠近后按 E 抓捕。NPC 出现后有 18 秒可追捕，成功会找回餐品，超时则任务失败。

[从学生宿舍④开始漫游](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=dorm-4)。也可以走到外卖架旁，按 E 开始挑战。

## 全校地图与猫咪

[打开全校地图](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=library&map=1)。在沙盘点「全校地图」，在角色漫游点圆形小地图，或按 M。蓝色箭头表示角色位置和朝向。用加减按钮或滚轮缩放，放大后拖动浏览，点「全校」回到总览。

橙色猫爪旁的数字表示该区域的猫咪数量。点猫爪展开名字，选中后点「去找它」直达。也可从猫咪图鉴点「地图」定位。搜索支持猫咪名字、别名、校园地点和楼号。地图中的 25 只猫按漫游场景布置，不提供现实中的实时定位。

### 四只新猫咪模型

已将新模型接入校园漫游和猫咪图鉴，名字牌仍对应原名册。韩俊、呆呆、小橘和黄尾白使用 `src/assets/cats/` 中的 GLB 模型，其余猫咪继续使用项目原有模型。靠近猫后按 E 或点「给猫咪喂食」：猫咪会转身面向你，面前弹出盛着猫粮和小鱼干的陶瓷碗，依次完成**嗅闻 → 埋头大口吃（碗轻颤、猫粮堆变小、碎屑蹦出）→ 舔嘴抬头 → 心满意足蹦跳并冒出爱心**，共约 2.4 秒；侧边同步显示闻食/进食状态和进度条。按 Q 或点「轻抚」：猫咪歪头、整只往你手边蹭、呼噜微颤、尾巴大幅摇摆并冒出三颗爱心，约 1.65 秒。正在吃饭时按 Q 不会打断它。

这四个 GLB 是单网格静态模型，没有骨骼或动画片段。游戏在 `src/cat-pose.ts` 里用按顶点权重计算的软体姿态（头颈弯曲、尾巴绕尾根甩动、耳朵抖动、全身前倾侧倾、脚底锚定的挤压拉伸、小跳与呼噜微颤）注入到模型材质和阴影深度材质中，因此不依赖骨骼也能让 GLB 猫咪低头吃饭、歪身蹭手；其余程序化猫咪在 `src/cat-model.ts` 中走同一套喂食/抚摸时间线（闭眼享受、耳朵压平、尾巴快摇）。可在漫游中查看[韩俊](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=cat-han-jun)、[呆呆](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=cat-dai-dai)、[小橘](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=cat-xiao-ju)和[黄尾白](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=cat-huang-wei-bai)。

### 猫咪自动散步与猫条

全部 25 只校园猫咪（四只 GLB 猫与程序化猫使用同一套漫游）都会自己沿椭圆路线慢慢散步，走完一圈后停下来东张西望，再蹲伏歇一会儿，30 秒一个周期；GLB 猫的碎步通过同套软体姿态着色器的小跳、侧摆和尾巴摇摆表现，不再限制在猫站附近很小的范围里。

在漫游中按 T 或点右侧暖橘色的「猫条」按钮即可拿出一根猫条（按钮带剩余时间进度条）：22 米内、不在吃饭/被抚摸中的猫咪会从自己的位置小跑过来（最高约 2.3 米/秒，贴着玩家实时位置追过来），围到玩家身侧或视野前方的站位上，仰头、眯眼、伸头一下下舔猫条，尾巴开心地甩动。玩家走动或转动视角时站位会跟着转，猫咪会小跑着换位；被吸引来的猫咪同样可以按 E 喂食、按 Q 轻抚，互动结束后继续舔或自己走回原处。猫条约 16 秒后失效，猫咪收起舔食姿态、走回自己的猫站，再恢复自动散步。第三人称时猫咪排在玩家两侧偏前（避免被角色挡住），第一人称时收拢到视野正前方。相关实现位于 `src/campus-cats.ts`（漫游、吸引状态机、站位与猫条 API）、`src/cat-model.ts` / `src/cat-assets.ts` / `src/cat-pose.ts`（舔猫条动画）、`src/walk-scene.ts`（手持猫条、猫条动画与 API）、`src/walk-ui.ts` / `src/walk.css`（猫条按钮与倒计时）、`src/walk-places.ts`（`WalkStatus.catTreat`）。单测见 `tests/campus-interactions.test.ts` 中的「lets every cat stroll on its own」「attracts nearby cats with a cat treat」。

## 2026-12-23 航拍细节与机位复核

- 图书馆弧形入口加入半透明玻璃雨棚及 11 根斜向钢支撑。支撑截面与材质透明度按航拍比例估算。
- 河道绿化按航拍画面复核，靠道路一岸较密，对岸保留开阔草地和较疏树木。桥梁与路口仍保持通畅。
- 原有足球场俯瞰保留，新增贴近草坪的暮色看台机位。校名石近景也保留，并新增显示更完整进校轴线的傍晚机位。
- 参考画面、空间位置和比例均来自不同日期与焦段的航拍，模型不代表实测数据。
- 更新了 12 张 2560 × 1440 航拍机位图集，包含新增的两张机位。渲染图集属于单独的本地输出，不包含在源码仓库中。

复核机位可在沙盘打开「航拍机位」，或本机预览时直接查看 `/?shot=stadium-evening`、`/?shot=gate-context` 和 `/?shot=library`。

## 2026-12-24 三种载具（电动车 / 自行车 / 敞篷汽车）

在保留原有电动车的基础上，新增自行车与敞篷校园汽车，三者共用同一套驾驶状态、碰撞探测、镜头与 HUD。

- **切换与上车**：步行时按 `1` / `2` / `3` 或点右上角载具胶囊先选车，再按 `F`（或大按钮）上车；骑行中按 `1` / `2` / `3` 或点胶囊会**原地换车**，位置、朝向与镜头保持连续，速度按新车型的加速档位等比换算，不会突然窜出或传送。再按 `F` 原地下车收车。传送或重新进入漫游后仍记得上次选择的载具。地址栏支持 `?ride=1&vehicle=bicycle|car` 深链恢复。
- **操控差异**：`src/vehicles.ts` 的 `vehicleSpecs` 为每种车单独配置极速 / 加速 / 刹车 / 倒车 / 转向率 / 车身前后碰撞探针 / 侧倾 / 镜头高度距离 / 阴影尺寸 / 头灯位置。自行车最轻最慢、转向最灵活；汽车最快、转弯半径最大、保险杠探针最长；电动车居中。夜间头灯方向随各自转向角摆动。
- **角色适配**：校园实际使用的吉祥物角色通过 `src/mascot-riding.ts` 把短四肢做「橡皮管式」拉伸，手精确落在车把或方向盘九点/三点位置、脚落在踏板 / 脚踏 / 脚踏板 / 脚踏坑；`src/mascot.ts` 增加可拉伸的 arm/leg skin 节点，走路时自动复位，不影响原有步行动画。电动车与自行车行驶时腿部随车速摆动 / 踩踏，速度归零时相位同步停止，并有一只脚落地支撑；自行车曲柄、脚踏板与角色脚部共用 `bicycleRig` 的同一相位。汽车保持坐姿不戴头盔，手部与车辆 `car-steering-spinner` 使用同一转向角；电动车与自行车自动戴头盔。
- **平滑衔接**：换车时 `capture()` / `finish()` 缓存所有相关节点并用 0.42 秒 smoothstep 插值，叠加小幅上抬避免穿过座椅；场景侧只切换可见车辆并重置新车车轮/曲柄相位，镜头高度、距离与阴影尺寸用 damp 平滑过渡。
- **HUD 与任务**：`src/walk-ui.ts` 的三向选择器、主按钮图标与文案、`WalkStatus.vehicle` 状态上报同步当前载具；汽车行驶时速度档显示「驾驶」。「校园配送」挑战仍限定电动车，启动时会自动选并骑上电动车。

模型与动画实现见 `src/vehicles.ts`、`src/vehicle-parts.ts`、`src/bicycle.ts`、`src/car.ts`、`src/mascot-riding.ts`、`src/free-view.ts`、`src/walk-scene.ts`、`src/world.ts`、`src/icons.ts`、`src/walk-ui.ts` / `src/walk.css`、`src/main.ts`。`src/student.ts` 的详细学生模型（仅供单测引用）也做了同样的三载具姿态适配。专项单测见 `tests/vehicles.test.ts`、`tests/vehicle-models.test.ts`、`tests/vehicle-riders.test.ts`（共 23 项），覆盖选车/换车、各车模型车轮与转向、曲柄与踩踏同步、手脚锚点、头盔显隐、平滑过渡与资源释放。

[直接骑电动车](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=stadium&weather=snow&ride=1)、[直接骑自行车](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=stadium&ride=1&vehicle=bicycle)、[直接开汽车](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=stadium&ride=1&vehicle=car)。

## 2026-12-22 电动车

在沙盘或角色漫游中按 F 骑上电动车，再按 F 原地下车收车。也可以在漫游画面点击右上角「电动车」。[从雪景足球场开始试骑](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=stadium&weather=snow&ride=1)。

- W 前进，S 减速后倒车，A / D 转向，Shift 加速，按住空格刹车。V 切换跟随和第一人称，拖动画面可以环看。
- 手机用摇杆控制速度和转向，按住右侧红色按钮刹车。车速按模型比例估算。
- 打开手册或切换窗口时停车。选择地点直达、与迎新志愿者互动、买东西或射门时会自动下车。

## 2026-12-23 校园挑战

角色漫游右上角的旗帜按钮可开始校园挑战。选择「投篮王」会前往室外篮球场，连续投 5 次并命中至少 3 球。看力度条进入绿色区域时按 E 或点投篮，球会飞向现有篮筐并显示命中结果。

### 投篮王 2.0（手感投篮）

站在篮下的发光投篮圈里，出手前会有一串虚线圆弧随力度条实时摆动，提前显示球会飞到哪里；力度条中间多出一小格金色完美区，按 E 时指针落在金格里就是「完美空心球」。出手时角色会双手举球过顶、压腕跟随，球沿抛物线飞向篮筐，进球时篮网晃动、篮筐下泛起金色光环和碎星；球随后穿过篮网落地弹一下再滑回手里。力度过小会磕前沿、过大会打后铁/篮板，球弹回场地后再弹地一次，并有对应的擦筐音效。HUD 增加连击、完美次数、力度区间提示与实时音效（出手、打铁、普通进球、空心球各一种合成音），结算时列出完美次数和最高连击。reduced-motion 模式下力度固定为完美值，不旋转球、不抖网、不放特效，但虚线弧仍然保留。

实现见 `src/basketball.ts`（八片拼皮球体、可晃动篮网、投篮点光圈、12 点轨迹预览、空心光环碎星、出手时一次性算好的飞行/穿网/落地/弹起/归位解析轨迹）、`src/basketball-sound.ts`（WebAudio 合成音效）、`src/walk-scene.ts`（`shootAnimTime` 驱动的投篮手臂动画）、`src/walk-ui.ts` / `src/walk.css`（HUD 与力度条金色区）、`src/walk-places.ts`（`WalkStatus.basketball` 扩展为 `BasketballState`）。单测见 `tests/basketball.test.ts`。

「校园配送」从第一饭堂取货，骑电动车经过图书馆桥头和中轴道路，最后抵达牌楼校门。任务限时 75 秒，HUD 会提示下一站和剩余时间。下车时计时暂停，完成时间在本次页面体验中保留为最佳成绩。

选择「雪仗 2v2」会自动开启下雪并前往室外篮球场。90 秒内和队友迎战两名对手，先得 12 分获胜。按住 X 或长按「投雪球」可连续投掷，按 R 补充雪球，WASD 移动并可跳跃。手机使用投雪球按钮和左侧摇杆。[直接开始雪仗](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=courts&weather=snow&game=snowball)。比分仅保存在当前页面体验中。

## 2026-12-22 角色漫游、迎新和第一饭堂

点击沙盘的「角色漫游」，从牌楼校门开始。默认镜头跟随背书包的学生，点右上角的「第一人称」或按 V 切换视角。电脑用 WASD 或方向键走动，Shift 奔跑，空格跳跃，鼠标拖动转头。手机用左侧摇杆移动，推到底奔跑，拖动画面转头，点右侧箭头跳跃。

- [牌楼校门迎新](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=main-gate&weather=snow)和[校名石校门迎新](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=gate)都有学长学姐挥手。点人物、点互动按钮或按 E 回礼，可从对话直达饭堂。
- [第一饭堂](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=canteen-1)的售卖机在室外廊下。靠近后点机器或按 E，选商品并确认购买。每次打开网页有 20 枚虚拟校园币，购买后在校园手册中查看背包。刷新网页或在机器里选择「重置体验」会清空购物记录并恢复初始余额。
- 点击圆形小地图、「校园手册」或按 M，可直达原有 28 个地点和景观山。距离按模型估算。[足球场](https://2678178623-ux.github.io/chaozhou-health-campus/?walk=stadium&weather=snow)设有射门小游戏。右上角相机可保存不带操作栏的画面。
- 沙盘目录也可搜索「迎新」「第一饭堂」「售卖机」，点地点详情里的按钮进入。校门迎新、售卖机和商品均为模拟内容。没有真实支付、账号或联网存档。

发布后可通过上述网站链接体验。三维漫游需要浏览器支持 WebGL 2。

## 2026-12-22 雪景

在顶部点击「下雪」，再次点击即可放晴。「下雨」与「下雪」互相切换。拖动时间条或选择白天、夕阳、夜晚可以保留天气。航拍机位下方也有雪花开关，切换机位保留雪景，返回沙盘恢复进入前的时间与天气。开启系统的减少动态效果时，雪花保持静止，屋顶、树冠、草地等表面的积雪仍然可见。

本机预览运行时可直达[雪夜图书馆](https://2678178623-ux.github.io/chaozhou-health-campus/?shot=night&weather=snow)、[白天图书馆](https://2678178623-ux.github.io/chaozhou-health-campus/?shot=library&weather=snow)和[雪景全校总览](https://2678178623-ux.github.io/chaozhou-health-campus/?weather=snow)。离线 HTML 可直接用顶部按钮切换。雪景为三维模拟。

## 2026-12-21 航拍对照版

在原沙盘右侧工具栏点击相机图标「航拍机位」，选择图书馆中轴、学术交流中心、教学楼连廊、水岸实训区、室外球场、田径场与看台、景观山步道、校名石与培训中心、牌楼暮色或桥头夜景。可拖动旋转、缩放、切换昼夜。「返回沙盘」或 Esc 恢复原时刻、天气和标牌设置，回到全校总览。

- 发布后的站点地址为 [云上校园 GitHub Pages](https://2678178623-ux.github.io/chaozhou-health-campus/)。如首次发布尚未完成，请在仓库 Actions 页面查看工作流状态。
- 离线单文件沙盘和高清渲染图集是独立的本地输出，本源码仓库不包含这些交付物。
- 六份视频对照记录用于关键帧和楼号校正。原始视频与抽帧属于本地参考资料，不随 GitHub 部署包发布。

网页使用用户提供的学校校徽，展示校训“向上、向善、从严、从实”，并配有对应浏览器与移动端图标。校徽原图和来源记录留在本地参考资料中，网页使用的图标资源随项目发布。当前发布说明见 `docs/github-pages-deploy.md`。

当前有 28 处可选地点，每处都有楼名标牌、总平图编号（室外球场除外）和真实照片。提供分类搜索、点选定位、可暂停漫游，以及白天/夕阳/夜晚预设和 24 小时时间条；下雨独立切换。光照、天空、路灯和窗光随时间连续变化，雨景表现雨丝、湿润道路与阴天光照。景观山按最新实拍调整为折线步道、台阶与两处矩形平台。原“实景全景”功能及网页资源已移除，原始参考资料仍保留在归档中。

新增夕阳柔和光晕与夜空星星，随时间逐渐出现，雨天由阴云遮蔽。校园道路上分布行走人物；点击建筑或校园地面会沿弧线转动镜头，随后绕目标缓慢环看，可点击“暂停环绕”或拖动接管，地面定位显示模型坐标。坐标为模型内部单位。系统开启“减少动态效果”时，人物和星星保持静态，镜头直接定位。

## 本地运行

需要 Node.js 22.12 或更新的 LTS 版本。

```sh
npm install
npm run dev
```

开发预览通常为 http://127.0.0.1:5173/ 。生成并预览静态网页：

```sh
npm run build
npm run preview
```

生产预览地址会由 Vite 在终端显示，输出目录为 `dist/`。修改源文件后重新构建即可更新预览。

## 浏览方式

- 拖动旋转、滚轮缩放、右键平移；触屏可单指旋转、双指缩放与平移。
- 在目录中选择地点，或直接点选模型和标签。目录数字固定对应新总平图编号，室外球场无独立图示编号，显示圆点。
- 支持名称、圈号或普通数字搜索，例如“实训楼5”；按 `/` 聚焦搜索。
- 详情中的“查看实拍”可放大照片。照片说明区分独立建筑照片和区域航拍。
- 顶部可切换“白天”“夕阳”“夜晚”，拖动时间条按 15 分钟调整 00:00–24:00。不同时间都可选择“下雨”或“下雪”。
- 每处地点上方显示完整名称和图示编号；可直接点选楼名。标签开关和分类同时作用于标牌，小屏总览中较密集的楼名可放大查看。
- 漫游可开始、暂停、继续及结束，手动移动视角或选择其他地点会中断漫游。
- 航拍卡片提供校园鸟瞰、俯瞰核对、景观山路径和楼号平面图四种参考。`Esc` 关闭当前浮层。
- 手机底部提供“横屏浏览”，点击后立即切换网页横向布局，也可直接横置手机。横屏有独立布局，目录和详情可滚动；时间条使用44像素触摸区域，拖动方向随画面旋转，支持沿轨道点选和连续拖动。
- 足球场和室外球场均有夜间泛光照明，随时间条渐亮；足球场跑道外设有升旗台。景观山标有名称，并在原有平台上增加座椅、护栏和休息台。
- 校园道路、景观山步道、校外道路与入口车道沿线布置路灯；校门外马路通过坡道接西侧道路。这些新增设施的位置与尺度为用户要求的视觉示意。

不支持 WebGL 或图形上下文丢失时自动使用航拍导览。也可访问 `?view=aerial` 使用航拍模式，仍可搜索地点、打开详情和放大照片；环境按钮在该模式禁用。

## 自主参观

顶部提供「环绕查看」「角色漫游」「自由飞行」。角色漫游包含跟随与第一人称两种视角。自由飞行使用 WASD 或方向键移动，拖动转头，Shift 加速，Q / E 下降或上升。手机可按住方向和升降按钮移动。

退出参观或按 Esc 恢复进入前的视角。打开照片或说明、切换窗口或取消触控会停止持续移动。角色漫游可自由穿过建筑与地图边界，建筑没有室内模型；自由飞行同样可穿越建筑外壳。

## 数据和来源

建筑正式名称、编号及照片配置在 `src/data.ts`。每个地点有 `image` 和 `photoCaption`。原始总平图与完整来源清单保留在本地参考资料中，网页使用的派生照片位于 `public/media/`。

全校航拍中缺少清晰门牌的宿舍使用对应生活组团照片，编号依据总平图对照，照片说明不会将其描述为已核实的单栋立面。新图中的36号文字被遮挡，未猜测名称。尚未单独建模的垃圾站、门卫室、设备房及风雨连廊未额外加入地点目录。

本地参考资料归档了最初来源、航拍视频、抽帧和派生清单。约 2.1 GB 的补充原始素材不进入网页构建，也不纳入 GitHub 部署包。

普通图片处理与补充航拍核验：

```sh
python -m pip install Pillow imageio-ffmpeg
python scripts/prepare-assets.py
python scripts/prepare-aerials.py --verify-only
```

补充帧观察与照片处理清单属于本地档案。重新生成相关照片需要本地原始素材。当前状态和发布准备分别见 `docs/latest-project-summary.md` 与 `docs/github-pages-deploy.md`。

## 代码

| 文件 | 职责 |
| --- | --- |
| `src/main.ts`、`src/ui.ts`、`src/style.css` | 目录、详情、照片对照、环境控件和响应式界面 |
| `src/data.ts`、`src/types.ts` | 地点名称、图示编号、照片和漫游站点 |
| `src/environment.ts` | 24 小时光照与天空配色插值、雨丝批次与天气生命周期 |
| `src/sky.ts`、`src/pedestrians.ts` | 夕阳光晕、星空、沿实际道路行走的实例化人物 |
| `src/cat-assets.ts`、`src/cat-pose.ts`、`src/cat-model.ts`、`src/campus-cats.ts` | GLB 猫咪加载、软体姿态变形、程序化猫咪、校园漫游、名字牌和喂食/抚摸互动 |
| `src/viewpoints.ts`、`src/ground-shade.ts`、`src/surfaces.ts` | 航拍机位、树下与楼脚阴影、材质细节 |
| `src/media.ts`、`scripts/build-offline.mjs` | 照片路径和离线版打包 |
| `src/building-labels.ts` | 屋顶楼名、编号、分类/选中状态、可见标牌拾取与资源释放 |
| `src/world.ts`、`src/camera.ts`、`src/free-view.ts`、`src/viewport.ts` | 相机、光照、拾取、渲染和跨尺寸镜头适配 |
| `src/campus.ts`、`src/buildings.ts` | 校园组装、建筑几何与资源释放 |
| `src/landscape.ts` | 地形、道路、水渠、植被、路灯与夜间光晕 |
| `src/experience.ts` | 漫游状态和镜头插值 |

运行 `npm test` 验证数据、几何、交互和资源生命周期，`npm run build` 检查类型及生产构建。运行时只加载本地脚本和照片，不请求第三方地图、模型或图像接口。

模型表达建筑与空间关系，坐标、尺寸、层数和标高仍为视觉估计；图片可用作对照，模型并非测绘成果。原始资料权利归其原权利人。

最新位置校正：第一食堂位于图书馆靠学生宿舍一侧；原校门补通校内外车道。图书馆凸弧前的桥头广场设三杆升旗台，道路沿桥头轴线接新增“牌楼校门”，门前道路向两侧延伸并接回校园外围道路。牌楼入口位置由用户确认，未编造总平图编号。补充视频和原始模型反馈截图只保留在本地参考档案。
