# 星途 (STARWARD) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or parallel module implementation to execute this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建完整可玩、桌面与 iPad 触控双端完美适配、零零件适配 Bug 的 2D 蓝图扁平写实网页航天模拟游戏《星途 / STARWARD》。

**Architecture:** 采用 TypeScript + React 19 + Zustand + 双层高 DPI 原生 Canvas 2D（含离屏 LRU 烘焙缓存与叠加发光层）+ Web Audio API 程序化合成架构。所有 195 个零件由单一几何配方数据源生成外形、节点、碰撞多边形与物理属性；物理引擎在近地大气采用刚体+气动热力学数值积分，在非推进/高倍加速时切换至精确 2D 开普勒拼接圆锥曲线（Patched Conics）解析轨道。

**Tech Stack:** TypeScript 5.7, Vite 6, React 19, Zustand 5, HTML5 Canvas 2D, Web Audio API, Vitest 2.

**Spec:** `docs/art-spec/00_总览与开发路线.md` 至 `docs/art-spec/11_交接指南与验收场景.md`（冲突优先级见 `11` 第 2 节：零件尺寸 `07 > 02`，特效数值 `10 > 04`，界面布局 `05 > 01`，地形高度乘以 `08` 系数 `k`）。

## Global Constraints

- 尺寸档位锁定：`XS=0.625m`, `S=1.25m`, `M=2.5m`, `L=3.75m`, `XL=5.0m`, `XXL=7.5m`, `P2=1.5m`, `R=径向`。任何堆叠节点处外形宽度必须精确等于档位直径（误差 `0.000m`）。
- 圆柱五段光锁定在左上光源（`0.00-0.04-0.18-0.26-0.34-0.62-0.92-1.00` + 右侧 1px 18% 白边光），镜像件只翻转几何形状，五段光始终保持在左侧。
- 节点处向外多画 `0.5` 屏幕像素防 WebGL/Canvas 抗锯齿漏光，并盖 `1px rgba(0,0,0,0.22)` 接缝线。
- 所有可点击控件热区 `>= 44×44 px`，在 `1920×1080`、`1180×820`、`1080×810`（iPad 9）、`1133×744`（iPad mini）横屏画布下无重叠、无截断；竖屏显示旋转提示并自动暂停。
- 绝不使用 Emoji 充当 UI 图标，绝不使用 SFS / KSP 或真实国家/机构标志。

## Review Focus

- 可调燃料箱在任意档位（XS~XXL）、任意长度（0.5m~24m）及锥形顶底档位切换时，顶底堆叠节点坐标与宽度是否始终精确匹配外形边界且重心/质量/油量同步更新。
- 10,000 枚随机拼装火箭（含多联转接器、径向分离器、对称助推器）在发射、重力转弯、级间分离过程中是否零 `NaN`、零出生自碰撞爆炸、分离后零幽灵连接。
- 地球与其余 25 个天体在 `0° / 360°` 闭合处是否存在地形高度跳变或渲染裂缝，高海拔/远距离下浮动原点是否完全消除浮点抖动。
- 高倍时间加速（100×~100,000×）跨越大气边界或月球/行星引力范围（SOI）时，开普勒轨道切换是否平滑守恒且标题卡不反复闪烁。
- iPad `1080×810` 与 `1133×744` 分辨率下，组装车间拖拽手指 48px 防遮挡偏移、2.5× 节点放大镜、飞行长按 0.3s 分级按钮及地图机动节点 44px 手柄是否灵敏无遮挡。

---

### Task 1: 全局类型系统与单一数据源几何构建器
- Files: `src/types/*.ts`, `src/data/parts/geometryBuilder.ts`
- Tests: `tests/geometryBuilder.test.ts`

### Task 2: 195 个完整零件库（含 SFS 级工程参数、科普介绍、可调燃料箱与 12 款预设蓝图）
- Files: `src/data/parts/*.ts`, `src/data/career/starterBlueprints.ts`
- Tests: `tests/partsCatalog.test.ts`

### Task 3: 26 个太阳系天体、地球 67 地貌区 & 45 地标、外星 85+ 知名地形、剖面采样器与 8 大彩蛋
- Files: `src/data/celestials/*.ts`
- Tests: `tests/celestials.test.ts`

### Task 4: 生涯数据层（9 层 46 节点科技树、7 机构合同生成器、科学实验报告库、奖章与宇航员生成）
- Files: `src/data/career/*.ts`
- Tests: `tests/careerData.test.ts`

### Task 5: 核心引擎（蓝图吸附与分级 ΔV 计算、2D 开普勒拼接圆锥轨道、刚体气动热力学物理、标题卡状态机、Web Audio 音效）
- Files: `src/engine/*.ts`
- Tests: `tests/orbitAndPhysics.test.ts`, `tests/tenThousandRockets.test.ts`

### Task 6: 程序化矢量渲染引擎（五段光材质、195 零件 5 级 LOD 烘焙、圆周地形岩层水体、流动尾焰粒子再入光罩、赤道星港全景、轨道地图）
- Files: `src/renderer/*.ts`
- Tests: `tests/rendererSmoke.test.ts`

### Task 7: 原创 SVG 图标库、09 界面组件库、全场景界面（主菜单、航天中心、组装车间、飞行 HUD、地图、图鉴、科技树、教程、iPad 适配）
- Files: `src/components/**/*.tsx`, `src/store/gameStore.ts`, `src/App.tsx`, `src/index.css`
- Verification: `npm run build` & `npm test`

### Task 8: 三轮独立全面复核与多分辨率浏览器实机验收
- Artifacts: 复核报告与实机截图检查（1920×1080, 1180×820, 1080×810, 1133×744）
