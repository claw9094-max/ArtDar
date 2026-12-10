/* one zoom path for photos and PDF pages: CSS size for photos, re-render for PDF, pan by translate */
const lbXY = new Map();         // slide index -> {x,y} pan offset in px

function lbRendered(i){
  const slide = lbSlideEl(i); if (!slide) return null;
  const view = slide.querySelector('.lbview'); if (!view) return null;
  const media = lbMediaEl(view); if (!media) return null;
  return { slide, view, media };
}

function lbApplyPan(i){
  const r = lbRendered(i); if (!r) return;
  const xy = lbXY.get(i) || { x: 0, y: 0 };
  const maxX = Math.max(0, (r.media.offsetWidth - r.view.clientWidth) / 2);
  const maxY = Math.max(0, (r.media.offsetHeight - r.view.clientHeight) / 2);
  xy.x = Math.max(-maxX, Math.min(maxX, xy.x));
  xy.y = Math.max(-maxY, Math.min(maxY, xy.y));
  lbXY.set(i, xy);
  r.media.style.transform = 'translate3d(' + Math.round(xy.x) + 'px,' + Math.round(xy.y) + 'px,0)';
}

function lbSetZoom(i, z, focus, rerender){
  const r = lbRendered(i); if (!r) return;
  z = Math.max(1, Math.min(4, z || 1));
  const z0 = lbZ.get(i) || 1;
  const base = r.view._baseW || r.view.clientWidth || 320;
  r.view._baseW = base;
  const xy = lbXY.get(i) || { x: 0, y: 0 };
  if (focus && z !== z0){
    const vr = r.view.getBoundingClientRect();
    const dx = focus.x - (vr.left + vr.width / 2);
    const dy = focus.y - (vr.top + vr.height / 2);
    xy.x = dx - (dx - xy.x) * (z / z0);
    xy.y = dy - (dy - xy.y) * (z / z0);
  }
  if (z <= 1.02){ xy.x = 0; xy.y = 0; }
  lbZ.set(i, z);
  lbXY.set(i, xy);
  const zoomed = z > 1.02;
  if (r.media.tagName !== 'CANVAS'){
    r.media.style.width = zoomed ? Math.round(base * z) + 'px' : '';
    r.media.style.height = 'auto';
  }
  r.media.style.transition = 'none';
  r.view.classList.toggle('z', zoomed);
  const sw = lbSwipeEl();
  if (sw) sw.classList.toggle('zoomed', zoomed);
  lbApplyPan(i);
  if (rerender) paintPdfPage(i, z);
}

