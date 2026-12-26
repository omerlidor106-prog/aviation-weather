// Colour scales of the map layers: value -> [r, g, b, alpha 0..1], and the legend for each.
// Pure, no DOM. Category colours match the CSS variables --vfr, --mvfr, --ifr, --lifr.
export const CAT_RGB = [[63, 179, 127], [76, 141, 240], [229, 72, 77], [200, 85, 214]];

const hex = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
// Piecewise-linear scale through stops [value, '#rrggbb', alpha].
export function ramp(stops) {
  const S = stops.map(([v, c, a]) => [v, hex(c), a]);
  return v => {
    if (Number.isNaN(v) || v < S[0][0]) return null;
    for (let k = 1; k < S.length; k++) if (v < S[k][0]) {
      const [v0, c0, a0] = S[k - 1], [v1, c1, a1] = S[k], t = (v - v0) / (v1 - v0);
      return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t, a0 + (a1 - a0) * t];
    }
    const l = S[S.length - 1];
    return [...l[1], l[2]];
  };
}
// Steps: the colour of the last stop at or below v.
export function steps(stops) {
  const S = stops.map(([v, c, a]) => [v, hex(c), a]);
  return v => {
    if (Number.isNaN(v)) return null;
    let o = null;
    for (const s of S) if (v >= s[0]) o = s;
    return o && o[2] > 0 ? [...o[1], o[2]] : null;
  };
}

const catHex = ['#3FB37F', '#4C8DF0', '#E5484D', '#C855D6'];

// Legends: [[colour, label], ...] shown as a strip with labels.
export const SCALES = {
  // Height of cloud bases or tops, ft above sea level: warm colours are low, cool colours high.
  height: { f: ramp([[0, '#E5484D', 1], [2000, '#F0883A', 1], [4000, '#E9C846', 1], [7000, '#58B978', 1], [12000, '#3D9BD8', 1], [20000, '#6F6BE0', 1], [30000, '#B98CE6', 1]]),
    lg: [['#E5484D', '0'], ['#F0883A', '2,000'], ['#E9C846', '4,000'], ['#58B978', '7,000'], ['#3D9BD8', '12,000'], ['#6F6BE0', 'FL200'], ['#B98CE6', 'FL300']], unit: 'רגל מעל פני הים' },
  precip: { f: ramp([[0.1, '#7FB8E6', .35], [1, '#3A86D1', .55], [4, '#E8C547', .7], [10, '#E5484D', .8], [25, '#B83CC0', .85]]),
    lg: [['#7FB8E6', '0.1'], ['#3A86D1', '1'], ['#E8C547', '4'], ['#E5484D', '10'], ['#B83CC0', '25']], unit: 'מ"מ בשעה' },
  cape: { f: ramp([[300, '#F2C14E', 0], [800, '#F2C14E', .18], [2000, '#E58B57', .32]]), lg: [], unit: '' },
  wspd: { f: ramp([[5, '#6FB7C9', 0], [15, '#6FB7C9', .28], [30, '#7BC77A', .38], [50, '#E8C547', .45], [70, '#E58B57', .5], [100, '#D9415F', .55], [140, '#9C3DB8', .6]]),
    lg: [['#6FB7C9', '15'], ['#7BC77A', '30'], ['#E8C547', '50'], ['#E58B57', '70'], ['#D9415F', '100'], ['#9C3DB8', '140']], unit: 'קשר' },
  temp: { f: ramp([[-50, '#5B3FA8', .42], [-30, '#3A6FD1', .4], [-10, '#59A8E0', .36], [0, '#BFE3F2', .2], [10, '#F2D27A', .3], [25, '#E8893D', .38], [40, '#C8352E', .42]]),
    lg: [['#3A6FD1', '-30°'], ['#59A8E0', '-10°'], ['#BFE3F2', '0°'], ['#F2D27A', '10°'], ['#E8893D', '25°'], ['#C8352E', '40°']], unit: 'צלזיוס' },
  turb: { f: steps([[0, '#000000', 0], [4, '#E8C547', .28], [6, '#E58B57', .45], [9, '#D9415F', .6]]),
    lg: [['#E8C547', 'קלות'], ['#E58B57', 'בינוניות'], ['#D9415F', 'חזקות']], unit: 'לפי גזירת רוח' },
  ice: { f: steps([[1, '#7CC4F2', .35], [2, '#2C8FD9', .6]]), lg: [['#7CC4F2', 'אפשרי'], ['#2C8FD9', 'סביר, בינוני']], unit: 'בענן, 0° עד 15°-' },
  llws: { f: steps([[15, '#E8C547', .3], [25, '#E58B57', .5], [35, '#D9415F', .6]]), lg: [['#E8C547', '15'], ['#E58B57', '25'], ['#D9415F', '35']], unit: 'קשר, הפרש רוח קרקע מול 2,500 רגל' },
  vis: { f: v => v >= 8000 ? null : v < 1600 ? [...CAT_RGB[3], .55] : v < 5000 ? [...CAT_RGB[2], .5] : [...CAT_RGB[1], .4],
    lg: [[catHex[3], '<1.6'], [catHex[2], '<5'], [catHex[1], '<8']], unit: 'ק"מ' },
  dust: { f: ramp([[50, '#D9B98C', 0], [100, '#D9B98C', .25], [300, '#C49A5C', .45], [1000, '#9C6B32', .6], [3000, '#6E4520', .7]]),
    lg: [['#D9B98C', '100'], ['#C49A5C', '300'], ['#9C6B32', '1,000'], ['#6E4520', '3,000']], unit: 'מיקרוגרם למ"ק' },
  cat: { f: v => v < 0 || Number.isNaN(v) ? null : [...CAT_RGB[v], v === 0 ? .1 : .38],
    lg: [[catHex[0], 'VFR'], [catHex[1], 'MVFR'], [catHex[2], 'IFR'], [catHex[3], 'LIFR']], unit: 'לפי המודל' },
};

// Cloud cover in the theme's cloud colour; alpha grows with cover.
export const cloudScale = (rgb, a) => v => Number.isNaN(v) || v < 8 ? null : [...rgb, Math.min(1, Math.pow((v - 8) / 92, 1.1) * a * 1.25)];
// Height colour with the strength of the cover: (height ft, cover %) -> colour.
export const heightScale = (h, cover) => { const c = cover < 14 ? null : SCALES.height.f(Math.max(0, h)); return c && [c[0], c[1], c[2], Math.min(0.72, 0.16 + Math.pow((cover - 14) / 86, 0.9) * 0.6)]; };
