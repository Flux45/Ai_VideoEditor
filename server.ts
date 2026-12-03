import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { InferenceClient } from '@huggingface/inference';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DIRECTOR_MODEL_ID = 'gemini-4-hydrogen';
const FAST_VISION_MODEL_ID = 'gemini-3.1-flash-lite';

async function withRateLimitRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE');
      if (!isRetryable || attempt >= maxRetries) {
        throw err;
      }
      const delayMs = 1500 * Math.pow(2, attempt) + Math.floor(Math.random() * 400);
      attempt++;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API authentication failed. Please verify your API key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit hit. Slowing down automatically—you can also pause or check quota in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: raw || 'Unexpected error communicating with the AI cinematography engine.',
  };
}

interface IncomingFrame {
  timestampSec: number;
  mimeType: string;
  data: string; // raw base64 without data: prefix
}

interface AnalyzeMediaBody {
  fileName: string;
  folderPath?: string;
  mediaType: 'video' | 'photo';
  durationSec: number;
  isContactSheet?: boolean;
  frameTimestamps?: number[];
  frames: IncomingFrame[];
}

interface AssetCatalogEntry {
  id: string;
  name: string;
  folderPath: string;
  type: 'video' | 'photo';
  duration: number;
  momentCategory: string;
  momentLabel: string;
  emotionTone: string;
  emotionIntensity: number;
  shotScale: string;
  cameraMovement: string;
  lightingMood: string;
  recommendedIn: number;
  recommendedOut: number;
  keyVisualCue: string;
  cinematographerNote: string;
}

interface AssembleShotsBody {
  prompt: string;
  pacing: 'slow-emotional' | 'cinematic-build' | 'upbeat-celebration';
  storyMoodFormat?: 'cinematic-love-story' | 'editorial-monograph' | 'intimate-vows' | 'euphoric-celebration';
  soundtrackMood?: string;
  targetDurationSec: number;
  aspectRatio: '16:9' | '2.39:1' | '9:16';
  assets: AssetCatalogEntry[];
}

type VideoProviderMode = 'auto' | 'pixabay' | 'pexels' | 'huggingface' | 'free-synth' | 'external';

interface GenerateShotBody {
  prompt: string;
  cameraMotion?: string;
  negativePrompt?: string;
  aspectRatio?: '16:9' | '2.39:1' | '9:16';
  durationSec?: number;
  providerMode?: VideoProviderMode;
}

interface FreeCinemaShotBlueprint {
  sceneTitle: string;
  atmosphere: 'fireworks' | 'petals' | 'sparklers' | 'bokeh-lights' | 'candlelight' | 'starlight-mist';
  palette: {
    skyTop: string;
    skyMid: string;
    skyBottom: string;
    horizonGlow: string;
    accentGlow: string;
    particleColor: string;
  };
  cameraPan: {
    startScale: number;
    endScale: number;
    panX: number;
    panY: number;
  };
  focalSubjectSvg: string;
  lightLeakIntensity: number;
  cinematographerNote: string;
}

interface VideoAdapterOutput {
  mode: 'video-buffer' | 'free-cinema-blueprint';
  videoBase64?: string;
  mimeType?: string;
  blueprint?: FreeCinemaShotBlueprint;
  durationSec: number;
  provider: string;
  credit?: string;
  sourceQuery?: string;
  fallbackNote?: string;
}

function getSafeHfModelId(): string {
  const raw = (process.env.HF_VIDEO_MODEL || 'Wan-AI/Wan2.2-TI2V-5B').trim();
  return /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(raw) ? raw : 'Wan-AI/Wan2.2-TI2V-5B';
}

function getVideoProviderAvailability() {
  return {
    pixabayConfigured: Boolean(process.env.PIXABAY_API_KEY?.trim()),
    pexelsConfigured: Boolean(process.env.PEXELS_API_KEY?.trim()),
    huggingfaceConfigured: Boolean(process.env.HF_TOKEN?.trim()),
    externalConfigured: Boolean(process.env.EXTERNAL_T2V_API_URL?.trim()),
    hfModel: getSafeHfModelId(),
  };
}

/**
 * Shared free-tier Gemini 3.1 Flash-Lite query distiller that turns a rich cinema shot prompt
 * into 3 concise 2-4 word search queries for Pixabay / Pexels real 4K/HD stock B-roll.
 */
async function distillCinemaSearchQueries(prompt: string): Promise<string[]> {
  let searchQueries: string[] = [];
  try {
    const ai = getGeminiClient();
    const qRes = await ai.models.generateContent({
      model: FAST_VISION_MODEL_ID,
      contents: `Convert this wedding cinematography shot prompt into 3 concise 2-4 word stock video search queries ordered from most specific to broader fallback.
Prompt: "${prompt.trim()}"
Examples: "palace fireworks night", "wedding sparklers", "luxury chandelier candlelight", "bride floral arch".`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            queries: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['queries'],
        },
      },
    });
    const parsedQ = JSON.parse((qRes.text ?? '{}').trim()) as { queries?: unknown };
    if (Array.isArray(parsedQ.queries)) {
      searchQueries = parsedQ.queries
        .map((q) => String(q || '').trim())
        .filter((q) => q.length >= 2)
        .slice(0, 3);
    }
  } catch {
    // Deterministic fallback keyword extraction if Gemini query helper is throttled
  }

  if (searchQueries.length === 0) {
    const words = prompt
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(
        (w) =>
          w.length > 3 &&
          !['cinematic', 'slow', 'motion', 'shot', 'anamorphic', 'bokeh', 'with', 'over', 'into', 'from', 'that'].includes(
            w
          )
      );
    searchQueries = [words.slice(0, 3).join(' ') || 'luxury wedding', 'wedding celebration'];
  }
  return searchQueries;
}

/**
 * Tier 1A (Instant Free Real 4K/HD Wedding B-Roll via Pixabay):
 * Uses PIXABAY_API_KEY (instant free key at pixabay.com/api/docs) and fetches an HD MP4 clip server-side.
 */
