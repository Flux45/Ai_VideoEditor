import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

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
  targetDurationSec: number;
  aspectRatio: '16:9' | '2.39:1' | '9:16';
  assets: AssetCatalogEntry[];
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, visionModel: FAST_VISION_MODEL_ID, directorModel: DIRECTOR_MODEL_ID });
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

  // 2. AI Cinematographer Prompt-to-Timeline Highlight Reel Assembly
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
Pacing Style: ${body.pacing}
Target Reel Duration: ~${targetDuration} seconds
Delivery Aspect Ratio: ${body.aspectRatio}

Available Analyzed Wedding Media Catalog from External Drive:
${catalogJson}

Act as a master wedding cinematographer and film editor. Assemble an emotionally cohesive, playable highlight reel sequence using ONLY valid asset IDs from the catalog above.
Rules:
- Order the shots to build a compelling narrative arc matching the Director Prompt (e.g., establishing setting -> rising emotional anticipation -> vows/intimacy -> peak climax -> joyful celebration).
- Aim for total combined shot duration close to ${targetDuration} seconds.
- For each shot, set inPoint and outPoint within that asset's actual duration (for photos, use 3.5 to 6.5 seconds duration with a fitting Ken Burns motionEffect: "ken-burns-zoom-in", "ken-burns-pan-right", or "ken-burns-zoom-out"; for videos, use "none").
- Choose purposeful transitions ("cross-dissolve", "hard-cut", or "dip-to-black").
- Write a brief poetic optional captionOverlay (max 5 words, or empty string for pure visual breathing room) and a concrete directorRationale explaining why this cut belongs at this exact beat.`;

      const runAssembleWithModel = (modelId: string, thinkingLvl: ThinkingLevel) =>
        ai.models.generateContent({
          model: modelId,
          contents: assemblePrompt,
          config: {
            systemInstruction:
              'You are a world-class wedding cinematographer and editor. Only select assetIds present in the provided catalog. Return strict JSON matching the schema.',
            thinkingConfig: { thinkingLevel: thinkingLvl },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reelTitle: {
                type: Type.STRING,
                description: 'Evocative title for the assembled highlight cut.',
              },
              storyArcSummary: {
                type: Type.STRING,
                description: '2-sentence editorial summary of the pacing, emotional arc, and visual rhythm.',
              },
              musicMoodSuggestion: {
                type: Type.STRING,
                description: 'Recommended score direction (e.g., Solo Cello & Ambient Piano at 74 BPM building to Swelling Strings).',
              },
              shots: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    assetId: {
                      type: Type.STRING,
                      description: 'Exact id from the provided media catalog.',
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
                      description: 'One of: cross-dissolve, hard-cut, dip-to-black',
                    },
                    motionEffect: {
                      type: Type.STRING,
                      description: 'One of: ken-burns-zoom-in, ken-burns-pan-right, ken-burns-zoom-out, none',
                    },
                    captionOverlay: {
                      type: Type.STRING,
                      description: 'Optional short 2-5 word chapter title or empty string.',
                    },
                    directorRationale: {
                      type: Type.STRING,
                      description: 'Concise cinematographer rationale for this shot placement and trim.',
                    },
                  },
                  required: [
                    'assetId',
                    'inPoint',
                    'outPoint',
                    'transitionType',
                    'motionEffect',
                    'captionOverlay',
                    'directorRationale',
                  ],
                },
              },
            },
            required: ['reelTitle', 'storyArcSummary', 'musicMoodSuggestion', 'shots'],
          },
          },
        });

      let response;
      try {
        // Use high-quota gemini-3.1-flash-lite first so Assemble Highlight Cut doesn't hit lower Pro/Hydrogen RPM caps
        response = await withRateLimitRetry(() =>
          runAssembleWithModel(FAST_VISION_MODEL_ID, ThinkingLevel.MINIMAL)
        );
      } catch (primaryErr) {
        // Automatically switch to secondary model quota bucket if primary model bucket is exhausted
        response = await withRateLimitRetry(() =>
          runAssembleWithModel(DIRECTOR_MODEL_ID, ThinkingLevel.LOW)
        ).catch(() => {
          throw primaryErr;
        });
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

      const assetMap = new Map(body.assets.map((a) => [a.id, a]));
      const validShots = (Array.isArray(parsed.shots) ? parsed.shots : [])
        .filter((s: { assetId?: string }) => s && typeof s.assetId === 'string' && assetMap.has(s.assetId))
        .map((s: Record<string, unknown>, idx: number) => {
          const asset = assetMap.get(String(s.assetId))!;
          const maxDur = Math.max(2, asset.duration || 5);
          let inPt = Math.max(0, Math.min(maxDur - 1, Number(s.inPoint) || 0));
          let outPt = Math.max(inPt + 1.5, Math.min(maxDur, Number(s.outPoint) || maxDur));
          if (asset.type === 'photo') {
            inPt = 0;
            outPt = Math.max(3, Math.min(7, Number(s.outPoint) - Number(s.inPoint) || 4.5));
          }
          const duration = Number((outPt - inPt).toFixed(1));
          const allowedTransitions = ['cross-dissolve', 'hard-cut', 'dip-to-black'];
          const allowedMotions = ['ken-burns-zoom-in', 'ken-burns-pan-right', 'ken-burns-zoom-out', 'none'];
          return {
            id: `cut-${Date.now()}-${idx}`,
            assetId: asset.id,
            inPoint: Number(inPt.toFixed(1)),
            outPoint: Number(outPt.toFixed(1)),
            duration,
            transitionType: allowedTransitions.includes(String(s.transitionType))
              ? String(s.transitionType)
              : 'cross-dissolve',
            motionEffect:
              asset.type === 'video'
                ? 'none'
                : allowedMotions.includes(String(s.motionEffect)) && String(s.motionEffect) !== 'none'
                ? String(s.motionEffect)
                : 'ken-burns-zoom-in',
            captionOverlay: typeof s.captionOverlay === 'string' ? s.captionOverlay.slice(0, 60) : '',
            directorRationale:
              typeof s.directorRationale === 'string'
                ? s.directorRationale
                : 'Selected for emotional resonance and visual pacing.',
          };
        });

      if (validShots.length === 0) {
        res.status(422).json({ error: 'The AI Director could not match any clips to that prompt. Try analyzing more clips or broadening your request.' });
        return;
      }

      res.json({
        reel: {
          reelTitle: parsed.reelTitle || 'Wedding Highlight Cut',
          storyArcSummary: parsed.storyArcSummary || 'Assembled by AI Wedding Cinematographer.',
          musicMoodSuggestion: parsed.musicMoodSuggestion || 'Warm acoustic strings building to cinematic crescendo.',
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
