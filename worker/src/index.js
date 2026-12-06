/**
 * worker/src/index.js
 * PIN-gated Cloudflare Worker + Private R2 Bucket backend for The Munich House Guestbook.
 *
 * Security model:
 * - R2 bucket stays 100% private (no public r2.dev domain needed).
 * - Guests must unlock with the 4-digit House PIN to receive a signed session token.
 * - Photo URLs returned to authenticated guests are short-lived HMAC-signed URLs.
 * - Host Admin operations require a 'host' role token from the 4-digit Host PIN.
 */

const STATE_KEYS = {
  ENTRIES: 'state/entries.json',
  QUESTIONS: 'state/questions.json',
  LORE: 'state/lore.json',
  SETTINGS: 'state/settings.json'
};

const PHOTO_PREFIX = 'photos/';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const PHOTO_URL_TTL_MS = 1000 * 60 * 60 * 2; // 2 hours
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB

const DEFAULT_QUESTIONS = [
  {
    id: 'q-munich-move',
    label: 'Before leaving: Would you now move to Munich?',
    placeholder: 'Optional hot take on Munich life...',
    type: 'rating',
    options: ['Pack my bags, yes!', 'Only for beer gardens', 'Visiting is safer'],
    active: true,
    order: 1
  },
  {
    id: 'q-food-rec',
    label: 'What food did you like the most and would recommend to fellow friends?',
    placeholder: 'Favorite spot, dish, bakery, or secret late-night snack...',
    type: 'textarea',
    active: true,
    order: 2
  },
  {
    id: 'q-hospitality',
    label: "Rate the host's hospitality (1-5 stars + excuse)",
    placeholder: 'e.g. "5★ — Came for a weekend, stayed for the espresso martinis"',
    type: 'rating',
    active: true,
    order: 3
  },
  {
    id: 'q-memory',
    label: 'Best memory from this stay',
    placeholder: 'The moment that belongs in the house history...',
    type: 'textarea',
    active: true,
    order: 4
  },
  {
    id: 'q-casualty',
    label: 'One thing you accidentally broke or ate all of',
    placeholder: 'Confess now while the fridge is still full',
    type: 'text',
    active: true,
    order: 5
  }
];

const DEFAULT_LORE = [
  {
    id: 'lore-sascha',
    emoji: '🍸',
    title: 'Sascha & the Espresso Martini',
    note: 'Sascha loves the house espresso martini — double shot, cold coupe, zero compromises.'
  },
  {
    id: 'lore-brezn',
    emoji: '🥨',
    title: 'Sunday Bakery Rule',
    note: 'Hit the corner Bäckerei before 10:00 AM for warm Brezn before the neighborhood clears them out.'
  },
  {
    id: 'lore-isar',
    emoji: '🌊',
    title: 'Isar Sunset Walk',
    note: 'Best post-dinner reset: walk down to the Isar bridge with a Spezi or road beer.'
  },
  {
    id: 'lore-monstera',
    emoji: '🌿',
    title: 'Balcony Monstera',
    note: 'Thrives on dramatic compliments and keeping the blinds open during rainy mornings.'
  }
];

// ============================================================================
// CRYPTO & AUTH HELPERS
// ============================================================================

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getSigningSecret(request, env) {
  if (env.AUTH_SECRET && env.AUTH_SECRET.length >= 16) {
    return env.AUTH_SECRET;
  }
  const host = new URL(request.url).hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return 'local-dev-only-secret-change-in-prod';
  }
  throw new Error('AUTH_SECRET Worker secret is not configured.');
}

async function hmacSign(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return toBase64Url(new Uint8Array(sig));
}

async function createSessionToken(secret, role) {
  const payload = {
    role,
    exp: Date.now() + SESSION_TTL_MS
  };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSign(secret, `session:${encoded}`);
  return { token: `${encoded}.${sig}`, expiresAt: payload.exp };
}

