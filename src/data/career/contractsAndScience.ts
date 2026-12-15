// ============================================================================
// 星途 (STARWARD) — 7 家虚构机构、里程碑六边形奖章、科学实验观测报告、
// 8 类动态合同生成器与宇航员程序化招募系统
// 严格遵循 docs/art-spec/06_生涯模式与航天中心.md 第 5~10 章
// ============================================================================

import {
  AgencySpec,
  AstronautProfile,
  Contract,
  ContractObjective,
  ContractType,
  MilestoneMedal,
} from '../../types/career';
import { ScienceSituation } from '../../types/vessel';
import { getUnlockedPartIds } from './techTree';

// ============================================================================
// 1. 七家虚构航天机构（严格遵循 06 文档 6.1 节配色与职能）
// ============================================================================

export const AGENCIES: AgencySpec[] = [
  {
    id: 'starward',
    nameZh: '星途航天局',
    nameEn: 'Starward Space Agency',
    color: '#b9b9b9',
    specialtyZh: '国家级里程碑探索与太阳系深空远征任务',
    specialtyEn: 'Flagship spaceflight milestones and deep-space exploration initiatives',
  },
  {
    id: 'dome_elec',
    nameZh: '穹顶电子',
    nameEn: 'Dome Electronics',
    color: '#d3d3d3',
    specialtyZh: '商业通信、气象遥感与深空中继卫星轨道部署',
    specialtyEn: 'Commercial satellite constellations, telemetry, and orbital relay deployment',
  },
  {
    id: 'redflame',
    nameZh: '赤焰动力',
    nameEn: 'Redflame Propulsion',
    color: '#c1c1c1',
    specialtyZh: '火箭发动机、固体助推器与极端飞行包线零件测试',
    specialtyEn: 'Rocket engines, solid boosters, and extreme flight-envelope part testing',
  },
  {
    id: 'farview',
    nameZh: '远望科学院',
    nameEn: 'Farview Academy of Sciences',
    color: '#c8c8c8',
    specialtyZh: '行星地质与大气物理科学考察、知名自然地标勘测',
    specialtyEn: 'Planetary science expeditions, biome sampling, and landmark surveys',
  },
  {
    id: 'galaxy_tour',
    nameZh: '银河观光',
    nameEn: 'Galaxy Voyages',
    color: '#dcdcdc',
    specialtyZh: '亚轨道失重体验、环地日出与环月商业太空观光航线',
    specialtyEn: 'Suborbital hops, orbital sightseeing, and cislunar luxury space tourism',
  },
  {
    id: 'bedrock',
    nameZh: '磐石重工',
    nameEn: 'Bedrock Heavy Industries',
    color: '#bababa',
    specialtyZh: '大型轨道空间站、异星地表前哨基地建设与原位资源冶炼',
    specialtyEn: 'Orbital stations, off-world surface outposts, and ISRU mining infrastructure',
  },
  {
    id: 'northstar',
    nameZh: '北辰救援',
    nameEn: 'Northstar Rescue Service',
    color: '#b6b6b6',
    specialtyZh: '低轨与地月空间受困乘员应急搜救与安全返回保障',
    specialtyEn: 'Orbital emergency search-and-rescue and safe crew recovery operations',
  },
];

export const AGENCY_MAP: Record<string, AgencySpec> = Object.fromEntries(
  AGENCIES.map((agency) => [agency.id, agency]),
);

// ============================================================================
// 2. 里程碑六边形奖章（29 枚，覆盖全太阳系核心航天壮举与隐藏发现）
// ============================================================================

export const MILESTONE_MEDALS: MilestoneMedal[] = [
  {
    id: 'first_launch',
    nameZh: '首次升空',
    nameEn: 'First Liftoff',
    bodyId: 'earth',
    descriptionZh: '点燃第一台发动机，离开赤道星港发射台飞向蓝天。',
    descriptionEn: 'Ignited your first rocket engine and lifted off from Equatorial Spaceport.',
  },
  {
    id: 'karman_line',
    nameZh: '突破太空边界',
    nameEn: 'Beyond the Sky',
    bodyId: 'earth',
    descriptionZh: '穿越地球大气层顶（70 km），首次触摸漆黑深邃的宇宙真空。',
    descriptionEn: 'Crossed the upper boundary of Earth atmosphere into the vacuum of space.',
  },
  {
    id: 'first_orbit',
    nameZh: '首次入轨',
    nameEn: 'First Orbit',
    bodyId: 'earth',
    descriptionZh: '达到第一宇宙速度，建立起稳定的环地球闭合轨道。',
    descriptionEn: 'Achieved orbital velocity and established a stable closed orbit around Earth.',
  },
  {
    id: 'first_eva',
    nameZh: '首次舱外漫步',
    nameEn: 'First Spacewalk',
    bodyId: 'earth',
    descriptionZh: '宇航员首次推开舱门漂浮于星空之下，开展太空舱外活动（EVA）。',
    descriptionEn: 'Performed the first astronaut extra-vehicular activity in open space.',
  },
  {
    id: 'first_docking',
    nameZh: '首次轨道对接',
    nameEn: 'First Orbital Docking',
    bodyId: 'earth',
    descriptionZh: '两艘航天器在轨道上精密交会，完成对接口机械捕获与刚性锁定。',
    descriptionEn: 'Successfully rendezvoused and docked two spacecraft in orbit.',
  },
  {
    id: 'earth_geographer',
    nameZh: '地球地理大发现',
    nameEn: 'Earth Geographer',
    bodyId: 'earth',
    descriptionZh: '飞越并记录地球各大洲标志性山脉、峡谷、雨林与大洋深渊。',
    descriptionEn: 'Surveyed iconic mountains, canyons, rainforests, and ocean trenches across Earth.',
  },
  {
    id: 'first_easter_egg',
    nameZh: '星海寻踪',
    nameEn: 'Anomaly Hunter',
    bodyId: 'moon',
    descriptionZh: '在太阳系深处首次发现隐藏的历史探测器遗迹或神秘彩蛋。',
    descriptionEn: 'Discovered your first hidden heritage probe site or mysterious solar system anomaly.',
  },
  {
    id: 'moon_flyby',
    nameZh: '首次飞掠月球',
    nameEn: 'First Lunar Flyby',
    bodyId: 'moon',
    descriptionZh: '完成地月转移注入，首次切入月球引力作用范围。',
    descriptionEn: 'Completed trans-lunar injection and entered the Moon sphere of influence.',
  },
  {
    id: 'moon_orbit',
    nameZh: '环月先驱',
    nameEn: 'First Lunar Orbit',
    bodyId: 'moon',
    descriptionZh: '在月球近拱点制动捕获，首次进入环绕月球的稳定轨道。',
    descriptionEn: 'Executed lunar orbit insertion to establish a stable orbit around the Moon.',
  },
  {
    id: 'moon_landing',
    nameZh: '首次登月',
    nameEn: 'First Lunar Landing',
    bodyId: 'moon',
    descriptionZh: '穿越寂静无声的环形山阴影，首次在月球表面实现软着陆。',
    descriptionEn: 'Achieved your first controlled soft touchdown on the lunar surface.',
  },
  {
    id: 'moon_sample_return',
    nameZh: '月球采样返回',
    nameEn: 'Lunar Sample Return',
    bodyId: 'moon',
    descriptionZh: '自月球表面起飞返航，携带珍贵的月壤记忆安全重返地球家园。',
    descriptionEn: 'Ascended from the lunar surface and returned safely to Earth.',
  },
  {
    id: 'interplanetary_pioneer',
    nameZh: '迈向行星际',
    nameEn: 'Interplanetary Pioneer',
    bodyId: 'sun',
    descriptionZh: '挣脱地月引力井束缚，首次进入环绕太阳的行星际巡航轨道。',
    descriptionEn: 'Escaped the Earth-Moon gravity well into heliocentric interplanetary space.',
  },
  {
    id: 'mars_flyby',
    nameZh: '红色星球掠影',
    nameEn: 'Red Planet Encounter',
    bodyId: 'mars',
    descriptionZh: '跨越数千万公里深空，首次抵达火星引力作用范围。',
    descriptionEn: 'Crossed interplanetary space to encounter the Martian sphere of influence.',
  },
  {
    id: 'mars_landing',
    nameZh: '首次着陆火星',
    nameEn: 'First Mars Touchdown',
    bodyId: 'mars',
    descriptionZh: '挺过稀薄二氧化碳大气的炽热再入，在锈红色的火星荒原稳稳降落。',
    descriptionEn: 'Survived atmospheric entry and landed softly on the rust-red plains of Mars.',
  },
  {
    id: 'martian_moons_landing',
    nameZh: '踏足火星双卫',
    nameEn: 'Martian Moons Explorer',
    bodyId: 'phobos',
    descriptionZh: '在微弱重力的不规则小卫星火卫一或火卫二表面成功停泊。',
    descriptionEn: 'Touched down on the low-gravity irregular surface of Phobos or Deimos.',
  },
  {
    id: 'venus_landing',
    nameZh: '首次着陆金星',
    nameEn: 'Beneath Amber Clouds',
    bodyId: 'venus',
    descriptionZh: '穿透浓厚硫酸云层与极端高压热浪，在金星橙褐玄武岩地表成功着陆。',
    descriptionEn: 'Descended through dense amber clouds and crushing pressure onto Venus.',
  },
  {
    id: 'mercury_landing',
    nameZh: '首次着陆水星',
    nameEn: 'Sunlit Messenger',
    bodyId: 'mercury',
    descriptionZh: '克服太阳深邃引力井的高额速度增量，在烈日炙烤的水星表面软着陆。',
    descriptionEn: 'Mastered deep-solar orbital mechanics to land on scorched Mercury.',
  },
  {
    id: 'main_belt_landing',
    nameZh: '主带拓荒者',
    nameEn: 'Main Belt Pioneer',
    bodyId: 'ceres',
    descriptionZh: '深入火星与木星之间的小行星带，在谷神星或灶神星表面着陆。',
    descriptionEn: 'Ventured into the asteroid belt and landed on Ceres or Vesta.',
  },
  {
    id: 'jupiter_arrival',
    nameZh: '木星系远征军',
    nameEn: 'Jovian Frontier',
    bodyId: 'jupiter',
    descriptionZh: '首次进入太阳系最大气态巨行星木星的庞大引力王国。',
    descriptionEn: 'Entered the vast gravitational realm of gas giant Jupiter.',
  },
  {
    id: 'io_landing',
    nameZh: '首次着陆艾奥',
    nameEn: 'Sulfur & Fire',
    bodyId: 'io',
    descriptionZh: '在活火山硫黄羽流喷发不息的木卫一艾奥表面完成软着陆。',
    descriptionEn: 'Landed amidst sulfur plains and towering volcanic plumes on Io.',
  },
  {
    id: 'europa_landing',
    nameZh: '首次着陆欧罗巴',
    nameEn: 'Beneath the Ice Crust',
    bodyId: 'europa',
    descriptionZh: '降落在木卫二欧罗巴纵横交错的红褐双脊冰壳上，倾听冰下海洋的脉搏。',
    descriptionEn: 'Landed upon the fractured ice shell above Europa subsurface ocean.',
  },
  {
    id: 'ganymede_landing',
    nameZh: '首次着陆盖尼米德',
    nameEn: 'Titan of Galilean Moons',
    bodyId: 'ganymede',
    descriptionZh: '在太阳系最大卫星木卫三盖尼米德的古老沟槽冰原着陆。',
    descriptionEn: 'Touched down on Ganymede, the largest moon in the solar system.',
  },
  {
    id: 'callisto_landing',
    nameZh: '首次着陆卡利斯托',
    nameEn: 'Valhalla Touchdown',
    bodyId: 'callisto',
    descriptionZh: '在古老撞击坑密布的木卫四卡利斯托表面建立足迹。',
    descriptionEn: 'Landed on the ancient crater-saturated surface of Callisto.',
  },
  {
    id: 'saturn_rings_flyby',
    nameZh: '指环王巡礼',
    nameEn: 'Lord of the Rings',
    bodyId: 'saturn',
    descriptionZh: '抵达土星引力系统，近距离飞掠璀璨壮丽的冰晶光环与卡西尼环缝。',
    descriptionEn: 'Arrived at Saturn and skimmed across its magnificent icy ring system.',
  },
  {
    id: 'titan_landing',
    nameZh: '首次着陆泰坦',
    nameEn: 'Methane Shores',
    bodyId: 'titan',
    descriptionZh: '穿越浓厚橙色氮气雾霾，在拥有液态甲烷海洋的土卫六泰坦软着陆。',
    descriptionEn: 'Descended through orange organic haze onto the hydrocarbon shores of Titan.',
  },
  {
    id: 'enceladus_landing',
    nameZh: '首次着陆恩克拉多斯',
    nameEn: 'Cryovolcanic Plumes',
    bodyId: 'enceladus',
    descriptionZh: '降落在太阳系反照率最高的纯白冰卫星土卫二，见证南极虎纹冰喷流。',
    descriptionEn: 'Landed on brilliant white Enceladus beside its south-polar geyser plumes.',
  },
  {
    id: 'ice_giants_arrival',
    nameZh: '远征冰巨星',
    nameEn: 'Ice Giant Voyager',
    bodyId: 'neptune',
    descriptionZh: '跨越漫长寒冷的外太阳系，抵达天王星或海王星及其冰雪卫星。',
    descriptionEn: 'Reached the distant azure realms of Uranus, Neptune, Miranda, or Triton.',
  },
  {
    id: 'pluto_landing',
    nameZh: '首次着陆冥王星',
    nameEn: 'Heart of the Kuiper Belt',
    bodyId: 'pluto',
    descriptionZh: '在蓝色薄霾笼罩的冥王星表面软着陆，凝望遥远如星点般的太阳。',
    descriptionEn: 'Landed beneath Pluto faint blue haze at the edge of the Kuiper Belt.',
  },
  {
    id: 'solar_escape',
    nameZh: '星际远航',
    nameEn: 'Interstellar Escape',
    bodyId: 'sun',
    descriptionZh: '加速突破第三宇宙速度，踏上飞往群星深处的太阳系逃逸轨道。',
    descriptionEn: 'Achieved solar escape velocity on an outbound trajectory toward the stars.',
  },
];

// ============================================================================
// 3. 科学实验情境风味报告生成器（覆盖全部 13 种科学仪器 × 26 天体 × 6 情境）
// ============================================================================

type CanonicalExperiment =
  | 'thermometer'
  | 'barometer'
  | 'gravimeter'
  | 'seismometer'
  | 'atmosphere'
  | 'fluid'
  | 'materials'
  | 'magnetometer'
  | 'radar'
  | 'mapper'
  | 'telescope'
  | 'surfaceExp'
  | 'sampleArm';

const BODY_NAME_EN_MAP: Record<string, string> = {
  sun: 'the Sun',
  mercury: 'Mercury',
  venus: 'Venus',
  earth: 'Earth',
  moon: 'the Moon',
  mars: 'Mars',
  phobos: 'Phobos',
  deimos: 'Deimos',
  ceres: 'Ceres',
  vesta: 'Vesta',
  jupiter: 'Jupiter',
  io: 'Io',
  europa: 'Europa',
  ganymede: 'Ganymede',
  callisto: 'Callisto',
  saturn: 'Saturn',
  titan: 'Titan',
  enceladus: 'Enceladus',
  mimas: 'Mimas',
  iapetus: 'Iapetus',
  uranus: 'Uranus',
  miranda: 'Miranda',
  neptune: 'Neptune',
  triton: 'Triton',
  pluto: 'Pluto',
  charon: 'Charon',
};

