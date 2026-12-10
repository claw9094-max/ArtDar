function attachGestures(){
  const stage = document.getElementById('lbstage');
  if (!stage || stage._g) return;
  stage._g = true;
  let sx = 0, sy = 0, x0 = 0, y0 = 0, mode = '', lastTap = 0, tapX = 0, tapY = 0;
  let d0 = 0, z0 = 1, mx0 = 0, my0 = 0, lastK = 1, lastXY = { x: 0, y: 0 };
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = t => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });

  stage.addEventListener('touchstart', e => {
    const i = lbCurrentIndex();
    const z = lbZ.get(i) || 1;
    if (e.touches.length === 2){
      mode = 'pinch';
      d0 = dist(e.touches); z0 = z; lastK = 1;
      const m = mid(e.touches);
      const r = lbRendered(i);
      const vr = r ? r.view.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      mx0 = m.x - (vr.left + vr.width / 2);
      my0 = m.y - (vr.top + vr.height / 2);
      const xy = lbXY.get(i) || { x: 0, y: 0 };
      x0 = xy.x; y0 = xy.y; lastXY = { x: x0, y: y0 };
      return;
    }
    if (e.touches.length !== 1) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    const now = Date.now();
    if (now - lastTap < 340 && Math.hypot(sx - tapX, sy - tapY) < 44){
      lastTap = 0;
      e.preventDefault();
      const sl = lbSlideEl(i);
      const isPdf = !!(sl && sl.querySelector('canvas'));
      const out = z > 1.2;
      lbSetZoom(i, out ? 1 : 2.4, out ? null : { x: sx, y: sy }, isPdf);
      mode = '';
      return;
    }
    lastTap = now; tapX = sx; tapY = sy;
    mode = z > 1.02 ? 'pan' : '';
    const xy = lbXY.get(i) || { x: 0, y: 0 };
    x0 = xy.x; y0 = xy.y;
  }, { passive: false });

  stage.addEventListener('touchmove', e => {
    const i = lbCurrentIndex();
    if (mode === 'pinch' && e.touches.length === 2){
      e.preventDefault();
      const r = lbRendered(i); if (!r) return;
      lastK = Math.max(0.4, Math.min(4 / (z0 || 1), dist(e.touches) / (d0 || 1)));
      const m = mid(e.touches);
      const vr = r.view.getBoundingClientRect();
      const mx = m.x - (vr.left + vr.width / 2), my = m.y - (vr.top + vr.height / 2);
      lastXY = { x: mx - (mx0 - x0) * lastK, y: my - (my0 - y0) * lastK };
      r.media.style.transition = 'none';
      r.media.style.transformOrigin = 'center center';
      r.media.style.transform = 'translate3d(' + Math.round(lastXY.x) + 'px,' + Math.round(lastXY.y) + 'px,0) scale(' + lastK.toFixed(3) + ')';
      return;
    }
    if (mode === 'pan' && e.touches.length === 1){
      e.preventDefault();
      const r = lbRendered(i); if (!r) return;
      lbXY.set(i, { x: x0 + (e.touches[0].clientX - sx), y: y0 + (e.touches[0].clientY - sy) });
      r.media.style.transition = 'none';
      r.media.style.transformOrigin = 'center center';
      r.media.style.transform = 'translate3d(' + Math.round(x0 + (e.touches[0].clientX - sx)) + 'px,' + Math.round(y0 + (e.touches[0].clientY - sy)) + 'px,0)';
    }
  }, { passive: false });

  stage.addEventListener('touchend', e => {
    const i = lbCurrentIndex();
    if (mode === 'pinch'){
      if (e.touches.length >= 2) return;
      const r = lbRendered(i);
      mode = '';
      if (!r) return;
      const z = Math.max(1, Math.min(4, z0 * lastK));
      r.media.style.transform = '';
      lbZ.set(i, z);
      lbXY.set(i, lastXY);
      const sl = lbSlideEl(i);
      const isPdf = !!(sl && sl.querySelector('canvas'));
      lbSetZoom(i, z, null, isPdf);
      return;
    }
    if (mode === 'pan'){ mode = ''; lbApplyPan(i); }
  }, { passive: true });

  stage.addEventListener('dblclick', e => {
    const i = lbCurrentIndex();
    const z = lbZ.get(i) || 1;
    const sl = lbSlideEl(i);
    const isPdf = !!(sl && sl.querySelector('canvas'));
    const out = z > 1.2;
    lbSetZoom(i, out ? 1 : 2.4, out ? null : { x: e.clientX, y: e.clientY }, isPdf);
  });
}

