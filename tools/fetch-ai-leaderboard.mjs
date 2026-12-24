// Fetches model rankings from the Artificial Analysis free Data API (v2) and writes a
// trimmed snapshot for the /ai-leaderboard/ page. Requires AA_API_KEY for fresh data.
// Sections that cannot be fetched fall back to the local or currently published snapshot,
// so a failed request never breaks the site build.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://artificialanalysis.ai/api/v2';
const PUBLISHED = 'https://stonefishy.github.io/ai-leaderboard/data.json';
const OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), '../source/ai-leaderboard/data.json');
const MAX_LANGUAGE_PAGES = 20;

const MEDIA = {
  text_to_image: '/media/text-to-image/models/free',
  image_editing: '/media/image-editing/models/free',
  text_to_video: '/media/text-to-video/models/free',
  image_to_video: '/media/image-to-video/models/free',
  text_to_video_audio: '/media/text-to-video-audio/models/free',
  image_to_video_audio: '/media/image-to-video-audio/models/free',
  text_to_speech: '/media/text-to-speech/models/free',
  speech_to_text: '/media/speech-to-text/models/free'
};

const key = process.env.AA_API_KEY;
const warn = message => console.warn(process.env.GITHUB_ACTIONS ? `::warning::${message}` : `Warning: ${message}`);
const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);

async function get(path) {
  const response = await fetch(API + path, {
    headers: { 'x-api-key': key, accept: 'application/json' },
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return response.json();
}

async function fetchLanguage() {
  const models = [];
  let version = null;
  for (let page = 1; page <= MAX_LANGUAGE_PAGES; page++) {
    const body = await get(`/language/models/free?page=${page}`);
    version = body.intelligence_index_version ?? version;
    for (const m of body.data || []) {
      const e = m.evaluations || {};
      const p = m.pricing || {};
      const v3 = m.performance_v3 || {};
      const legacy = m.performance || {};
      models.push({
        name: m.name,
        creator: m.model_creator?.name || '',
        color: m.model_creator?.color || null,
        release_date: m.release_date || null,
        intelligence: num(e.artificial_analysis_intelligence_index),
        engineering: num(e.artificial_analysis_engineering_index),
        finance: num(e.artificial_analysis_finance_and_accounting_index),
        economics: num(e.artificial_analysis_economics_index),
        legal: num(e.artificial_analysis_legal_index),
        healthcare: num(e.artificial_analysis_healthcare_and_medical_index),
        strategy: num(e.artificial_analysis_strategy_and_ops_index),
        cost_per_task: num(m.artificial_analysis_intelligence_index_cost?.cost_per_task?.total_cost),
        price_input: num(p.price_1m_input_tokens),
        price_output: num(p.price_1m_output_tokens),
        speed: num(v3.mean_output_tokens_per_second) ?? num(legacy.median_output_tokens_per_second),
        ttft: num(v3.mean_time_to_first_token_seconds) ?? num(legacy.median_time_to_first_token_seconds)
      });
    }
    if (!body.pagination?.has_more) break;
  }
  if (!models.length) throw new Error('language endpoint returned no models');
  return { intelligence_index_version: version, models };
}

async function fetchMedia(path) {
  const body = await get(path);
  const models = (body.data || []).map(m => ({
    name: m.name,
    creator: m.model_creator?.name || '',
    elo: num(m.elo),
    ci_95: num(m.ci_95),
    wer: num(m.aa_wer_index)
  }));
  if (!models.length) throw new Error(`${path} returned no models`);
  return models;
}

async function loadPrevious() {
  try {
    return JSON.parse(await readFile(OUTPUT, 'utf8'));
  } catch {}
  try {
    const response = await fetch(PUBLISHED, { signal: AbortSignal.timeout(30000) });
    if (response.ok) return await response.json();
  } catch {}
  return null;
}

const previous = await loadPrevious();
const snapshot = {
  source: 'https://artificialanalysis.ai/',
  updated_at: previous?.updated_at || null,
  language: previous?.language || null,
  media: { ...(previous?.media || {}) }
};
let fresh = 0;

if (!key) {
  warn('AA_API_KEY is not set; reusing the previous AI leaderboard snapshot.');
} else {
  try {
    snapshot.language = await fetchLanguage();
    fresh++;
  } catch (error) {
    warn(`Language models: ${error.message}`);
  }
  for (const [name, path] of Object.entries(MEDIA)) {
    try {
      snapshot.media[name] = await fetchMedia(path);
      fresh++;
    } catch (error) {
      warn(`${name}: ${error.message}`);
    }
  }
  if (fresh) snapshot.updated_at = new Date().toISOString();
}

if (!snapshot.language && !Object.keys(snapshot.media).length) {
  warn('No AI leaderboard data is available; the page will show an empty state.');
} else {
  await mkdir(dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, JSON.stringify(snapshot));
  console.log(`AI leaderboard: ${fresh} section(s) refreshed; wrote ${OUTPUT}`);
}