const SITUATION_LABEL: Record<ScienceSituation, { zh: string; en: string }> = {
  landed: { zh: '地表静止状态', en: 'stationary surface contact' },
  splashed: { zh: '液面漂浮状态', en: 'liquid surface splashdown' },
  flyingLow: { zh: '低空对流/边界层飞行', en: 'low-altitude atmospheric flight' },
  flyingHigh: { zh: '高空平流/稀薄层飞行', en: 'upper-atmosphere flight' },
  inSpaceLow: { zh: '近天体低轨道掠行', en: 'low orbital pass' },
  inSpaceHigh: { zh: '远天体高轨道驻留', en: 'high-altitude orbital vantage' },
};

/** 兼容零件库可能传入的 SCI-01..13 编号或语义化英文 experimentId */
function normalizeExperimentId(rawId: string): CanonicalExperiment {
  const id = rawId.trim().toLowerCase();
  if (id === 'sci-01' || id.includes('therm') || id.includes('temp')) return 'thermometer';
  if (id === 'sci-02' || id.includes('baro') || id.includes('press')) return 'barometer';
  if (id === 'sci-03' || id.includes('grav')) return 'gravimeter';
  if (id === 'sci-04' || id.includes('seis')) return 'seismometer';
  if (id === 'sci-05' || id.includes('atmo') || id.includes('gas')) return 'atmosphere';
  if (id === 'sci-06' || id.includes('fluid') || id.includes('goo')) return 'fluid';
  if (id === 'sci-07' || id.includes('mat')) return 'materials';
  if (id === 'sci-08' || id.includes('mag')) return 'magnetometer';
  if (id === 'sci-09' || id.includes('radar') || id.includes('altim')) return 'radar';
  if (id === 'sci-10' || id.includes('map') || id.includes('scan') || id.includes('orb')) return 'mapper';
  if (id === 'sci-11' || id.includes('tele') || id.includes('optic')) return 'telescope';
  if (id === 'sci-12' || id.includes('deploy') || id.includes('pack') || id.includes('station')) return 'surfaceExp';
  if (id === 'sci-13' || id.includes('samp') || id.includes('arm') || id.includes('core')) return 'sampleArm';
  return 'thermometer';
}

interface BodyScienceTrait {
  thermalZh: string;
  thermalEn: string;
  atmoZh: string;
  atmoEn: string;
  geologyZh: string;
  geologyEn: string;
  fieldZh: string;
  fieldEn: string;
}