async function fetchPixabayCinemaShot(params: {
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  durationSec: number;
}): Promise<VideoAdapterOutput> {
  const apiKey = process.env.PIXABAY_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'PIXABAY_API_KEY is not configured. Sign in free at pixabay.com, open pixabay.com/api/docs to copy your instant key, and add PIXABAY_API_KEY in Settings > Secrets.'
    );
  }

  const searchQueries = await distillCinemaSearchQueries(params.prompt);

  type PixabayVideoVariant = {
    url?: string;
    width?: number;
    height?: number;
    size?: number;
  };
  type PixabayHit = {
    duration?: number;
    user?: string;
    videos?: {
      large?: PixabayVideoVariant;
      medium?: PixabayVideoVariant;
      small?: PixabayVideoVariant;
      tiny?: PixabayVideoVariant;
    };
  };

  for (const query of searchQueries) {
    const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&per_page=8&safesearch=true`;
    const res = await fetch(url);
    if (!res.ok) {
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        throw new Error('PIXABAY_API_KEY was rejected by Pixabay. Please verify your key from pixabay.com/api/docs.');
      }
      continue;
    }

    const payload = (await res.json()) as { hits?: PixabayHit[] };
    const hits = Array.isArray(payload.hits) ? payload.hits : [];

    for (const hit of hits) {
      const variants = [hit.videos?.medium, hit.videos?.large, hit.videos?.small, hit.videos?.tiny].filter(
        (v): v is PixabayVideoVariant => Boolean(v && v.url)
      );
      if (variants.length === 0) continue;

      // Prefer 720p-1080p MP4 under 20 MB for fast download and smooth 6GB GPU playback
      const chosen =
        variants.find((v) => (v.size || 0) <= 20 * 1024 * 1024 && (v.width || 0) >= 960) ||
        variants.find((v) => (v.size || 0) <= 24 * 1024 * 1024) ||
        variants[0];

      if (!chosen?.url) continue;

      let parsedLink: URL;
      try {
        parsedLink = new URL(chosen.url);
      } catch {
        continue;
      }
      if (
        parsedLink.protocol !== 'https:' ||
        !(parsedLink.hostname.endsWith('pixabay.com') || parsedLink.hostname.endsWith('vimeo.com'))
      ) {
        continue;
      }

      const vidResp = await fetch(parsedLink.toString());
      if (!vidResp.ok) continue;
      const arrBuf = await vidResp.arrayBuffer();
      if (arrBuf.byteLength === 0 || arrBuf.byteLength > 24 * 1024 * 1024) continue;

      const base64 = Buffer.from(arrBuf).toString('base64');
      const vidDur = Math.max(3, Math.min(12, Math.round(Number(hit.duration) || params.durationSec)));
      return {
        mode: 'video-buffer',
        videoBase64: base64,
        mimeType: 'video/mp4',
        durationSec: Math.min(vidDur, Math.max(params.durationSec, 5)),
        provider: 'Pixabay Real 4K/HD B-Roll (Free)',
        credit: hit.user ? `Pixabay · ${hit.user}` : 'Pixabay Free Cinema Stock',
        sourceQuery: query,
      };
    }
  }

  throw new Error(`No matching Pixabay stock footage found for "${searchQueries[0]}".`);
}

/**
 * Tier 1B (Free Real 4K Wedding B-Roll via Pexels): Uses PEXELS_API_KEY if user already has one.
 */
async function fetchPexelsCinemaShot(params: {
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  durationSec: number;
}): Promise<VideoAdapterOutput> {
  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'PEXELS_API_KEY is not configured. Use Pixabay (instant free key at pixabay.com/api/docs) or switch mode to Auto / Free AI Synth.'
    );
  }

  const searchQueries = await distillCinemaSearchQueries(params.prompt);

  const orientation = params.aspectRatio === '9:16' ? 'portrait' : 'landscape';

  type PexelsVideoFile = {
    link?: string;
    file_type?: string;
    quality?: string;
    width?: number;
    height?: number;
  };
  type PexelsVideoItem = {
    duration?: number;
    user?: { name?: string };
    video_files?: PexelsVideoFile[];
  };

  for (const query of searchQueries) {
    const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=${orientation}&per_page=8&size=medium`;
    const res = await fetch(url, {
      headers: { Authorization: apiKey },
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('PEXELS_API_KEY was rejected by Pexels. Please verify your free key from pexels.com/api.');
      }
      continue;
    }

    const payload = (await res.json()) as { videos?: PexelsVideoItem[] };
    const videos = Array.isArray(payload.videos) ? payload.videos : [];

    for (const vid of videos) {
      const mp4Files = (vid.video_files || []).filter(
        (f) => f.link && (!f.file_type || f.file_type.includes('mp4'))
      );
      if (mp4Files.length === 0) continue;

      // Prefer 720p-1080p HD MP4 so it downloads quickly and plays smoothly on 6GB VRAM laptops
      mp4Files.sort((a, b) => {
        const wa = Number(a.width) || 0;
        const wb = Number(b.width) || 0;
        const score = (w: number) => Math.abs(w - 1280) + (w > 1920 ? 1500 : 0);
        return score(wa) - score(wb);
      });

      const chosen = mp4Files[0];
      if (!chosen.link) continue;

      // Validate upstream video host for SSRF safety
      let parsedLink: URL;
      try {
        parsedLink = new URL(chosen.link);
      } catch {
        continue;
      }
      if (
        parsedLink.protocol !== 'https:' ||
        !(parsedLink.hostname.endsWith('pexels.com') || parsedLink.hostname.endsWith('vimeo.com'))
      ) {
        continue;
      }

      const vidResp = await fetch(parsedLink.toString());
      if (!vidResp.ok) continue;
      const arrBuf = await vidResp.arrayBuffer();
      // Keep clip under 24 MB for snappy browser Blob playback & Canvas export
      if (arrBuf.byteLength === 0 || arrBuf.byteLength > 24 * 1024 * 1024) continue;

      const base64 = Buffer.from(arrBuf).toString('base64');
      const vidDur = Math.max(3, Math.min(12, Math.round(Number(vid.duration) || params.durationSec)));
      return {
        mode: 'video-buffer',
        videoBase64: base64,
        mimeType: 'video/mp4',
        durationSec: Math.min(vidDur, Math.max(params.durationSec, 5)),
        provider: 'Pexels Real 4K/HD B-Roll (Free)',
        credit: vid.user?.name ? `Pexels · ${vid.user.name}` : 'Pexels Free Cinema Stock',
        sourceQuery: query,
      };
    }
  }

  throw new Error(`No matching Pexels stock footage found for "${searchQueries[0]}".`);
}

/**
 * Tier 2 (Free Open-Source Neural Text-to-Video): Uses official @huggingface/inference InferenceClient
 * with provider: 'auto' (routes automatically via Hugging Face Inference Providers using the user's fine-grained HF_TOKEN).
 */
