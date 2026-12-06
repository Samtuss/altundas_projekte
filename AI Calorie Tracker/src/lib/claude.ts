import Anthropic from '@anthropic-ai/sdk';
import type { Category, ComponentItem, Confidence, Profile } from './db';
import { CATEGORIES } from './db';
import { MICRO_KEYS, MACRO_KEYS, normalizeNutrients, type Nutrients, fmtN } from './nutrients';
import type { Targets } from './targets';
import { ACTIVITY, GOAL_LABEL } from './targets';
import { getSettings, priceFor } from './settings';

// ---------------------------------------------------------------------------
// Structured output schema: Claude either returns an estimate, or (at most once)
// a single short clarifying question.
// ---------------------------------------------------------------------------

const num = (description: string) => ({ type: 'number', description });

const ESTIMATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'name', 'category', 'portion_description', 'items',
    ...MACRO_KEYS, ...MICRO_KEYS,
    'confidence', 'assumptions', 'comment', 'recipe_servings',
  ],
  properties: {
    name: { type: 'string', description: 'Short display name, e.g. "Scrambled eggs on sourdough".' },
    category: { type: 'string', enum: [...CATEGORIES] },
    portion_description: { type: 'string', description: 'The whole portion these totals describe, e.g. "2 eggs, 10 g butter, 1 slice (45 g) sourdough, 250 ml coffee".' },
    items: {
      type: 'array',
      description: 'Each component with its own estimate.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'amount', 'calories', 'protein_g', 'carbs_g', 'fat_g'],
        properties: {
          name: { type: 'string' },
          amount: { type: 'string', description: 'e.g. "2 large (100 g)"' },
          calories: { type: 'number' },
          protein_g: { type: 'number' },
          carbs_g: { type: 'number' },
          fat_g: { type: 'number' },
        },
      },
    },
    calories: num('kcal, total for the portion'),
    protein_g: num('grams'),
    carbs_g: num('grams, total carbohydrate'),
    fat_g: num('grams'),
    fiber_g: num('grams'),
    sugar_g: num('grams, total sugars'),
    saturated_fat_g: num('grams'),
    sodium_mg: num('milligrams'),
    potassium_mg: num('milligrams'),
    calcium_mg: num('milligrams'),
    iron_mg: num('milligrams'),
    magnesium_mg: num('milligrams'),
    vitamin_c_mg: num('milligrams'),
    vitamin_d_ug: num('micrograms'),
    vitamin_b12_ug: num('micrograms'),
    caffeine_mg: num('milligrams'),
    alcohol_g: num('grams of ethanol'),
    water_ml: num('ml of fluid the item contributes (drinks, soups); 0 for normal solid food'),
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    assumptions: { type: 'string', description: 'ONE short line, e.g. "assumed 10 g butter, large eggs".' },
    comment: { type: 'string', description: 'Very short goal-aware remark (max ~12 words) or empty string.' },
    recipe_servings: {
      anyOf: [{ type: 'integer' }, { type: 'null' }],
      description: 'Only for a home-cooked batch recipe: number of servings the batch yields. Then all totals are PER SERVING. Otherwise null.',
    },
  },
} as const;

const RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['clarifying_question', 'estimate'],
  properties: {
    clarifying_question: {
      anyOf: [{ type: 'string' }, { type: 'null' }],
      description: 'Only if the description is far too vague to estimate sensibly: ONE short question. Otherwise null.',
    },
    estimate: { anyOf: [{ type: 'null' }, ESTIMATE_SCHEMA] },
  },
};

export interface Estimate {
  name: string;
  category: Category;
  portion_description: string;
  items: ComponentItem[];
  nutrients: Nutrients;
  confidence: Confidence;
  assumptions: string;
  comment: string;
  recipe_servings: number | null;
}

export interface EstimateResult {
  kind: 'estimate';
  estimate: Estimate;
  costUsd: number;
}
export interface QuestionResult {
  kind: 'question';
  question: string;
  costUsd: number;
}

export interface Turn {
  role: 'user' | 'assistant';
  text: string;
}

export interface EstimateRequest {
  description: string;
  portionHint?: string;
  image?: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string };
  /** Previous clarification turns: [assistant question, user answer] */
  clarification?: { question: string; answer: string };
  profile: Profile;
  targets: Targets;
  eatenToday: Nutrients;
}

// ---------------------------------------------------------------------------

export class ClaudeError extends Error {
  constructor(public kind: 'no_key' | 'auth' | 'rate_limit' | 'offline' | 'overloaded' | 'refusal' | 'bad_request' | 'parse' | 'other', message: string) {
    super(message);
  }
}

