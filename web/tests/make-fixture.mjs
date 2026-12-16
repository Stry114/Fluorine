/*
 * Builds the shared input fixture used by both the Swift implementation and
 * the JavaScript parity test. Regenerate expected outputs with
 * scripts/generate-web-fixtures.sh.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const size = { width: 640, height: 390 };
const guideHeight = 0.72;
const aspect = Math.max(0.2, size.width / Math.max(1, size.height));
const guideWidth = guideHeight / aspect;
const guide = {
  x: 0.5 - guideWidth / 2,
  y: 0.5 - guideHeight / 2,
  width: guideWidth,
  height: guideHeight,
};
const point = (u, v, t) => ({ x: guide.x + guide.width * u, y: guide.y + guide.height * v, time: t });
const stroke = (uvs, start = 0) => ({
  points: uvs.map(([u, v], index) => point(u, v, start + index * 0.1)),
});
const letterA = (scale, centerU, centerV) => [
  stroke([[0.20, 0.05], [0.50, 0.95], [0.80, 0.05]].map(([u, v]) => [centerU + (u - 0.5) * scale, centerV + (v - 0.5) * scale])),
  stroke([[0.34, 0.38], [0.66, 0.38]].map(([u, v]) => [centerU + (u - 0.5) * scale, centerV + (v - 0.5) * scale]), 0.5),
];
const cases = [
  { name: 'A_small', character: 'A', strokes: letterA(0.24, 0.30, 0.32) },
  { name: 'A_large', character: 'A', strokes: letterA(0.82, 0.56, 0.63) },
  { name: 'A_large_radius30', character: 'A', strokes: letterA(0.82, 0.56, 0.63), strokeRadius: 30 },
  { name: 'A_document', character: 'A', strokes: [stroke([[0.15, 0.05], [0.50, 0.95], [0.85, 0.05]]), stroke([[0.30, 0.38], [0.70, 0.38]], 0.6)] },
  { name: 'o', character: 'o', strokes: [stroke([[0.30, 0.35], [0.70, 0.35], [0.70, 0.65], [0.30, 0.65], [0.30, 0.35]])] },
  { name: 'g', character: 'g', strokes: [stroke([[0.5, 0.1], [0.5, 0.9]])] },
  { name: 'yi', character: '一', strokes: [stroke([[0.1, 0.5], [0.9, 0.5]])] },
  { name: 'wo', character: '我', strokes: [stroke([[0.2, 0.8], [0.8, 0.8]]), stroke([[0.5, 0.9], [0.5, 0.1]], 0.4)] },
  { name: 'shu_vertical', character: '丨', strokes: [stroke([[0.5, 0.1], [0.5, 0.9]])] },
  { name: 'period', character: '.', strokes: [{ points: [point(0.72, 0.22, 0)] }] },
  { name: 'cn_comma', character: '，', strokes: [stroke([[0.45, 0.6], [0.55, 0.7], [0.45, 0.8]])] },
  { name: 'B_single', character: 'B', strokes: [stroke([[0.2, 0.1], [0.2, 0.9], [0.75, 0.75]])] },
];
const fontGlyphs = [
  { character: 'A', strokes: cases.find((entry) => entry.name === 'A_document').strokes },
  { character: '我', strokes: cases.find((entry) => entry.name === 'wo').strokes },
];
const input = {
  trackpadSize: size,
  cases,
  font: {
    familyName: 'Fluorine Test',
    cjkFamily: '氟测试',
    now: 1700000000,
    glyphs: fontGlyphs,
  },
};
fs.writeFileSync(path.join(here, 'fixtures', 'input.json'), JSON.stringify(input, null, 2) + '\n');
console.log('wrote web/tests/fixtures/input.json');
