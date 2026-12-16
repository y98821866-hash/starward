/**
 * 全太阳系天体远观 3D 正交黑白线稿与疏密白点球面渲染器（Orthographic Wireframe & Stipple Globe Renderer）
 *
 * 解决此前彩色时代扇形 biomes 与几个粗暴几何 ellipse 在黑白线稿层下变成「切西瓜放射线 + 怪椭圆圈」的问题：
 *  - 地球 (Earth)：3D 球面正交投影真实七大洲与主要群岛海岸线轮廓（欧亚大陆含中国海岸线/日本/东南亚/印度/阿拉伯/欧洲、
 *    非洲+马达加斯加、澳大利亚+新西兰、南北美洲、格陵兰、南极洲）+ 30° 球面经纬虚线网 + 疏密白点气旋云带 + 真实都市夜面微星点；
 *  - 月球 (Moon)：风暴洋/雨海/静海/澄海/危海真实不规则月海海岸轮廓 + 第谷/哥白尼/开普勒双圈环形山与散点辐射纹；
 *  - 火星 (Mars)：横贯赤道的水手号大峡谷分叉裂谷线 + 奥林帕斯山与塔尔西斯三火山破火山口同心环 + 南北极螺旋冰冠；
 *  - 木星/土星 (Jupiter/Saturn)：沿 3D 球面纬度弯曲的纬向急流波纹云带线 + 大红斑气旋同心涡旋眼；
 *  - 其他行星与冰卫星：各自标志性的天文线稿地貌（冥王星汤博之心、木卫二冰裂双脊线、土卫二南极虎纹喷流散点、水星卡洛里多环盆地等）。
 */

import { CelestialBody } from '../types';
import { CloudGenus, drawVolumetricCloudSprite } from './cloudAtlas';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

/**
 * 真实地球大陆与主要岛屿经纬度海岸线轮廓 [lonDeg (-180..180), latDeg (-90..90)][]
 * 精选高辨识度地理特征折线，在任意球面自转相位下均可一眼认出地球。
 */
