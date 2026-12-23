import { PianoAudioEngine } from './audio/PianoAudioEngine';
import { DEMO_PIECES, DemoPiece } from './piano/demoPieces';
import { KEY_BY_MIDI, KEYBOARD_KEYS } from './piano/keyboardSpec';
import { KeyLabelMode } from './scene/GrandPianoBuilder';
import { CameraPreset, PianoScene } from './scene/PianoScene';

// ============================================================================
// Computer Keyboard -> Piano Semi-Tone Offsets (starts at baseOctave * 12 + 12)
// ============================================================================
const COMPUTER_KEY_OFFSETS: Record<string, number> = {
  KeyA: 0, // C
  KeyW: 1, // C#
  KeyS: 2, // D
  KeyE: 3, // D#
  KeyD: 4, // E
  KeyF: 5, // F
  KeyT: 6, // F#
  KeyG: 7, // G
  KeyY: 8, // G#
  KeyH: 9, // A
  KeyU: 10, // A#
  KeyJ: 11, // B
  KeyK: 12, // C+1
  KeyO: 13, // C#+1
  KeyL: 14, // D+1
  KeyP: 15, // D#+1
  Semicolon: 16, // E+1
  Quote: 17, // F+1
};

class PianoApplication {
  private audio = new PianoAudioEngine();
  private scene: PianoScene;

  // Track active sources per MIDI key so overlapping mouse/keyboard/demo releases don't cut each other off
  private activeKeySources = new Map<number, Set<string>>();
  private computerKeyMidi = new Map<string, number>();
  private baseOctave = 4; // Middle C4

  // Pedal state (latched via bottom button click OR momentary via keyboard / 3D pedal)
  private pedalLatched: Record<'soft' | 'sostenuto' | 'sustain', boolean> = {
    soft: false,
    sostenuto: false,
    sustain: false,
  };
  private pedalHeld: Record<'soft' | 'sostenuto' | 'sustain', boolean> = {
    soft: false,
    sostenuto: false,
    sustain: false,
  };

  // Label mode cycling: off (pure photograph) -> c-only -> all
  private labelModes: KeyLabelMode[] = ['off', 'c-only', 'all'];
  private labelModeIndex = 0;

  // Demo Spirio player lookahead scheduler state (drift-free for full 4+ minute concert pieces)
  private demoIntervalId: number | null = null;
  private activeDemoPiece: DemoPiece | null = null;
  private demoStartPerfMs = 0;
  private demoDurationSec = 0;
  private demoNextNoteIdx = 0;
  private demoNextPedalIdx = 0;
  private demoActiveOffs: Array<{ endSec: number; midi: number; sourceId: string }> = [];
  private readoutIdleTimer: number | null = null;
  private lastPlayedInfo: { midi: number; name: string; frequency: number; timestamp: number } | null = null;

  // DOM refs
  private hudTop = document.getElementById('hud-top')!;
  private hudBottom = document.getElementById('hud-bottom')!;
  private noteReadout = document.getElementById('note-readout')!;
  private noteSymbol = document.getElementById('note-symbol')!;
  private noteFreq = document.getElementById('note-freq')!;
  private btnLabels = document.getElementById('btn-labels')!;
  private btnDemo = document.getElementById('btn-demo')!;
  private demoDot = document.getElementById('demo-dot')!;
  private demoLabel = document.getElementById('demo-label')!;
  private demoMenu = document.getElementById('demo-menu')!;
  private btnDemoStop = document.getElementById('btn-demo-stop')!;
  private volumeSlider = document.getElementById('volume-slider') as HTMLInputElement;
  private btnHelp = document.getElementById('btn-help')!;
  private btnHelpClose = document.getElementById('btn-help-close')!;
  private helpPopover = document.getElementById('help-popover')!;
  private btnZen = document.getElementById('btn-zen')!;
  private btnZenRestore = document.getElementById('btn-zen-restore')!;
  private closeupScrubber = document.getElementById('closeup-scrubber')!;
  private panSlider = document.getElementById('pan-slider') as HTMLInputElement;
  private octaveIndicator = document.getElementById('octave-indicator')!;
  private midiStatus = document.getElementById('midi-status')!;

