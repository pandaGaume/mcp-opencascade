// Adapt the mascot of mcp-compute for mcp-opencascade by editing two regions of the image:
// the object held above the left paw becomes a solid with a hole, the drawing on the chest
// becomes a curve with its control points.
//   node docs/assets/make-logo.mjs <logo.png of mcp-compute> <output logo.png> <folder that holds node_modules/pngjs>
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [input, output, packages] = process.argv.slice(2);
if (!input || !output || !packages) throw new Error("usage: make-logo.mjs <base logo.png> <output logo.png> <folder with node_modules/pngjs>");
const { PNG } = createRequire(join(resolve(packages), "package.json"))("pngjs");
const png = PNG.sync.read(readFileSync(input));
const W = png.width, data = png.data;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function over(x, y, [r, g, b], alpha) {
    if (alpha <= 0) return;
    const i = (y * W + x) * 4, a0 = data[i + 3] / 255, a = alpha + a0 * (1 - alpha);
    for (const [k, c] of [[0, r], [1, g], [2, b]]) data[i + k] = Math.round((c * alpha + data[i + k] * a0 * (1 - alpha)) / a);
    data[i + 3] = Math.round(a * 255);
}
const segment = (px, py, [ax, ay], [bx, by]) => {
    const vx = bx - ax, vy = by - ay, t = Math.min(1, Math.max(0, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
    return Math.hypot(px - ax - t * vx, py - ay - t * vy);
};
const inside = (px, py, polygon) => {
    let sign = 0;
    for (let i = 0; i < polygon.length; ++i) {
        const [ax, ay] = polygon[i], [bx, by] = polygon[(i + 1) % polygon.length];
        const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
        if (cross !== 0) { if (sign && Math.sign(cross) !== sign) return false; sign = Math.sign(cross); }
    }
    return true;
};

// --- 1. Held object: remove the chip, draw a solid with a hole ------------------------------
for (let y = 540; y < 848; ++y)
    for (let x = 0; x < (y < 820 ? 364 : 300); ++x) data.fill(0, (y * W + x) * 4, (y * W + x) * 4 + 4);

const cx = 212, cy = 690, w = 112, h = 64;
const T = [cx, cy - 2 * h], UR = [cx + w, cy - h], LR = [cx + w, cy + h], B = [cx, cy + 2 * h],
      LL = [cx - w, cy + h], UL = [cx - w, cy - h], C = [cx, cy];
const hexagon = [T, UR, LR, B, LL, UL];
const edges = [[T, UR], [UR, LR], [LR, B], [B, LL], [LL, UL], [UL, T], [UL, C], [UR, C], [C, B]];
const faces = [[[T, UR, C, UL], [70, 215, 255]], [[UL, C, B, LL], [14, 96, 226]], [[C, UR, LR, B], [4, 40, 150]]];
const hole = { x: cx, y: cy - h, rx: w * 0.44, ry: h * 0.44 };
for (let y = cy - 2 * h - 40; y < cy + 2 * h + 40; ++y) {
    for (let x = cx - w - 40; x < cx + w + 40; ++x) {
        const boundary = Math.min(...hexagon.map((p, i) => segment(x, y, p, hexagon[(i + 1) % 6])));
        const within = inside(x, y, hexagon);
        const signed = within ? -boundary : boundary;
        // Dark backing, as behind the chip of the base image, then a cyan halo.
        over(x, y, [3, 14, 70], smooth(20, 11, signed));
        over(x, y, [0, 215, 255], 0.55 * Math.exp(-((Math.max(0, signed) / 9) ** 2)) * smooth(22, 14, signed));
        if (within) for (const [polygon, colour] of faces) if (inside(x, y, polygon)) { over(x, y, colour, 1); break; }
        // The hole of the top face.
        const e = Math.hypot((x - hole.x) / hole.rx, (y - hole.y) / hole.ry), dHole = (e - 1) * hole.ry;
        over(x, y, [2, 14, 84], smooth(1, -1, dHole));
        over(x, y, [20, 120, 235], smooth(1, -1, dHole) * smooth(-2, -12, dHole) * (y > hole.y ? 0.9 : 0));
        over(x, y, [225, 255, 255], smooth(4, 2, Math.abs(dHole)));
        // Glowing edges.
        const dEdge = Math.min(...edges.map(([a, b]) => segment(x, y, a, b)));
        if (within || signed < 12) {
            over(x, y, [0, 225, 255], 0.7 * Math.exp(-((dEdge / 8) ** 2)));
            over(x, y, [228, 255, 255], smooth(5.2, 3.4, dEdge));
        }
    }
}

// --- 2. Chest: remove the diagram, draw a curve with its control points ---------------------
const chest = [1, 24, 148];
for (let y = 840; y < 1064; ++y)
    for (let x = 524; x < 820; ++x) { const i = (y * W + x) * 4; data[i] = chest[0]; data[i + 1] = chest[1]; data[i + 2] = chest[2]; data[i + 3] = 255; }

const P = [[512, 992], [606, 872], [752, 1046], [848, 912]];
const curve = [];
for (let k = 0; k <= 160; ++k) {
    const t = k / 160, u = 1 - t, c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    curve.push([0, 1].map(axis => c.reduce((sum, weight, i) => sum + weight * P[i][axis], 0)));
}
const square = (x, y, [px, py], half) => Math.max(Math.abs(x - px), Math.abs(y - py)) - half;
for (let y = 836; y < 1076; ++y) {
    for (let x = 470; x < 890; ++x) {
        // Stay on the chest: only pixels that already have the chest colour family are painted.
        const i = (y * W + x) * 4;
        if (data[i + 3] < 250 || data[i] > 40 || data[i + 1] > 70) continue;
        const dHandle = Math.min(segment(x, y, P[0], P[1]), segment(x, y, P[3], P[2]));
        over(x, y, [0, 200, 255], 0.8 * smooth(3.8, 2.2, dHandle));
        let dCurve = Infinity;
        for (let k = 0; k < curve.length - 1; ++k) dCurve = Math.min(dCurve, segment(x, y, curve[k], curve[k + 1]));
        over(x, y, [255, 96, 0], 0.8 * Math.exp(-((dCurve / 11) ** 2)));
        over(x, y, [255, 196, 64], smooth(6.6, 4.6, dCurve));
        for (const point of [P[1], P[2]]) {
            const d = square(x, y, point, 13);
            over(x, y, [0, 225, 255], 0.7 * Math.exp(-((Math.max(0, d) / 7) ** 2)));
            over(x, y, [232, 255, 255], smooth(1, -1, d));
        }
        for (const point of [P[0], P[3]]) {
            const d = Math.hypot(x - point[0], y - point[1]) - 12;
            over(x, y, [255, 96, 0], 0.7 * Math.exp(-((Math.max(0, d) / 7) ** 2)));
            over(x, y, [255, 226, 150], smooth(1, -1, d));
        }
    }
}

// Faint traces of the removed halo, and colour left in fully transparent pixels.
for (let y = 520; y < 880; ++y)
    for (let x = 0; x < 400; ++x) { const i = (y * W + x) * 4; if (data[i + 3] < 12) data.fill(0, i, i + 4); }

writeFileSync(output, PNG.sync.write(png, { colorType: 6 }));