const BODY_SCIENCE_TRAITS: Record<string, BodyScienceTrait> = {
  sun: {
    thermalZh: '日冕高能粒子流使热电偶读数逼近量程极限，黑体辐射光谱呈现强烈的电离铁与氦发射线。',
    thermalEn: 'Coronal plasma drives the thermocouple toward saturation while intense ionized iron emission lines dominate the spectrum.',
    atmoZh: '传感器暴露在超音速太阳风质子流中，局部等离子体密度随日冕磁环剧烈脉动。',
    atmoEn: 'Immersed in supersonic solar-wind protons, local plasma density pulses strongly along coronal magnetic loops.',
    geologyZh: '光球层米粒组织的剧烈对流在引力梯度上激发出微弱但可辨识的低频日震谐波。',
    geologyEn: 'Violent photospheric convection cells imprint subtle helioseismic acoustic harmonics across the gravity gradient.',
    fieldZh: '行星际螺旋磁力线在此高度高度扭结，磁通量密度每隔数秒便出现一次磁重联尖峰。',
    fieldEn: 'Heliospheric magnetic field lines twist tightly here, registering frequent magnetic reconnection spikes.',
  },
  mercury: {
    thermalZh: '向阳面与阴影区之间存在超过 550 K 的断崖式温差，无大气缓冲令热辐射平衡近乎瞬时切换。',
    thermalEn: 'Sunlit rock and shadow exhibit an extreme 550 K thermal cliff with zero atmospheric buffering.',
    atmoZh: '气压腔仅捕获到太阳风溅射出的痕量钠、钙与氦原子外逸层，数值与硬真空无异。',
    atmoEn: 'Only a tenuous sodium-calcium exosphere sputtered by solar wind registers above hard vacuum.',
    geologyZh: '超比例的巨大液态铁核赋予水星异常偏高的平均密度，逆冲断层峭壁记录着星球早期的冷却收缩。',
    geologyEn: 'An oversized iron core yields remarkably high bulk density while lobate scarps record global planetary contraction.',
    fieldZh: '出乎意料的内禀偶极磁场虽然微弱，却仍在猛烈的太阳风动压下撑起了一道袖珍磁层弓激波。',
    fieldEn: 'A compact intrinsic dipole field carves out a miniature magnetospheric bow shock against fierce solar wind.',
  },
  venus: {
    thermalZh: '失控温室效应将热量死死锁在云层之下，近地表高达 735 K 的热浪令外壳散热片持续发烫。',
    thermalEn: 'Runaway greenhouse trapping locks 735 K heat beneath the cloud deck, pushing instrument thermal margins.',
    atmoZh: '96.5% 的高密度二氧化碳混杂着浓硫酸雾滴，底层大气呈现出接近超临界流体的粘稠折射特性。',
    atmoEn: 'Dense carbon dioxide laced with sulfuric acid droplets behaves nearly like a supercritical fluid near the surface.',
    geologyZh: '广阔的火山熔岩平原与冕状构造相对年轻，玄武岩风化壳在高温高压下发生缓慢的硫化物蚀变。',
    geologyEn: 'Vast basaltic lava plains and coronae look geologically young, chemically altered by hot sulfurous gases.',
    fieldZh: '缺乏内禀发电机磁场，太阳风直接与高层电离层相互作用，拖曳出长长的感应磁尾。',
    fieldEn: 'Lacking an internal dynamo, solar wind interacts directly with the upper ionosphere to form an induced magnetotail.',
  },
  earth: {
    thermalZh: '氮氧大气与海洋热容维持着温和宜人的热力学梯度，昼夜红外辐射通量平稳可控。',
    thermalEn: 'Nitrogen-oxygen air and oceanic heat capacity sustain a gentle, life-friendly thermodynamic gradient.',
    atmoZh: '78% 氮气、21% 氧气与循环水汽构成了层次分明的对流层与臭氧平流层结构。',
    atmoEn: 'Nitrogen, oxygen, and active water vapor organize into crisp tropospheric and stratospheric layers.',
    geologyZh: '活跃的硅酸盐板块构造、液态水侵蚀与生物圈沉积共同塑造了太阳系最富变化的多彩地貌。',
    geologyEn: 'Active plate tectonics, liquid-water erosion, and biosphere sedimentation sculpt uniquely diverse terrain.',
    fieldZh: '地核液态铁镍对流驱动着强劲的偶极地磁场，范艾伦辐射带忠实屏蔽着高能宇宙射线。',
    fieldEn: 'Outer-core convection powers a robust dipole geomagnetic shield flanked by dual Van Allen radiation belts.',
  },
  moon: {
    thermalZh: '缺乏空气对流传热，阳照面风化层迅速升温至 390 K，而环形山背阴处则深陷 100 K 严寒。',
    thermalEn: 'Without air convection, sunlit regolith bakes near 390 K while crater shadows plunge toward 100 K.',
    atmoZh: '传感器读数死寂归零——仅有微陨石撞击激起的极稀薄氩-40粒子在真空中一闪而过。',
    atmoEn: 'The chamber reads hard vacuum save for fleeting argon-40 atoms liberated by micrometeoroid impacts.',
    geologyZh: '暗色玄武岩月海质量瘤与古老斜长岩高地交错，玻璃质微珠与棱角分明的月尘紧紧吸附在探头上。',
    geologyEn: 'Dense basaltic maria mascons contrast with ancient anorthositic highlands coated in electrostatic agglutinate dust.',
    fieldZh: '全球偶极磁场早已在数十亿年前熄灭，但在撞击盆地对跖点仍能测到局部地壳剩磁异常涡旋。',
    fieldEn: 'Although the global dynamo died eons ago, localized crustal magnetic swirls persist around impact antipodes.',
  },
  mars: {
    thermalZh: '稀薄大气几乎留不住日落后的余温，地表温度在短短几个小时内便从冰点附近跌落至 190 K。',
    thermalEn: 'Thin air retains little daytime warmth, letting temperatures tumble rapidly toward 190 K after sunset.',
    atmoZh: '约 600 Pa 的稀薄二氧化碳气流中悬浮着微米级氧化铁赤铁矿尘埃，赋予天空独特的焦糖橘粉色泽。',
    atmoEn: 'Roughly 600 Pa of carbon dioxide carries fine iron-oxide dust aerosols that tint the sky butterscotch-amber.',
    geologyZh: '富铁玄武岩之上遍布硫酸盐、层状硅酸盐与古河道冲积扇痕迹，无声诉说着诺亚纪曾经奔流的液态水。',
    geologyEn: 'Sulfate and phyllosilicate strata atop basaltic crust preserve unmistakable fingerprints of ancient flowing water.',
    fieldZh: '南半球古老高地保留着强烈的条带状地壳剩磁，仿佛一枚被冻结在四十亿年前的古磁场化石。',
    fieldEn: 'Southern Noachian highlands retain intense striped crustal remanent magnetism frozen billions of years ago.',
  },
  phobos: {
    thermalZh: '细碎的多孔碳质风化层热惯量极低，穿过火星本影食相时表面温度在数分钟内骤降百余度。',
    thermalEn: 'Porous carbonaceous regolith loses heat within minutes whenever the moon slips into Mars umbral shadow.',
    atmoZh: '逃逸速度仅十余米每秒，任何挥发分子刚一释放便直接散逸进环火星轨道空间。',
    atmoEn: 'With escape velocity barely eleven meters per second, any outgassed molecule escapes straight into Mars orbit.',
    geologyZh: '不规则土豆状星体满布平行延伸的潮汐拉伸沟纹，整体密度偏低暗示内部属于松散的碎石堆结构。',
    geologyEn: 'Parallel tidal stress grooves score a low-density rubble-pile interior held loosely together by microgravity.',
    fieldZh: '微弱的火星太阳风尾流周期性掠过星表，静电效应令微细尘埃在明暗界线附近轻微悬浮。',
    fieldEn: 'Martian magnetotail plasma sweeps across the terminator, electrostatically levitating fine dust grains.',
  },
  deimos: {
    thermalZh: '厚达数十米的平滑尘埃毯缓冲了日照脉动，表面红外辐射比火卫一更加柔和均匀。',
    thermalEn: 'A thick, smooth regolith blanket softens solar heating cycles across this tiny outer Martian moon.',
    atmoZh: '绝对真空环境，连推进器微小的羽流残余气体都会瞬间扩散至无影无踪。',
    atmoEn: 'Hard vacuum prevails; even tiny thruster exhaust puffs disperse instantaneously into space.',
    geologyZh: '撞击坑多被柔和的碳质细尘填平，光谱特征与外主带 C 型含水碳质小行星高度吻合。',
    geologyEn: 'Craters are softly muted by regolith infill whose reflectance matches carbonaceous outer-belt asteroids.',
    fieldZh: '未检测到任何自有磁性，完全裸露在行星际磁场扇区边界的缓慢摆动之中。',
    fieldEn: 'Zero intrinsic magnetism is observed, leaving the moonlet fully exposed to interplanetary magnetic sectors.',
  },
  ceres: {
    thermalZh: '远日点微弱阳光令表面维持在 165 K 左右，撞击坑亮斑区域的较高反照率使其温度比周围暗区更低。',
    thermalEn: 'Faint sunlight keeps the surface near 165 K, with bright carbonate spots running noticeably cooler than dark plains.',
    atmoZh: '偶发的太阳加热使浅表冰层升华，在低空形成极其稀薄的瞬态水蒸气外逸霾。',
    atmoEn: 'Localized sublimation of shallow ice occasionally releases tenuous transient water-vapor plumes.',
    geologyZh: '暗色氨化粘土外壳之下蕴藏着富含碳酸钠与水冰的泥质地幔，亮斑正是地下卤水涌出留下的盐华结晶。',
    geologyEn: 'Ammoniated clays overlie an ice-rich mantle, while bright crater faculae reveal sodium-carbonate brine deposits.',
    fieldZh: '没有全球磁场，高导电性的残余地下卤水层对太阳风磁扰动产生微弱的涡流阻尼。',
    fieldEn: 'No dynamo field exists, though deep conductive brines subtly dampen passing solar-wind fluctuations.',
  },
  vesta: {
    thermalZh: '干燥致密的玄武岩表面快速响应日照变化，深达二十余公里的南极盆地底部常年阴冷。',
    thermalEn: 'Dry basaltic rock tracks insolation swiftly while deep south-polar basin floors linger in frigid shadow.',
    atmoZh: '毫无挥发分与气体包层，这是一颗彻底分异且干燥的原行星岩石残骸。',
    atmoEn: 'Completely devoid of volatiles, this differentiated protoplanet core sits in pristine interplanetary vacuum.',
    geologyZh: '完美保留了铁镍核、橄榄石地幔与钙长辉长无球粒陨石（HED）玄武岩地壳的完整火成岩分异剖面。',
    geologyEn: 'Igneous eucrite-diogenite crust confirms full planetary differentiation into core, mantle, and volcanic crust.',
    fieldZh: '古地壳辉石晶体中仍留存着四十五亿年前原行星液态金属核短暂跳动过的剩磁记忆。',
    fieldEn: 'Pyroxene crystals retain paleomagnetic traces of an ancient metallic core dynamo active 4.5 billion years ago.',
  },
  jupiter: {
    thermalZh: '行星内部引力收缩释放的热通量甚至超过了接收到的太阳辐射，深层大气越往下越炽热。',
    thermalEn: 'Internal Kelvin-Helmholtz heat flux exceeds absorbed sunlight, driving rising temperatures deeper into the clouds.',
    atmoZh: '氢氦狂风以每秒百米的速度撕扯着氨冰与硫化氢铵条带，大红斑反气旋风暴在下方翻涌不息。',
    atmoEn: 'Supersonic hydrogen-helium jets shear ammonia cloud bands around colossal anticyclonic storm vortices.',
    geologyZh: '脚下没有固态陆地——气态氢在数万巴高压下将平滑过渡为幽暗导电的液态金属氢海洋。',
    geologyEn: 'No solid surface exists below; gaseous hydrogen compresses continuously into an ocean of liquid metallic hydrogen.',
    fieldZh: '液态金属氢涡流激发出太阳系最狂暴的巨型磁层，高能电子辐射带令屏蔽壳体嗡嗡作响。',
    fieldEn: 'Metallic-hydrogen currents generate a colossal magnetosphere pulsing with fierce relativistic radiation belts.',
  },
  io: {
    thermalZh: '冰冷的 110 K 二氧化硫霜原与高达 1500 K 的硅酸盐熔岩湖同框并存，红外传感器遍地是刺目热点。',
    thermalEn: 'Frigid 110 K sulfur-dioxide frost borders 1,500 K silicate lava lakes, studding infrared maps with blazing hotspots.',
    atmoZh: '活火山喷出的二氧化硫与一氧化硫羽流在低空凝结成稀薄气幕，一入夜面便迅速冻结坍缩回地表。',
    atmoEn: 'Volcanic sulfur-dioxide plumes sustain a thin patchy atmosphere that freezes out across the night hemisphere.',
    geologyZh: '木星与欧罗巴、盖尼米德的拉普拉斯轨道共振引发剧烈潮汐揉搓，令整颗卫星每天都在由内而外重铺硫黄地表。',
    geologyEn: 'Laplace orbital resonance drives relentless tidal flexing, resurfacing the entire moon in colorful sulfur allotropes.',
    fieldZh: '穿越木星强磁场的导体星体连接起数百万安培的艾奥磁通管电流，电离硫等离子体环绕轨道发光。',
    fieldEn: 'Cutting across Jupiter field lines drives a multi-million-ampere flux-tube current feeding the Io plasma torus.',
  },
  europa: {
    thermalZh: '高反照率水冰外壳常年维持在 100 K 极寒，但年轻双脊裂隙处隐约透出略高于周边的潮汐摩擦微温。',
    thermalEn: 'High-albedo water ice stays locked near 100 K, though young double ridges hint at subtle tidal frictional warmth.',
    atmoZh: '木星磁层高能离子轰击冰面使水分子辐解，在表面上方留下一层极稀薄的纯氧分子外逸层。',
    atmoEn: 'Magnetospheric ion sputtering splits surface water molecules into a tenuous molecular-oxygen exosphere.',
    geologyZh: '纵横交错的红褐色水合硫酸镁盐线纹与康纳马拉破碎冰筏表明，十余公里冰壳下翻涌着全球性液态咸水海洋。',
    geologyEn: 'Hydrated salt ridges and chaos-terrain ice rafts point unmistakably to a global liquid ocean beneath the ice shell.',
    fieldZh: '磁力计捕捉到了随木星自转周期精确反相摆动的感应二次磁场——这是冰下存在导电咸水海洋的铁证！',
    fieldEn: 'An induced secondary magnetic field oscillates in step with Jupiter rotation—smoking-gun proof of a salty subsurface ocean!',
  },
  ganymede: {
    thermalZh: '亮色年轻冰沟与暗色古老粘土区反照率差异显著，造成局部表面热辐射呈现斑马纹状起伏。',
    thermalEn: 'Bright icy grooves and dark ancient terrains absorb sunlight unevenly, creating striped thermal profiles.',
    atmoZh: '极稀薄的辐解氧气外逸层在两极激发微弱的紫外极光辉光。',
    atmoEn: 'A whisper-thin radiolytic oxygen exosphere glows faintly with polar auroral emissions.',
    geologyZh: '岩石核、深层高压冰与夹层咸水海洋层层分异，拉伸断层沟槽记录着远古冰壳膨胀重塑的壮阔历史。',
    geologyEn: 'Fully differentiated rock and multi-phase ice layers bear extensive tectonic grooves from ancient crustal expansion.',
    fieldZh: '它是全太阳系唯一拥有自身内禀偶极磁场的卫星！磁层嵌套在木星巨型磁层内部，磁力线拓扑精妙绝伦。',
    fieldEn: 'Unique among all moons, Ganymede generates its own intrinsic dipole magnetosphere nested inside Jupiter giant field.',
  },
  callisto: {
    thermalZh: '覆盖冰面的暗色富碳尘埃吸收微弱阳光，正午表面温度升至 150 K 左右，水冰挥发极其缓慢。',
    thermalEn: 'Dark carbonaceous lag deposits warm gently toward 150 K at local noon while sublimating ice over eons.',
    atmoZh: '稀薄至极的二氧化碳与氧气外逸层紧贴古老撞击盆地底部。',
    atmoEn: 'A vanishingly thin carbon-dioxide and oxygen exosphere clings above ancient multi-ring basins.',
    geologyZh: '长达四十亿年未曾发生过地质重塑，瓦尔哈拉多环撞击盆地的冰岩混合地壳如时间胶囊般完好封存。',
    geologyEn: 'Unresurfaced for four billion years, the ice-rock crust preserves concentric Valhalla impact rings like a time capsule.',
    fieldZh: '没有内禀发电机，但缓变的感应磁响应暗示上百公里深处同样可能潜藏着高盐度液态水层。',
    fieldEn: 'While lacking an internal dynamo, subtle induced magnetic responses hint at a deep briny ocean layer.',
  },
  saturn: {
    thermalZh: '氦雨在深层氢海洋中沉降释放引力潜热，北极巨大的六边形急流涡旋边缘红外辐射层次分明。',
    thermalEn: 'Helium rain settling deep inside releases gravitational warmth beneath Saturn iconic hexagonal polar jet stream.',
    atmoZh: '淡金色氨冰霾层之下劲风呼啸，赤道高空顺行风速高达每秒 400 米以上。',
    atmoEn: 'Beneath pale-gold ammonia haze, equatorial winds scream eastward at over four hundred meters per second.',
    geologyZh: '气态包层之外环绕着由亿万颗纯水冰晶微粒组成的壮丽光环，牧羊犬卫星在环缝间激起螺旋密度波。',
    geologyEn: 'Countless pure water-ice particles orbit in razor-thin rings sculpted by shepherd-moon spiral density waves.',
    fieldZh: '奇特的是，土星磁场轴与自转轴几乎实现了 0° 完美重合，环平面附近的等离子体环境格外宁静洁净。',
    fieldEn: 'Remarkably, Saturn magnetic dipole aligns almost perfectly with its spin axis to within a fraction of a degree.',
  },
  titan: {
    thermalZh: '94 K 的深低温恰好处于甲烷的三相点附近，使得甲烷在这里像地球上的水一样成云、降雨并汇聚成海！',
    thermalEn: 'At 94 K—right near methane triple point—hydrocarbons condense into clouds, fall as rain, and pool into seas!',
    atmoZh: '表面气压高达 1.45 atm！95% 的浓厚氮气与 5% 甲烷在紫外光解下合成漫天橙色托林复杂有机气溶胶。',
    atmoEn: 'At 1.45 atm surface pressure, dense nitrogen and methane photolyze into an orange haze of complex organic tholins.',
    geologyZh: '坚硬如花岗岩的水冰基岩被液态甲烷河道冲刷成圆润冰卵石，赤道绵延着深褐色的固态碳氢化合物沙丘。',
    geologyEn: 'Water-ice bedrock harder than granite sits alongside dark hydrocarbon sand dunes and mirror-smooth liquid methane seas.',
    fieldZh: '平时受土星磁层庇护，偶尔在远土点探出磁层顶直面外太阳系清冷的太阳风。',
    fieldEn: 'Mostly sheltered inside Saturn magnetosphere, Titan occasionally excursions past the magnetopause into raw solar wind.',
  },
  enceladus: {
    thermalZh: '洁白冰原仅有 75 K，但南极四条平行“虎纹”裂谷底部却涌动着超过 190 K 的异常热流！',
    thermalEn: 'Snow-white plains shiver at 75 K, yet the four south-polar Tiger Stripe fractures glow above 190 K!',
    atmoZh: '南极冰火山间歇泉以超音速向太空喷射水蒸气、分子氢、二氧化碳与硅酸盐纳米冰晶，不断补给土星 E 环。',
    atmoEn: 'Supersonic south-polar cryogeysers jet water vapor, molecular hydrogen, and ice grains directly into Saturn E ring.',
    geologyZh: '接近 1.0 的几何反照率令表面如新雪般耀眼，喷流中的纳米二氧化硅颗粒证明海底正有热液喷口活跃运转。',
    geologyEn: 'Fresh snow-white ice and silica nanograins confirm active hydrothermal vents operating on an ocean floor below.',
    fieldZh: '带电冰尘羽流扰动着土星磁力线，在磁通管中激发出清晰的阿尔芬翼电流信号。',
    fieldEn: 'Charged ice-grain plumes bend local Saturnian magnetic field lines into distinct Alfvén-wing signatures.',
  },
  mimas: {
    thermalZh: '热红外图像呈现出奇妙的“吃豆人”状温度分布，高能电子轰击改变了低纬前导半球的冰晶导热率。',
    thermalEn: 'Thermal infrared mapping reveals a curious Pac-Man anomaly caused by electron-sintered ice grain conductivity.',
    atmoZh: '冰冷寂静的真空世界，没有检测到明显的气态喷流活动。',
    atmoEn: 'Cold, silent vacuum surrounds this small inner moon with no active volatile venting detected.',
    geologyZh: '直径达星体三分之一的巨型赫歇尔撞击坑几乎将这颗冰卫星震碎，中央峰如高塔般耸立在坑底。',
    geologyEn: 'The immense Herschel crater spans a third of the moon diameter—an impact that nearly shattered Mimas apart.',
    fieldZh: '深处土星内磁层高能电子带之中，冰面积累着显著的负静电势。',
    fieldEn: 'Orbiting deep inside Saturn inner electron belt, the icy surface accumulates noticeable electrostatic charge.',
  },
  iapetus: {
    thermalZh: '暗如沥青的前导半球比洁白如雪的后随半球高出近 30 K，驱动水冰分子持续向亮面单向热迁移！',
    thermalEn: 'The pitch-dark leading hemisphere runs nearly 30 K warmer than the bright trailing side, driving runaway thermal ice migration!',
    atmoZh: '水分子从暗面缓慢升华并在寒冷亮面重新凝结，整个大气过程在百万年时间尺度上静默发生。',
    atmoEn: 'Sublimating water molecules hop ballistically from dark terrain to cold-trap permanently on the bright hemisphere.',
    geologyZh: '一道高达 20 公里的雄伟赤道山脊环抱星体腰线，令整颗卫星在侧视下宛如一枚精巧的双壳核桃。',
    geologyEn: 'A towering 20 km equatorial mountain ridge girdles the moon waist, giving Iapetus its unmistakable walnut silhouette.',
    fieldZh: '远离土星主辐射带，行星际尘埃与外磁层等离子体在此交汇沉积。',
    fieldEn: 'Far outside Saturn main radiation belts, outer-moon dust and weak magnetospheric plasma gently sweep past.',
  },
  uranus: {
    thermalZh: '它是太阳系内热释放最微弱的行星，云顶温度低至 50 K，呈现出近乎凝固的极寒宁静。',
    thermalEn: 'Emitting almost zero excess internal heat, Uranus cloud tops drop near 50 K—the coldest planetary atmosphere.',
    atmoZh: '氢、氦与约 2.3% 的甲烷吸收掉阳光中的红光波段，散射出柔和纯净的青玉色光泽。',
    atmoEn: 'Methane gas absorbs red wavelengths from distant sunlight, scattering back a serene cyan-aquamarine hue.',
    geologyZh: '气态冰巨星包层之下没有岩石地表，而是由水、氨与甲烷在高温高压下构成的深邃超离子“热冰”地幔。',
    geologyEn: 'Beneath the cyan gas envelope lies a deep mantle of hot, dense superionic water-ammonia-methane fluid.',
    fieldZh: '侧躺 98° 自转的天王星拥有一颗偏离中心且倾斜 59° 的古怪四极磁场，磁尾在太空中拧成了螺旋开瓶器状！',
    fieldEn: 'Tilted 59 degrees off its sideways spin axis, the off-center magnetic field twists into a corkscrew magnetotail!',
  },
  miranda: {
    thermalZh: '60 K 的严寒冻结了一切水冰流变，高耸悬崖背阴面几乎处于漫长的极夜深冻中。',
    thermalEn: 'Deep 60 K cold locks water-ice cliffs rigid across long decades-long Uranian seasonal shadows.',
    atmoZh: '极寒令水冰蒸气压趋近于零，周围是纯净的外太阳系高真空。',
    atmoEn: 'Vapor pressure of water ice vanishes at 60 K, leaving pure outer-system vacuum overhead.',
    geologyZh: '拼布般交错的冕状槽沟与落差近 20 公里的维罗纳断崖共存，仿佛一颗曾被撞碎又重新拼合的奇异冰球。',
    geologyEn: 'Patchwork coronae and the 20 km Verona Rupes cliff make Miranda look shattered and reassembled.',
    fieldZh: '随天王星偏心倾斜磁层的快速旋转，周围磁场矢量发生着剧烈的周期性翻滚。',
    fieldEn: 'Local magnetic field vectors tumble dramatically as Uranus lopsided magnetosphere sweeps past.',
  },
  neptune: {
    thermalZh: '尽管距日三十天文单位，强劲的内热驱动却在寒冷云顶激起了全太阳系最迅猛的狂飙风暴！',
    thermalEn: 'Despite faint sunlight at 30 AU, strong internal heat drives the fastest supersonic winds in the solar system!',
    atmoZh: '深蓝色甲烷云海之上漂浮着洁白的甲烷冰卷云条带，风速逼近每秒 600 米。',
    atmoEn: 'Bright white methane-ice cirrus streaks race at nearly 600 m/s above deep cobalt-blue cloud decks.',
    geologyZh: '高压深处碳氢分子裂解聚合，理论模型推测超离子地幔深处可能飘落着微小的金刚石结晶雨。',
    geologyEn: 'Extreme pressures deep within the ice-giant mantle may dissociate hydrocarbons into sinking diamond rain.',
    fieldZh: '偏离行星中心半个半径的多极磁场由浅层导电冰幔发电机产生，辐射带形态奇诡多变。',
    fieldEn: 'An offset multipolar field generated within the shallow ionic ice mantle produces complex asymmetric radiation zones.',
  },
  triton: {
    thermalZh: '表面温度低至 38 K！微弱的阳光穿透透明固态氮冰层产生固相温室效应，引爆底部氮气间歇泉。',
    thermalEn: 'At a frigid 38 K, faint sunlight penetrates translucent nitrogen ice to trigger explosive sub-ice geysers.',
    atmoZh: '仅有地球海平面七万分之一气压的极稀薄氮气大气中，高空风将黑色有机烟尘吹成水平羽流条带。',
    atmoEn: 'Microbar-pressure nitrogen winds shear dark geyser plumes horizontally eight kilometers above the surface.',
    geologyZh: '独特的“哈密瓜皮”冰火山凹坑地貌年轻而洁净，逆行轨道揭示它本是一颗被海王星捕获的柯伊伯带矮行星。',
    geologyEn: 'Young cantaloupe cryovolcanic terrain and a retrograde orbit betray Triton origin as a captured Kuiper Belt world.',
    fieldZh: '海王星倾斜磁层每十四小时扫过一次其逆行轨道，在电离层激发出强烈的感应电流。',
    fieldEn: 'Neptune tilted magnetosphere sweeps across Triton retrograde orbit, driving strong ionospheric induction.',
  },
  pluto: {
    thermalZh: '40 K 的极寒世界里，固态氮冰的粘性足以像冰川一样流动，而水冰则坚硬得筑起了海拔六千米的崇山峻岭！',
    thermalEn: 'At 40 K, solid nitrogen flows viscously like glaciers while water-ice bedrock towers into 6 km mountain ranges!',
    atmoZh: '约 1 Pa 的氮气-甲烷稀薄大气在紫外光化学作用下凝结出多达二十层淡蓝色的托林有机薄霾。',
    atmoEn: 'One Pascal of nitrogen and methane forms twenty delicate layers of pale-blue photochemical haze high overhead.',
    geologyZh: '心形的斯普特尼克平原布满缓慢翻滚的热对流氮冰多边形网格，暗红色的克苏鲁斑沉淀着亿万年的有机托林雪。',
    geologyEn: 'Heart-shaped Sputnik Planitia churns with convective nitrogen-ice cells beside dark-red tholin-coated highlands.',
    fieldZh: '未检测到内禀磁场，逃逸的大气分子与稀薄的外日球层太阳风交织出宽阔的等离子体尾迹。',
    fieldEn: 'Unmagnetized Pluto interacts gently with distant solar wind through a broad atmospheric pickup-ion wake.',
  },
  charon: {
    thermalZh: '潮汐双星相互锁定在约 50 K 的幽暗深空中，北极红褐色极冠成为逃逸甲烷分子的天然冷阱。',
    thermalEn: 'Mutually tidally locked near 50 K, Charon north pole cold-traps escaping Plutonian methane into reddish tholins.',
    atmoZh: '引力不足以束缚挥发气体，偶尔从冥王星飘散而来的甲烷分子在此冻结后被紫外线染成暗红。',
    atmoEn: 'Lacking an atmosphere of its own, stray methane drifting from Pluto freezes onto the polar cap and reddens under UV.',
    geologyZh: '横贯星球的塞伦尼蒂大裂谷记录着远古地下海洋整体冻结体积膨胀时撑裂整个水冰地壳的壮观瞬间。',
    geologyEn: 'Planet-girdling Serenity Chasma records the dramatic ancient expansion when a subsurface water ocean froze solid.',
    fieldZh: '静谧的柯伊伯带边缘仅余微弱的行星际磁场涟漪，背景电磁噪声低得令人屏息。',
    fieldEn: 'Out near the Kuiper Belt frontier, electromagnetic background noise drops to a whisper-quiet baseline.',
  },
};