const EARTH_COASTLINE_POLYS: [number, number][][] = [
  // 1. 欧亚大陆主海岸线（加密海岸曲率，消除中东/印度/东亚折线生硬角）
  [
    [-9, 37], [-9, 43], [-4, 43.5], [-1.5, 43.5], [-4.5, 48.3], [-1, 49.5], [2, 51], [5, 53], [8.5, 54.5],
    [8.5, 57], [10.5, 57.5], [10, 59.5], [5, 60.5], [5.5, 62.5], [10, 64], [15, 68], [20, 70], [28, 71],
    [36, 69], [41, 67], [44, 68.5], [54, 68.5], [60, 70], [68, 73], [75, 72.5], [85, 74], [95, 76],
    [105, 77.5], [114, 74], [126, 73], [138, 71.5], [150, 71], [162, 69.5], [174, 67.5], [179, 65.5],
    [172, 61], [164, 59], [162, 55], [157, 51], [156.5, 53], [160, 57], [155, 59.5], [147, 59.3],
    [141, 54.5], [140, 50], [136, 45.5], [131.5, 43], [129, 39], [129.4, 35.2], [126.5, 34.8], [126.2, 37.5],
    [124.3, 39.8], [121.5, 38.9], [119.5, 40], [117.8, 38.8], [119, 37.5], [122.5, 37.4], [120.4, 36],
    [119.5, 34.5], [121.8, 31.5], [121.6, 29.8], [120.5, 27.5], [118.5, 24.5], [116.5, 23], [114.2, 22.3],
    [111, 21.4], [109.8, 20.2], [108.5, 21.5], [106.6, 20.8], [105.8, 18.5], [108.3, 16], [109.3, 12.5],
    [107, 10.3], [104.8, 8.7], [103, 11.5], [100.6, 13.5], [99.3, 9.2], [102.3, 4], [103.8, 1.3],
    [101.2, 2.8], [98.4, 7.8], [98, 12], [96.5, 16.2], [94.3, 18], [92.2, 21.2], [89.5, 21.8],
    [87, 21], [85.2, 19.5], [82.2, 16.8], [80.2, 13], [79.5, 10], [77.5, 8.1], [76.2, 10], [74.8, 13],
    [73, 18.5], [72.6, 21.5], [69, 22.5], [67, 24.8], [62, 25.2], [57, 25.8], [56.3, 26.5], [53, 26.8],
    [50.2, 29.5], [48.5, 29.8], [50, 26.5], [51.5, 24.5], [54.5, 24.4], [58.8, 22.5], [56, 19],
    [52, 16.5], [48, 14], [43.5, 12.7], [42.6, 15.5], [41, 19], [39, 22], [37, 25], [34.5, 28],
    [32.6, 29.8], [34.5, 31.5], [35.8, 34.5], [36, 36.6], [32, 36.5], [28, 36.8], [26.5, 39.5],
    [24, 40.3], [23.5, 38], [21, 38.5], [19.5, 40.5], [17, 42.5], [13.8, 45.5], [12.3, 45.4],
    [14, 42.5], [16, 40], [15.6, 38], [13.5, 41.2], [10.3, 43.8], [8.8, 44.4], [5, 43.3], [3.2, 42],
    [0.5, 40.5], [-0.8, 37.6], [-5.4, 36], [-9, 37],
  ],
  // 2. 非洲大陆完整圆润海岸线
  [
    [-5.8, 35.8], [-1, 35.7], [3, 36.8], [8, 37], [10.8, 37], [11, 34.5], [13, 32.8], [15.5, 32.3],
    [20, 32.5], [25, 31.6], [30, 31.2], [32.3, 31.2], [33.8, 27.5], [36.8, 22.5], [38.8, 18.5],
    [41, 15], [43.2, 12], [45, 11.5], [49, 11.5], [51.3, 11.9], [50, 8], [47, 4], [43, 0.5],
    [40.5, -3.5], [39.5, -8], [40.4, -12], [38.5, -16], [35, -19.5], [35.4, -23.5], [32.6, -26],
    [31, -30], [28, -33], [25, -34], [20, -34.8], [18.4, -34], [17.8, -31], [15.5, -26], [14.4, -22],
    [12, -17], [13.2, -12.5], [13, -8.8], [11, -4.5], [9.3, -0.8], [9.6, 3.8], [6, 4.5], [2, 6.3],
    [-2, 5], [-5, 5.2], [-7.7, 4.4], [-11, 6.5], [-13.5, 9.5], [-16.6, 13.5], [-17.5, 14.7],
    [-16.5, 18], [-17, 21], [-14.5, 24.5], [-13, 27.5], [-10, 30.5], [-8, 33.5], [-5.8, 35.8],
  ],
  // 3. 澳大利亚大陆
  [
    [114, -22], [122, -18], [127, -14], [131, -12], [136, -12], [137, -16], [141, -17], [142, -11],
    [146, -17], [150, -22], [153, -28], [151, -34], [147, -38], [141, -38], [136, -35], [131, -32],
    [124, -34], [115, -34], [114, -27], [114, -22],
  ],
  // 4. 北美洲大陆
  [
    [-166, 65], [-162, 60], [-152, 60], [-140, 60], [-130, 54], [-124, 48], [-124, 40], [-120, 34],
    [-115, 29], [-110, 23], [-113, 29], [-106, 22], [-97, 16], [-89, 13], [-83, 9], [-78, 8],
    [-83, 11], [-83, 15], [-88, 18], [-87, 21], [-90, 21], [-96, 19], [-97, 26], [-90, 29],
    [-84, 30], [-81, 25], [-80, 31], [-75, 35], [-74, 40], [-70, 42], [-66, 45], [-60, 46],
    [-66, 50], [-56, 52], [-62, 58], [-78, 62], [-82, 53], [-92, 57], [-94, 63], [-85, 68],
    [-98, 70], [-115, 70], [-135, 70], [-156, 71], [-166, 65],
  ],
  // 5. 南美洲大陆
  [
    [-78, 9], [-75, 11], [-71, 12], [-62, 11], [-51, 2], [-48, -1], [-39, -4], [-35, -7],
    [-38, -13], [-40, -21], [-48, -26], [-53, -33], [-58, -38], [-64, -41], [-66, -48],
    [-68, -54], [-73, -53], [-75, -46], [-72, -37], [-71, -30], [-70, -18], [-77, -12],
    [-81, -5], [-80, 1], [-78, 9],
  ],
  // 6. 格陵兰岛
  [
    [-44, 60], [-51, 64], [-54, 70], [-62, 76], [-52, 82], [-30, 83], [-18, 79], [-22, 71],
    [-34, 66], [-44, 60],
  ],
  // 7. 大不列颠岛
  [[-5, 50], [-3, 54], [-5, 58], [-2, 58], [0, 53], [1, 51], [-5, 50]],
  // 8. 日本本州-北海道链
  [[131, 33], [136, 35], [140, 36], [141, 41], [144, 43], [141, 45], [139, 40], [135, 36], [131, 33]],
  // 9. 马达加斯加岛
  [[44, -25], [44, -18], [49, -12], [50, -16], [47, -25], [44, -25]],
  // 10. 苏门答腊、爪哇、加里曼丹、新几内亚、新西兰、台湾与海南
  [[95, 5], [100, 1], [105, -5], [103, -6], [98, 1], [95, 5]],
  [[106, -6], [114, -8], [114, -9], [106, -7], [106, -6]],
  [[109, 1], [114, 4], [118, 5], [117, -1], [114, -4], [110, -2], [109, 1]],
  [[132, -2], [138, -3], [144, -5], [150, -10], [145, -8], [138, -6], [132, -2]],
  [[167, -45], [172, -41], [178, -37], [175, -42], [169, -46], [167, -45]],
  [[120.5, 22.5], [121.5, 25], [121.8, 24], [120.8, 22], [120.5, 22.5]],
  // 11. 南极洲大陆边缘
  [
    [-180, -73], [-150, -75], [-120, -73], [-90, -72], [-62, -64], [-58, -68], [-40, -76],
    [-10, -71], [20, -70], [50, -67], [80, -68], [110, -66], [140, -67], [170, -72], [180, -73],
  ],
];

