import React, { useEffect, useRef } from 'react';

// Transitions.dev "Input clear with dissolve" (Jakubantalik/transitions.dev),
// adapted to a controlled input: clearing dissolves the text per word with a
// glow streak while the placeholder settles back in. Motion tokens live in
// styles.css as --clear-* variables; the per-frame tween stays in JS because
// the glow envelope cannot be a static keyframe.
export default function ClearSearchInput({ value, onChange, placeholder, ariaLabel }) {
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const mirrorRef = useRef(null);
  const fakePhRef = useRef(null);
  const glowRef = useRef(null);
  const isClearing = useRef(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || isClearing.current) return;
    wrap.classList.toggle('has-value', value.length > 0);
    if (value && mirrorRef.current) {
      mirrorRef.current.textContent = value.replace(/ /g, '\u00a0');
    }
  }, [value]);

  const onClear = () => {
    const wrap = wrapRef.current;
    const input = inputRef.current;
    const mirror = mirrorRef.current;
    const fakePh = fakePhRef.current;
    const glow = glowRef.current;
    if (!wrap || !input || !mirror || !fakePh || !glow) return;
    if (isClearing.current || !value) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onChange('');
      return;
    }
    isClearing.current = true;
    const wasFocused = document.activeElement === input;
    mirror.textContent = value.replace(/ /g, '\u00a0');
    const bg = buildLayers(wrap, value);
    const peakAt = readNum('--glow-peak-at', 0.15);
    const opacity = readNum('--glow-opacity', 0.42);
    const total = readNum('--clear-dur', 1000);
    const outDur = readNum('--clear-out-dur', 400);
    const inDur = readNum('--clear-in-dur', 400);
    const outFly = readNum('--clear-out-fly', 12);
    const inFly = readNum('--clear-in-fly', 12);
    const blurPx = readNum('--clear-blur', 2);
    const glowDly = readNum('--glow-delay', 50);
    const eOut = makeEase(readEase('--clear-out-ease', 'cubic-bezier(0.22, 1, 0.36, 1)'));
    const eIn = makeEase(readEase('--clear-in-ease', 'cubic-bezier(0.22, 1, 0.36, 1)'));

    onChange('');
    wrap.classList.remove('has-value');
    wrap.classList.add('is-clearing');
    fakePh.style.transform = `translateY(-${inFly}px)`;
    fakePh.style.opacity = '0.9';
    fakePh.style.filter = `blur(${blurPx}px)`;
    glow.style.background = bg;
    glow.style.opacity = '0';

    const start = performance.now();
    const tick = (now) => {
      const elapsed = now - start;
      const p = Math.min(1, elapsed / total);
      const e = eOut(Math.min(1, elapsed / outDur));
      mirror.style.transform = `translateY(${(e * outFly).toFixed(1)}px)`;
      mirror.style.opacity = (1 - e).toFixed(3);
      mirror.style.filter = `blur(${(e * blurPx).toFixed(1)}px)`;
      const pe = eIn(Math.min(1, elapsed / inDur));
      fakePh.style.transform = `translateY(${(-inFly + pe * inFly).toFixed(1)}px)`;
      fakePh.style.opacity = (0.9 + pe * 0.1).toFixed(3);
      fakePh.style.filter = `blur(${(blurPx - pe * blurPx).toFixed(1)}px)`;
      let g = 0;
      if (elapsed > glowDly) {
        const remaining = Math.max(1, total - glowDly);
        const gp = Math.min(1, (elapsed - glowDly) / remaining);
        g = gp < peakAt ? gp / peakAt : 1 - (gp - peakAt) / (1 - peakAt);
      }
      glow.style.opacity = (g * opacity).toFixed(3);
      if (p < 1) requestAnimationFrame(tick);
      else {
        wrap.classList.remove('is-clearing');
        for (const el of [mirror, fakePh]) el.style.cssText = '';
        mirror.textContent = '';
        glow.style.opacity = '0';
        glow.style.background = '';
        isClearing.current = false;
        if (wasFocused) input.focus({ preventScroll: true });
      }
    };
    requestAnimationFrame(tick);
  };

  return (
    <div ref={wrapRef} className="t-clear">
      <input
        ref={inputRef}
        type="search"
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <div ref={mirrorRef} className="t-clear-mirror" aria-hidden="true" />
      <div ref={fakePhRef} className="t-clear-placeholder" aria-hidden="true">
        {placeholder}
      </div>
      <div ref={glowRef} className="t-clear-glow" aria-hidden="true" />
      {value && (
        <button
          type="button"
          className="t-clear-btn"
          aria-label="Clear search"
          onPointerDown={(event) => { if (document.activeElement === inputRef.current) event.preventDefault(); }}
          onMouseDown={(event) => { if (document.activeElement === inputRef.current) event.preventDefault(); }}
          onClick={onClear}
        >
          ×
        </button>
      )}
    </div>
  );
}

function buildLayers(wrap, text) {
  const inputW = wrap.clientWidth || 280;
  const padLeft = 4;
  const segments = text.split(/(\s+)/);
  const spread = readNum('--glow-spread', 1.5);
  const ctx = (buildLayers.ctx ||= (() => {
    const canvas = document.createElement('canvas').getContext('2d');
    canvas.font = '400 15px Inter, sans-serif';
    return canvas;
  })());
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const rgb = isDark ? '255,255,255' : '0,0,0';
  const layers = [];
  let x = 0;
  for (const seg of segments) {
    const w = ctx.measureText(seg).width;
    if (seg.trim()) {
      const cx = padLeft + x + w / 2;
      const hw = Math.max(w * 0.45, 8) * spread;
      const stops = [
        { dx: 0, rw: hw * 0.8, rh: 7, a: 0.22 },
        { dx: hw * 0.45, rw: hw * 0.55, rh: 8, a: 0.18 },
        { dx: -hw * 0.4, rw: hw * 0.65, rh: 6, a: 0.16 },
        { dx: hw * 0.15, rw: hw * 0.9, rh: 5, a: 0.14 },
      ];
      for (const layer of stops) {
        const lx = ((cx + layer.dx) / inputW * 100).toFixed(2);
        layers.push(
          `radial-gradient(ellipse ${Math.max(layer.rw, 2).toFixed(1)}px ${layer.rh}px at ${lx}% 100%, rgba(${rgb},${layer.a.toFixed(3)}), transparent)`
        );
      }
    }
    x += w;
  }
  return layers.join(', ');
}

function readNum(name, fallback) {
  const parsed = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readEase(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function makeEase(ease) {
  const match = ease.match(/cubic-bezier\s*\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/i);
  if (!match) return (t) => t;
  const [x1, y1, x2, y2] = match.slice(1, 5).map(parseFloat);
  const cx = 3 * x1; const bx = 3 * (x2 - x1) - cx; const ax = 1 - cx - bx;
  const cy = 3 * y1; const by = 3 * (y2 - y1) - cy; const ay = 1 - cy - by;
  const sX = (s) => ((ax * s + bx) * s + cx) * s;
  const sY = (s) => ((ay * s + by) * s + cy) * s;
  const dX = (s) => (3 * ax * s + 2 * bx) * s + cx;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let s = t;
    for (let i = 0; i < 8; i += 1) {
      const dx = sX(s) - t;
      if (Math.abs(dx) < 1e-6) break;
      const d = dX(s);
      if (d === 0) break;
      s -= dx / d;
    }
    return sY(s);
  };
}
