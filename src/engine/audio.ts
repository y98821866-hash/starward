// ============================================================================
// 星途 (STARWARD) — 零外部音频文件依赖、纯原生 Web Audio API 程序化航天音效与
// 自适应生成式深空环境合成器引擎
// - 首次用户手势自动安全解锁 AudioContext
// - Node / Vitest 无 window.AudioContext 环境下 100% 优雅静默回退
// ============================================================================

import { GameSettings, TitleCardTier } from '../types/career';

export interface ActivePlumeAudioInput {
  type: string;
  thrustRatio: number;
}

export interface EngineLoopParams {
  activePlumes: ActivePlumeAudioInput[];
  atmPressureAtm: number;
  mach: number;
  reentryHeat: number;
  inSpaceRatio: number;
}

export type AudioSceneMode = 'menu' | 'spaceCenter' | 'editor' | 'flight' | 'map';

interface PersistentLoopNodes {
  // 液体 / 猛禽 / 核热 / 气动塞式低频轰鸣与船体传导
  liquidNoiseFilter: BiquadFilterNode;
  liquidNoiseGain: GainNode;
  subOsc45: OscillatorNode;
  subOsc68: OscillatorNode;
  liquidSubGain: GainNode;

  // 固体助推器高频撕裂爆鸣
  solidBandFilter: BiquadFilterNode;
  solidLowpass: BiquadFilterNode;
  solidGain: GainNode;

  // 吸气涡喷 / 螺旋桨涡轮呼啸
  jetWhineOsc: OscillatorNode;
  jetFilter: BiquadFilterNode;
  jetNoiseGain: GainNode;
  jetWhineGain: GainNode;

  // 离子 / 霍尔推进器空灵正弦泛音
  ionOsc1: OscillatorNode;
  ionOsc2: OscillatorNode;
  ionOsc3: OscillatorNode;
  ionGain: GainNode;

  // RCS 冷气喷口与跨音速颤振
  rcsGain: GainNode;
  transonicRumbleFilter: BiquadFilterNode;
  transonicRumbleGain: GainNode;

  // 再入大气层高温等离子风呼啸
  reentryLowBand: BiquadFilterNode;
  reentryHighBand: BiquadFilterNode;
  reentryGain: GainNode;
}