/** 真实地球人类大都市群经纬度（用于在背阳夜面点亮晶莹纯白微星灯光） */
const EARTH_MAJOR_CITIES: [number, number][] = [
  [116.4, 39.9],  // 北京
  [121.5, 31.2],  // 上海
  [114.1, 22.5],  // 粤港澳
  [104.1, 30.6],  // 成都/川渝
  [139.7, 35.7],  // 东京
  [127.0, 37.5],  // 首尔
  [103.8, 1.3],   // 新加坡
  [100.5, 13.7],  // 曼谷
  [77.2, 28.6],   // 德里
  [72.9, 19.1],   // 孟买
  [55.3, 25.2],   // 迪拜
  [31.2, 30.0],   // 开罗
  [37.6, 55.7],   // 莫斯科
  [28.9, 41.0],   // 伊斯坦布尔
  [2.3, 48.8],    // 巴黎
  [-0.1, 51.5],   // 伦敦
  [13.4, 52.5],   // 柏林
  [-3.7, 40.4],   // 马德里
  [3.4, 6.5],     // 拉各斯
  [28.0, -26.2],  // 约翰内斯堡
  [-74.0, 40.7],  // 纽约
  [-87.6, 41.9],  // 芝加哥
  [-118.2, 34.0], // 洛杉矶
  [-99.1, 19.4],  // 墨西哥城
  [-46.6, -23.5], // 圣保罗
  [-58.4, -34.6], // 布宜诺斯艾利斯
  [151.2, -33.9], // 悉尼
];

interface ProjectedPt {
  x: number;
  y: number;
  z: number;
}

function projectOrtho(
  lonDeg: number,
  latDeg: number,
  lon0Rad: number,
  lat0Rad: number,
  R: number
): ProjectedPt {
  const lam = lonDeg * DEG - lon0Rad;
  const phi = latDeg * DEG;
  const cPhi = Math.cos(phi);
  const sPhi = Math.sin(phi);
  const cLam = Math.cos(lam);
  const sLam = Math.sin(lam);
  const c0 = Math.cos(lat0Rad);
  const s0 = Math.sin(lat0Rad);

  const x3 = cPhi * sLam;
  const y3 = c0 * sPhi - s0 * cPhi * cLam;
  const z3 = s0 * sPhi + c0 * cPhi * cLam;
  // 屏幕 +Y 朝下，因此北纬 (+y3) 对应屏幕 -y3 * R
  return { x: x3 * R, y: -y3 * R, z: z3 };
}

function drawOrthoPolyline(
  ctx: CanvasRenderingContext2D,
  poly: [number, number][],
  lon0Rad: number,
  lat0Rad: number,
  R: number
): void {
  let penDown = false;
  let prev: ProjectedPt | null = null;
  ctx.beginPath();

  for (let i = 0; i < poly.length; i++) {
    const cur = projectOrtho(poly[i][0], poly[i][1], lon0Rad, lat0Rad, R);
    if (cur.z >= 0) {
      if (!penDown) {
        if (prev && prev.z < 0) {
          // 精确插值地平线边缘交点 z = 0，消除海岸线在星球边缘悬空断头
          const t = prev.z / (prev.z - cur.z);
          const hx = prev.x + (cur.x - prev.x) * t;
          const hy = prev.y + (cur.y - prev.y) * t;
          const hNorm = Math.max(1e-6, Math.hypot(hx, hy));
          ctx.moveTo((hx / hNorm) * R, (hy / hNorm) * R);
          ctx.lineTo(cur.x, cur.y);
        } else {
          ctx.moveTo(cur.x, cur.y);
        }
        penDown = true;
      } else {
        ctx.lineTo(cur.x, cur.y);
      }
    } else if (penDown && prev) {
      const t = prev.z / (prev.z - cur.z);
      const hx = prev.x + (cur.x - prev.x) * t;
      const hy = prev.y + (cur.y - prev.y) * t;
      const hNorm = Math.max(1e-6, Math.hypot(hx, hy));
      ctx.lineTo((hx / hNorm) * R, (hy / hNorm) * R);
      penDown = false;
    }
    prev = cur;
  }

  ctx.stroke();
}

