/**
 * Backgrounds for the share pictures (verse images and kandil cards), drawn procedurally so nothing has to be
 * licensed: a night sky with a mosque skyline, the same skyline at dawn, and a gilded eight-pointed star lattice.
 * A backdrop is a list of plain shapes, so the same drawing becomes SVG markup (react-native-svg on phones, the
 * kandil card on the web) or is painted straight onto the web verse image's canvas.
 */
import { DARK_COLORS, LIGHT_COLORS } from '@/theme';

export type ShareBackdropId = 'plain' | 'night' | 'dawn' | 'pattern';

/** In the order the pickers show them */
export const SHARE_BACKDROPS: ShareBackdropId[] = ['plain', 'night', 'dawn', 'pattern'];

export interface GradientStop {
    offset: number;
    color: string;
    opacity?: number;
}

export type BackdropPaint =
    | string
    | { kind: 'linear'; x1: number; y1: number; x2: number; y2: number; stops: GradientStop[] }
    | { kind: 'radial'; cx: number; cy: number; r: number; stops: GradientStop[] };

export interface BackdropShape {
    /** SVG path data, absolute commands only */
    d: string;
    fill?: BackdropPaint;
    stroke?: string;
    strokeWidth?: number;
    roundCaps?: boolean;
    opacity?: number;
    /** Scales then moves the path, so drawings made in their own box can be placed anywhere */
    transform?: { x: number; y: number; scale: number };
}

export interface Backdrop {
    width: number;
    height: number;
    shapes: BackdropShape[];
    /** Text should end above this line: the mosque's domes start here (the full height when there is no skyline) */
    textBottom: number;
    /** Plain keeps the app's paper/binding page; the others are dark, so the text on them is light */
    isDark: boolean;
}

/** A 9:16 story (or anything as tall): laid out with room for the story app's own bars at the top and bottom */
export const isTallFormat = (width: number, height: number) => height / width >= 1.5;

const round = (n: number) => Math.round(n * 10) / 10;

export const rectPath = (x: number, y: number, w: number, h: number) =>
    `M${round(x)} ${round(y)} H${round(x + w)} V${round(y + h)} H${round(x)} Z`;

export const circlePath = (cx: number, cy: number, r: number) =>
    `M${round(cx - r)} ${round(cy)} A${round(r)} ${round(r)} 0 1 0 ${round(cx + r)} ${round(cy)} A${round(r)} ${round(r)} 0 1 0 ${round(cx - r)} ${round(cy)} Z`;

/** Upper half of an ellipse standing on y: a dome */
const domePath = (cx: number, y: number, rx: number, ry: number) =>
    `M${cx - rx} ${y} A${rx} ${ry} 0 0 1 ${cx + rx} ${y} Z`;

/** The eight-pointed star of the mushaf margins: a square and the same square turned 45° */
export const starPath = (cx: number, cy: number, r: number) => {
    const a = r * 0.72;
    const square = rectPath(cx - a, cy - a, a * 2, a * 2);
    const turned = `M${round(cx)} ${round(cy - r)} L${round(cx + r)} ${round(cy)} L${round(cx)} ${round(cy + r)} L${round(cx - r)} ${round(cy)} Z`;
    return `${square} ${turned}`;
};

/** Small deterministic random numbers, so the preview and the shared picture have the same stars */
const seeded = (seed: number) => {
    // Park-Miller: plenty for scattering stars, and no bitwise tricks
    let state = (seed * 7919) % 2147483647 || 1;
    // Small seeds start with tiny numbers: skip past them
    for (let i = 0; i < 12; i++) state = (state * 16807) % 2147483647;
    return () => {
        state = (state * 16807) % 2147483647;
        return (state - 1) / 2147483646;
    };
};

/** Hex color moved toward another by amount (0-1) */
export const mix = (hex: string, other: string, amount: number) => {
    const parse = (h: string) => [1, 3, 5].map(i => Number.parseInt(h.slice(i, i + 2), 16));
    const a = parse(hex);
    const b = parse(other);
    return `#${a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, '0')).join('')}`;
};

