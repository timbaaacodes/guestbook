/**
 * js/app.js
 * Application entry point and view coordinator.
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

  async function bootstrap() {
    const { StorageService, Feed, Submit, Admin } = Guestbook;

    await StorageService.init();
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
  }

  document.addEventListener('DOMContentLoaded', () => {
    bootstrap().catch((err) => {
      console.error('[Guestbook] Bootstrap failed:', err);
    });
  });
})(window);