function drawGlobeGraticule(
  ctx: CanvasRenderingContext2D,
  lon0Rad: number,
  lat0Rad: number,
  R: number,
  alpha = 0.16
): void {
  if (R < 26) return;
  ctx.save();
  ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
  ctx.lineWidth = Math.max(0.65, Math.min(1.0, R * 0.004));
  ctx.setLineDash([2, 5]);

  // 纬线 (-60, -30, 0, +30, +60)
  for (const lat of [-60, -30, 0, 30, 60]) {
    const pts: [number, number][] = [];
    for (let lon = -180; lon <= 180; lon += 6) {
      pts.push([lon, lat]);
    }
    drawOrthoPolyline(ctx, pts, lon0Rad, lat0Rad, R);
  }

  // 经线 (每 30° 一条)
  for (let lon = -180; lon < 180; lon += 30) {
    const pts: [number, number][] = [];
    for (let lat = -84; lat <= 84; lat += 6) {
      pts.push([lon, lat]);
    }
    drawOrthoPolyline(ctx, pts, lon0Rad, lat0Rad, R);
  }

  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * 绘制球面背阳夜面暗影（不触发 lineArt 几何白框，柔和压暗夜面线条）与晨昏分界散点带
 */
function drawSphericalTerminatorShade(
  ctx: CanvasRenderingContext2D,
  R: number,
  localSunAngleRad: number
): void {
  if (R < 10) return;
  ctx.save();
  ctx.rotate(localSunAngleRad);

  // 背阳侧 (-X 方向) 使用 alpha = 0.28 (< 0.34) 的两层递进纯黑半圆弧柔和压暗夜面线条，绝不触发轮廓白框！
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.02, Math.PI * 0.5, Math.PI * 1.5);
  ctx.ellipse(0, 0, R * 0.18, R * 1.02, 0, Math.PI * 1.5, Math.PI * 0.5, true);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.02, Math.PI * 0.5, Math.PI * 1.5);
  ctx.ellipse(-R * 0.12, 0, R * 0.32, R * 1.02, 0, Math.PI * 1.5, Math.PI * 0.5, true);
  ctx.closePath();
  ctx.fill();

  // 晨昏线纤细虚线弧（与第一层夜面暗影边界 -0.18R 精确重合）
  if (R > 35) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 0.85;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.18, R, 0, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/**
 * 在已裁剪的星球圆盘 (半径 R 逻辑像素) 内绘制各天体高辨识度黑白线稿与疏密白点特征
 *
 * @param upScreenAngleRad 当前相机视图中「正上方」在未旋转局部圆盘坐标系中的方向角，
 *                         用于保证玩家在任意经度（如 0.5° 赤道星港）缩放到星球全景时，地球北极与行星云带朝向自然端正、绝不倒立横躺！
 */