// The colors come from the app's dark theme: binding green-black, ink green and gilding
const INK = LIGHT_COLORS.primary;
const BINDING = DARK_COLORS.background;
const DEEP = DARK_COLORS.featured;
const GOLD = DARK_COLORS.accent;
const GOLD_DEEP = LIGHT_COLORS.accent;
const NIGHT = mix(BINDING, '#000000', 0.45);
const STAR = DARK_COLORS.text;

/**
 * A mosque in the Ottoman style - a great dome on its drum, two half domes, small domes and four pencil minarets -
 * drawn in a 1000 × 400 box standing on y = 400.
 */
const mosqueShapes = (fill: string, light: string): BackdropShape[] => {
    const parts: string[] = [];
    const minaret = (x: number, w: number, top: number, balconies: number[]) => {
        parts.push(rectPath(x - w / 2, top, w, 400 - top));
        balconies.forEach(y => parts.push(rectPath(x - w / 2 - 6, y, w + 12, 7)));
        const tip = top - w * 3.6;
        parts.push(`M${x - w / 2 - 2} ${top} L${x} ${tip} L${x + w / 2 + 2} ${top} Z`);
        parts.push(rectPath(x - 1.2, tip - 16, 2.4, 16));
    };
    minaret(70, 22, 112, [182, 262]);
    minaret(930, 22, 112, [182, 262]);
    minaret(188, 17, 205, [258]);
    minaret(812, 17, 205, [258]);
    // The prayer hall and the courtyard wall
    parts.push(rectPath(160, 310, 680, 90));
    parts.push(rectPath(0, 372, 1000, 28));
    // Small domes at the corners
    [240, 760].forEach(x => parts.push(domePath(x, 310, 46, 40)));
    // Half domes and the great dome on its drum, with turrets at the drum's corners
    [345, 655].forEach(x => {
        parts.push(rectPath(x - 78, 288, 156, 24));
        parts.push(domePath(x, 290, 76, 62));
    });
    parts.push(rectPath(388, 238, 224, 74));
    parts.push(domePath(500, 240, 116, 106));
    [382, 618].forEach(x => {
        parts.push(rectPath(x - 7, 212, 14, 30));
        parts.push(`M${x - 9} 212 L${x} 192 L${x + 9} 212 Z`);
    });
    parts.push(rectPath(498, 100, 4, 36));
    parts.push(circlePath(500, 118, 5));

    // Lamplit arched windows along the hall and the drum
    const windows: string[] = [];
    const arch = (x: number, top: number, bottom: number, w: number) =>
        windows.push(`M${x - w / 2} ${bottom} L${x - w / 2} ${top + w / 2} A${w / 2} ${w / 2} 0 0 1 ${x + w / 2} ${top + w / 2} L${x + w / 2} ${bottom} Z`);
    for (let x = 200; x <= 800; x += 40) arch(x, 330, 358, 11);
    for (let x = 410; x <= 590; x += 30) arch(x, 252, 280, 10);

    return [
        { d: parts.join(' '), fill },
        { d: windows.join(' '), fill: light, opacity: 0.55 },
    ];
};

/** Where the skyline stands in a picture of this size, and the line text should stay above */
const placeSkyline = (width: number, height: number) => {
    const tall = isTallFormat(width, height);
    const scale = Math.min(width / 1000, (height * (tall ? 0.24 : 0.22)) / 400);
    // A story leaves the ground tall enough that the story app's reply bar doesn't hide the mosque's foot
    const ground = height * (tall ? 0.13 : 0.03);
    const baseline = height - ground;
    return {
        scale,
        x: (width - 1000 * scale) / 2,
        y: baseline - 400 * scale,
        baseline,
        // The great dome's top, with a little air above it
        textBottom: baseline - 300 * scale - height * 0.02,
    };
};

const starField = (width: number, height: number, until: number, density: number, seed: number): BackdropShape[] => {
    const random = seeded(seed);
    const k = Math.sqrt((width * height) / (1080 * 1920));
    const count = Math.round((width * until * density) / 9000);
    const buckets: string[][] = [[], [], []];
    for (let i = 0; i < count; i++) {
        const x = random() * width;
        // More stars high up, thinning toward the horizon
        const y = Math.pow(random(), 1.4) * until;
        const r = (0.9 + random() * 1.9) * Math.max(0.5, k);
        buckets[Math.floor(random() * 3)].push(circlePath(x, y, r));
    }
    return buckets
        .map((paths, i) => ({ d: paths.join(' '), fill: STAR, opacity: [0.35, 0.6, 0.9][i] }))
        .filter(s => s.d.length > 0);
};

