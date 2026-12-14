/**
 * audio.js — 《人生》(Rebirth Life) 音訊與情境 BGM 模組
 * - 支援 4 首循環情境 BGM（daily / era_wave / romance / crisis_ark）平滑淡入淡出切換
 * - 支援 9 種互動短 SFX 即時播放（含多聲道疊播）
 * - 自動於首次使用者互動解鎖瀏覽器 AudioContext / HTMLAudio 自動播放限制
 * - 靜音開關與音量設定自動保存至 localStorage
 */

const AUDIO_PREF_KEY = 'rebirth_audio_prefs_v1';

export const BGM_TRACKS = {
  daily: {
    id: 'daily',
    label: '日常成長',
    src: './assets/game/audio/bgm_daily.mp3',
    gain: 0.65
  },
  era_wave: {
    id: 'era_wave',
    label: '時代浪潮',
    src: './assets/game/audio/bgm_era_wave.mp3',
    gain: 0.68
  },
  romance: {
    id: 'romance',
    label: '戀愛溫馨',
    src: './assets/game/audio/bgm_romance.mp3',
    gain: 0.68
  },
  crisis_ark: {
    id: 'crisis_ark',
    label: '危機／ARK-OS',
    src: './assets/game/audio/bgm_crisis_ark.mp3',
    gain: 0.72
  }
};

export const SFX_CLIPS = {
  scratch: './assets/game/audio/sfx_scratch.mp3',
  gold_foil: './assets/game/audio/sfx_gold_foil.mp3',
  event_pop: './assets/game/audio/sfx_event_pop.mp3',
  affection_up: './assets/game/audio/sfx_affection_up.mp3',
  confess_success: './assets/game/audio/sfx_confess_success.mp3',
  crisis_alert: './assets/game/audio/sfx_crisis_alert.mp3',
  achievement: './assets/game/audio/sfx_achievement.mp3',
  click: './assets/game/audio/sfx_click.mp3',
  ark_glitch: './assets/game/audio/sfx_ark_glitch.mp3'
};

class AudioManager {
  constructor() {
    this.prefs = this._loadPrefs();
    this.unlocked = false;
    this.audioCtx = null;
    this.currentMood = 'daily';
    this.bgmNodes = new Map();
    this.sfxCache = new Map();
    this.fadeTimers = new Map();
    this.listeners = new Set();
    this._bindAutoUnlock();
  }