async function generateHuggingFaceVideoShot(params: {
  fullCinematicPrompt: string;
  negativePrompt: string;
  durationSec: number;
}): Promise<VideoAdapterOutput> {
  const hfToken = process.env.HF_TOKEN?.trim();
  if (!hfToken) {
    throw new Error(
      'HF_TOKEN is not configured. Create a fine-grained token at huggingface.co/settings/tokens and add HF_TOKEN in Settings > Secrets, or switch mode to Auto / Free AI Synth.'
    );
  }

  const primaryModel = getSafeHfModelId();
  const candidateModels = Array.from(
    new Set([
      primaryModel,
      'Wan-AI/Wan2.2-TI2V-5B',
      'Lightricks/LTX-Video-0.9.8-13B-distilled',
      'Wan-AI/Wan2.1-T2V-14B',
    ])
  );

  const client = new InferenceClient(hfToken);
  let lastError = 'Hugging Face Inference Providers unavailable.';

  for (const modelId of candidateModels) {
    try {
      const videoBlob = await client.textToVideo({
        model: modelId,
        inputs: params.fullCinematicPrompt,
        provider: 'auto',
        parameters: params.negativePrompt
          ? {
              negative_prompt: [params.negativePrompt],
            }
          : undefined,
      });

      const arrBuf = await videoBlob.arrayBuffer();
      if (arrBuf.byteLength === 0) {
        lastError = `${modelId} returned an empty video stream.`;
        continue;
      }

      const mimeType = videoBlob.type && videoBlob.type.startsWith('video/') ? videoBlob.type : 'video/mp4';
      return {
        mode: 'video-buffer',
        videoBase64: Buffer.from(arrBuf).toString('base64'),
        mimeType,
        durationSec: params.durationSec,
        provider: `Hugging Face Open-Source (${modelId})`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastError = `${modelId}: ${msg.slice(0, 180)}`;
      // If token lacks Inference permission or monthly free credits are exhausted, stop trying other models immediately
      if (/401|402|403|unauthorized|payment required|credit|permission/i.test(msg)) {
        throw new Error(`Hugging Face (${modelId}): ${msg.slice(0, 220)}`);
      }
    }
  }

  throw new Error(`Hugging Face open-source T2V failed (${lastError})`);
}

/**
 * Pluggable 3-Tier Free Text-to-Video & B-Roll Adapter:
 * - 'auto': External Colab/ComfyUI URL (if configured) -> Pexels Free Real 4K/HD B-Roll (if PEXELS_API_KEY set)
 *           -> Hugging Face Open-Source LTX-Video/Wan (if HF_TOKEN set) -> Built-in Free Gemini 4 Flash Synth.
 * - Explicit modes: 'pexels', 'huggingface', 'free-synth', 'external'.
 */
async function generateVideoAdapter(params: {
  prompt: string;
  cameraMotion: string;
  negativePrompt: string;
  aspectRatio: '16:9' | '2.39:1' | '9:16';
  durationSec: number;
  providerMode?: VideoProviderMode;
}): Promise<VideoAdapterOutput> {
  const envProvider = (process.env.VIDEO_PROVIDER || 'auto').toLowerCase().trim();
  const requestedMode: VideoProviderMode =
    params.providerMode && params.providerMode !== 'auto'
      ? params.providerMode
      : envProvider === 'pixabay'
      ? 'pixabay'
      : envProvider === 'pexels'
      ? 'pexels'
      : envProvider === 'huggingface'
      ? 'huggingface'
      : envProvider === 'gemini-free-scene' || envProvider === 'free-synth'
      ? 'free-synth'
      : envProvider === 'wan-2.2' || envProvider === 'ltx-video' || envProvider === 'external'
      ? 'external'
      : 'auto';

  const clampedDur = Math.max(3, Math.min(8, Math.round(Number(params.durationSec) || 4.5)));
  const targetAspect: '16:9' | '9:16' = params.aspectRatio === '9:16' ? '9:16' : '16:9';

  const fullCinematicPrompt = [
    `Luxury wedding cinematography: ${params.prompt.trim()}.`,
    params.cameraMotion ? `Camera movement & lens: ${params.cameraMotion.trim()}.` : '',
    params.negativePrompt ? `Avoid: ${params.negativePrompt.trim()}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  let fallbackNote: string | undefined;

  // 0. Optional self-hosted open-source GPU endpoint (Google Colab T4 / ComfyUI tunnel)
  if (
    (requestedMode === 'external' || requestedMode === 'auto') &&
    process.env.EXTERNAL_T2V_API_URL?.trim()
  ) {
    try {
      const extRes = await fetch(process.env.EXTERNAL_T2V_API_URL.trim(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.EXTERNAL_T2V_API_KEY
            ? { Authorization: `Bearer ${process.env.EXTERNAL_T2V_API_KEY}` }
            : {}),
        },
        body: JSON.stringify({
          prompt: fullCinematicPrompt,
          negative_prompt: params.negativePrompt,
          camera_motion: params.cameraMotion,
          aspect_ratio: targetAspect,
          duration_sec: clampedDur,
        }),
      });

      if (!extRes.ok) {
        const errText = await extRes.text();
        throw new Error(`External GPU T2V failed (${extRes.status}): ${errText.slice(0, 160)}`);
      }
      const extData = (await extRes.json()) as {
        videoBase64?: string;
        data?: string;
        videoUrl?: string;
        mimeType?: string;
      };
      let base64 = extData.videoBase64 || extData.data || '';
      if (!base64 && extData.videoUrl) {
        const vidFetch = await fetch(extData.videoUrl);
        const buf = Buffer.from(await vidFetch.arrayBuffer());
        base64 = buf.toString('base64');
      }
      if (!base64) {
        throw new Error('External GPU T2V returned an empty video payload.');
      }
      return {
        mode: 'video-buffer',
        videoBase64: base64,
        mimeType: extData.mimeType || 'video/mp4',
        durationSec: clampedDur,
        provider: 'External Open-Source GPU (Colab / ComfyUI)',
      };
    } catch (extErr) {
      if (requestedMode === 'external') throw extErr;
      fallbackNote = `External GPU unreachable (${extErr instanceof Error ? extErr.message : 'error'}); fell back automatically.`;
    }
  }

  // 1A. Tier 1A: Pixabay Instant Free Real 4K/HD Wedding B-Roll
  if (requestedMode === 'pixabay' || (requestedMode === 'auto' && process.env.PIXABAY_API_KEY?.trim())) {
    try {
      return await fetchPixabayCinemaShot({
        prompt: params.prompt,
        aspectRatio: targetAspect,
        durationSec: clampedDur,
      });
    } catch (pixabayErr) {
      if (requestedMode === 'pixabay') throw pixabayErr;
      fallbackNote = `Pixabay fallback (${pixabayErr instanceof Error ? pixabayErr.message : 'no match'})`;
    }
  }

  // 1B. Tier 1B: Pexels Free Real 4K/HD Wedding B-Roll
  if (requestedMode === 'pexels' || (requestedMode === 'auto' && process.env.PEXELS_API_KEY?.trim())) {
    try {
      return await fetchPexelsCinemaShot({
        prompt: params.prompt,
        aspectRatio: targetAspect,
        durationSec: clampedDur,
      });
    } catch (pexelsErr) {
      if (requestedMode === 'pexels') throw pexelsErr;
      fallbackNote = `Pexels fallback (${pexelsErr instanceof Error ? pexelsErr.message : 'no match'})`;
    }
  }

  // 2. Tier 2: Hugging Face Free Open-Source Neural Text-to-Video (LTX-Video / Wan)
  if (requestedMode === 'huggingface' || (requestedMode === 'auto' && process.env.HF_TOKEN?.trim())) {
    try {
      return await generateHuggingFaceVideoShot({
        fullCinematicPrompt,
        negativePrompt: params.negativePrompt,
        durationSec: clampedDur,
      });
    } catch (hfErr) {
      if (requestedMode === 'huggingface') throw hfErr;
      fallbackNote = `Hugging Face fallback (${hfErr instanceof Error ? hfErr.message : 'unavailable'})`;
    }
  }

  // 3. Tier 3 (Zero-Key Guaranteed Default): Free-Tier Gemini 4 Flash ('gemini-4-hydrogen') Cinematic B-Roll Scene Director
  const ai = getGeminiClient();
  const svgWidth = targetAspect === '9:16' ? 720 : 1280;
  const svgHeight = targetAspect === '9:16' ? 1280 : 720;

  const sceneDesignPrompt = `Design an atmospheric luxury wedding B-roll motion-graphics scene for this shot prompt:
Prompt: "${params.prompt.trim()}"
Camera Motion: "${params.cameraMotion || 'Slow 85mm push-in'}"
Canvas Size: ${svgWidth}x${svgHeight}

Return strict JSON matching the schema:
1. Choose rich, filmic hex colors for \`palette\` (Kodak 2383 warm golden dusk, royal midnight twilight, rose-gold sunset, or candlelit amber).
2. Choose the best matching \`atmosphere\`:
   - "fireworks" for palace fireworks, grand finale, night sky celebrations
   - "petals" for floral arch, aisle, garden, rose petals, bridal walk
   - "sparklers" for sparkler exit, first dance, reception celebration
   - "candlelight" for chandeliers, tablescape, vows, mirror reveal, intimate interior
   - "bokeh-lights" for golden hour portraits, champagne tower, fairy lights
   - "starlight-mist" for twilight lake, architectural silhouette, dreamy establishing shot
3. For \`focalSubjectSvg\`, output a clean, self-contained valid SVG string (\`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgWidth} ${svgHeight}" width="${svgWidth}" height="${svgHeight}">...</svg>\`) with transparent background that illustrates the foreground/midground architectural & romantic silhouettes/forms requested in the prompt (e.g., ornate heritage palace domes & arches, floral garland frame, antique mirror border, draped silk curtains, candlelit archway, or couple silhouette) using layered semi-transparent paths, soft radial/linear gradients, and subtle golden highlights. Keep the SVG under 3500 characters, NO external URLs, NO <script> tags, NO text elements.
4. Set \`cameraPan\` to match "${params.cameraMotion || 'Slow 85mm push-in'}" (e.g., startScale 1.0 to endScale 1.14 for push-in, or panX -0.06 to 0.06 for gimbal glide).`;

  const runSceneModel = (modelId: string, thinkingLvl: ThinkingLevel) =>
    ai.models.generateContent({
      model: modelId,
      contents: sceneDesignPrompt,
      config: {
        systemInstruction:
          'You are a luxury wedding cinematography art director and vector matte painter. Return valid JSON strictly matching the schema.',
        thinkingConfig: { thinkingLevel: thinkingLvl },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sceneTitle: { type: Type.STRING },
            atmosphere: {
              type: Type.STRING,
              description: 'One of: fireworks, petals, sparklers, bokeh-lights, candlelight, starlight-mist',
            },
            palette: {
              type: Type.OBJECT,
              properties: {
                skyTop: { type: Type.STRING },
                skyMid: { type: Type.STRING },
                skyBottom: { type: Type.STRING },
                horizonGlow: { type: Type.STRING },
                accentGlow: { type: Type.STRING },
                particleColor: { type: Type.STRING },
              },
              required: ['skyTop', 'skyMid', 'skyBottom', 'horizonGlow', 'accentGlow', 'particleColor'],
            },
            cameraPan: {
              type: Type.OBJECT,
              properties: {
                startScale: { type: Type.NUMBER },
                endScale: { type: Type.NUMBER },
                panX: { type: Type.NUMBER },
                panY: { type: Type.NUMBER },
              },
              required: ['startScale', 'endScale', 'panX', 'panY'],
            },
            focalSubjectSvg: { type: Type.STRING },
            lightLeakIntensity: { type: Type.NUMBER },
            cinematographerNote: { type: Type.STRING },
          },
          required: [
            'sceneTitle',
            'atmosphere',
            'palette',
            'cameraPan',
            'focalSubjectSvg',
            'lightLeakIntensity',
            'cinematographerNote',
          ],
        },
      },
    });

  let response;
  try {
    response = await withRateLimitRetry(() => runSceneModel(DIRECTOR_MODEL_ID, ThinkingLevel.LOW));
  } catch (primaryErr) {
    response = await withRateLimitRetry(() =>
      runSceneModel(FAST_VISION_MODEL_ID, ThinkingLevel.MINIMAL)
    ).catch(() => {
      throw primaryErr;
    });
  }

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Partial<FreeCinemaShotBlueprint>;

  const allowedAtmospheres = [
    'fireworks',
    'petals',
    'sparklers',
    'bokeh-lights',
    'candlelight',
    'starlight-mist',
  ] as const;
  const atmosphere = allowedAtmospheres.includes(parsed.atmosphere as typeof allowedAtmospheres[number])
    ? (parsed.atmosphere as FreeCinemaShotBlueprint['atmosphere'])
    : 'bokeh-lights';

  const safeHex = (val: unknown, fallback: string) =>
    typeof val === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(val.trim()) ? val.trim() : fallback;

  const rawSvg = typeof parsed.focalSubjectSvg === 'string' ? parsed.focalSubjectSvg.trim() : '';
  const sanitizedSvg =
    rawSvg.startsWith('<svg') && !/<script|on\w+\s*=|javascript:/i.test(rawSvg) ? rawSvg : '';

  const blueprint: FreeCinemaShotBlueprint = {
    sceneTitle:
      typeof parsed.sceneTitle === 'string' && parsed.sceneTitle.trim()
        ? parsed.sceneTitle.trim().slice(0, 48)
        : params.prompt.trim().slice(0, 42),
    atmosphere,
    palette: {
      skyTop: safeHex(parsed.palette?.skyTop, '#0d0a1a'),
      skyMid: safeHex(parsed.palette?.skyMid, '#2a1628'),
      skyBottom: safeHex(parsed.palette?.skyBottom, '#6b3329'),
      horizonGlow: safeHex(parsed.palette?.horizonGlow, '#f59e0b'),
      accentGlow: safeHex(parsed.palette?.accentGlow, '#fb7185'),
      particleColor: safeHex(parsed.palette?.particleColor, '#fde68a'),
    },
    cameraPan: {
      startScale: Math.max(1.0, Math.min(1.25, Number(parsed.cameraPan?.startScale) || 1.02)),
      endScale: Math.max(1.02, Math.min(1.3, Number(parsed.cameraPan?.endScale) || 1.15)),
      panX: Math.max(-0.12, Math.min(0.12, Number(parsed.cameraPan?.panX) || 0.03)),
      panY: Math.max(-0.1, Math.min(0.1, Number(parsed.cameraPan?.panY) || -0.02)),
    },
    focalSubjectSvg: sanitizedSvg,
    lightLeakIntensity: Math.max(0.15, Math.min(0.85, Number(parsed.lightLeakIntensity) || 0.45)),
    cinematographerNote:
      typeof parsed.cinematographerNote === 'string' && parsed.cinematographerNote.trim()
        ? parsed.cinematographerNote.trim().slice(0, 220)
        : `Free-tier Gemini 4 Flash cinematic B-roll matte synthesized for "${params.prompt.trim().slice(0, 60)}".`,
  };

  return {
    mode: 'free-cinema-blueprint',
    blueprint,
    durationSec: clampedDur,
    provider: `${DIRECTOR_MODEL_ID} (Free Cinema Synth)`,
    fallbackNote,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      visionModel: FAST_VISION_MODEL_ID,
      directorModel: DIRECTOR_MODEL_ID,
      videoModel: `${DIRECTOR_MODEL_ID} (free-cinema-synth)`,
      providers: getVideoProviderAvailability(),
    });
  });

  app.get('/api/video-providers', (_req, res) => {
    res.json(getVideoProviderAvailability());
  });

  // 1. Fast High-Detail Multimodal Analysis of a wedding video contact sheet or photo
  app.post('/api/gemini/analyze-media', async (req, res) => {
    try {
      const body = req.body as AnalyzeMediaBody;
      if (!body || typeof body.fileName !== 'string' || !Array.isArray(body.frames) || body.frames.length === 0) {
        res.status(400).json({ error: 'Missing required fileName or frames array.' });
        return;
      }

      const validFrames = body.frames
        .slice(0, 4)
        .filter((f) => f && typeof f.data === 'string' && f.data.length > 0 && typeof f.mimeType === 'string');

      if (validFrames.length === 0) {
        res.status(400).json({ error: 'No valid image frames provided for analysis.' });
        return;
      }

      const ai = getGeminiClient();

      const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
      for (const frame of validFrames) {
        const cleanBase64 = frame.data.includes(',') ? frame.data.split(',')[1] : frame.data;
        parts.push({
          inlineData: {
            mimeType: frame.mimeType || 'image/jpeg',
            data: cleanBase64,
          },
        });
      }

      const duration = Math.max(1, Number(body.durationSec) || 5);
      const timestampsSource =
        Array.isArray(body.frameTimestamps) && body.frameTimestamps.length > 0
          ? body.frameTimestamps
          : validFrames.map((f) => Number(f.timestampSec || 0));
      const timestampsList = timestampsSource.map((t) => `${Number(t).toFixed(1)}s`).join(', ');
      const layoutHint = body.isContactSheet
        ? 'The attached image is a chronological 2x2 HD cinema contact sheet (top-left, top-right, bottom-left, bottom-right) with exact timestamps burned into each corner.'
        : 'Inspect the attached high-resolution wedding frame.';

      parts.push({
        text: `Analyze this wedding ${body.mediaType} from an external camera drive.
${layoutHint}
File: ${body.fileName}
Folder: ${body.folderPath || 'External Drive'}
Total Duration: ${duration.toFixed(1)}s
Chronological Timestamps: [${timestampsList}]

As a luxury wedding cinematographer, return concise grounded JSON:
1. Closest momentCategory from: "Venue & Establishing", "Getting Ready", "Bridal Entry", "Ceremony & Vows", "Ring Exchange", "First Kiss", "Couple Portraits", "Reception & First Dance", "Candid Guests", "Unclassified".
2. Emotion tone & emotionIntensity (1-100) based on genuine expressions/energy.
3. Shot scale, camera movement across timestamps, lighting mood, and optimal recommendedIn/recommendedOut within 0 to ${duration.toFixed(1)}s.`,
      });

      const runAnalyzeWithModel = (modelId: string, thinkingLvl: ThinkingLevel) =>
        ai.models.generateContent({
          model: modelId,
          contents: { parts },
          config: {
            systemInstruction:
              'You are an elite wedding cinematographer. Return fast, accurate visual analysis strictly matching the JSON schema.',
            thinkingConfig: { thinkingLevel: thinkingLvl },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                momentCategory: {
                  type: Type.STRING,
                  description:
                    'One of: Venue & Establishing, Getting Ready, Bridal Entry, Ceremony & Vows, Ring Exchange, First Kiss, Couple Portraits, Reception & First Dance, Candid Guests, Unclassified',
                },
                momentLabel: {
                  type: Type.STRING,
                  description: 'Short evocative 2-5 word title for the wedding moment captured.',
                },
                emotionTone: {
                  type: Type.STRING,
                  description: 'Primary emotional quality in 1-2 words, e.g., Tearful Joy, Radiant Anticipation, Romantic Climax, Serene Grandeur.',
                },
                emotionIntensity: {
                  type: Type.INTEGER,
                  description: 'Emotional resonance score from 1 to 100.',
                },
                shotScale: {
                  type: Type.STRING,
                  description: 'Framing scale such as Aerial Establishing, Medium Tracking, Intimate Close-Up, Macro Detail.',
                },
                cameraMovement: {
                  type: Type.STRING,
                  description: 'Inferred or recommended camera motion such as Slow Push-In, Gimbal Glide, Static Portrait, Gentle Pan.',
                },
                lightingMood: {
                  type: Type.STRING,
                  description: 'Observed lighting such as Golden Hour Backlight, Warm Candlelight, Sparkler Night Glow.',
                },
                recommendedIn: {
                  type: Type.NUMBER,
                  description: 'Recommended start trim time in seconds.',
                },
                recommendedOut: {
                  type: Type.NUMBER,
                  description: 'Recommended end trim time in seconds.',
                },
                keyVisualCue: {
                  type: Type.STRING,
                  description: 'One concrete visual detail observed in the frame.',
                },
                cinematographerNote: {
                  type: Type.STRING,
                  description: '1 concise sentence on how this clip anchors the wedding story arc.',
                },
              },
              required: [
                'momentCategory',
                'momentLabel',
                'emotionTone',
                'emotionIntensity',
                'shotScale',
                'cameraMovement',
                'lightingMood',
                'recommendedIn',
                'recommendedOut',
                'keyVisualCue',
                'cinematographerNote',
              ],
            },
          },
        });

      let response;
      try {
        response = await withRateLimitRetry(() =>
          runAnalyzeWithModel(FAST_VISION_MODEL_ID, ThinkingLevel.MINIMAL)
        );
      } catch (primaryErr) {
        response = await withRateLimitRetry(() =>
          runAnalyzeWithModel(DIRECTOR_MODEL_ID, ThinkingLevel.LOW)
        ).catch(() => {
          throw primaryErr;
        });
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

      // Clamp In/Out safely to media duration
      const recIn = Math.max(0, Math.min(duration - 0.5, Number(parsed.recommendedIn) || 0));
      const recOutRaw = Number(parsed.recommendedOut) || Math.min(duration, recIn + 4);
      const recOut = Math.max(recIn + 0.8, Math.min(duration, recOutRaw));

      res.json({
        analysis: {
          ...parsed,
          emotionIntensity: Math.max(1, Math.min(100, Math.round(Number(parsed.emotionIntensity) || 75))),
          recommendedIn: Number(recIn.toFixed(1)),
          recommendedOut: Number(recOut.toFixed(1)),
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Creative AI Cinematographer & Hybrid T2V Storyboard Director Endpoint
  app.post('/api/gemini/assemble-shots', async (req, res) => {
    try {
      const body = req.body as AssembleShotsBody;
      if (!body || typeof body.prompt !== 'string' || !body.prompt.trim()) {
        res.status(400).json({ error: 'Please provide a cinematography prompt describing the shots you want.' });
        return;
      }
      if (!Array.isArray(body.assets) || body.assets.length === 0) {
        res.status(400).json({ error: 'No media assets available in the Media Pool to assemble.' });
        return;
      }

      const ai = getGeminiClient();
      const targetDuration = Math.max(10, Math.min(180, Number(body.targetDurationSec) || 35));
      const storyMoodFormat = body.storyMoodFormat || 'cinematic-love-story';
      const catalogJson = JSON.stringify(
        body.assets.slice(0, 60).map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          duration: a.duration,
          momentCategory: a.momentCategory,
          momentLabel: a.momentLabel,
          emotionTone: a.emotionTone,
          emotionIntensity: a.emotionIntensity,
          shotScale: a.shotScale,
          lightingMood: a.lightingMood,
          recommendedIn: a.recommendedIn,
          recommendedOut: a.recommendedOut,
          keyVisualCue: a.keyVisualCue,
        })),
        null,
        2
      );

      const assemblePrompt = `Director Prompt: "${body.prompt.trim()}"
Storyboard Mood Format: ${storyMoodFormat}
Pacing Style: ${body.pacing}
Target Reel Duration: ~${targetDuration} seconds
Delivery Aspect Ratio: ${body.aspectRatio}

Available Analyzed Wedding Media Catalog from External Drive:
${catalogJson}

Act as an award-winning luxury wedding film director and cinematographer. Do NOT just paste blunt clips together. Direct a deeply emotional, multi-act storyboard sequence with expressive wedding typography overlays, dynamic speed ramps, luxury wedding-reel transitions, and a synchronized musical score curve.
Directing Rules:
1. Structure the sequence into clear narrative acts via \`chapterBeat\` (e.g., "Act I · Golden Hour Prelude", "Act II · Breathless Anticipation", "Act III · Sacred Vows", "Act IV · Euphoric Climax", "Act V · Twilight Celebration").
2. Tag each beat with an evocative 2-word \`moodTag\` (e.g., "Serene Wonder", "Tearful Reverence", "Euphoric Peak").
3. Hybrid Text-to-Video (T2V) Awareness (\`sourceType\`):
   - Use \`sourceType: "media-pool"\` with an exact \`assetId\` from the catalog above whenever a matching clip exists.
   - If the Media Pool is missing a key visual specifically requested in the Director Prompt (e.g., aerial palace fireworks, dramatic mirror reveal, champagne tower pour, luxury drone transition, or specific B-roll), insert 1 or 2 \`sourceType: "ai-generated"\` shots with:
     * \`assetId\`: \`"ai-gen-1"\`, \`"ai-gen-2"\`, etc.
     * \`generationPrompt\`: detailed 4K cinematic text-to-video prompt including lighting, subject, lens, and framing.
     * \`cameraMotion\`: e.g., \`"Slow 85mm push-in"\`, \`"180-degree slow-mo orbit"\`, \`"Gimbal glide"\`.
     * \`negativePrompt\`: artifacts to avoid (e.g., \`"blurry face, extra limbs, flickering, distorted hands"\`).
   - For \`"media-pool"\` shots, set \`generationPrompt: ""\`, \`cameraMotion: "Natural camera motion"\`, \`negativePrompt: ""\`.
4. Wedding-Reel Transitions (\`transitionType\`):
   - Choose purposefully from: \`"light-leak-flash"\` (warm golden/amber flare bloom on romantic peaks), \`"whip-pan"\` (fast kinetic horizontal blur into upbeat/climax cuts), \`"white-haze-fade"\` (ethereal bridal glow), \`"blur-wipe"\` (dreamy Gaussian defocus bridge), \`"cross-dissolve"\`, \`"hard-cut"\`, or \`"dip-to-black"\` (only on final closing shot).
5. Cinematic Speed Ramps (\`speedRamp\`):
   - Choose purposefully from: \`"fast-to-slow"\` (2.0x entry easing into 0.5x emotional hold), \`"slow-to-fast"\` (0.6x ramping to 2.0x to launch into a whip-pan or next cut), \`"slow-mo-50"\` (dreamlike constant 0.5x), \`"beat-ramp"\` (1.8x rhythmic pulse on music beat then 1.0x), or \`"none"\`.
6. Design wedding typography overlays that highlight emotions:
   - \`overlayKicker\`: short upper label (e.g., "THE VOWS", "GOLDEN HOUR", "FOREVER BEGINS", or "" when pure visual breathing room is best).
   - \`captionOverlay\`: poetic emotional wedding line or quote (3 to 8 words, or "" on ~25% of shots for visual breathing room).
   - \`overlayStyle\`: "center-title-card", "editorial-serif", "minimal-sub", or "none".
   - \`overlayPosition\`: "center", "lower-third", or "top-left".
7. Sculpt \`audioIntensity\` (0.4 to 1.0) across shots and choose fitting \`soundtrackMood\` ("acoustic-piano-strings", "warm-cello-ambient", "ethereal-harp-pads", or "euphoric-celebration-pulse") and \`suggestedLut\` ("kodak-2383", "airy-editorial", "moody-anamorphic", or "natural").`;

      const runAssembleWithModel = (modelId: string, thinkingLvl: ThinkingLevel) =>
        ai.models.generateContent({
          model: modelId,
          contents: assemblePrompt,
          config: {
            systemInstruction:
              'You are a world-class wedding film director and storyboard editor. Use valid catalog assetIds for media-pool shots, or insert ai-generated shots (ai-gen-<index>) with detailed generationPrompt when the prompt requests missing B-roll. Return strict JSON matching the schema.',
            thinkingConfig: { thinkingLevel: thinkingLvl },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reelTitle: {
                  type: Type.STRING,
                  description: 'Evocative editorial title for the directed wedding film.',
                },
                storyArcSummary: {
                  type: Type.STRING,
                  description: '2-sentence director treatment describing the multi-act emotional arc, speed ramps, transitions, and musical crescendo.',
                },
                musicMoodSuggestion: {
                  type: Type.STRING,
                  description: 'Specific musical score cue and tempo (e.g., Felt Piano & Warm Cello Swell at 72 BPM cresting on Act IV).',
                },
                soundtrackMood: {
                  type: Type.STRING,
                  description: 'One of: acoustic-piano-strings, warm-cello-ambient, ethereal-harp-pads, euphoric-celebration-pulse',
                },
                suggestedLut: {
                  type: Type.STRING,
                  description: 'One of: kodak-2383, airy-editorial, moody-anamorphic, natural',
                },
                shots: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sourceType: {
                        type: Type.STRING,
                        description: 'One of: media-pool, ai-generated',
                      },
                      assetId: {
                        type: Type.STRING,
                        description: 'Exact id from the media catalog for media-pool shots, or ai-gen-<index> for ai-generated shots.',
                      },
                      inPoint: {
                        type: Type.NUMBER,
                        description: 'Trim start point in seconds.',
                      },
                      outPoint: {
                        type: Type.NUMBER,
                        description: 'Trim end point in seconds.',
                      },
                      transitionType: {
                        type: Type.STRING,
                        description:
                          'One of: cross-dissolve, hard-cut, dip-to-black, light-leak-flash, whip-pan, white-haze-fade, blur-wipe',
                      },
                      speedRamp: {
                        type: Type.STRING,
                        description:
                          'One of: none, fast-to-slow, slow-to-fast, slow-mo-50, beat-ramp',
                      },
                      generationPrompt: {
                        type: Type.STRING,
                        description:
                          'Detailed 4K cinematic text-to-video prompt including lighting, subject, and framing when sourceType is ai-generated, or empty string.',
                      },
                      cameraMotion: {
                        type: Type.STRING,
                        description:
                          'Camera movement such as Slow 85mm push-in, 180-degree slow-mo orbit, or Gimbal glide.',
                      },
                      negativePrompt: {
                        type: Type.STRING,
                        description:
                          'Artifacts to avoid when sourceType is ai-generated (e.g. blurry face, extra limbs, flickering).',
                      },
                      motionEffect: {
                        type: Type.STRING,
                        description: 'One of: ken-burns-zoom-in, ken-burns-pan-right, ken-burns-zoom-out, none',
                      },
                      chapterBeat: {
                        type: Type.STRING,
                        description: 'Storyboard act & chapter name, e.g., Act I · Golden Hour Prelude',
                      },
                      moodTag: {
                        type: Type.STRING,
                        description: '2-word emotional mood tag, e.g., Tearful Reverence',
                      },
                      overlayKicker: {
                        type: Type.STRING,
                        description: 'Short 1-3 word kicker above caption, e.g., THE VOWS, or empty string.',
                      },
                      captionOverlay: {
                        type: Type.STRING,
                        description: 'Poetic wedding text overlay or emotional vow line (max 8 words), or empty string.',
                      },
                      overlayStyle: {
                        type: Type.STRING,
                        description: 'One of: editorial-serif, center-title-card, minimal-sub, none',
                      },
                      overlayPosition: {
                        type: Type.STRING,
                        description: 'One of: lower-third, center, top-left',
                      },
                      playbackSpeed: {
                        type: Type.NUMBER,
                        description: 'One of: 0.75 (slow-motion), 1.0 (normal), 1.25 (upbeat)',
                      },
                      audioIntensity: {
                        type: Type.NUMBER,
                        description: 'Soundtrack swell level from 0.4 to 1.0 for this beat.',
                      },
                      directorRationale: {
                        type: Type.STRING,
                        description: 'Director note explaining why this shot, transition, speed ramp, and music swell work together.',
                      },
                    },
                    required: [
                      'sourceType',
                      'assetId',
                      'inPoint',
                      'outPoint',
                      'transitionType',
                      'speedRamp',
                      'generationPrompt',
                      'cameraMotion',
                      'negativePrompt',
                      'motionEffect',
                      'chapterBeat',
                      'moodTag',
                      'overlayKicker',
                      'captionOverlay',
                      'overlayStyle',
                      'overlayPosition',
                      'playbackSpeed',
                      'audioIntensity',
                      'directorRationale',
                    ],
                  },
                },
              },
              required: [
                'reelTitle',
                'storyArcSummary',
                'musicMoodSuggestion',
                'soundtrackMood',
                'suggestedLut',
                'shots',
              ],
            },
          },
        });

      let response;
      try {
        response = await withRateLimitRetry(() =>
          runAssembleWithModel(FAST_VISION_MODEL_ID, ThinkingLevel.MINIMAL)
        );
      } catch (primaryErr) {
        response = await withRateLimitRetry(() =>
          runAssembleWithModel(DIRECTOR_MODEL_ID, ThinkingLevel.LOW)
        ).catch(() => {
          throw primaryErr;
        });
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

      const assetMap = new Map(body.assets.map((a) => [a.id, a]));
      const allowedTransitions = [
        'cross-dissolve',
        'hard-cut',
        'dip-to-black',
        'light-leak-flash',
        'whip-pan',
        'white-haze-fade',
        'blur-wipe',
      ];
      const allowedSpeedRamps = [
        'none',
        'fast-to-slow',
        'slow-to-fast',
        'slow-mo-50',
        'beat-ramp',
      ];
      const allowedMotions = ['ken-burns-zoom-in', 'ken-burns-pan-right', 'ken-burns-zoom-out', 'none'];
      const allowedOverlayStyles = ['editorial-serif', 'center-title-card', 'minimal-sub', 'none'];
      const allowedOverlayPositions = ['lower-third', 'center', 'top-left'];
      const allowedSoundtracks = [
        'acoustic-piano-strings',
        'warm-cello-ambient',
        'ethereal-harp-pads',
        'euphoric-celebration-pulse',
      ];
      const allowedLuts = ['natural', 'kodak-2383', 'airy-editorial', 'moody-anamorphic'];

      const validShots = (Array.isArray(parsed.shots) ? parsed.shots : [])
        .filter((s: { assetId?: string; sourceType?: string; generationPrompt?: string }) => {
          if (!s) return false;
          const isAiGen =
            s.sourceType === 'ai-generated' ||
            (typeof s.assetId === 'string' && s.assetId.startsWith('ai-gen-')) ||
            (typeof s.generationPrompt === 'string' &&
              s.generationPrompt.trim().length > 12 &&
              (!s.assetId || !assetMap.has(s.assetId)));
          if (isAiGen) return true;
          return typeof s.assetId === 'string' && assetMap.has(s.assetId);
        })
        .map((s: Record<string, unknown>, idx: number) => {
          const rawId = typeof s.assetId === 'string' ? s.assetId : '';
          const isAiGenerated =
            s.sourceType === 'ai-generated' ||
            rawId.startsWith('ai-gen-') ||
            !assetMap.has(rawId);

          const asset = !isAiGenerated ? assetMap.get(rawId)! : null;
          const maxDur = asset ? Math.max(2, asset.duration || 5) : 10;
          let inPt = isAiGenerated ? 0 : Math.max(0, Math.min(maxDur - 1, Number(s.inPoint) || 0));
          let outPt = isAiGenerated
            ? Math.max(3, Math.min(10, Number(s.outPoint) - Number(s.inPoint) || 5))
            : Math.max(inPt + 1.5, Math.min(maxDur, Number(s.outPoint) || maxDur));
          if (asset?.type === 'photo') {
            inPt = 0;
            outPt = Math.max(3, Math.min(7, Number(s.outPoint) - Number(s.inPoint) || 4.5));
          }
          const duration = Number((outPt - inPt).toFixed(1));
          const captionText = typeof s.captionOverlay === 'string' ? s.captionOverlay.trim().slice(0, 72) : '';
          const kickerText = typeof s.overlayKicker === 'string' ? s.overlayKicker.trim().slice(0, 36) : '';
          const rawSpeed = Number(s.playbackSpeed);
          const playbackSpeed = rawSpeed === 0.75 || rawSpeed === 1.25 ? rawSpeed : 1.0;
          const speedRamp = allowedSpeedRamps.includes(String(s.speedRamp))
            ? String(s.speedRamp)
            : playbackSpeed === 0.75
            ? 'slow-mo-50'
            : 'none';
          const rawAudio = Number(s.audioIntensity);
          const audioIntensity = Number.isFinite(rawAudio)
            ? Number(Math.max(0.35, Math.min(1.0, rawAudio)).toFixed(2))
            : 0.75;

          const resolvedAssetId = isAiGenerated
            ? rawId.startsWith('ai-gen-')
              ? rawId
              : `ai-gen-${idx + 1}`
            : asset!.id;

          const generationPrompt = isAiGenerated
            ? typeof s.generationPrompt === 'string' && s.generationPrompt.trim()
              ? s.generationPrompt.trim().slice(0, 420)
              : `4K luxury wedding cinematography B-roll matching "${body.prompt.trim()}", golden hour lighting, shallow depth of field, 85mm cinema prime lens`
            : '';

          const cameraMotion =
            typeof s.cameraMotion === 'string' && s.cameraMotion.trim()
              ? s.cameraMotion.trim().slice(0, 90)
              : isAiGenerated
              ? 'Slow 85mm push-in'
              : asset?.cameraMovement || 'Gimbal glide';

          const negativePrompt =
            typeof s.negativePrompt === 'string' && s.negativePrompt.trim()
              ? s.negativePrompt.trim().slice(0, 220)
              : 'blurry face, extra limbs, flickering, watermark, harsh shadows';

          return {
            id: `cut-${Date.now()}-${idx}`,
            assetId: resolvedAssetId,
            sourceType: isAiGenerated ? 'ai-generated' : 'media-pool',
            generationStatus: isAiGenerated ? 'idle' : 'ready',
            generationPrompt,
            cameraMotion,
            negativePrompt,
            inPoint: Number(inPt.toFixed(1)),
            outPoint: Number(outPt.toFixed(1)),
            duration,
            transitionType: allowedTransitions.includes(String(s.transitionType))
              ? String(s.transitionType)
              : 'light-leak-flash',
            speedRamp,
            motionEffect:
              isAiGenerated || asset?.type === 'video'
                ? 'none'
                : allowedMotions.includes(String(s.motionEffect)) && String(s.motionEffect) !== 'none'
                ? String(s.motionEffect)
                : 'ken-burns-zoom-in',
            chapterBeat:
              typeof s.chapterBeat === 'string' && s.chapterBeat.trim()
                ? s.chapterBeat.trim().slice(0, 48)
                : `Act ${Math.min(5, Math.floor(idx / 2) + 1)} · Story Beat`,
            moodTag:
              typeof s.moodTag === 'string' && s.moodTag.trim()
                ? s.moodTag.trim().slice(0, 32)
                : asset?.emotionTone || 'Romantic',
            overlayKicker: kickerText,
            captionOverlay: captionText,
            overlayStyle:
              !captionText && !kickerText
                ? 'none'
                : allowedOverlayStyles.includes(String(s.overlayStyle)) && String(s.overlayStyle) !== 'none'
                ? String(s.overlayStyle)
                : 'editorial-serif',
            overlayPosition: allowedOverlayPositions.includes(String(s.overlayPosition))
              ? String(s.overlayPosition)
              : 'lower-third',
            playbackSpeed,
            audioIntensity,
            directorRationale:
              typeof s.directorRationale === 'string'
                ? s.directorRationale
                : 'Selected for emotional resonance, speed ramp flow, and visual pacing.',
          };
        });

      if (validShots.length === 0) {
        res.status(422).json({ error: 'The AI Director could not match any clips to that prompt. Try analyzing more clips or broadening your request.' });
        return;
      }

      const resolvedSoundtrack = allowedSoundtracks.includes(String(parsed.soundtrackMood))
        ? String(parsed.soundtrackMood)
        : 'acoustic-piano-strings';
      const resolvedLut = allowedLuts.includes(String(parsed.suggestedLut))
        ? String(parsed.suggestedLut)
        : 'kodak-2383';

      res.json({
        reel: {
          reelTitle: parsed.reelTitle || 'Wedding Storyboard Cut',
          storyArcSummary: parsed.storyArcSummary || 'Directed multi-act storyboard by AI Wedding Cinematographer.',
          musicMoodSuggestion: parsed.musicMoodSuggestion || 'Felt Piano & Warm String Swell (72 BPM)',
          soundtrackMood: resolvedSoundtrack,
          suggestedLut: resolvedLut,
          storyMoodFormat,
          promptUsed: body.prompt.trim(),
          pacing: body.pacing,
          createdAt: new Date().toISOString(),
          clips: validShots,
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Hybrid Text-to-Video (T2V) Shot Generation Endpoint (Free-tier Gemini 4 Flash + pluggable external adapter)
  app.post('/api/gemini/generate-shot', async (req, res) => {
    try {
      const body = req.body as GenerateShotBody;
      if (!body || typeof body.prompt !== 'string' || !body.prompt.trim()) {
        res.status(400).json({ error: 'Please provide a text-to-video generation prompt.' });
        return;
      }

      const allowedModes: VideoProviderMode[] = ['auto', 'pixabay', 'pexels', 'huggingface', 'free-synth', 'external'];
      const providerMode: VideoProviderMode = allowedModes.includes(body.providerMode as VideoProviderMode)
        ? (body.providerMode as VideoProviderMode)
        : 'auto';

      const result = await withRateLimitRetry(
        () =>
          generateVideoAdapter({
            prompt: body.prompt.trim(),
            cameraMotion: typeof body.cameraMotion === 'string' ? body.cameraMotion.trim() : 'Slow 85mm push-in',
            negativePrompt:
              typeof body.negativePrompt === 'string'
                ? body.negativePrompt.trim()
                : 'blurry face, extra limbs, flickering',
            aspectRatio:
              body.aspectRatio === '9:16' || body.aspectRatio === '2.39:1' ? body.aspectRatio : '16:9',
            durationSec: Number(body.durationSec) || 5,
            providerMode,
          }),
        1
      );

      res.json({
        mode: result.mode,
        blueprint: result.blueprint,
        videoBase64: result.videoBase64,
        mimeType: result.mimeType,
        durationSec: result.durationSec,
        provider: result.provider,
        credit: result.credit,
        sourceQuery: result.sourceQuery,
        fallbackNote: result.fallbackNote,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lumina Cinema Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