async function verifySessionToken(secret, authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const raw = authHeader.slice(7).trim();
  const [encoded, sig] = raw.split('.');
  if (!encoded || !sig) return null;

  const expected = await hmacSign(secret, `session:${encoded}`);
  if (!timingSafeEqual(sig, expected)) return null;

  try {
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded)));
    if (!payload.exp || Date.now() > payload.exp) return null;
    if (payload.role !== 'guest' && payload.role !== 'host') return null;
    return payload;
  } catch {
    return null;
  }
}

async function signPhotoUrl(workerOrigin, secret, photoKey) {
  const exp = Date.now() + PHOTO_URL_TTL_MS;
  const sig = await hmacSign(secret, `photo:${photoKey}:${exp}`);
  return `${workerOrigin}/api/photos/${encodeURIComponent(photoKey)}?exp=${exp}&sig=${sig}`;
}

async function verifyPhotoSignature(secret, photoKey, expStr, sig) {
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp || !sig) return false;
  const expected = await hmacSign(secret, `photo:${photoKey}:${exp}`);
  return timingSafeEqual(sig, expected);
}

// ============================================================================
// CORS & RESPONSE HELPERS
// ============================================================================

function getCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let allowOrigin = allowed[0] || '*';
  if (allowed.includes('*')) {
    allowOrigin = '*';
  } else if (origin && allowed.includes(origin)) {
    allowOrigin = origin;
  } else if (!origin) {
    allowOrigin = '*';
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function jsonResponse(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders
    }
  });
}

// ============================================================================
// R2 JSON STATE HELPERS
// ============================================================================

async function readR2Json(bucket, key, fallback) {
  const obj = await bucket.get(key);
  if (!obj) return fallback;
  try {
    return await obj.json();
  } catch {
    return fallback;
  }
}

async function writeR2Json(bucket, key, value) {
  await bucket.put(key, JSON.stringify(value), {
    httpMetadata: { contentType: 'application/json; charset=utf-8' }
  });
}

async function ensureSettings(bucket, env) {
  const existing = await readR2Json(bucket, STATE_KEYS.SETTINGS, null);
  if (existing) return existing;

  const initial = {
    guestPin: String(env.DEFAULT_GUEST_PIN || '1234'),
    hostPin: String(env.DEFAULT_HOST_PIN || '9999'),
    guestbookTitle: 'The Munich House Guestbook',
    welcomeMessage:
      'Friends, family, Munich food discoveries, and Polaroids pinned straight to the wallbook.'
  };
  await writeR2Json(bucket, STATE_KEYS.SETTINGS, initial);
  return initial;
}

async function ensureQuestions(bucket) {
  const existing = await readR2Json(bucket, STATE_KEYS.QUESTIONS, null);
  if (existing) return existing;
  await writeR2Json(bucket, STATE_KEYS.QUESTIONS, DEFAULT_QUESTIONS);
  return DEFAULT_QUESTIONS;
}

async function ensureLore(bucket) {
  const existing = await readR2Json(bucket, STATE_KEYS.LORE, null);
  if (existing) return existing;
  await writeR2Json(bucket, STATE_KEYS.LORE, DEFAULT_LORE);
  return DEFAULT_LORE;
}

async function hydrateEntryPhotos(entry, workerOrigin, secret) {
  const rawList = Array.isArray(entry.photos)
    ? entry.photos
    : entry.photoUrl
    ? [entry.photoUrl]
    : [];

  const signedPhotos = await Promise.all(
    rawList.map(async (item) => {
      if (typeof item === 'string' && item.startsWith('r2:')) {
        const photoKey = item.slice(3);
        return signPhotoUrl(workerOrigin, secret, photoKey);
      }
      return item;
    })
  );

  return {
    ...entry,
    photos: signedPhotos,
    photoUrl: signedPhotos[0] || ''
  };
}

function normalizePhotoRefsForStorage(photos) {
  if (!Array.isArray(photos)) return [];
  return photos
    .map((item) => {
      const str = String(item || '').trim();
      if (!str) return '';
      if (str.startsWith('r2:')) return str;
      // Convert signed URL back to canonical r2:<key> if needed
      const match = str.match(/\/api\/photos\/([^?]+)/);
      if (match) return `r2:${decodeURIComponent(match[1])}`;
      return str;
    })
    .filter(Boolean);
}

