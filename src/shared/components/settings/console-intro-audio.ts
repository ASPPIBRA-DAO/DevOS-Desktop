// ----------------------------------------------------------------------
// Sintetizador Procedural de Áudio Nostálgico Estilo Console (Web Audio API)
// Zero arquivos MP3 / Zero dependências / Fail-safe sob políticas de autoplay
// ----------------------------------------------------------------------

const STORAGE_KEY = 'devos-intro-sound-v1';

// Escala pentatônica ascendente em Ré Maior (sensação nostálgica calorosa de console)
const MODULE_NOTES_HZ = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

export class ConsoleIntroAudio {
    private ctx: AudioContext | null = null;

    private muted: boolean;

    constructor(defaultMuted = false) {
        this.muted = defaultMuted;
        try {
            const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
            if (saved === 'muted') this.muted = true;
            if (saved === 'on') this.muted = false;
        } catch {
            // Ignora restrições de storage
        }
    }

    isMuted(): boolean {
        return this.muted;
    }

    setMuted(nextMuted: boolean): void {
        this.muted = nextMuted;
        try {
            globalThis.localStorage?.setItem(STORAGE_KEY, nextMuted ? 'muted' : 'on');
        } catch {
            // Ignora restrições de storage
        }

        if (this.ctx && this.ctx.state !== 'closed') {
            if (nextMuted && this.ctx.state === 'running') {
                void this.ctx.suspend().catch(() => { });
            } else if (!nextMuted && this.ctx.state === 'suspended') {
                void this.ctx.resume().catch(() => { });
            }
        }
    }

    private getOrCreateContext(): AudioContext | null {
        if (this.muted || typeof window === 'undefined') {
            return null;
        }
        const AudioCtor =
            window.AudioContext ||
            (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

        if (!AudioCtor) return null;

        try {
            if (!this.ctx || this.ctx.state === 'closed') {
                this.ctx = new AudioCtor();
            }
            return this.ctx;
        } catch {
            return null;
        }
    }

    /**
     * Evita acúmulo de notas em fila quando o AudioContext está suspenso por política de autoplay:
     * só agenda som se o contexto já estiver rodando ou retomar imediatamente dentro do gesto atual.
     */
    private runWithAudio(fn: (ctx: AudioContext) => void): void {
        const ctx = this.getOrCreateContext();
        if (!ctx) return;

        if (ctx.state === 'running') {
            fn(ctx);
            return;
        }

        if (ctx.state === 'suspended') {
            const requestedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
            void ctx
                .resume()
                .then(() => {
                    const elapsed =
                        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - requestedAt;
                    if (!this.muted && this.ctx === ctx && ctx.state === 'running' && elapsed < 180) {
                        fn(ctx);
                    }
                })
                .catch(() => { });
        }
    }

    /**
     * Acorde analógico nostálgico de ignição (homenagem PS1/PS2/Steam Deck):
     * Sub-grave quente D2 + pad aberto Dmaj9 com varredura suave de filtro passa-baixa.
     */
    playBootChord(): void {
        this.runWithAudio((ctx) => {
            try {
                const now = ctx.currentTime + 0.02;
                const master = ctx.createGain();
                master.gain.setValueAtTime(0.0001, now);
                master.gain.exponentialRampToValueAtTime(0.14, now + 0.45);
                master.gain.exponentialRampToValueAtTime(0.08, now + 1.9);
                master.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

                const filter = ctx.createBiquadFilter();
                filter.type = 'lowpass';
                filter.frequency.setValueAtTime(220, now);
                filter.frequency.exponentialRampToValueAtTime(2200, now + 1.15);
                filter.frequency.exponentialRampToValueAtTime(680, now + 3.2);
                filter.Q.value = 1.6;

                filter.connect(master);
                master.connect(ctx.destination);

                // Notas do acorde nostálgico: D2, A2, D3, F#3, A3, E4 (Dadd9 aberto)
                const freqs = [73.42, 110.0, 146.83, 185.0, 220.0, 329.63];
                freqs.forEach((freq, idx) => {
                    const osc = ctx.createOscillator();
                    const oscGain = ctx.createGain();
                    osc.type = idx < 2 ? 'triangle' : 'sawtooth';
                    osc.frequency.setValueAtTime(freq, now);
                    // Micro-detune analógico para riqueza estéreo/nostálgica
                    osc.detune.setValueAtTime((idx % 2 === 0 ? 1 : -1) * (3 + idx * 1.1), now);

                    oscGain.gain.value = idx < 2 ? 0.28 : 0.11;
                    osc.connect(oscGain);
                    oscGain.connect(filter);

                    osc.start(now);
                    osc.stop(now + 3.5);
                });

                // Cintilação cristalina inicial no ataque
                const bell = ctx.createOscillator();
                const bellGain = ctx.createGain();
                bell.type = 'sine';
                bell.frequency.setValueAtTime(1174.66, now + 0.12);
                bellGain.gain.setValueAtTime(0.0001, now + 0.12);
                bellGain.gain.exponentialRampToValueAtTime(0.045, now + 0.18);
                bellGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
                bell.connect(bellGain);
                bellGain.connect(ctx.destination);
                bell.start(now + 0.12);
                bell.stop(now + 1.5);
            } catch {
                // Fail-safe silencioso
            }
        });
    }

    /**
     * Pulso cristalino ascendente cada vez que um módulo (SEC..CORE) é validado.
     */
    playModuleTick(moduleIndex: number): void {
        this.runWithAudio((ctx) => {
            try {
                const now = ctx.currentTime;
                const safeIndex = Number.isFinite(moduleIndex) ? Math.floor(moduleIndex) : 0;
                const freq = MODULE_NOTES_HZ[Math.min(Math.max(safeIndex, 0), MODULE_NOTES_HZ.length - 1)];

                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now);

                gain.gain.setValueAtTime(0.0001, now);
                gain.gain.exponentialRampToValueAtTime(0.045, now + 0.018);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

                osc.connect(gain);
                gain.connect(ctx.destination);

                osc.start(now);
                osc.stop(now + 0.35);
            } catch {
                // Fail-safe silencioso
            }
        });
    }

    /**
     * Sino harmônico duplo de prontidão (100% — Sistema Pronto).
     */
    playReadyChime(): void {
        this.runWithAudio((ctx) => {
            try {
                const now = ctx.currentTime;
                const notes = [880.0, 1174.66, 1479.98]; // A5 -> D6 -> F#6
                notes.forEach((freq, idx) => {
                    const t = now + idx * 0.07;
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(freq, t);

                    gain.gain.setValueAtTime(0.0001, t);
                    gain.gain.exponentialRampToValueAtTime(0.075, t + 0.025);
                    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);

                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(t);
                    osc.stop(t + 1.2);
                });
            } catch {
                // Fail-safe silencioso
            }
        });
    }

    /**
     * Tom analógico discreto de alerta em caso de falha de módulo.
     */
    playErrorTone(): void {
        this.runWithAudio((ctx) => {
            try {
                const now = ctx.currentTime;
                [246.94, 185.0].forEach((freq, idx) => {
                    const t = now + idx * 0.14;
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(freq, t);

                    gain.gain.setValueAtTime(0.0001, t);
                    gain.gain.exponentialRampToValueAtTime(0.07, t + 0.02);
                    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(t);
                    osc.stop(t + 0.3);
                });
            } catch {
                // Fail-safe silencioso
            }
        });
    }

    destroy(): void {
        if (this.ctx) {
            if (this.ctx.state !== 'closed') {
                void this.ctx.close().catch(() => { });
            }
            this.ctx = null;
        }
    }
}
