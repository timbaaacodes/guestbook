/**
 * js/submit.js
 * View 2: Mobile-first 4-step Guest Submission Modal.
 * Supports multi-photo upload with client-side Canvas compression, quick-stamp presets,
 * dynamic Munich/house questionnaire, Secret House PIN gate, and instant live publishing.
 */
(function (global) {
  'use strict';

  const Guestbook = (global.Guestbook = global.Guestbook || {});
  const { StorageService, ImageUtils, Seed, UI } = Guestbook;

  const MAX_PHOTOS_PER_ENTRY = 6;

  const state = {
    step: 1, // 1..4, or 5 = live confirmation screen
    guestName: '',
    startDate: '',
    endDate: '',
    photoAssets: [], // array of { dataUrl, blob?, originalBytes?, compressedBytes?, width?, isPreset?, presetId? }
    questions: [],
    answersById: {}, // { [questionId]: { rating?: number, choice?: string, text?: string } }
    pinController: null,
    submitting: false,
    createdEntryId: null,
    onSubmittedCallback: null
  };

  function getTodayIso() {
    return Seed.toIsoDate(new Date());
  }

  function getYesterdayIso() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return Seed.toIsoDate(d);
  }

  function updateModalChrome() {
    const stepLabel = document.getElementById('submit-step-label');
    const titleEl = document.getElementById('submit-modal-title');
    const progressEl = document.getElementById('submit-progress-bar');

    const titles = {
      1: 'Who stayed & when?',
      2: 'Add photos to the Wallbook',
      3: 'Before you leave...',
      4: 'Secret House PIN',
      5: 'Live on the Wallbook!'
    };

    if (stepLabel) {
      stepLabel.textContent =
        state.step <= 4 ? `STEP ${state.step} OF 4` : 'PUBLISHED TO WALLBOOK';
    }
    if (titleEl) {
      titleEl.textContent = titles[state.step] || 'Sign the Guestbook';
    }
    if (progressEl) {
      progressEl.classList.toggle('hidden', state.step === 5);
      progressEl.querySelectorAll('.step-segment').forEach((seg) => {
        const idx = Number(seg.dataset.step);
        seg.classList.toggle('active', idx === state.step);
        seg.classList.toggle('done', idx < state.step);
      });
    }
  }

  function renderStep1(body, footer) {
    const durationText = UI.formatDurationBadge(state.startDate, state.endDate);
    body.innerHTML = `
      <div class="form-stack">
        <div class="field-group">
          <label class="field-label" for="sub-guest-name">Guest Name(s)</label>
          <input
            id="sub-guest-name"
            type="text"
            class="text-input"
            placeholder="e.g. Sascha, Elena & Pickles"
            value="${UI.escapeHtml(state.guestName)}"
            maxlength="80"
            required
          />
          <span class="field-hint">Include partners, kids, or dramatic pets.</span>
        </div>

        <div class="field-row-2">
          <div class="field-group">
            <label class="field-label" for="sub-start-date">Check-in</label>
            <input
              id="sub-start-date"
              type="date"
              class="text-input"
              value="${UI.escapeHtml(state.startDate)}"
            />
          </div>
          <div class="field-group">
            <label class="field-label" for="sub-end-date">Check-out</label>
            <input
              id="sub-end-date"
              type="date"
              class="text-input"
              value="${UI.escapeHtml(state.endDate)}"
            />
          </div>
        </div>

        <div id="sub-duration-pill" class="duration-preview-pill">
          <span aria-hidden="true">🗓</span>
          <span>${UI.escapeHtml(durationText)}</span>
        </div>
      </div>
    `;

    footer.innerHTML = `
      <button type="button" class="btn btn-secondary" id="sub-cancel-btn">Cancel</button>
      <button type="button" class="btn btn-primary" id="sub-next-1">Next: Add Photos →</button>
    `;

    const nameInput = document.getElementById('sub-guest-name');
    const startInput = document.getElementById('sub-start-date');
    const endInput = document.getElementById('sub-end-date');
    const durPill = document.getElementById('sub-duration-pill');

    function syncDates() {
      state.startDate = startInput.value;
      state.endDate = endInput.value;
      if (state.startDate && state.endDate && state.endDate < state.startDate) {
        state.endDate = state.startDate;
        endInput.value = state.startDate;
      }
      if (durPill) {
        durPill.innerHTML = `<span aria-hidden="true">🗓</span><span>${UI.escapeHtml(
          UI.formatDurationBadge(state.startDate, state.endDate)
        )}</span>`;
      }
    }

    nameInput.addEventListener('input', (e) => {
      state.guestName = e.target.value;
    });
    startInput.addEventListener('change', syncDates);
    endInput.addEventListener('change', syncDates);

    document.getElementById('sub-cancel-btn').addEventListener('click', close);
    document.getElementById('sub-next-1').addEventListener('click', () => {
      if (!state.guestName.trim()) {
        UI.showToast('Please enter your name(s) first.', 'error');
        nameInput.focus();
        return;
      }
      if (!state.startDate || !state.endDate) {
        UI.showToast('Please select check-in and check-out dates.', 'error');
        return;
      }
      state.step = 2;
      renderCurrentStep();
    });

    global.setTimeout(() => nameInput.focus(), 40);
  }

  function renderStep2(body, footer) {
    const count = state.photoAssets.length;
    const totalOriginal = state.photoAssets.reduce((sum, p) => sum + (p.originalBytes || 0), 0);
    const totalCompressed = state.photoAssets.reduce(
      (sum, p) => sum + (p.compressedBytes || 0),
      0
    );

    const galleryHtml =
      count > 0
        ? `
        <div class="multi-photo-grid">
          ${state.photoAssets
            .map(
              (asset, idx) => `
            <div class="multi-photo-tile">
              <img src="${UI.safeImageUrl(asset.dataUrl)}" alt="Selected photo ${idx + 1}" />
              <button
                type="button"
                class="multi-photo-remove"
                data-remove-photo="${idx}"
                aria-label="Remove photo ${idx + 1}"
              >✕</button>
            </div>
          `
            )
            .join('')}
        </div>
        ${
          totalOriginal > 0
            ? `<div class="mono-label">Compressed ${ImageUtils.formatBytes(
                totalOriginal
              )} → ${ImageUtils.formatBytes(totalCompressed)} (${count}/${MAX_PHOTOS_PER_ENTRY} photos)</div>`
            : `<div class="mono-label">${count} / ${MAX_PHOTOS_PER_ENTRY} photos pinned to Wallbook</div>`
        }
      `
        : '';

    const presetsHtml = Seed.PHOTO_PRESETS.map((preset) => {
      const selected = state.photoAssets.some((p) => p.presetId === preset.id);
      return `
        <button
          type="button"
          class="stamp-preset-btn ${selected ? 'selected' : ''}"
          data-preset-id="${preset.id}"
        >
          <img class="stamp-thumb" src="${preset.url}" alt="" />
          <span>${UI.escapeHtml(preset.label)}</span>
        </button>
      `;
    }).join('');

    body.innerHTML = `
      <div class="form-stack">
        ${galleryHtml}

        ${
          count < MAX_PHOTOS_PER_ENTRY
            ? `
          <label class="photo-dropzone" style="min-height: ${count > 0 ? '115px' : '175px'};" for="sub-photo-input">
            <span style="font-size: ${count > 0 ? '24px' : '32px'};" aria-hidden="true">📸</span>
            <strong style="font-family: var(--font-display); font-size: 0.98rem;">
              ${
                count > 0
                  ? 'Add more photos from camera or library'
                  : 'Tap to upload 1 or more photos'
              }
            </strong>
            <span class="field-hint">
              Select multiple photos at once — auto-resized to 800px JPEG for the background Wallbook
            </span>
            <input
              id="sub-photo-input"
              class="photo-file-input"
              type="file"
              accept="image/*"
              multiple
            />
          </label>
        `
            : ''
        }

        <div class="stamp-presets-section">
          <span class="mono-label">OR TAP QUICK-STAMP PRESETS TO ADD TO YOUR STACK</span>
          <div class="stamp-presets-grid">${presetsHtml}</div>
        </div>
      </div>
    `;

    footer.innerHTML = `
      <button type="button" class="btn btn-secondary" id="sub-back-2">← Back</button>
      <button type="button" class="btn btn-primary" id="sub-next-2">
        ${count > 0 ? `Next (${count} photo${count > 1 ? 's' : ''}) →` : 'Skip Photos →'}
      </button>
    `;

    const fileInput = document.getElementById('sub-photo-input');
    if (fileInput) {
      fileInput.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;

        const remaining = MAX_PHOTOS_PER_ENTRY - state.photoAssets.length;
        const batch = files.slice(0, remaining);
        if (files.length > remaining) {
          UI.showToast(`Added first ${remaining} photos (max ${MAX_PHOTOS_PER_ENTRY} per entry).`);
        }

        for (const file of batch) {
          try {
            const compressed = await ImageUtils.compressImage(file, {
              maxWidth: 800,
              quality: 0.7
            });
            state.photoAssets.push({ ...compressed, isPreset: false });
          } catch (err) {
            UI.showToast(err.message || 'Could not process one image.', 'error');
          }
        }
        renderCurrentStep();
      });
    }

    body.querySelectorAll('[data-remove-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.removePhoto);
        state.photoAssets.splice(idx, 1);
        renderCurrentStep();
      });
    });

    body.querySelectorAll('.stamp-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = Seed.PHOTO_PRESETS.find((p) => p.id === btn.dataset.presetId);
        if (!preset) return;
        const existingIdx = state.photoAssets.findIndex((p) => p.presetId === preset.id);
        if (existingIdx !== -1) {
          state.photoAssets.splice(existingIdx, 1);
        } else if (state.photoAssets.length < MAX_PHOTOS_PER_ENTRY) {
          state.photoAssets.push({
            dataUrl: preset.url,
            isPreset: true,
            presetId: preset.id
          });
        } else {
          UI.showToast(`Max ${MAX_PHOTOS_PER_ENTRY} photos per entry.`, 'error');
          return;
        }
        renderCurrentStep();
      });
    });

    document.getElementById('sub-back-2').addEventListener('click', () => {
      state.step = 1;
      renderCurrentStep();
    });

    document.getElementById('sub-next-2').addEventListener('click', () => {
      if (state.photoAssets.length === 0) {
        const fallback = Seed.PHOTO_PRESETS[0];
        state.photoAssets.push({ dataUrl: fallback.url, isPreset: true, presetId: fallback.id });
      }
      state.step = 3;
      renderCurrentStep();
    });
  }

  function renderStep3(body, footer) {
    if (state.questions.length === 0) {
      body.innerHTML = `<p class="empty-text">No active questions configured. Head to the House PIN!</p>`;
    } else {
      body.innerHTML = `
        <div class="form-stack">
          ${state.questions
            .map((q) => {
              const saved = state.answersById[q.id] || {};
              if (q.type === 'rating' && Array.isArray(q.options) && q.options.length > 0) {
                const pills = q.options
                  .map((opt) => {
                    const active = saved.choice === opt;
                    return `<button type="button" class="choice-pill-btn ${
                      active ? 'active' : ''
                    }" data-qid="${UI.escapeHtml(q.id)}" data-choice="${UI.escapeHtml(opt)}">${UI.escapeHtml(
                      opt
                    )}</button>`;
                  })
                  .join('');
                return `
                  <div class="field-group">
                    <span class="field-label">${UI.escapeHtml(q.label)}</span>
                    <div class="choice-pills">${pills}</div>
                    <input
                      type="text"
                      class="text-input q-choice-note"
                      data-qid="${UI.escapeHtml(q.id)}"
                      placeholder="${UI.escapeHtml(q.placeholder || 'Optional note...')}"
                      value="${UI.escapeHtml(saved.text || '')}"
                    />
                  </div>
                `;
              }

              if (q.type === 'rating') {
                const selectedStar = Number(saved.rating || 0);
                const stars = [1, 2, 3, 4, 5]
                  .map(
                    (num) => `
                  <button
                    type="button"
                    class="star-btn ${selectedStar === num ? 'active' : ''}"
                    data-qid="${UI.escapeHtml(q.id)}"
                    data-star="${num}"
                    aria-label="${num} stars"
                  >${num} ★</button>
                `
                  )
                  .join('');
                return `
                  <div class="field-group">
                    <span class="field-label">${UI.escapeHtml(q.label)}</span>
                    <div class="star-picker">${stars}</div>
                    <input
                      type="text"
                      class="text-input q-rating-excuse"
                      data-qid="${UI.escapeHtml(q.id)}"
                      placeholder="${UI.escapeHtml(q.placeholder || 'Add an optional excuse...')}"
                      value="${UI.escapeHtml(saved.text || '')}"
                    />
                  </div>
                `;
              }

              if (q.type === 'textarea') {
                return `
                  <div class="field-group">
                    <label class="field-label" for="q-input-${UI.escapeHtml(q.id)}">${UI.escapeHtml(
                  q.label
                )}</label>
                    <textarea
                      id="q-input-${UI.escapeHtml(q.id)}"
                      class="textarea-input q-text-input"
                      data-qid="${UI.escapeHtml(q.id)}"
                      placeholder="${UI.escapeHtml(q.placeholder || '')}"
                    >${UI.escapeHtml(saved.text || '')}</textarea>
                  </div>
                `;
              }

              return `
                <div class="field-group">
                  <label class="field-label" for="q-input-${UI.escapeHtml(q.id)}">${UI.escapeHtml(
                q.label
              )}</label>
                  <input
                    id="q-input-${UI.escapeHtml(q.id)}"
                    type="text"
                    class="text-input q-text-input"
                    data-qid="${UI.escapeHtml(q.id)}"
                    placeholder="${UI.escapeHtml(q.placeholder || '')}"
                    value="${UI.escapeHtml(saved.text || '')}"
                  />
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    footer.innerHTML = `
      <button type="button" class="btn btn-secondary" id="sub-back-3">← Back</button>
      <button type="button" class="btn btn-primary" id="sub-next-3">Next: House PIN →</button>
    `;

    body.querySelectorAll('.star-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.dataset.qid;
        const star = Number(btn.dataset.star);
        state.answersById[qid] = { ...(state.answersById[qid] || {}), rating: star };
        body.querySelectorAll(`.star-btn[data-qid="${CSS.escape(qid)}"]`).forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.star) === star);
        });
      });
    });

    body.querySelectorAll('.q-rating-excuse, .q-choice-note').forEach((input) => {
      input.addEventListener('input', (e) => {
        const qid = input.dataset.qid;
        state.answersById[qid] = { ...(state.answersById[qid] || {}), text: e.target.value };
      });
    });

    body.querySelectorAll('.choice-pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.dataset.qid;
        const choice = btn.dataset.choice;
        state.answersById[qid] = { ...(state.answersById[qid] || {}), choice };
        body.querySelectorAll(`.choice-pill-btn[data-qid="${CSS.escape(qid)}"]`).forEach((b) => {
          b.classList.toggle('active', b.dataset.choice === choice);
        });
      });
    });

    body.querySelectorAll('.q-text-input').forEach((input) => {
      input.addEventListener('input', (e) => {
        const qid = input.dataset.qid;
        state.answersById[qid] = { text: e.target.value };
      });
    });

    document.getElementById('sub-back-3').addEventListener('click', () => {
      state.step = 2;
      renderCurrentStep();
    });

    document.getElementById('sub-next-3').addEventListener('click', () => {
      const hasAnyAnswer = state.questions.some((q) => {
        const a = state.answersById[q.id];
        return a && (a.rating || a.choice || (a.text && a.text.trim().length > 0));
      });
      if (state.questions.length > 0 && !hasAnyAnswer) {
        UI.showToast('Answer at least one question before posting!', 'error');
        return;
      }
      state.step = 4;
      renderCurrentStep();
    });
  }

  function buildFinalAnswers() {
    return state.questions
      .map((q) => {
        const saved = state.answersById[q.id] || {};
        let answer = '';

        if (q.type === 'rating' && Array.isArray(q.options) && q.options.length > 0) {
          const choice = String(saved.choice || '').trim();
          const note = String(saved.text || '').trim();
          if (choice && note) answer = `${choice} — ${note}`;
          else answer = choice || note;
        } else if (q.type === 'rating') {
          const stars = saved.rating ? `${saved.rating}★` : '';
          const excuse = String(saved.text || '').trim();
          if (stars && excuse) answer = `${stars} — ${excuse}`;
          else answer = stars || excuse;
        } else {
          answer = String(saved.text || '').trim();
        }

        return {
          questionId: q.id,
          questionText: q.label,
          answer
        };
      })
      .filter((a) => a.answer.length > 0);
  }

  async function attemptFinalSubmit(pinValue) {
    if (state.submitting) return;
    const errorEl = document.getElementById('sub-pin-error');
    const submitBtn = document.getElementById('sub-final-submit');

    const valid = await StorageService.verifyGuestPin(pinValue);
    if (!valid) {
      if (errorEl) errorEl.textContent = "Nope! That's not the house PIN — check the fridge magnet.";
      if (state.pinController) state.pinController.triggerError();
      return;
    }

    state.submitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Pinning to Wallbook...';
    }

    try {
      const uploadedPhotoUrls = await StorageService.uploadPhotos(state.photoAssets);
      const created = await StorageService.createEntry({
        guestName: state.guestName,
        startDate: state.startDate,
        endDate: state.endDate,
        photos: uploadedPhotoUrls,
        answers: buildFinalAnswers()
      });

      state.createdEntryId = created.id;
      state.step = 5;
      renderCurrentStep();
      UI.launchConfetti();

      if (state.onSubmittedCallback) {
        await state.onSubmittedCallback(created);
      }
    } catch (err) {
      UI.showToast(err.message || 'Could not save entry.', 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Unlock & Publish Now';
      }
    } finally {
      state.submitting = false;
    }
  }

  function renderStep4(body, footer) {
    body.innerHTML = `
      <div class="pin-gate-wrapper">
        <div style="font-size: 34px; margin-bottom: 6px;" aria-hidden="true">🔑</div>
        <h3 style="margin: 0 0 6px; font-family: var(--font-display);">Enter the 4-digit Secret House PIN</h3>
        <p class="field-hint" style="margin: 0 0 8px;">
          Friends &amp; family post straight to the wall — no approval waiting.
          <span class="pin-hint mono-label">Demo default: 1234</span>
        </p>
        <div id="sub-pin-host"></div>
        <p id="sub-pin-error" class="pin-error-msg" role="alert"></p>
      </div>
    `;

    footer.innerHTML = `
      <button type="button" class="btn btn-secondary" id="sub-back-4">← Back</button>
      <button type="button" class="btn btn-accent" id="sub-final-submit" disabled>
        Unlock &amp; Publish Now
      </button>
    `;

    const pinHost = document.getElementById('sub-pin-host');
    const errorEl = document.getElementById('sub-pin-error');
    const submitBtn = document.getElementById('sub-final-submit');

    state.pinController = UI.createSegmentedPinInput(pinHost, {
      ariaLabelPrefix: 'Guest House PIN digit',
      onChange(val) {
        if (errorEl) errorEl.textContent = '';
        if (submitBtn) submitBtn.disabled = val.length !== 4;
      },
      onComplete(val) {
        attemptFinalSubmit(val);
      }
    });

    document.getElementById('sub-back-4').addEventListener('click', () => {
      state.step = 3;
      renderCurrentStep();
    });

    submitBtn.addEventListener('click', () => {
      if (state.pinController) {
        attemptFinalSubmit(state.pinController.getValue());
      }
    });

    global.setTimeout(() => {
      if (state.pinController) state.pinController.focus();
    }, 50);
  }

  function renderStep5(body, footer) {
    body.innerHTML = `
      <div class="confirm-screen">
        <div class="confirm-badge" aria-hidden="true">🎉</div>
        <h3 style="margin: 0 0 8px; font-family: var(--font-display); font-size: 1.35rem;">
          You're live, ${UI.escapeHtml(state.guestName)}!
        </h3>
        <p class="subtitle" style="margin: 0 auto 14px; font-size: 14.5px;">
          Your chapter is now pinned in sequence on the Guestbook, and your photos have been added
          to the background Wallbook.
        </p>
        <div class="duration-preview-pill" style="margin: 0 auto;">
          <span>LIVE ON WALLBOOK</span>
        </div>
      </div>
    `;

    footer.innerHTML = `
      <button type="button" class="btn btn-primary" style="width: 100%;" id="sub-done-btn">
        See My Chapter on the Wallbook
      </button>
    `;

    document.getElementById('sub-done-btn').addEventListener('click', () => {
      const targetId = state.createdEntryId;
      close();
      if (targetId && Guestbook.Feed && typeof Guestbook.Feed.scrollToEntry === 'function') {
        global.setTimeout(() => Guestbook.Feed.scrollToEntry(targetId), 120);
      }
    });
  }

  function renderCurrentStep() {
    const body = document.getElementById('submit-body');
    const footer = document.getElementById('submit-footer');
    if (!body || !footer) return;

    updateModalChrome();
    if (state.step === 1) renderStep1(body, footer);
    else if (state.step === 2) renderStep2(body, footer);
    else if (state.step === 3) renderStep3(body, footer);
    else if (state.step === 4) renderStep4(body, footer);
    else renderStep5(body, footer);
  }

  async function open({ onSubmitted } = {}) {
    state.step = 1;
    state.guestName = '';
    state.startDate = getYesterdayIso();
    state.endDate = getTodayIso();
    state.photoAssets = [];
    state.answersById = {};
    state.submitting = false;
    state.createdEntryId = null;
    state.onSubmittedCallback = onSubmitted || null;
    state.questions = await StorageService.getQuestions({ activeOnly: true });

    const modal = document.getElementById('submit-modal');
    if (modal) {
      modal.hidden = false;
      document.body.style.overflow = 'hidden';
    }
    renderCurrentStep();
  }

  function close() {
    const modal = document.getElementById('submit-modal');
    if (modal) {
      modal.hidden = true;
      document.body.style.overflow = '';
    }
  }

  function bindEvents() {
    const closeBtn = document.getElementById('submit-close-btn');
    const modal = document.getElementById('submit-modal');

    if (closeBtn) closeBtn.addEventListener('click', close);
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) close();
      });
    }
  }

  Guestbook.Submit = {
    init: bindEvents,
    open,
    close
  };
})(window);
