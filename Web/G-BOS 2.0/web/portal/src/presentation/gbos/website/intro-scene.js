// 从品牌原稿复用三角碎片、圆角底座和斜体字形分界；画布透明以便收尾过渡到导航。
import wordmarkUrl from '@/shared/gbos/vehicles/intro-wordmark.png';
import iconUrl from '@/shared/gbos/vehicles/intro-icon.png';
/** 准备首页短版的品牌画布；时间轴由宿主控制，跳过后不再绘制。 */
export async function prepareIntro(canvas) {
  const W=1920,H=1080,DURATION=3.1,ctx=canvas.getContext('2d');
  if(!ctx) throw Error('Canvas unavailable');
  const [logo,icon]=await Promise.all([load(wordmarkUrl),load(iconUrl)]);
  let mark,facets;
  let seed = 5176042;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const smoother = x => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
  const easeOut = x => 1 - Math.pow(1 - clamp(x), 4);
  const lerp = (a, b, t) => a + (b - a) * t;
  const offscreen = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const trianglePath = (c, points, cx = 0, cy = 0) => { c.beginPath(); c.moveTo(points[0].x - cx, points[0].y - cy); c.lineTo(points[1].x - cx, points[1].y - cy); c.lineTo(points[2].x - cx, points[2].y - cy); c.closePath(); };
  function circumcircle(a, b, c) {
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    if (Math.abs(d) < 0.00001) return { x: 0, y: 0, r2: 0 };
    const aa = a.x * a.x + a.y * a.y, bb = b.x * b.x + b.y * b.y, cc = c.x * c.x + c.y * c.y;
    const x = (aa * (b.y - c.y) + bb * (c.y - a.y) + cc * (a.y - b.y)) / d;
    const y = (aa * (c.x - b.x) + bb * (a.x - c.x) + cc * (b.x - a.x)) / d;
    return { x, y, r2: (x - a.x) ** 2 + (y - a.y) ** 2 };
  }
  function triangulate(original) {
    const points = [...original, { x: -5000, y: -5000 }, { x: 5000, y: -5000 }, { x: 0, y: 5000 }];
    const n = original.length;
    let triangles = [[n, n + 1, n + 2]];
    for (let i = 0; i < n; i++) {
      const edges = new Map(), kept = [];
      for (const tri of triangles) {
        const circle = circumcircle(...tri.map(j => points[j]));
        if ((points[i].x - circle.x) ** 2 + (points[i].y - circle.y) ** 2 < circle.r2) {
          for (let k = 0; k < 3; k++) {
            const a = tri[k], b = tri[(k + 1) % 3], key = [Math.min(a, b), Math.max(a, b)].join(',');
            if (edges.has(key)) edges.delete(key); else edges.set(key, [a, b]);
          }
        } else kept.push(tri);
      }
      triangles = [...kept, ...Array.from(edges.values(), edge => [...edge, i])];
    }
    return triangles.filter(tri => tri.every(i => i < n)).map(tri => tri.map(i => points[i]));
  }
  function buildFacets() {
    mark = offscreen(420, 420);
    const mc = mark.getContext('2d');
    // Preserve the supplied mark's exact silhouette, blue palette, and proportions.
    mc.drawImage(icon, 3, 116, 412, 193, 42, 131.3, 336, 157.4);
    const pixels = mc.getImageData(0, 0, 420, 420).data;
    const alpha = (x, y) => pixels[(Math.round(clamp(y, 0, 419)) * 420 + Math.round(clamp(x, 0, 419))) * 4 + 3];
    const points = [];
    for (let y = 104; y <= 314; y += 26.25) for (let x = 16; x <= 404; x += 32.33) points.push({ x: x + (random() - .5) * 22, y: y + (random() - .5) * 20 });
    facets = triangulate(points).filter(points => {
      const [a, b, c] = points;
      for (let p = 0; p <= 5; p++) for (let q = 0; q <= 5 - p; q++) {
        const x = a.x + (b.x - a.x) * p / 5 + (c.x - a.x) * q / 5;
        const y = a.y + (b.y - a.y) * p / 5 + (c.y - a.y) * q / 5;
        if (alpha(x, y) > 32) return true;
      }
      return false;
    }).map((points, i) => {
      const cx = points.reduce((sum, p) => sum + p.x, 0) / 3, cy = points.reduce((sum, p) => sum + p.y, 0) / 3;
      const angle = random() * Math.PI * 2, distance = 105 + random() * 220;
      const landing = 4.6 + (cx / 420) * 1.2 + random() * 1.4;
      return { points, cx, cy, dx: Math.cos(angle) * distance, dy: Math.sin(angle) * distance * .8, rotation: (random() - .5) * 6, tilt: (random() - .5) * 2.4, reveal: .9 + random() * 2.1, start: landing - 2.7 - random() * .6, landing, depth: random(), shine: random(), i };
    });
  }

  function drawMesh(t, scale) {
    const presence = smooth(t / 1.4) * (1 - smooth((t - 5.7) / 1.15));
    if (presence <= 0) return;
    ctx.lineWidth = .55 / scale;
    for (const facet of facets) {
      const appear = smooth((t - facet.reveal * .35) / 1.2);
      const drift = (1 - smooth((t - .5) / 3.5)) * 12;
      ctx.save(); ctx.translate(Math.sin(t * .27 + facet.i) * drift * .4, Math.cos(t * .24 + facet.i) * drift * .3);
      ctx.strokeStyle = `rgba(155,202,229,${presence * appear * .48})`; trianglePath(ctx, facet.points); ctx.stroke();
      for (const p of facet.points) { ctx.fillStyle = `rgba(198,231,247,${presence * appear * .66})`; ctx.beginPath(); ctx.arc(p.x, p.y, .9 / scale, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
  }
  function drawFacets(t) {
    for (const facet of facets) {
      const p = smoother((t - facet.start) / (facet.landing - facet.start));
      const visibility = smooth((t - facet.reveal - .8) / .8);
      if (visibility <= 0) continue;
      const flight = 1 - p;
      ctx.save();
      ctx.globalAlpha = visibility * lerp(.87, 1, p);
      ctx.translate(facet.cx + facet.dx * flight, facet.cy + facet.dy * flight);
      ctx.rotate(facet.rotation * flight);
      ctx.scale(lerp(.72 + Math.abs(Math.cos(facet.tilt)) * .28, 1, p), lerp(.56, 1, p));
      trianglePath(ctx, facet.points, facet.cx, facet.cy); ctx.clip();
      ctx.drawImage(mark, -facet.cx, -facet.cy);
      if (p < 1) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = `rgba(190,231,255,${(1 - p) * .14})`; ctx.fillRect(-facet.cx, -facet.cy, 420, 420);
      }
      ctx.restore();
      // A restrained highlight catches each small facet as it lands.
      const glint = Math.exp(-(((t - facet.landing + .05) / .13) ** 2)) * .27;
      if (glint > .004 && t < 7.35) { ctx.save(); ctx.globalAlpha = glint; ctx.lineWidth = .8; ctx.strokeStyle = '#8dd9ff'; trianglePath(ctx, facet.points); ctx.stroke(); ctx.restore(); }
    }
  }
  function drawTile(t) {
    const p = smoother((t - 6.5) / 1.6);
    if (p <= 0) return;
    ctx.save(); ctx.globalAlpha = p;
    const size = lerp(370, 420, easeOut(p)), offset = (420 - size) / 2, radius = lerp(15, 94, p);
    const fill = ctx.createLinearGradient(20, 0, 390, 430);
    fill.addColorStop(0, '#a391a1'); fill.addColorStop(.45, '#7a8498'); fill.addColorStop(1, '#425e81');
    ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(offset, offset, size, size, radius); ctx.fill();
    ctx.save(); ctx.clip();
    const rose = ctx.createRadialGradient(20, 40, 0, 20, 40, 350);
    rose.addColorStop(0, '#d38caa88'); rose.addColorStop(1, '#d38caa00');
    ctx.fillStyle = rose; ctx.fillRect(0, 0, 420, 420);
    const amber = ctx.createRadialGradient(342, 12, 0, 342, 12, 300);
    amber.addColorStop(0, '#e5bd8770'); amber.addColorStop(1, '#e5bd8700');
    ctx.fillStyle = amber; ctx.fillRect(0, 0, 420, 420);
    const blue = ctx.createRadialGradient(330, 410, 0, 330, 410, 340);
    blue.addColorStop(0, '#4e9ed754'); blue.addColorStop(1, '#4e9ed700');
    ctx.fillStyle = blue; ctx.fillRect(0, 0, 420, 420);
    const sheen = ctx.createLinearGradient(0, 0, 160, 420);
    sheen.addColorStop(0, '#ffffff24'); sheen.addColorStop(.38, '#ffffff05'); sheen.addColorStop(1, '#ffffff00');
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, 420, 420);
    ctx.restore();
    const border = ctx.createLinearGradient(0, 0, 420, 420); border.addColorStop(0, '#f4dceaaf'); border.addColorStop(.45, '#c4d3e45c'); border.addColorStop(1, '#6fa0cc26');
    ctx.strokeStyle = border; ctx.lineWidth = 1.35; ctx.stroke();
    ctx.restore();
  }
  const typingTimes=[9.55,9.72,9.86,10.03,10.20,10.40,10.58,10.75,10.91,11.10,11.28];
  const glyphEnds = [143, 182, 282, 398, 515, 655, 794, 909, 985, 1092, 1210];
  function typingState(t) {
    const count = typingTimes.filter(at => t >= at).length;
    return { count, boundary: count ? glyphEnds[count - 1] : 0 };
  }

  function drawWordmark(t, iconX, iconScale) {
    if (t < 9.3) return;
    const left = iconX + 210 * iconScale + 64;
    const wordWidth = 810, wordHeight = wordWidth * 155 / 1210;
    const ratio = wordWidth / 1210, top = 540 - wordHeight / 2;
    const { count, boundary } = typingState(t);
    if (count) {
      ctx.save(); ctx.beginPath();
      if (count === 11) ctx.rect(left, top, wordWidth, wordHeight);
      else {
        // Each discrete step reveals a complete character along an italic separator.
        ctx.moveTo(left, top);
        ctx.lineTo(left + (boundary + .2 * 134) * ratio, top);
        ctx.lineTo(left + (boundary + .2 * (134 - 155)) * ratio, top + wordHeight);
        ctx.lineTo(left, top + wordHeight); ctx.closePath();
      }
      ctx.clip(); ctx.drawImage(logo, 590, 94, 1210, 155, left, top, wordWidth, wordHeight); ctx.restore();
    }
    const cursorEnd = 12.05;
    const blink = t < 11.28 || Math.floor((t - 11.28) / .24) % 2 === 0;
    const cursorAlpha = smooth((t - 9.3) / .13) * (1 - smooth((t - cursorEnd) / .28));
    if (blink && cursorAlpha > 0) {
      const cursorX = count === 11 ? left + 807 : left + (boundary + 17) * ratio + (count ? 7 : 0);
      ctx.save(); ctx.globalAlpha = cursorAlpha; ctx.fillStyle = '#d8a593';
      ctx.fillRect(cursorX, top + 19, 3, wordHeight - 31); ctx.restore();
    }
  }
  function render(t) {
    t = clamp(t, 0, DURATION);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0,0,W,H);
    const lockup = smoother((t - 1.20) / .50);
    const scale = lerp(1.12, 280 / 420, lockup);
    const x = lerp(960, 480, lockup), y = 540;
    const tileTime = 6.5 + 1.6 * clamp((t - 1.00) / .52);
    const facetsTime = lerp(3.05, 7.85, smoother(t / 1.02));
    const meshTime = lerp(.95, 7.1, smoother(t / .84));
    ctx.save(); ctx.translate(x - 210 * scale, y - 210 * scale); ctx.scale(scale, scale);
    drawTile(tileTime); drawMesh(meshTime, scale); drawFacets(facetsTime);
    if (t > .86) { ctx.globalAlpha = smooth((t - .86) / .2); ctx.drawImage(mark, 0, 0); ctx.globalAlpha = 1; }
    ctx.restore();
    drawWordmark(9.3 + Math.max(0, t - 1.65) * 2, x, scale);
    return t;
  }
  buildFacets();
  return render;
}
/** 解码原稿图标和字标后才开始计时。 */
async function load(url){const image=new Image();image.src=url;await image.decode();return image}