function getBodyTrait(bodyId: string, bodyNameZh: string, bodyNameEn: string): BodyScienceTrait {
  const key = bodyId.trim().toLowerCase();
  return (
    BODY_SCIENCE_TRAITS[key] ?? {
      thermalZh: `${bodyNameZh}表面的热辐射通量呈现出与太阳距离和局部反照率高度吻合的热平衡曲线。`,
      thermalEn: `Thermal flux across ${bodyNameEn} follows a clean radiative equilibrium curve governed by local albedo.`,
      atmoZh: `传感器精确记录了${bodyNameZh}周围空间的环境气体分子分压与微粒散射基线。`,
      atmoEn: `Sensors logged a clean baseline of ambient gas partial pressure and particle scattering around ${bodyNameEn}.`,
      geologyZh: `${bodyNameZh}的地表矿物反射谱与密度梯度揭示了其自太阳系早期演化至今的岩冰层序。`,
      geologyEn: `Mineral reflectance and density gradients across ${bodyNameEn} reveal its primordial rock-ice stratigraphy.`,
      fieldZh: `${bodyNameZh}周边的等离子体与磁场环境清晰反映出太阳风与星体介质的耦合边界。`,
      fieldEn: `Local plasma and field readings around ${bodyNameEn} trace a sharp solar-wind interaction boundary.`,
    }
  );
}

/**
 * 为全部 13 种科学仪器在不同天体、6 种情境与特定地貌区生成 2~3 句富有硬核航天趣味的中英文科学观测报告
 */
export function generateScienceFlavorText(
  experimentId: string,
  bodyId: string,
  bodyNameZh: string,
  situation: ScienceSituation,
  biomeNameZh: string,
): { zh: string; en: string } {
  const exp = normalizeExperimentId(experimentId);
  const normBodyId = bodyId.trim().toLowerCase();
  const bodyNameEn = BODY_NAME_EN_MAP[normBodyId] ?? bodyId;
  const biomeLabelZh = biomeNameZh?.trim() || `${bodyNameZh}观测区`;
  const sit = SITUATION_LABEL[situation] ?? SITUATION_LABEL.inSpaceLow;
  const trait = getBodyTrait(normBodyId, bodyNameZh, bodyNameEn);
  const inSpace = situation === 'inSpaceLow' || situation === 'inSpaceHigh';
  const onSurface = situation === 'landed' || situation === 'splashed';

  switch (exp) {
    case 'thermometer':
      return {
        zh: `铂电阻温度探头在${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）完成多点采样。${trait.thermalZh}${
          inSpace
            ? '由于处于真空环境，读数主要反映仪器遮阳罩自身的辐射热平衡，热控工程师在遥测日志旁默默打了个勾。'
            : '局部微地形阴影引起的细微热惯量滞后已被完整记录，远望科学院对这组高信噪比曲线赞不绝口。'
        }`,
        en: `The platinum resistance thermometer completed multi-point sampling over ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${trait.thermalEn} ${
          inSpace
            ? 'In vacuum, readings primarily reflect radiative equilibrium across the sensor sunshade—thermal engineers nodded with approval.'
            : 'Subtle thermal-inertia lag across local terrain shadows was captured cleanly for planetary climate modeling.'
        }`,
      };

    case 'barometer':
      return {
        zh: `电容膜片气压计在${bodyNameZh}「${biomeLabelZh}」处于${sit.zh}下开启进气腔。${trait.atmoZh}${
          inSpace
            ? '指针纹丝不动地贴在零刻度线上，再次从实验物理学角度证实了“太空里真的没有气压”这一常识。'
            : '标高压力梯度曲线与气动阻力遥测严丝合缝，可直接用于校准后续再入与降落伞开伞高度参数。'
        }`,
        en: `The capacitance diaphragm barometer opened its intake port at ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${trait.atmoEn} ${
          inSpace
            ? 'The needle rests stubbornly on zero, empirically confirming once again that outer space contains remarkably little air pressure.'
            : 'Scale-height pressure gradients match aerodynamic drag telemetry, refining parachute deployment models.'
        }`,
      };

    case 'gravimeter':
      return {
        zh: `超导微重力梯度仪针对${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）解算出毫伽级重力异常场。${trait.geologyZh}自由落体谐振质量块的微小相位漂移已修正航天器自身结构振动干扰，可用于反演深部地幔与核层质量分布。`,
        en: `The precision gravimeter resolved milligal-level mass anomalies across ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${trait.geologyEn} After filtering out spacecraft structural micro-vibrations, the harmonic proof-mass data constrains deep interior mass distribution.`,
      };

    case 'seismometer':
      return {
        zh: `三轴宽频带地震仪在${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）执行高灵敏度振动拾取。${
          onSurface
            ? `传感器底座与地表耦合良好，成功捕捉到热胀冷缩微裂隙波与远方微陨石撞击激起的P波回响。${trait.geologyZh}`
            : '由于航天器尚未接触固态地表，地震检波器主要录下了反作用轮轴承的轻微嗡鸣与燃料箱晃动声——不过作为本底噪声标定依然颇具工程价值。'
        }`,
        en: `The tri-axial broadband seismometer ran high-gain acoustic acquisition at ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${
          onSurface
            ? `Firmly coupled to the surface, the geophone captured thermal-cracking microseisms and distant meteoroid P-wave echoes. ${trait.geologyEn}`
            : 'Without ground contact, the sensor mostly recorded reaction-wheel hum and propellant slosh—still useful for structural calibration!'
        }`,
      };

    case 'atmosphere':
      return {
        zh: `四极杆气体质谱大气分析仪在${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）完成同位素丰度扫描。${trait.atmoZh}痕量惰性气体氩与氙的同位素比值提供了关键线索，揭示了该天体早期挥发分吸积与太阳风剥蚀演化的漫长历史。`,
        en: `The quadrupole gas mass spectrometer scanned isotopic abundances at ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${trait.atmoEn} Noble-gas isotope ratios of argon and xenon provide sharp constraints on primordial volatile accretion and atmospheric escape.`,
      };

    case 'fluid':
      return {
        zh: `流体观察罐舱门缓缓滑开，青绿色示踪胶体在${bodyNameZh}「${biomeLabelZh}」的${sit.zh}环境中呈现出奇妙的表面张力构型。${
          inSpace
            ? '失重状态下液体聚拢成一颗晶莹剔透的脉动圆球，每当姿态喷口微调时便泛起教科书般的毛细表面波。'
            : `在当地重力与热环境共同作用下，罐内胶体分层对流与边缘浸润角发生了微妙偏移。${trait.thermalZh}`
        }`,
        en: `As the canister shutter slid open at ${bodyNameEn} (${biomeLabelZh}, ${sit.en}), the cyan-green tracer fluid assumed striking surface-tension geometries. ${
          inSpace
            ? 'Under microgravity, the liquid coalesced into a shimmering oscillating sphere rippling with textbook capillary waves.'
            : `Under local gravity and ambient thermal conditions, Marangoni convection cells shifted noticeably inside the vial. ${trait.thermalEn}`
        }`,
      };

    case 'materials':
      return {
        zh: `材料实验舱侧门开启，将碳纤维复合材料、聚合物涂层与光学石英样品盘暴露在${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）环境中。${trait.atmoZh}紫外辐照与带电粒子轰击在涂层试片上留下了微米级蚀刻纹理，这些一手老化数据将直接指导下一代深空航天器蒙皮选材。`,
        en: `The materials bay exposed carbon composites, polymer coatings, and quartz coupons to ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${trait.atmoEn} UV flux and charged-particle bombardment left microscopic surface etching vital for engineering future deep-space hull coatings.`,
      };

    case 'magnetometer':
      return {
        zh: `折叠磁力计伸杆向舱外完全展开以远离船载电源电磁干扰，对${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）执行三轴磁通门测绘。${trait.fieldZh}连续记录的磁场矢量倾角与等离子体波频谱已打包成帧，清晰勾勒出局部空间电流片的精细三维轮廓。`,
        en: `Extended clear of spacecraft power buses, the fluxgate magnetometer mapped vector fields at ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${trait.fieldEn} Continuous inclination and plasma-wave spectra trace the local three-dimensional current-sheet geometry.`,
      };

    case 'radar':
      return {
        zh: `合成孔径雷达高度计向${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）发射宽带微波脉冲串并解析后向散射回波。${trait.geologyZh}次表层介电常数反演剖面穿透了表层松散覆盖物，清晰显露出数十米深处的基岩界面与潜在冰层反射面。`,
        en: `The synthetic-aperture radar altimeter bounced microwave pulse trains across ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${trait.geologyEn} Subsurface dielectric echoes penetrated loose overburden to reveal buried bedrock contacts and potential ice reflectors.`,
      };

    case 'mapper':
      return {
        zh: `轨道多光谱测绘仪的推扫式光学镜头掠过${bodyNameZh}「${biomeLabelZh}」（${sit.zh}），同步采集可见光至热红外共 16 个波段的反射光谱。${trait.geologyZh}拼接生成的数字高程模型（DEM）与矿物丰度伪彩色图精度极高，足以作为后续精确着陆选址的黄金基准图。`,
        en: `The push-broom multispectral mapper swept across ${bodyNameEn} (${biomeLabelZh}, ${sit.en}) across sixteen visible-to-infrared bands. ${trait.geologyEn} Resulting digital elevation models and mineral abundance maps provide a gold-standard baseline for precision landing selection.`,
      };

    case 'telescope':
      return {
        zh: `太空望远镜遮光门开启，主镜指向${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）周边的深空视场执行长时间衍射极限曝光。${
          inSpace
            ? `摆脱了稠密大气湍流与天光散射干扰后，星点点扩散函数锐利如针尖，光谱仪同时捕获了精细的吸收线特征。${trait.fieldZh}`
            : '尽管低层气流闪烁略微展宽了焦平面星像，窄带滤光片依然分离出了极具价值的局部辉光与气溶胶散射特征。'
        }`,
        en: `With its aperture door open at ${bodyNameEn} (${biomeLabelZh}, ${sit.en}), the space telescope performed diffraction-limited exposures. ${
          inSpace
            ? `Free from atmospheric seeing turbulence, stellar point-spread functions resolved razor-sharp alongside crisp spectral lines. ${trait.fieldEn}`
            : 'Despite local atmospheric scintillation, narrowband filters isolated valuable aerosol scattering and airglow features.'
        }`,
      };

    case 'surfaceExp':
      return {
        zh: `长期地表实验站在${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）展开太阳能/同位素供电阵与多通道环境传感器组。${trait.geologyZh}这套自持科学站在飞船离港后仍将跨越昼夜持续回传热流、微震与辐射长期演化序列，填补单次短暂飞掠的观测空白。`,
        en: `The deployable surface station powered up its multi-sensor suite at ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${trait.geologyEn} Operating autonomously across full diurnal cycles, the package transmits long-baseline heat-flow and radiation time series.`,
      };

    case 'sampleArm':
      return {
        zh: `多关节机械采样臂在${bodyNameZh}「${biomeLabelZh}」（${sit.zh}）平稳伸出铲斗与微钻头，密封采集了一份未受推进尾焰污染的原位样品。${
          onSurface
            ? `颗粒分选与激光诱导击穿光谱（LIBS）初检发现了令人振奋的原生晶格矿物与挥发分包裹体！${trait.geologyZh}`
            : '采样铲在空中挥舞了一圈，只收集到少量高层气溶胶微尘与推进剂残余分子，密封罐已妥善锁紧待检。'
        }`,
        en: `The articulated robotic sampling arm extended its scoop and micro-corer at ${bodyNameEn} (${biomeLabelZh}, ${sit.en}). ${
          onSurface
            ? `Laser-induced breakdown spectroscopy of the sealed regolith core revealed pristine mineral grains and volatile inclusions! ${trait.geologyEn}`
            : 'Sweeping through open air above the surface, the scoop captured trace high-altitude dust particulates inside its hermitic seal.'
        }`,
      };
  }
}

// ============================================================================
// 4. 八类动态合同生成器（严格遵循 06 文档第 6 章）
// ============================================================================

const DAY_SEC = 86_400;

interface MilestoneTemplate {
  id: string;
  minReputation: number;
  prereqMilestoneId?: string;
  requiredTechAny?: string[];
  titleZh: string;
  titleEn: string;
  briefingZh: string;
  briefingEn: string;
  objectives: Omit<ContractObjective, 'completed'>[];
  advanceFunds: number;
  rewardFunds: number;
  rewardScience: number;
  rewardReputation: number;
}