/** A crescent with its horns up and to the right, with a soft gold halo */
const crescent = (cx: number, cy: number, r: number): BackdropShape[] => {
    // The horns' line tilted by 20°: circles don't change when turned, so turning the two end points is enough
    const tilt = (20 * Math.PI) / 180;
    const dx = r * Math.sin(tilt);
    const dy = r * Math.cos(tilt);
    const top = `${round(cx + dx)} ${round(cy - dy)}`;
    const bottom = `${round(cx - dx)} ${round(cy + dy)}`;
    return [
        {
            d: circlePath(cx, cy, r * 3),
            fill: { kind: 'radial', cx, cy, r: r * 3, stops: [{ offset: 0, color: GOLD, opacity: 0.22 }, { offset: 1, color: GOLD, opacity: 0 }] },
        },
        { d: `M${top} A${round(r)} ${round(r)} 0 0 0 ${bottom} A${round(r * 1.3)} ${round(r * 1.3)} 0 0 1 ${top} Z`, fill: GOLD },
    ];
};

const nightBackdrop = (width: number, height: number): Backdrop => {
    const sky = placeSkyline(width, height);
    const tall = isTallFormat(width, height);
    const unit = Math.min(width, height);
    const moonR = unit * (tall ? 0.05 : 0.045);
    return {
        width,
        height,
        isDark: true,
        textBottom: sky.textBottom,
        shapes: [
            {
                d: rectPath(0, 0, width, height),
                fill: { kind: 'linear', x1: 0, y1: 0, x2: 0, y2: height, stops: [{ offset: 0, color: NIGHT }, { offset: 0.55, color: BINDING }, { offset: 0.85, color: DEEP }, { offset: 1, color: INK }] },
            },
            ...starField(width, height, sky.baseline * 0.9, 1, 7),
            // Warm light from the city below the horizon
            {
                d: rectPath(0, 0, width, height),
                fill: { kind: 'radial', cx: width / 2, cy: sky.baseline, r: Math.max(width, height) * 0.45, stops: [{ offset: 0, color: GOLD, opacity: 0.22 }, { offset: 1, color: GOLD, opacity: 0 }] },
            },
            ...crescent(width * 0.8, tall ? height * 0.1 : height * 0.16, moonR),
            ...mosqueShapes(NIGHT, GOLD).map(s => ({ ...s, transform: { x: sky.x, y: sky.y, scale: sky.scale } })),
            { d: rectPath(0, sky.baseline - 2, width, height - sky.baseline + 2), fill: NIGHT },
        ],
    };
};

const dawnBackdrop = (width: number, height: number): Backdrop => {
    const sky = placeSkyline(width, height);
    const horizon = sky.baseline / height;
    return {
        width,
        height,
        isDark: true,
        textBottom: sky.textBottom,
        shapes: [
            {
                d: rectPath(0, 0, width, height),
                fill: {
                    kind: 'linear', x1: 0, y1: 0, x2: 0, y2: sky.baseline,
                    stops: [
                        { offset: 0, color: NIGHT },
                        { offset: 0.5, color: BINDING },
                        { offset: 0.78, color: INK },
                        { offset: 0.93, color: GOLD_DEEP },
                        { offset: 1, color: GOLD },
                    ],
                },
            },
            ...starField(width, height, sky.baseline * 0.35, 0.6, 11),
            // The sun about to rise behind the great dome
            {
                d: rectPath(0, 0, width, height),
                fill: { kind: 'radial', cx: width / 2, cy: sky.baseline, r: Math.max(width, height) * horizon * 0.5, stops: [{ offset: 0, color: GOLD, opacity: 0.55 }, { offset: 0.5, color: GOLD, opacity: 0.15 }, { offset: 1, color: GOLD, opacity: 0 }] },
            },
            ...mosqueShapes(BINDING, GOLD).map(s => ({ ...s, transform: { x: sky.x, y: sky.y, scale: sky.scale } })),
            { d: rectPath(0, sky.baseline - 2, width, height - sky.baseline + 2), fill: BINDING },
        ],
    };
};

