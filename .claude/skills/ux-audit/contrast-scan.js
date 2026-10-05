() => {
  // WCAG 2.x contrast scan of every visible text node, input/textarea value and placeholder on
  // the current page. Paste this whole
  // function as the `function` argument of the Playwright MCP `browser_evaluate` tool.
  // Colors are normalized through a 1x1 canvas, so Tailwind v4's oklch()/color-mix() values
  // resolve to real sRGB. Semi-transparent text/backgrounds are composited up the ancestor
  // chain. Limits: ignores gradients/images behind text and ancestor `opacity` (e.g. disabled
  // controls at opacity-50, which WCAG exempts anyway) — eyeball those in the screenshot.
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, under) => {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
  };
  const lum = ([r, g, b]) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    let bg = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
    return bg;
  };
  const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const label = (el) => {
    const id = el.closest('[aria-label],[data-testid],[role]');
    return el.tagName.toLowerCase() + (id && id !== el ? ' in ' + (id.getAttribute('aria-label') || id.getAttribute('data-testid') || id.getAttribute('role')) : '');
  };

  const fails = [];
  let checked = 0;
  const fields = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),textarea';
  for (const el of document.querySelectorAll('body *')) {
    const isField = el.matches(fields);
    if (!isField && ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    if (isField && !el.value && !el.placeholder) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.right < 0) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) continue;
    if (el.closest('[aria-hidden="true"],[inert]')) continue;
    checked++;
    const placeholder = isField && !el.value;
    const bg = bgOf(el);
    const fg = over(rgba(placeholder ? getComputedStyle(el, '::placeholder').color : s.color), bg);
    const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    const ratio = (hi + 0.05) / (lo + 0.05);
    const px = parseFloat(s.fontSize);
    const large = px >= 24 || (px >= 18.66 && +s.fontWeight >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need) {
      fails.push({
        text: (isField ? (placeholder ? '[placeholder] ' + el.placeholder : '[value] ' + el.value) : el.textContent.trim())
          .replace(/\s+/g, ' ')
          .slice(0, 50),
        where: label(el),
        ratio: +ratio.toFixed(2),
        need,
        fg: hex(fg),
        bg: hex(bg),
        size: px + 'px/' + s.fontWeight,
        disabled: !!el.closest('[disabled],[aria-disabled="true"]'),
      });
    }
  }
  fails.sort((a, b) => a.ratio - b.ratio);
  return {
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
    checked,
    failing: fails.length,
    worst: fails.slice(0, 40),
  };
}