const MILESTONE_CHAIN: MilestoneTemplate[] = [
  {
    id: 'contract_ms_first_altitude',
    minReputation: 0,
    titleZh: '初试锋芒：突破 5,000 m 高空',
    titleEn: 'First Wings: Reach 5,000 m Altitude',
    briefingZh: '星途航天局正式挂牌成立！请组装我们的第一枚试验火箭，从赤道星港升空突破 5,000 m 高度，验证基础推进与飞行遥测链路。',
    briefingEn: 'Starward Space Agency is officially open! Launch our first test rocket above 5,000 m to validate propulsion and telemetry.',
    objectives: [
      {
        id: 'obj_alt_5k',
        textZh: '在地球飞行高度达到 5,000 m',
        textEn: 'Reach an altitude of 5,000 m above Earth',
        checkKind: 'reachAltitude',
        targetBodyId: 'earth',
        minAltM: 5_000,
      },
    ],
    advanceFunds: 4_000,
    rewardFunds: 10_000,
    rewardScience: 5,
    rewardReputation: 12,
  },
  {
    id: 'contract_ms_stratosphere',
    minReputation: 0,
    prereqMilestoneId: 'contract_ms_first_altitude',
    titleZh: '刺破平流层：飞抵 30 km 高空',
    titleEn: 'Piercing the Stratosphere: Reach 30 km',
    briefingZh: '低空试飞大获成功！现在请进一步优化推重比与气动外形，冲上 30,000 m 平流层高空，一睹深蓝色天穹弧线。',
    briefingEn: 'Build a higher-impulse sounding vehicle to climb past 30,000 m into the upper stratosphere.',
    objectives: [
      {
        id: 'obj_alt_30k',
        textZh: '在地球飞行高度达到 30,000 m',
        textEn: 'Reach an altitude of 30,000 m above Earth',
        checkKind: 'reachAltitude',
        targetBodyId: 'earth',
        minAltM: 30_000,
      },
    ],
    advanceFunds: 6_000,
    rewardFunds: 16_000,
    rewardScience: 8,
    rewardReputation: 18,
  },
  {
    id: 'contract_ms_reach_space',
    minReputation: 0,
    prereqMilestoneId: 'contract_ms_first_altitude',
    titleZh: '跨越卡门边界：进入太空（70 km）',
    titleEn: 'Edge of Space: Cross 70 km Altitude',
    briefingZh: '地球大气层顶位于 70,000 m。突破这一高度，我们的航天器将首次真正进入寂静无垠的外层空间！',
    briefingEn: 'Earth atmosphere ends at 70,000 m. Ascend past this threshold to enter outer space for the very first time!',
    objectives: [
      {
        id: 'obj_alt_70k',
        textZh: '飞越 70,000 m 地球大气层顶进入太空',
        textEn: 'Cross 70,000 m above Earth into space',
        checkKind: 'reachAltitude',
        targetBodyId: 'earth',
        minAltM: 70_000,
      },
    ],
    advanceFunds: 10_000,
    rewardFunds: 26_000,
    rewardScience: 15,
    rewardReputation: 30,
  },
  {
    id: 'contract_ms_first_orbit',
    minReputation: 10,
    prereqMilestoneId: 'contract_ms_reach_space',
    titleZh: '第一宇宙速度：首次进入地球轨道',
    titleEn: 'First Cosmic Velocity: Orbit Earth',
    briefingZh: '垂直上升只会落回地面，真正的太空航行需要横向轨道速度！执行重力转向并在远地点加速圆轨，建立近地点高于 70 km 的闭合环地轨道。',
    briefingEn: 'Execute a gravity turn and circularize above 70 km periapsis to achieve your first stable Earth orbit.',
    objectives: [
      {
        id: 'obj_orbit_earth',
        textZh: '进入稳定的环地球闭合轨道（近地点 > 70 km）',
        textEn: 'Enter a stable closed orbit around Earth (Pe > 70 km)',
        checkKind: 'enterOrbit',
        targetBodyId: 'earth',
        minPeriapsisM: 70_000,
      },
    ],
    advanceFunds: 16_000,
    rewardFunds: 45_000,
    rewardScience: 25,
    rewardReputation: 50,
  },
  {
    id: 'contract_ms_orbital_return',
    minReputation: 25,
    prereqMilestoneId: 'contract_ms_first_orbit',
    titleZh: '平安归来：轨道飞行与再入回收',
    titleEn: 'Safe Return: Orbital Flight & Recovery',
    briefingZh: '入轨只是旅程的一半。请发射一艘配备隔热罩与降落伞的飞船进入地球轨道，随后制动再入大气层并安全着陆或溅落回地球。',
    briefingEn: 'Achieve Earth orbit, perform a deorbit burn, survive atmospheric heating, and recover safely on Earth.',
    objectives: [
      {
        id: 'obj_orb_ret_1',
        textZh: '进入环地球轨道',
        textEn: 'Enter Earth orbit',
        checkKind: 'enterOrbit',
        targetBodyId: 'earth',
      },
      {
        id: 'obj_orb_ret_2',
        textZh: '在地球表面安全着陆或海面溅落',
        textEn: 'Land or splash down safely back on Earth',
        checkKind: 'returnHome',
        targetBodyId: 'earth',
      },
    ],
    advanceFunds: 20_000,
    rewardFunds: 55_000,
    rewardScience: 30,
    rewardReputation: 45,
  },
  {
    id: 'contract_ms_moon_orbit',
    minReputation: 45,
    prereqMilestoneId: 'contract_ms_first_orbit',
    titleZh: '奔月计划：进入环月球轨道',
    titleEn: 'Lunar Bound: Enter Orbit Around the Moon',
    briefingZh: '夜空中的银色近邻正在召唤！执行地月转移点火切入月球引力圈，并在近月点逆行制动进入稳定的环月轨道。',
    briefingEn: 'Perform a trans-lunar injection burn and capture into a stable closed orbit around the Moon.',
    objectives: [
      {
        id: 'obj_moon_orb',
        textZh: '进入稳定的环月球闭合轨道',
        textEn: 'Establish a stable orbit around the Moon',
        checkKind: 'enterOrbit',
        targetBodyId: 'moon',
      },
    ],
    advanceFunds: 28_000,
    rewardFunds: 78_000,
    rewardScience: 50,
    rewardReputation: 70,
  },
  {
    id: 'contract_ms_moon_landing',
    minReputation: 70,
    prereqMilestoneId: 'contract_ms_moon_orbit',
    titleZh: '静海足迹：首次月球表面软着陆',
    titleEn: 'Lunar Touchdown: Land Softly on the Moon',
    briefingZh: '月球没有大气可供伞降减速，一切全凭反推发动机与着陆腿！请在月球表面实现受控软着陆，镌刻历史性的一步。',
    briefingEn: 'With zero atmosphere for parachutes, execute a powered descent to touch down softly on the lunar surface.',
    objectives: [
      {
        id: 'obj_moon_land',
        textZh: '在月球表面完好软着陆',
        textEn: 'Land intact on the surface of the Moon',
        checkKind: 'landOnBody',
        targetBodyId: 'moon',
      },
    ],
    advanceFunds: 42_000,
    rewardFunds: 120_000,
    rewardScience: 85,
    rewardReputation: 110,
  },
  {
    id: 'contract_ms_moon_return',
    minReputation: 100,
    prereqMilestoneId: 'contract_ms_moon_landing',
    titleZh: '荣耀凯旋：登月并安全返回地球',
    titleEn: 'Apollo Triumph: Lunar Landing & Earth Return',
    briefingZh: '在月球表面成功着陆后再次点火升空，脱离月球引力重返地球大气层并安全着陆回收！',
    briefingEn: 'Land on the Moon, launch back into lunar orbit, and return safely home to Earth.',
    objectives: [
      {
        id: 'obj_moon_ret_1',
        textZh: '在月球表面软着陆',
        textEn: 'Land on the Moon',
        checkKind: 'landOnBody',
        targetBodyId: 'moon',
      },
      {
        id: 'obj_moon_ret_2',
        textZh: '返航并在地球安全着陆或溅落',
        textEn: 'Return and land or splash down safely on Earth',
        checkKind: 'returnHome',
        targetBodyId: 'earth',
      },
    ],
    advanceFunds: 60_000,
    rewardFunds: 185_000,
    rewardScience: 130,
    rewardReputation: 150,
  },
  {
    id: 'contract_ms_mars_landing',
    minReputation: 140,
    prereqMilestoneId: 'contract_ms_moon_landing',
    titleZh: '远征红色星球：环绕并着陆火星',
    titleEn: 'Red Planet Expedition: Land on Mars',
    briefingZh: '利用霍曼行星际转移窗口飞往火星！火星大气稀薄，建议结合隔热罩、超音速降落伞与着陆末段反推实现安全软着陆。',
    briefingEn: 'Transfer across interplanetary space to Mars and achieve a controlled soft landing on the Red Planet.',
    objectives: [
      {
        id: 'obj_mars_land',
        textZh: '在火星表面实现软着陆',
        textEn: 'Land intact on the surface of Mars',
        checkKind: 'landOnBody',
        targetBodyId: 'mars',
      },
    ],
    advanceFunds: 85_000,
    rewardFunds: 260_000,
    rewardScience: 200,
    rewardReputation: 180,
  },
  {
    id: 'contract_ms_venus_landing',
    minReputation: 160,
    prereqMilestoneId: 'contract_ms_moon_landing',
    titleZh: '琥珀云海之下：探测器着陆金星',
    titleEn: 'Beneath Amber Skies: Land on Venus',
    briefingZh: '向内太阳系进发，挑战浓厚高压高温的金星大气层，将一艘坚固的着陆器送达金星玄武岩平原。',
    briefingEn: 'Brave crushing pressure and scorching heat to land an armored probe on the surface of Venus.',
    objectives: [
      {
        id: 'obj_venus_land',
        textZh: '在金星表面软着陆',
        textEn: 'Land intact on the surface of Venus',
        checkKind: 'landOnBody',
        targetBodyId: 'venus',
      },
    ],
    advanceFunds: 80_000,
    rewardFunds: 240_000,
    rewardScience: 190,
    rewardReputation: 165,
  },
  {
    id: 'contract_ms_mercury_landing',
    minReputation: 200,
    prereqMilestoneId: 'contract_ms_venus_landing',
    titleZh: '逐日信使：首次着陆水星',
    titleEn: 'Sunlit Messenger: Land on Mercury',
    briefingZh: '深入太阳深邃引力井需要极其可观的 Δv 预算。设计高比冲多级飞船或核/电推进船，在水星表面实现精准反推着陆。',
    briefingEn: 'Overcome massive heliocentric velocity requirements to execute a powered landing on Mercury.',
    objectives: [
      {
        id: 'obj_mercury_land',
        textZh: '在水星表面软着陆',
        textEn: 'Land intact on the surface of Mercury',
        checkKind: 'landOnBody',
        targetBodyId: 'mercury',
      },
    ],
    advanceFunds: 110_000,
    rewardFunds: 340_000,
    rewardScience: 260,
    rewardReputation: 210,
  },
  {
    id: 'contract_ms_europa_landing',
    minReputation: 240,
    prereqMilestoneId: 'contract_ms_mars_landing',
    titleZh: '木卫冰洋先驱：着陆欧罗巴与艾奥',
    titleEn: 'Galilean Odyssey: Land on Europa',
    briefingZh: '远征气态巨行星木星系，穿越强辐射磁层，在隐藏着冰下海洋的木卫二欧罗巴红褐双脊冰原上软着陆！',
    briefingEn: 'Journey to the Jovian system and touch down upon the fractured ice crust of Europa.',
    objectives: [
      {
        id: 'obj_europa_land',
        textZh: '在木卫二欧罗巴表面软着陆',
        textEn: 'Land intact on the icy surface of Europa',
        checkKind: 'landOnBody',
        targetBodyId: 'europa',
      },
    ],
    advanceFunds: 140_000,
    rewardFunds: 420_000,
    rewardScience: 350,
    rewardReputation: 260,
  },
  {
    id: 'contract_ms_titan_landing',
    minReputation: 280,
    prereqMilestoneId: 'contract_ms_mars_landing',
    titleZh: '橙霾甲烷海：着陆土卫六泰坦',
    titleEn: 'Hydrocarbon World: Land on Titan',
    briefingZh: '飞越璀璨壮丽的土星光环，深入土卫六泰坦浓厚的橙色氮气大气层，在甲烷湖畔或有机沙丘上平稳降落。',
    briefingEn: 'Cross Saturn ring plane and descend through Titan thick orange haze onto its hydrocarbon plains.',
    objectives: [
      {
        id: 'obj_titan_land',
        textZh: '在土卫六泰坦表面着陆或甲烷海溅落',
        textEn: 'Land or splash down intact on Titan',
        checkKind: 'landOnBody',
        targetBodyId: 'titan',
      },
    ],
    advanceFunds: 160_000,
    rewardFunds: 480_000,
    rewardScience: 400,
    rewardReputation: 300,
  },
  {
    id: 'contract_ms_pluto_landing',
    minReputation: 350,
    prereqMilestoneId: 'contract_ms_europa_landing',
    titleZh: '柯伊伯带之心：着陆冥王星',
    titleEn: 'Kuiper Belt Horizon: Land on Pluto',
    briefingZh: '奔赴太阳系边疆！跨越漫长深空抵达蓝色薄霾笼罩的冥王星，在心形的斯普特尼克氮冰平原上竖起人类探索的灯塔。',
    briefingEn: 'Voyage to the distant frontier of the solar system and achieve a historic landing on Pluto.',
    objectives: [
      {
        id: 'obj_pluto_land',
        textZh: '在冥王星表面软着陆',
        textEn: 'Land intact on the surface of Pluto',
        checkKind: 'landOnBody',
        targetBodyId: 'pluto',
      },
    ],
    advanceFunds: 220_000,
    rewardFunds: 680_000,
    rewardScience: 600,
    rewardReputation: 420,
  },
];

interface PartTestCandidate {
  partId: string;
  partNameZh: string;
  partNameEn: string;
  bodyId: string;
  bodyNameZh: string;
  bodyNameEn: string;
  minAltM: number;
  maxAltM: number;
  baseRewardFunds: number;
  baseRewardScience: number;
}

const PART_TEST_CANDIDATES: PartTestCandidate[] = [
  { partId: 'SRB-02', partNameZh: '「锤」小型固推', partNameEn: 'Hammer SRB', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 1_500, maxAltM: 8_000, baseRewardFunds: 12_000, baseRewardScience: 4 },
  { partId: 'ENG-04', partNameZh: '「雀」通用液体发动机', partNameEn: 'Sparrow Liquid Engine', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 6_000, maxAltM: 18_000, baseRewardFunds: 15_000, baseRewardScience: 6 },
  { partId: 'DEC-01', partNameZh: '堆叠分离器', partNameEn: 'Stack Decoupler', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 10_000, maxAltM: 28_000, baseRewardFunds: 14_000, baseRewardScience: 5 },
  { partId: 'LND-06', partNameZh: '堆叠主降落伞', partNameEn: 'Mk1 Stack Parachute', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 2_000, maxAltM: 7_500, baseRewardFunds: 13_000, baseRewardScience: 5 },
  { partId: 'ENG-05', partNameZh: '「隼」大推力发动机', partNameEn: 'Falcon Booster Engine', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 8_000, maxAltM: 22_000, baseRewardFunds: 18_000, baseRewardScience: 7 },
  { partId: 'DEC-03', partNameZh: '径向分离器', partNameEn: 'Radial Decoupler', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 12_000, maxAltM: 32_000, baseRewardFunds: 16_000, baseRewardScience: 6 },
  { partId: 'LND-05', partNameZh: '径向主伞', partNameEn: 'Radial Main Chute', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 2_500, maxAltM: 9_000, baseRewardFunds: 16_000, baseRewardScience: 6 },
  { partId: 'ENG-07', partNameZh: '「鹰」中型主发动机', partNameEn: 'Eagle Medium Engine', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 15_000, maxAltM: 42_000, baseRewardFunds: 28_000, baseRewardScience: 12 },
  { partId: 'SRB-04', partNameZh: '「袋鼠」中型固推', partNameEn: 'Wallaby Medium SRB', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 5_000, maxAltM: 25_000, baseRewardFunds: 24_000, baseRewardScience: 10 },
  { partId: 'ENG-06', partNameZh: '「信天翁」真空上面级发动机', partNameEn: 'Albatross Vacuum Engine', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 72_000, maxAltM: 160_000, baseRewardFunds: 36_000, baseRewardScience: 16 },
  { partId: 'SRB-08', partNameZh: '发射逃逸塔', partNameEn: 'Launch Escape System', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 9_000, maxAltM: 24_000, baseRewardFunds: 34_000, baseRewardScience: 15 },
  { partId: 'DEC-04', partNameZh: '程序化载荷整流罩', partNameEn: 'Procedural Fairing', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 52_000, maxAltM: 85_000, baseRewardFunds: 32_000, baseRewardScience: 14 },
  { partId: 'ENG-11', partNameZh: '「主宰」大型主发动机', partNameEn: 'Sovereign Heavy Engine', bodyId: 'earth', bodyNameZh: '地球', bodyNameEn: 'Earth', minAltM: 18_000, maxAltM: 55_000, baseRewardFunds: 52_000, baseRewardScience: 22 },
  { partId: 'ENG-16', partNameZh: '「原子」核热发动机', partNameEn: 'Atom Nuclear Thermal Engine', bodyId: 'moon', bodyNameZh: '月球', bodyNameEn: 'the Moon', minAltM: 25_000, maxAltM: 120_000, baseRewardFunds: 88_000, baseRewardScience: 45 },
  { partId: 'LND-09', partNameZh: '超音速盘缝带降落伞', partNameEn: 'Supersonic Disk-Gap-Band Chute', bodyId: 'mars', bodyNameZh: '火星', bodyNameEn: 'Mars', minAltM: 8_000, maxAltM: 26_000, baseRewardFunds: 110_000, baseRewardScience: 55 },
];

