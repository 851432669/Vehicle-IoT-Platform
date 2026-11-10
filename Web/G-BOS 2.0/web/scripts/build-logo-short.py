from pathlib import Path
import re
source=Path('E:/Projects/IDEA_Projects/P1/outputs/wisdommotor-logo-motion-v2/wisdommotor-logo-motion-v2.html')
text=source.read_text(encoding='utf8')
text=text.replace('DURATION = 13','DURATION = 2.8').replace('max="13"','max="2.8"').replace('00.0 / 13.0','00.0 / 2.8').replace(' / 13.0`',' / 2.8`').replace("version: '2.0'", "version: '2.0-short'").replace("typography: 'original wordmark, 11 stepped character reveals'", "typography: 'original wordmark, compact fade and reveal'")
start=text.index('  const typingTimes =');end=text.index('  function tick(stamp)',start)
short=r'''  /** 精简版直接使用原品牌字标，柔和显现，避免将逐字输入压成快速闪烁。 */
  function drawShortWordmark(t, iconX, iconScale) {
    const reveal = smoother((t - 1.32) / .62);
    if (reveal <= 0) return;
    const left = iconX + 210 * iconScale + 64;
    const wordWidth = 810, wordHeight = wordWidth * 155 / 1210;
    const top = 540 - wordHeight / 2 + (1 - reveal) * 10;
    ctx.save(); ctx.globalAlpha = reveal;
    ctx.drawImage(logo, 590, 94, 1210, 155, left, top, wordWidth, wordHeight);
    ctx.restore();
  }
  /** 2.8秒单独编排：聚合→图标成形→横版品牌落位→最终停留，不整体加速长片。 */
  function render(t) {
    t = clamp(t, 0, DURATION);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(background, 0, 0);
    const lockup = smoother((t - .98) / .58);
    const scale = lerp(1.12, 280 / 420, lockup);
    const x = lerp(960, 480, lockup), y = 540;
    const tileTime = 6.5 + 1.6 * clamp((t - .52) / .62);
    const facetsTime = lerp(3.05, 7.85, smoother(t / 1.02));
    const meshTime = lerp(.95, 7.1, smoother(t / .84));
    ctx.save(); ctx.translate(x - 210 * scale, y - 210 * scale); ctx.scale(scale, scale);
    drawTile(tileTime); drawMesh(meshTime, scale); drawFacets(facetsTime);
    if (t > .86) { ctx.globalAlpha = smooth((t - .86) / .2); ctx.drawImage(mark, 0, 0); ctx.globalAlpha = 1; }
    ctx.restore();
    drawShortWordmark(t, x, scale);
    seek.value = t; document.getElementById('time').textContent = `${t.toFixed(1).padStart(4, '0')} / 2.8`;
    return t;
  }
'''
text=text[:start]+short+text[end:]
text=text.replace('WISDOMMOTOR · Logo Motion 2.0','WISDOMMOTOR · 2.8秒品牌动画预览')
text=text.replace('三角网格碎片聚合为原色蓝色标志，形成明亮的暖紫蓝色圆角图标，最后逐字打出品牌字标。','2.8秒精简版：碎片快速聚合、原色图标成形、完整品牌字标显现并停留。')
text=text.replace('/* Version 2: brighter iridescent icon and genuine stepped character reveals. */','/* 精简版：复用原品牌素材和碎片造型，重新编排2.8秒时间轴。 */')
css=Path('workspace/public/brand/platform-pointer.css').read_text(encoding='utf8')
text=text.replace('</style>', '\n'+css+'\nbody:not(.export){height:100svh;overflow:hidden;padding:24px}.player{border-radius:18px;overflow:hidden;box-shadow:0 24px 100px #0005}.controls{opacity:1}.export{padding:0!important}.export .player{border-radius:0;box-shadow:none}\n</style>')
public=Path('workspace/public/brand/motion-short');public.mkdir(parents=True,exist_ok=True)
(public/'index.html').write_text(text,encoding='utf8')
out=Path('E:/Projects/IDEA_Projects/P1/outputs/wisdommotor-logo-motion-short');out.mkdir(parents=True,exist_ok=True)
(out/'wisdommotor-logo-motion-short.html').write_text(text,encoding='utf8')
(out/'animation-meta.json').write_text('{"duration":2.8,"width":1920,"height":1080,"source":"motion-v2","audio":false}',encoding='utf8')
print('Created 2.8-second self-contained preview and standalone HTML.')