export function renderPlanetDiscInteriorArt(
  ctx: CanvasRenderingContext2D,
  opts: {
    body: CelestialBody;
    R: number;
    sunAngleScreenRad: number;
    upScreenAngleRad: number;
    timeSec: number;
    drawClouds?: boolean;
  }
): void {
  const { body, R, sunAngleScreenRad, upScreenAngleRad, timeSec } = opts;
  const showClouds = opts.drawClouds ?? true;

  // 若天体拥有行星光环（土星 15°、天王星 75°），赤道面严格锁定在世界空间光环倾角上，绝不与光环交叉错位；
  // 无环天体（如地球、火星、月球）则将北极对齐到当前观察屏幕正上方并附带经典自转轴微倾角
  const axialTiltRad =
    body.id === 'earth'
      ? 14 * DEG
      : body.id === 'mars'
        ? 16 * DEG
        : body.id === 'jupiter'
          ? 3 * DEG
          : 0;
  const globeRotRad = body.rings
    ? -(body.rings.tiltDeg * DEG)
    : upScreenAngleRad + Math.PI * 0.5 + axialTiltRad;
  const localSunAngle = sunAngleScreenRad - globeRotRad;
  const sunRight = Math.cos(localSunAngle);
  const sunUp = Math.max(0.25, -Math.sin(localSunAngle) * 0.4 + 0.65);

  ctx.save();
  ctx.rotate(globeRotRad);

  if (body.id === 'earth') {
    // 1) 30° 球面正交经纬虚线网
    const lon0Rad = (98 * DEG + timeSec * 0.0045) % TWO_PI; // 默认面向东亚/欧亚非/西太平洋经典宇航视角并缓慢自转
    const lat0Rad = 14 * DEG;
    drawGlobeGraticule(ctx, lon0Rad, lat0Rad, R, 0.16);

    // 2) 真实七大洲与主要群岛海岸线纯白线稿
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(0.9, Math.min(1.55, R * 0.0055));
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const poly of EARTH_COASTLINE_POLYS) {
      drawOrthoPolyline(ctx, poly, lon0Rad, lat0Rad, R);
    }

    // 3) 球面疏密白点气象云带（横跨纬向气旋带，绝不竖立错位，通透不遮盖大陆海岸线）
    if (showClouds && R >= 32) {
      const discBands: {
        genus: CloudGenus;
        yFrac: number;
        tilt: number;
        spacingFrac: number;
        speedFracPerSec: number;
        wFrac: number;
        hFrac: number;
        alpha: number;
        salt: number;
      }[] = [
        {
          genus: 'stratocumulus',
          yFrac: -0.36,
          tilt: -0.11,
          spacingFrac: 0.62,
          speedFracPerSec: 0.0018,
          wFrac: 0.58,
          hFrac: 0.16,
          alpha: 0.62,
          salt: 11,
        },
        {
          genus: 'cumulus',
          yFrac: -0.03,
          tilt: 0.04,
          spacingFrac: 0.58,
          speedFracPerSec: -0.0014,
          wFrac: 0.42,
          hFrac: 0.15,
          alpha: 0.56,
          salt: 23,
        },
        {
          genus: 'cirrus',
          yFrac: 0.34,
          tilt: 0.12,
          spacingFrac: 0.64,
          speedFracPerSec: -0.0021,
          wFrac: 0.68,
          hFrac: 0.16,
          alpha: 0.6,
          salt: 37,
        },
      ];
      for (const db of discBands) {
        const scrollFrac = timeSec * db.speedFracPerSec;
        const kMin = Math.floor((-1.32 - scrollFrac) / db.spacingFrac);
        const kMax = Math.ceil((1.32 - scrollFrac) / db.spacingFrac);
        for (let k = kMin; k <= kMax; k++) {
          const xPos = (k * db.spacingFrac + scrollFrac) * R;
          ctx.save();
          ctx.translate(xPos, db.yFrac * R);
          ctx.rotate(db.tilt);
          drawVolumetricCloudSprite(ctx, {
            genus: db.genus,
            variantSeed: Math.abs(k * 7 + db.salt),
            width: R * db.wFrac,
            height: R * db.hFrac,
            alpha: db.alpha,
            sunUp,
            sunRight,
          });
          ctx.restore();
        }
      }
    }

    // 4) 晨昏线球面暗影 + 夜面真实大都市纯白微星灯火（绝无空心黑圈！）
    drawSphericalTerminatorShade(ctx, R, localSunAngle);

    if (R >= 36) {
      const sunVecX = Math.cos(localSunAngle);
      const sunVecY = Math.sin(localSunAngle);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      for (let ci = 0; ci < EARTH_MAJOR_CITIES.length; ci++) {
        const [cLon, cLat] = EARTH_MAJOR_CITIES[ci];
        const pt = projectOrtho(cLon, cLat, lon0Rad, lat0Rad, R);
        if (pt.z <= 0.08) continue;
        // 仅在背阳夜面点亮城市微星点
        const dotSun = (pt.x / R) * sunVecX + (pt.y / R) * sunVecY;
        if (dotSun < -0.06) {
          const dotSz = Math.max(1.2, Math.min(2.1, R * 0.008));
          ctx.fillRect(pt.x - dotSz * 0.5, pt.y - dotSz * 0.5, dotSz, dotSz);
          if (R > 95) {
            ctx.fillRect(pt.x + dotSz * 1.1, pt.y + dotSz * 0.4, dotSz * 0.7, dotSz * 0.7);
          }
        }
      }
      ctx.restore();
    }
  } else if (body.id === 'moon' || body.id === 'mercury' || body.id === 'callisto' || body.id === 'ganymede') {
    // 月球与多坑岩质天体：精细经纬线 + 不规则月海盆地海岸轮廓 + 双圈环形山与散点辐射纹
    drawGlobeGraticule(ctx, 0.3, 0.15, R, 0.11);

    if (body.id === 'moon') {
      // 风暴洋-雨海-静海-澄海-危海不规则月海折线轮廓（告别 4 个死板相交正圆！）
      const mariaPolys: [number, number][][] = [
        [[-55, 25], [-42, 38], [-18, 42], [-5, 32], [-10, 14], [-25, 4], [-42, -8], [-56, 4], [-55, 25]], // 风暴洋 + 雨海
        [[2, 28], [16, 33], [28, 25], [24, 14], [38, 12], [42, 2], [30, -4], [18, 4], [12, 16], [2, 28]],   // 澄海 + 静海 + 丰富海
        [[50, 22], [62, 24], [66, 14], [56, 10], [48, 15], [50, 22]],                                       // 危海
      ];
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = Math.max(0.8, R * 0.0045);
      for (const mp of mariaPolys) {
        drawOrthoPolyline(ctx, mp, 0, 0.08, R);
      }
    }

    // 代表性双圈陨石坑与中央峰微点
    const craters: [number, number, number, boolean][] =
      body.id === 'moon'
        ? [
            [-11, -43, 0.085, true], // 第谷坑（带散点辐射纹）
            [-20, 10, 0.095, true],  // 哥白尼坑
            [-38, 8, 0.06, false],   // 开普勒坑
            [18, -22, 0.075, false],
            [-8, 52, 0.07, false],   // 柏拉图坑
            [36, -32, 0.065, false],
          ]
        : [
            [-22, 24, 0.18, true],   // 卡洛里/瓦尔哈拉多环盆地
            [28, -18, 0.11, false],
            [-12, -36, 0.09, false],
            [35, 32, 0.08, false],
            [6, 4, 0.065, false],
          ];

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(0.8, R * 0.0045);
    for (const [lon, lat, rFrac, hasRays] of craters) {
      const cPt = projectOrtho(lon, lat, 0, 0.08, R);
      if (cPt.z <= 0.15) continue;
      const cr = R * rFrac;
      ctx.beginPath();
      ctx.ellipse(cPt.x, cPt.y, cr, cr * Math.max(0.45, cPt.z), 0, 0, TWO_PI);
      ctx.stroke();
      if (cr > 6) {
        ctx.beginPath();
        ctx.ellipse(cPt.x, cPt.y, cr * 0.58, cr * 0.58 * Math.max(0.45, cPt.z), 0, 0, TWO_PI);
        ctx.stroke();
      }
      // 自然错落的稀疏喷射碎点辐射纹（避免排成呆板直线棍子）
      if (hasRays && R > 45) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
        for (let ray = 0; ray < 14; ray++) {
          const baseAng = (ray / 14) * TWO_PI + lon * 0.13;
          const maxReach = 2.2 + ((ray * 7) % 5) * 0.55;
          for (let step = 0; step < 5; step++) {
            const d = 1.35 + step * (maxReach / 5) + ((ray * 3 + step) % 3) * 0.18;
            const jitterA = baseAng + Math.sin(ray * 4.1 + step * 2.7) * 0.11;
            const rx = cPt.x + Math.cos(jitterA) * cr * d;
            const ry = cPt.y + Math.sin(jitterA) * cr * d;
            if (Math.hypot(rx, ry) < R * 0.94) {
              ctx.fillRect(rx, ry, 1.05, 1.05);
            }
          }
        }
        ctx.restore();
      }
    }

    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  } else if (body.id === 'mars') {
    const lon0 = (timeSec * 0.003) % TWO_PI;
    drawGlobeGraticule(ctx, lon0, 0.18, R, 0.13);

    // 南北极螺旋冰冠波浪海岸线
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = Math.max(0.9, R * 0.005);
    const northCap: [number, number][] = [];
    const southCap: [number, number][] = [];
    for (let lon = -180; lon <= 180; lon += 12) {
      northCap.push([lon, 74 + Math.sin(lon * 3 * DEG) * 3.5]);
      southCap.push([lon, -76 + Math.cos(lon * 2 * DEG) * 3.0]);
    }
    drawOrthoPolyline(ctx, northCap, lon0, 0.18, R);
    drawOrthoPolyline(ctx, southCap, lon0, 0.18, R);

    // 水手号大峡谷宏伟分叉裂谷线稿
    const vallesMain: [number, number][] = [
      [-42, -14], [-30, -13], [-16, -11], [-2, -12], [14, -14], [26, -11], [36, -6],
    ];
    const vallesSouthWall: [number, number][] = [
      [-40, -17], [-26, -16], [-12, -15], [4, -16], [18, -17], [30, -13],
    ];
    drawOrthoPolyline(ctx, vallesMain, lon0, 0.18, R);
    drawOrthoPolyline(ctx, vallesSouthWall, lon0, 0.18, R);

    // 奥林帕斯山与塔尔西斯三火山盾形破火山口双环
    for (const [vLon, vLat, vr] of [
      [-68, 18, 0.11], // 奥林帕斯山
      [-52, 11, 0.065],
      [-56, 1, 0.065],
      [-60, -9, 0.065],
    ] as const) {
      const vp = projectOrtho(vLon, vLat, lon0, 0.18, R);
      if (vp.z > 0.15) {
        const rr = R * vr;
        ctx.beginPath();
        ctx.ellipse(vp.x, vp.y, rr, rr * Math.max(0.45, vp.z), 0, 0, TWO_PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(vp.x, vp.y, rr * 0.32, rr * 0.32 * Math.max(0.45, vp.z), 0, 0, TWO_PI);
        ctx.stroke();
      }
    }

    if (showClouds && R >= 36) {
      ctx.save();
      ctx.translate(R * 0.15, -R * 0.25);
      drawVolumetricCloudSprite(ctx, {
        genus: 'cirrus',
        variantSeed: 2,
        width: R * 0.65,
        height: R * 0.14,
        alpha: 0.45,
        sunUp,
        sunRight,
      });
      ctx.restore();
    }

    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  } else if (body.id === 'jupiter' || body.id === 'saturn') {
    // 气态巨行星：沿 3D 球面弯曲的纬向条纹急流波纹线（彻底告别 fillRect 长方形盒子！）
    const bandLats =
      body.id === 'jupiter'
        ? [-58, -42, -28, -16, -5, 7, 19, 32, 46, 60]
        : [-52, -34, -18, -4, 10, 24, 40, 56];

    ctx.lineWidth = Math.max(0.8, R * 0.0045);
    bandLats.forEach((lat, idx) => {
      ctx.strokeStyle = idx % 2 === 0 ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.42)';
      const pts: [number, number][] = [];
      for (let lon = -92; lon <= 92; lon += 6) {
        const wave = Math.sin((lon * 3 + idx * 47 + timeSec * 4) * DEG) * (body.id === 'jupiter' ? 1.4 : 0.7);
        pts.push([lon, lat + wave]);
      }
      drawOrthoPolyline(ctx, pts, 0, 0.08, R);
    });

    // 云带之间点缀疏密白点气旋云丝
    if (showClouds && R >= 38) {
      for (const [yf, wf, seed] of [
        [-0.26, 0.85, 1],
        [0.02, 0.92, 2],
        [0.34, 0.78, 0],
      ] as const) {
        ctx.save();
        ctx.translate(0, R * yf);
        drawVolumetricCloudSprite(ctx, {
          genus: 'cirrus',
          variantSeed: seed,
          width: R * wf,
          height: R * 0.13,
          alpha: 0.46,
          sunUp,
          sunRight,
        });
        ctx.restore();
      }
    }

    // 木星南纬 22° 大红斑同心气旋涡旋眼线
    if (body.id === 'jupiter') {
      const grs = projectOrtho(-18, -22, 0, 0.08, R);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = Math.max(0.95, R * 0.0055);
      for (const s of [1.0, 0.64, 0.32]) {
        ctx.beginPath();
        ctx.ellipse(grs.x, grs.y, R * 0.17 * s, R * 0.105 * s, 0.06, 0, TWO_PI);
        ctx.stroke();
      }
    }

    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  } else if (body.id === 'venus' || body.id === 'titan') {
    // 浓密大气星球：球面 Y/V 形超旋急流线 + 饱满白点云海
    drawGlobeGraticule(ctx, 0, 0.1, R, 0.1);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = Math.max(0.8, R * 0.004);
    for (const latBase of [-35, -12, 12, 35]) {
      const pts: [number, number][] = [];
      for (let lon = -90; lon <= 90; lon += 8) {
        pts.push([lon, latBase + Math.cos((lon * 1.5 + timeSec * 3) * DEG) * 6]);
      }
      drawOrthoPolyline(ctx, pts, 0, 0.1, R);
    }
    if (showClouds && R >= 28) {
      for (const [yf, gen, seed] of [
        [-0.32, 'stratocumulus', 0],
        [0.0, 'stratocumulus', 1],
        [0.32, 'cirrus', 2],
      ] as const) {
        ctx.save();
        ctx.translate(0, R * yf);
        drawVolumetricCloudSprite(ctx, {
          genus: gen,
          variantSeed: seed,
          width: R * 0.95,
          height: R * 0.24,
          alpha: 0.68,
          sunUp,
          sunRight,
        });
        ctx.restore();
      }
    }
    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  } else if (body.id === 'uranus' || body.id === 'neptune') {
    drawGlobeGraticule(ctx, 0, 0.12, R, 0.12);
    if (body.id === 'neptune') {
      // 海王星大暗斑涡旋线 + 高空甲烷冰晶白点卷云丝
      const gds = projectOrtho(-20, -20, 0, 0.12, R);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = Math.max(0.85, R * 0.0045);
      ctx.beginPath();
      ctx.ellipse(gds.x, gds.y, R * 0.16, R * 0.095, 0.05, 0, TWO_PI);
      ctx.stroke();
      if (showClouds && R >= 28) {
        for (const [cxF, cyF, wF, seed] of [
          [-0.16, 0.08, 0.56, 1],
          [0.24, -0.32, 0.68, 2],
        ] as const) {
          ctx.save();
          ctx.translate(R * cxF, R * cyF);
          drawVolumetricCloudSprite(ctx, {
            genus: 'cirrus',
            variantSeed: seed,
            width: R * wF,
            height: R * 0.13,
            alpha: 0.76,
            sunUp,
            sunRight,
          });
          ctx.restore();
        }
      }
    }
    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  } else if (body.id === 'pluto') {
    // 冥王星经典「汤博之心 (Tombaugh Regio)」真实一体心形氮冰平原轮廓线（告别两个交叉正圆！）
    drawGlobeGraticule(ctx, 0, 0.1, R, 0.11);
    const heartPoly: [number, number][] = [
      [10, -24], [2, -12], [-10, 4], [-14, 18], [-8, 28], [2, 26], [10, 16],
      [18, 26], [28, 27], [34, 16], [30, 2], [20, -12], [10, -24],
    ];
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = Math.max(0.9, R * 0.005);
    drawOrthoPolyline(ctx, heartPoly, 0, 0.08, R);
    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  } else if (body.id === 'europa') {
    // 木卫二全球交错冰裂双脊线网
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.lineWidth = Math.max(0.75, R * 0.004);
    for (const [x0, y0, cx1, cy1, x1, y1] of [
      [-0.85, -0.32, 0.05, 0.22, 0.88, -0.12],
      [-0.65, 0.52, 0.12, -0.18, 0.76, 0.42],
      [-0.42, -0.78, -0.08, 0.06, 0.52, 0.74],
      [-0.78, 0.14, 0.24, 0.35, 0.82, -0.45],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(R * x0, R * y0);
      ctx.quadraticCurveTo(R * cx1, R * cy1, R * x1, R * y1);
      ctx.stroke();
    }
    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  } else if (body.id === 'enceladus') {
    // 土卫二南极四条平行虎纹裂隙线
    drawGlobeGraticule(ctx, 0, 0.1, R, 0.1);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = Math.max(0.9, R * 0.005);
    for (const ox of [-0.24, -0.08, 0.08, 0.24]) {
      ctx.beginPath();
      ctx.moveTo(ox * R, R * 0.58);
      ctx.quadraticCurveTo((ox + 0.02) * R, R * 0.75, (ox + 0.06) * R, R * 0.92);
      ctx.stroke();
    }
    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  } else if (body.id === 'io') {
    // 木卫一培雷与洛基火山破火山口环线
    drawGlobeGraticule(ctx, 0, 0.1, R, 0.1);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(0.85, R * 0.0045);
    for (const [lon, lat, rf] of [
      [-28, -18, 0.13],
      [24, 14, 0.15],
      [6, -34, 0.08],
      [-12, 28, 0.09],
    ] as const) {
      const p = projectOrtho(lon, lat, 0, 0.1, R);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, R * rf, R * rf * 0.8, 0.2, 0, TWO_PI);
      ctx.stroke();
    }
    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  } else {
    // 谷神星（奥卡托亮斑微点）及小卫星通用球面线稿
    drawGlobeGraticule(ctx, 0, 0.1, R, 0.12);
    if (body.id === 'ceres' && R > 18) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#FFFFFF';
      const sz = Math.max(1.8, R * 0.035);
      ctx.fillRect(R * 0.26 - sz * 0.5, -R * 0.2 - sz * 0.5, sz, sz);
      ctx.restore();
    }
    drawSphericalTerminatorShade(ctx, R, localSunAngle);
  }

  ctx.restore();
}
