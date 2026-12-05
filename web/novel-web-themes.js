// SPDX-License-Identifier: GPL-3.0-or-later
/* 网文阅读页的阅读主题：5 套亮色、5 套暗色，配色取自权威色彩评选和获奖作品，每套注明出处。
   硬性要求：正文对底色对比度 ≥ 7（WCAG AAA），译文 ≥ 4.5（AA）。原色达不到时只调明度、保持色相，并在出处里写「据 … 调整」。
   色值来源（2026-12 核对）：
   - Pantone 年度代表色（Pantone Color Institute）：2026 Cloud Dancer 11-4201 #F0EEE9、2025 Mocha Mousse 17-1230 #A47864、
     2024 Peach Fuzz 13-1023 #FFBE98、2023 Viva Magenta 18-1750 #BB2649、2022 Very Peri 17-3938 #6667AB（官方屏幕近似值）
   - Dulux Colour Awards 2025 澳大利亚 Grand Prix：Richards Stanisich「Sarah & Sebastian Armadale」所用色板
     Delta Break S18E8 #978E47、Mangrove S17A6 #757361、Natural White SW1F4 #EEECE5（Dulux Australia 官方色卡页）
   - Material Design 暗色主题（Google，M2）：暗面 #121212，高强调文字 87% 白、中强调 60% 白，基准强调色 Primary 200 #BB86FC
   - 日本の伝統色（Wikipedia「Traditional colors of Japan」）：墨色 #27221F、藍色 #264348
   中国传统色的公开色值各家出入很大，没找到能核对的权威来源，这一版不收。 */

export const THEME_KEYS = ['paper', 'ink', 'tr', 'ruby', 'accent'];
/* 自定义主题最多存这么多套：新建、导入时先查，满了不收 */
export const MAX_THEMES = 40;
const HEX = /^#[0-9a-f]{6}$/i;

export const THEMES = [
  { id: 'cloud-dancer', dark: false, paper: '#F0EEE9', ink: '#22201C', tr: '#57524A', ruby: '#6B655B', accent: '#BB2649', texture: 0.9, shade: 1,
    name: { zh: '云舞白', en: 'Cloud Dancer', ja: 'クラウドダンサー' },
    source: { zh: 'PANTONE 11-4201 Cloud Dancer · Pantone 2026 年度色；强调色 Viva Magenta 18-1750', en: 'PANTONE 11-4201 Cloud Dancer · Pantone Color of the Year 2026; accent Viva Magenta 18-1750', ja: 'PANTONE 11-4201 Cloud Dancer・Pantone 2026 年の色／アクセント Viva Magenta 18-1750' } },
  { id: 'mocha-mousse', dark: false, paper: '#F3EAE2', ink: '#2B1F18', tr: '#5E4A3E', ruby: '#7A6253', accent: '#A47864', texture: 1, shade: 1,
    name: { zh: '摩卡慕斯', en: 'Mocha Mousse', ja: 'モカムース' },
    source: { zh: 'PANTONE 17-1230 Mocha Mousse · Pantone 2025 年度色（纸色据它提亮）', en: 'PANTONE 17-1230 Mocha Mousse · Pantone Color of the Year 2025 (paper lightened from it)', ja: 'PANTONE 17-1230 Mocha Mousse・Pantone 2025 年の色（紙色は明度を上げて調整）' } },
  { id: 'delta-break', dark: false, paper: '#EEECE5', ink: '#262520', tr: '#5C5A4B', ruby: '#6A6856', accent: '#978E47', texture: 0.8, shade: 1,
    name: { zh: '三角洲', en: 'Delta Break', ja: 'デルタブレイク' },
    source: { zh: 'Dulux Colour Awards 2025 Grand Prix · Richards Stanisich：Natural White / Delta Break；译文据 Mangrove 调暗', en: 'Dulux Colour Awards 2025 Grand Prix · Richards Stanisich: Natural White / Delta Break; translation darkened from Mangrove', ja: 'Dulux Colour Awards 2025 グランプリ・Richards Stanisich：Natural White / Delta Break／訳文は Mangrove を暗く調整' } },
  { id: 'very-peri', dark: false, paper: '#F2F2F8', ink: '#1E1E33', tr: '#4A4B7A', ruby: '#5B5C8E', accent: '#6667AB', texture: 0.6, shade: 0.9,
    name: { zh: '长春花蓝', en: 'Very Peri', ja: 'ベリーペリ' },
    source: { zh: 'PANTONE 17-3938 Very Peri · Pantone 2022 年度色（纸色、文字据它调明度）', en: 'PANTONE 17-3938 Very Peri · Pantone Color of the Year 2022 (paper and text adjusted in lightness)', ja: 'PANTONE 17-3938 Very Peri・Pantone 2022 年の色（紙と文字は明度を調整）' } },
  { id: 'peach-fuzz', dark: false, paper: '#FFF3EB', ink: '#2E1F17', tr: '#6A4E40', ruby: '#80614F', accent: '#FFBE98', texture: 0.8, shade: 1,
    name: { zh: '柔和桃', en: 'Peach Fuzz', ja: 'ピーチファズ' },
    source: { zh: 'PANTONE 13-1023 Peach Fuzz · Pantone 2024 年度色（纸色据它提亮）', en: 'PANTONE 13-1023 Peach Fuzz · Pantone Color of the Year 2024 (paper lightened from it)', ja: 'PANTONE 13-1023 Peach Fuzz・Pantone 2024 年の色（紙色は明度を上げて調整）' } },
  { id: 'material-dark', dark: true, paper: '#121212', ink: '#DEDEDE', tr: '#9E9E9E', ruby: '#9E9E9E', accent: '#BB86FC', texture: 0.2, shade: 0.6,
    name: { zh: 'Material 暗面', en: 'Material Dark', ja: 'Material ダーク' },
    source: { zh: 'Material Design 暗色主题：暗面 #121212，正文 87% 白、译文 60% 白，Primary 200', en: 'Material Design dark theme: #121212 surface, 87% / 60% white text, Primary 200', ja: 'Material Design ダークテーマ：#121212 の面、本文 87%・訳文 60% の白、Primary 200' } },
  { id: 'mocha-night', dark: true, paper: '#241A15', ink: '#EDE0D6', tr: '#C2A898', ruby: '#B39886', accent: '#A47864', texture: 0.35, shade: 0.7,
    name: { zh: '摩卡夜读', en: 'Mocha Night', ja: 'モカの夜' },
    source: { zh: 'PANTONE 17-1230 Mocha Mousse · Pantone 2025 年度色（底色、文字据它调明度）', en: 'PANTONE 17-1230 Mocha Mousse · Pantone Color of the Year 2025 (surface and text adjusted in lightness)', ja: 'PANTONE 17-1230 Mocha Mousse・Pantone 2025 年の色（地と文字は明度を調整）' } },
  { id: 'sumi-ai', dark: true, paper: '#27221F', ink: '#ECE6DE', tr: '#B9B0A6', ruby: '#A59C92', accent: '#4E8A94', texture: 0.4, shade: 0.7,
    name: { zh: '墨与藍', en: 'Sumi & Ai', ja: '墨と藍' },
    source: { zh: '日本の伝統色：墨色 #27221F 作底；强调色据藍色 #264348 提亮', en: 'Traditional colours of Japan: sumi-iro #27221F; accent lightened from ai-iro #264348', ja: '日本の伝統色：墨色 #27221F を地に／アクセントは藍色 #264348 を明るく調整' } },
  { id: 'mangrove-night', dark: true, paper: '#2A2A22', ink: '#EEECE5', tr: '#BDBAA6', ruby: '#A9A692', accent: '#978E47', texture: 0.35, shade: 0.7,
    name: { zh: '红树林夜', en: 'Mangrove Night', ja: 'マングローブの夜' },
    source: { zh: 'Dulux Colour Awards 2025 Grand Prix 色板：底色据 Mangrove 调暗，正文 Natural White，强调 Delta Break', en: 'Dulux Colour Awards 2025 Grand Prix palette: surface darkened from Mangrove, text Natural White, accent Delta Break', ja: 'Dulux Colour Awards 2025 グランプリの色：地は Mangrove を暗く調整、本文 Natural White、アクセント Delta Break' } },
  { id: 'viva-magenta-night', dark: true, paper: '#1A1014', ink: '#F2E6EA', tr: '#C7A9B3', ruby: '#B4949F', accent: '#BB2649', texture: 0.3, shade: 0.7,
    name: { zh: '洋红之夜', en: 'Viva Magenta Night', ja: 'ビバマゼンタの夜' },
    source: { zh: 'PANTONE 18-1750 Viva Magenta · Pantone 2023 年度色（底色、文字据它调明度）', en: 'PANTONE 18-1750 Viva Magenta · Pantone Color of the Year 2023 (surface and text adjusted in lightness)', ja: 'PANTONE 18-1750 Viva Magenta・Pantone 2023 年の色（地と文字は明度を調整）' } },
];

