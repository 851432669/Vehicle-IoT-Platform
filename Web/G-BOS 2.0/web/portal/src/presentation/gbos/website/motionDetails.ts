import gsap from 'gsap';
import { mountWisdomEnhancements } from './wisdomEnhancements';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/** Vue-native motion details inspired by magnetic and spotlight UI patterns. */
export function mountMotionDetails(root: HTMLElement) {
  const dispose: (() => void)[] = [mountWisdomEnhancements(root)];
  const paths = root.querySelectorAll<SVGPathElement>('.wmx-chassis-flow path');
  const flow = gsap.timeline({ paused: true });
  paths.forEach((path, index) => {
    const length = path.getTotalLength();
    flow.fromTo(
      path,
      { strokeDasharray: `115 ${length - 115}`, strokeDashoffset: -index * 180 },
      {
        strokeDashoffset: length - index * 180,
        duration: 1.8 + index * 0.22,
        repeat: -1,
        ease: 'none'
      },
      0
    );
  });
  const hero = root.querySelector<HTMLElement>('.wmx-hero');
  let inView = true;
  const sync = () => {
    if (inView && !document.hidden) flow.play();
    else flow.pause();
  };
  const trigger = ScrollTrigger.create({
    trigger: hero,
    start: 'top bottom',
    end: 'bottom top',
    onToggle: (self) => {
      inView = self.isActive;
      sync();
    }
  });
  document.addEventListener('visibilitychange', sync);
  sync();
  dispose.push(() => {
    trigger.kill();
    flow.kill();
    document.removeEventListener('visibilitychange', sync);
  });

  // Motion remains available on touch through buttons and scroll; pointer details need a mouse.
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    root.querySelectorAll<HTMLElement>('.wmx-button, .wmx-round-link, .wmx-login, .wmx-gallery-arrows button').forEach((button) => {
      const x = gsap.quickTo(button, 'x', { duration: 0.35, ease: 'power3.out' });
      const y = gsap.quickTo(button, 'y', { duration: 0.35, ease: 'power3.out' });
      const move = (event: PointerEvent) => {
        const bounds = button.getBoundingClientRect();
        x(Math.max(-5, Math.min(5, (event.clientX - bounds.left - bounds.width / 2) * 0.12)));
        y(Math.max(-4, Math.min(4, (event.clientY - bounds.top - bounds.height / 2) * 0.15)));
      };
      const leave = () => {
        x(0);
        y(0);
      };
      button.addEventListener('pointermove', move);
      button.addEventListener('pointerleave', leave);
      button.addEventListener('blur', leave);
      dispose.push(() => {
        button.removeEventListener('pointermove', move);
        button.removeEventListener('pointerleave', leave);
        button.removeEventListener('blur', leave);
        x.tween.kill();
        y.tween.kill();
        gsap.set(button, { clearProps: 'transform' });
      });
    });
    const stage = root.querySelector<HTMLElement>('.wmx-gallery-stage');
    if (stage) {
      const spotX = gsap.quickTo(stage, '--spot-x', { duration: 0.55, ease: 'power2.out' });
      const spotY = gsap.quickTo(stage, '--spot-y', { duration: 0.55, ease: 'power2.out' });
      const move = (event: PointerEvent) => {
        const bounds = stage.getBoundingClientRect();
        spotX(((event.clientX - bounds.left) / bounds.width) * 100);
        spotY(((event.clientY - bounds.top) / bounds.height) * 100);
      };
      const leave = () => {
        spotX(50);
        spotY(60);
      };
      stage.addEventListener('pointermove', move);
      stage.addEventListener('pointerleave', leave);
      dispose.push(() => {
        stage.removeEventListener('pointermove', move);
        stage.removeEventListener('pointerleave', leave);
        spotX.tween.kill();
        spotY.tween.kill();
      });
    }
    if (hero) {
      const speed = () => gsap.to(flow, { timeScale: 1.5, duration: 0.5, overwrite: true });
      const reset = () => gsap.to(flow, { timeScale: 1, duration: 0.8, overwrite: true });
      hero.addEventListener('pointerenter', speed);
      hero.addEventListener('pointerleave', reset);
      dispose.push(() => {
        hero.removeEventListener('pointerenter', speed);
        hero.removeEventListener('pointerleave', reset);
        gsap.killTweensOf(flow);
      });
    }
  }
  return () => dispose.forEach((cleanup) => cleanup());
}
