/**
 * minimap.js — Side scrubber: a compact year-ticked navigator beside the
 * timeline, in the spirit of Google Photos' day/month scrubber.
 *
 * The main timeline now defaults to a detailed scale (see zoom.js) where a
 * single screen only shows a couple of months. This strip gives a
 * always-present, compressed view of the whole life span so the user can
 * jump straight to a distant date without scrolling through everything in
 * between: drag the thumb, or click/drag anywhere on the track, to jump;
 * a floating callout shows the exact month/year while interacting.
 *
 * Year tick/label positions are a pure function of (timelineStart, today,
 * track height) — independent of the current zoom level's scroll height —
 * so they only need rebuilding on load or resize. The thumb's size and
 * position depend on the scroll container's current scrollHeight, which
 * does change with zoom, so callers must invoke refresh() after anything
 * that resizes the scrollable content (zoom change, theme rebuild).
 *
 * Public API:
 *   const minimap = initMinimap({ container, scrollContainer, timelineStart })
 *   minimap.refresh()  // call after zoom/theme change resizes the scroll content
 */

const MIN_THUMB_PX     = 28; // keep in sync with .minimap-thumb's min-height in minimap.css
const ACTIVE_TIMEOUT_MS = 1200;
const MIN_LABEL_GAP_PX  = 16;

export function initMinimap({ container, scrollContainer, timelineStart }) {
  const track = document.createElement('div');
  track.className = 'minimap-track';
  track.setAttribute('data-testid', 'minimap-track');

  const ticksLayer = document.createElement('div');
  ticksLayer.className = 'minimap-ticks';

  const thumb = document.createElement('div');
  thumb.className = 'minimap-thumb';
  thumb.setAttribute('role', 'slider');
  thumb.setAttribute('aria-label', 'Timeline position');
  thumb.setAttribute('aria-valuemin', '0');
  thumb.setAttribute('aria-valuemax', '100');
  thumb.setAttribute('tabindex', '0');

  const callout = document.createElement('div');
  callout.className = 'minimap-callout';
  callout.hidden = true;

  track.append(ticksLayer, thumb, callout);
  container.replaceChildren(track);

  // ── Active state — expands the callout while interacting, fades after a pause ──

  let activeTimer = null;
  function setActive(active) {
    container.classList.toggle('timeline-minimap--active', active);
    callout.hidden = !active;
    clearTimeout(activeTimer);
    if (active) activeTimer = setTimeout(() => setActive(false), ACTIVE_TIMEOUT_MS);
  }

  // ── Year ticks — rebuilt on init and on resize (positions don't depend on zoom) ──

  function buildTicks() {
    ticksLayer.replaceChildren();
    const trackHeight = track.clientHeight;
    if (trackHeight <= 0) return;

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const startYear   = timelineStart.getUTCFullYear();
    const endYear     = today.getUTCFullYear();
    const totalYears  = Math.max(1, endYear - startYear);

    // Show a label only every Nth year so labels never overlap at this track height.
    const labelEvery = Math.max(1, Math.ceil((totalYears * MIN_LABEL_GAP_PX) / trackHeight));

    for (let yr = endYear; yr >= startYear; yr--) {
      const y = yearFraction(yr, timelineStart, today) * trackHeight;
      const isMajor = (endYear - yr) % labelEvery === 0;

      const tick = document.createElement('div');
      tick.className = `minimap-tick${isMajor ? ' minimap-tick--major' : ''}`;
      tick.style.top = `${y}px`;
      ticksLayer.appendChild(tick);

      if (isMajor) {
        const label = document.createElement('div');
        label.className = 'minimap-label';
        label.style.top = `${y}px`;
        label.textContent = String(yr);
        ticksLayer.appendChild(label);
      }
    }
  }

  // ── Thumb — depends on the scroll container's current scrollHeight ───────

  function updateThumb() {
    const trackHeight = track.clientHeight;
    const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
    if (trackHeight <= 0 || scrollHeight <= 0) return;

    const thumbHeight = Math.min(
      trackHeight,
      Math.max(MIN_THUMB_PX, trackHeight * (clientHeight / scrollHeight)),
    );
    const maxScroll = Math.max(1, scrollHeight - clientHeight);
    const fraction  = clamp(scrollTop / maxScroll, 0, 1);
    const thumbTop  = fraction * (trackHeight - thumbHeight);

    thumb.style.height = `${thumbHeight}px`;
    thumb.style.top    = `${thumbTop}px`;

    updateCallout(scrollTop + clientHeight / 2, scrollHeight, thumbTop + thumbHeight / 2);
  }

  function updateCallout(centerScrollY, scrollHeight, calloutTop) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const ratio = clamp(centerScrollY / scrollHeight, 0, 1);
    const ms = today.getTime() - ratio * (today.getTime() - timelineStart.getTime());
    const label = new Date(ms).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
    callout.textContent = label;
    callout.style.top = `${calloutTop}px`;

    thumb.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    thumb.setAttribute('aria-valuetext', label);
  }

  // ── Scrubbing — drag the thumb, or click/drag anywhere on the track ──────

  function scrollToClientY(clientY) {
    const rect = track.getBoundingClientRect();
    const fraction = clamp((clientY - rect.top) / rect.height, 0, 1);
    const { scrollHeight, clientHeight } = scrollContainer;
    const target = fraction * scrollHeight - clientHeight / 2;
    scrollContainer.scrollTop = clamp(target, 0, Math.max(0, scrollHeight - clientHeight));
  }

  let dragging = false;

  track.addEventListener('pointerdown', (e) => {
    dragging = true;
    track.setPointerCapture(e.pointerId);
    setActive(true);
    scrollToClientY(e.clientY);
  });

  track.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    setActive(true);
    scrollToClientY(e.clientY);
  });

  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    track.releasePointerCapture(e.pointerId);
  }
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);

  // Keyboard: follows the ARIA slider pattern (accessible alternative to dragging).
  thumb.addEventListener('keydown', (e) => {
    const { scrollHeight, clientHeight } = scrollContainer;
    const maxScroll = Math.max(0, scrollHeight - clientHeight);
    const step = Math.max(1, maxScroll / 200);
    const pageStep = Math.max(1, maxScroll / 10);
    let target = null;
    if (e.key === 'ArrowDown')    target = scrollContainer.scrollTop + step;
    else if (e.key === 'ArrowUp') target = scrollContainer.scrollTop - step;
    else if (e.key === 'PageDown') target = scrollContainer.scrollTop + pageStep;
    else if (e.key === 'PageUp')   target = scrollContainer.scrollTop - pageStep;
    else if (e.key === 'Home')     target = 0;
    else if (e.key === 'End')      target = maxScroll;
    if (target === null) return;
    scrollContainer.scrollTop = clamp(target, 0, maxScroll);
    setActive(true);
    e.preventDefault();
  });

  // Mirror the main view's scroll position, and flash the callout when the
  // user scrolls the main view directly (wheel/touch/keyboard), not just
  // while dragging the thumb.
  let rafPending = false;
  scrollContainer.addEventListener('scroll', () => {
    setActive(true);
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; updateThumb(); });
  });

  new ResizeObserver(() => { buildTicks(); updateThumb(); }).observe(track);

  buildTicks();
  updateThumb();

  return {
    /** Call after anything that resizes the scroll container's content (zoom/theme change). */
    refresh() { updateThumb(); },
  };
}

// ── Helpers ────────────────────────────────────────────────────────────────

function yearFraction(year, timelineStart, today) {
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const span = today.getTime() - timelineStart.getTime();
  return clamp((today.getTime() - jan1.getTime()) / span, 0, 1);
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}
