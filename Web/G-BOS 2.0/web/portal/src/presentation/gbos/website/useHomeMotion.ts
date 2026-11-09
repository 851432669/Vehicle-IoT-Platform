import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue';
const clamp = (n: number) => Math.max(0, Math.min(1, n));
/** Scroll-driven transforms; only one requested frame per scroll event. */
export function useHomeMotion(count: number) {
  const page = ref<HTMLElement>(),
    hero = ref<HTMLElement>(),
    manifesto = ref<HTMLElement>(),
    gallery = ref<HTMLElement>(),
    rail = ref<HTMLElement>(),
    workspace = ref<HTMLElement>();
  const reduced = ref(false),
    desktop = ref(false),
    motion = ref(false),
    navTone = ref('dark');
  const galleryProgress = ref(0),
    activeBus = ref(0);
  let frame = 0,
    media: MediaQueryList,
    wide: MediaQueryList,
    resize: ResizeObserver | undefined;
  let geometry = { hero: 0, heroTravel: 1, manifesto: 0, manifestoHeight: 1, gallery: 0, galleryTravel: 1, workspace: 0, workspaceEnd: 0, step: 0 };
  const top = (el: HTMLElement) => el.getBoundingClientRect().top + window.scrollY;
  function measure() {
    if (!hero.value || !manifesto.value || !gallery.value || !rail.value || !workspace.value) return;
    const h = window.innerHeight;
    geometry = {
      hero: top(hero.value),
      heroTravel: Math.max(1, hero.value.offsetHeight - h),
      manifesto: top(manifesto.value),
      manifestoHeight: manifesto.value.offsetHeight,
      gallery: top(gallery.value),
      galleryTravel: Math.max(1, gallery.value.offsetHeight - h),
      workspace: top(workspace.value),
      workspaceEnd: top(workspace.value) + workspace.value.offsetHeight,
      step: (rail.value.firstElementChild as HTMLElement)?.offsetWidth + parseFloat(getComputedStyle(rail.value).gap || '0')
    };
    schedule();
  }
  function paint() {
    frame = 0;
    if (!page.value) return;
    const y = window.scrollY,
      h = window.innerHeight;
    const hp = reduced.value || !desktop.value ? 0 : clamp((y - geometry.hero) / geometry.heroTravel);
    page.value.style.setProperty('--hero-p', String(hp));
    manifesto.value?.querySelectorAll<HTMLElement>('h2 > span').forEach((line, i) => {
      const progress = reduced.value
        ? 1
        : clamp((y + h * 0.84 - (geometry.manifesto + geometry.manifestoHeight * 0.26 + i * geometry.manifestoHeight * 0.115)) / (h * 0.23));
      line.style.setProperty('--clarity', String(progress));
    });
    if (desktop.value && !reduced.value) {
      galleryProgress.value = clamp((y - geometry.gallery) / geometry.galleryTravel);
      activeBus.value = Math.round(galleryProgress.value * (count - 1));
      rail.value?.style.setProperty('--rail-x', `${-galleryProgress.value * (count - 1) * geometry.step}px`);
    }
    const inHero = y + 80 < geometry.hero + (hero.value?.offsetHeight || 0) && hp < 0.55;
    const inWorkspace = y + 80 >= geometry.workspace && y + 80 < geometry.workspaceEnd;
    navTone.value = inHero || inWorkspace ? 'dark' : 'light';
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  async function preferences() {
    reduced.value = media.matches;
    desktop.value = wide.matches;
    motion.value = !media.matches;
    rail.value?.style.removeProperty('--rail-x');
    if (rail.value) rail.value.scrollLeft = 0;
    activeBus.value = 0;
    galleryProgress.value = 0;
    await nextTick();
    measure();
  }
  function selectBus(index: number) {
    if (!gallery.value || !rail.value) return;
    const behavior = reduced.value ? 'instant' : 'smooth';
    if (desktop.value && !reduced.value) window.scrollTo({ top: geometry.gallery + (geometry.galleryTravel * index) / (count - 1), behavior });
    else rail.value.scrollTo({ left: geometry.step * index, behavior });
  }
  function onRailScroll() {
    if ((desktop.value && !reduced.value) || !rail.value || !geometry.step) return;
    galleryProgress.value = clamp(rail.value.scrollLeft / (geometry.step * (count - 1)));
    activeBus.value = Math.round(galleryProgress.value * (count - 1));
  }
  function busStyle(index: number) {
    const prominence = desktop.value && !reduced.value ? 1 - Math.min(1, Math.abs(index - galleryProgress.value * (count - 1))) : 1;
    return { '--prominence': prominence };
  }
  onMounted(() => {
    media = matchMedia('(prefers-reduced-motion: reduce)');
    wide = matchMedia('(min-width: 1001px)');
    media.addEventListener('change', preferences);
    wide.addEventListener('change', preferences);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure, { passive: true });
    if ('ResizeObserver' in window) {
      resize = new ResizeObserver(measure);
      if (page.value) resize.observe(page.value);
    }
    void preferences();
  });
  onBeforeUnmount(() => {
    cancelAnimationFrame(frame);
    resize?.disconnect();
    media?.removeEventListener('change', preferences);
    wide?.removeEventListener('change', preferences);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', measure);
  });
  return {
    page,
    hero,
    manifesto,
    gallery,
    rail,
    workspace,
    reduced,
    desktop,
    motion,
    navTone,
    activeBus,
    galleryProgress,
    busStyle,
    selectBus,
    onRailScroll
  };
}