  constructor() {
    const stage = document.getElementById('piano-stage')!;
    this.scene = new PianoScene(stage, {
      onNoteOn: (midi, velocity) => this.triggerNoteOn(midi, velocity, 'pointer'),
      onNoteOff: (midi) => this.triggerNoteOff(midi, 'pointer'),
      onPedalChange: (pedal, down) => this.setPedalMomentary(pedal, down),
      onCloseupPanChange: (panNorm) => {
        this.panSlider.value = String(Math.round(panNorm * 100));
      },
    });

    this.bindUI();
    this.bindComputerKeyboard();
    this.initWebMIDI();
    this.exposeDebugAPI();
  }

  private triggerNoteOn(midi: number, velocity: number, source: string): void {
    const spec = KEY_BY_MIDI.get(midi);
    if (!spec) return;

    let sources = this.activeKeySources.get(midi);
    if (!sources) {
      sources = new Set<string>();
      this.activeKeySources.set(midi, sources);
    }
    sources.add(source);

    this.audio.noteOn(midi, velocity);
    this.scene.setKeyPressedVisual(midi, true, velocity);

    this.lastPlayedInfo = {
      midi: spec.midi,
      name: spec.name,
      frequency: Number(spec.frequency.toFixed(2)),
      timestamp: Date.now(),
    };
    this.updateNoteReadout();
  }

  private triggerNoteOff(midi: number, source: string): void {
    const sources = this.activeKeySources.get(midi);
    if (sources) {
      sources.delete(source);
      if (sources.size > 0) return;
      this.activeKeySources.delete(midi);
    }

    this.audio.noteOff(midi);
    this.scene.setKeyPressedVisual(midi, false);
    this.updateNoteReadout();
  }

  private updateNoteReadout(): void {
    if (this.readoutIdleTimer !== null) {
      window.clearTimeout(this.readoutIdleTimer);
      this.readoutIdleTimer = null;
    }

    const activeMidis = Array.from(this.activeKeySources.keys()).sort((a, b) => a - b);

    if (activeMidis.length > 0) {
      this.noteReadout.classList.add('playing');
      const names = activeMidis.slice(0, 4).map((m) => KEY_BY_MIDI.get(m)?.name ?? '');
      const suffix = activeMidis.length > 4 ? ` +${activeMidis.length - 4}` : '';
      this.noteSymbol.textContent = names.join('  ') + suffix;

      if (activeMidis.length === 1) {
        const spec = KEY_BY_MIDI.get(activeMidis[0])!;
        this.noteFreq.textContent = `${spec.frequency.toFixed(2)} Hz · MIDI ${spec.midi}`;
      } else {
        const low = KEY_BY_MIDI.get(activeMidis[0])!;
        const high = KEY_BY_MIDI.get(activeMidis[activeMidis.length - 1])!;
        this.noteFreq.textContent = `${activeMidis.length} 键齐鸣 · ${low.name}–${high.name}`;
      }
    } else if (this.lastPlayedInfo) {
      this.noteReadout.classList.remove('playing');
      this.noteSymbol.textContent = this.lastPlayedInfo.name;
      this.noteFreq.textContent = `${this.lastPlayedInfo.frequency.toFixed(2)} Hz`;

      this.readoutIdleTimer = window.setTimeout(() => {
        if (this.activeKeySources.size === 0) {
          this.noteSymbol.textContent = 'STEINBACH · 88';
          this.noteFreq.textContent = 'A0 — C8 · 440 Hz';
        }
      }, 2600);
    }
  }

  private setPedalMomentary(pedal: 'soft' | 'sostenuto' | 'sustain', down: boolean): void {
    this.pedalHeld[pedal] = down;
    this.syncPedal(pedal);
  }

  private togglePedalLatch(pedal: 'soft' | 'sostenuto' | 'sustain'): void {
    this.pedalLatched[pedal] = !this.pedalLatched[pedal];
    this.syncPedal(pedal);
  }

  private syncPedal(pedal: 'soft' | 'sostenuto' | 'sustain'): void {
    const effective = this.pedalHeld[pedal] || this.pedalLatched[pedal];
    if (pedal === 'sustain') this.audio.setSustainPedal(effective);
    if (pedal === 'sostenuto') this.audio.setSostenutoPedal(effective);
    if (pedal === 'soft') this.audio.setSoftPedal(effective);

    this.scene.setPedalVisual(pedal, effective);
    const btn = document.getElementById(`pedal-${pedal}`);
    if (btn) btn.classList.toggle('active', effective);
  }

