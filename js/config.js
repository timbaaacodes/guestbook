/**
 * js/config.js
 * Runtime configuration for The Munich House Guestbook.
 *
 * - Leave CLOUDFLARE_API_URL empty ('') for V1 local/demo mode (localStorage).
 * - Set CLOUDFLARE_API_URL to your deployed Cloudflare Worker URL (e.g.
 *   'https://guestbook-api.your-subdomain.workers.dev') to enable private
 *   Cloudflare R2 photo storage & shared multi-device guestbook mode.
 */
(function (global) {
  'use strict';

  const Guestbook = (global.Guestbook = global.Guestbook || {});

  Guestbook.Config = {
    CLOUDFLARE_API_URL: ''
  };
})(window);
