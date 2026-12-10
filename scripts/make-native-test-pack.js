'use strict';

// Родной тестовый пак: простые рисунки из геометрии, без сторонних ассетов и API.
// node scripts/make-native-test-pack.js
const fs = require('fs');
const path = require('path');
const { encodePng } = require('./lib/png');
const root = path.resolve(__dirname, '../output/stilus-test-pack');
const library = path.join(root, 'library');
const SIZE = 256;
const ink = '#393830';
const rgb = hex => hex.match(/[a-f0-9]{2}/gi).map(v => parseInt(v, 16));

function inside(x, y, points) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

function segmentDistance(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}

function polygon(points, fill, stroke = ink, width = 3) {
  const color = rgb(fill), edge = rgb(stroke);
  return (x, y) => {
    for (let i = 0; i < points.length; i++) {
      if (segmentDistance(x, y, points[i], points[(i + 1) % points.length]) <= width / 2) return edge;
    }
    return inside(x, y, points) ? color : null;
  };
}

function ellipse(cx, cy, rx, ry, fill) {
  const color = rgb(fill), edge = rgb(ink);
  return (x, y) => {
    const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
    return d > 1 ? null : d > 0.95 ? edge : color;
  };
}

function render(shapes) {
  const rgba = Buffer.alloc(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const sum = [0, 0, 0]; let count = 0;
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      let col = null;
      for (const shape of shapes) {
        const sample = shape(x + (sx + 0.5) / 2, y + (sy + 0.5) / 2);
        if (sample) col = sample;
      }
      if (col) { count++; for (let c = 0; c < 3; c++) sum[c] += col[c]; }
    }
    if (count) {
      const i = (y * SIZE + x) * 4;
      for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(sum[c] / count);
      rgba[i + 3] = Math.round(count * 255 / 4);
    }
  }
  return rgba;
}

const trunk = () => polygon([[118, 152], [136, 152], [140, 246], [113, 246]], '#876247');
const ridge = (points, fill) => polygon(points, fill, fill, 1);
const files = [
  ['mountains/stilus-test/rocky-01.png', [
    polygon([[12, 244], [62, 136], [89, 170], [139, 35], [196, 151], [216, 123], [244, 244]], '#aaa18c'),
    ridge([[139, 35], [145, 145], [179, 244], [244, 244], [196, 151]], '#777968'),
    polygon([[89, 170], [104, 199], [80, 244]], '#d4c7a4'),
    polygon([[139, 80], [124, 150], [133, 180]], '#ded3b7')
  ]],
  ['mountains/stilus-test/snowy-01.png', [
    polygon([[12, 244], [71, 101], [100, 153], [144, 23], [244, 244]], '#899a9c'),
    ridge([[144, 23], [153, 136], [202, 244], [244, 244]], '#596f79'),
    polygon([[144, 23], [182, 108], [158, 96], [148, 121], [131, 99], [114, 113]], '#f3f0df'),
    polygon([[71, 101], [92, 139], [75, 131], [63, 148], [57, 135]], '#f3f0df')
  ]],
  ['mountains/stilus-test/volcano-01.png', [
    polygon([[13, 244], [73, 150], [96, 91], [162, 91], [188, 154], [243, 244]], '#92705c'),
    ridge([[153, 98], [167, 173], [209, 244], [243, 244], [188, 154], [162, 91]], '#654f49'),
    ellipse(129, 91, 33, 11, '#e9a45e'),
    polygon([[122, 99], [138, 101], [147, 143], [131, 170], [143, 206], [131, 225], [117, 170], [132, 140]], '#d45e35')
  ]],
  ['trees/stilus-test/conifer-01.png', [
    trunk(),
    polygon([[128, 21], [191, 115], [165, 109], [212, 169], [180, 164], [237, 222], [128, 207], [21, 222], [75, 164], [44, 169], [91, 109], [65, 115]], '#52734b'),
    ridge([[128, 34], [128, 207], [228, 216], [174, 164], [201, 164], [158, 108], [183, 110]], '#365744'),
    ridge([[121, 53], [87, 108], [111, 97]], '#8b9c60')
  ]],
  ['trees/stilus-test/broadleaf-01.png', [
    trunk(),
    polygon([[125, 200], [81, 141], [89, 132], [129, 174], [166, 123], [173, 133], [137, 201]], '#876247'),
    ellipse(74, 115, 51, 49, '#6d894b'), ellipse(166, 116, 62, 54, '#597745'),
    ellipse(124, 69, 57, 49, '#91a45c'), ellipse(104, 121, 53, 51, '#7f9952'),
    ellipse(174, 80, 37, 35, '#7f9952')
  ]],
  ['trees/stilus-test/palm-01.png', [
    polygon([[113, 246], [126, 175], [130, 111], [125, 72], [139, 71], [148, 113], [143, 180], [138, 246]], '#ad8754'),
    polygon([[132, 77], [95, 43], [59, 40], [22, 65], [68, 55], [98, 69]], '#69864d'),
    polygon([[133, 78], [157, 32], [190, 20], [230, 31], [192, 37], [165, 58]], '#7e9853'),
    polygon([[134, 79], [182, 55], [217, 66], [243, 108], [211, 85], [177, 77]], '#4c7549'),
    polygon([[129, 76], [83, 72], [49, 100], [30, 146], [64, 113], [93, 94]], '#4c7549'),
    polygon([[136, 79], [164, 99], [175, 132], [167, 163], [158, 128], [139, 106]], '#365c43'),
    ellipse(130, 89, 9, 10, '#8a6140'), ellipse(144, 87, 8, 10, '#8a6140')
  ]]
];

// Превью вне library: оно не должно импортироваться как седьмой символ.
const preview = Buffer.alloc(768 * 512 * 4);
for (let n = 0; n < files.length; n++) {
  const [rel, shapes] = files[n], pixels = render(shapes);
  const target = path.join(library, rel);
  if (fs.existsSync(target)) throw new Error(`Файл уже существует: ${target}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, encodePng(pixels, SIZE, SIZE));
  let visible = 0, transparent = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const src = (y * SIZE + x) * 4, a = pixels[src + 3] / 255;
    if (a) visible++; else transparent++;
    const px = (n % 3) * SIZE + x, py = Math.floor(n / 3) * SIZE + y;
    const dst = (py * 768 + px) * 4;
    const bg = (Math.floor(px / 16) + Math.floor(py / 16)) % 2 ? [227, 221, 205] : [241, 236, 221];
    for (let c = 0; c < 3; c++) preview[dst + c] = Math.round(pixels[src + c] * a + bg[c] * (1 - a));
    preview[dst + 3] = 255;
  }
  if (!visible || !transparent) throw new Error(`Неверная прозрачность: ${rel}`);
  console.log(`${rel}: 256×256 RGBA, ${visible} видимых, ${transparent} прозрачных пикселей`);
}
fs.writeFileSync(path.join(root, 'preview.png'), encodePng(preview, 768, 512));
console.log(`Готово: ${root}`);
