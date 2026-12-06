/**
 * js/api.js
 * Dual-mode StorageService abstraction layer:
 * - Local Mode (default when Config.CLOUDFLARE_API_URL === ''): runs 100% client-side in localStorage.
 * - Cloudflare R2 Mode (when Config.CLOUDFLARE_API_URL is set): stores all entries, state, and
 *   private compressed JPEG photos in a private Cloudflare R2 bucket gated by House/Host PINs.
 */
(function (global) {
  'use strict';

  const Guestbook = (global.Guestbook = global.Guestbook || {});
  const { DEFAULT_SETTINGS, DEFAULT_QUESTIONS, DEFAULT_LORE, createSeedEntries } = Guestbook.Seed;

  const KEYS = {
    ENTRIES: 'guestbook_entries',
    QUESTIONS: 'guestbook_questions',
    SETTINGS: 'guestbook_settings',
    LORE: 'guestbook_lore',
    USER_REACTIONS: 'guestbook_user_reactions',
    SCHEMA_VERSION: 'guestbook_schema_version',
    CLOUD_SESSION: 'guestbook_cloud_session'
  };

  const CURRENT_SCHEMA_VERSION = '2';

  let cloudBootstrapCache = null;

  function getApiBaseUrl() {
    const raw = (Guestbook.Config && Guestbook.Config.CLOUDFLARE_API_URL) || '';
    return String(raw).trim().replace(/\/+$/, '');
  }

  function isCloudMode() {
    return getApiBaseUrl().length > 0;
  }

  function getCloudSession() {
    try {
      const raw = global.sessionStorage.getItem(KEYS.CLOUD_SESSION);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.token || (parsed.expiresAt && Date.now() > parsed.expiresAt)) {
        global.sessionStorage.removeItem(KEYS.CLOUD_SESSION);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function setCloudSession(session) {
    cloudBootstrapCache = null;
    if (!session) {
      global.sessionStorage.removeItem(KEYS.CLOUD_SESSION);
      return;
    }
    global.sessionStorage.setItem(KEYS.CLOUD_SESSION, JSON.stringify(session));
  }

  async function apiFetch(path, options = {}) {
    const base = getApiBaseUrl();
    const session = getCloudSession();
    const headers = new Headers(options.headers || {});

    if (session && session.token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${session.token}`);
    }
    if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(`${base}${path}`, {
      ...options,
      headers
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && path !== '/api/auth/unlock') {
        setCloudSession(null);
      }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  async function fetchCloudBootstrap(forceRefresh = false) {
    if (cloudBootstrapCache && !forceRefresh) {
      return cloudBootstrapCache;
    }
    cloudBootstrapCache = await apiFetch('/api/bootstrap', { method: 'GET' });
    return cloudBootstrapCache;
  }

  function invalidateCloudCache() {
    cloudBootstrapCache = null;
  }

  function generateId(prefix) {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return `${prefix}-${global.crypto.randomUUID().slice(0, 8)}`;
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function readJson(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      console.warn(`[StorageService] Failed reading key "${key}":`, err);
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      throw new Error(
        'Browser storage quota exceeded. Try exporting a JSON backup or uploading fewer/smaller photos.'
      );
    }
  }

  function normalizeEntryPhotos(entry) {
    const list = Array.isArray(entry.photos)
      ? entry.photos.filter(Boolean)
      : entry.photoUrl
      ? [entry.photoUrl]
      : [];
    return {
      ...entry,
      photos: list,
      photoUrl: list[0] || entry.photoUrl || ''
    };
  }

  const StorageService = {
    KEYS,
    isCloudMode,

    isUnlocked() {
      if (!isCloudMode()) return true;
      return Boolean(getCloudSession());
    },

    getCloudRole() {
      const s = getCloudSession();
      return s ? s.role : null;
    },

    lockCloudSession() {
      setCloudSession(null);
    },

    async unlockWithPin(pin) {
      if (!isCloudMode()) {
        const isHost = await this.verifyHostPin(pin);
        if (isHost) return { ok: true, role: 'host' };
        const isGuest = await this.verifyGuestPin(pin);
        if (isGuest) return { ok: true, role: 'guest' };
        return { ok: false };
      }

      try {
        const res = await apiFetch('/api/auth/unlock', {
          method: 'POST',
          body: JSON.stringify({ pin: String(pin) })
        });
        if (res.ok && res.token) {
          setCloudSession({
            token: res.token,
            role: res.role,
            expiresAt: res.expiresAt
          });
          return { ok: true, role: res.role };
        }
        return { ok: false };
      } catch {
        return { ok: false };
      }
    },

    async init() {
      if (isCloudMode()) {
        if (global.localStorage.getItem(KEYS.USER_REACTIONS) === null) {
          writeJson(KEYS.USER_REACTIONS, {});
        }
        return;
      }

      const currentVer = global.localStorage.getItem(KEYS.SCHEMA_VERSION);
      if (currentVer !== CURRENT_SCHEMA_VERSION) {
        const existingEntries = readJson(KEYS.ENTRIES, null);
        const looksLikeUntouchedV1Seed =
          Array.isArray(existingEntries) &&
          existingEntries.some((e) => e.id === 'entry-jonah') &&
          existingEntries.length === 3;

        if (!existingEntries || looksLikeUntouchedV1Seed) {
          writeJson(KEYS.SETTINGS, { ...DEFAULT_SETTINGS });
          writeJson(KEYS.QUESTIONS, DEFAULT_QUESTIONS.map((q) => ({ ...q })));
          writeJson(KEYS.ENTRIES, createSeedEntries());
        } else {
          const upgraded = existingEntries.map((e) =>
            normalizeEntryPhotos({ ...e, status: 'approved' })
          );
          writeJson(KEYS.ENTRIES, upgraded);
        }

        if (global.localStorage.getItem(KEYS.LORE) === null) {
          writeJson(KEYS.LORE, DEFAULT_LORE.map((l) => ({ ...l })));
        }
        global.localStorage.setItem(KEYS.SCHEMA_VERSION, CURRENT_SCHEMA_VERSION);
      }

      if (global.localStorage.getItem(KEYS.SETTINGS) === null) {
        writeJson(KEYS.SETTINGS, { ...DEFAULT_SETTINGS });
      }
      if (global.localStorage.getItem(KEYS.QUESTIONS) === null) {
        writeJson(KEYS.QUESTIONS, DEFAULT_QUESTIONS.map((q) => ({ ...q })));
      }
      if (global.localStorage.getItem(KEYS.LORE) === null) {
        writeJson(KEYS.LORE, DEFAULT_LORE.map((l) => ({ ...l })));
      }
      if (global.localStorage.getItem(KEYS.ENTRIES) === null) {
        writeJson(KEYS.ENTRIES, createSeedEntries());
      }
      if (global.localStorage.getItem(KEYS.USER_REACTIONS) === null) {
        writeJson(KEYS.USER_REACTIONS, {});
      }
    },

    // ========================================================================
    // ENTRIES (Collection: guestbook_entries)
    // ========================================================================

    async getEntries() {
      if (isCloudMode()) {
        const data = await fetchCloudBootstrap(true);
        return (data.entries || []).map(normalizeEntryPhotos);
      }
      const entries = readJson(KEYS.ENTRIES, []).map(normalizeEntryPhotos);
      entries.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      return entries;
    },

    async createEntry(payload) {
      if (isCloudMode()) {
        const res = await apiFetch('/api/entries', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        invalidateCloudCache();
        return normalizeEntryPhotos(res.entry);
      }

      const entries = readJson(KEYS.ENTRIES, []);
      const photos = Array.isArray(payload.photos)
        ? payload.photos.filter(Boolean)
        : payload.photoUrl
        ? [payload.photoUrl]
        : [];

      const newEntry = {
        id: generateId('entry'),
        guestName: String(payload.guestName || '').trim(),
        startDate: payload.startDate,
        endDate: payload.endDate,
        photos,
        photoUrl: photos[0] || '',
        answers: Array.isArray(payload.answers) ? payload.answers : [],
        status: 'approved',
        reactions: { heart: 0, laugh: 0, cheers: 0 },
        createdAt: new Date().toISOString()
      };

      entries.push(newEntry);
      writeJson(KEYS.ENTRIES, entries);
      return normalizeEntryPhotos(newEntry);
    },

    async updateEntry(id, patch) {
      if (isCloudMode()) {
        const res = await apiFetch(`/api/entries/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(patch)
        });
        invalidateCloudCache();
        return normalizeEntryPhotos(res.entry);
      }

      const entries = readJson(KEYS.ENTRIES, []);
      const idx = entries.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Entry not found.');
      entries[idx] = normalizeEntryPhotos({ ...entries[idx], ...patch });
      writeJson(KEYS.ENTRIES, entries);
      return entries[idx];
    },

    async deleteEntry(id) {
      if (isCloudMode()) {
        await apiFetch(`/api/entries/${encodeURIComponent(id)}`, {
          method: 'DELETE'
        });
        invalidateCloudCache();
        return true;
      }

      const entries = readJson(KEYS.ENTRIES, []);
      writeJson(
        KEYS.ENTRIES,
        entries.filter((e) => e.id !== id)
      );
      return true;
    },

    async toggleReaction(entryId, reactionKey) {
      const validKeys = ['heart', 'laugh', 'cheers'];
      if (!validKeys.includes(reactionKey)) {
        throw new Error('Unsupported reaction type.');
      }

      const userReactions = readJson(KEYS.USER_REACTIONS, {});
      const entryToggles = userReactions[entryId] || {};
      const alreadyReacted = Boolean(entryToggles[reactionKey]);

      if (isCloudMode()) {
        const res = await apiFetch(`/api/entries/${encodeURIComponent(entryId)}/react`, {
          method: 'POST',
          body: JSON.stringify({ reactionKey, delta: alreadyReacted ? -1 : 1 })
        });
        if (alreadyReacted) delete entryToggles[reactionKey];
        else entryToggles[reactionKey] = true;
        userReactions[entryId] = entryToggles;
        writeJson(KEYS.USER_REACTIONS, userReactions);
        invalidateCloudCache();
        return { reactions: res.reactions, reacted: !alreadyReacted };
      }

      const entries = readJson(KEYS.ENTRIES, []);
      const idx = entries.findIndex((e) => e.id === entryId);
      if (idx === -1) throw new Error('Entry not found.');

      const currentCounts = {
        heart: 0,
        laugh: 0,
        cheers: 0,
        ...(entries[idx].reactions || {})
      };

      if (alreadyReacted) {
        currentCounts[reactionKey] = Math.max(0, currentCounts[reactionKey] - 1);
        delete entryToggles[reactionKey];
      } else {
        currentCounts[reactionKey] += 1;
        entryToggles[reactionKey] = true;
      }

      entries[idx].reactions = currentCounts;
      userReactions[entryId] = entryToggles;

      writeJson(KEYS.ENTRIES, entries);
      writeJson(KEYS.USER_REACTIONS, userReactions);

      return {
        reactions: currentCounts,
        reacted: !alreadyReacted
      };
    },

    async getUserReactions() {
      return readJson(KEYS.USER_REACTIONS, {});
    },

    // ========================================================================
    // MULTI-MEDIA UPLOAD ABSTRACTION (Private Cloudflare R2 Blob Upload)
    // ========================================================================

    async uploadPhoto(photoAsset) {
      if (typeof photoAsset === 'string') return photoAsset;
      if (!photoAsset || !photoAsset.dataUrl) throw new Error('No photo provided.');

      if (isCloudMode() && photoAsset.blob) {
        const res = await apiFetch('/api/photos', {
          method: 'POST',
          headers: {
            'Content-Type': photoAsset.blob.type || 'image/jpeg'
          },
          body: photoAsset.blob
        });
        return res.ref; // Canonical `r2:<key>` reference
      }

      return photoAsset.dataUrl;
    },

    async uploadPhotos(photoAssets) {
      if (!Array.isArray(photoAssets) || photoAssets.length === 0) return [];
      const urls = [];
      for (const asset of photoAssets) {
        const url = await this.uploadPhoto(asset);
        if (url) urls.push(url);
      }
      return urls;
    },

    // ========================================================================
    // QUESTIONS (Collection: guestbook_questions)
    // ========================================================================

    async getQuestions({ activeOnly = false } = {}) {
      let questions;
      if (isCloudMode()) {
        const data = await fetchCloudBootstrap();
        questions = (data.questions || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
      } else {
        questions = readJson(KEYS.QUESTIONS, [])
          .slice()
          .sort((a, b) => (a.order || 0) - (b.order || 0));
      }
      return activeOnly ? questions.filter((q) => q.active) : questions;
    },

    async saveQuestions(questions) {
      const normalized = questions.map((q, index) => ({
        id: q.id || generateId('q'),
        label: String(q.label || '').trim(),
        placeholder: String(q.placeholder || '').trim(),
        type: ['text', 'textarea', 'rating'].includes(q.type) ? q.type : 'text',
        active: Boolean(q.active),
        order: index + 1,
        ...(Array.isArray(q.options) && q.options.length ? { options: q.options } : {})
      }));

      if (isCloudMode()) {
        await apiFetch('/api/questions', {
          method: 'PUT',
          body: JSON.stringify(normalized)
        });
        invalidateCloudCache();
        return normalized;
      }

      writeJson(KEYS.QUESTIONS, normalized);
      return normalized;
    },

    // ========================================================================
    // CURATED HOUSE LORE / GADGETS (Collection: guestbook_lore)
    // ========================================================================

    async getLore() {
      if (isCloudMode()) {
        const data = await fetchCloudBootstrap();
        return data.lore || DEFAULT_LORE;
      }
      return readJson(KEYS.LORE, DEFAULT_LORE);
    },

    async saveLore(loreList) {
      const normalized = loreList.map((item) => ({
        id: item.id || generateId('lore'),
        emoji: String(item.emoji || '✨').trim(),
        title: String(item.title || '').trim(),
        note: String(item.note || '').trim()
      }));

      if (isCloudMode()) {
        await apiFetch('/api/lore', {
          method: 'PUT',
          body: JSON.stringify(normalized)
        });
        invalidateCloudCache();
        return normalized;
      }

      writeJson(KEYS.LORE, normalized);
      return normalized;
    },

    // ========================================================================
    // SETTINGS & PIN VERIFICATION
    // ========================================================================

    async getSettings() {
      if (isCloudMode()) {
        const data = await fetchCloudBootstrap();
        return { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
      }
      return {
        ...DEFAULT_SETTINGS,
        ...readJson(KEYS.SETTINGS, {})
      };
    },

    async updateSettings(patch) {
      if (isCloudMode()) {
        const res = await apiFetch('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(patch)
        });
        invalidateCloudCache();
        return res.settings;
      }

      const current = await this.getSettings();
      const next = { ...current, ...patch };
      writeJson(KEYS.SETTINGS, next);
      return next;
    },

    async verifyGuestPin(pin) {
      if (isCloudMode()) {
        const res = await this.unlockWithPin(pin);
        return res.ok;
      }
      const settings = await this.getSettings();
      return String(pin) === String(settings.guestPin);
    },

    async verifyHostPin(pin) {
      if (isCloudMode()) {
        const res = await this.unlockWithPin(pin);
        return res.ok && res.role === 'host';
      }
      const settings = await this.getSettings();
      return String(pin) === String(settings.hostPin);
    },

    // ========================================================================
    // BACKUP EXPORT / IMPORT & DEMO RESET
    // ========================================================================

    async exportBackup() {
      if (isCloudMode()) {
        return apiFetch('/api/backup', { method: 'GET' });
      }
      const [entries, questions, settings, lore] = await Promise.all([
        this.getEntries(),
        this.getQuestions(),
        this.getSettings(),
        this.getLore()
      ]);
      return {
        version: 2,
        exportedAt: new Date().toISOString(),
        guestbook_entries: entries,
        guestbook_questions: questions,
        guestbook_settings: settings,
        guestbook_lore: lore
      };
    },

    async importBackup(data) {
      if (!data || typeof data !== 'object') {
        throw new Error('Invalid backup file format.');
      }
      if (
        !Array.isArray(data.guestbook_entries) ||
        !Array.isArray(data.guestbook_questions) ||
        typeof data.guestbook_settings !== 'object'
      ) {
        throw new Error(
          'Backup JSON must include guestbook_entries, guestbook_questions, and guestbook_settings.'
        );
      }

      if (isCloudMode()) {
        await apiFetch('/api/backup', {
          method: 'POST',
          body: JSON.stringify(data)
        });
        invalidateCloudCache();
        return true;
      }

      writeJson(
        KEYS.ENTRIES,
        data.guestbook_entries.map((e) => normalizeEntryPhotos({ ...e, status: 'approved' }))
      );
      await this.saveQuestions(data.guestbook_questions);
      await this.updateSettings(data.guestbook_settings);
      if (Array.isArray(data.guestbook_lore)) {
        await this.saveLore(data.guestbook_lore);
      }
      return true;
    },

    async resetToDemo() {
      if (isCloudMode()) {
        await apiFetch('/api/backup', {
          method: 'POST',
          body: JSON.stringify({
            guestbook_entries: createSeedEntries(),
            guestbook_questions: DEFAULT_QUESTIONS,
            guestbook_lore: DEFAULT_LORE,
            guestbook_settings: DEFAULT_SETTINGS
          })
        });
        invalidateCloudCache();
        return true;
      }

      writeJson(KEYS.SETTINGS, { ...DEFAULT_SETTINGS });
      writeJson(KEYS.QUESTIONS, DEFAULT_QUESTIONS.map((q) => ({ ...q })));
      writeJson(KEYS.LORE, DEFAULT_LORE.map((l) => ({ ...l })));
      writeJson(KEYS.ENTRIES, createSeedEntries());
      writeJson(KEYS.USER_REACTIONS, {});
      global.localStorage.setItem(KEYS.SCHEMA_VERSION, CURRENT_SCHEMA_VERSION);
      return true;
    }
  };

  Guestbook.StorageService = StorageService;
})(window);