/* 旧的「纸色」设置迁到最接近的主题 */
export const PAPER_TO_THEME = { cream: 'mocha-mousse', white: 'cloud-dancer', green: 'delta-break', night: 'material-dark' };

const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/* WCAG 对比度 */
export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/* 自定义主题：只认颜色和两个强度，名字截断；坏的返回 null */
export function cleanTheme(value) {
  if (!value || typeof value !== 'object') return null;
  const out = { id: typeof value.id === 'string' && /^c:[\w-]{1,40}$/.test(value.id) ? value.id : 'c:' + Math.random().toString(36).slice(2, 10) };
  for (const key of THEME_KEYS) {
    if (typeof value[key] !== 'string' || !HEX.test(value[key])) return null;
    out[key] = value[key].toUpperCase();
  }
  const unit = (n, fallback) => Number.isFinite(Number(n)) ? Math.min(1, Math.max(0, Number(n))) : fallback;
  out.texture = unit(value.texture, 0.8);
  out.shade = unit(value.shade, 1);
  out.name = String(typeof value.name === 'string' ? value.name : value.name?.zh || '').trim().slice(0, 40);
  out.dark = luminance(out.paper) < 0.2;
  return out;
}

export function themeName(theme, locale) {
  return typeof theme.name === 'string' ? theme.name : theme.name[locale] || theme.name.zh;
}

/* 导出 / 导入用的文本：{ megulitReaderTheme: 1, name, paper, ink, tr, ruby, accent, texture, shade } */
export function exportTheme(theme, locale) {
  const out = { megulitReaderTheme: 1, name: themeName(theme, locale) };
  for (const key of [...THEME_KEYS, 'texture', 'shade']) out[key] = theme[key];
  return JSON.stringify(out, null, 2);
}
export function importTheme(text) {
  let value;
  try { value = JSON.parse(String(text || '')); } catch { return null; }
  if (!value || value.megulitReaderTheme !== 1) return null;
  const theme = cleanTheme({ ...value, id: undefined });
  return theme && theme.name ? theme : theme && { ...theme, name: 'Imported' };
}
