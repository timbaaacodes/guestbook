/**
 * js/admin.js
 * View 3: Host Admin Console (4-cell PIN gate, Tab A Entries & House Lore editor,
 * Tab B Interactive Visual Visit Calendar & Summary, Tab C Question/PIN Builder & JSON Backup).
 * Friends & Family edition: no approval queue — all entries are live immediately.
 */
(function (global) {
  'use strict';

  const Guestbook = (global.Guestbook = global.Guestbook || {});
  const { StorageService, Seed, UI } = Guestbook;

  const state = {
    unlocked: false,
    activeTab: 'entries', // 'entries' | 'calendar' | 'settings'
    entries: [],
    questions: [],
    lore: [],
    settings: null,
    pinController: null,
    calendarMonth: new Date().getMonth(),
    calendarYear: new Date().getFullYear(),
    selectedDateIso: null,
    selectedEntryId: null,
    editingQuestionId: null,
    onDataChanged: null
  };

  async function reloadData({ notifyFeed = false } = {}) {
    const [entries, questions, settings, lore] = await Promise.all([
      StorageService.getEntries(),
      StorageService.getQuestions(),
      StorageService.getSettings(),
      StorageService.getLore()
    ]);
    state.entries = entries;
    state.questions = questions;
    state.settings = settings;
    state.lore = lore;
    renderActiveTab();

    if (notifyFeed && state.onDataChanged) {
      await state.onDataChanged();
    }
  }

  // ========================================================================
  // PIN AUTHENTICATION GATE
  // ========================================================================

  function renderPinGate() {
    const gate = document.getElementById('admin-pin-gate');
    const workspace = document.getElementById('admin-workspace');
    const lockBtn = document.getElementById('admin-lock-btn');

    if (state.unlocked) {
      gate.classList.add('hidden');
      workspace.classList.remove('hidden');
      lockBtn.classList.remove('hidden');
      return;
    }

    gate.classList.remove('hidden');
    workspace.classList.add('hidden');
    lockBtn.classList.add('hidden');

    const container = document.getElementById('admin-pin-container');
    const errorEl = document.getElementById('admin-pin-error');
    if (errorEl) errorEl.textContent = '';

    state.pinController = UI.createSegmentedPinInput(container, {
      ariaLabelPrefix: 'Host Admin PIN digit',
      onChange() {
        if (errorEl) errorEl.textContent = '';
      },
      async onComplete(val) {
        const ok = await StorageService.verifyHostPin(val);
        if (!ok) {
          if (errorEl) errorEl.textContent = 'Incorrect Host PIN. Try again.';
          state.pinController.triggerError();
          return;
        }
        state.unlocked = true;
        UI.showToast('Host Admin unlocked', 'success');
        await reloadData();
        renderPinGate();
      }
    });

    global.setTimeout(() => {
      if (state.pinController) state.pinController.focus();
    }, 60);
  }

  // ========================================================================
  // TAB A: ENTRIES & HOUSE LORE CURATOR
  // ========================================================================

  function renderAdminEntryCard(entry, seqNumber) {
    const photos = Array.isArray(entry.photos) ? entry.photos : [];
    const safePhoto = UI.safeImageUrl(photos[0] || entry.photoUrl);
    const seqLabel = `#${String(seqNumber).padStart(2, '0')}`;
    const qaSummary = (entry.answers || [])
      .slice(0, 3)
      .map(
        (a) => `
          <div class="qa-block">
            <div class="qa-question">${UI.escapeHtml(a.questionText)}</div>
            <div class="qa-answer">${UI.escapeHtml(a.answer)}</div>
          </div>
        `
      )
      .join('');

    return `
      <article class="admin-entry-card" data-entry-id="${UI.escapeHtml(entry.id)}">
        <div class="admin-entry-top">
          ${
            safePhoto
              ? `<img class="admin-entry-thumb" src="${safePhoto}" alt="Photo from ${UI.escapeHtml(
                  entry.guestName
                )}" />`
              : ''
          }
          <div style="flex: 1; min-width: 0;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <h4 style="margin:0; font-family:var(--font-display); font-size:1.05rem;">
                <span class="mono-pill" style="margin-right:6px;">${seqLabel}</span>
                ${UI.escapeHtml(entry.guestName)}
              </h4>
              <span class="mono-pill">${photos.length} photo${photos.length === 1 ? '' : 's'}</span>
            </div>
            <div class="entry-dates-sub" style="margin-top:4px;">
              ${UI.escapeHtml(UI.formatDateRange(entry.startDate, entry.endDate))} · ${UI.escapeHtml(
                UI.formatDurationBadge(entry.startDate, entry.endDate)
              )}
            </div>
          </div>
        </div>

        ${qaSummary ? `<div class="entry-qa-list">${qaSummary}</div>` : ''}

        <div class="admin-actions-row">
          <button type="button" class="btn btn-secondary btn-sm" data-action="edit" data-id="${UI.escapeHtml(
            entry.id
          )}">Edit Entry</button>
          <button type="button" class="btn btn-danger-soft btn-sm" data-action="delete" data-id="${UI.escapeHtml(
            entry.id
          )}">Delete</button>
        </div>
      </article>
    `;
  }

  function renderEntriesAndLoreTab(panel) {
    const loreHtml = state.lore
      .map(
        (item) => `
        <div class="question-row">
          <div class="question-row-top">
            <div>
              <div style="font-weight: 700;">
                <span aria-hidden="true">${UI.escapeHtml(item.emoji || '✨')}</span>
                ${UI.escapeHtml(item.title)}
              </div>
              <div class="field-hint" style="margin-top:4px; font-size:13px;">${UI.escapeHtml(
                item.note
              )}</div>
            </div>
            <button type="button" class="btn btn-danger-soft btn-sm" data-lore-delete="${UI.escapeHtml(
              item.id
            )}">Delete</button>
          </div>
        </div>
      `
      )
      .join('');

    panel.innerHTML = `
      <div class="admin-section-header">
        <h3 class="admin-section-title">Guestbook Chapters (${state.entries.length})</h3>
        <span class="mono-label">PAGE SEQUENCE</span>
      </div>
      <div class="admin-list">
        ${
          state.entries.length > 0
            ? state.entries.map((e, i) => renderAdminEntryCard(e, i + 1)).join('')
            : `<div class="empty-state" style="padding: 28px 18px;">
                <p class="empty-text">No entries yet.</p>
               </div>`
        }
      </div>

      <section class="settings-panel" style="margin-top: 24px;">
        <div class="admin-section-header" style="margin-top:0;">
          <h3 class="admin-section-title">Curated House Lore &amp; Secrets (${state.lore.length})</h3>
          <span class="mono-label">HIDDEN GADGETS</span>
        </div>
        <p class="field-hint" style="margin: 0 0 12px;">
          Fun insider facts revealed in the "🤫 House Lore" drawer &amp; random tip gadget (e.g. Sascha's espresso martini).
        </p>

        <div class="form-stack" style="margin-bottom: 16px;">
          ${loreHtml || '<p class="empty-text">No house lore added yet.</p>'}
        </div>

        <form id="add-lore-form" class="form-stack" style="padding-top:14px; border-top:1px solid var(--border-hairline);">
          <span class="mono-label">ADD NEW HOUSE LORE SECRET</span>
          <div class="field-row-2">
            <div class="field-group">
              <label class="field-label" for="new-lore-emoji">Emoji</label>
              <input id="new-lore-emoji" type="text" class="text-input" value="🍸" maxlength="4" required />
            </div>
            <div class="field-group">
              <label class="field-label" for="new-lore-title">Short Title</label>
              <input id="new-lore-title" type="text" class="text-input" placeholder="e.g. Sascha's Rule" required />
            </div>
          </div>
          <div class="field-group">
            <label class="field-label" for="new-lore-note">Curated Info / Secret</label>
            <textarea id="new-lore-note" class="textarea-input" style="min-height:66px;" placeholder="e.g. Always keep espresso beans stocked when Sascha visits..." required></textarea>
          </div>
          <div>
            <button type="submit" class="btn btn-accent">+ Add House Lore</button>
          </div>
        </form>
      </section>
    `;

    panel.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const action = btn.dataset.action;

        if (action === 'delete') {
          if (global.confirm('Permanently delete this guestbook entry?')) {
            await StorageService.deleteEntry(id);
            UI.showToast('Entry deleted.');
            await reloadData({ notifyFeed: true });
          }
        } else if (action === 'edit') {
          openEditEntryModal(id);
        }
      });
    });

    panel.querySelectorAll('[data-lore-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const lid = btn.dataset.loreDelete;
        const next = state.lore.filter((l) => l.id !== lid);
        await StorageService.saveLore(next);
        UI.showToast('House lore removed.');
        await reloadData({ notifyFeed: true });
      });
    });

    document.getElementById('add-lore-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const emoji = document.getElementById('new-lore-emoji').value.trim() || '✨';
      const title = document.getElementById('new-lore-title').value.trim();
      const note = document.getElementById('new-lore-note').value.trim();
      if (!title || !note) return;

      const next = state.lore.concat({
        id: `lore-${Date.now().toString(36)}`,
        emoji,
        title,
        note
      });
      await StorageService.saveLore(next);
      UI.showToast('House lore added!', 'success');
      await reloadData({ notifyFeed: true });
    });
  }

  function openEditEntryModal(entryId) {
    const entry = state.entries.find((e) => e.id === entryId);
    if (!entry) return;

    const modal = document.getElementById('edit-entry-modal');
    const body = document.getElementById('edit-entry-body');
    if (!modal || !body) return;

    body.innerHTML = `
      <form id="edit-entry-form" class="form-stack">
        <div class="field-group">
          <label class="field-label" for="edit-guest-name">Guest Name(s)</label>
          <input id="edit-guest-name" type="text" class="text-input" value="${UI.escapeHtml(
            entry.guestName
          )}" required />
        </div>
        <div class="field-row-2">
          <div class="field-group">
            <label class="field-label" for="edit-start-date">Check-in</label>
            <input id="edit-start-date" type="date" class="text-input" value="${UI.escapeHtml(
              entry.startDate
            )}" required />
          </div>
          <div class="field-group">
            <label class="field-label" for="edit-end-date">Check-out</label>
            <input id="edit-end-date" type="date" class="text-input" value="${UI.escapeHtml(
              entry.endDate
            )}" required />
          </div>
        </div>
        ${(entry.answers || [])
          .map(
            (a, idx) => `
          <div class="field-group">
            <label class="field-label" for="edit-ans-${idx}">${UI.escapeHtml(a.questionText)}</label>
            <textarea id="edit-ans-${idx}" class="textarea-input edit-ans-field" data-idx="${idx}" style="min-height:66px;">${UI.escapeHtml(
              a.answer
            )}</textarea>
          </div>
        `
          )
          .join('')}
        <div style="display:flex; gap:10px; justify-content:flex-end; padding-top:6px;">
          <button type="button" class="btn btn-secondary" id="edit-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `;

    modal.hidden = false;

    const closeEditor = () => {
      modal.hidden = true;
    };

    document.getElementById('edit-cancel-btn').addEventListener('click', closeEditor);
    document.getElementById('edit-entry-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const guestName = document.getElementById('edit-guest-name').value.trim();
      const startDate = document.getElementById('edit-start-date').value;
      const endDate = document.getElementById('edit-end-date').value;
      const updatedAnswers = (entry.answers || []).map((a, idx) => {
        const field = document.getElementById(`edit-ans-${idx}`);
        return { ...a, answer: field ? field.value.trim() : a.answer };
      });

      await StorageService.updateEntry(entry.id, {
        guestName: guestName || entry.guestName,
        startDate,
        endDate: endDate < startDate ? startDate : endDate,
        answers: updatedAnswers
      });
      closeEditor();
      UI.showToast('Entry updated', 'success');
      await reloadData({ notifyFeed: true });
    });
  }

  // ========================================================================
  // TAB B: VISUAL VISIT CALENDAR & SUMMARY
  // ========================================================================

  function getEntriesOnDate(isoDate) {
    return state.entries.filter(
      (e) => e.startDate && e.endDate && isoDate >= e.startDate && isoDate <= e.endDate
    );
  }

  function renderVisitSummaryCard(entriesToShow, titleLabel) {
    if (!entriesToShow || entriesToShow.length === 0) {
      return `
        <div class="visit-summary-card">
          <span class="mono-label">VISIT SUMMARY</span>
          <p class="empty-text" style="margin-top:8px;">
            Tap any highlighted date or guest pill above to inspect their stay highlights and photo.
          </p>
        </div>
      `;
    }

    return entriesToShow
      .map((entry) => {
        const photos = Array.isArray(entry.photos) ? entry.photos : [];
        const safePhoto = UI.safeImageUrl(photos[0] || entry.photoUrl);
        const highlights = (entry.answers || [])
          .slice(0, 3)
          .map(
            (a) => `
              <div class="qa-block">
                <div class="qa-question">${UI.escapeHtml(a.questionText)}</div>
                <div class="qa-answer">${UI.escapeHtml(a.answer)}</div>
              </div>
            `
          )
          .join('');

        return `
          <div class="visit-summary-card">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:12px; flex-wrap:wrap;">
              <span class="mono-label">${UI.escapeHtml(titleLabel || 'STAY SUMMARY')}</span>
              <span class="mono-pill">${photos.length} photo${photos.length === 1 ? '' : 's'}</span>
            </div>
            <div class="admin-entry-top" style="margin-bottom:14px;">
              ${
                safePhoto
                  ? `<img class="admin-entry-thumb" src="${safePhoto}" alt="Stay photo from ${UI.escapeHtml(
                      entry.guestName
                    )}" />`
                  : ''
              }
              <div>
                <h4 style="margin:0; font-family:var(--font-display); font-size:1.15rem;">
                  ${UI.escapeHtml(entry.guestName)}
                </h4>
                <div class="entry-dates-sub" style="margin-top:4px;">
                  ${UI.escapeHtml(UI.formatDateRange(entry.startDate, entry.endDate))} ·
                  <strong>${UI.escapeHtml(UI.formatDurationBadge(entry.startDate, entry.endDate))}</strong>
                </div>
              </div>
            </div>
            <div class="entry-qa-list">${highlights}</div>
          </div>
        `;
      })
      .join('');
  }

  function renderCalendarTab(panel) {
    const totalGuests = state.entries.length;
    const totalNights = state.entries.reduce(
      (acc, e) => acc + Math.max(1, UI.calcNights(e.startDate, e.endDate)),
      0
    );
    const totalPhotos = state.entries.reduce(
      (acc, e) => acc + (Array.isArray(e.photos) ? e.photos.length : 0),
      0
    );

    const year = state.calendarYear;
    const month = state.calendarMonth;
    const firstOfMonth = new Date(year, month, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const monthTitle = new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric'
    }).format(firstOfMonth);
    const todayIso = Seed.toIsoDate(new Date());

    const cells = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthDays - i);
      cells.push({ iso: Seed.toIsoDate(d), dayNum: d.getDate(), outside: true });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ iso: Seed.toIsoDate(d), dayNum: day, outside: false });
    }
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      for (let t = 1; t <= 7 - remainder; t++) {
        const d = new Date(year, month + 1, t);
        cells.push({ iso: Seed.toIsoDate(d), dayNum: d.getDate(), outside: true });
      }
    }

    const daysHtml = cells
      .map((cell) => {
        const stays = getEntriesOnDate(cell.iso);
        const hasStay = stays.length > 0;
        const isStart = stays.some((s) => s.startDate === cell.iso);
        const isEnd = stays.some((s) => s.endDate === cell.iso);
        const isSelected = state.selectedDateIso === cell.iso;
        const isToday = cell.iso === todayIso;

        const classes = [
          'cal-day',
          cell.outside ? 'outside' : '',
          hasStay ? 'has-stay' : '',
          isStart ? 'stay-start' : '',
          isEnd ? 'stay-end' : '',
          isSelected ? 'selected' : '',
          isToday ? 'today' : ''
        ]
          .filter(Boolean)
          .join(' ');

        const avatarsHtml = stays
          .slice(0, 2)
          .map(
            (s) =>
              `<span class="cal-initial-pill" title="${UI.escapeHtml(
                s.guestName
              )}">${UI.escapeHtml(UI.getInitials(s.guestName))}</span>`
          )
          .join('');

        return `
          <button
            type="button"
            class="${classes}"
            data-date="${cell.iso}"
            aria-label="${cell.iso}${hasStay ? ` (${stays.length} stay)` : ''}"
          >
            <span class="cal-day-num">${cell.dayNum}</span>
            ${hasStay ? `<div class="cal-avatars">${avatarsHtml}</div>` : ''}
          </button>
        `;
      })
      .join('');

    const guestPillsHtml = state.entries
      .map((entry) => {
        const active = state.selectedEntryId === entry.id;
        return `
          <button
            type="button"
            class="guest-jump-pill ${active ? 'active' : ''}"
            data-jump-entry="${UI.escapeHtml(entry.id)}"
          >
            <span class="cal-initial-pill">${UI.escapeHtml(UI.getInitials(entry.guestName))}</span>
            <span>${UI.escapeHtml(entry.guestName)}</span>
          </button>
        `;
      })
      .join('');

    let summaryEntries = [];
    let summaryTitle = '';
    if (state.selectedEntryId) {
      const found = state.entries.find((e) => e.id === state.selectedEntryId);
      if (found) {
        summaryEntries = [found];
        summaryTitle = 'GUEST STAY SUMMARY';
      }
    } else if (state.selectedDateIso) {
      summaryEntries = getEntriesOnDate(state.selectedDateIso);
      summaryTitle = `STAYS ON ${state.selectedDateIso}`;
    } else if (state.entries.length > 0) {
      summaryEntries = [state.entries[state.entries.length - 1]];
      summaryTitle = 'LATEST CHAPTER';
    }

    panel.innerHTML = `
      <section class="bento-strip" aria-label="Hosting stats">
        <div class="bento-card">
          <span class="bento-label mono-label">CHAPTERS</span>
          <strong class="bento-value">${totalGuests}</strong>
          <span class="bento-meta">entries logged</span>
        </div>
        <div class="bento-card">
          <span class="bento-label mono-label">NIGHTS HOSTED</span>
          <strong class="bento-value">${totalNights}</strong>
          <span class="bento-meta">across all stays</span>
        </div>
        <div class="bento-card bento-card-accent">
          <span class="bento-label mono-label">WALLBOOK</span>
          <strong class="bento-value">${totalPhotos}</strong>
          <span class="bento-meta">total photos</span>
        </div>
      </section>

      <div class="calendar-shell">
        <div class="calendar-nav">
          <button type="button" class="btn btn-secondary btn-sm" id="cal-prev-btn" aria-label="Previous month">← Prev</button>
          <h3 class="calendar-month-title">${UI.escapeHtml(monthTitle)}</h3>
          <button type="button" class="btn btn-secondary btn-sm" id="cal-next-btn" aria-label="Next month">Next →</button>
        </div>

        <div class="calendar-weekdays mono-label">
          <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
        </div>

        <div class="calendar-days-grid">${daysHtml}</div>

        <div class="calendar-guest-pills">
          <span class="mono-label" style="align-self:center; margin-right:4px;">GUESTS:</span>
          ${guestPillsHtml || '<span class="field-hint">No stays recorded yet</span>'}
        </div>
      </div>

      ${renderVisitSummaryCard(summaryEntries, summaryTitle)}
    `;

    document.getElementById('cal-prev-btn').addEventListener('click', () => {
      state.calendarMonth -= 1;
      if (state.calendarMonth < 0) {
        state.calendarMonth = 11;
        state.calendarYear -= 1;
      }
      renderCalendarTab(panel);
    });

    document.getElementById('cal-next-btn').addEventListener('click', () => {
      state.calendarMonth += 1;
      if (state.calendarMonth > 11) {
        state.calendarMonth = 0;
        state.calendarYear += 1;
      }
      renderCalendarTab(panel);
    });

    panel.querySelectorAll('.cal-day').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedDateIso = btn.dataset.date;
        state.selectedEntryId = null;
        renderCalendarTab(panel);
      });
    });

    panel.querySelectorAll('[data-jump-entry]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entryId = btn.dataset.jumpEntry;
        const entry = state.entries.find((e) => e.id === entryId);
        state.selectedEntryId = entryId;
        state.selectedDateIso = entry ? entry.startDate : null;
        if (entry && entry.startDate) {
          const dt = UI.parseLocalDate(entry.startDate);
          if (dt) {
            state.calendarYear = dt.getFullYear();
            state.calendarMonth = dt.getMonth();
          }
        }
        renderCalendarTab(panel);
      });
    });
  }

  // ========================================================================
  // TAB C: QUESTION & SETTINGS EDITOR + JSON BACKUP
  // ========================================================================

  function typeLabel(type, options) {
    if (type === 'textarea') return 'Long Text';
    if (type === 'rating') {
      return Array.isArray(options) && options.length ? 'Multiple Choice' : '1-5 Star Rating';
    }
    return 'Short Text';
  }

  function renderSettingsTab(panel) {
    const settings = state.settings || Seed.DEFAULT_SETTINGS;

    const questionsHtml = state.questions
      .map((q, index) => {
        const isEditing = state.editingQuestionId === q.id;
        if (isEditing) {
          return `
            <div class="question-row" data-qid="${UI.escapeHtml(q.id)}">
              <div class="field-group">
                <label class="field-label">Question Prompt</label>
                <input type="text" class="text-input edit-q-label" value="${UI.escapeHtml(q.label)}" />
              </div>
              <div class="field-row-2">
                <div class="field-group">
                  <label class="field-label">Type</label>
                  <select class="select-input edit-q-type">
                    <option value="text" ${q.type === 'text' ? 'selected' : ''}>Short Text</option>
                    <option value="textarea" ${q.type === 'textarea' ? 'selected' : ''}>Long Text</option>
                    <option value="rating" ${q.type === 'rating' ? 'selected' : ''}>Rating / Choice</option>
                  </select>
                </div>
                <div class="field-group">
                  <label class="field-label">Placeholder</label>
                  <input type="text" class="text-input edit-q-placeholder" value="${UI.escapeHtml(
                    q.placeholder || ''
                  )}" />
                </div>
              </div>
              <div class="field-group">
                <label class="field-label">Optional Choice Chips (comma-separated, for Rating/Choice)</label>
                <input type="text" class="text-input edit-q-options" placeholder="Leave blank for 1-5 stars + excuse" value="${UI.escapeHtml(
                  Array.isArray(q.options) ? q.options.join(', ') : ''
                )}" />
              </div>
              <div class="admin-actions-row">
                <button type="button" class="btn btn-primary btn-sm" data-q-save="${UI.escapeHtml(q.id)}">Save Prompt</button>
                <button type="button" class="btn btn-secondary btn-sm" data-q-cancel="${UI.escapeHtml(q.id)}">Cancel</button>
              </div>
            </div>
          `;
        }

        return `
          <div class="question-row" data-qid="${UI.escapeHtml(q.id)}">
            <div class="question-row-top">
              <div>
                <span class="type-badge">${UI.escapeHtml(typeLabel(q.type, q.options))}</span>
                <div style="font-weight: 600; margin-top: 6px;">${UI.escapeHtml(q.label)}</div>
                ${
                  q.placeholder
                    ? `<div class="field-hint" style="margin-top:2px;">Placeholder: "${UI.escapeHtml(
                        q.placeholder
                      )}"</div>`
                    : ''
                }
              </div>

              <label class="switch-wrap" title="Toggle active">
                <input
                  type="checkbox"
                  class="switch-input q-toggle-active"
                  data-qid="${UI.escapeHtml(q.id)}"
                  ${q.active ? 'checked' : ''}
                />
                <span class="switch-track"></span>
              </label>
            </div>

            <div class="question-row-controls">
              <div class="admin-actions-row">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  data-q-move="up"
                  data-idx="${index}"
                  ${index === 0 ? 'disabled' : ''}
                  aria-label="Move question up"
                >↑</button>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  data-q-move="down"
                  data-idx="${index}"
                  ${index === state.questions.length - 1 ? 'disabled' : ''}
                  aria-label="Move question down"
                >↓</button>
              </div>
              <div class="admin-actions-row">
                <button type="button" class="btn btn-secondary btn-sm" data-q-edit="${UI.escapeHtml(q.id)}">Edit</button>
                <button type="button" class="btn btn-danger-soft btn-sm" data-q-delete="${UI.escapeHtml(q.id)}">Delete</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    panel.innerHTML = `
      <section class="settings-panel">
        <div class="admin-section-header" style="margin-top:0;">
          <h3 class="admin-section-title">Guestbook Identity &amp; PINs</h3>
          <span class="mono-label">GENERAL</span>
        </div>

        <form id="admin-settings-form" class="form-stack">
          <div class="field-group">
            <label class="field-label" for="set-title">Guestbook Title</label>
            <input id="set-title" type="text" class="text-input" value="${UI.escapeHtml(
              settings.guestbookTitle
            )}" required />
          </div>

          <div class="field-group">
            <label class="field-label" for="set-welcome">Welcome Subtitle</label>
            <textarea id="set-welcome" class="textarea-input" style="min-height:70px;">${UI.escapeHtml(
              settings.welcomeMessage
            )}</textarea>
          </div>

          <div class="field-row-2">
            <div class="field-group">
              <label class="field-label" for="set-guest-pin">Guest House PIN (4 digits)</label>
              <input id="set-guest-pin" type="tel" inputmode="numeric" maxlength="4" pattern="\\d{4}" class="text-input" value="${UI.escapeHtml(
                settings.guestPin
              )}" required />
            </div>
            <div class="field-group">
              <label class="field-label" for="set-host-pin">Host Admin PIN (4 digits)</label>
              <input id="set-host-pin" type="tel" inputmode="numeric" maxlength="4" pattern="\\d{4}" class="text-input" value="${UI.escapeHtml(
                settings.hostPin
              )}" required />
            </div>
          </div>

          <div>
            <button type="submit" class="btn btn-primary">Save Title &amp; PINs</button>
          </div>
        </form>
      </section>

      <section class="settings-panel">
        <div class="admin-section-header" style="margin-top:0;">
          <h3 class="admin-section-title">Questionnaire Prompts (${state.questions.length})</h3>
          <span class="mono-label">NO-CODE BUILDER</span>
        </div>

        <div class="form-stack" style="margin-bottom: 18px;">
          ${questionsHtml || '<p class="empty-text">No questions yet. Add one below!</p>'}
        </div>

        <form id="add-question-form" class="form-stack" style="padding-top:16px; border-top:1px solid var(--border-hairline);">
          <span class="mono-label">ADD NEW QUESTION</span>
          <div class="field-group">
            <label class="field-label" for="new-q-label">Prompt Label</label>
            <input id="new-q-label" type="text" class="text-input" placeholder="e.g. Best Munich beer garden?" required />
          </div>
          <div class="field-row-2">
            <div class="field-group">
              <label class="field-label" for="new-q-type">Question Type</label>
              <select id="new-q-type" class="select-input">
                <option value="text">Short Text</option>
                <option value="textarea">Long Text</option>
                <option value="rating">Fun Rating / Multiple Choice</option>
              </select>
            </div>
            <div class="field-group">
              <label class="field-label" for="new-q-placeholder">Hint / Placeholder</label>
              <input id="new-q-placeholder" type="text" class="text-input" placeholder="Optional helper text..." />
            </div>
          </div>
          <div id="new-q-options-wrap" class="field-group hidden">
            <label class="field-label" for="new-q-options">Multiple Choice Options (optional, comma-separated)</label>
            <input id="new-q-options" type="text" class="text-input" placeholder="Leave blank for 1-5 stars + excuse, or e.g. Yes, Definitely, Maybe" />
          </div>
          <div>
            <button type="submit" class="btn btn-accent">+ Add Question</button>
          </div>
        </form>
      </section>

      <section class="settings-panel">
        <div class="admin-section-header" style="margin-top:0;">
          <h3 class="admin-section-title">Backup &amp; V2 Migration</h3>
          <span class="mono-label">JSON PORTABILITY</span>
        </div>
        <p class="field-hint" style="margin: 0 0 14px;">
          Export all entries, questions, House Lore, and settings as a single JSON file before migrating to Firebase or Supabase.
        </p>

        <div class="admin-actions-row">
          <button type="button" class="btn btn-primary btn-sm" id="export-json-btn">⬇ Export JSON Backup</button>
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            ⬆ Import JSON Backup
            <input id="import-json-input" type="file" accept="application/json,.json" hidden />
          </label>
          <button type="button" class="btn btn-danger-soft btn-sm" id="reset-demo-btn">Reset Demo Data</button>
        </div>
      </section>
    `;

    document.getElementById('admin-settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const guestbookTitle = document.getElementById('set-title').value.trim();
      const welcomeMessage = document.getElementById('set-welcome').value.trim();
      const guestPin = document.getElementById('set-guest-pin').value.trim();
      const hostPin = document.getElementById('set-host-pin').value.trim();

      if (!/^\d{4}$/.test(guestPin) || !/^\d{4}$/.test(hostPin)) {
        UI.showToast('Both PINs must be exactly 4 numeric digits.', 'error');
        return;
      }

      await StorageService.updateSettings({
        guestbookTitle: guestbookTitle || Seed.DEFAULT_SETTINGS.guestbookTitle,
        welcomeMessage,
        guestPin,
        hostPin
      });
      UI.showToast('Settings & PINs saved', 'success');
      await reloadData({ notifyFeed: true });
    });

    const newTypeSel = document.getElementById('new-q-type');
    const newOptWrap = document.getElementById('new-q-options-wrap');
    newTypeSel.addEventListener('change', () => {
      newOptWrap.classList.toggle('hidden', newTypeSel.value !== 'rating');
    });

    document.getElementById('add-question-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const label = document.getElementById('new-q-label').value.trim();
      const type = newTypeSel.value;
      const placeholder = document.getElementById('new-q-placeholder').value.trim();
      const rawOptions = document.getElementById('new-q-options').value;
      const options =
        type === 'rating'
          ? rawOptions
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

      if (!label) return;
      const next = state.questions.concat({
        id: `q-${Date.now().toString(36)}`,
        label,
        placeholder,
        type,
        active: true,
        order: state.questions.length + 1,
        ...(options.length ? { options } : {})
      });
      await StorageService.saveQuestions(next);
      UI.showToast('Question added', 'success');
      await reloadData();
    });

    panel.querySelectorAll('.q-toggle-active').forEach((chk) => {
      chk.addEventListener('change', async () => {
        const qid = chk.dataset.qid;
        const next = state.questions.map((q) =>
          q.id === qid ? { ...q, active: chk.checked } : q
        );
        await StorageService.saveQuestions(next);
        state.questions = await StorageService.getQuestions();
        UI.showToast(chk.checked ? 'Question enabled' : 'Question hidden');
      });
    });

    panel.querySelectorAll('[data-q-move]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.idx);
        const dir = btn.dataset.qMove === 'up' ? -1 : 1;
        const swapIdx = idx + dir;
        if (swapIdx < 0 || swapIdx >= state.questions.length) return;
        const copy = state.questions.slice();
        const temp = copy[idx];
        copy[idx] = copy[swapIdx];
        copy[swapIdx] = temp;
        await StorageService.saveQuestions(copy);
        await reloadData();
      });
    });

    panel.querySelectorAll('[data-q-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editingQuestionId = btn.dataset.qEdit;
        renderSettingsTab(panel);
      });
    });

    panel.querySelectorAll('[data-q-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editingQuestionId = null;
        renderSettingsTab(panel);
      });
    });

    panel.querySelectorAll('[data-q-save]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const qid = btn.dataset.qSave;
        const row = panel.querySelector(`.question-row[data-qid="${CSS.escape(qid)}"]`);
        if (!row) return;
        const label = row.querySelector('.edit-q-label').value.trim();
        const type = row.querySelector('.edit-q-type').value;
        const placeholder = row.querySelector('.edit-q-placeholder').value.trim();
        const rawOpts = row.querySelector('.edit-q-options').value;
        const options =
          type === 'rating'
            ? rawOpts
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [];

        if (!label) {
          UI.showToast('Question label cannot be empty.', 'error');
          return;
        }

        const next = state.questions.map((q) => {
          if (q.id !== qid) return q;
          const updated = { ...q, label, type, placeholder };
          if (options.length) updated.options = options;
          else delete updated.options;
          return updated;
        });

        state.editingQuestionId = null;
        await StorageService.saveQuestions(next);
        UI.showToast('Question updated', 'success');
        await reloadData();
      });
    });

    panel.querySelectorAll('[data-q-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const qid = btn.dataset.qDelete;
        if (!global.confirm('Delete this question from the questionnaire?')) return;
        const next = state.questions.filter((q) => q.id !== qid);
        await StorageService.saveQuestions(next);
        UI.showToast('Question removed.');
        await reloadData();
      });
    });

    document.getElementById('export-json-btn').addEventListener('click', async () => {
      const backup = await StorageService.exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `guestbook-backup-${Seed.toIsoDate(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      UI.showToast('JSON backup downloaded', 'success');
    });

    document.getElementById('import-json-input').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        await StorageService.importBackup(parsed);
        UI.showToast('Backup restored successfully!', 'success');
        await reloadData({ notifyFeed: true });
      } catch (err) {
        UI.showToast(err.message || 'Could not import JSON backup.', 'error');
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('reset-demo-btn').addEventListener('click', async () => {
      if (!global.confirm('Reset all entries, lore, questions, and PINs back to the demo starter data?')) {
        return;
      }
      await StorageService.resetToDemo();
      UI.showToast('Demo data restored', 'success');
      await reloadData({ notifyFeed: true });
    });
  }

  function renderActiveTab() {
    const entriesPanel = document.getElementById('admin-tab-entries');
    const calPanel = document.getElementById('admin-tab-calendar');
    const setPanel = document.getElementById('admin-tab-settings');
    if (!entriesPanel || !calPanel || !setPanel) return;

    entriesPanel.hidden = state.activeTab !== 'entries';
    calPanel.hidden = state.activeTab !== 'calendar';
    setPanel.hidden = state.activeTab !== 'settings';

    document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
    });

    if (!state.unlocked) return;

    if (state.activeTab === 'entries') renderEntriesAndLoreTab(entriesPanel);
    else if (state.activeTab === 'calendar') renderCalendarTab(calPanel);
    else if (state.activeTab === 'settings') renderSettingsTab(setPanel);
  }

  function bindEvents({ onBackToFeed, onDataChanged }) {
    state.onDataChanged = onDataChanged;

    document.getElementById('admin-back-btn').addEventListener('click', () => {
      if (onBackToFeed) onBackToFeed();
    });

    document.getElementById('admin-lock-btn').addEventListener('click', () => {
      state.unlocked = false;
      renderPinGate();
      UI.showToast('Host Admin locked');
    });

    document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.dataset.tab || 'entries';
        renderActiveTab();
      });
    });

    const editModal = document.getElementById('edit-entry-modal');
    const editCloseBtn = document.getElementById('edit-entry-close-btn');
    if (editCloseBtn) {
      editCloseBtn.addEventListener('click', () => {
        if (editModal) editModal.hidden = true;
      });
    }
    if (editModal) {
      editModal.addEventListener('click', (e) => {
        if (e.target === editModal) editModal.hidden = true;
      });
    }
  }

  async function open() {
    if (StorageService.isCloudMode() && StorageService.getCloudRole() === 'host') {
      state.unlocked = true;
    }
    await reloadData();
    renderPinGate();
  }

  Guestbook.Admin = {
    init: bindEvents,
    open
  };
})(window);
