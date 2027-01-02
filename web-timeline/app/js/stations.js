/**
 * stations.js — Station DOM building: event dot, icon, label, hit area.
 *
 * Each station has:
 *   - An invisible <circle> hit area (≥44px) for accessible touch targets
 *   - A visible <circle> dot sized by importance
 *   - An optional MDI icon rendered beside the dot
 *   - An optional label <text> element
 *
 * Spine stations use cx="50%" for dot/hit so they reposition on window resize.
 * All other coordinates are absolute — the ResizeObserver in timeline.js evicts
 * and rebuilds live stations whenever spineX changes.
 *
 * Icon visibility by zoom level is driven by CSS body classes (zoom-day /
 * zoom-week / zoom-month) rather than JS, so no re-render is needed on zoom.
 */

import { getIconPath } from './icons.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_SIZE = 24;
const ICON_GAP  = 4;

/**
 * Build a station <g> element from a render object.
 *
 * @param {object} obj     - Station render object from main.js buildRenderObjects().
 * @param {number} spineX  - Absolute pixel X of the spine centre.
 * @returns {SVGGElement}
 */
export function buildStation(obj, spineX) {
  const { id, event, y, laneOffset, color, label, icon } = obj;
  const onSpine = laneOffset === 0;
  const cx_abs  = spineX + laneOffset;
  const cx_svg  = onSpine ? '50%' : String(cx_abs);

  // Right-side and spine: icon to the right, label to the left (inner side).
  // Left-side: icon to the left, label to the right (inner side).
  const isRight = laneOffset >= 0;
  const dotR    = 4;

  const iconPath = icon ? getIconPath(icon) : null;

  const g = svgEl('g');
  g.setAttribute('class',
    `station station--${event.family_id}${iconPath ? ' station--has-icon' : ''}${obj.departure ? ' station--departure' : ''}${obj.arrival ? ' station--arrival' : ''}`);
  g.setAttribute('data-testid', `station-${id}`);
  g.setAttribute('role',        'button');
  g.setAttribute('tabindex',    '0');
  g.setAttribute('aria-label',  event.title ?? id);
  g.dataset.id       = event.id;
  g.dataset.familyId = event.family_id;

  // Mirror span sibling attributes so the mobile-collapse CSS rule hides
  // stations of non-innermost sibling spans alongside their lines.
  if ((obj.siblingCount ?? 1) > 1) {
    g.dataset.siblingCount = String(obj.siblingCount);
    g.dataset.siblingIndex = String(obj.siblingIndex);
  }

  // ── Hit area — minimum 44×44px touch target ───────────────────────────────
  const hit = svgEl('circle');
  hit.setAttribute('class', 'station-hit');
  hit.setAttribute('cx', cx_svg);
  hit.setAttribute('cy', y);
  hit.setAttribute('r', '22');
  g.appendChild(hit);

  // ── Dot ───────────────────────────────────────────────────────────────────
  const dot = svgEl('circle');
  dot.setAttribute('class', 'station-dot');
  dot.setAttribute('cx', cx_svg);
  dot.setAttribute('cy', y);
  dot.setAttribute('r', dotR);
  if (color) dot.setAttribute('fill', color);
  g.appendChild(dot);

  // ── Icon ──────────────────────────────────────────────────────────────────
  // Always beside the dot on the outer side. The dot is never hidden — the
  // icon complements it at all zoom levels.
  // Departure/arrival station icons are suppressed at ZOOM_MONTH/YEAR via CSS.
  const outerEdgeX = isRight
    ? cx_abs + dotR + ICON_GAP + (iconPath ? ICON_SIZE : 0)
    : cx_abs - dotR - ICON_GAP - (iconPath ? ICON_SIZE : 0);

  if (iconPath) {
    const besideX = isRight
      ? cx_abs + dotR + ICON_GAP
      : cx_abs - dotR - ICON_GAP - ICON_SIZE;

    g.appendChild(makeMdiIcon(iconPath, 'station-icon',
      besideX, y - ICON_SIZE / 2, ICON_SIZE));
  }

  // ── Label ─────────────────────────────────────────────────────────────────
  // Inner side (between dot and spine) by default. Visibility at compressed
  // zooms via CSS. flipLabel (set in main.js when another station lands on
  // the same day and lane — e.g. a point event that falls back to its
  // parent's spine coinciding with that spine's own departure station) moves
  // the label to the outer side instead, past any icon, so the two don't overlap.
  if (label) {
    const LABEL_GAP = 6;
    const flip = obj.flipLabel === true;
    const textOnRight = flip ? !isRight : isRight; // which side of x the text falls on
    const labelX = flip
      ? (isRight ? outerEdgeX + LABEL_GAP : outerEdgeX - LABEL_GAP)
      : (isRight ? cx_abs - dotR - LABEL_GAP : cx_abs + dotR + LABEL_GAP);

    const text = svgEl('text');
    text.setAttribute('class', 'station-label');
    text.setAttribute('x',                 String(labelX));
    text.setAttribute('y',                 String(y));
    text.setAttribute('text-anchor',       textOnRight ? 'end' : 'start');
    text.setAttribute('dominant-baseline', 'middle');
    text.textContent = label;

    // Semi-opaque background rect for legibility when overlapping branches.
    // Width/height are estimated to fit the label text with padding.
    const bgPadding = 4;
    const textWidthEst = label.length * 5.5 + (bgPadding * 2);
    const bgHeight = 16;
    const bgRx = 3;
    const bg = svgEl('rect');
    bg.setAttribute('class', 'station-label-bg');
    bg.setAttribute('x', String(textOnRight ? labelX - textWidthEst : labelX));
    bg.setAttribute('y', String(y - bgHeight / 2));
    bg.setAttribute('width', String(textWidthEst));
    bg.setAttribute('height', String(bgHeight));
    bg.setAttribute('rx', String(bgRx));
    g.appendChild(bg);

    g.appendChild(text);
  }

  return g;
}

