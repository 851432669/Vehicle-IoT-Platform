import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/** 官网细节动效：滚动进度、服务卡聚光和轻微倾斜；由既有页面生命周期清理。 */
export function mountWisdomEnhancements(root: HTMLElement) {
  const disposers: Array<() => void> = [];
  const progress = document.createElement('span');
  progress.className = 'wmx-reading-progress';
  progress.setAttribute('aria-hidden', 'true');
  root.appendChild(progress);
  const scroll = ScrollTrigger.create({
    trigger: root,
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: self => gsap.set(progress, { scaleX: self.progress, transformOrigin: 'left' })
  });
  disposers.push(() => { scroll.kill(); progress.remove(); });

  const cards = root.querySelectorAll<HTMLElement>('.wmx-scene-facts>span');
  const reveal = gsap.from(cards, { y: 24, opacity: .35, duration: .65, stagger: .12, ease: 'power3.out', clearProps: 'transform,opacity', scrollTrigger: { trigger: '.wmx-scene-facts', start: 'top 92%', once: true } });
  disposers.push(() => { reveal.scrollTrigger?.kill(); reveal.kill(); });

  // React Bits聚光/倾斜的交互思路在Vue中原生实现，不混入React运行时。
  if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
    cards.forEach(card => {
      const rotateX = gsap.quickTo(card, 'rotationX', { duration: .4, ease: 'power3.out' });
      const rotateY = gsap.quickTo(card, 'rotationY', { duration: .4, ease: 'power3.out' });
      const move = (event: PointerEvent) => {
        const bounds = card.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width;
        const y = (event.clientY - bounds.top) / bounds.height;
        card.style.setProperty('--light-x', `${x * 100}%`);
        card.style.setProperty('--light-y', `${y * 100}%`);
        rotateX((.5 - y) * 5); rotateY((x - .5) * 5);
      };
      const leave = () => { rotateX(0); rotateY(0); };
      card.addEventListener('pointermove', move); card.addEventListener('pointerleave', leave);
      disposers.push(() => { card.removeEventListener('pointermove', move); card.removeEventListener('pointerleave', leave); rotateX.tween.kill(); rotateY.tween.kill(); gsap.set(card, { clearProps: 'transform' }); card.style.removeProperty('--light-x'); card.style.removeProperty('--light-y'); });
    });
  }
  return () => disposers.forEach(dispose => dispose());
}
