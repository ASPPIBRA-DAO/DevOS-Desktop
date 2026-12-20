// ----------------------------------------------------------------------
// Motor Cinematográfico 3D em Canvas 2D — Abertura Estilo Console DevOS
// Zero WebGL / Zero dependências externas / ~1ms por frame / 60 FPS estável
// ----------------------------------------------------------------------

export type IntroPhase = 'gold' | 'ssi' | 'complete' | 'error';

export interface ConsoleIntroState {
    progress: number;
    phase: IntroPhase;
    exiting: boolean;
}

export interface ConsoleIntroEngine {
    update: (next: Partial<ConsoleIntroState>) => void;
    triggerModulePulse: (moduleIndex: number) => void;
    triggerRebootFlare: () => void;
    destroy: () => void;
}

type RgbTuple = [number, number, number];

interface PaletteRig {
    primary: RgbTuple;
    bright: RgbTuple;
    secondary: RgbTuple;
    nebula: RgbTuple;
}

const PHASE_PALETTES: Record<IntroPhase, PaletteRig> = {
    gold: {
        primary: [240, 185, 11],
        bright: [255, 232, 138],
        secondary: [14, 203, 129],
        nebula: [184, 122, 12],
    },
    ssi: {
        primary: [142, 51, 255],
        bright: [220, 178, 255],
        secondary: [0, 184, 217],
        nebula: [98, 32, 212],
    },
    complete: {
        primary: [14, 203, 129],
        bright: [148, 255, 212],
        secondary: [252, 213, 53],
        nebula: [12, 152, 96],
    },
    error: {
        primary: [246, 70, 93],
        bright: [255, 168, 180],
        secondary: [240, 148, 52],
        nebula: [168, 26, 48],
    },
};

const BG_COLOR = 'rgb(11 14 17)';

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function lerpRgb(out: RgbTuple, target: RgbTuple, rate: number): void {
    out[0] = lerp(out[0], target[0], rate);
    out[1] = lerp(out[1], target[1], rate);
    out[2] = lerp(out[2], target[2], rate);
}

