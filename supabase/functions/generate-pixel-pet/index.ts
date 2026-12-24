// Edge Function: generate-pixel-pet
// Proxies pixel-pet avatar generation to Seedream so SEEDREAM_API_KEY stays server-side.
//
// Limit: 10 generation attempts per user per rolling 24 hours, except for allowlisted users.
// Request  (POST JSON):  { imageBase64: string, petBreed?: string, petFeatures?: string, pose?: 'walk' | 'bath' | 'play' | 'idle' | 'groom' | 'stretch' | 'duo', partnerBase64?: string (required for duo) }
// Response (JSON):       { imageUrl: string }
//
// JWT verification is enforced by the Supabase Functions runtime (default behavior).
// Set the key once with:  supabase secrets set SEEDREAM_API_KEY=<key>

import { CORS_HEADERS, json } from '../_shared/ai.ts';
import { getCaller } from '../_shared/auth.ts';
import { isUnlimited, recordUsage, usedInLast24h } from '../_shared/usage.ts';

const SEEDREAM_API_URL = 'https://ark.cn-beijing.volces.com/api/v3/images/generations';
// Ark retires models on a schedule (5-0-260128 went offline 2026-11-24) and does not
// auto-migrate image models: docs.volcengine.com/docs/ark/model-deprecation-notice
const MODEL_ID = 'doubao-seedream-5-0-flash-260915';
const DAILY_LIMIT = 10;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }

  const apiKey = Deno.env.get('SEEDREAM_API_KEY');
  if (!apiKey) {
    return json({ error: 'server_missing_seedream_key' }, 500);
  }

  const caller = await getCaller(req);
  if (!caller) return json({ error: 'unauthorized' }, 401);
  const { userId } = caller;

  let body: { pose?: unknown; partnerBase64?: unknown; imageBase64?: string; petBreed?: string; petFeatures?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const imageBase64 = body.imageBase64;
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return json({ error: 'missing_image' }, 400);
  }

  // Strip newlines / quotes / control chars before interpolating into the
  // prompt — these are the primitives a prompt-injection attempt would use to
  // escape the surrounding clause and override the "ANIMAL ONLY" safety line.
  const sanitize = (s: string, max: number) =>
    s.replace(/[\r\n"'`\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const petBreed = sanitize(body.petBreed || 'pet', 100);
  const petFeatures = sanitize(body.petFeatures || 'cute and fluffy', 300);

  const dataUri = imageBase64.startsWith('data:')
    ? imageBase64
    : `data:image/jpeg;base64,${imageBase64}`;

  const image = [dataUri];
  if (body.pose === 'duo') {
    const partner = body.partnerBase64;
    if (typeof partner !== 'string' || !partner) return json({ error: 'missing_image' }, 400);
    image.push(partner.startsWith('data:') ? partner : `data:image/jpeg;base64,${partner}`);
  }

  const poses = {
    walk: 'Walking happily with a leash collar, side view.',
    bath: 'Sitting in a small tub with bubbles.',
    play: 'Jumping to catch a ball.',
  };
  const pose = body.pose;
  const direction = pose === 'walk' || pose === 'bath' || pose === 'play'
    ? ' ' + poses[pose] + ' Full body, centred, same proportions and style, plain pastel background, thick clean pixel outlines.'
    : '';

  const sequence = pose === 'groom'
    ? 'ONE front leg stands on the ground, the other is raised in every cell. Only the head and the raised paw change. In order: licks paw; tongue in, paw at mouth; licks paw, head tilted; paw behind ear, head bowed; paw over ear; paw on shut eye; paw on cheek; paw on nose; paw half down, eyes open.'
    : 'Face the same direction in every cell, with all feet on the same ground line in each row. In order: sitting, exactly as the reference; standing up on four legs; front paws slide forward, chest lowering; deep play-bow stretch, front legs flat ahead, rear high, eyes shut; same bow, mouth wide open yawning; same bow, mouth closed, tail raised; chest rising, front legs straightening; standing with back arched up; sitting down again, eyes open.';
  const prompt = pose === 'duo'
    ? `A cute 2D pixel art SPRITE SHEET 2x2 of TWO animals together. The first is STRICTLY the animal of reference image 1, the second STRICTLY that of image 2. Preserve their fur colours, markings and bodies, never mixed, never swapped. Exactly these two animals in every equal quadrant, first on the left and second on the right, consistent size, positions and ground line across quadrants. Whole bodies and tails inside each quadrant with clear empty space around them. One continuous plain pastel background, no borders, text, hearts or symbols. Top left: sitting side by side, bodies touching, mouths closed. Top right: same, but heads turned toward each other and noses touching. Bottom left: same, but the left animal licks the other's head, and the right animal has its eyes shut. Bottom right: both curled up asleep against each other, eyes closed. Retro game style, thick clean pixel outlines. ANIMAL ONLY, STRICTLY NO HUMANS, NO ANIME GIRLS.`
    : pose === 'groom' || pose === 'stretch'
    ? `A cute 2D pixel art SPRITE SHEET 3x3 of a ${petBreed}, 9 equal cells, no borders, no text, one continuous plain pastel background. STRICTLY the same animal, fur color, markings, body, size, pixel style and viewing angle as the reference image, the whole body and tail inside every cell with clear empty space between cells. ${sequence} Retro game style, flat solid background, thick clean pixel outlines. ANIMAL ONLY, STRICTLY NO HUMANS, NO ANIME GIRLS.`
    : pose === 'idle'
    ? `A cute 2D pixel art SPRITE SHEET of a ${petBreed}, with features: ${petFeatures}. STRICTLY base the animal type, fur color, and markings on the provided reference image. Exactly 4 equal quadrants (2x2), the same single animal at the same size and position in each, one continuous plain pastel background, no borders, no text. Top left: sitting, mouth closed. Top right: identical but mouth wide open calling. Bottom left: identical but licking a raised front paw. Bottom right: curled up asleep, eyes closed. Retro game style, thick clean pixel outlines. ANIMAL ONLY, STRICTLY NO HUMANS, NO ANIME GIRLS.`
    : `A cute 2D pixel art avatar of a ${petBreed}, with features: ${petFeatures}. STRICTLY base the animal type, fur color, and markings on the provided reference image. Retro game style, flat solid background.${direction} ANIMAL ONLY, STRICTLY NO HUMANS, NO ANIME GIRLS.`;

  try {
    if (await usedInLast24h(userId, 'pixel') >= DAILY_LIMIT && !(await isUnlimited(userId))) {
      return json({ error: 'daily_limit_reached' }, 429);
    }
  } catch {
    return json({ error: 'internal_error' }, 500);
  }
  // Record before the paid call so other requests see usage while generation is in flight.
  await recordUsage(userId, 'pixel');

  const upstream = await fetch(SEEDREAM_API_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(140_000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: MODEL_ID,
      prompt,
      image,
      response_format: 'url',
      size: '2048x2048',
    }),
  }).catch(() => null);
  if (!upstream) return json({ error: 'upstream_timeout' }, 504);

  const upstreamJson = await upstream.json().catch(() => null);
  if (!upstream.ok) {
    const msg =
      upstreamJson?.error?.message ||
      upstreamJson?.message ||
      `seedream_failed_${upstream.status}`;
    console.warn(`[generate-pixel-pet] upstream ${upstream.status} ${upstreamJson?.error?.code ?? '-'}: ${String(msg).slice(0, 300)}`);
    return json({ error: msg }, 502);
  }

  const imageUrl = upstreamJson?.data?.[0]?.url;
  if (!imageUrl) {
    console.warn('[generate-pixel-pet] no image url in response');
    return json({ error: 'seedream_no_url' }, 502);
  }

  // Intentionally omit the prompt from the response — leaking the safety
  // prefix ("ANIMAL ONLY, STRICTLY NO HUMANS, NO ANIME GIRLS") makes it
  // easier for a caller to craft a payload that escapes it.
  return json({ imageUrl });
});