const patternBackdrop = (width: number, height: number): Backdrop => {
    const unit = Math.min(width, height);
    const cell = Math.max(24, unit * 0.11);
    const stars: string[] = [];
    const dots: string[] = [];
    const cols = Math.ceil(width / cell) + 1;
    const rows = Math.ceil(height / cell) + 1;
    const ox = (width - (cols - 1) * cell) / 2;
    const oy = (height - (rows - 1) * cell) / 2;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const x = ox + c * cell;
            const y = oy + r * cell;
            stars.push(starPath(x, y, cell * 0.36));
            dots.push(starPath(x + cell / 2, y + cell / 2, cell * 0.07));
        }
    }
    const inset = unit * 0.035;
    const k = unit / 1080;
    return {
        width,
        height,
        isDark: true,
        textBottom: height,
        shapes: [
            {
                d: rectPath(0, 0, width, height),
                fill: { kind: 'radial', cx: width / 2, cy: height / 2, r: Math.max(width, height) * 0.75, stops: [{ offset: 0, color: DEEP }, { offset: 1, color: NIGHT }] },
            },
            { d: stars.join(' '), stroke: GOLD, strokeWidth: Math.max(0.6, 1.6 * k), opacity: 0.2 },
            { d: dots.join(' '), fill: GOLD, opacity: 0.18 },
            // A calm middle so the text reads over the lattice
            {
                d: rectPath(0, 0, width, height),
                fill: { kind: 'radial', cx: width / 2, cy: height / 2, r: Math.max(width, height) * 0.55, stops: [{ offset: 0, color: BINDING, opacity: 0.92 }, { offset: 0.6, color: BINDING, opacity: 0.6 }, { offset: 1, color: BINDING, opacity: 0 }] },
            },
            // A double gilded frame, like a mushaf page's
            { d: rectPath(inset, inset, width - inset * 2, height - inset * 2), stroke: GOLD, strokeWidth: Math.max(1, 3 * k), opacity: 0.8 },
            { d: rectPath(inset * 1.45, inset * 1.45, width - inset * 2.9, height - inset * 2.9), stroke: GOLD, strokeWidth: Math.max(0.5, 1.2 * k), opacity: 0.6 },
        ],
    };
};

/** The app's own page: paper in light, the binding green-black in dark, with the faint wash the share image always had */
const plainBackdrop = (width: number, height: number, mode: 'light' | 'dark'): Backdrop => {
    const dark = mode === 'dark';
    return {
        width,
        height,
        isDark: dark,
        textBottom: height,
        shapes: [
            { d: rectPath(0, 0, width, height), fill: dark ? DARK_COLORS.background : LIGHT_COLORS.surface },
            {
                d: rectPath(width * 0.04, height * 0.04, width * 0.92, height * 0.92),
                stroke: dark ? DARK_COLORS.accent : LIGHT_COLORS.accent,
                strokeWidth: Math.max(0.5, Math.min(width, height) / 600),
            },
        ],
    };
};

export const buildBackdrop = (id: ShareBackdropId, width: number, height: number, mode: 'light' | 'dark' = 'light'): Backdrop => {
    switch (id) {
        case 'night': return nightBackdrop(width, height);
        case 'dawn': return dawnBackdrop(width, height);
        case 'pattern': return patternBackdrop(width, height);
        default: return plainBackdrop(width, height, mode);
    }
};

/** The app's mark (the open mushaf under rays, as in the app icon) in a 1024 box; its ink sits in x 199-825, y 215-805 */
export const markShapes = (color: string, x: number, y: number, size: number): BackdropShape[] => {
    const transform = { x: x - (199 * size) / 626, y: y - (215 * size) / 626, scale: size / 626 };
    const rays = [[-90, 330], [-114, 312], [-66, 312], [-138, 285], [-42, 285]].map(([angle, r2]) => {
        const a = (angle * Math.PI) / 180;
        return `M${round(512 + 185 * Math.cos(a))} ${round(560 + 185 * Math.sin(a))} L${round(512 + r2 * Math.cos(a))} ${round(560 + r2 * Math.sin(a))}`;
    });
    return [
        { d: rays.join(' '), stroke: color, strokeWidth: 30, roundCaps: true, transform },
        { d: 'M500 548 C432 486 344 452 262 434 L214 552 C330 560 428 608 500 684 Z M524 548 C592 486 680 452 762 434 L810 552 C694 560 596 608 524 684 Z', fill: color, transform },
        { d: 'M214 602 C330 606 428 656 488 712 Q512 734 536 712 C596 656 694 606 810 602', stroke: color, strokeWidth: 30, roundCaps: true, transform },
        { d: 'M352 790 L428 736 M672 790 L596 736', stroke: color, strokeWidth: 34, roundCaps: true, transform },
    ];
};