/**
 * Build a cluster station <g> element.
 *
 * A cluster station renders as a plain dot with no icon, and a count pill on
 * the label side (inner side, between dot and spine) showing the member count.
 *
 * @param {object} obj     - Cluster render object from clustering pass.
 * @param {number} spineX  - Absolute pixel X of the spine centre.
 * @returns {SVGGElement}
 */
export function buildClusterStation(obj, spineX) {
  const { id, y, laneOffset, color, count, familyId } = obj;
  const onSpine = laneOffset === 0;
  const cx_abs = spineX + laneOffset;
  const cx_svg = onSpine ? '50%' : String(cx_abs);
  const isRight = laneOffset >= 0;
  const dotR = 4;

  const g = svgEl('g');
  g.setAttribute('class', `station station--${familyId}`);
  g.setAttribute('data-testid', `cluster-${id}`);
  g.setAttribute('role', 'button');
  g.setAttribute('tabindex', '0');
  g.setAttribute('aria-label', `${count} events`);
  g.dataset.id = id;
  g.dataset.familyId = familyId;

  // ── Hit area — minimum 44×44px touch target ───────────────────────────────
  const hit = svgEl('circle');
  hit.setAttribute('class', 'station-hit');
  hit.setAttribute('cx', cx_svg);
  hit.setAttribute('cy', y);
  hit.setAttribute('r', '22');
  g.appendChild(hit);

  // ── Dot ───────────────────────────────────────────────────────────────────
  const dot = svgEl('circle');
  dot.setAttribute('class', 'station-dot');
  dot.setAttribute('cx', cx_svg);
  dot.setAttribute('cy', y);
  dot.setAttribute('r', dotR);
  if (color) dot.setAttribute('fill', color);
  g.appendChild(dot);

  // ── Count pill ────────────────────────────────────────────────────────────
  // Positioned on the label side (inner side). Pill is a rounded rect with
  // low-opacity family color fill, and count text in muted color.
  const LABEL_GAP = 6;
  const pillX = isRight
    ? cx_abs - dotR - LABEL_GAP
    : cx_abs + dotR + LABEL_GAP;
  const pillY = y;

  // Text width is estimated (~10px per digit + padding); adjust as needed.
  const countStr = String(count);
  const textWidthEst = countStr.length * 6 + 8;
  const pillWidth = textWidthEst;
  const pillHeight = 18;
  const pillRx = 4;

  // Rect: centered on the label position, with border and semi-opaque fill.
  const rect = svgEl('rect');
  rect.setAttribute('class', 'cluster-pill-bg');
  rect.setAttribute('x', String(isRight ? pillX - pillWidth : pillX));
  rect.setAttribute('y', String(pillY - pillHeight / 2));
  rect.setAttribute('width', String(pillWidth));
  rect.setAttribute('height', String(pillHeight));
  rect.setAttribute('rx', String(pillRx));
  rect.setAttribute('fill', color ?? 'var(--color-label)');
  rect.setAttribute('fill-opacity', '0.3');
  rect.setAttribute('stroke', color ?? 'var(--color-label)');
  rect.setAttribute('stroke-width', '1.5');
  rect.setAttribute('stroke-opacity', '0.6');
  g.appendChild(rect);

  // Text: count in the pill, using label typography.
  // Position at the center of the rect (accounting for rect offset).
  const textX = isRight ? pillX - pillWidth / 2 : pillX + pillWidth / 2;
  const text = svgEl('text');
  text.setAttribute('class', 'cluster-pill-text');
  text.setAttribute('x', String(textX));
  text.setAttribute('y', String(pillY));
  text.setAttribute('text-anchor', 'middle');
  text.setAttribute('dominant-baseline', 'central');
  text.setAttribute('font-size', '11px');
  text.setAttribute('font-weight', '600');
  text.setAttribute('fill', 'var(--color-label-secondary)');
  text.textContent = countStr;
  g.appendChild(text);

  return g;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function svgEl(tag) {
  return document.createElementNS(SVG_NS, tag);
}

/**
 * Create a nested <svg> containing a single MDI <path>.
 * MDI icons use a 24×24 viewBox; the outer svg scales them to `size` px.
 *
 * @param {string} d         - SVG path `d` attribute from the cached MDI file.
 * @param {string} className - CSS class for the outer <svg>.
 * @param {number} x
 * @param {number} y
 * @param {number} size      - Width and height in px.
 * @returns {SVGSVGElement}
 */
function makeMdiIcon(d, className, x, y, size) {
  const icon = svgEl('svg');
  icon.setAttribute('class',   className);
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('x',       String(x));
  icon.setAttribute('y',       String(y));
  icon.setAttribute('width',   String(size));
  icon.setAttribute('height',  String(size));

  const path = svgEl('path');
  path.setAttribute('d',    d);
  path.setAttribute('fill', 'currentColor');
  icon.appendChild(path);

  return icon;
}