  private setPreset(preset: CameraPreset): void {
    this.scene.setPreset(preset);
    document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === preset);
    });
    this.closeupScrubber.hidden = preset !== 'closeup';
  }

  private cycleLabels(): void {
    this.labelModeIndex = (this.labelModeIndex + 1) % this.labelModes.length;
    const mode = this.labelModes[this.labelModeIndex];
    this.scene.setLabelMode(mode);
    const labelsText: Record<KeyLabelMode, string> = {
      off: '音名: 关',
      'c-only': '音名: C音',
      all: '音名: 全键',
    };
    this.btnLabels.textContent = labelsText[mode];
    this.btnLabels.classList.toggle('active', mode !== 'off');
  }

  private toggleZenMode(force?: boolean): void {
    const hidden = force ?? !this.hudTop.classList.contains('zen-hidden');
    this.hudTop.classList.toggle('zen-hidden', hidden);
    this.hudBottom.classList.toggle('zen-hidden', hidden);
    this.btnZenRestore.hidden = !hidden;
    if (hidden) {
      this.demoMenu.hidden = true;
      this.helpPopover.hidden = true;
    }
  }

  private formatClock(sec: number): string {
    const clamped = Math.max(0, Math.floor(sec));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private startDemo(piece: DemoPiece): void {
    this.stopDemo();
    this.audio.ensureInitialized();

    // Sort copies chronologically just in case
    const sortedNotes = [...piece.notes].sort((a, b) => a.time - b.time);
    const sortedSustain = [...(piece.sustain ?? [])].sort((a, b) => a.time - b.time);

    let endSec = 0;
    for (const ev of sortedNotes) {
      endSec = Math.max(endSec, ev.time + ev.duration);
    }
    for (const pev of sortedSustain) {
      endSec = Math.max(endSec, pev.time);
    }

    this.activeDemoPiece = { ...piece, notes: sortedNotes, sustain: sortedSustain };
    this.demoStartPerfMs = performance.now();
    this.demoDurationSec = endSec;
    this.demoNextNoteIdx = 0;
    this.demoNextPedalIdx = 0;
    this.demoActiveOffs = [];

    const shortTitle = piece.title.replace(/（(?:完整版|原创)）$/, '').split(' · ')[0];
    this.demoDot.classList.add('active');
    this.demoLabel.textContent = `${shortTitle} · 00:00 / ${this.formatClock(endSec)}`;
    this.btnDemoStop.hidden = false;
    this.demoMenu.hidden = true;

    let lastClockStr = '';

    this.demoIntervalId = window.setInterval(() => {
      const currentPiece = this.activeDemoPiece;
      if (!currentPiece) return;

      const elapsedSec = (performance.now() - this.demoStartPerfMs) / 1000;

      // 1. Release any due note-offs first (using unique per-note sourceId so repeated notes never cancel each other!)
      for (let i = this.demoActiveOffs.length - 1; i >= 0; i--) {
        const off = this.demoActiveOffs[i];
        if (elapsedSec >= off.endSec) {
          this.triggerNoteOff(off.midi, off.sourceId);
          this.demoActiveOffs.splice(i, 1);
        }
      }

      // 2. Fire any due sustain pedal changes
      const pedList = currentPiece.sustain ?? [];
      while (
        this.demoNextPedalIdx < pedList.length &&
        pedList[this.demoNextPedalIdx].time <= elapsedSec
      ) {
        const pev = pedList[this.demoNextPedalIdx++];
        this.setPedalMomentary('sustain', pev.down);
      }

      // 3. Fire any due note-on strikes
      const noteList = currentPiece.notes;
      while (
        this.demoNextNoteIdx < noteList.length &&
        noteList[this.demoNextNoteIdx].time <= elapsedSec
      ) {
        const idx = this.demoNextNoteIdx++;
        const ev = noteList[idx];
        const sourceId = `demo:${idx}`;
        // Brief re-articulation lift if the exact same key is still visibly depressed from an overlapping note
        this.triggerNoteOn(ev.midi, ev.velocity, sourceId);
        this.demoActiveOffs.push({
          endSec: ev.time + ev.duration,
          midi: ev.midi,
          sourceId,
        });
      }

      // 4. Update live clock readout once per second
      const clockStr = this.formatClock(Math.min(elapsedSec, this.demoDurationSec));
      if (clockStr !== lastClockStr) {
        lastClockStr = clockStr;
        this.demoLabel.textContent = `${shortTitle} · ${clockStr} / ${this.formatClock(this.demoDurationSec)}`;
      }

      // 5. Auto-finish cleanly after tail completes
      if (
        this.demoNextNoteIdx >= noteList.length &&
        this.demoNextPedalIdx >= pedList.length &&
        this.demoActiveOffs.length === 0 &&
        elapsedSec >= this.demoDurationSec + 1.0
      ) {
        this.stopDemo();
      }
    }, 16);
  }

  private stopDemo(): void {
    if (this.demoIntervalId !== null) {
      window.clearInterval(this.demoIntervalId);
      this.demoIntervalId = null;
    }

    if (this.activeDemoPiece) {
      for (const off of this.demoActiveOffs) {
        this.triggerNoteOff(off.midi, off.sourceId);
      }
      this.demoActiveOffs = [];
      for (const [midi, sources] of Array.from(this.activeKeySources.entries())) {
        for (const src of Array.from(sources)) {
          if (src.startsWith('demo:')) {
            this.triggerNoteOff(midi, src);
          }
        }
      }
      this.setPedalMomentary('sustain', false);
    }

    this.activeDemoPiece = null;
    this.demoDot.classList.remove('active');
    this.demoLabel.textContent = '试听演奏';
    this.btnDemoStop.hidden = true;
  }

  private bindUI(): void {
    // Camera presets
    document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset as CameraPreset;
        if (preset) this.setPreset(preset);
      });
    });

    // Note label cycle
    this.btnLabels.addEventListener('click', () => this.cycleLabels());

    // Demo menu toggle & item clicks
    this.btnDemo.addEventListener('click', (e) => {
      e.stopPropagation();
      this.demoMenu.hidden = !this.demoMenu.hidden;
      this.helpPopover.hidden = true;
    });

    document.querySelectorAll<HTMLButtonElement>('[data-demo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const piece = DEMO_PIECES.find((p) => p.id === btn.dataset.demo);
        if (piece) this.startDemo(piece);
      });
    });

    this.btnDemoStop.addEventListener('click', () => {
      this.stopDemo();
      this.demoMenu.hidden = true;
    });

    // Volume slider
    this.volumeSlider.addEventListener('input', () => {
      const vol = Number(this.volumeSlider.value) / 100;
      this.audio.setVolume(vol);
    });

    // Help popover
    this.btnHelp.addEventListener('click', (e) => {
      e.stopPropagation();
      this.helpPopover.hidden = !this.helpPopover.hidden;
      this.demoMenu.hidden = true;
    });
    this.btnHelpClose.addEventListener('click', () => {
      this.helpPopover.hidden = true;
    });

    // Zen pure photograph toggle
    this.btnZen.addEventListener('click', () => this.toggleZenMode(true));
    this.btnZenRestore.addEventListener('click', () => this.toggleZenMode(false));

    // Close-up pan slider
    this.panSlider.addEventListener('input', () => {
      this.scene.setCloseupPanNormalized(Number(this.panSlider.value) / 100);
    });

    // Bottom brass pedal dock (click to toggle latch)
    document.querySelectorAll<HTMLButtonElement>('[data-pedal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pedal = btn.dataset.pedal as 'soft' | 'sostenuto' | 'sustain';
        if (pedal) this.togglePedalLatch(pedal);
      });
    });

    // Close popovers on outside click
    window.addEventListener('click', (e) => {
      const target = e.target as Node;
      if (!this.demoMenu.hidden && !this.demoMenu.contains(target) && target !== this.btnDemo) {
        this.demoMenu.hidden = true;
      }
      if (!this.helpPopover.hidden && !this.helpPopover.contains(target) && target !== this.btnHelp) {
        this.helpPopover.hidden = true;
      }
    });
  }

  private bindComputerKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // View & UI hotkeys
      if (e.code === 'Digit1') return this.setPreset('full');
      if (e.code === 'Digit2') return this.setPreset('closeup');
      if (e.code === 'Digit3') return this.setPreset('grand');
      if (e.code === 'Digit4') return this.setPreset('overhead');
      if (e.code === 'KeyN' && !e.repeat) return this.cycleLabels();
      if (e.code === 'KeyM' && !e.repeat) return this.toggleZenMode();

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.setPedalMomentary('sustain', true);
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (!e.repeat) this.setPedalMomentary('soft', true);
        return;
      }
      if (e.code === 'KeyZ' && !e.repeat) {
        this.baseOctave = Math.max(1, this.baseOctave - 1);
        this.octaveIndicator.textContent = `C${this.baseOctave}`;
        return;
      }
      if (e.code === 'KeyX' && !e.repeat) {
        this.baseOctave = Math.min(6, this.baseOctave + 1);
        this.octaveIndicator.textContent = `C${this.baseOctave}`;
        return;
      }
      if (e.code === 'Escape') {
        this.stopDemo();
        this.toggleZenMode(false);
        this.helpPopover.hidden = true;
        this.demoMenu.hidden = true;
        return;
      }

      // Musical key trigger
      const semitone = COMPUTER_KEY_OFFSETS[e.code];
      if (semitone !== undefined && !e.repeat) {
        const midi = (this.baseOctave + 1) * 12 + semitone;
        if (midi >= 21 && midi <= 108) {
          this.computerKeyMidi.set(e.code, midi);
          this.triggerNoteOn(midi, 0.82, `kbd:${e.code}`);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.setPedalMomentary('sustain', false);
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.setPedalMomentary('soft', false);
        return;
      }
      const midi = this.computerKeyMidi.get(e.code);
      if (midi !== undefined) {
        this.computerKeyMidi.delete(e.code);
        this.triggerNoteOff(midi, `kbd:${e.code}`);
      }
    });

    window.addEventListener('blur', () => {
      for (const [code, midi] of this.computerKeyMidi.entries()) {
        this.triggerNoteOff(midi, `kbd:${code}`);
      }
      this.computerKeyMidi.clear();
      this.setPedalMomentary('sustain', false);
      this.setPedalMomentary('soft', false);
    });
  }

  private initWebMIDI(): void {
    const nav = navigator as Navigator & {
      requestMIDIAccess?: () => Promise<{
        inputs: Map<string, { name?: string; onmidimessage: ((ev: { data: Uint8Array }) => void) | null }>;
      }>;
    };
    if (!nav.requestMIDIAccess) return;

    nav
      .requestMIDIAccess()
      .then((access) => {
        const count = access.inputs.size;
        if (count > 0) {
          this.midiStatus.textContent = `已连接 ${count} 台外部 MIDI 键盘`;
        }
        access.inputs.forEach((input) => {
          input.onmidimessage = (event) => {
            if (!event.data || event.data.length < 2) return;
            const status = event.data[0];
            const data1 = event.data[1];
            const data2 = event.data[2] ?? 0;
            const cmd = status & 0xf0;
            if (cmd === 0x90 && data2 > 0) {
              this.triggerNoteOn(data1, Math.max(0.2, data2 / 127), 'midi');
            } else if (cmd === 0x80 || (cmd === 0x90 && data2 === 0)) {
              this.triggerNoteOff(data1, 'midi');
            } else if (cmd === 0xb0) {
              if (data1 === 64) this.setPedalMomentary('sustain', data2 >= 64);
              if (data1 === 66) this.setPedalMomentary('sostenuto', data2 >= 64);
              if (data1 === 67) this.setPedalMomentary('soft', data2 >= 64);
            }
          };
        });
      })
      .catch(() => {
        // Web MIDI unavailable or permission declined; silently ignore
      });
  }

  private exposeDebugAPI(): void {
    (window as unknown as Record<string, unknown>).__PIANO_DEBUG__ = {
      getKeyCount: () => KEYBOARD_KEYS.length,
      getWhiteCount: () => KEYBOARD_KEYS.filter((k) => !k.isBlack).length,
      getBlackCount: () => KEYBOARD_KEYS.filter((k) => k.isBlack).length,
      getKeys: () =>
        KEYBOARD_KEYS.map((k) => ({
          midi: k.midi,
          name: k.name,
          isBlack: k.isBlack,
          frequency: Number(k.frequency.toFixed(4)),
        })),
      getKeyScreenPosition: (midi: number) => this.scene.getKeyScreenPosition(midi),
      getLastPlayed: () => this.lastPlayedInfo,
      getAudioState: () => ({
        contextState: this.audio.getContextState(),
        activeVoices: this.audio.getActiveVoiceCount(),
      }),
      setPreset: (preset: CameraPreset) => this.setPreset(preset),
      setLabels: (mode: KeyLabelMode) => {
        this.labelModeIndex = this.labelModes.indexOf(mode);
        this.scene.setLabelMode(mode);
      },
      triggerKey: (midi: number, velocity = 0.85) => this.triggerNoteOn(midi, velocity, 'debug'),
      releaseKey: (midi: number) => this.triggerNoteOff(midi, 'debug'),
    };
  }
}

new PianoApplication();
