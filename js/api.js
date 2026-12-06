/**
 * js/api.js
 * Clean StorageService abstraction layer.
 * Friends & Family edition: entries publish directly once the Guest House PIN passes.
 * All methods return Promises so V1 localStorage calls can be swapped for
 * Firebase Firestore/Storage or Supabase in V2 without rewriting UI components.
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
    SCHEMA_VERSION: 'guestbook_schema_version'
  };

  const CURRENT_SCHEMA_VERSION = '2';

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
    } catch (err) {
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

    /**
     * Seeds localStorage on first launch and upgrades untouched V1 demo data to V2 Munich edition.
     */
    async init() {
      // TODO: V2 Cloud Swap — Hydrate initial settings, questions, lore, and entries from Firestore/Supabase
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
          // Preserve custom user entries while ensuring all entries are immediately live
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
    // ENTRIES (Collection: guestbook_entries) — Chronological Sequence
    // ========================================================================

    async getEntries() {
      // TODO: V2 Cloud Swap — Query Firebase Firestore or Supabase ordered by `createdAt` ASC (sequence order):
      // Firebase: await getDocs(query(collection(db, 'guestbook_entries'), orderBy('createdAt', 'asc')))
      // Supabase: await supabase.from('guestbook_entries').select('*').order('created_at', { ascending: true })
      const entries = readJson(KEYS.ENTRIES, []).map(normalizeEntryPhotos);
      entries.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      return entries;
    },

    async createEntry(payload) {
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
        status: 'approved', // Friends & family: goes live immediately
        reactions: { heart: 0, laugh: 0, cheers: 0 },
        createdAt: new Date().toISOString()
      };

      // TODO: V2 Cloud Swap — Insert document into Firestore / Supabase table:
      // Firebase: await addDoc(collection(db, 'guestbook_entries'), newEntry)
      // Supabase: await supabase.from('guestbook_entries').insert(newEntry).select().single()
      entries.push(newEntry);
      writeJson(KEYS.ENTRIES, entries);
      return normalizeEntryPhotos(newEntry);
    },

    async updateEntry(id, patch) {
      // TODO: V2 Cloud Swap — Update remote entry record
      const entries = readJson(KEYS.ENTRIES, []);
      const idx = entries.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Entry not found.');
      entries[idx] = normalizeEntryPhotos({ ...entries[idx], ...patch });
      writeJson(KEYS.ENTRIES, entries);
      return entries[idx];
    },

    async deleteEntry(id) {
      // TODO: V2 Cloud Swap — Delete entry document (and associated Storage photos)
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

      // TODO: V2 Cloud Swap — Atomic increment in Firestore or Supabase RPC
      const entries = readJson(KEYS.ENTRIES, []);
      const idx = entries.findIndex((e) => e.id === entryId);
      if (idx === -1) throw new Error('Entry not found.');

      const userReactions = readJson(KEYS.USER_REACTIONS, {});
      const entryToggles = userReactions[entryId] || {};
      const alreadyReacted = Boolean(entryToggles[reactionKey]);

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
    // MULTI-MEDIA UPLOAD ABSTRACTION
    // ========================================================================

    async uploadPhoto(photoAsset) {
      if (typeof photoAsset === 'string') return photoAsset;
      if (!photoAsset || !photoAsset.dataUrl) throw new Error('No photo provided.');

      // TODO: V2 Cloud Swap — Upload `photoAsset.blob` to Firebase Storage / Supabase Storage
      // and return the public download URL.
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
      // TODO: V2 Cloud Swap — Fetch ordered questions from Firestore / Supabase
      const questions = readJson(KEYS.QUESTIONS, [])
        .slice()
        .sort((a, b) => (a.order || 0) - (b.order || 0));

      return activeOnly ? questions.filter((q) => q.active) : questions;
    },

    async saveQuestions(questions) {
      // TODO: V2 Cloud Swap — Batch upsert `guestbook_questions`
      const normalized = questions.map((q, index) => ({
        id: q.id || generateId('q'),
        label: String(q.label || '').trim(),
        placeholder: String(q.placeholder || '').trim(),
        type: ['text', 'textarea', 'rating'].includes(q.type) ? q.type : 'text',
        active: Boolean(q.active),
        order: index + 1,
        ...(Array.isArray(q.options) && q.options.length ? { options: q.options } : {})
      }));
      writeJson(KEYS.QUESTIONS, normalized);
      return normalized;
    },

    // ========================================================================
    // CURATED HOUSE LORE / GADGETS (Collection: guestbook_lore)
    // ========================================================================

    async getLore() {
      // TODO: V2 Cloud Swap — Fetch curated house secrets/lore collection
      return readJson(KEYS.LORE, DEFAULT_LORE);
    },

    async saveLore(loreList) {
      // TODO: V2 Cloud Swap — Persist curated house secrets/lore collection
      const normalized = loreList.map((item) => ({
        id: item.id || generateId('lore'),
        emoji: String(item.emoji || '✨').trim(),
        title: String(item.title || '').trim(),
        note: String(item.note || '').trim()
      }));
      writeJson(KEYS.LORE, normalized);
      return normalized;
    },

    // ========================================================================
    // SETTINGS & PIN VERIFICATION (Collection: guestbook_settings)
    // ========================================================================

    async getSettings() {
      // TODO: V2 Cloud Swap — Fetch settings doc
      return {
        ...DEFAULT_SETTINGS,
        ...readJson(KEYS.SETTINGS, {})
      };
    },

    async updateSettings(patch) {
      // TODO: V2 Cloud Swap — Update settings doc
      const current = await this.getSettings();
      const next = { ...current, ...patch };
      writeJson(KEYS.SETTINGS, next);
      return next;
    },

    async verifyGuestPin(pin) {
      // TODO: V2 Cloud Swap — Verify via Cloud Function / Edge Function
      const settings = await this.getSettings();
      return String(pin) === String(settings.guestPin);
    },

    async verifyHostPin(pin) {
      // TODO: V2 Cloud Swap — Replace with Firebase Auth / Supabase Auth or server-side PIN check
      const settings = await this.getSettings();
      return String(pin) === String(settings.hostPin);
    },

    // ========================================================================
    // BACKUP EXPORT / IMPORT & DEMO RESET
    // ========================================================================

    async exportBackup() {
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

      // TODO: V2 Cloud Swap — Batch import into Firestore / Supabase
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
