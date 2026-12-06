/**
 * js/feed.js
 * View 1: Friends & Family Guestbook Feed (sequential page order),
 * Wallbook background photo collage + peek mode, House Lore hidden gadgets,
 * multi-photo entry carousels, and tap reactions.
 */
(function (global) {
  'use strict';

  const Guestbook = (global.Guestbook = global.Guestbook || {});
  const { StorageService, UI } = Guestbook;

  const REACTION_META = [
    { key: 'heart', emoji: '❤️', label: 'Love' },
    { key: 'laugh', emoji: '😂', label: 'Haha' },
    { key: 'cheers', emoji: '🥂', label: 'Cheers' }
  ];

  const TILE_ROTATIONS = [-3.2, 2.4, -1.8, 3.1, -2.5, 1.5];

  const state = {
    searchQuery: '',
    entries: [],
    lore: [],
    userReactions: {},
    settings: null,
    loreOpen: false,
    spotlightLoreId: null,
    wallbookPeek: false,
    activePhotoIndexByEntry: {}
  };

  function getAllWallbookPhotos() {
    const tiles = [];
    state.entries.forEach((entry) => {
      const photos = Array.isArray(entry.photos) ? entry.photos : [];
      photos.forEach((url) => {
        const safeUrl = UI.safeImageUrl(url);
        if (safeUrl) {
          tiles.push({
            url: safeUrl,
            caption: `${entry.guestName} · ${UI.formatCompactPillDates(entry.startDate, entry.endDate)}`
          });
        }
      });
    });
    return tiles;
  }

  function renderWallbookBackground() {
    const bgEl = document.getElementById('wallbook-bg');
    if (!bgEl) return;

    const photos = getAllWallbookPhotos();
    if (photos.length === 0) {
      bgEl.innerHTML = '';
      return;
    }

    // Repeat subtly when there are only a few photos so the background wall feels full
    const targetCount = Math.max(photos.length, 15);
    const tiles = [];
    for (let i = 0; i < targetCount; i++) {
      const item = photos[i % photos.length];
      const rot = TILE_ROTATIONS[i % TILE_ROTATIONS.length];
      tiles.push(`
        <div
          class="wallbook-tile"
          style="--tile-rot: ${rot}deg;"
          data-lightbox-url="${item.url}"
          data-lightbox-caption="${UI.escapeHtml(item.caption)}"
        >
          <img src="${item.url}" alt="" loading="lazy" />
          <span class="wallbook-tile-caption">${UI.escapeHtml(item.caption)}</span>
        </div>
      `);
    }

    bgEl.innerHTML = tiles.join('');
  }

  function setWallbookPeek(enabled) {
    state.wallbookPeek = Boolean(enabled);
    document.body.classList.toggle('wallbook-peek', state.wallbookPeek);
    const exitBar = document.getElementById('wallbook-exit-bar');
    if (exitBar) exitBar.classList.toggle('hidden', !state.wallbookPeek);
  }

  function openLightbox(url, caption) {
    const modal = document.getElementById('lightbox-modal');
    const img = document.getElementById('lightbox-img');
    const cap = document.getElementById('lightbox-caption');
    const safeUrl = UI.safeImageUrl(url);
    if (!modal || !img || !safeUrl) return;

    img.src = safeUrl;
    if (cap) cap.textContent = caption || '';
    modal.hidden = false;
  }

  function closeLightbox() {
    const modal = document.getElementById('lightbox-modal');
    if (modal) modal.hidden = true;
  }

  function renderLoreDrawer() {
    const drawer = document.getElementById('house-lore-drawer');
    const grid = document.getElementById('lore-cards-grid');
    const toggleBtn = document.getElementById('lore-toggle-btn');
    const countChip = document.getElementById('lore-count-chip');

    if (countChip) countChip.textContent = String(state.lore.length);
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', state.loreOpen ? 'true' : 'false');
    if (!drawer || !grid) return;

    drawer.classList.toggle('hidden', !state.loreOpen);
    if (!state.loreOpen) return;

    grid.innerHTML = state.lore
      .map((item) => {
        const isSpotlight = state.spotlightLoreId === item.id;
        return `
          <div class="lore-card ${isSpotlight ? 'spotlight' : ''}" data-lore-id="${UI.escapeHtml(item.id)}">
            <div class="lore-card-head">
              <span aria-hidden="true">${UI.escapeHtml(item.emoji || '✨')}</span>
              <span>${UI.escapeHtml(item.title)}</span>
            </div>
            <p class="lore-card-note">${UI.escapeHtml(item.note)}</p>
          </div>
        `;
      })
      .join('');
  }

  function renderAnswerValue(answerText) {
    const text = String(answerText || '').trim();
    const starMatch = text.match(/^([1-5]\s*★)\s*(?:—|-)?\s*(.*)$/);
    if (starMatch) {
      const badge = UI.escapeHtml(starMatch[1].replace(/\s+/g, ''));
      const rest = UI.escapeHtml(starMatch[2]);
      return `
        <div class="qa-rating-row">
          <span class="rating-badge">${badge}</span>
          ${rest ? `<span>${rest}</span>` : ''}
        </div>
      `;
    }
    return UI.escapeHtml(text || '—');
  }

  function renderBentoAndHeader() {
    const { entries, settings } = state;
    if (settings) {
      const titleEl = document.getElementById('guestbook-title');
      const subEl = document.getElementById('guestbook-subtitle');
      if (titleEl) titleEl.textContent = settings.guestbookTitle;
      if (subEl) subEl.textContent = settings.welcomeMessage;
      document.title = settings.guestbookTitle;
    }

    const totalNights = entries.reduce(
      (acc, entry) => acc + Math.max(1, UI.calcNights(entry.startDate, entry.endDate)),
      0
    );
    const totalPhotos = entries.reduce(
      (acc, entry) => acc + (Array.isArray(entry.photos) ? entry.photos.length : 0),
      0
    );

    const memoriesEl = document.getElementById('bento-memories');
    const nightsEl = document.getElementById('bento-nights');
    const vibeEl = document.getElementById('bento-vibe');

    if (memoriesEl) memoriesEl.textContent = String(entries.length);
    if (nightsEl) nightsEl.textContent = String(totalNights);
    if (vibeEl) vibeEl.textContent = `${totalPhotos} 📷`;
  }

  function getFilteredSequentialEntries() {
    const q = state.searchQuery.trim().toLowerCase();
    // Preserve sequential guestbook order (#01, #02, #03...)
    const indexed = state.entries.map((entry, idx) => ({
      entry,
      seqNumber: idx + 1
    }));

    if (!q) return indexed;

    return indexed.filter(({ entry }) => {
      const inName = String(entry.guestName || '').toLowerCase().includes(q);
      const inDates = `${entry.startDate} ${entry.endDate}`.toLowerCase().includes(q);
      const inAnswers = (entry.answers || []).some(
        (a) =>
          String(a.answer || '').toLowerCase().includes(q) ||
          String(a.questionText || '').toLowerCase().includes(q)
      );
      return inName || inDates || inAnswers;
    });
  }

  function renderEntriesGrid() {
    const grid = document.getElementById('feed-grid');
    const emptyEl = document.getElementById('feed-empty');
    if (!grid || !emptyEl) return;

    const items = getFilteredSequentialEntries();
    if (items.length === 0) {
      grid.innerHTML = '';
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    grid.innerHTML = items
      .map(({ entry, seqNumber }) => {
        const photos = (Array.isArray(entry.photos) ? entry.photos : [])
          .map((u) => UI.safeImageUrl(u))
          .filter(Boolean);
        const activeIdx = Math.min(
          photos.length - 1,
          Math.max(0, state.activePhotoIndexByEntry[entry.id] || 0)
        );
        const activePhoto = photos[activeIdx] || '';
        const seqLabel = `#${String(seqNumber).padStart(2, '0')}`;

        const userEntryToggles = state.userReactions[entry.id] || {};
        const reactions = entry.reactions || { heart: 0, laugh: 0, cheers: 0 };

        const qaHtml = (entry.answers || [])
          .filter((a) => String(a.answer || '').trim().length > 0)
          .map(
            (a, idx) => `
              <div class="qa-block ${idx === 0 ? 'qa-block-highlight' : ''}">
                <div class="qa-question">${UI.escapeHtml(a.questionText)}</div>
                <div class="qa-answer">${renderAnswerValue(a.answer)}</div>
              </div>
            `
          )
          .join('');

        const reactionButtonsHtml = REACTION_META.map((meta) => {
          const count = reactions[meta.key] || 0;
          const active = Boolean(userEntryToggles[meta.key]);
          return `
            <button
              type="button"
              class="reaction-btn ${active ? 'reacted' : ''}"
              data-entry-id="${UI.escapeHtml(entry.id)}"
              data-reaction="${meta.key}"
              aria-label="${meta.label} (${count})"
              aria-pressed="${active ? 'true' : 'false'}"
            >
              <span class="reaction-emoji" aria-hidden="true">${meta.emoji}</span>
              <span class="reaction-count">${count}</span>
            </button>
          `;
        }).join('');

        const carouselControls =
          photos.length > 1
            ? `
              <span class="entry-photo-count-pill">${activeIdx + 1} / ${photos.length}</span>
              <button
                type="button"
                class="carousel-nav-btn carousel-prev"
                data-carousel-dir="-1"
                data-entry-id="${UI.escapeHtml(entry.id)}"
                aria-label="Previous photo"
              >‹</button>
              <button
                type="button"
                class="carousel-nav-btn carousel-next"
                data-carousel-dir="1"
                data-entry-id="${UI.escapeHtml(entry.id)}"
                aria-label="Next photo"
              >›</button>
              <div class="carousel-dots" aria-hidden="true">
                ${photos
                  .map(
                    (_, i) => `<span class="carousel-dot ${i === activeIdx ? 'active' : ''}"></span>`
                  )
                  .join('')}
              </div>
            `
            : '';

        return `
          <article class="entry-card" data-entry-id="${UI.escapeHtml(entry.id)}">
            ${
              activePhoto
                ? `
              <div class="entry-photo-wrap">
                <img
                  class="entry-photo entry-photo-clickable"
                  src="${activePhoto}"
                  alt="Stay memory from ${UI.escapeHtml(entry.guestName)}"
                  data-lightbox-url="${activePhoto}"
                  data-lightbox-caption="${UI.escapeHtml(
                    `${entry.guestName} · ${UI.formatDateRange(entry.startDate, entry.endDate)}`
                  )}"
                  loading="lazy"
                />
                <span class="entry-seq-badge">${seqLabel}</span>
                ${carouselControls}
                <span class="entry-date-pill">${UI.escapeHtml(
                  UI.formatCompactPillDates(entry.startDate, entry.endDate)
                )}</span>
              </div>
            `
                : ''
            }
            <div class="entry-body">
              <div class="entry-header">
                <div>
                  <h2 class="entry-guest-name">${UI.escapeHtml(entry.guestName)}</h2>
                  <div class="entry-dates-sub">${UI.escapeHtml(
                    UI.formatDateRange(entry.startDate, entry.endDate)
                  )}</div>
                </div>
                ${!activePhoto ? `<span class="mono-pill">${seqLabel}</span>` : ''}
              </div>
              <div class="entry-qa-list">${qaHtml}</div>
              <div class="entry-reactions" role="group" aria-label="Reactions">
                ${reactionButtonsHtml}
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function triggerRandomLoreToast() {
    if (state.lore.length === 0) return;
    const pick = state.lore[Math.floor(Math.random() * state.lore.length)];
    state.spotlightLoreId = pick.id;
    renderLoreDrawer();
    UI.showToast(`${pick.emoji || '🤫'} ${pick.title}: ${pick.note}`);
  }

  async function refresh() {
    const [entries, settings, userReactions, lore] = await Promise.all([
      StorageService.getEntries(),
      StorageService.getSettings(),
      StorageService.getUserReactions(),
      StorageService.getLore()
    ]);

    state.entries = entries;
    state.settings = settings;
    state.userReactions = userReactions;
    state.lore = lore;

    renderWallbookBackground();
    renderLoreDrawer();
    renderBentoAndHeader();
    renderEntriesGrid();
  }

  function scrollToEntry(entryId) {
    const card = document.querySelector(`.entry-card[data-entry-id="${CSS.escape(entryId)}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function bindEvents() {
    const searchInput = document.getElementById('feed-search');
    const clearBtn = document.getElementById('feed-search-clear');

    if (searchInput && clearBtn) {
      searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        clearBtn.classList.toggle('hidden', state.searchQuery.length === 0);
        renderEntriesGrid();
      });

      clearBtn.addEventListener('click', () => {
        state.searchQuery = '';
        searchInput.value = '';
        clearBtn.classList.add('hidden');
        renderEntriesGrid();
        searchInput.focus();
      });
    }

    // House Lore Drawer toggle & shuffle
    const loreToggleBtn = document.getElementById('lore-toggle-btn');
    if (loreToggleBtn) {
      loreToggleBtn.addEventListener('click', () => {
        state.loreOpen = !state.loreOpen;
        renderLoreDrawer();
      });
    }

    const loreShuffleBtn = document.getElementById('lore-shuffle-btn');
    if (loreShuffleBtn) {
      loreShuffleBtn.addEventListener('click', () => {
        if (state.lore.length === 0) return;
        const others = state.lore.filter((l) => l.id !== state.spotlightLoreId);
        const pool = others.length > 0 ? others : state.lore;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        state.spotlightLoreId = pick.id;
        renderLoreDrawer();
      });
    }

    // Interactive Bento Wallbook card -> shares random curated house secret
    const bentoVibeCard = document.getElementById('bento-vibe-card');
    if (bentoVibeCard) {
      bentoVibeCard.addEventListener('click', triggerRandomLoreToast);
    }

    // Wallbook Peek toggle
    const peekBtn = document.getElementById('wallbook-peek-btn');
    const exitBtn = document.getElementById('wallbook-exit-btn');
    if (peekBtn) peekBtn.addEventListener('click', () => setWallbookPeek(!state.wallbookPeek));
    if (exitBtn) exitBtn.addEventListener('click', () => setWallbookPeek(false));

    // Lightbox clicks (from Wallbook tiles or entry card photos)
    const wallbookBg = document.getElementById('wallbook-bg');
    if (wallbookBg) {
      wallbookBg.addEventListener('click', (e) => {
        if (!state.wallbookPeek) return;
        const tile = e.target.closest('.wallbook-tile');
        if (tile) openLightbox(tile.dataset.lightboxUrl, tile.dataset.lightboxCaption);
      });
    }

    const lbClose = document.getElementById('lightbox-close-btn');
    const lbModal = document.getElementById('lightbox-modal');
    if (lbClose) lbClose.addEventListener('click', closeLightbox);
    if (lbModal) {
      lbModal.addEventListener('click', (e) => {
        if (e.target === lbModal) closeLightbox();
      });
    }

    // Feed grid delegation: reactions, multi-photo carousel, and lightbox zoom
    const grid = document.getElementById('feed-grid');
    if (grid) {
      grid.addEventListener('click', async (e) => {
        const navBtn = e.target.closest('.carousel-nav-btn');
        if (navBtn) {
          const entryId = navBtn.dataset.entryId;
          const dir = Number(navBtn.dataset.carouselDir || 1);
          const entry = state.entries.find((item) => item.id === entryId);
          if (!entry || !Array.isArray(entry.photos) || entry.photos.length < 2) return;
          const cur = state.activePhotoIndexByEntry[entryId] || 0;
          const next = (cur + dir + entry.photos.length) % entry.photos.length;
          state.activePhotoIndexByEntry[entryId] = next;
          renderEntriesGrid();
          return;
        }

        const photoImg = e.target.closest('.entry-photo-clickable');
        if (photoImg) {
          openLightbox(photoImg.dataset.lightboxUrl, photoImg.dataset.lightboxCaption);
          return;
        }

        const btn = e.target.closest('.reaction-btn');
        if (!btn) return;

        const entryId = btn.dataset.entryId;
        const reactionKey = btn.dataset.reaction;
        if (!entryId || !reactionKey) return;

        try {
          const result = await StorageService.toggleReaction(entryId, reactionKey);
          const entry = state.entries.find((item) => item.id === entryId);
          if (entry) entry.reactions = result.reactions;

          state.userReactions[entryId] = state.userReactions[entryId] || {};
          if (result.reacted) {
            state.userReactions[entryId][reactionKey] = true;
          } else {
            delete state.userReactions[entryId][reactionKey];
          }

          btn.classList.toggle('reacted', result.reacted);
          btn.setAttribute('aria-pressed', result.reacted ? 'true' : 'false');
          const countEl = btn.querySelector('.reaction-count');
          if (countEl) countEl.textContent = String(result.reactions[reactionKey] || 0);

          btn.classList.remove('popping');
          void btn.offsetWidth;
          btn.classList.add('popping');
        } catch (err) {
          UI.showToast(err.message || 'Could not save reaction', 'error');
        }
      });
    }
  }

  Guestbook.Feed = {
    init() {
      bindEvents();
      return refresh();
    },
    refresh,
    scrollToEntry,
    setWallbookPeek,
    closeLightbox
  };
})(window);
