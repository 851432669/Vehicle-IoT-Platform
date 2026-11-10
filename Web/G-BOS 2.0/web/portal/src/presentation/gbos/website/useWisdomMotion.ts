import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import gsap from 'gsap';
import { galleryModelId } from '@/application/gbos/product-catalog';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import Lenis from 'lenis';
import { mountMotionDetails } from './motionDetails';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

export function useWisdomMotion(count: number) {
  const page = ref<HTMLElement>();
  const hero = ref<HTMLElement>();
  const heroPin = ref<HTMLElement>();
  const gallery = ref<HTMLElement>();
  const galleryStage = ref<HTMLElement>();
  const galleryViewport = ref<HTMLElement>();
  const galleryTrack = ref<HTMLElement>();
  const activeVehicle = ref(0);
  const galleryProgress = ref(0);
  const desktopGallery = ref(false);
  let context: gsap.Context | undefined;
  let media: gsap.MatchMedia | undefined;
  let galleryTrigger: ScrollTrigger | undefined;
  let lenis: Lenis | undefined;
  let refreshFrame = 0;

  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  const cards = () => Array.from(galleryTrack.value?.querySelectorAll<HTMLElement>('.wmx-vehicle') || []);
  const distance = () => Math.max(0, (galleryTrack.value?.scrollWidth || 0) - (galleryViewport.value?.clientWidth || 0));

  function updateGallery(offset: number) {
    const viewport = galleryViewport.value;
    if (!viewport) return;
    const center = viewport.clientWidth / 2;
    let nearest = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    cards().forEach((card, index) => {
      const cardCenter = card.offsetLeft + card.offsetWidth / 2 - offset;
      const delta = Math.abs(cardCenter - center);
      if (delta < nearestDistance) {
        nearest = index;
        nearestDistance = delta;
      }
    });
    if (activeVehicle.value !== nearest) {
      activeVehicle.value = nearest;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const current = cards()[nearest];
        gsap.fromTo(current.querySelector('.wmx-vehicle-stage'), { y: 16 }, { y: 0, duration: 0.65, ease: 'power3.out', overwrite: 'auto' });
        gsap.fromTo(
          current.querySelectorAll('.wmx-vehicle-info > *'),
          { y: 14 },
          { y: 0, duration: 0.5, stagger: 0.06, ease: 'power3.out', overwrite: 'auto' }
        );
        gsap.fromTo(
          page.value?.querySelector('.wmx-gallery-count strong') || [],
          { y: 10, opacity: 0.35 },
          { y: 0, opacity: 1, duration: 0.35, overwrite: 'auto' }
        );
      }
    }
    galleryProgress.value = clamp(offset / Math.max(1, distance()));
  }

  function selectVehicle(index: number) {
    const viewport = galleryViewport.value;
    const card = cards()[index];
    if (!viewport || !card) return;
    const target = Math.max(0, card.offsetLeft + card.offsetWidth / 2 - viewport.clientWidth / 2);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (desktopGallery.value && galleryTrigger) {
      const progress = clamp(target / Math.max(1, distance()));
      const top = galleryTrigger.start + (galleryTrigger.end - galleryTrigger.start) * progress;
      if (lenis && !reduced) lenis.scrollTo(top, { duration: 1.05 });
      else window.scrollTo({ top, behavior: 'instant' });
    } else if (reduced) {
      viewport.scrollTo({ left: target, behavior: 'instant' });
    } else {
      const restoreSnap = () => {
        viewport.style.scrollSnapType = '';
      };
      viewport.style.scrollSnapType = 'none';
      gsap.to(viewport, {
        scrollTo: { x: target },
        duration: 0.65,
        ease: 'power2.out',
        overwrite: 'auto',
        onComplete: restoreSnap,
        onInterrupt: restoreSnap
      });
    }
  }

  /** 菜单深链对齐垂直展廊，并将指定车型带入横向视口。 */
  function navigateGallery() {
    if (!gallery.value || !galleryViewport.value) return;
    const hash = location.hash.slice(1);
    const index =
      hash === 'company-products'
        ? 0
        : cards().findIndex((card) => card.id === 'vehicle-' + galleryModelId(hash.slice('vehicle-'.length)) && hash.startsWith('vehicle-'));
    if (index < 0) return;
    ScrollTrigger.refresh();
    const viewport = galleryViewport.value,
      card = cards()[index];
    const offset = Math.max(0, card.offsetLeft + card.offsetWidth / 2 - viewport.clientWidth / 2);
    const top =
      desktopGallery.value && galleryTrigger
        ? galleryTrigger.start + (galleryTrigger.end - galleryTrigger.start) * (index ? clamp(offset / Math.max(1, distance())) : 0)
        : gallery.value.getBoundingClientRect().top + window.scrollY;
    if (lenis) lenis.scrollTo(top, { immediate: true, force: true });
    else window.scrollTo({ top, behavior: 'instant' });
    if (!desktopGallery.value) viewport.scrollTo({ left: offset, behavior: 'instant' });
    ScrollTrigger.update();
  }

  function scheduleRefresh() {
    cancelAnimationFrame(refreshFrame);
    refreshFrame = requestAnimationFrame(() => ScrollTrigger.refresh());
  }

  onMounted(async () => {
    await nextTick();
    if (!page.value) return;
    try {
      context = gsap.context(() => {
        media = gsap.matchMedia();
        media.add('(prefers-reduced-motion: no-preference)', () => {
          const smoothScroll = new Lenis({
            autoRaf: true,
            duration: 1.05,
            easing: (value: number) => Math.min(1, 1.001 - Math.pow(2, -10 * value)),
            smoothWheel: true,
            syncTouch: false,
            anchors: false,
            respectReducedMotion: true
          });
          lenis = smoothScroll;
          smoothScroll.on('scroll', ScrollTrigger.update);

          const cleanupDetails = mountMotionDetails(page.value!);
          const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
          intro
            .fromTo('.wmx-hero-media', { xPercent: 3, scale: 1.045, opacity: 0.55 }, { xPercent: 0, scale: 1, opacity: 1, duration: 1.15 }, 0)
            .fromTo('.wmx-title-line > span', { yPercent: 115 }, { yPercent: 0, duration: 0.85, stagger: 0.09 }, 0.12)
            .fromTo('.wmx-hero-kicker', { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5 }, 0.25)
            .fromTo('.wmx-hero-support', { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6 }, 0.58)
            .fromTo('.wmx-hero-foot > *', { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, stagger: 0.08 }, 0.8)
            .fromTo('.wmx-nav', { y: -16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5 }, 0.68);

          gsap.utils.toArray<HTMLElement>('.wmx-manifesto-line').forEach((line) => {
            gsap.fromTo(
              line,
              { opacity: 0.85, y: 12 },
              {
                opacity: 1,
                filter: 'blur(0px)',
                y: 0,
                ease: 'none',
                scrollTrigger: { trigger: line, start: 'top 90%', end: 'top 56%', scrub: true }
              }
            );
          });

          gsap.utils.toArray<HTMLElement>('.wmx-reveal').forEach((element) => {
            gsap.from(element, {
              y: 40,
              opacity: 0,
              duration: 0.85,
              ease: 'power3.out',
              scrollTrigger: { trigger: element, start: 'top 86%', once: true }
            });
          });

          gsap.fromTo(
            '.wmx-scene-clip',
            { clipPath: 'inset(0% 0% 0% 0%)' },
            {
              clipPath: 'inset(0% 0% 0% 0%)',
              ease: 'none',
              scrollTrigger: { trigger: '.wmx-scene', start: 'top 88%', end: 'top 28%', scrub: true }
            }
          );
          gsap.fromTo(
            '.wmx-scene-media img',
            { yPercent: -4, scale: 1.08 },
            {
              yPercent: 4,
              scale: 1.08,
              ease: 'none',
              scrollTrigger: { trigger: '.wmx-scene', start: 'top bottom', end: 'bottom top', scrub: true }
            }
          );

          return () => {
            cleanupDetails();
            intro.kill();
            smoothScroll.destroy();
            if (lenis === smoothScroll) lenis = undefined;
          };
        });

        media.add('(min-width: 901px) and (prefers-reduced-motion: no-preference)', () => {
          desktopGallery.value = true;
          // Natural hero exit: keep the vehicle visible while the gallery enters.
          // Avoid a pinned spacer after all hero content has faded away.
          gsap.to('.wmx-hero-scene', {
            yPercent: 8,
            ease: 'none',
            scrollTrigger: { trigger: hero.value, start: 'top top', end: 'bottom top', scrub: true }
          });

          if (count > 1 && gallery.value && galleryStage.value && galleryViewport.value && galleryTrack.value && distance() > 4) {
            const tween = gsap.to(galleryTrack.value, {
              x: () => -distance(),
              ease: 'none',
              scrollTrigger: {
                trigger: gallery.value,
                start: 'top top',
                end: () => `+=${Math.max(distance() * 1.08, window.innerHeight * 1.25)}`,
                pin: galleryStage.value,
                scrub: 0.5,
                anticipatePin: 1,
                invalidateOnRefresh: true,
                onUpdate: (self) => updateGallery(self.progress * distance()),
                onRefresh: (self) => updateGallery(self.progress * distance())
              }
            });
            galleryTrigger = tween.scrollTrigger;
          }

          const image = page.value?.querySelector<HTMLElement>('.wmx-hero-media img');
          const pin = heroPin.value;
          if (image && pin) {
            const moveX = gsap.quickTo(image, 'x', { duration: 0.75, ease: 'power3.out' });
            const moveY = gsap.quickTo(image, 'y', { duration: 0.75, ease: 'power3.out' });
            const follow = (event: PointerEvent) => {
              if (event.pointerType !== 'mouse') return;
              moveX((event.clientX / window.innerWidth - 0.5) * 10);
              moveY((event.clientY / window.innerHeight - 0.5) * 6);
            };
            const reset = () => {
              moveX(0);
              moveY(0);
            };
            pin.addEventListener('pointermove', follow, { passive: true });
            pin.addEventListener('pointerleave', reset);
            return () => {
              desktopGallery.value = false;
              galleryTrigger = undefined;
              pin.removeEventListener('pointermove', follow);
              pin.removeEventListener('pointerleave', reset);
            };
          }
          return () => {
            desktopGallery.value = false;
            galleryTrigger = undefined;
          };
        });

        media.add('(max-width: 900px), (prefers-reduced-motion: reduce)', () => {
          desktopGallery.value = false;
          const viewport = galleryViewport.value;
          if (!viewport) return;
          const onScroll = () => updateGallery(viewport.scrollLeft);
          viewport.addEventListener('scroll', onScroll, { passive: true });
          onScroll();
          return () => viewport.removeEventListener('scroll', onScroll);
        });
      }, page.value);

      window.addEventListener('wisdom-gallery-navigate', navigateGallery);
      navigateGallery();
      const images = Array.from(page.value.querySelectorAll('img'));
      void Promise.allSettled(images.map((image) => image.decode())).then(scheduleRefresh);
      void document.fonts?.ready.then(scheduleRefresh);
      window.addEventListener('load', scheduleRefresh, { once: true });
    } catch {
      media?.revert();
      context?.revert();
      lenis?.destroy();
      lenis = undefined;
      desktopGallery.value = false;
    }
  });

  onBeforeUnmount(() => {
    cancelAnimationFrame(refreshFrame);
    window.removeEventListener('wisdom-gallery-navigate', navigateGallery);
    window.removeEventListener('load', scheduleRefresh);
    media?.revert();
    context?.revert();
    if (galleryViewport.value) {
      gsap.killTweensOf(galleryViewport.value);
      galleryViewport.value.style.scrollSnapType = '';
    }
    lenis = undefined;
    galleryTrigger = undefined;
  });

  return { page, hero, heroPin, gallery, galleryStage, galleryViewport, galleryTrack, activeVehicle, galleryProgress, desktopGallery, selectVehicle };
}