// ============================================================================
// REQUEST ROUTER
// ============================================================================

export default {
  async fetch(request, env) {
    const corsHeaders = getCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const workerOrigin = url.origin;

    try {
      const secret = getSigningSecret(request, env);

      // 1. PUBLIC HEALTH CHECK
      if (request.method === 'GET' && path === '/api/health') {
        return jsonResponse({ ok: true, mode: 'cloudflare-r2' }, 200, corsHeaders);
      }

      // 2. PIN UNLOCK (Issues signed guest or host session token)
      if (request.method === 'POST' && path === '/api/auth/unlock') {
        const body = await request.json().catch(() => ({}));
        const pin = String(body.pin || '').trim();
        const settings = await ensureSettings(env.BUCKET, env);

        let role = null;
        if (pin && pin === String(settings.hostPin)) {
          role = 'host';
        } else if (pin && pin === String(settings.guestPin)) {
          role = 'guest';
        }

        if (!role) {
          return jsonResponse({ ok: false, error: 'Invalid PIN' }, 401, corsHeaders);
        }

        const session = await createSessionToken(secret, role);
        return jsonResponse({ ok: true, role, ...session }, 200, corsHeaders);
      }

      // 3. PRIVATE PHOTO STREAMING (requires HMAC signature or Bearer token)
      if (request.method === 'GET' && path.startsWith('/api/photos/')) {
        const photoKey = decodeURIComponent(path.slice('/api/photos/'.length));
        if (!photoKey || photoKey.includes('..')) {
          return jsonResponse({ error: 'Invalid photo key' }, 400, corsHeaders);
        }

        const exp = url.searchParams.get('exp');
        const sig = url.searchParams.get('sig');
        const sigValid = await verifyPhotoSignature(secret, photoKey, exp, sig);
        const session = sigValid
          ? { role: 'guest' }
          : await verifySessionToken(secret, request.headers.get('Authorization'));

        if (!session) {
          return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
        }

        const obj = await env.BUCKET.get(`${PHOTO_PREFIX}${photoKey}`);
        if (!obj) {
          return jsonResponse({ error: 'Photo not found' }, 404, corsHeaders);
        }

        const headers = new Headers(corsHeaders);
        obj.writeHttpMetadata(headers);
        headers.set('Cache-Control', 'private, max-age=3600');
        return new Response(obj.body, { status: 200, headers });
      }

      // All remaining /api/* routes require a valid session token
      const session = await verifySessionToken(secret, request.headers.get('Authorization'));
      if (!session) {
        return jsonResponse({ error: 'Authentication required' }, 401, corsHeaders);
      }

      // 4. BOOTSTRAP (returns entries with short-lived photo URLs, questions, lore, safe settings)
      if (request.method === 'GET' && path === '/api/bootstrap') {
        const [rawEntries, questions, lore, settings] = await Promise.all([
          readR2Json(env.BUCKET, STATE_KEYS.ENTRIES, []),
          ensureQuestions(env.BUCKET),
          ensureLore(env.BUCKET),
          ensureSettings(env.BUCKET, env)
        ]);

        const entries = await Promise.all(
          rawEntries
            .slice()
            .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
            .map((e) => hydrateEntryPhotos(e, workerOrigin, secret))
        );

        const safeSettings =
          session.role === 'host'
            ? settings
            : {
                guestbookTitle: settings.guestbookTitle,
                welcomeMessage: settings.welcomeMessage
              };

        return jsonResponse(
          {
            role: session.role,
            entries,
            questions,
            lore,
            settings: safeSettings
          },
          200,
          corsHeaders
        );
      }

      // 5. UPLOAD COMPRESSED PHOTO BLOB TO PRIVATE R2
      if (request.method === 'POST' && path === '/api/photos') {
        const contentType = request.headers.get('Content-Type') || 'image/jpeg';
        if (!contentType.startsWith('image/')) {
          return jsonResponse({ error: 'Only image uploads are allowed' }, 400, corsHeaders);
        }

        const buffer = await request.arrayBuffer();
        if (buffer.byteLength === 0 || buffer.byteLength > MAX_UPLOAD_BYTES) {
          return jsonResponse({ error: 'Image exceeds 3 MB upload limit' }, 400, corsHeaders);
        }

        const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
        const photoKey = `${crypto.randomUUID()}.${ext}`;

        await env.BUCKET.put(`${PHOTO_PREFIX}${photoKey}`, buffer, {
          httpMetadata: { contentType }
        });

        const signedUrl = await signPhotoUrl(workerOrigin, secret, photoKey);
        return jsonResponse(
          { ok: true, ref: `r2:${photoKey}`, url: signedUrl },
          201,
          corsHeaders
        );
      }

      // 6. CREATE ENTRY (Friends & Family: immediately live)
      if (request.method === 'POST' && path === '/api/entries') {
        const body = await request.json();
        const entries = await readR2Json(env.BUCKET, STATE_KEYS.ENTRIES, []);
        const photoRefs = normalizePhotoRefsForStorage(body.photos || (body.photoUrl ? [body.photoUrl] : []));

        const newEntry = {
          id: `entry-${crypto.randomUUID().slice(0, 8)}`,
          guestName: String(body.guestName || '').trim(),
          startDate: String(body.startDate || ''),
          endDate: String(body.endDate || ''),
          photos: photoRefs,
          answers: Array.isArray(body.answers) ? body.answers : [],
          status: 'approved',
          reactions: { heart: 0, laugh: 0, cheers: 0 },
          createdAt: new Date().toISOString()
        };

        entries.push(newEntry);
        await writeR2Json(env.BUCKET, STATE_KEYS.ENTRIES, entries);

        const hydrated = await hydrateEntryPhotos(newEntry, workerOrigin, secret);
        return jsonResponse({ entry: hydrated }, 201, corsHeaders);
      }

      // 7. REACT TO ENTRY
      if (request.method === 'POST' && path.match(/^\/api\/entries\/[^/]+\/react$/)) {
        const entryId = decodeURIComponent(path.split('/')[3]);
        const body = await request.json();
        const key = body.reactionKey;
        const delta = body.delta === -1 ? -1 : 1;

        if (!['heart', 'laugh', 'cheers'].includes(key)) {
          return jsonResponse({ error: 'Invalid reaction' }, 400, corsHeaders);
        }

        const entries = await readR2Json(env.BUCKET, STATE_KEYS.ENTRIES, []);
        const idx = entries.findIndex((e) => e.id === entryId);
        if (idx === -1) return jsonResponse({ error: 'Entry not found' }, 404, corsHeaders);

        const reactions = {
          heart: 0,
          laugh: 0,
          cheers: 0,
          ...(entries[idx].reactions || {})
        };
        reactions[key] = Math.max(0, (reactions[key] || 0) + delta);
        entries[idx].reactions = reactions;

        await writeR2Json(env.BUCKET, STATE_KEYS.ENTRIES, entries);
        return jsonResponse({ reactions }, 200, corsHeaders);
      }

      // ======================================================================
      // HOST-ONLY ADMIN ROUTES
      // ======================================================================
      if (session.role !== 'host') {
        return jsonResponse({ error: 'Host Admin PIN required' }, 403, corsHeaders);
      }

      // UPDATE ENTRY
      if (request.method === 'PATCH' && path.startsWith('/api/entries/')) {
        const entryId = decodeURIComponent(path.slice('/api/entries/'.length));
        const patch = await request.json();
        const entries = await readR2Json(env.BUCKET, STATE_KEYS.ENTRIES, []);
        const idx = entries.findIndex((e) => e.id === entryId);
        if (idx === -1) return jsonResponse({ error: 'Entry not found' }, 404, corsHeaders);

        const updated = {
          ...entries[idx],
          ...(patch.guestName !== undefined ? { guestName: String(patch.guestName).trim() } : {}),
          ...(patch.startDate !== undefined ? { startDate: patch.startDate } : {}),
          ...(patch.endDate !== undefined ? { endDate: patch.endDate } : {}),
          ...(Array.isArray(patch.answers) ? { answers: patch.answers } : {})
        };
        entries[idx] = updated;
        await writeR2Json(env.BUCKET, STATE_KEYS.ENTRIES, entries);
        return jsonResponse(
          { entry: await hydrateEntryPhotos(updated, workerOrigin, secret) },
          200,
          corsHeaders
        );
      }

      // DELETE ENTRY (+ delete private R2 photos)
      if (request.method === 'DELETE' && path.startsWith('/api/entries/')) {
        const entryId = decodeURIComponent(path.slice('/api/entries/'.length));
        const entries = await readR2Json(env.BUCKET, STATE_KEYS.ENTRIES, []);
        const target = entries.find((e) => e.id === entryId);
        if (!target) return jsonResponse({ error: 'Entry not found' }, 404, corsHeaders);

        const refs = Array.isArray(target.photos) ? target.photos : [];
        for (const ref of refs) {
          if (typeof ref === 'string' && ref.startsWith('r2:')) {
            await env.BUCKET.delete(`${PHOTO_PREFIX}${ref.slice(3)}`);
          }
        }

        await writeR2Json(
          env.BUCKET,
          STATE_KEYS.ENTRIES,
          entries.filter((e) => e.id !== entryId)
        );
        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      // SAVE QUESTIONS
      if (request.method === 'PUT' && path === '/api/questions') {
        const questions = await request.json();
        await writeR2Json(env.BUCKET, STATE_KEYS.QUESTIONS, questions);
        return jsonResponse({ questions }, 200, corsHeaders);
      }

      // SAVE LORE
      if (request.method === 'PUT' && path === '/api/lore') {
        const lore = await request.json();
        await writeR2Json(env.BUCKET, STATE_KEYS.LORE, lore);
        return jsonResponse({ lore }, 200, corsHeaders);
      }

      // SAVE SETTINGS & PINS
      if (request.method === 'PUT' && path === '/api/settings') {
        const patch = await request.json();
        const current = await ensureSettings(env.BUCKET, env);
        const next = { ...current, ...patch };
        await writeR2Json(env.BUCKET, STATE_KEYS.SETTINGS, next);
        return jsonResponse({ settings: next }, 200, corsHeaders);
      }

      // EXPORT / IMPORT BACKUP
      if (request.method === 'GET' && path === '/api/backup') {
        const [entries, questions, lore, settings] = await Promise.all([
          readR2Json(env.BUCKET, STATE_KEYS.ENTRIES, []),
          ensureQuestions(env.BUCKET),
          ensureLore(env.BUCKET),
          ensureSettings(env.BUCKET, env)
        ]);
        return jsonResponse(
          {
            version: 2,
            exportedAt: new Date().toISOString(),
            guestbook_entries: entries,
            guestbook_questions: questions,
            guestbook_lore: lore,
            guestbook_settings: settings
          },
          200,
          corsHeaders
        );
      }

      if (request.method === 'POST' && path === '/api/backup') {
        const data = await request.json();
        await writeR2Json(env.BUCKET, STATE_KEYS.ENTRIES, data.guestbook_entries || []);
        await writeR2Json(env.BUCKET, STATE_KEYS.QUESTIONS, data.guestbook_questions || DEFAULT_QUESTIONS);
        if (Array.isArray(data.guestbook_lore)) {
          await writeR2Json(env.BUCKET, STATE_KEYS.LORE, data.guestbook_lore);
        }
        if (data.guestbook_settings) {
          await writeR2Json(env.BUCKET, STATE_KEYS.SETTINGS, data.guestbook_settings);
        }
        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      return jsonResponse({ error: 'Not found' }, 404, corsHeaders);
    } catch (err) {
      return jsonResponse({ error: err.message || 'Server error' }, 500, corsHeaders);
    }
  }
};