interface LandmarkSurveyTemplate {
  key: string;
  bodyId: string;
  bodyNameZh: string;
  bodyNameEn: string;
  landmarkId: string;
  landmarkNameZh: string;
  landmarkNameEn: string;
  requireLanding: boolean;
  maxFlybyAltM: number;
  tierStage: 'early' | 'mid' | 'lunar' | 'interplanetary';
  baseFunds: number;
  baseScience: number;
  baseRep: number;
}

const LANDMARK_SURVEYS: LandmarkSurveyTemplate[] = [
  {
    key: 'everest_flyby',
    bodyId: 'earth',
    bodyNameZh: '地球',
    bodyNameEn: 'Earth',
    landmarkId: 'lm_earth_mount_everest',
    landmarkNameZh: '珠穆朗玛峰（8,848 m）',
    landmarkNameEn: 'Mount Everest (8,848 m)',
    requireLanding: false,
    maxFlybyAltM: 25_000,
    tierStage: 'early',
    baseFunds: 22_000,
    baseScience: 12,
    baseRep: 18,
  },
  {
    key: 'sahara_eye_flyby',
    bodyId: 'earth',
    bodyNameZh: '地球',
    bodyNameEn: 'Earth',
    landmarkId: 'lm_earth_eye_of_sahara',
    landmarkNameZh: '撒哈拉之眼（理查特结构）',
    landmarkNameEn: 'Eye of the Sahara (Richat Structure)',
    requireLanding: false,
    maxFlybyAltM: 25_000,
    tierStage: 'early',
    baseFunds: 18_000,
    baseScience: 10,
    baseRep: 15,
  },
  {
    key: 'giza_pyramids_flyby',
    bodyId: 'earth',
    bodyNameZh: '地球',
    bodyNameEn: 'Earth',
    landmarkId: 'lm_earth_giza_pyramids',
    landmarkNameZh: '尼罗河谷 · 吉萨金字塔群',
    landmarkNameEn: 'Giza Pyramids',
    requireLanding: false,
    maxFlybyAltM: 22_000,
    tierStage: 'early',
    baseFunds: 19_000,
    baseScience: 10,
    baseRep: 15,
  },
  {
    key: 'grand_canyon_survey',
    bodyId: 'earth',
    bodyNameZh: '地球',
    bodyNameEn: 'Earth',
    landmarkId: 'lm_earth_grand_canyon',
    landmarkNameZh: '科罗拉多大峡谷',
    landmarkNameEn: 'Grand Canyon',
    requireLanding: false,
    maxFlybyAltM: 25_000,
    tierStage: 'mid',
    baseFunds: 25_000,
    baseScience: 14,
    baseRep: 20,
  },
  {
    key: 'challenger_deep_survey',
    bodyId: 'earth',
    bodyNameZh: '地球',
    bodyNameEn: 'Earth',
    landmarkId: 'lm_earth_challenger_deep',
    landmarkNameZh: '马里亚纳海沟 · 挑战者深渊',
    landmarkNameEn: 'Mariana Trench · Challenger Deep',
    requireLanding: false,
    maxFlybyAltM: 25_000,
    tierStage: 'mid',
    baseFunds: 26_000,
    baseScience: 15,
    baseRep: 20,
  },
  {
    key: 'tranquillity_base_survey',
    bodyId: 'moon',
    bodyNameZh: '月球',
    bodyNameEn: 'the Moon',
    landmarkId: 'lm_moon_tranquility_base',
    landmarkNameZh: '月球静海基地',
    landmarkNameEn: 'Tranquillity Base (Mare Tranquillitatis)',
    requireLanding: true,
    maxFlybyAltM: 15_000,
    tierStage: 'lunar',
    baseFunds: 95_000,
    baseScience: 55,
    baseRep: 65,
  },
  {
    key: 'tianhe_farside_survey',
    bodyId: 'moon',
    bodyNameZh: '月球',
    bodyNameEn: 'the Moon',
    landmarkId: 'lm_moon_statio_tianhe',
    landmarkNameZh: '月球背面冯·卡门撞击坑 · 天河基地',
    landmarkNameEn: 'Statio Tianhe (Von Kármán Crater)',
    requireLanding: true,
    maxFlybyAltM: 15_000,
    tierStage: 'lunar',
    baseFunds: 110_000,
    baseScience: 68,
    baseRep: 75,
  },
  {
    key: 'shackleton_crater_survey',
    bodyId: 'moon',
    bodyNameZh: '月球',
    bodyNameEn: 'the Moon',
    landmarkId: 'lm_moon_shackleton_crater',
    landmarkNameZh: '月球南极 · 沙克尔顿撞击坑永久阴影区',
    landmarkNameEn: 'Shackleton Crater South Pole',
    requireLanding: true,
    maxFlybyAltM: 15_000,
    tierStage: 'lunar',
    baseFunds: 115_000,
    baseScience: 72,
    baseRep: 80,
  },
  {
    key: 'olympus_mons_survey',
    bodyId: 'mars',
    bodyNameZh: '火星',
    bodyNameEn: 'Mars',
    landmarkId: 'lm_mars_olympus_mons',
    landmarkNameZh: '火星奥林帕斯山（太阳系最高火山 21.9 km）',
    landmarkNameEn: 'Olympus Mons (21.9 km Shield Volcano)',
    requireLanding: false,
    maxFlybyAltM: 80_000,
    tierStage: 'interplanetary',
    baseFunds: 165_000,
    baseScience: 110,
    baseRep: 110,
  },
  {
    key: 'valles_marineris_landing',
    bodyId: 'mars',
    bodyNameZh: '火星',
    bodyNameEn: 'Mars',
    landmarkId: 'lm_mars_valles_marineris',
    landmarkNameZh: '火星水手号大峡谷谷底',
    landmarkNameEn: 'Valles Marineris Canyon Floor',
    requireLanding: true,
    maxFlybyAltM: 20_000,
    tierStage: 'interplanetary',
    baseFunds: 220_000,
    baseScience: 150,
    baseRep: 140,
  },
  {
    key: 'kraken_mare_titan',
    bodyId: 'titan',
    bodyNameZh: '泰坦',
    bodyNameEn: 'Titan',
    landmarkId: 'lm_titan_kraken_mare',
    landmarkNameZh: '土卫六泰坦 · 克拉肯甲烷海',
    landmarkNameEn: 'Kraken Mare Hydrocarbon Sea',
    requireLanding: true,
    maxFlybyAltM: 30_000,
    tierStage: 'interplanetary',
    baseFunds: 340_000,
    baseScience: 240,
    baseRep: 200,
  },
];

interface ScienceSurveyTemplate {
  key: string;
  bodyId: string;
  bodyNameZh: string;
  bodyNameEn: string;
  biomeId: string;
  biomeNameZh: string;
  biomeNameEn: string;
  tierStage: 'early' | 'mid' | 'lunar' | 'interplanetary';
  baseFunds: number;
  baseScience: number;
  baseRep: number;
}

const SCIENCE_SURVEYS: ScienceSurveyTemplate[] = [
  {
    key: 'sci_amazon',
    bodyId: 'earth',
    bodyNameZh: '地球',
    bodyNameEn: 'Earth',
    biomeId: 'earth_amazon_rainforest',
    biomeNameZh: '亚马孙雨林',
    biomeNameEn: 'Amazon Rainforest',
    tierStage: 'early',
    baseFunds: 15_000,
    baseScience: 10,
    baseRep: 12,
  },
  {
    key: 'sci_sahara',
    bodyId: 'earth',
    bodyNameZh: '地球',
    bodyNameEn: 'Earth',
    biomeId: 'earth_sahara_desert',
    biomeNameZh: '撒哈拉沙漠',
    biomeNameEn: 'Sahara Desert',
    tierStage: 'early',
    baseFunds: 17_000,
    baseScience: 12,
    baseRep: 14,
  },
  {
    key: 'sci_himalayas',
    bodyId: 'earth',
    bodyNameZh: '地球',
    bodyNameEn: 'Earth',
    biomeId: 'earth_himalayas',
    biomeNameZh: '喜马拉雅山脉',
    biomeNameEn: 'Himalayas',
    tierStage: 'mid',
    baseFunds: 24_000,
    baseScience: 16,
    baseRep: 18,
  },
  {
    key: 'sci_antarctic',
    bodyId: 'earth',
    bodyNameZh: '地球',
    bodyNameEn: 'Earth',
    biomeId: 'earth_antarctic_plateau',
    biomeNameZh: '南极冰盖高原',
    biomeNameEn: 'Antarctic Ice Plateau',
    tierStage: 'mid',
    baseFunds: 28_000,
    baseScience: 18,
    baseRep: 22,
  },
  {
    key: 'sci_moon_tranquillitatis',
    bodyId: 'moon',
    bodyNameZh: '月球',
    bodyNameEn: 'the Moon',
    biomeId: 'moon_mare_tranquillitatis',
    biomeNameZh: '静海玄武岩平原',
    biomeNameEn: 'Mare Tranquillitatis',
    tierStage: 'lunar',
    baseFunds: 72_000,
    baseScience: 48,
    baseRep: 50,
  },
  {
    key: 'sci_moon_spa',
    bodyId: 'moon',
    bodyNameZh: '月球',
    bodyNameEn: 'the Moon',
    biomeId: 'moon_south_pole_aitken',
    biomeNameZh: '南极-艾特肯深部撞击盆地',
    biomeNameEn: 'South Pole–Aitken Basin',
    tierStage: 'lunar',
    baseFunds: 88_000,
    baseScience: 62,
    baseRep: 60,
  },
  {
    key: 'sci_mars_utopia',
    bodyId: 'mars',
    bodyNameZh: '火星',
    bodyNameEn: 'Mars',
    biomeId: 'mars_utopia_planitia',
    biomeNameZh: '火星乌托邦平原',
    biomeNameEn: 'Utopia Planitia',
    tierStage: 'interplanetary',
    baseFunds: 160_000,
    baseScience: 120,
    baseRep: 95,
  },
  {
    key: 'sci_europa_chaos',
    bodyId: 'europa',
    bodyNameZh: '欧罗巴',
    bodyNameEn: 'Europa',
    biomeId: 'europa_conamara_chaos',
    biomeNameZh: '康纳马拉混沌冰筏区',
    biomeNameEn: 'Conamara Chaos',
    tierStage: 'interplanetary',
    baseFunds: 280_000,
    baseScience: 210,
    baseRep: 160,
  },
];

function scaleReward(base: number, repBonus: number, step = 500): number {
  return Math.max(step, Math.round((base * repBonus) / step) * step);
}

/**
 * 根据玩家科技进度、当前声望、已完成合同与在列合同，动态生成涵盖全部 8 类玩法的可接合同（status: 'offered'）
 */
