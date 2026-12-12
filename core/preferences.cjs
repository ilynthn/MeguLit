'use strict';
const {normalizeBase}=require('./providers.cjs');
function cleanPreferences(value = {}) {
  const result = {};
  if (typeof value.font === 'string' && value.font.length < 100) result.font = value.font;
  if (Number.isFinite(value.size) && value.size >= 10 && value.size <= 60) result.size = value.size;
  if (value.color === '' || /^#[0-9a-f]{6}$/i.test(value.color)) result.color = value.color;
  if (typeof value.bold === 'boolean') result.bold = value.bold;
  if (typeof value.enabled === 'boolean') result.enabled = value.enabled;
  if (typeof value.transparent === 'boolean') result.transparent = value.transparent;
  if (['google', 'gpt', 'deepseek', 'bing', 'deepl'].includes(value.provider) || Object.hasOwn(require('./engines.cjs').ENGINES, value.provider)) result.provider = value.provider;
  if (typeof value.region === 'string' && /^[a-z0-9-]{0,60}$/i.test(value.region)) result.region = value.region;
  if (['free','pro'].includes(value.deeplTier)) result.deeplTier = value.deeplTier;
  if (typeof value.contextEnabled === 'boolean') result.contextEnabled = value.contextEnabled;
  if (typeof value.scriptTranslation === 'boolean') result.scriptTranslation = value.scriptTranslation;
  if (typeof value.scriptColdRun === 'boolean') result.scriptColdRun = value.scriptColdRun;
  if (['zh','en'].includes(value.learnerLanguage)) result.learnerLanguage=value.learnerLanguage;
  if (['auto','4096','8192','16384'].includes(String(value.localContext))) result.localContext=String(value.localContext);
  /* 2026-12-12 the prompt format of a model on this computer; settings saved before it keep the plain chat prompt their engine had
     (core/local-model-catalog.cjs legacyPrompt, derived on every read: the file stays as it was until the user saves) */
  { const catalog = require('./local-model-catalog.cjs');
    if (catalog.PROMPT_CHOICES.includes(value.localPrompt)) result.localPrompt = value.localPrompt;
    else { const legacy = catalog.legacyPrompt(value); if (legacy) result.localPrompt = legacy; } }
  if (['machine','follow','local'].includes(value.reviewEngine)) result.reviewEngine=value.reviewEngine;
  if (['sudachi','unidic'].includes(value.readingEngine)) result.readingEngine=value.readingEngine;
  /* 2026-11-29 long context (core/context-budget.cjs): up to 80 lines within a character budget; contextPrice is what the user pays per
     million input tokens, only for the estimate on the settings page; contextNotice: the reader still has to say once that the
     context grew from 4 to 40 lines */
  const budget = require('./context-budget.cjs');
  if (Number.isFinite(value.contextLines)) result.contextLines = Math.max(budget.LINES.min,Math.min(budget.LINES.max,Math.round(value.contextLines)));
  /* 2026-12-08 the previous lines are bounded in characters (contextChars); a contextTokens saved before then counted one per kana or
     kanji, so it is read as that many characters until the settings page saves contextChars. The old key stays in the file. */
  const chars = Number.isFinite(value.contextChars) ? value.contextChars : value.contextTokens;
  if (Number.isFinite(chars)) result.contextChars = Math.max(budget.CHARS.min,Math.min(budget.CHARS.max,Math.round(chars)));
  /* the game profile excerpt each request carries (core/game-memory.cjs excerpt); 0 sends none */
  if (Number.isFinite(value.memoryTokens)) result.memoryTokens = Math.max(0,Math.min(require('./game-memory.cjs').EXCERPT.maxTokens,Math.round(value.memoryTokens)));
  if (Number.isFinite(value.contextPrice) && value.contextPrice >= 0) result.contextPrice = Math.round(Math.min(1000,value.contextPrice)*100)/100;
  if (typeof value.contextNotice === 'boolean') result.contextNotice = value.contextNotice;
  if (typeof value.memoryComplete === 'boolean') result.memoryComplete = value.memoryComplete;
  // One bad field must not discard every other saved setting.
  if (typeof value.baseUrl === 'string') try { result.baseUrl = normalizeBase(value.baseUrl); } catch {}
  if (typeof value.model === 'string' && value.model.length < 201 && !/[\r\n]/.test(value.model)) result.model = value.model.trim();
  if(typeof value.themeColor==='string'&&/^#[0-9a-f]{6}$/i.test(value.themeColor))result.themeColor=value.themeColor;
  try { Object.assign(result,require('./lookup-models.cjs').cleanLookup(value)); }
  catch { const {lookupProfiles,...rest}=value; try { Object.assign(result,require('./lookup-models.cjs').cleanLookup(rest)); } catch {} }
  return result;
}
module.exports={cleanPreferences};
