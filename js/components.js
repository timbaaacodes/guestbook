/**
 * js/components.js
 * Shared UI helpers: XSS escaping, date/duration formatters, tactile 4-cell
 * segmented PIN input, lightweight confetti burst, and toast notifications.
 */
(function (global) {
  'use strict';

  const Guestbook = (global.Guestbook = global.Guestbook || {});

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeImageUrl(url) {
    const str = String(url || '').trim();
    if (
      str.startsWith('data:image/') ||
      str.startsWith('https://') ||
      str.startsWith('http://')
    ) {
      return str;
    }
    return '';
  }

  function parseLocalDate(isoStr) {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return null;
    const [y, m, d] = isoStr.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }

  function calcNights(startIso, endIso) {
    const start = parseLocalDate(startIso);
    const end = parseLocalDate(endIso);
    if (!start || !end) return 1;
    const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return Math.max(0, diffDays);
  }

  function formatDurationBadge(startIso, endIso) {
    const nights = calcNights(startIso, endIso);
    if (nights === 0) return 'Day visit';
    if (nights === 1) return '1 night';
    return `${nights} nights`;
  }

  function formatDateRange(startIso, endIso) {
    const start = parseLocalDate(startIso);
    const end = parseLocalDate(endIso);
    if (!start) return '';
    const sameMonth = end && start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
    const sameDay = end && start.getTime() === end.getTime();

    const fmtShort = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
    const fmtFull = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

    if (!end || sameDay) {
      return fmtFull.format(start);
    }
    if (sameMonth) {
      return `${fmtShort.format(start)} – ${end.getDate()}, ${end.getFullYear()}`;
    }
    return `${fmtShort.format(start)} – ${fmtFull.format(end)}`;
  }

  function formatCompactPillDates(startIso, endIso) {
    const start = parseLocalDate(startIso);
    const end = parseLocalDate(endIso);
    if (!start) return formatDurationBadge(startIso, endIso);
    const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
    const dur = formatDurationBadge(startIso, endIso);
    if (!end || start.getTime() === end.getTime()) {
      return `${fmt.format(start)} · ${dur}`;
    }
    return `${fmt.format(start)} – ${end.getMonth() === start.getMonth() ? end.getDate() : fmt.format(end)} · ${dur}`;
  }

  function getInitials(name) {
    const cleaned = String(name || '')
      .replace(/\(.*?\)/g, '')
      .trim();
    if (!cleaned) return 'G';
    const parts = cleaned.split(/[\s,&+]+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  /**
   * Renders a tactile 4-cell segmented PIN input inside `container`.
   * Supports typing, auto-advance, backspace back-navigation, and full paste.
   */
  function createSegmentedPinInput(container, { onComplete, onChange, ariaLabelPrefix = 'PIN digit' } = {}) {
    container.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'pin-cells';

    const cells = [];
    for (let i = 0; i < 4; i++) {
      const input = document.createElement('input');
      input.type = 'tel';
      input.inputMode = 'numeric';
      input.pattern = '[0-9]*';
      input.maxLength = 1;
      input.autocomplete = 'one-time-code';
      input.className = 'pin-cell';
      input.setAttribute('aria-label', `${ariaLabelPrefix} ${i + 1}`);
      wrapper.appendChild(input);
      cells.push(input);
    }

    container.appendChild(wrapper);

    function getValue() {
      return cells.map((c) => c.value).join('');
    }

    function clearError() {
      wrapper.classList.remove('shake');
      cells.forEach((c) => c.classList.remove('error'));
    }

    function triggerError() {
      wrapper.classList.remove('shake');
      // Force reflow so shake restarts cleanly on repeated wrong attempts
      void wrapper.offsetWidth;
      wrapper.classList.add('shake');
      cells.forEach((c) => {
        c.classList.add('error');
        c.value = '';
      });
      cells[0].focus();
    }

    function reset() {
      clearError();
      cells.forEach((c) => (c.value = ''));
    }

    cells.forEach((cell, index) => {
      cell.addEventListener('focus', () => cell.select());

      cell.addEventListener('input', (e) => {
        clearError();
        const digits = String(e.target.value || '').replace(/\D/g, '');
        if (!digits) {
          cell.value = '';
          if (onChange) onChange(getValue());
          return;
        }

        // Handle multi-char input (e.g. mobile autofill)
        if (digits.length > 1) {
          digits.split('').slice(0, 4 - index).forEach((d, offset) => {
            cells[index + offset].value = d;
          });
          const nextIdx = Math.min(3, index + digits.length);
          cells[nextIdx].focus();
        } else {
          cell.value = digits;
          if (index < 3) {
            cells[index + 1].focus();
          }
        }

        const val = getValue();
        if (onChange) onChange(val);
        if (val.length === 4 && onComplete) {
          onComplete(val);
        }
      });

      cell.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace') {
          if (!cell.value && index > 0) {
            cells[index - 1].value = '';
            cells[index - 1].focus();
            e.preventDefault();
          } else {
            cell.value = '';
          }
          clearError();
          if (onChange) onChange(getValue());
        } else if (e.key === 'ArrowLeft' && index > 0) {
          cells[index - 1].focus();
        } else if (e.key === 'ArrowRight' && index < 3) {
          cells[index + 1].focus();
        }
      });

      cell.addEventListener('paste', (e) => {
        const pasted = (e.clipboardData || global.clipboardData)
          .getData('text')
          .replace(/\D/g, '')
          .slice(0, 4);
        if (!pasted) return;
        e.preventDefault();
        clearError();
        pasted.split('').forEach((ch, idx) => {
          if (cells[idx]) cells[idx].value = ch;
        });
        const focusTarget = cells[Math.min(3, pasted.length)];
        if (focusTarget) focusTarget.focus();
        const val = getValue();
        if (onChange) onChange(val);
        if (val.length === 4 && onComplete) {
          onComplete(val);
        }
      });
    });

    return {
      getValue,
      triggerError,
      clearError,
      reset,
      focus: () => cells[0].focus()
    };
  }

  /**
   * Lightweight canvas confetti celebration.
   */
  function launchConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = global.devicePixelRatio || 1;
    canvas.width = global.innerWidth * dpr;
    canvas.height = global.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ['#D95D39', '#256D4D', '#F59E0B', '#18181B', '#E11D48', '#3B82F6'];
    const particles = Array.from({ length: 78 }, () => ({
      x: global.innerWidth * (0.25 + Math.random() * 0.5),
      y: global.innerHeight * 0.45,
      vx: (Math.random() - 0.5) * 14,
      vy: -Math.random() * 13 - 5,
      size: 6 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1
    }));

    let frame = 0;
    function tick() {
      frame += 1;
      ctx.clearRect(0, 0, global.innerWidth, global.innerHeight);

      let alive = 0;
      particles.forEach((p) => {
        p.vy += 0.34;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        if (frame > 55) p.alpha = Math.max(0, p.alpha - 0.025);

        if (p.alpha > 0 && p.y < global.innerHeight + 30) {
          alive += 1;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.55);
          ctx.restore();
        }
      });

      if (alive > 0 && frame < 140) {
        global.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, global.innerWidth, global.innerHeight);
      }
    }

    global.requestAnimationFrame(tick);
  }

  function showToast(message, type = 'default') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = type === 'success' ? '✓' : type === 'error' ? '!' : '✦';
    toast.innerHTML = `<span aria-hidden="true">${icon}</span><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    global.setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-6px)';
      toast.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      global.setTimeout(() => toast.remove(), 220);
    }, 2800);
  }

  Guestbook.UI = {
    escapeHtml,
    safeImageUrl,
    parseLocalDate,
    calcNights,
    formatDurationBadge,
    formatDateRange,
    formatCompactPillDates,
    getInitials,
    createSegmentedPinInput,
    launchConfetti,
    showToast
  };
})(window);