function rgba(c: RgbTuple, alpha: number): string {
    const safeAlpha = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 0));
    return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${safeAlpha.toFixed(3)})`;
}

function easeOutExpo(t: number): number {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - 2 ** (-10 * t);
}

function easeOutCubic(t: number): number {
    const clamped = Math.min(Math.max(t, 0), 1);
    return 1 - (1 - clamped) ** 3;
}

// Seeded PRNG determinístico (Park-Miller) sem operadores bitwise
function createRng(seed: number): () => number {
    let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

interface StarParticle {
    x: number;
    y: number;
    z: number;
    size: number;
    warm: boolean;
    twinklePhase: number;
}

interface PodiumStepSpec {
    step: number;
    heightRatio: number;
    widthRatio: number;
    alphaFactor: number;
    riseDelay: number;
}

interface SphereNode {
    tx: number;
    ty: number;
    tz: number;
    sx: number;
    sy: number;
    sz: number;
    size: number;
}

interface Shockwave {
    bornAt: number;
    duration: number;
    maxRadius: number;
    color: RgbTuple;
    lineWidth: number;
}

interface ArcBolt {
    fromIdx: number;
    toIdx: number;
    bornAt: number;
    duration: number;
}

interface AmbientSignal {
    edgeIdx: number;
    offset: number;
    speed: number;
    reverse: boolean;
}

export function createConsoleIntroEngine(
    canvas: HTMLCanvasElement,
    initialState?: Partial<ConsoleIntroState>
): ConsoleIntroEngine {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
        return {
            update: () => { },
            triggerModulePulse: () => { },
            triggerRebootFlare: () => { },
            destroy: () => { },
        };
    }

    const reducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const rng = createRng(20260719);

    const state: ConsoleIntroState = {
        progress: initialState?.progress ?? 0,
        phase: initialState?.phase ?? 'gold',
        exiting: initialState?.exiting ?? false,
    };

    const livePalette: PaletteRig = {
        primary: [...PHASE_PALETTES[state.phase].primary],
        bright: [...PHASE_PALETTES[state.phase].bright],
        secondary: [...PHASE_PALETTES[state.phase].secondary],
        nebula: [...PHASE_PALETTES[state.phase].nebula],
    };

    // 1. Campo estelar 3D com profundidade (warp cinematográfico)
    const STAR_COUNT = 160;
    const stars: StarParticle[] = Array.from({ length: STAR_COUNT }, () => ({
        x: (rng() - 0.5) * 1800,
        y: (rng() - 0.5) * 1100,
        z: rng() * 1350 + 120,
        size: 0.8 + rng() * 1.9,
        warm: rng() > 0.3,
        twinklePhase: rng() * Math.PI * 2,
    }));

    // 2. Pódio arquitetural simétrico (4 pares espelhados em degrau, sem sobreposição)
    const podiumSteps: readonly PodiumStepSpec[] = [
        { step: 0, heightRatio: 1.0, widthRatio: 1.0, alphaFactor: 0.92, riseDelay: 0.34 },
        { step: 1, heightRatio: 0.74, widthRatio: 0.92, alphaFactor: 0.76, riseDelay: 0.25 },
        { step: 2, heightRatio: 0.52, widthRatio: 0.84, alphaFactor: 0.6, riseDelay: 0.16 },
        { step: 3, heightRatio: 0.34, widthRatio: 0.76, alphaFactor: 0.44, riseDelay: 0.08 },
    ];

    // 3. Esfera geodésica holográfica 3D de alta precisão (168 nós em Fibonacci Sphere)
    const NODE_COUNT = 168;
    const sphereNodes: SphereNode[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < NODE_COUNT; i += 1) {
        const y = 1 - (i / (NODE_COUNT - 1)) * 2;
        const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = goldenAngle * i;
        const tx = Math.cos(theta) * radiusAtY;
        const tz = Math.sin(theta) * radiusAtY;
        const scatterDist = 1.9 + rng() * 1.25;
        sphereNodes.push({
            tx,
            ty: y,
            tz,
            sx: tx * scatterDist + (rng() - 0.5) * 0.95,
            sy: y * scatterDist + (rng() - 0.5) * 0.85,
            sz: tz * scatterDist * 0.65,
            size: 0.62 + rng() * 0.54,
        });
    }

    // Pré-calcula malha geodésica 3D fina (triângulos menores e uniformes)
    const sphereEdges: Array<[number, number]> = [];
    for (let i = 0; i < NODE_COUNT; i += 1) {
        for (let j = i + 1; j < NODE_COUNT; j += 1) {
            const dx = sphereNodes[i].tx - sphereNodes[j].tx;
            const dy = sphereNodes[i].ty - sphereNodes[j].ty;
            const dz = sphereNodes[i].tz - sphereNodes[j].tz;
            if (dx * dx + dy * dy + dz * dz < 0.142) {
                sphereEdges.push([i, j]);
            }
        }
    }

    // Pulsos sutis contínuos percorrendo arestas reais da malha geodésica
    const ambientSignals: AmbientSignal[] = Array.from({ length: 12 }, () => ({
        edgeIdx: Math.floor(rng() * Math.max(1, sphereEdges.length)),
        offset: rng(),
        speed: 0.32 + rng() * 0.28,
        reverse: rng() > 0.5,
    }));

    const shockwaves: Shockwave[] = [];
    const arcBolts: ArcBolt[] = [];

    let width = 1280;
    let height = 720;
    let dpr = 1;
    let destroyed = false;
    let paused = false;
    let rafId: number | null = null;
    let startTime: number | null = null;
    let lastFrameTime: number | null = null;
    let flareBoost = 1;
    let completionBurstFired = false;
    let completedModules = 0;
    let initialWaveSpawned = false;

    const hasWindow = typeof window !== 'undefined';
    const hasDoc = typeof document !== 'undefined';
    const scheduleFrame = (cb: FrameRequestCallback): number | null =>
        hasWindow && typeof window.requestAnimationFrame === 'function'
            ? window.requestAnimationFrame(cb)
            : null;

    const resize = () => {
        const rect =
            typeof canvas.getBoundingClientRect === 'function'
                ? canvas.getBoundingClientRect()
                : { width: 1280, height: 720 };
        const winW = hasWindow ? window.innerWidth : 1280;
        const winH = hasWindow ? window.innerHeight : 720;
        width = Math.max(320, Math.round(rect.width || winW || 1280));
        height = Math.max(240, Math.round(rect.height || winH || 720));
        dpr = Math.min((hasWindow ? window.devicePixelRatio : 1) || 1, 2);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    if (hasWindow && typeof window.addEventListener === 'function') {
        window.addEventListener('resize', resize);
    }

    const MAX_SHOCKWAVES = 12;
    const MAX_ARC_BOLTS = 32;

    const spawnPulse = (color: RgbTuple, maxRadius: number, duration = 1050, lineWidth = 2.0) => {
        if (destroyed || paused) return;
        const now = lastFrameTime ?? (typeof performance !== 'undefined' ? performance.now() : 0);
        shockwaves.push({
            bornAt: now,
            duration,
            maxRadius: Math.max(80, maxRadius),
            color: [...color],
            lineWidth,
        });
        if (shockwaves.length > MAX_SHOCKWAVES) {
            shockwaves.splice(0, shockwaves.length - MAX_SHOCKWAVES);
        }
        if (sphereEdges.length > 0) {
            for (let k = 0; k < 8; k += 1) {
                const edge = sphereEdges[Math.floor(rng() * sphereEdges.length)];
                const reverse = rng() > 0.5;
                arcBolts.push({
                    fromIdx: reverse ? edge[1] : edge[0],
                    toIdx: reverse ? edge[0] : edge[1],
                    bornAt: now + k * 45,
                    duration: 640 + k * 55,
                });
            }
            if (arcBolts.length > MAX_ARC_BOLTS) {
                arcBolts.splice(0, arcBolts.length - MAX_ARC_BOLTS);
            }
        }
    };

    const projectedNodes = new Float32Array(NODE_COUNT * 4);

    // Desenha meridianos suaves da esfera holográfica (identidade Globo DevOS em 3D real)
    const drawGlobeMeridians = (
        cx: number,
        cy: number,
        sphereR: number,
        rotY: number,
        rotX: number,
        alpha: number
    ) => {
        if (alpha <= 0.02) return;
        const cosX = Math.cos(rotX);
        const sinX = Math.sin(rotX);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(livePalette.bright, 0.14 * alpha);
        ctx.lineWidth = 0.68;

        for (let m = 0; m < 4; m += 1) {
            const lon = rotY + (m * Math.PI) / 4;
            const cosLon = Math.cos(lon);
            const sinLon = Math.sin(lon);
            ctx.beginPath();
            for (let step = 0; step <= 36; step += 1) {
                const lat = (step / 36) * Math.PI * 2;
                const x0 = Math.cos(lat) * cosLon;
                const y0 = Math.sin(lat);
                const z0 = Math.cos(lat) * sinLon;

                const y1 = y0 * cosX - z0 * sinX;
                const z1 = y0 * sinX + z0 * cosX;
                const persp = 640 / Math.max(140, 640 + z1 * sphereR);
                const sx = cx + x0 * sphereR * persp;
                const sy = cy + y1 * sphereR * persp;
                if (step === 0) ctx.moveTo(sx, sy);
                else ctx.lineTo(sx, sy);
            }
            ctx.stroke();
        }

        const latitudes = [-0.45, 0, 0.45];
        for (const latSin of latitudes) {
            const rLat = Math.sqrt(Math.max(0.05, 1 - latSin * latSin));
            ctx.beginPath();
            for (let step = 0; step <= 40; step += 1) {
                const a = (step / 40) * Math.PI * 2 + rotY;
                const x0 = Math.cos(a) * rLat;
                const y0 = latSin;
                const z0 = Math.sin(a) * rLat;

                const y1 = y0 * cosX - z0 * sinX;
                const z1 = y0 * sinX + z0 * cosX;
                const persp = 640 / Math.max(140, 640 + z1 * sphereR);
                const sx = cx + x0 * sphereR * persp;
                const sy = cy + y1 * sphereR * persp;
                if (step === 0) ctx.moveTo(sx, sy);
                else ctx.lineTo(sx, sy);
            }
            ctx.stroke();
        }

        ctx.restore();
    };

    const renderFrame = (now: number) => {
        if (destroyed) return;

        try {
            if (startTime === null) {
                startTime = now;
                lastFrameTime = now;
            }
            if (!initialWaveSpawned) {
                initialWaveSpawned = true;
                shockwaves.push({
                    bornAt: now + 90,
                    duration: 1450,
                    maxRadius: Math.max(320, Math.min(width, height) * 0.52),
                    color: [...PHASE_PALETTES.gold.bright],
                    lineWidth: 2.4,
                });
            }

            const dt = Math.min(0.05, Math.max(0.001, (now - (lastFrameTime ?? now)) / 1000));
            lastFrameTime = now;
            const elapsed = Math.max(0, (now - startTime) / 1000);

            // 1. Interpolação rápida e fluida da paleta cromática conforme a fase ativa
            const target = PHASE_PALETTES[state.phase];
            const colorRate = Math.min(1, dt * 8.5);
            lerpRgb(livePalette.primary, target.primary, colorRate);
            lerpRgb(livePalette.bright, target.bright, colorRate);
            lerpRgb(livePalette.secondary, target.secondary, colorRate);
            lerpRgb(livePalette.nebula, target.nebula, colorRate);

            flareBoost = Math.max(0, flareBoost - dt * 1.05);

            // 2. Fundo obsidiana profundo
            ctx.fillStyle = BG_COLOR;
            ctx.fillRect(0, 0, width, height);

            const cx = width * 0.5;
            const cy = Math.max(155, Math.min(height * 0.32, height - 350));
            const baseRadius = Math.min(132, Math.max(76, Math.min(width, height) * 0.155));
            const exitScale = state.exiting ? 1.09 : 1;

            // 3. Nebulosa volumétrica central + atmosfera de palco
            const auraRadius = Math.max(120, Math.min(width, height) * 0.78);
            const auraAlpha = easeOutCubic(Math.min(1, elapsed / 0.85)) * (0.36 + flareBoost * 0.22);
            const aura = ctx.createRadialGradient(
                cx,
                cy,
                Math.max(4, baseRadius * 0.18),
                cx,
                cy,
                auraRadius
            );
            aura.addColorStop(0, rgba(livePalette.primary, auraAlpha));
            aura.addColorStop(0.32, rgba(livePalette.nebula, auraAlpha * 0.56));
            aura.addColorStop(0.68, rgba(livePalette.secondary, auraAlpha * 0.16));
            aura.addColorStop(1, 'rgba(11, 14, 17, 0)');
            ctx.fillStyle = aura;
            ctx.fillRect(0, 0, width, height);

            // 4. Grade de horizonte em perspectiva 3D na base
            const horizonY = height * 0.58;
            const gridAlpha = easeOutCubic((elapsed - 0.15) / 0.9) * 0.24;
            if (gridAlpha > 0.005) {
                ctx.save();
                const floorGrad = ctx.createLinearGradient(0, horizonY, 0, height);
                floorGrad.addColorStop(0, rgba(livePalette.primary, 0));
                floorGrad.addColorStop(0.35, rgba(livePalette.primary, gridAlpha * 0.6));
                floorGrad.addColorStop(1, rgba(livePalette.primary, gridAlpha));

                ctx.strokeStyle = floorGrad;
                ctx.lineWidth = 0.9;

                const rayCount = 16;
                for (let i = -rayCount / 2; i <= rayCount / 2; i += 1) {
                    const spread = (i / (rayCount / 2)) * width * 0.95;
                    ctx.beginPath();
                    ctx.moveTo(cx + spread * 0.14, horizonY);
                    ctx.lineTo(cx + spread * 1.48, height + 20);
                    ctx.stroke();
                }

                const flow = reducedMotion ? 0 : (elapsed * 0.34) % 1;
                for (let row = 0; row < 8; row += 1) {
                    const t = (row + flow) / 8;
                    const y = horizonY + t * t * (height - horizonY);
                    ctx.strokeStyle = rgba(livePalette.primary, gridAlpha * t * 0.85);
                    ctx.beginPath();
                    ctx.moveTo(0, y);
                    ctx.lineTo(width, y);
                    ctx.stroke();
                }
                ctx.restore();
            }

            // 5. Pódio arquitetural 3D espelhado (4 monolitos simétricos em perspectiva + reflexo no piso)
            const podiumBaseAlpha = easeOutCubic((elapsed - 0.06) / 0.9);
            if (podiumBaseAlpha > 0.01) {
                // Reflexo sutil no piso sob o globo levitando (ancora o centro do pódio)
                const stageHaloY = horizonY + 94;
                const stageRx = Math.max(110, baseRadius * 1.55);
                const stageRy = Math.max(20, baseRadius * 0.23);
                ctx.save();
                ctx.translate(cx, stageHaloY);
                ctx.scale(1, stageRy / stageRx);
                const stageGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, stageRx);
                stageGlow.addColorStop(0, rgba(livePalette.bright, 0.16 * podiumBaseAlpha));
                stageGlow.addColorStop(0.42, rgba(livePalette.primary, 0.11 * podiumBaseAlpha));
                stageGlow.addColorStop(1, rgba(livePalette.primary, 0));
                ctx.fillStyle = stageGlow;
                ctx.beginPath();
                ctx.arc(0, 0, stageRx, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();

                const baseColWidth = Math.max(24, Math.min(36, width * 0.024));
                const colGap = Math.max(18, Math.min(30, width * 0.02));
                const innerOffset = Math.max(208, Math.min(280, width * 0.198)) * exitScale;
                const maxColHeight = Math.min(204, Math.max(118, height * 0.262));

                for (let side = -1; side <= 1; side += 2) {
                    let cursorOffset = innerOffset;

                    for (const spec of podiumSteps) {
                        const w = baseColWidth * spec.widthRatio;
                        const centerOffset = cursorOffset + w * 0.5;
                        cursorOffset += w + colGap;

                        const riseT = reducedMotion
                            ? 1
                            : easeOutExpo(Math.max(0, (elapsed - spec.riseDelay) / 1.05));
                        if (riseT <= 0.01) continue;

                        const sx = cx + side * centerOffset;
                        const h = maxColHeight * spec.heightRatio * riseT;
                        const baseY = horizonY + 84 + spec.step * 7;
                        const topY = baseY - h;
                        const colAlpha = spec.alphaFactor * podiumBaseAlpha;

                        const innerX = side < 0 ? sx + w * 0.5 : sx - w * 0.5;
                        const outerX = side < 0 ? sx - w * 0.5 : sx + w * 0.5;

                        // Profundidade 3D real apontando para o ponto de fuga central (cx, horizonY)
                        const sideDepth = w * 0.36;
                        const distToCenter = Math.max(80, Math.abs(innerX - cx));
                        const perspT = Math.min(0.14, sideDepth / distToCenter);
                        const backInnerX = innerX - side * sideDepth;
                        const backOuterX = lerp(outerX, cx, perspT);
                        const backTopY = lerp(topY, horizonY, perspT);
                        const backBaseY = lerp(baseY, horizonY, perspT);

                        // Reflexo suave no piso espelhado logo abaixo da base do monolito
                        const reflH = Math.min(58, h * 0.32);
                        const reflGrad = ctx.createLinearGradient(sx, baseY, sx, baseY + reflH);
                        reflGrad.addColorStop(0, rgba(livePalette.primary, 0.14 * colAlpha));
                        reflGrad.addColorStop(0.5, rgba(livePalette.primary, 0.04 * colAlpha));
                        reflGrad.addColorStop(1, rgba(livePalette.primary, 0));
                        ctx.fillStyle = reflGrad;
                        ctx.fillRect(Math.min(innerX, outerX), baseY, w, reflH);

                        // Face lateral interna em perspectiva 3D (recebe luz direta do globo)
                        const sideGrad = ctx.createLinearGradient(innerX, topY, backInnerX, baseY);
                        sideGrad.addColorStop(0, rgba(livePalette.bright, 0.28 * colAlpha));
                        sideGrad.addColorStop(0.28, rgba(livePalette.primary, 0.22 * colAlpha));
                        sideGrad.addColorStop(0.76, `rgba(18, 25, 34, ${(0.52 * colAlpha).toFixed(3)})`);
                        sideGrad.addColorStop(1, 'rgba(11, 14, 17, 0)');
                        ctx.fillStyle = sideGrad;
                        ctx.beginPath();
                        ctx.moveTo(innerX, topY);
                        ctx.lineTo(backInnerX, backTopY);
                        ctx.lineTo(backInnerX, backBaseY);
                        ctx.lineTo(innerX, baseY);
                        ctx.closePath();
                        ctx.fill();

                        // Topo em perspectiva para colunas abaixo da linha do horizonte
                        if (topY > horizonY) {
                            const capGrad = ctx.createLinearGradient(innerX, topY, outerX, backTopY);
                            capGrad.addColorStop(0, rgba(livePalette.bright, 0.28 * colAlpha));
                            capGrad.addColorStop(1, rgba(livePalette.primary, 0.08 * colAlpha));
                            ctx.fillStyle = capGrad;
                            ctx.beginPath();
                            ctx.moveTo(innerX, topY);
                            ctx.lineTo(outerX, topY);
                            ctx.lineTo(backOuterX, backTopY);
                            ctx.lineTo(backInnerX, backTopY);
                            ctx.closePath();
                            ctx.fill();
                        }

                        // Face frontal em vidro obsidiana fumê com iluminação direcional vinda do globo
                        const frontLeftX = Math.min(innerX, outerX);
                        const bodyGrad = ctx.createLinearGradient(innerX, topY, outerX, baseY);
                        bodyGrad.addColorStop(0, rgba(livePalette.primary, 0.2 * colAlpha));
                        bodyGrad.addColorStop(0.25, `rgba(20, 26, 35, ${(0.72 * colAlpha).toFixed(3)})`);
                        bodyGrad.addColorStop(0.72, `rgba(13, 17, 23, ${(0.52 * colAlpha).toFixed(3)})`);
                        bodyGrad.addColorStop(1, 'rgba(11, 14, 17, 0.06)');
                        ctx.fillStyle = bodyGrad;
                        ctx.fillRect(frontLeftX, topY, w, h);

                        // Brilho sutil na quina interna frontal (mais próxima da luz do globo)
                        const innerRimGrad = ctx.createLinearGradient(innerX, topY, innerX, baseY);
                        innerRimGrad.addColorStop(
                            0,
                            rgba(livePalette.bright, (0.86 + flareBoost * 0.14) * colAlpha)
                        );
                        innerRimGrad.addColorStop(0.45, rgba(livePalette.primary, 0.36 * colAlpha));
                        innerRimGrad.addColorStop(0.92, rgba(livePalette.primary, 0.08 * colAlpha));
                        innerRimGrad.addColorStop(1, rgba(livePalette.primary, 0));

                        ctx.strokeStyle = innerRimGrad;
                        ctx.lineWidth = 1.5;
                        ctx.beginPath();
                        ctx.moveTo(innerX, topY);
                        ctx.lineTo(innerX, baseY);
                        ctx.stroke();

                        // Aresta interna traseira recuada em perspectiva
                        const backRimGrad = ctx.createLinearGradient(backInnerX, backTopY, backInnerX, backBaseY);
                        backRimGrad.addColorStop(0, rgba(livePalette.primary, 0.32 * colAlpha));
                        backRimGrad.addColorStop(0.75, rgba(livePalette.primary, 0.08 * colAlpha));
                        backRimGrad.addColorStop(1, rgba(livePalette.primary, 0));
                        ctx.strokeStyle = backRimGrad;
                        ctx.lineWidth = 0.85;
                        ctx.beginPath();
                        ctx.moveTo(backInnerX, backTopY);
                        ctx.lineTo(backInnerX, backBaseY);
                        ctx.stroke();

                        // Aresta externa bem sutil (lado sombreado oposto ao globo)
                        const outerRimGrad = ctx.createLinearGradient(outerX, topY, outerX, baseY);
                        outerRimGrad.addColorStop(0, rgba(livePalette.primary, 0.16 * colAlpha));
                        outerRimGrad.addColorStop(0.65, rgba(livePalette.primary, 0.05 * colAlpha));
                        outerRimGrad.addColorStop(1, rgba(livePalette.primary, 0));
                        ctx.strokeStyle = outerRimGrad;
                        ctx.lineWidth = 0.8;
                        ctx.beginPath();
                        ctx.moveTo(outerX, topY);
                        ctx.lineTo(outerX, baseY);
                        ctx.stroke();

                        // Chanfro superior iluminado com gradiente direcional (mais brilhante junto ao globo)
                        const topEdgeGrad = ctx.createLinearGradient(innerX, topY, outerX, topY);
                        topEdgeGrad.addColorStop(0, rgba(livePalette.bright, 0.78 * colAlpha));
                        topEdgeGrad.addColorStop(0.55, rgba(livePalette.primary, 0.42 * colAlpha));
                        topEdgeGrad.addColorStop(1, rgba(livePalette.primary, 0.14 * colAlpha));
                        ctx.strokeStyle = topEdgeGrad;
                        ctx.lineWidth = 1.6;
                        ctx.beginPath();
                        ctx.moveTo(innerX, topY);
                        ctx.lineTo(outerX, topY);
                        ctx.stroke();

                        // Aresta superior recuada conectando a quina frontal à traseira
                        ctx.strokeStyle = rgba(livePalette.bright, 0.42 * colAlpha);
                        ctx.lineWidth = 1.0;
                        ctx.beginPath();
                        ctx.moveTo(innerX, topY);
                        ctx.lineTo(backInnerX, backTopY);
                        ctx.stroke();

                        // Linha de contato sutil ancorando o monolito na grade do piso
                        const baseLineGrad = ctx.createLinearGradient(innerX, baseY, outerX, baseY);
                        baseLineGrad.addColorStop(0, rgba(livePalette.bright, 0.22 * colAlpha));
                        baseLineGrad.addColorStop(1, rgba(livePalette.primary, 0.04 * colAlpha));
                        ctx.strokeStyle = baseLineGrad;
                        ctx.lineWidth = 0.9;
                        ctx.beginPath();
                        ctx.moveTo(innerX, baseY);
                        ctx.lineTo(outerX, baseY);
                        ctx.stroke();
                    }
                }
            }

            // 6. Campo Estelar / Poeira Cósmica 3D em Warp Suave (atenuado na faixa central de texto e card)
            const warpSpeed = reducedMotion
                ? 0
                : state.exiting
                    ? 1250
                    : state.phase === 'complete'
                        ? 260
                        : 155 + (state.progress / 100) * 160;

            const safeHalfW = Math.min(350, width * 0.31);
            const safeTopY = cy + baseRadius * 0.92;
            const safeBottomY = height * 0.94;

            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (const s of stars) {
                s.z -= warpSpeed * dt;
                if (s.z < 50) {
                    s.z = 1420;
                    s.x = (rng() - 0.5) * 1800;
                    s.y = (rng() - 0.5) * 1100;
                }

                const prevZ = s.z + warpSpeed * dt * 2.3;
                const persp = 440 / Math.max(50, s.z);
                const prevPersp = 440 / Math.max(50, prevZ);

                const x2d = cx + s.x * persp;
                const y2d = cy + s.y * persp;
                if (x2d < -24 || x2d > width + 24 || y2d < -24 || y2d > height + 24) continue;

                const px2d = cx + s.x * prevPersp;
                const py2d = cy + s.y * prevPersp;

                // Atenuação suave sobre a área de leitura central (DEVOS + subtítulo + card de progresso)
                const dxSafe = Math.max(0, Math.abs(x2d - cx) - safeHalfW);
                const dySafe =
                    y2d < safeTopY ? safeTopY - y2d : y2d > safeBottomY ? y2d - safeBottomY : 0;
                const safeDist = Math.hypot(dxSafe, dySafe);
                const safeAtten = 0.12 + 0.88 * Math.min(1, safeDist / 96);

                const twinkle = 0.65 + 0.35 * Math.sin(elapsed * 2.8 + s.twinklePhase);
                const depthAlpha = Math.min(1, (1420 - s.z) / 880) * 0.72 * twinkle * safeAtten;
                if (depthAlpha < 0.015) continue;

                const starTone = s.warm ? livePalette.bright : livePalette.secondary;
                const starRadius = Math.min(2.2, Math.max(0.65, s.size * persp * 0.82));

                if (warpSpeed > 90) {
                    ctx.strokeStyle = rgba(starTone, depthAlpha * 0.56);
                    ctx.lineWidth = Math.max(0.6, starRadius * 0.85);
                    ctx.beginPath();
                    ctx.moveTo(px2d, py2d);
                    ctx.lineTo(x2d, y2d);
                    ctx.stroke();
                }

                ctx.fillStyle = rgba(starTone, depthAlpha);
                ctx.beginPath();
                ctx.arc(x2d, y2d, starRadius, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();

            // 7. Núcleo Geodésico Holográfico 3D (original preservado, sem arcos externos nem ondas)
            const assemblyT = reducedMotion ? 1 : easeOutExpo(Math.max(0, (elapsed - 0.04) / 1.25));
            const scatter = 1 - assemblyT;
            const sphereR = baseRadius * exitScale;

            const jitter =
                state.phase === 'error' && !reducedMotion ? Math.sin(elapsed * 44) * 3.0 : 0;

            const rotY = reducedMotion ? 0.55 : elapsed * (state.phase === 'complete' ? 0.45 : 0.68);
            const rotX = 0.28 + (reducedMotion ? 0 : Math.sin(elapsed * 0.48) * 0.14);
            const cosY = Math.cos(rotY);
            const sinY = Math.sin(rotY);
            const cosX = Math.cos(rotX);
            const sinX = Math.sin(rotX);

            // Meridianos e paralelos do Globo 3D
            drawGlobeMeridians(cx + jitter, cy, sphereR, rotY, rotX, Math.max(0, (assemblyT - 0.2) / 0.8));

            // Projeta todos os 168 nós 3D com proteção contra divisão negativa
            for (let i = 0; i < NODE_COUNT; i += 1) {
                const n = sphereNodes[i];
                const lx = lerp(n.tx, n.sx, scatter);
                const ly = lerp(n.ty, n.sy, scatter);
                const lz = lerp(n.tz, n.sz, scatter);

                const x1 = lx * cosY - lz * sinY;
                const z1 = lx * sinY + lz * cosY;
                const y2 = ly * cosX - z1 * sinX;
                const z2 = ly * sinX + z1 * cosX;

                const denom = Math.max(140, 640 + z2 * sphereR);
                const persp = 640 / denom;
                projectedNodes[i * 4] = cx + jitter + x1 * sphereR * persp;
                projectedNodes[i * 4 + 1] = cy + y2 * sphereR * persp;
                projectedNodes[i * 4 + 2] = persp;
                projectedNodes[i * 4 + 3] = z2;
            }

            ctx.save();
            ctx.globalCompositeOperation = 'lighter';

            // Brilho volumétrico do núcleo esférico (sincronizado com jitter de erro)
            const coreGlowR = Math.max(20, sphereR * 1.32);
            const coreGlow = ctx.createRadialGradient(cx + jitter, cy, 4, cx + jitter, cy, coreGlowR);
            coreGlow.addColorStop(0, rgba(livePalette.bright, 0.42 * assemblyT));
            coreGlow.addColorStop(0.45, rgba(livePalette.primary, 0.22 * assemblyT));
            coreGlow.addColorStop(0.82, rgba(livePalette.secondary, 0.08 * assemblyT));
            coreGlow.addColorStop(1, rgba(livePalette.primary, 0));
            ctx.fillStyle = coreGlow;
            ctx.beginPath();
            ctx.arc(cx + jitter, cy, coreGlowR, 0, Math.PI * 2);
            ctx.fill();

            // Malha geodésica triangulada 3D de alta precisão com profundidade contínua
            const meshAlpha = Math.max(0, (assemblyT - 0.16) / 0.84);
            if (meshAlpha > 0.02) {
                ctx.lineWidth = 0.62;
                for (const [a, b] of sphereEdges) {
                    const avgZ = (projectedNodes[a * 4 + 3] + projectedNodes[b * 4 + 3]) * 0.5;
                    const depthT = Math.min(1, Math.max(0, (1 - avgZ) * 0.5));
                    const depthOpacity = 0.06 + depthT * depthT * 0.36;
                    ctx.strokeStyle = rgba(livePalette.primary, depthOpacity * meshAlpha);
                    ctx.beginPath();
                    ctx.moveTo(projectedNodes[a * 4], projectedNodes[a * 4 + 1]);
                    ctx.lineTo(projectedNodes[b * 4], projectedNodes[b * 4 + 1]);
                    ctx.stroke();
                }

                // Pulsos sutis contínuos deslizando pelas arestas da malha frontal
                if (!reducedMotion && meshAlpha > 0.35 && sphereEdges.length > 0) {
                    for (const sig of ambientSignals) {
                        const edge = sphereEdges[sig.edgeIdx % sphereEdges.length];
                        const fromIdx = sig.reverse ? edge[1] : edge[0];
                        const toIdx = sig.reverse ? edge[0] : edge[1];
                        const avgZ = (projectedNodes[fromIdx * 4 + 3] + projectedNodes[toIdx * 4 + 3]) * 0.5;
                        if (avgZ > 0.25) continue;

                        const depthVis = Math.min(1, Math.max(0, (0.25 - avgZ) / 1.15));
                        const cycle = (elapsed * sig.speed + sig.offset) % 1;
                        const envelope = Math.sin(cycle * Math.PI);
                        const alpha = envelope * depthVis * meshAlpha;
                        if (alpha < 0.04) continue;

                        const ax = projectedNodes[fromIdx * 4];
                        const ay = projectedNodes[fromIdx * 4 + 1];
                        const bx = projectedNodes[toIdx * 4];
                        const by = projectedNodes[toIdx * 4 + 1];

                        const headT = cycle;
                        const tailT = Math.max(0, headT - 0.32);
                        const hx = lerp(ax, bx, headT);
                        const hy = lerp(ay, by, headT);
                        const tx = lerp(ax, bx, tailT);
                        const ty = lerp(ay, by, tailT);

                        if (Math.hypot(hx - tx, hy - ty) >= 0.5) {
                            const sigGrad = ctx.createLinearGradient(tx, ty, hx, hy);
                            sigGrad.addColorStop(0, rgba(livePalette.primary, 0));
                            sigGrad.addColorStop(1, rgba(livePalette.bright, 0.54 * alpha));
                            ctx.strokeStyle = sigGrad;
                            ctx.lineWidth = 0.95;
                            ctx.beginPath();
                            ctx.moveTo(tx, ty);
                            ctx.lineTo(hx, hy);
                            ctx.stroke();
                        }

                        ctx.fillStyle = rgba(livePalette.bright, 0.72 * alpha);
                        ctx.beginPath();
                        ctx.arc(hx, hy, 1.25, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }

            // Ondas sutis de conexão disparadas ao longo das arestas ao concluir cada módulo
            for (let i = arcBolts.length - 1; i >= 0; i -= 1) {
                const bolt = arcBolts[i];
                const age = (now - bolt.bornAt) / bolt.duration;
                if (age >= 1) {
                    arcBolts.splice(i, 1);
                    continue;
                }
                if (age < 0) continue;

                const avgZ =
                    (projectedNodes[bolt.fromIdx * 4 + 3] + projectedNodes[bolt.toIdx * 4 + 3]) * 0.5;
                const depthVis = Math.min(1, Math.max(0.2, (1 - avgZ) * 0.6));
                const envelope = Math.sin(age * Math.PI);
                const alpha = envelope * depthVis * 0.68;

                const ax = projectedNodes[bolt.fromIdx * 4];
                const ay = projectedNodes[bolt.fromIdx * 4 + 1];
                const bx = projectedNodes[bolt.toIdx * 4];
                const by = projectedNodes[bolt.toIdx * 4 + 1];

                const headT = easeOutCubic(age);
                const tailT = Math.max(0, headT - 0.45);
                const hx = lerp(ax, bx, headT);
                const hy = lerp(ay, by, headT);
                const tx = lerp(ax, bx, tailT);
                const ty = lerp(ay, by, tailT);

                if (Math.hypot(hx - tx, hy - ty) >= 0.5) {
                    const boltGrad = ctx.createLinearGradient(tx, ty, hx, hy);
                    boltGrad.addColorStop(0, rgba(livePalette.primary, 0));
                    boltGrad.addColorStop(1, rgba(livePalette.bright, alpha));
                    ctx.strokeStyle = boltGrad;
                    ctx.lineWidth = 1.1;
                    ctx.beginPath();
                    ctx.moveTo(tx, ty);
                    ctx.lineTo(hx, hy);
                    ctx.stroke();
                }

                ctx.fillStyle = rgba(livePalette.bright, Math.min(0.85, alpha * 1.15));
                ctx.beginPath();
                ctx.arc(hx, hy, 1.45, 0, Math.PI * 2);
                ctx.fill();
            }

            // Micro-nós luminosos delicados da esfera geodésica (profundidade contínua)
            const nodeAppear = Math.min(1, elapsed * 1.6 + 0.15);
            for (let i = 0; i < NODE_COUNT; i += 1) {
                const sx = projectedNodes[i * 4];
                const sy = projectedNodes[i * 4 + 1];
                const persp = projectedNodes[i * 4 + 2];
                const z = projectedNodes[i * 4 + 3];
                const depthT = Math.min(1, Math.max(0, (1 - z) * 0.5));
                const alpha = (0.12 + depthT * depthT * 0.72) * nodeAppear;
                const r = Math.max(0.48, sphereNodes[i].size * persp * (0.52 + depthT * 0.52));
                const tone = i % 7 === 0 ? livePalette.secondary : livePalette.bright;

                ctx.fillStyle = rgba(tone, alpha);
                ctx.beginPath();
                ctx.arc(sx, sy, r, 0, Math.PI * 2);
                ctx.fill();
            }

            // Núcleo luminoso central (esfera de luz interna sem o losango)
            const coreScaleR = sphereR * 0.25 * assemblyT;
            if (coreScaleR > 2) {
                const pulse = reducedMotion ? 1 : 1 + Math.sin(elapsed * 3.4) * 0.08;
                const dr = Math.max(2, coreScaleR * pulse);
                ctx.save();
                ctx.translate(cx + jitter, cy);

                const whiteCoreR = Math.max(4, dr * 1.45);
                const whiteCore = ctx.createRadialGradient(0, 0, 0, 0, 0, whiteCoreR);
                whiteCore.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
                whiteCore.addColorStop(0.35, rgba(livePalette.bright, 0.65));
                whiteCore.addColorStop(1, rgba(livePalette.primary, 0));
                ctx.fillStyle = whiteCore;
                ctx.beginPath();
                ctx.arc(0, 0, whiteCoreR, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            // 8. Ondas de Choque Radiais (Ignição, Módulos e Supernova 100%)
            for (let i = shockwaves.length - 1; i >= 0; i -= 1) {
                const wave = shockwaves[i];
                if (now < wave.bornAt) continue;
                const t = (now - wave.bornAt) / wave.duration;
                if (t >= 1) {
                    shockwaves.splice(i, 1);
                    continue;
                }
                const eased = easeOutCubic(t);
                const r = Math.max(4, sphereR * 0.45 + eased * wave.maxRadius);
                const alpha = (1 - t) * (1 - t) * 0.85;
                ctx.strokeStyle = rgba(wave.color, alpha);
                ctx.lineWidth = Math.max(0.9, wave.lineWidth * (1 - t * 0.5));
                ctx.beginPath();
                ctx.arc(cx, cy, r, 0, Math.PI * 2);
                ctx.stroke();
            }

            // 9. Lens Flare Anamórfico Horizontal
            const flareStrength = Math.max(0.34, flareBoost);
            const flareWidth = width * (0.52 + flareBoost * 0.48);
            const flareGrad = ctx.createLinearGradient(
                cx - flareWidth * 0.5,
                cy,
                cx + flareWidth * 0.5,
                cy
            );
            flareGrad.addColorStop(0, rgba(livePalette.primary, 0));
            flareGrad.addColorStop(0.3, rgba(livePalette.primary, 0.25 * flareStrength));
            flareGrad.addColorStop(0.46, rgba(livePalette.bright, 0.72 * flareStrength));
            flareGrad.addColorStop(0.5, `rgba(255, 255, 255, ${(0.95 * flareStrength).toFixed(3)})`);
            flareGrad.addColorStop(0.54, rgba(livePalette.bright, 0.72 * flareStrength));
            flareGrad.addColorStop(0.7, rgba(livePalette.secondary, 0.25 * flareStrength));
            flareGrad.addColorStop(1, rgba(livePalette.primary, 0));

            ctx.fillStyle = flareGrad;
            ctx.fillRect(cx - flareWidth * 0.5, cy - 1.4, flareWidth, 2.8);

            const flareBloom = ctx.createLinearGradient(
                cx - flareWidth * 0.4,
                cy,
                cx + flareWidth * 0.4,
                cy
            );
            flareBloom.addColorStop(0, rgba(livePalette.primary, 0));
            flareBloom.addColorStop(0.5, rgba(livePalette.bright, 0.3 * flareStrength));
            flareBloom.addColorStop(1, rgba(livePalette.primary, 0));
            ctx.fillStyle = flareBloom;
            ctx.fillRect(cx - flareWidth * 0.4, cy - 12, flareWidth * 0.8, 24);

            ctx.restore();
        } finally {
            if (!destroyed && !paused && !reducedMotion) {
                rafId = scheduleFrame(renderFrame);
            }
        }
    };

    const handleVisibilityChange = () => {
        if (!hasDoc || destroyed || reducedMotion) return;
        if (document.hidden) {
            paused = true;
            if (rafId !== null && hasWindow && typeof window.cancelAnimationFrame === 'function') {
                window.cancelAnimationFrame(rafId);
                rafId = null;
            }
        } else if (paused) {
            paused = false;
            lastFrameTime = null;
            rafId = scheduleFrame(renderFrame);
        }
    };

    if (hasDoc && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    if (reducedMotion) {
        const now = typeof performance !== 'undefined' ? performance.now() : 0;
        startTime = now - 2000;
        lastFrameTime = now;
        renderFrame(now);
    } else {
        rafId = scheduleFrame(renderFrame);
    }

    return {
        update(next) {
            if (destroyed) return;
            const prevPhase = state.phase;
            if (typeof next.progress === 'number' && Number.isFinite(next.progress)) {
                state.progress = Math.min(100, Math.max(0, next.progress));
                const thresholds = [18, 36, 54, 72, 88, 100];
                const nextCompleted = thresholds.filter((t) => state.progress >= t).length;
                if (nextCompleted > completedModules) {
                    completedModules = nextCompleted;
                    flareBoost = Math.max(flareBoost, 0.68);
                    spawnPulse(livePalette.bright, 300, 920, 1.9);
                }
            }

            if (
                next.phase &&
                next.phase !== prevPhase &&
                Object.prototype.hasOwnProperty.call(PHASE_PALETTES, next.phase)
            ) {
                state.phase = next.phase;
                const nextPalette = PHASE_PALETTES[next.phase];
                lerpRgb(livePalette.primary, nextPalette.primary, 0.45);
                lerpRgb(livePalette.bright, nextPalette.bright, 0.45);
                lerpRgb(livePalette.secondary, nextPalette.secondary, 0.45);
                lerpRgb(livePalette.nebula, nextPalette.nebula, 0.45);

                if (next.phase === 'ssi') {
                    flareBoost = 0.94;
                    spawnPulse(PHASE_PALETTES.ssi.bright, 440, 1200, 2.4);
                } else if (next.phase === 'complete' && !completionBurstFired) {
                    completionBurstFired = true;
                    flareBoost = 1;
                    spawnPulse(PHASE_PALETTES.complete.bright, Math.max(width, height) * 0.65, 1350, 2.8);
                    spawnPulse(PHASE_PALETTES.complete.secondary, Math.max(width, height) * 0.45, 1000, 1.8);
                } else if (next.phase === 'error') {
                    flareBoost = 0.85;
                    spawnPulse(PHASE_PALETTES.error.bright, 340, 950, 2.4);
                }
            }

            if (typeof next.exiting === 'boolean') {
                state.exiting = next.exiting;
                if (next.exiting) {
                    flareBoost = 0.95;
                }
            }

            if (reducedMotion) {
                renderFrame(typeof performance !== 'undefined' ? performance.now() : 0);
            }
        },

        triggerModulePulse(moduleIndex) {
            if (destroyed) return;
            completedModules = Math.max(completedModules, moduleIndex + 1);
            flareBoost = Math.max(flareBoost, 0.68);
            spawnPulse(livePalette.bright, 300, 920, 1.9);
        },

        triggerRebootFlare() {
            if (destroyed) return;
            flareBoost = 0.98;
            spawnPulse(PHASE_PALETTES.gold.bright, 400, 1080, 2.2);
        },

        destroy() {
            destroyed = true;
            paused = true;
            if (rafId !== null && hasWindow && typeof window.cancelAnimationFrame === 'function') {
                window.cancelAnimationFrame(rafId);
                rafId = null;
            }
            if (hasWindow && typeof window.removeEventListener === 'function') {
                window.removeEventListener('resize', resize);
            }
            if (hasDoc && typeof document.removeEventListener === 'function') {
                document.removeEventListener('visibilitychange', handleVisibilityChange);
            }
        },
    };
}