// 深空生成式合成器温暖和弦集（Hz）：Cmaj9 -> Fmaj7#11 -> Amin9 -> G6sus4 -> Dmaj9/A
const DEEP_SPACE_CHORDS: readonly (readonly number[])[] = [
  [130.81, 196.0, 246.94, 293.66, 329.63],  // C3 - G3 - B3 - D4 - E4 (Cmaj9)
  [174.61, 220.0, 261.63, 329.63, 369.99],  // F3 - A3 - C4 - E4 - F#4 (Fmaj7#11 Lydian)
  [110.0, 164.81, 220.0, 246.94, 329.63],   // A2 - E3 - A3 - B3 - E4 (Asus2/9)
  [146.83, 196.0, 261.63, 293.66, 392.0],   // D3 - G3 - C4 - D4 - G4 (G6sus4/D)
  [110.0, 146.83, 220.0, 277.18, 329.63],   // A2 - D3 - A3 - C#4 - E4 (Dmaj9/A)
];

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export class StarwardAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private loopBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;
  private softClipCurve: Float32Array<ArrayBuffer> | null = null;

  private loopNodes: PersistentLoopNodes | null = null;

  private masterVolume = 0.8;
  private sfxVolume = 0.85;
  private musicVolume = 0.55;
  private muted = false;

  private sceneMode: AudioSceneMode = 'menu';
  private currentSpaceRatio = 1.0;

  // 跨音速音爆防抖状态
  private wasInTransonicZone = false;
  private lastSonicBoomTimeMs = 0;

  // 深空自适应合成器调度器
  private musicTimerId: ReturnType<typeof setInterval> | null = null;
  private chordCursor = 0;
  private unlockListenersBound = false;

  constructor() {
    this.bindGestureUnlock();
  }

  /** 检测当前运行环境是否支持 Web Audio API */
  private isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const win = window as Window & { webkitAudioContext?: typeof AudioContext };
    return typeof (window.AudioContext ?? win.webkitAudioContext) === 'function';
  }

  /** 在浏览器用户手势（pointerdown / pointerup / touchend / click / keydown）时自动安全解锁或恢复 iOS Safari interrupted AudioContext */
  private bindGestureUnlock(): void {
    if (this.unlockListenersBound || typeof window === 'undefined') return;
    if (!this.isSupported()) return;

    this.unlockListenersBound = true;
    const onGesture = () => {
      if (this.ctx && this.ctx.state === 'running') return;
      void this.unlock();
    };

    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('pointerup', onGesture, { passive: true });
    window.addEventListener('touchend', onGesture, { passive: true });
    window.addEventListener('click', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
  }

  /** 手动或由用户手势触发解锁音频引擎（兼容 iOS/iPadOS Safari 'suspended' 与锁屏切回后的 'interrupted' 状态） */
  public async unlock(): Promise<void> {
    if (!this.isSupported()) return;
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      if ((ctx.state as string) !== 'running' && (ctx.state as string) !== 'closed') {
        // 播放 1 帧静音脉冲帮助 iOS/iPadOS WebKit 在同步手势栈中即时激活硬件音频通道
        try {
          const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
          const src = ctx.createBufferSource();
          src.buffer = silentBuf;
          src.connect(ctx.destination);
          src.start(0);
        } catch {
          // ignore
        }
        await ctx.resume();
      }
      this.ensureMusicScheduler();
    } catch {
      // 在无音频设备或受限沙箱环境下优雅静默回退
    }
  }

  /** 惰性初始化 AudioContext、动态压缩总线与基础噪声缓存 */
  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (!this.isSupported()) return null;

    try {
      const win = window as Window & { webkitAudioContext?: typeof AudioContext };
      const AudioCtxCtor = window.AudioContext ?? win.webkitAudioContext;
      if (!AudioCtxCtor) return null;

      const ctx = new AudioCtxCtor();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;
      compressor.connect(ctx.destination);

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      masterGain.connect(compressor);

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = this.sfxVolume;
      sfxBus.connect(masterGain);

      const loopBus = ctx.createGain();
      loopBus.gain.value = 1.0;
      loopBus.connect(sfxBus);

      const musicBus = ctx.createGain();
      musicBus.gain.value = this.effectiveMusicShouldPlay() ? this.musicVolume : 0;
      musicBus.connect(masterGain);

      this.ctx = ctx;
      this.compressor = compressor;
      this.masterGain = masterGain;
      this.sfxBus = sfxBus;
      this.loopBus = loopBus;
      this.musicBus = musicBus;

      this.buildNoiseBuffers(ctx);
      this.softClipCurve = this.buildSoftClipCurve();
      this.ensureMusicScheduler();

      return ctx;
    } catch {
      return null;
    }
  }

  /** 获取当前可正常发声的 AudioContext；若尚未解锁或处于无头环境则返回 null */
  private getReadyContext(): AudioContext | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if ((ctx.state as string) !== 'running' && (ctx.state as string) !== 'closed') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  }

  /** 预计算 2 秒无缝循环的白噪声、粉红噪声与布朗亚低频噪声 Buffer */
  private buildNoiseBuffers(ctx: AudioContext): void {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 2.0);

    const white = ctx.createBuffer(1, length, sampleRate);
    const pink = ctx.createBuffer(1, length, sampleRate);
    const brown = ctx.createBuffer(1, length, sampleRate);

    const wData = white.getChannelData(0);
    const pData = pink.getChannelData(0);
    const bData = brown.getChannelData(0);

    // Paul Kellet 7 极粉红噪声滤波状态
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let lastBrown = 0;

    // 确定性伪随机种子保证音色每次一致且无直流偏置
    let seed = 0x51a7_9e3d;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    for (let i = 0; i < length; i++) {
      const r = nextRand();
      wData[i] = r;

      b0 = 0.99886 * b0 + r * 0.0555179;
      b1 = 0.99332 * b1 + r * 0.0750759;
      b2 = 0.96900 * b2 + r * 0.1538520;
      b3 = 0.86650 * b3 + r * 0.3104856;
      b4 = 0.55000 * b4 + r * 0.5329522;
      b5 = -0.7616 * b5 - r * 0.0168980;
      pData[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + r * 0.5362) * 0.11, -1, 1);
      b6 = r * 0.115926;

      lastBrown = (lastBrown + 0.022 * r) / 1.022;
      bData[i] = clamp(lastBrown * 3.4, -1, 1);

      // 首尾 256 采样交叉淡化消除循环接缝咔嗒声
      if (i > length - 256) {
        const fade = (length - i) / 256;
        wData[i] = wData[i] * fade + wData[length - i] * (1 - fade);
        pData[i] = pData[i] * fade + pData[length - i] * (1 - fade);
        bData[i] = bData[i] * fade + bData[length - i] * (1 - fade);
      }
    }

    this.whiteNoiseBuffer = white;
    this.pinkNoiseBuffer = pink;
    this.brownNoiseBuffer = brown;
  }

  private buildSoftClipCurve(): Float32Array<ArrayBuffer> {
    const samples = 512;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    return curve;
  }

  private createLoopingNoiseSource(ctx: AudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  // ==========================================================================
  // 音量、静音与场景上下文管理
  // ==========================================================================

  public setVolumes(volumes: {
    masterVolume?: number;
    sfxVolume?: number;
    musicVolume?: number;
  }): void {
    if (volumes.masterVolume !== undefined) {
      this.masterVolume = clamp(volumes.masterVolume, 0, 1);
    }
    if (volumes.sfxVolume !== undefined) {
      this.sfxVolume = clamp(volumes.sfxVolume, 0, 1);
    }
    if (volumes.musicVolume !== undefined) {
      this.musicVolume = clamp(volumes.musicVolume, 0, 1);
    }
    this.syncBusGains();
  }

  public applySettings(
    settings: Partial<Pick<GameSettings, 'masterVolume' | 'sfxVolume' | 'musicVolume'>>,
  ): void {
    this.setVolumes(settings);
  }

  public setMasterVolume(volume: number): void {
    this.setVolumes({ masterVolume: volume });
  }

  public setSfxVolume(volume: number): void {
    this.setVolumes({ sfxVolume: volume });
  }

  public setMusicVolume(volume: number): void {
    this.setVolumes({ musicVolume: volume });
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.syncBusGains();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** 切换游戏场景（主菜单 / 航天中心 / 编辑器 / 飞行 / 星图），自动协调推进音与深空配乐 */
  public setSceneMode(mode: AudioSceneMode): void {
    this.sceneMode = mode;
    if (mode !== 'flight') {
      this.stopEngineLoop();
      if (mode === 'menu' || mode === 'map') {
        this.currentSpaceRatio = 1.0;
      }
    }
    this.syncBusGains();
  }

  private effectiveMusicShouldPlay(): boolean {
    if (this.muted || this.masterVolume <= 0.001 || this.musicVolume <= 0.001) {
      return false;
    }
    if (this.sceneMode === 'menu' || this.sceneMode === 'map' || this.sceneMode === 'spaceCenter') {
      return true;
    }
    if (this.sceneMode === 'editor') {
      return true;
    }
    // 飞行模式下，随高度进入高层大气与太空平滑浮现深空配乐
    return this.currentSpaceRatio > 0.25;
  }

  private syncBusGains(): void {
    if (!this.ctx || !this.masterGain || !this.sfxBus || !this.musicBus) return;
    const now = this.ctx.currentTime;
    const targetMaster = this.muted ? 0 : this.masterVolume;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.04);
    this.sfxBus.gain.setTargetAtTime(this.sfxVolume, now, 0.04);

    let musicScale = this.musicVolume;
    if (this.sceneMode === 'flight') {
      musicScale *= clamp((this.currentSpaceRatio - 0.2) / 0.8, 0, 1);
    } else if (this.sceneMode === 'editor' || this.sceneMode === 'spaceCenter') {
      musicScale *= 0.65;
    }
    const targetMusic = this.effectiveMusicShouldPlay() ? musicScale : 0;
    this.musicBus.gain.setTargetAtTime(targetMusic, now, 0.45);
  }

  // ==========================================================================
  // 持续推进与高速气动声学循环 (updateEngineLoop)
  // ==========================================================================

  private ensureLoopNodes(ctx: AudioContext): PersistentLoopNodes | null {
    if (this.loopNodes) return this.loopNodes;
    if (!this.loopBus || !this.pinkNoiseBuffer || !this.brownNoiseBuffer || !this.whiteNoiseBuffer) {
      return null;
    }

    // 1. 液体/猛禽主推进低频轰鸣通道
    const liquidPink = this.createLoopingNoiseSource(ctx, this.pinkNoiseBuffer);
    const liquidBrown = this.createLoopingNoiseSource(ctx, this.brownNoiseBuffer);
    const liquidNoiseFilter = ctx.createBiquadFilter();
    liquidNoiseFilter.type = 'lowpass';
    liquidNoiseFilter.frequency.value = 900;
    liquidNoiseFilter.Q.value = 0.85;

    const liquidNoiseGain = ctx.createGain();
    liquidNoiseGain.gain.value = 0;

    liquidPink.connect(liquidNoiseFilter);
    liquidBrown.connect(liquidNoiseFilter);
    liquidNoiseFilter.connect(liquidNoiseGain);
    liquidNoiseGain.connect(this.loopBus);

    const subOsc45 = ctx.createOscillator();
    subOsc45.type = 'sine';
    subOsc45.frequency.value = 45;
    const subOsc68 = ctx.createOscillator();
    subOsc68.type = 'triangle';
    subOsc68.frequency.value = 68;

    const liquidSubFilter = ctx.createBiquadFilter();
    liquidSubFilter.type = 'lowpass';
    liquidSubFilter.frequency.value = 140;

    const liquidSubGain = ctx.createGain();
    liquidSubGain.gain.value = 0;

    subOsc45.connect(liquidSubFilter);
    subOsc68.connect(liquidSubFilter);
    liquidSubFilter.connect(liquidSubGain);
    liquidSubGain.connect(this.loopBus);
    subOsc45.start();
    subOsc68.start();

    // 2. 固体助推器高频撕裂感爆鸣通道
    const solidWhite = this.createLoopingNoiseSource(ctx, this.whiteNoiseBuffer);
    const solidPink = this.createLoopingNoiseSource(ctx, this.pinkNoiseBuffer);
    const solidShaper = ctx.createWaveShaper();
    if (this.softClipCurve) {
      solidShaper.curve = this.softClipCurve;
    }

    const solidBandFilter = ctx.createBiquadFilter();
    solidBandFilter.type = 'peaking';
    solidBandFilter.frequency.value = 580;
    solidBandFilter.Q.value = 1.15;
    solidBandFilter.gain.value = 7.5;

    const solidLowpass = ctx.createBiquadFilter();
    solidLowpass.type = 'lowpass';
    solidLowpass.frequency.value = 2400;

    const solidGain = ctx.createGain();
    solidGain.gain.value = 0;

    solidWhite.connect(solidShaper);
    solidPink.connect(solidShaper);
    solidShaper.connect(solidBandFilter);
    solidBandFilter.connect(solidLowpass);
    solidLowpass.connect(solidGain);
    solidGain.connect(this.loopBus);

    // 3. 吸气涡喷 / 螺旋桨通道
    const jetPink = this.createLoopingNoiseSource(ctx, this.pinkNoiseBuffer);
    const jetFilter = ctx.createBiquadFilter();
    jetFilter.type = 'bandpass';
    jetFilter.frequency.value = 750;
    jetFilter.Q.value = 0.9;
    const jetNoiseGain = ctx.createGain();
    jetNoiseGain.gain.value = 0;
    jetPink.connect(jetFilter);
    jetFilter.connect(jetNoiseGain);
    jetNoiseGain.connect(this.loopBus);

    const jetWhineOsc = ctx.createOscillator();
    jetWhineOsc.type = 'sine';
    jetWhineOsc.frequency.value = 1250;
    const jetWhineGain = ctx.createGain();
    jetWhineGain.gain.value = 0;
    jetWhineOsc.connect(jetWhineGain);
    jetWhineGain.connect(this.loopBus);
    jetWhineOsc.start();

    // 4. 离子 / 霍尔推进器空灵科幻泛音通道
    const ionOsc1 = ctx.createOscillator();
    ionOsc1.type = 'sine';
    ionOsc1.frequency.value = 220;
    const ionOsc2 = ctx.createOscillator();
    ionOsc2.type = 'sine';
    ionOsc2.frequency.value = 441.4;
    const ionOsc3 = ctx.createOscillator();
    ionOsc3.type = 'triangle';
    ionOsc3.frequency.value = 659.25;

    const ionFilter = ctx.createBiquadFilter();
    ionFilter.type = 'lowpass';
    ionFilter.frequency.value = 1200;

    const ionGain = ctx.createGain();
    ionGain.gain.value = 0;

    ionOsc1.connect(ionFilter);
    ionOsc2.connect(ionFilter);
    ionOsc3.connect(ionFilter);
    ionFilter.connect(ionGain);
    ionGain.connect(this.loopBus);
    ionOsc1.start();
    ionOsc2.start();
    ionOsc3.start();

    // 5. RCS 高通气流与跨音速颤振
    const rcsWhite = this.createLoopingNoiseSource(ctx, this.whiteNoiseBuffer);
    const rcsHighpass = ctx.createBiquadFilter();
    rcsHighpass.type = 'highpass';
    rcsHighpass.frequency.value = 1950;
    const rcsGain = ctx.createGain();
    rcsGain.gain.value = 0;
    rcsWhite.connect(rcsHighpass);
    rcsHighpass.connect(rcsGain);
    rcsGain.connect(this.loopBus);

    const transonicBrown = this.createLoopingNoiseSource(ctx, this.brownNoiseBuffer);
    const transonicRumbleFilter = ctx.createBiquadFilter();
    transonicRumbleFilter.type = 'bandpass';
    transonicRumbleFilter.frequency.value = 85;
    transonicRumbleFilter.Q.value = 1.6;
    const transonicRumbleGain = ctx.createGain();
    transonicRumbleGain.gain.value = 0;
    transonicBrown.connect(transonicRumbleFilter);
    transonicRumbleFilter.connect(transonicRumbleGain);
    transonicRumbleGain.connect(this.loopBus);

    // 6. 再入大气层高温等离子风呼啸通道
    const reentryPink = this.createLoopingNoiseSource(ctx, this.pinkNoiseBuffer);
    const reentryLowBand = ctx.createBiquadFilter();
    reentryLowBand.type = 'bandpass';
    reentryLowBand.frequency.value = 440;
    reentryLowBand.Q.value = 1.1;

    const reentryHighBand = ctx.createBiquadFilter();
    reentryHighBand.type = 'bandpass';
    reentryHighBand.frequency.value = 1520;
    reentryHighBand.Q.value = 2.4;

    const reentryGain = ctx.createGain();
    reentryGain.gain.value = 0;

    reentryPink.connect(reentryLowBand);
    reentryPink.connect(reentryHighBand);
    reentryLowBand.connect(reentryGain);
    reentryHighBand.connect(reentryGain);
    reentryGain.connect(this.loopBus);

    this.loopNodes = {
      liquidNoiseFilter,
      liquidNoiseGain,
      subOsc45,
      subOsc68,
      liquidSubGain,
      solidBandFilter,
      solidLowpass,
      solidGain,
      jetWhineOsc,
      jetFilter,
      jetNoiseGain,
      jetWhineGain,
      ionOsc1,
      ionOsc2,
      ionOsc3,
      ionGain,
      rcsGain,
      transonicRumbleFilter,
      transonicRumbleGain,
      reentryLowBand,
      reentryHighBand,
      reentryGain,
    };

    return this.loopNodes;
  }

  /**
   * 每帧更新发动机尾焰、跨音速音爆、真空声学衰减与再入等离子风呼啸循环音效
   */
  public updateEngineLoop(params: EngineLoopParams): void {
    this.sceneMode = 'flight';
    this.currentSpaceRatio = clamp(params.inSpaceRatio, 0, 1);

    if (!this.ctx || this.ctx.state !== 'running') {
      // 尚未收到首次用户手势时仅缓存空间比例，不强行唤醒抛错
      return;
    }

    const nodes = this.ensureLoopNodes(this.ctx);
    if (!nodes) return;

    const now = this.ctx.currentTime;
    const atmFactor = clamp(Math.pow(clamp(params.atmPressureAtm, 0, 3), 0.42), 0, 1.35);
    const vacuumMuffle = clamp(1 - this.currentSpaceRatio * 0.85, 0.15, 1.0);
    const airCoupling = clamp(atmFactor * (1 - this.currentSpaceRatio * 0.78), 0, 1.25);

    // 聚合各类活跃尾焰推力强度
    let liquidThrust = 0;
    let methaloxWeight = 0;
    let solidThrust = 0;
    let ionThrust = 0;
    let jetThrust = 0;
    let jetAfterburn = 0;
    let rcsThrust = 0;

    for (const plume of params.activePlumes) {
      const ratio = clamp(plume.thrustRatio, 0, 1.5);
      if (ratio <= 0.001) continue;
      const t = plume.type.toLowerCase();

      if (t === 'solid' || t === 'srb') {
        solidThrust += ratio;
      } else if (t === 'ion' || t === 'hall') {
        ionThrust += ratio;
      } else if (t === 'jetdry' || t === 'propeller') {
        jetThrust += ratio;
      } else if (t === 'jetafterburn') {
        jetThrust += ratio;
        jetAfterburn += ratio;
      } else if (t === 'rcs') {
        rcsThrust += ratio;
      } else {
        // kerolox, methalox, aerospike, nuclear 及默认液体推进
        liquidThrust += ratio;
        if (t === 'methalox') {
          methaloxWeight += ratio;
        }
      }
    }

    // 1. 液体/猛禽轰鸣：随大气压降低，高频空气爆裂声衰减为深沉的船体结构传导声
    const normLiquid = clamp(Math.sqrt(liquidThrust), 0, 1.35);
    const liquidCutoffHz = 165 + airCoupling * (740 + normLiquid * 680) * vacuumMuffle;
    nodes.liquidNoiseFilter.frequency.setTargetAtTime(clamp(liquidCutoffHz, 155, 2200), now, 0.05);
    const liquidNoiseVol = normLiquid * (0.12 + 0.30 * airCoupling);
    nodes.liquidNoiseGain.gain.setTargetAtTime(liquidNoiseVol, now, 0.04);

    // 45Hz / 68Hz 亚低频船体结构谐振（即使在真空中也依然通过箭体骨架稳健传导）
    const subFreq2 = methaloxWeight > liquidThrust * 0.4 ? 72 : 68;
    nodes.subOsc45.frequency.setTargetAtTime(45 + normLiquid * 2.5, now, 0.06);
    nodes.subOsc68.frequency.setTargetAtTime(subFreq2 + normLiquid * 3.5, now, 0.06);
    const subVol = normLiquid * (0.14 + 0.10 * airCoupling);
    nodes.liquidSubGain.gain.setTargetAtTime(subVol, now, 0.045);

    // 2. 固体助推器高频撕裂爆鸣
    const normSolid = clamp(Math.sqrt(solidThrust), 0, 1.35);
    const solidLpHz = 270 + airCoupling * 2450;
    nodes.solidLowpass.frequency.setTargetAtTime(clamp(solidLpHz, 260, 3400), now, 0.05);
    nodes.solidGain.gain.setTargetAtTime(normSolid * (0.11 + 0.27 * airCoupling), now, 0.035);

    // 3. 吸气涡喷 / 加力涡喷
    const normJet = clamp(Math.sqrt(jetThrust), 0, 1.25);
    nodes.jetWhineOsc.frequency.setTargetAtTime(980 + normJet * 1050, now, 0.08);
    nodes.jetWhineGain.gain.setTargetAtTime(normJet * 0.045 * clamp(atmFactor, 0.1, 1), now, 0.06);
    nodes.jetFilter.frequency.setTargetAtTime(520 + jetAfterburn * 420, now, 0.06);
    nodes.jetNoiseGain.gain.setTargetAtTime(
      (normJet * 0.14 + clamp(jetAfterburn, 0, 1) * 0.14) * clamp(atmFactor, 0.05, 1.2),
      now,
      0.05,
    );

    // 4. 离子 / 霍尔推进器空灵科幻正弦泛音嗡鸣
    const normIon = clamp(Math.sqrt(ionThrust), 0, 1.15);
    const lfoShift = Math.sin(now * 2.6) * 1.8;
    nodes.ionOsc1.frequency.setTargetAtTime(220 + normIon * 18, now, 0.08);
    nodes.ionOsc2.frequency.setTargetAtTime(441.5 + normIon * 36 + lfoShift, now, 0.08);
    nodes.ionOsc3.frequency.setTargetAtTime(660 + normIon * 54 - lfoShift, now, 0.08);
    nodes.ionGain.gain.setTargetAtTime(normIon * 0.085, now, 0.07);

    // 5. RCS 喷口
    const normRcs = clamp(Math.sqrt(rcsThrust), 0, 1.0);
    nodes.rcsGain.gain.setTargetAtTime(normRcs * (0.04 + 0.05 * airCoupling), now, 0.025);

    // 6. 跨音速 0.95 < mach < 1.08 低频音爆冲击脉冲与激波颤振
    const mach = clamp(params.mach, 0, 50);
    const inTransonic = mach > 0.95 && mach < 1.08 && params.atmPressureAtm > 0.02;
    if (inTransonic && !this.wasInTransonicZone) {
      const nowMs = Date.now();
      if (nowMs - this.lastSonicBoomTimeMs > 3200) {
        this.lastSonicBoomTimeMs = nowMs;
        this.triggerSonicBoomImpulse(clamp(atmFactor, 0.15, 1.0));
      }
    }
    this.wasInTransonicZone = inTransonic;

    const transonicProximity =
      params.atmPressureAtm > 0.015 && mach > 0.88 && mach < 1.16
        ? (1 - Math.abs(mach - 1.01) / 0.15) * clamp(atmFactor, 0, 1)
        : 0;
    nodes.transonicRumbleGain.gain.setTargetAtTime(clamp(transonicProximity, 0, 1) * 0.22, now, 0.05);

    // 7. 再入大气层高温等离子风呼啸声
    const heat = clamp(params.reentryHeat, 0, 1.5);
    const plasmaIntensity = heat > 0.02 ? clamp(heat, 0, 1.25) : 0;
    nodes.reentryLowBand.frequency.setTargetAtTime(360 + plasmaIntensity * 340, now, 0.07);
    nodes.reentryHighBand.frequency.setTargetAtTime(1250 + plasmaIntensity * 980, now, 0.07);
    nodes.reentryGain.gain.setTargetAtTime(plasmaIntensity * 0.24, now, 0.06);

    // 同步深空音乐音量包络
    this.syncBusGains();
  }

  /** 平滑停止所有持续推进与气动循环音效 */
  public stopEngineLoop(): void {
    this.wasInTransonicZone = false;
    if (!this.ctx || !this.loopNodes) return;
    const now = this.ctx.currentTime;
    const n = this.loopNodes;
    n.liquidNoiseGain.gain.setTargetAtTime(0, now, 0.06);
    n.liquidSubGain.gain.setTargetAtTime(0, now, 0.06);
    n.solidGain.gain.setTargetAtTime(0, now, 0.06);
    n.jetNoiseGain.gain.setTargetAtTime(0, now, 0.06);
    n.jetWhineGain.gain.setTargetAtTime(0, now, 0.06);
    n.ionGain.gain.setTargetAtTime(0, now, 0.06);
    n.rcsGain.gain.setTargetAtTime(0, now, 0.04);
    n.transonicRumbleGain.gain.setTargetAtTime(0, now, 0.06);
    n.reentryGain.gain.setTargetAtTime(0, now, 0.08);
  }

  /** 突破音障瞬间的低频音爆冲击脉冲 */
  private triggerSonicBoomImpulse(strength: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    // 亚低频压缩激波下潜
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'sine';
    thumpOsc.frequency.setValueAtTime(118, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(28, now + 0.34);

    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(0.42 * strength, now + 0.014);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(this.sfxBus);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.45);

    // 宽频气动裂响尾音
    if (this.pinkNoiseBuffer) {
      const burst = ctx.createBufferSource();
      burst.buffer = this.pinkNoiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, now);
      filter.frequency.exponentialRampToValueAtTime(130, now + 0.55);

      const burstGain = ctx.createGain();
      burstGain.gain.setValueAtTime(0.001, now);
      burstGain.gain.linearRampToValueAtTime(0.32 * strength, now + 0.018);
      burstGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

      burst.connect(filter);
      filter.connect(burstGain);
      burstGain.connect(this.sfxBus);
      burst.start(now);
      burst.stop(now + 0.6);
    }
  }

  // ==========================================================================
  // 离散事件音效 (Discrete Event SFX)
  // ==========================================================================

  /** 界面按钮轻触声 */
  public playUiClick(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.026);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  /** 蓝图零件节点吸附：清脆精密的双连机械“咔嗒”锁定声 */
  public playPartSnap(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    // 第一声：磁吸对位
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(780, now);
    osc1.frequency.exponentialRampToValueAtTime(520, now + 0.024);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(0.16, now + 0.002);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc1.connect(g1);
    g1.connect(this.sfxBus);
    osc1.start(now);
    osc1.stop(now + 0.032);

    // 第二声（+24ms）：接口环机械卡扣清脆咬合
    const t2 = now + 0.024;
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1680, t2);
    osc2.frequency.exponentialRampToValueAtTime(1180, t2 + 0.038);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.001, t2);
    g2.gain.linearRampToValueAtTime(0.19, t2 + 0.002);
    g2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.044);

    osc2.connect(g2);
    g2.connect(this.sfxBus);
    osc2.start(t2);
    osc2.stop(t2 + 0.048);
  }

  /** 蓝图移除/删除零件提示音 */
  public playPartDelete(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.085);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** 级间分离：爆炸螺栓“砰—咔哒”金属释放声 */
  public playStageSeparation(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    // 爆炸螺栓低频闷响“砰”
    const boltOsc = ctx.createOscillator();
    boltOsc.type = 'sine';
    boltOsc.frequency.setValueAtTime(210, now);
    boltOsc.frequency.exponentialRampToValueAtTime(54, now + 0.14);

    const boltGain = ctx.createGain();
    boltGain.gain.setValueAtTime(0.001, now);
    boltGain.gain.linearRampToValueAtTime(0.36, now + 0.004);
    boltGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    boltOsc.connect(boltGain);
    boltGain.connect(this.sfxBus);
    boltOsc.start(now);
    boltOsc.stop(now + 0.18);

    // 火工品瞬态爆裂声
    if (this.whiteNoiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.whiteNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250, now);
      bp.Q.value = 1.4;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.25, now + 0.003);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxBus);
      noise.start(now);
      noise.stop(now + 0.1);
    }

    // +42ms 金属锁环弹开“咔哒”泛音
    const tLatch = now + 0.042;
    for (const freq of [1420, 2190]) {
      const metalOsc = ctx.createOscillator();
      metalOsc.type = 'triangle';
      metalOsc.frequency.setValueAtTime(freq, tLatch);
      metalOsc.frequency.exponentialRampToValueAtTime(freq * 0.78, tLatch + 0.075);

      const mg = ctx.createGain();
      mg.gain.setValueAtTime(0.001, tLatch);
      mg.gain.linearRampToValueAtTime(0.12, tLatch + 0.002);
      mg.gain.exponentialRampToValueAtTime(0.001, tLatch + 0.085);

      metalOsc.connect(mg);
      mg.connect(this.sfxBus);
      metalOsc.start(tLatch);
      metalOsc.stop(tLatch + 0.09);
    }
  }

  /** 整流罩抛离：冷气活塞气动弹射声 */
  public playFairingJettison(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    // 弹簧推杆沉稳弹开
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.22);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.25);

    // 高压氮气作动筒排气声
    if (this.whiteNoiseBuffer) {
      const puff = ctx.createBufferSource();
      puff.buffer = this.whiteNoiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.28);
      filter.Q.value = 1.2;

      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.001, now);
      pg.gain.linearRampToValueAtTime(0.22, now + 0.012);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      puff.connect(filter);
      filter.connect(pg);
      pg.connect(this.sfxBus);
      puff.start(now);
      puff.stop(now + 0.32);
    }
  }

  /** 轨道对接成功：厚重的机械磁吸捕获与挂钩刚性锁定声 */
  public playDockingLock(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    // 1. 两舱结构接触缓冲沉重闷响
    const contactOsc = ctx.createOscillator();
    contactOsc.type = 'sine';
    contactOsc.frequency.setValueAtTime(98, now);
    contactOsc.frequency.exponentialRampToValueAtTime(38, now + 0.19);

    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.001, now);
    cg.gain.linearRampToValueAtTime(0.35, now + 0.006);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    contactOsc.connect(cg);
    cg.connect(this.sfxBus);
    contactOsc.start(now);
    contactOsc.stop(now + 0.24);

    // 2. +110ms 花瓣挂钩电机收紧与刚性锁销咬合
    const tLock = now + 0.11;
    const latchOsc = ctx.createOscillator();
    latchOsc.type = 'sawtooth';
    latchOsc.frequency.setValueAtTime(310, tLock);
    latchOsc.frequency.linearRampToValueAtTime(460, tLock + 0.12);

    const latchLp = ctx.createBiquadFilter();
    latchLp.type = 'lowpass';
    latchLp.frequency.value = 900;

    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0.001, tLock);
    lg.gain.linearRampToValueAtTime(0.14, tLock + 0.02);
    lg.gain.exponentialRampToValueAtTime(0.001, tLock + 0.15);

    latchOsc.connect(latchLp);
    latchLp.connect(lg);
    lg.connect(this.sfxBus);
    latchOsc.start(tLock);
    latchOsc.stop(tLock + 0.16);

    // 3. +230ms 硬密封锁死确认双音 (C4 + G4)
    const tConfirm = now + 0.23;
    for (const freq of [261.63, 392.0]) {
      const chime = ctx.createOscillator();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(freq, tConfirm);

      const chg = ctx.createGain();
      chg.gain.setValueAtTime(0.001, tConfirm);
      chg.gain.linearRampToValueAtTime(0.11, tConfirm + 0.015);
      chg.gain.exponentialRampToValueAtTime(0.001, tConfirm + 0.42);

      chime.connect(chg);
      chg.connect(this.sfxBus);
      chime.start(tConfirm);
      chime.stop(tConfirm + 0.45);
    }
  }

  /** 降落伞张开：伞衣猛烈撑开的猎猎风声 */
  public playParachuteDeploy(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus || !this.pinkNoiseBuffer) return;
    const now = ctx.currentTime;

    // 伞盖弹射沉闷拉扯声
    const snapOsc = ctx.createOscillator();
    snapOsc.type = 'triangle';
    snapOsc.frequency.setValueAtTime(145, now);
    snapOsc.frequency.exponentialRampToValueAtTime(52, now + 0.22);

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.26, now + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    snapOsc.connect(sg);
    sg.connect(this.sfxBus);
    snapOsc.start(now);
    snapOsc.stop(now + 0.26);

    // 伞衣充气猛烈展开猎猎风声
    const canopyNoise = ctx.createBufferSource();
    canopyNoise.buffer = this.pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.52);
    filter.Q.value = 0.85;

    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.34, now + 0.07);
    ng.gain.setValueAtTime(0.28, now + 0.16);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    canopyNoise.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxBus);
    canopyNoise.start(now);
    canopyNoise.stop(now + 0.65);
  }

  /** 零件或载具爆炸：区分大气内轰天巨响 vs 真空中沉闷结构崩解声 */
  public playExplosion(inVacuum: boolean): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    if (inVacuum) {
      // 真空中无空气传声：仅保留透过结构骨架传来的沉闷低频崩解与金属扭曲共鸣
      const hullOsc = ctx.createOscillator();
      hullOsc.type = 'sine';
      hullOsc.frequency.setValueAtTime(74, now);
      hullOsc.frequency.exponentialRampToValueAtTime(21, now + 0.65);

      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.001, now);
      hg.gain.linearRampToValueAtTime(0.42, now + 0.012);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.75);

      hullOsc.connect(hg);
      hg.connect(this.sfxBus);
      hullOsc.start(now);
      hullOsc.stop(now + 0.78);

      if (this.brownNoiseBuffer) {
        const rumble = ctx.createBufferSource();
        rumble.buffer = this.brownNoiseBuffer;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(185, now);
        lp.frequency.exponentialRampToValueAtTime(60, now + 0.7);

        const rg = ctx.createGain();
        rg.gain.setValueAtTime(0.001, now);
        rg.gain.linearRampToValueAtTime(0.36, now + 0.02);
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

        rumble.connect(lp);
        lp.connect(rg);
        rg.connect(this.sfxBus);
        rumble.start(now);
        rumble.stop(now + 0.85);
      }
      return;
    }

    // 大气层内轰天巨响：低频冲击波 + 软饱和全频带爆炸轰鸣 + 绵长回响尾迹
    const boomOsc = ctx.createOscillator();
    boomOsc.type = 'sine';
    boomOsc.frequency.setValueAtTime(110, now);
    boomOsc.frequency.exponentialRampToValueAtTime(24, now + 0.55);

    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.001, now);
    bg.gain.linearRampToValueAtTime(0.55, now + 0.008);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

    boomOsc.connect(bg);
    bg.connect(this.sfxBus);
    boomOsc.start(now);
    boomOsc.stop(now + 0.7);

    if (this.pinkNoiseBuffer) {
      const blast = ctx.createBufferSource();
      blast.buffer = this.pinkNoiseBuffer;

      const shaper = ctx.createWaveShaper();
      if (this.softClipCurve) shaper.curve = this.softClipCurve;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3200, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 1.55);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.48, now + 0.012);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 1.65);

      blast.connect(shaper);
      shaper.connect(lp);
      lp.connect(ng);
      ng.connect(this.sfxBus);
      blast.start(now);
      blast.stop(now + 1.7);
    }
  }

  /**
   * 电影感地名/轨道标题卡音效（优雅克制的合成器泛音和弦；
   * T4 知名地标或首次发现叠加明亮的五度/九度泛音琶音）
   */
  public playTitleCardChime(tier: TitleCardTier, isFirstDiscovery = false): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    const chordMap: Record<TitleCardTier, { notes: number[]; duration: number; peak: number }> = {
      // T1 天体引力圈大标题：深邃辽阔 Dsus2 (D3 - A3 - E4 - A4)
      T1: { notes: [146.83, 220.0, 329.63, 440.0], duration: 2.4, peak: 0.11 },
      // T2 轨道状态标题：清澈沉稳 (A3 - E4 - B4)
      T2: { notes: [220.0, 329.63, 493.88], duration: 1.7, peak: 0.085 },
      // T3 区域地貌卡：轻盈双音泛音 (E4 - B4)
      T3: { notes: [329.63, 493.88], duration: 1.25, peak: 0.065 },
      // T4 知名地标与彩蛋金色卡：温暖辉煌大九和弦 (C4 - G4 - D5 - E5)
      T4: { notes: [261.63, 392.0, 587.33, 659.25], duration: 2.3, peak: 0.105 },
    };

    const spec = chordMap[tier] ?? chordMap.T3;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(tier === 'T4' ? 2400 : 1650, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + spec.duration);
    filter.connect(this.sfxBus);

    spec.notes.forEach((freq, index) => {
      const start = now + index * 0.045;
      const oscSine = ctx.createOscillator();
      oscSine.type = 'sine';
      oscSine.frequency.setValueAtTime(freq, start);

      const oscTri = ctx.createOscillator();
      oscTri.type = 'triangle';
      oscTri.frequency.setValueAtTime(freq * 1.0025, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, start);
      g.gain.linearRampToValueAtTime(spec.peak, start + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0008, start + spec.duration);

      oscSine.connect(g);
      oscTri.connect(g);
      g.connect(filter);

      oscSine.start(start);
      oscTri.start(start);
      oscSine.stop(start + spec.duration + 0.05);
      oscTri.stop(start + spec.duration + 0.05);
    });

    // T4 新发现地标与彩蛋叠加晶莹明亮的五度/九度泛音琶音
    if (tier === 'T4' || isFirstDiscovery) {
      const sparkleNotes = tier === 'T4'
        ? [783.99, 1174.66, 1318.51, 1567.98] // G5 -> D6 -> E6 -> G6
        : [659.25, 987.77, 1174.66];           // E5 -> B5 -> D6

      sparkleNotes.forEach((freq, idx) => {
        const t = now + 0.18 + idx * 0.095;
        const bell = ctx.createOscillator();
        bell.type = 'sine';
        bell.frequency.setValueAtTime(freq, t);

        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.0005, t);
        bg.gain.linearRampToValueAtTime(isFirstDiscovery ? 0.075 : 0.055, t + 0.018);
        bg.gain.exponentialRampToValueAtTime(0.0006, t + 0.95);

        bell.connect(bg);
        bg.connect(this.sfxBus!);
        bell.start(t);
        bell.stop(t + 1.0);
      });
    }
  }

  /** 里程碑六边形奖章解锁：庄重温暖的铜管/合成器庆典和弦 */
  public playMedalUnlocked(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    const brassFilter = ctx.createBiquadFilter();
    brassFilter.type = 'lowpass';
    brassFilter.frequency.setValueAtTime(650, now);
    brassFilter.frequency.linearRampToValueAtTime(2200, now + 0.48);
    brassFilter.frequency.exponentialRampToValueAtTime(750, now + 2.6);
    brassFilter.connect(this.sfxBus);

    // 先导庄重四度/五度号角 C4 -> G4 -> C5
    const fanfareLead = [
      { freq: 261.63, offset: 0.0, dur: 0.22 },
      { freq: 392.0, offset: 0.19, dur: 0.22 },
    ];
    for (const step of fanfareLead) {
      const t = now + step.offset;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(step.freq, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.095, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.002, t + step.dur);

      osc.connect(g);
      g.connect(brassFilter);
      osc.start(t);
      osc.stop(t + step.dur + 0.03);
    }

    // +0.38s 绽放温暖辉煌大九庆典和弦 (C3 - G3 - E4 - G4 - C5 - D5)
    const tBloom = now + 0.38;
    const grandChord = [130.81, 196.0, 329.63, 392.0, 523.25, 587.33];
    for (const freq of grandChord) {
      const oscSaw = ctx.createOscillator();
      oscSaw.type = 'sawtooth';
      oscSaw.frequency.setValueAtTime(freq, tBloom);

      const oscTri = ctx.createOscillator();
      oscTri.type = 'triangle';
      oscTri.frequency.setValueAtTime(freq * 1.003, tBloom);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, tBloom);
      g.gain.linearRampToValueAtTime(0.072, tBloom + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0008, tBloom + 2.25);

      oscSaw.connect(g);
      oscTri.connect(g);
      g.connect(brassFilter);
      oscSaw.start(tBloom);
      oscTri.start(tBloom);
      oscSaw.stop(tBloom + 2.3);
      oscTri.stop(tBloom + 2.3);
    }
  }

  /** 任务控制中心克制清晰的双音主告警滴声 (Master Warning) */
  public playMasterWarningBeep(): void {
    const ctx = this.getReadyContext();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    const tones = [
      { freq: 960, start: now, dur: 0.075 },
      { freq: 780, start: now + 0.115, dur: 0.095 },
    ];

    for (const tone of tones) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(tone.freq, tone.start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, tone.start);
      g.gain.linearRampToValueAtTime(0.16, tone.start + 0.006);
      g.gain.setValueAtTime(0.16, tone.start + tone.dur - 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, tone.start + tone.dur);

      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(tone.start);
      osc.stop(tone.start + tone.dur + 0.01);
    }
  }

  // ==========================================================================
  // 自适应生成式深空环境合成器配乐 (Generative Deep-Space Ambient Pad)
  // ==========================================================================

  private ensureMusicScheduler(): void {
    if (this.musicTimerId !== null) return;
    if (typeof window === 'undefined') return;

    // 立即尝试触发第一组柔和深空呼吸和弦，随后每 11 秒交叉渐变至下一组
    this.triggerAmbientPadChord();
    this.musicTimerId = setInterval(() => {
      this.triggerAmbientPadChord();
    }, 11_000);
  }

  private triggerAmbientPadChord(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.musicBus) return;
    if (!this.effectiveMusicShouldPlay()) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const chord = DEEP_SPACE_CHORDS[this.chordCursor % DEEP_SPACE_CHORDS.length];
    this.chordCursor++;

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(320, now);
    padFilter.frequency.linearRampToValueAtTime(620, now + 5.8);
    padFilter.frequency.linearRampToValueAtTime(290, now + 13.5);
    padFilter.Q.value = 0.6;
    padFilter.connect(this.musicBus);

    chord.forEach((freq, idx) => {
      const start = now + idx * 0.25;
      const dur = 13.2;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, start);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 1.0035, start);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(0.0004, start);
      voiceGain.gain.linearRampToValueAtTime(0.048, start + 4.2);
      voiceGain.gain.setValueAtTime(0.042, start + 7.5);
      voiceGain.gain.exponentialRampToValueAtTime(0.0004, start + dur);

      osc1.connect(voiceGain);
      osc2.connect(voiceGain);
      voiceGain.connect(padFilter);

      osc1.start(start);
      osc2.start(start);
      osc1.stop(start + dur + 0.1);
      osc2.stop(start + dur + 0.1);
    });
  }

  /** 销毁定时器并释放音频上下文资源（供热重载或测试清理使用） */
  public dispose(): void {
    if (this.musicTimerId !== null) {
      clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
    this.loopNodes = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

/** 全局单例音频引擎 */
export const audioEngine = new StarwardAudioEngine();
