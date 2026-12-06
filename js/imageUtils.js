/**
 * js/imageUtils.js
 * Automatic client-side HTML5 Canvas image resizing and JPEG compression.
 * Keeps localStorage lean in V1 and returns a Blob alongside the Base64 Data URL
 * so V2 cloud storage uploads can use the compressed Blob directly.
 */
(function (global) {
  'use strict';

  const Guestbook = (global.Guestbook = global.Guestbook || {});

  const DEFAULT_MAX_WIDTH = 800;
  const DEFAULT_JPEG_QUALITY = 0.7;

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  /**
   * Reads a File, resizes proportionally to maxWidth (default 800px),
   * and exports JPEG at quality (default 0.7).
   */
  function compressImage(file, options = {}) {
    const maxWidth = options.maxWidth || DEFAULT_MAX_WIDTH;
    const quality = options.quality || DEFAULT_JPEG_QUALITY;

    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Please choose a valid image file.'));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read the selected image.'));

      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Unsupported or corrupted image format.'));

        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const targetWidth = Math.max(1, Math.round(img.width * scale));
          const targetHeight = Math.max(1, Math.round(img.height * scale));

          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas 2D context is unavailable.'));
            return;
          }

          // White backdrop prevents transparent PNGs from turning black in JPEG
          ctx.fillStyle = '#F7F6F2';
          ctx.fillRect(0, 0, targetWidth, targetHeight);
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const compressedBytes = Math.round(((dataUrl.length - 'data:image/jpeg;base64,'.length) * 3) / 4);

          canvas.toBlob(
            (blob) => {
              resolve({
                dataUrl,
                blob,
                originalBytes: file.size,
                compressedBytes: blob ? blob.size : compressedBytes,
                width: targetWidth,
                height: targetHeight
              });
            },
            'image/jpeg',
            quality
          );
        };

        img.src = reader.result;
      };

      reader.readAsDataURL(file);
    });
  }

  Guestbook.ImageUtils = {
    compressImage,
    formatBytes
  };
})(window);