/** The mark is about as tall as it is wide (590 / 626) */
export const MARK_ASPECT = 590 / 626;

/**
 * SVG markup of the shapes, for react-native-svg's SvgXml (and the browser, which renders it as DOM). On the web
 * every SVG on the page shares one id space, so each drawing gets its own idPrefix for its gradients.
 */
export const shapesToSvg = (width: number, height: number, shapes: BackdropShape[], idPrefix = 'bd'): string => {
    const defs: string[] = [];
    const paint = (p: BackdropPaint | undefined, i: number): string => {
        if (!p) return 'none';
        if (typeof p === 'string') return p;
        const stops = p.stops.map(s => `<stop offset="${s.offset}" stop-color="${s.color}" stop-opacity="${s.opacity ?? 1}"/>`).join('');
        const id = `${idPrefix}g${i}`;
        defs.push(p.kind === 'linear'
            ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${round(p.x1)}" y1="${round(p.y1)}" x2="${round(p.x2)}" y2="${round(p.y2)}">${stops}</linearGradient>`
            : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${round(p.cx)}" cy="${round(p.cy)}" r="${round(p.r)}">${stops}</radialGradient>`);
        return `url(#${id})`;
    };
    const body = shapes.map((s, i) => {
        const attrs = [
            `d="${s.d}"`,
            `fill="${paint(s.fill, i)}"`,
            s.stroke ? `stroke="${s.stroke}" stroke-width="${s.strokeWidth ?? 1}"` : '',
            s.roundCaps ? 'stroke-linecap="round"' : '',
            s.opacity !== undefined ? `opacity="${s.opacity}"` : '',
            s.transform ? `transform="translate(${round(s.transform.x)} ${round(s.transform.y)}) scale(${s.transform.scale})"` : '',
        ].filter(Boolean).join(' ');
        return `<path ${attrs}/>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid slice"><defs>${defs.join('')}</defs>${body}</svg>`;
};

const rgba = (hex: string, opacity = 1) => {
    const [r, g, b] = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
    return `rgba(${r},${g},${b},${opacity})`;
};

/** Paints the shapes onto a 2D canvas (the web verse image); Path2D reads the same path data the SVG uses */
export const drawShapes = (ctx: any, shapes: BackdropShape[]) => {
    const Path = (globalThis as any).Path2D;
    if (!Path) return;
    shapes.forEach(s => {
        ctx.save();
        if (s.transform) {
            ctx.translate(s.transform.x, s.transform.y);
            ctx.scale(s.transform.scale, s.transform.scale);
        }
        ctx.globalAlpha = s.opacity ?? 1;
        const path = new Path(s.d);
        if (s.fill) {
            if (typeof s.fill === 'string') {
                ctx.fillStyle = s.fill;
            } else {
                const g = s.fill.kind === 'linear'
                    ? ctx.createLinearGradient(s.fill.x1, s.fill.y1, s.fill.x2, s.fill.y2)
                    : ctx.createRadialGradient(s.fill.cx, s.fill.cy, 0, s.fill.cx, s.fill.cy, s.fill.r);
                s.fill.stops.forEach(stop => g.addColorStop(stop.offset, rgba(stop.color, stop.opacity)));
                ctx.fillStyle = g;
            }
            ctx.fill(path);
        }
        if (s.stroke) {
            ctx.strokeStyle = s.stroke;
            ctx.lineWidth = s.strokeWidth ?? 1;
            ctx.lineCap = s.roundCaps ? 'round' : 'butt';
            ctx.stroke(path);
        }
        ctx.restore();
    });
};