  _loadPrefs() {
    try {
      const raw = localStorage.getItem(AUDIO_PREF_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          muted: Boolean(parsed.muted),
          volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.65
        };
      }
    } catch (_) {
      // ignore storage failure
    }
    return { muted: false, volume: 0.65 };
  }

  _savePrefs() {
    try {
      localStorage.setItem(AUDIO_PREF_KEY, JSON.stringify(this.prefs));
    } catch (_) {
      // ignore
    }
  }

  _emit() {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch (_) {
        // ignore listener errors
      }
    });
  }

  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getState() {
    const track = BGM_TRACKS[this.currentMood] || BGM_TRACKS.daily;
    return {
      muted: this.prefs.muted,
      volume: this.prefs.volume,
      unlocked: this.unlocked,
      mood: this.currentMood,
      moodLabel: track.label
    };
  }

  _bindAutoUnlock() {
    if (typeof window === 'undefined') return;
    if (this._autoUnlockBound) return;
    this._autoUnlockBound = true;
    const handler = () => {
      this.unlock();
    };
    const events = ['pointerdown', 'keydown', 'touchstart', 'click'];
    events.forEach((evt) => {
      window.addEventListener(evt, handler, { once: true, passive: true, capture: true });
    });
  }

  init() {
    this._bindAutoUnlock();
    this._emit();
    return this.getState();
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx && !this.audioCtx) {
        this.audioCtx = new Ctx();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
    } catch (_) {
      // AudioContext optional when using HTMLAudioElement
    }
    if (!this.prefs.muted) {
      this._startTrack(this.currentMood, true);
    }
    this._emit();
  }

  _getBgmElement(moodId) {
    const info = BGM_TRACKS[moodId] || BGM_TRACKS.daily;
    if (!this.bgmNodes.has(info.id)) {
      const el = new Audio(info.src);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      this.bgmNodes.set(info.id, el);
    }
    return this.bgmNodes.get(info.id);
  }

  _clearFade(moodId) {
    const t = this.fadeTimers.get(moodId);
    if (t) {
      clearInterval(t);
      this.fadeTimers.delete(moodId);
    }
  }

  _fadeTo(moodId, targetVol, durationMs = 600, pauseWhenZero = false) {
    const el = this._getBgmElement(moodId);
    this._clearFade(moodId);
    const startVol = el.volume;
    const steps = Math.max(1, Math.round(durationMs / 40));
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      const ratio = Math.min(1, step / steps);
      el.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * ratio));
      if (ratio >= 1) {
        this._clearFade(moodId);
        if (pauseWhenZero && targetVol <= 0.001) {
          try {
            el.pause();
          } catch (_) {
            // ignore
          }
        }
      }
    }, 40);
    this.fadeTimers.set(moodId, timer);
  }

  _targetBgmVolume(moodId) {
    if (this.prefs.muted) return 0;
    const info = BGM_TRACKS[moodId] || BGM_TRACKS.daily;
    return Math.max(0, Math.min(1, this.prefs.volume * info.gain));
  }

  _startTrack(moodId, immediate = false) {
    const info = BGM_TRACKS[moodId] || BGM_TRACKS.daily;
    const el = this._getBgmElement(info.id);
    const target = this._targetBgmVolume(info.id);
    if (this.prefs.muted || target <= 0.001) {
      el.volume = 0;
      return;
    }
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }
    if (immediate) {
      this._clearFade(info.id);
      el.volume = target;
    } else {
      this._fadeTo(info.id, target, 650, false);
    }
  }

  setMood(moodId) {
    const aliasMap = { era: 'era_wave', crisis: 'crisis_ark', ark: 'crisis_ark' };
    const normalized = aliasMap[moodId] || moodId;
    const nextMood = BGM_TRACKS[normalized] ? normalized : 'daily';
    const prevMood = this.currentMood;
    this.currentMood = nextMood;

    if (prevMood && prevMood !== nextMood && this.bgmNodes.has(prevMood)) {
      this._fadeTo(prevMood, 0, 550, true);
    }

    if (this.unlocked && !this.prefs.muted) {
      this._startTrack(nextMood, false);
    }
    this._emit();
  }

  setMuted(muted) {
    this.prefs.muted = Boolean(muted);
    this._savePrefs();
    if (this.prefs.muted) {
      this.bgmNodes.forEach((_, id) => this._fadeTo(id, 0, 220, true));
    } else {
      this.unlock();
      this._startTrack(this.currentMood, false);
    }
    this._emit();
  }

  toggleMute() {
    this.setMuted(!this.prefs.muted);
    return this.prefs.muted;
  }

  setVolume(vol) {
    const clamped = Math.max(0, Math.min(1, Number(vol) || 0));
    this.prefs.volume = clamped;
    if (clamped > 0 && this.prefs.muted) {
      this.prefs.muted = false;
    }
    this._savePrefs();
    if (this.unlocked && !this.prefs.muted) {
      const el = this._getBgmElement(this.currentMood);
      this._clearFade(this.currentMood);
      el.volume = this._targetBgmVolume(this.currentMood);
      if (el.paused) {
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    }
    this._emit();
  }

  _ensureAudioCtx() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx && !this.audioCtx) {
        this.audioCtx = new Ctx();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch (_) {
      return null;
    }
  }

  playSynthSfx(name, volumeScale = 1) {
    if (this.prefs.muted || this.prefs.volume <= 0.001) return;
    const ctx = this._ensureAudioCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = Math.max(0.02, Math.min(0.45, this.prefs.volume * 0.28 * volumeScale));

    const playTone = (freqStart, freqEnd, duration, type = 'sine', startOffset = 0, gainRatio = 1) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      const t0 = now + startOffset;
      osc.frequency.setValueAtTime(freqStart, t0);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(masterGain * gainRatio, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    };

    try {
      if (name === 'block_place') {
        playTone(185, 88, 0.085, 'triangle', 0, 1.0);
        playTone(540, 320, 0.03, 'sine', 0, 0.35);
      } else if (name === 'block_rotate') {
        playTone(520, 760, 0.045, 'sine', 0, 0.55);
      } else if (name === 'page_flip') {
        const bufLen = Math.max(1, Math.floor(ctx.sampleRate * 0.075));
        const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufLen; i++) {
          const env = Math.sin((i / bufLen) * Math.PI);
          data[i] = (Math.random() * 2 - 1) * env * 0.55;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1750, now);
        filter.Q.setValueAtTime(1.1, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(masterGain * 0.45, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(now);
      } else if (name === 'sms_ding') {
        playTone(880, 880, 0.14, 'sine', 0, 0.55);
        playTone(1174.66, 1174.66, 0.22, 'triangle', 0.09, 0.5);
      } else if (name === 'cg_unlock' || name === 'gold' || name === 'good') {
        const notes = [523.25, 659.25, 783.99, 987.77];
        notes.forEach((hz, idx) => {
          playTone(hz, hz, 0.36, 'sine', idx * 0.055, 0.42);
        });
      }
    } catch (_) {
      // ignore synth error on constrained audio hardware
    }
  }

  playSfx(name, volumeScale = 1) {
    if (this.prefs.muted || this.prefs.volume <= 0.001) return;
    if (!this.unlocked) {
      this.unlock();
    }
    const aliasClip = name === 'crisis' ? 'crisis_alert' : (name === 'event' ? 'event_pop' : name);
    const src = SFX_CLIPS[aliasClip];
    if (!src) {
      this.playSynthSfx(name, volumeScale);
      return;
    }
    try {
      let base = this.sfxCache.get(aliasClip);
      if (!base) {
        base = new Audio(src);
        base.preload = 'auto';
        this.sfxCache.set(aliasClip, base);
      }
      const inst = base.cloneNode(true);
      inst.volume = Math.max(0, Math.min(1, this.prefs.volume * 0.9 * volumeScale));
      const p = inst.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {
      // ignore playback failure before interaction
    }
  }
}

export const audioManager = new AudioManager();

export function playSfx(name, volumeScale = 1) {
  audioManager.playSfx(name, volumeScale);
}

export function setBgmMood(moodId) {
  audioManager.setMood(moodId);
}