export function generateAvailableContracts(
  unlockedTechIds: string[],
  reputation: number,
  completedContractIds: string[],
  existingContracts: Contract[],
  utSec: number,
): Contract[] {
  const techSet = new Set(unlockedTechIds);
  const completedSet = new Set(completedContractIds);
  const existingIds = new Set(existingContracts.map((c) => c.id));
  for (const c of existingContracts) {
    if (c.status === 'completed') {
      completedSet.add(c.id);
    }
  }

  const activeOrOfferedOfferedCount = existingContracts.filter(
    (c) => c.status === 'offered' && (c.deadlineUtSec === null || c.deadlineUtSec > utSec),
  ).length;

  // 声望越高，任务中心可同时刷出的待接合同池越丰盛（8 ~ 12 项）
  const clampedRep = Math.max(0, reputation);
  const targetPoolSize = Math.min(12, 8 + Math.floor(clampedRep / 120));
  const neededCount = targetPoolSize - activeOrOfferedOfferedCount;
  if (neededCount <= 0) {
    return [];
  }

  const repBonus = 1 + Math.min(1.5, clampedRep / 500);
  const unlockedParts = getUnlockedPartIds(unlockedTechIds);

  // 玩家发展阶段判定
  const hasOrbitCapability =
    completedSet.has('contract_ms_first_orbit') ||
    techSet.has('general_rocketry') ||
    techSet.has('flight_control') ||
    clampedRep >= 40;
  const hasLunarCapability =
    completedSet.has('contract_ms_first_orbit') ||
    techSet.has('adv_rocketry') ||
    techSet.has('landing') ||
    techSet.has('lunar_landing') ||
    clampedRep >= 80;
  const hasStationCapability =
    techSet.has('docking') ||
    techSet.has('crewed_spaceflight') ||
    techSet.has('space_stations') ||
    clampedRep >= 90;
  const hasInterplanetaryCapability =
    completedSet.has('contract_ms_moon_landing') ||
    techSet.has('heavy_rocketry') ||
    techSet.has('nuclear_propulsion') ||
    techSet.has('ion_propulsion') ||
    clampedRep >= 180;

  const epochBatch = Math.floor(Math.max(0, utSec) / (15 * DAY_SEC));
  const candidates: Contract[] = [];

  const pushCandidate = (contract: Contract) => {
    if (!completedSet.has(contract.id) && !existingIds.has(contract.id)) {
      candidates.push(contract);
    }
  };

  // ---------- 1. 里程碑合同 (milestone · 星途航天局) ----------
  for (const ms of MILESTONE_CHAIN) {
    if (completedSet.has(ms.id) || existingIds.has(ms.id)) continue;
    const prereqOk = !ms.prereqMilestoneId || completedSet.has(ms.prereqMilestoneId) || clampedRep >= ms.minReputation + 30;
    if (!prereqOk) continue;

    pushCandidate({
      id: ms.id,
      agencyId: 'starward',
      type: 'milestone',
      titleZh: ms.titleZh,
      titleEn: ms.titleEn,
      briefingZh: ms.briefingZh,
      briefingEn: ms.briefingEn,
      objectives: ms.objectives.map((o) => ({ ...o, completed: false })),
      advanceFunds: ms.advanceFunds,
      rewardFunds: ms.rewardFunds,
      rewardScience: ms.rewardScience,
      rewardReputation: ms.rewardReputation,
      deadlineUtSec: null,
      status: 'offered',
    });
    // 同时提供最多 2 项递进里程碑，避免越级刷屏
    if (candidates.filter((c) => c.type === 'milestone').length >= 2) break;
  }

  // ---------- 2. 零件测试合同 (partTest · 赤焰动力) ----------
  const availablePartTests = PART_TEST_CANDIDATES.filter((pt) => {
    if (!unlockedParts.has(pt.partId)) return false;
    if (pt.bodyId === 'moon' && !hasLunarCapability) return false;
    if (pt.bodyId === 'mars' && !hasInterplanetaryCapability) return false;
    return true;
  });
  for (let i = 0; i < availablePartTests.length; i++) {
    const idx = (availablePartTests.length - 1 - i + epochBatch) % availablePartTests.length;
    const pt = availablePartTests[idx];
    const id = `contract_part_${pt.partId.toLowerCase()}_${pt.bodyId}_b${epochBatch}`;
    pushCandidate({
      id,
      agencyId: 'redflame',
      type: 'partTest',
      titleZh: `飞行测试：在${pt.bodyNameZh} ${(pt.minAltM / 1000).toFixed(1)}–${(pt.maxAltM / 1000).toFixed(1)} km 启用${pt.partNameZh}`,
      titleEn: `Flight Test: Activate ${pt.partNameEn} at ${(pt.minAltM / 1000).toFixed(1)}–${(pt.maxAltM / 1000).toFixed(1)} km (${pt.bodyNameEn})`,
      briefingZh: `赤焰动力工程部需要获取${pt.partNameZh}（${pt.partId}）在真实飞行包线下的结构与热力学遥测。请将其送至${pt.bodyNameZh} ${pt.minAltM.toLocaleString()} m 至 ${pt.maxAltM.toLocaleString()} m 高度区间并分级激活。`,
      briefingEn: `Redflame Propulsion requires flight-envelope telemetry for the ${pt.partNameEn} (${pt.partId}). Ascend between ${pt.minAltM.toLocaleString()} m and ${pt.maxAltM.toLocaleString()} m at ${pt.bodyNameEn} and stage or activate the part.`,
      objectives: [
        {
          id: `${id}_obj1`,
          textZh: `在${pt.bodyNameZh} ${pt.minAltM.toLocaleString()}–${pt.maxAltM.toLocaleString()} m 高度激活 ${pt.partNameZh}`,
          textEn: `Activate ${pt.partNameEn} between ${pt.minAltM.toLocaleString()} m and ${pt.maxAltM.toLocaleString()} m at ${pt.bodyNameEn}`,
          completed: false,
          checkKind: 'activatePart',
          targetBodyId: pt.bodyId,
          targetPartId: pt.partId,
          minAltM: pt.minAltM,
          maxAltM: pt.maxAltM,
        },
      ],
      advanceFunds: scaleReward(pt.baseRewardFunds * 0.3, repBonus, 250),
      rewardFunds: scaleReward(pt.baseRewardFunds, repBonus, 500),
      rewardScience: Math.round(pt.baseRewardScience * repBonus),
      rewardReputation: 12,
      deadlineUtSec: utSec + 90 * DAY_SEC,
      status: 'offered',
    });
    if (candidates.filter((c) => c.type === 'partTest').length >= 2) break;
  }

  // ---------- 3. 特定地貌区科学采集 (science · 远望科学院) ----------
  const eligibleSci = SCIENCE_SURVEYS.filter((s) => {
    if (s.tierStage === 'early') return true;
    if (s.tierStage === 'mid') return hasOrbitCapability || techSet.has('basic_science');
    if (s.tierStage === 'lunar') return hasLunarCapability;
    return hasInterplanetaryCapability;
  });
  for (let i = 0; i < eligibleSci.length; i++) {
    const s = eligibleSci[(eligibleSci.length - 1 - i + epochBatch) % eligibleSci.length];
    const id = `contract_sci_${s.key}_b${epochBatch}`;
    pushCandidate({
      id,
      agencyId: 'farview',
      type: 'science',
      titleZh: `科考采样：${s.bodyNameZh}「${s.biomeNameZh}」科学观测`,
      titleEn: `Scientific Survey: ${s.biomeNameEn} on ${s.bodyNameEn}`,
      briefingZh: `远望科学院正在编纂新版行星环境图谱，亟需来自${s.bodyNameZh}「${s.biomeNameZh}」区域的实测仪器报告。请携带任意科学仪器前往该区域采集并回传或带回实验数据。`,
      briefingEn: `Farview Academy requests fresh instrument measurements from ${s.biomeNameEn} on ${s.bodyNameEn}. Collect and transmit or recover a science report from this biome.`,
      objectives: [
        {
          id: `${id}_obj1`,
          textZh: `在${s.bodyNameZh}「${s.biomeNameZh}」采集科学实验数据`,
          textEn: `Collect science data at ${s.biomeNameEn} (${s.bodyNameEn})`,
          completed: false,
          checkKind: 'collectScience',
          targetBodyId: s.bodyId,
          targetBiomeId: s.biomeId,
        },
      ],
      advanceFunds: scaleReward(s.baseFunds * 0.3, repBonus, 250),
      rewardFunds: scaleReward(s.baseFunds, repBonus, 500),
      rewardScience: Math.round(s.baseScience * repBonus),
      rewardReputation: s.baseRep,
      deadlineUtSec: utSec + (s.bodyId === 'earth' ? 120 : 540) * DAY_SEC,
      status: 'offered',
    });
    if (candidates.filter((c) => c.type === 'science').length >= 2) break;
  }

  // ---------- 4. 知名地标飞越与着陆勘察 (landmarkSurvey · 远望科学院 / 星途航天局) ----------
  const eligibleLandmarks = LANDMARK_SURVEYS.filter((lm) => {
    if (lm.tierStage === 'early') return true;
    if (lm.tierStage === 'mid') return hasOrbitCapability || techSet.has('aviation');
    if (lm.tierStage === 'lunar') return hasLunarCapability;
    return hasInterplanetaryCapability;
  });
  for (let i = 0; i < eligibleLandmarks.length; i++) {
    const lm = eligibleLandmarks[(eligibleLandmarks.length - 1 - i + epochBatch) % eligibleLandmarks.length];
    const id = `contract_landmark_${lm.key}`;
    const actionZh = lm.requireLanding ? '精准着陆勘察' : '低空飞越勘测';
    const actionEn = lm.requireLanding ? 'Landing Survey' : 'Low-Altitude Flyby Survey';
    const objectives: ContractObjective[] = [
      {
        id: `${id}_visit`,
        textZh: `抵达并解锁地标：${lm.landmarkNameZh}`,
        textEn: `Visit and discover landmark: ${lm.landmarkNameEn}`,
        completed: false,
        checkKind: 'visitLandmark',
        targetBodyId: lm.bodyId,
        targetLandmarkId: lm.landmarkId,
        maxAltM: lm.maxFlybyAltM,
      },
    ];
    if (lm.requireLanding) {
      objectives.push({
        id: `${id}_land`,
        textZh: `在${lm.bodyNameZh}地标所在区域完成软着陆`,
        textEn: `Touch down softly at ${lm.landmarkNameEn} on ${lm.bodyNameEn}`,
        completed: false,
        checkKind: 'landOnBody',
        targetBodyId: lm.bodyId,
      });
    }
    pushCandidate({
      id,
      agencyId: lm.requireLanding ? 'starward' : 'farview',
      type: 'landmarkSurvey',
      titleZh: `地标勘察：${lm.landmarkNameZh}${actionZh}`,
      titleEn: `${actionEn}: ${lm.landmarkNameEn}`,
      briefingZh: `${lm.landmarkNameZh}是太阳系最具代表性的地理奇观之一。请驾驶航天器或飞机前往该坐标触发地标记录${lm.requireLanding ? '，并在附近稳妥软着陆开展实地踏勘' : '，在低空掠过以获取高分辨率地貌剖面'}。`,
      briefingEn: `${lm.landmarkNameEn} stands among the solar system most iconic sights. Navigate to its coordinates to trigger landmark telemetry${lm.requireLanding ? ' and perform a precision surface landing.' : ' during a low-altitude survey pass.'}`,
      objectives,
      advanceFunds: scaleReward(lm.baseFunds * 0.35, repBonus, 500),
      rewardFunds: scaleReward(lm.baseFunds, repBonus, 500),
      rewardScience: Math.round(lm.baseScience * repBonus),
      rewardReputation: lm.baseRep,
      deadlineUtSec: utSec + (lm.bodyId === 'earth' ? 150 : 600) * DAY_SEC,
      status: 'offered',
    });
    if (candidates.filter((c) => c.type === 'landmarkSurvey').length >= 2) break;
  }

  // ---------- 5. 卫星轨道部署 (satellite · 穹顶电子) ----------
  if (hasOrbitCapability || techSet.has('basic_rocketry')) {
    const satProfiles = [
      {
        key: 'leo_comm',
        unlock: true,
        bodyId: 'earth',
        bodyZh: '地球',
        bodyEn: 'Earth',
        titleZh: '卫星部署：近地宽带通信试验星（85 × 120 km）',
        titleEn: 'Satellite Deployment: LEO Broadband Sat (85 × 120 km)',
        minPe: 85_000,
        minAp: 120_000,
        funds: 42_000,
        sci: 12,
        rep: 25,
      },
      {
        key: 'heo_weather',
        unlock: hasOrbitCapability,
        bodyId: 'earth',
        bodyZh: '地球',
        bodyEn: 'Earth',
        titleZh: '卫星部署：高椭圆云图气象监测星（110 × 480 km）',
        titleEn: 'Satellite Deployment: Elliptical Weather Sat (110 × 480 km)',
        minPe: 110_000,
        minAp: 480_000,
        funds: 58_000,
        sci: 16,
        rep: 32,
      },
      {
        key: 'lunar_relay',
        unlock: hasLunarCapability,
        bodyId: 'moon',
        bodyZh: '月球',
        bodyEn: 'the Moon',
        titleZh: '卫星部署：环月背面数据中继星（40 × 110 km）',
        titleEn: 'Satellite Deployment: Lunar Far-Side Relay (40 × 110 km)',
        minPe: 40_000,
        minAp: 110_000,
        funds: 105_000,
        sci: 35,
        rep: 55,
      },
      {
        key: 'mars_orbiter',
        unlock: hasInterplanetaryCapability,
        bodyId: 'mars',
        bodyZh: '火星',
        bodyEn: 'Mars',
        titleZh: '卫星部署：环火星全球遥感中继卫星（75 × 180 km）',
        titleEn: 'Satellite Deployment: Mars Global Relay Orbiter (75 × 180 km)',
        minPe: 75_000,
        minAp: 180_000,
        funds: 210_000,
        sci: 80,
        rep: 110,
      },
    ].filter((p) => p.unlock);

    const chosenSat = satProfiles[(satProfiles.length - 1 + epochBatch) % satProfiles.length];
    if (chosenSat) {
      const id = `contract_sat_${chosenSat.key}_b${epochBatch}`;
      pushCandidate({
        id,
        agencyId: 'dome_elec',
        type: 'satellite',
        titleZh: chosenSat.titleZh,
        titleEn: chosenSat.titleEn,
        briefingZh: `穹顶电子委托贵局发射一颗新型无人商业卫星，进入环绕${chosenSat.bodyZh}的指定目标工作轨道（近拱点不低于 ${(chosenSat.minPe / 1000).toFixed(0)} km，远拱点不低于 ${(chosenSat.minAp / 1000).toFixed(0)} km），确保具备独立供电与通信能力。`,
        briefingEn: `Dome Electronics contracts your agency to place an uncrewed commercial satellite into orbit around ${chosenSat.bodyEn} with periapsis ≥ ${(chosenSat.minPe / 1000).toFixed(0)} km and apoapsis ≥ ${(chosenSat.minAp / 1000).toFixed(0)} km.`,
        objectives: [
          {
            id: `${id}_orbit`,
            textZh: `进入${chosenSat.bodyZh}目标轨道（Pe ≥ ${(chosenSat.minPe / 1000).toFixed(0)} km，Ap ≥ ${(chosenSat.minAp / 1000).toFixed(0)} km）`,
            textEn: `Achieve ${chosenSat.bodyEn} orbit with Pe ≥ ${(chosenSat.minPe / 1000).toFixed(0)} km and Ap ≥ ${(chosenSat.minAp / 1000).toFixed(0)} km`,
            completed: false,
            checkKind: 'orbitParams',
            targetBodyId: chosenSat.bodyId,
            minPeriapsisM: chosenSat.minPe,
            minApoapsisM: chosenSat.minAp,
          },
        ],
        advanceFunds: scaleReward(chosenSat.funds * 0.35, repBonus, 500),
        rewardFunds: scaleReward(chosenSat.funds, repBonus, 500),
        rewardScience: chosenSat.sci,
        rewardReputation: chosenSat.rep,
        deadlineUtSec: utSec + (chosenSat.bodyId === 'earth' ? 180 : 600) * DAY_SEC,
        status: 'offered',
      });
    }
  }

  // ---------- 6. 太空观光旅游 (tourist · 银河观光) ----------
  {
    const tourTier = hasLunarCapability && epochBatch % 2 === 1 ? 'lunar' : hasOrbitCapability ? 'orbit' : 'suborbital';
    const id = `contract_tour_${tourTier}_b${epochBatch}`;
    if (tourTier === 'suborbital') {
      pushCandidate({
        id,
        agencyId: 'galaxy_tour',
        type: 'tourist',
        titleZh: '商业观光：亚轨道失重体验之旅（75 km 往返）',
        titleEn: 'Space Tourism: Suborbital Zero-G Hop (75 km & Return)',
        briefingZh: '银河观光的首批贵宾渴望亲眼目睹漆黑星空与蓝色地球弧线！请搭载观光舱跨越 75,000 m 太空边界体验失重，并平安返回地球表面。',
        briefingEn: 'VIP guests from Galaxy Voyages wish to experience weightlessness above 75,000 m and return safely to Earth.',
        objectives: [
          {
            id: `${id}_space`,
            textZh: '飞抵地球 75,000 m 以上太空高度',
            textEn: 'Ascend above 75,000 m into space',
            completed: false,
            checkKind: 'reachAltitude',
            targetBodyId: 'earth',
            minAltM: 75_000,
          },
          {
            id: `${id}_home`,
            textZh: '护送观光客平安返回地球着陆或溅落',
            textEn: 'Return passengers safely to Earth',
            completed: false,
            checkKind: 'returnHome',
            targetBodyId: 'earth',
          },
        ],
        advanceFunds: scaleReward(12_000, repBonus, 500),
        rewardFunds: scaleReward(32_000, repBonus, 500),
        rewardScience: 4,
        rewardReputation: 24,
        deadlineUtSec: utSec + 120 * DAY_SEC,
        status: 'offered',
      });
    } else if (tourTier === 'orbit') {
      pushCandidate({
        id,
        agencyId: 'galaxy_tour',
        type: 'tourist',
        titleZh: '商业观光：「蓝色弹珠」环地球轨道假日航线',
        titleEn: 'Space Tourism: Blue Marble Orbital Cruise',
        briefingZh: '带观光旅客进入环地球轨道欣赏每小时一次的壮丽轨道日出，随后安全再入回收！切记注意过载与隔热安全，差评会重创声望。',
        briefingEn: 'Carry sightseers into a stable Earth orbit to witness orbital sunrises, then bring everyone safely back home.',
        objectives: [
          {
            id: `${id}_orb`,
            textZh: '进入稳定的环地球轨道',
            textEn: 'Enter a stable orbit around Earth',
            completed: false,
            checkKind: 'enterOrbit',
            targetBodyId: 'earth',
          },
          {
            id: `${id}_home`,
            textZh: '安全返回地球表面着陆或溅落',
            textEn: 'Land or splash down safely on Earth',
            completed: false,
            checkKind: 'returnHome',
            targetBodyId: 'earth',
          },
        ],
        advanceFunds: scaleReward(24_000, repBonus, 500),
        rewardFunds: scaleReward(68_000, repBonus, 500),
        rewardScience: 6,
        rewardReputation: 40,
        deadlineUtSec: utSec + 180 * DAY_SEC,
        status: 'offered',
      });
    } else {
      pushCandidate({
        id,
        agencyId: 'galaxy_tour',
        type: 'tourist',
        titleZh: '豪华包船：阿耳忒弥斯环月观光与地球返航',
        titleEn: 'Luxury Charter: Cislunar Orbit & Earth Return',
        briefingZh: '银河观光旗舰级深空航线！护送观光团进入环月球轨道近距离俯瞰背面环形山，并平安返回地球溅落或着陆。',
        briefingEn: 'Escort luxury passengers into lunar orbit for close-up views of far-side craters before returning safely to Earth.',
        objectives: [
          {
            id: `${id}_moon_orb`,
            textZh: '进入环绕月球的闭合轨道',
            textEn: 'Enter a closed orbit around the Moon',
            completed: false,
            checkKind: 'enterOrbit',
            targetBodyId: 'moon',
          },
          {
            id: `${id}_home`,
            textZh: '搭载全体旅客平安返回地球',
            textEn: 'Return safely home to Earth',
            completed: false,
            checkKind: 'returnHome',
            targetBodyId: 'earth',
          },
        ],
        advanceFunds: scaleReward(48_000, repBonus, 500),
        rewardFunds: scaleReward(145_000, repBonus, 500),
        rewardScience: 12,
        rewardReputation: 75,
        deadlineUtSec: utSec + 300 * DAY_SEC,
        status: 'offered',
      });
    }
  }

  // ---------- 7. 轨道应急救援 (rescue · 北辰救援) ----------
  if (hasOrbitCapability) {
    const isLunarRescue = hasLunarCapability && clampedRep >= 130 && epochBatch % 2 === 1;
    const id = `contract_rescue_${isLunarRescue ? 'lunar' : 'leo'}_b${epochBatch}`;
    pushCandidate({
      id,
      agencyId: 'northstar',
      type: 'rescue',
      titleZh: isLunarRescue
        ? '紧急搜救：环月轨道受困科考员接应行动'
        : '紧急搜救：低地球轨道搁浅宇航员救援',
      titleEn: isLunarRescue
        ? 'Emergency Rescue: Stranded Crew in Lunar Orbit'
        : 'Emergency Rescue: Stranded Astronaut in Low Earth Orbit',
      briefingZh: isLunarRescue
        ? '一艘商业勘探舱在环月轨道耗尽推进剂！北辰救援恳请贵局派遣预留空余座位的救援飞船进入环月轨道完成轨道交会接应，并将受困宇航员安全带回地球。'
        : '一名试验飞行员因上面级故障滞留在低地球轨道（约 90–120 km）！请发射留有空余乘员舱位的救援飞船入轨交会接应，并安全返回地球地面。',
      briefingEn: isLunarRescue
        ? 'A survey craft ran dry of propellant in lunar orbit! Launch a rescue ship with a spare crew seat to lunar orbit and bring the astronaut safely home to Earth.'
        : 'A test crewmember is stranded in Low Earth Orbit! Rendezvous in Earth orbit with an empty crew seat and return safely to Earth.',
      objectives: [
        {
          id: `${id}_orb`,
          textZh: isLunarRescue
            ? '驾驶预留空座位的飞船进入环月救援轨道'
            : '驾驶预留空座位的飞船进入低地球轨道（Pe ≥ 80 km）',
          textEn: isLunarRescue
            ? 'Enter lunar orbit in a rescue vessel with available crew capacity'
            : 'Enter Low Earth Orbit (Pe ≥ 80 km) with available crew capacity',
          completed: false,
          checkKind: 'enterOrbit',
          targetBodyId: isLunarRescue ? 'moon' : 'earth',
          minPeriapsisM: isLunarRescue ? 20_000 : 80_000,
        },
        {
          id: `${id}_return`,
          textZh: '接回受困人员并在地球表面安全着陆或溅落',
          textEn: 'Recover the rescued crew safely back on Earth',
          completed: false,
          checkKind: 'returnHome',
          targetBodyId: 'earth',
        },
      ],
      advanceFunds: scaleReward(isLunarRescue ? 45_000 : 25_000, repBonus, 500),
      rewardFunds: scaleReward(isLunarRescue ? 140_000 : 75_000, repBonus, 500),
      rewardScience: isLunarRescue ? 25 : 10,
      rewardReputation: isLunarRescue ? 95 : 60,
      deadlineUtSec: utSec + 240 * DAY_SEC,
      status: 'offered',
    });
  }

  // ---------- 8. 空间站与异星基地建设 (stationBase · 磐石重工) ----------
  if (hasStationCapability || hasOrbitCapability) {
    const buildTarget = hasInterplanetaryCapability && epochBatch % 3 === 2
      ? 'mars_base'
      : hasLunarCapability && epochBatch % 2 === 1
        ? 'moon_base'
        : 'earth_station';
    const id = `contract_station_${buildTarget}_b${epochBatch}`;
    const requiredPart = techSet.has('space_stations')
      ? 'CRW-04'
      : techSet.has('docking')
        ? 'DEC-06'
        : techSet.has('crewed_spaceflight')
          ? 'CRW-02'
          : 'PWR-08';

    if (buildTarget === 'earth_station') {
      pushCandidate({
        id,
        agencyId: 'bedrock',
        type: 'stationBase',
        titleZh: '轨道基建：建造「天穹」近地轨道空间站核心舱',
        titleEn: 'Orbital Infrastructure: Deploy Skydome LEO Space Station',
        briefingZh: '磐石重工出资在地球低轨道建设一座长期驻留空间站！请将配备对接口/乘员舱段与太阳能发电阵列的设施送入 100 km 以上的稳定环地球轨道。',
        briefingEn: 'Bedrock Heavy Industries is funding a permanent Low Earth Orbit station! Place a station core with power and habitation/docking capability above 100 km.',
        objectives: [
          {
            id: `${id}_orb`,
            textZh: '进入近地点不低于 100 km 的环地球轨道',
            textEn: 'Establish Earth orbit with periapsis ≥ 100 km',
            completed: false,
            checkKind: 'orbitParams',
            targetBodyId: 'earth',
            minPeriapsisM: 100_000,
            minApoapsisM: 105_000,
          },
          {
            id: `${id}_parts`,
            textZh: `设施包含空间站核心部件（${requiredPart}）及供电系统`,
            textEn: `Facility includes required station module (${requiredPart}) and power generation`,
            completed: false,
            checkKind: 'stationParts',
            targetBodyId: 'earth',
            targetPartId: requiredPart,
          },
        ],
        advanceFunds: scaleReward(45_000, repBonus, 500),
        rewardFunds: scaleReward(135_000, repBonus, 500),
        rewardScience: 40,
        rewardReputation: 85,
        deadlineUtSec: utSec + 360 * DAY_SEC,
        status: 'offered',
      });
    } else if (buildTarget === 'moon_base') {
      pushCandidate({
        id,
        agencyId: 'bedrock',
        type: 'stationBase',
        titleZh: '月面基建：建立「广寒」月球科研前哨基地',
        titleEn: 'Lunar Outpost: Construct Guanghan Moon Base',
        briefingZh: '是时候在月球扎下永久根基了！磐石重工委托贵局将一座包含居住/乘员舱段与太阳能或核电源的前哨基地软着陆在月球表面。',
        briefingEn: 'Establish a permanent foothold on the Moon! Land an outpost module equipped with crew quarters and power generation onto the lunar surface.',
        objectives: [
          {
            id: `${id}_land`,
            textZh: '前哨基地在月球表面完好软着陆',
            textEn: 'Land the outpost intact on the lunar surface',
            completed: false,
            checkKind: 'landOnBody',
            targetBodyId: 'moon',
          },
          {
            id: `${id}_parts`,
            textZh: `基地包含居住/核心舱段（${requiredPart}）`,
            textEn: `Outpost includes core habitation/station hardware (${requiredPart})`,
            completed: false,
            checkKind: 'stationParts',
            targetBodyId: 'moon',
            targetPartId: requiredPart,
          },
        ],
        advanceFunds: scaleReward(75_000, repBonus, 500),
        rewardFunds: scaleReward(230_000, repBonus, 500),
        rewardScience: 85,
        rewardReputation: 130,
        deadlineUtSec: utSec + 540 * DAY_SEC,
        status: 'offered',
      });
    } else {
      pushCandidate({
        id,
        agencyId: 'bedrock',
        type: 'stationBase',
        titleZh: '行星拓荒：建立「祝融星港」火星地表前哨基地',
        titleEn: 'Martian Colony: Deploy Zhurong Surface Outpost',
        briefingZh: '磐石重工的终极工程蓝图——在红色星球表面建立人类第一座自持科研与资源前哨站！将包含核心居住舱段的重型基地软着陆于火星表面。',
        briefingEn: 'Land a heavy surface outpost equipped with crew habitation and power systems softly onto Mars.',
        objectives: [
          {
            id: `${id}_land`,
            textZh: '前哨基地在火星表面成功软着陆',
            textEn: 'Touch down intact on the surface of Mars',
            completed: false,
            checkKind: 'landOnBody',
            targetBodyId: 'mars',
          },
          {
            id: `${id}_parts`,
            textZh: `基地配备核心居住/实验舱段（${requiredPart}）`,
            textEn: `Outpost equipped with required core module (${requiredPart})`,
            completed: false,
            checkKind: 'stationParts',
            targetBodyId: 'mars',
            targetPartId: requiredPart,
          },
        ],
        advanceFunds: scaleReward(130_000, repBonus, 500),
        rewardFunds: scaleReward(390_000, repBonus, 500),
        rewardScience: 160,
        rewardReputation: 210,
        deadlineUtSec: utSec + 900 * DAY_SEC,
        status: 'offered',
      });
    }
  }

  // 按多样化类型优先抽取到 neededCount 数量
  const byType = new Map<ContractType, Contract[]>();
  for (const c of candidates) {
    const arr = byType.get(c.type) ?? [];
    arr.push(c);
    byType.set(c.type, arr);
  }

  const orderedTypes: ContractType[] = [
    'milestone',
    'partTest',
    'science',
    'landmarkSurvey',
    'satellite',
    'tourist',
    'rescue',
    'stationBase',
  ];

  const selected: Contract[] = [];
  let addedInPass = true;
  while (selected.length < neededCount && addedInPass) {
    addedInPass = false;
    for (const ct of orderedTypes) {
      if (selected.length >= neededCount) break;
      const bucket = byType.get(ct);
      if (bucket && bucket.length > 0) {
        const next = bucket.shift()!;
        selected.push(next);
        addedInPass = true;
      }
    }
  }

  return selected;
}