function buildSystem(profile: Profile, targets: Targets): string {
  const lines = [
    'You are the nutrition estimator inside a personal calorie & macro tracker for a bodybuilder.',
    'The user describes what they ate (and may attach a photo). Estimate realistic nutrition values for exactly what they describe.',
    '',
    'Rules:',
    '- Use typical published nutrition data (USDA-style). Use realistic default portions when the amount is not given, and say so in "assumptions".',
    '- Account for cooking fats, sauces, dressings and drinks the user mentions. Respect the user\'s personal notes below (brands, oils, scoop sizes) over generic defaults.',
    '- Totals must equal the sum of the components. Never return negative numbers. Micros may be rough, but give a best estimate instead of 0 when the food clearly contains the nutrient.',
    '- water_ml is only the fluid a drink/soup contributes. caffeine_mg for coffee/tea/energy drinks/pre-workout. alcohol_g is grams of ethanol.',
    '- category: food = single ingredient/item, drink, meal = a composed plate/dish, snack, supplement (whey, creatine, vitamins), recipe = a home-cooked batch (then fill recipe_servings and give PER-SERVING values).',
    '- If and only if the description is far too vague to estimate (e.g. just "dinner" or "some pasta" with no hint at all), set clarifying_question to ONE short question and estimate to null. Otherwise always estimate and set clarifying_question to null. Prefer a sensible estimate with low confidence over asking.',
    '- "comment": at most ~12 words, goal-aware and useful (e.g. "Good protein hit, ~40 g left for today."). Empty string if nothing useful. No lectures.',
    '',
    'User profile:',
    `- ${profile.sex}, ${profile.age} y, ${profile.heightCm} cm, ${profile.weightKg} kg, activity: ${ACTIVITY[profile.activity].label}`,
    `- Goal: ${GOAL_LABEL[profile.goal]}${profile.rateKgPerWeek ? ` (${profile.rateKgPerWeek} kg/week)` : ''}`,
    `- Daily targets: ${fmtN(targets.calories)} kcal, protein ${fmtN(targets.protein_g)} g, carbs ${fmtN(targets.carbs_g)} g, fat ${fmtN(targets.fat_g)} g, fiber ${fmtN(targets.fiber_g)} g, sugar limit ${fmtN(targets.sugar_g)} g, sodium limit ${fmtN(targets.sodium_mg)} mg.`,
  ];
  if (profile.notes.trim()) {
    lines.push('', 'User\'s personal notes (use these for estimates):', profile.notes.trim());
  }
  return lines.join('\n');
}

function userText(req: EstimateRequest): string {
  const e = req.eatenToday;
  const parts = [
    `Already eaten today before this: ${fmtN(e.calories)} kcal, ${fmtN(e.protein_g)} g protein, ${fmtN(e.carbs_g)} g carbs, ${fmtN(e.fat_g)} g fat, ${fmtN(e.sugar_g)} g sugar.`,
    '',
    `What I ate: ${req.description.trim() || '(see photo)'}`,
  ];
  if (req.portionHint?.trim()) parts.push(`Portion / quantity hint: ${req.portionHint.trim()}`);
  if (req.image) parts.push('A photo of the food is attached.');
  return parts.join('\n');
}

