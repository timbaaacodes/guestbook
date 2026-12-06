/**
 * js/app.js
 * Application entry point, private Cloud PIN gate (when Cloudflare R2 is configured),
 * and view coordinator.
 */
(function (global) {
  'use strict';

  const Guestbook = (global.Guestbook = global.Guestbook || {});

  async function showView(viewName) {
    const feedView = document.getElementById('view-feed');
    const adminView = document.getElementById('view-admin');

    if (Guestbook.Feed && typeof Guestbook.Feed.setWallbookPeek === 'function') {
      Guestbook.Feed.setWallbookPeek(false);
    }

    if (viewName === 'admin') {
      feedView.hidden = true;
      adminView.hidden = false;
      await Guestbook.Admin.open();
      global.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      adminView.hidden = true;
      feedView.hidden = false;
      await Guestbook.Feed.refresh();
      global.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  async function initUnlockedApp() {
    const { StorageService, Feed, Submit, Admin } = Guestbook;

    const cloudGate = document.getElementById('cloud-pin-gate');
    const feedView = document.getElementById('view-feed');
    if (cloudGate) cloudGate.hidden = true;
    if (feedView) feedView.hidden = false;

    const footerNote = document.querySelector('.footer-note');
    if (footerNote && StorageService.isCloudMode()) {
      footerNote.textContent = 'Private Cloudflare R2 Wallbook · PIN-protected';
    }

    await Feed.init();
    Submit.init();
    Admin.init({
      onBackToFeed: () => showView('feed'),
      onDataChanged: () => Feed.refresh()
    });

    const openSubmitBtn = document.getElementById('open-submit-btn');
    if (openSubmitBtn) {
      openSubmitBtn.addEventListener('click', () => {
        Feed.setWallbookPeek(false);
        Submit.open({
          onSubmitted: () => Feed.refresh()
        });
      });
    }

    const openAdminBtn = document.getElementById('open-admin-btn');
    if (openAdminBtn) {
      openAdminBtn.addEventListener('click', () => showView('admin'));
    }
  }

  function showCloudGate() {
    const { StorageService, UI } = Guestbook;
    const cloudGate = document.getElementById('cloud-pin-gate');
    const feedView = document.getElementById('view-feed');
    const adminView = document.getElementById('view-admin');
    const container = document.getElementById('cloud-pin-container');
    const errorEl = document.getElementById('cloud-pin-error');

    if (feedView) feedView.hidden = true;
    if (adminView) adminView.hidden = true;
    if (cloudGate) cloudGate.hidden = false;

    const pinInput = UI.createSegmentedPinInput(container, {
      ariaLabelPrefix: 'Private Guestbook PIN digit',
      onChange() {
        if (errorEl) errorEl.textContent = '';
      },
      async onComplete(val) {
        const res = await StorageService.unlockWithPin(val);
        if (!res.ok) {
          if (errorEl) errorEl.textContent = 'Wrong PIN. Ask the host for the 4-digit House PIN.';
          pinInput.triggerError();
          return;
        }
        UI.showToast('Welcome to the Guestbook!', 'success');
        await initUnlockedApp();
      }
    });

    global.setTimeout(() => pinInput.focus(), 60);
  }

  async function bootstrap() {
    const { StorageService, Feed, Submit } = Guestbook;

    await StorageService.init();

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const lightboxModal = document.getElementById('lightbox-modal');
        const submitModal = document.getElementById('submit-modal');
        const editModal = document.getElementById('edit-entry-modal');
        if (lightboxModal && !lightboxModal.hidden) Feed.closeLightbox();
        else if (editModal && !editModal.hidden) editModal.hidden = true;
        else if (submitModal && !submitModal.hidden) Submit.close();
        else if (document.body.classList.contains('wallbook-peek')) Feed.setWallbookPeek(false);
      }
    });

    if (StorageService.isCloudMode() && !StorageService.isUnlocked()) {
      showCloudGate();
      return;
    }

    await initUnlockedApp();
  }

  document.addEventListener('DOMContentLoaded', () => {
    bootstrap().catch((err) => {
      console.error('[Guestbook] Bootstrap failed:', err);
    });
  });
})(window);