// ============================================================================
// 5. 宇航员开局王牌三人组与随机候选宇航员招募生成器（严格遵循 06 文档第 7 章）
// ============================================================================

/** 06 文档 7.1 节锁定的 6 种标准肤色 */
export const ASTRONAUT_SKIN_COLORS = [
  '#F3D7C2',
  '#E8BE9C',
  '#C99872',
  '#A6704B',
  '#7C4E31',
  '#4F3122',
] as const;

/** 06 文档 7.1 节对应的 6 种标准发色（黑、深棕、棕、金、红、灰白） */
export const ASTRONAUT_HAIR_COLORS = [
  '#1C1F26', // 黑
  '#3B271C', // 深棕
  '#6E4831', // 棕
  '#D8AF5E', // 金
  '#A83E29', // 红
  '#BAC2CE', // 灰白
] as const;

/**
 * 创建生涯开局 3 名王牌宇航员：
 * 驾驶员「林远 / Lin Yuan」、工程师「陈拓 / Chen Tuo」、科学家「苏澄 / Su Cheng」
 */
export function createInitialAstronauts(): AstronautProfile[] {
  return [
    {
      id: 'astro_lin_yuan',
      name: '林远 / Lin Yuan',
      role: 'pilot',
      level: 1,
      xp: 2,
      status: 'available',
      courage: 0.92,
      stupidity: 0.12,
      appearance: {
        faceShape: 0,
        skinColor: ASTRONAUT_SKIN_COLORS[1], // '#E8BE9C'
        hairStyle: 1,
        hairColor: ASTRONAUT_HAIR_COLORS[0], // 黑
        glasses: false,
      },
    },
    {
      id: 'astro_chen_tuo',
      name: '陈拓 / Chen Tuo',
      role: 'engineer',
      level: 1,
      xp: 2,
      status: 'available',
      courage: 0.85,
      stupidity: 0.15,
      appearance: {
        faceShape: 2,
        skinColor: ASTRONAUT_SKIN_COLORS[2], // '#C99872'
        hairStyle: 3,
        hairColor: ASTRONAUT_HAIR_COLORS[1], // 深棕
        glasses: false,
      },
    },
    {
      id: 'astro_su_cheng',
      name: '苏澄 / Su Cheng',
      role: 'scientist',
      level: 1,
      xp: 2,
      status: 'available',
      courage: 0.78,
      stupidity: 0.08,
      appearance: {
        faceShape: 1,
        skinColor: ASTRONAUT_SKIN_COLORS[0], // '#F3D7C2'
        hairStyle: 6,
        hairColor: ASTRONAUT_HAIR_COLORS[2], // 棕
        glasses: true,
      },
    },
  ];
}

const CANDIDATE_NAME_POOL: readonly { zh: string; en: string }[] = [
  { zh: '周航', en: 'Zhou Hang' },
  { zh: '叶星河', en: 'Ye Xinghe' },
  { zh: '顾清澜', en: 'Gu Qinglan' },
  { zh: '陆天行', en: 'Lu Tianxing' },
  { zh: '沈知微', en: 'Shen Zhiwei' },
  { zh: '秦牧野', en: 'Qin Muye' },
  { zh: '许望舒', en: 'Xu Wangshu' },
  { zh: '唐凌霄', en: 'Tang Lingxiao' },
  { zh: '江逾白', en: 'Jiang Yubai' },
  { zh: '宋怀瑾', en: 'Song Huaijin' },
  { zh: '白扶摇', en: 'Bai Fuyao' },
  { zh: '温见月', en: 'Wen Jianyue' },
  { zh: '韩苍穹', en: 'Han Cangqiong' },
  { zh: '夏云帆', en: 'Xia Yunfan' },
  { zh: '程观海', en: 'Cheng Guanhai' },
  { zh: '黎明哲', en: 'Li Mingzhe' },
  { zh: '方若水', en: 'Fang Ruoshui' },
  { zh: '赵闻天', en: 'Zhao Wentian' },
  { zh: '莫北辰', en: 'Mo Beichen' },
  { zh: '宁昭华', en: 'Ning Zhaohua' },
  { zh: '贺长风', en: 'He Changfeng' },
  { zh: '虞星野', en: 'Yu Xingye' },
  { zh: '乔乘风', en: 'Qiao Chengfeng' },
  { zh: '谢听澜', en: 'Xie Tinglan' },
];

let candidateSeqCounter = 1;

/**
 * 随机招募候选宇航员生成器（肤色、发色、4 种脸型与 12 种发型严格对应 06 文档 7.1 节）
 */
export function generateCandidateAstronauts(count: number): AstronautProfile[] {
  const safeCount = Math.max(0, Math.min(50, Math.floor(count)));
  const roles: AstronautProfile['role'][] = ['pilot', 'engineer', 'scientist'];
  const faceShapes: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3];
  const shuffledNames = [...CANDIDATE_NAME_POOL].sort(() => Math.random() - 0.5);
  const result: AstronautProfile[] = [];

  for (let i = 0; i < safeCount; i++) {
    const seq = candidateSeqCounter++;
    const nameEntry = shuffledNames[i % shuffledNames.length];
    const suffix = i >= shuffledNames.length ? `-${Math.floor(i / shuffledNames.length) + 1}` : '';
    const role = roles[(i + seq) % roles.length];
    const skinColor = ASTRONAUT_SKIN_COLORS[Math.floor(Math.random() * ASTRONAUT_SKIN_COLORS.length)];
    const hairColor = ASTRONAUT_HAIR_COLORS[Math.floor(Math.random() * ASTRONAUT_HAIR_COLORS.length)];
    const faceShape = faceShapes[Math.floor(Math.random() * faceShapes.length)];
    const hairStyle = Math.floor(Math.random() * 12); // 0 ~ 11
    const glasses = role === 'scientist' ? Math.random() < 0.45 : Math.random() < 0.22;

    result.push({
      id: `astro_cand_${Date.now().toString(36)}_${seq}`,
      name: `${nameEntry.zh}${suffix} / ${nameEntry.en}${suffix}`,
      role,
      level: 0,
      xp: 0,
      status: 'available',
      courage: Number((0.35 + Math.random() * 0.62).toFixed(2)),
      stupidity: Number((0.05 + Math.random() * 0.55).toFixed(2)),
      appearance: {
        faceShape,
        skinColor,
        hairStyle,
        hairColor,
        glasses,
      },
    });
  }

  return result;
}