export async function estimateNutrition(req: EstimateRequest): Promise<EstimateResult | QuestionResult> {
  const { apiKey, model } = getSettings();
  if (!apiKey) throw new ClaudeError('no_key', 'Add your Anthropic API key in Profile → Settings first.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ClaudeError('offline', 'You are offline. Your description is kept — try again when you have a connection.');
  }

  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 90_000 });

  const firstContent: Anthropic.ContentBlockParam[] = [];
  if (req.image) {
    firstContent.push({ type: 'image', source: { type: 'base64', media_type: req.image.mediaType, data: req.image.base64 } });
  }
  firstContent.push({ type: 'text', text: userText(req) });

  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: firstContent }];
  if (req.clarification) {
    messages.push({ role: 'assistant', content: JSON.stringify({ clarifying_question: req.clarification.question, estimate: null }) });
    messages.push({
      role: 'user',
      content: `${req.clarification.answer}\n\n(You already asked your one question. Now return an estimate; clarifying_question must be null.)`,
    });
  }

  const base = {
    model,
    max_tokens: 8000,
    system: [{ type: 'text' as const, text: buildSystem(req.profile, req.targets), cache_control: { type: 'ephemeral' as const } }],
    messages,
    output_config: {
      effort: 'low' as const,
      format: { type: 'json_schema' as const, schema: RESPONSE_SCHEMA },
    },
  };

  let msg: { content: Array<{ type: string; text?: string }>; stop_reason: string | null; usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } };
  try {
    if (model === 'claude-sonnet-5-5' || model === 'claude-opus-5-5') {
      // Server-side fallback: if a safety classifier declines, the API retries on Anthropic's recommended model.
      msg = (await client.beta.messages.create({
        ...base,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      } as Anthropic.Beta.Messages.MessageCreateParamsNonStreaming)) as unknown as typeof msg;
    } else {
      msg = (await client.messages.create(base)) as unknown as typeof msg;
    }
  } catch (err) {
    throw toClaudeError(err);
  }

  const u = msg.usage;
  const price = priceFor(model);
  const inTokens = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1;
  const costUsd = (inTokens * price.inPerM + (u.output_tokens || 0) * price.outPerM) / 1_000_000;

  if (msg.stop_reason === 'refusal') {
    throw new ClaudeError('refusal', 'Claude declined this request. Try rephrasing the description.');
  }
  if (msg.stop_reason === 'max_tokens') {
    throw new ClaudeError('parse', 'The answer was cut off. Try a shorter description or split it into parts.');
  }
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
  let parsed: { clarifying_question: string | null; estimate: Record<string, unknown> | null };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ClaudeError('parse', 'Could not read Claude\'s answer. Please try again.');
  }

  if (parsed.clarifying_question && !parsed.estimate && !req.clarification) {
    return { kind: 'question', question: parsed.clarifying_question, costUsd };
  }
  if (!parsed.estimate) throw new ClaudeError('parse', 'Claude did not return an estimate. Please add a bit more detail.');

  const e = parsed.estimate;
  const items = Array.isArray(e.items) ? (e.items as ComponentItem[]) : [];
  return {
    kind: 'estimate',
    costUsd,
    estimate: {
      name: String(e.name || req.description.slice(0, 40) || 'Food'),
      category: (CATEGORIES as readonly string[]).includes(String(e.category)) ? (e.category as Category) : 'meal',
      portion_description: String(e.portion_description ?? ''),
      items: items.map((i) => ({
        name: String(i.name ?? ''),
        amount: String(i.amount ?? ''),
        calories: Math.max(0, Number(i.calories) || 0),
        protein_g: Math.max(0, Number(i.protein_g) || 0),
        carbs_g: Math.max(0, Number(i.carbs_g) || 0),
        fat_g: Math.max(0, Number(i.fat_g) || 0),
      })),
      nutrients: normalizeNutrients(e),
      confidence: (['low', 'medium', 'high'].includes(String(e.confidence)) ? e.confidence : 'medium') as Confidence,
      assumptions: String(e.assumptions ?? ''),
      comment: String(e.comment ?? ''),
      recipe_servings: typeof e.recipe_servings === 'number' && e.recipe_servings > 0 ? e.recipe_servings : null,
    },
  };
}

function toClaudeError(err: unknown): ClaudeError {
  if (err instanceof ClaudeError) return err;
  if (err instanceof Anthropic.AuthenticationError) return new ClaudeError('auth', 'Your API key was rejected (401). Check it in Profile → Settings.');
  if (err instanceof Anthropic.PermissionDeniedError) return new ClaudeError('auth', 'This API key is not allowed to use this model (403).');
  if (err instanceof Anthropic.RateLimitError) return new ClaudeError('rate_limit', 'Rate limit reached (429). Wait a moment and try again.');
  if (err instanceof Anthropic.NotFoundError) return new ClaudeError('bad_request', 'Model not found (404). Pick another model in Settings.');
  if (err instanceof Anthropic.BadRequestError) {
    const m = err.message || '';
    if (/credit|billing|balance/i.test(m)) return new ClaudeError('bad_request', 'Your Anthropic account has no credit left. Add credits in the Console.');
    return new ClaudeError('bad_request', `Request rejected (400): ${m.slice(0, 200)}`);
  }
  if (err instanceof Anthropic.InternalServerError) return new ClaudeError('overloaded', 'Anthropic\'s API is busy or down right now. Try again in a minute.');
  if (err instanceof Anthropic.APIConnectionError) {
    return new ClaudeError('offline', 'Could not reach the Anthropic API. Check your connection and try again.');
  }
  if (err instanceof Anthropic.APIError) return new ClaudeError('other', `API error ${err.status ?? ''}: ${err.message}`);
  return new ClaudeError('other', err instanceof Error ? err.message : String(err));
}

// ---------------------------------------------------------------------------
// Photo -> downscaled JPEG base64 (keeps token cost and upload size small)
// ---------------------------------------------------------------------------

export async function fileToImage(file: File, maxSide = 1024): Promise<{ mediaType: 'image/jpeg'; base64: string; dataUrl: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not read this image.'));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    return { mediaType: 'image/jpeg', base64: dataUrl.split(',')[1], dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}
