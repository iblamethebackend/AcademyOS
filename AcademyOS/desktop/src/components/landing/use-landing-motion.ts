'use client';

import {useEffect, type RefObject} from 'react';

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

/** Native scrolling, one scheduled frame per input, and no idle animation loop. */
export function useLandingMotion(root: RefObject<HTMLDivElement | null>, paused: boolean) {
  useEffect(() => {
    if (!paused) return;
    const previous = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';
    return () => { document.documentElement.style.scrollBehavior = previous; };
  }, [paused]);

  useEffect(() => {
    const page = root.current;
    if (!page || paused || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;

    let frame = 0;
    const scenes = [...page.querySelectorAll<HTMLElement>('[data-lp-scene]')];
    const depths = [...page.querySelectorAll<HTMLElement>('[data-lp-depth]')];
    const tilts = [...page.querySelectorAll<HTMLElement>('[data-lp-tilt]')];
    const visible = new Set<HTMLElement>();
    const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
    let pointer: {element: HTMLElement; x: number; y: number} | undefined;
    const progress = page.querySelector<HTMLElement>('.lp-reading-progress');
    const navigation = page.querySelector<HTMLElement>('.lp-nav');
    let navDirty = true;

    function update() {
      frame = 0;
      if (document.hidden) return;
      const height = window.innerHeight;
      const scrollable = document.documentElement.scrollHeight - height;
      // Read geometry first so multiple effects share a single layout pass.
      const measurements = [...visible].map(element => ({element, box: element.getBoundingClientRect()}));
      const pointerBox = pointer?.element.getBoundingClientRect();
      const activeLink = navDirty ? navigation?.querySelector<HTMLElement>('[aria-current="location"]') : null;
      const navPosition = activeLink ? {x: activeLink.offsetLeft, width: activeLink.offsetWidth} : null;

      progress?.style.setProperty('--lp-read', String(clamp(window.scrollY / Math.max(1, scrollable))));
      for (const {element, box} of measurements) {
        if (element.hasAttribute('data-lp-depth')) {
          const enter = clamp((height * .95 - box.top) / (height * .57));
          element.style.setProperty('--lp-unfold', (1 - enter).toFixed(4));
        } else {
          const travel = clamp((height * .5 - box.top - box.height * .5) / height, -1, 1);
          element.style.setProperty('--lp-travel', travel.toFixed(4));
        }
      }
      if (pointer && pointerBox) {
        const x = clamp((pointer.x - pointerBox.left) / pointerBox.width, 0, 1) - .5;
        const y = clamp((pointer.y - pointerBox.top) / pointerBox.height, 0, 1) - .5;
        pointer.element.style.setProperty('--lp-tilt-x', `${(-y * 9).toFixed(2)}deg`);
        pointer.element.style.setProperty('--lp-tilt-y', `${(x * 11).toFixed(2)}deg`);
        pointer.element.style.setProperty('--lp-light-x', `${(x * 100 + 50).toFixed(1)}%`);
        pointer.element.style.setProperty('--lp-light-y', `${(y * 100 + 50).toFixed(1)}%`);
      }
      if (navPosition && navigation) {
        navigation.style.setProperty('--lp-nav-x', `${navPosition.x}px`);
        navigation.style.setProperty('--lp-nav-width', `${navPosition.width}px`);
        navigation.dataset.indicator = 'ready';
      }
      navDirty = false;
    }
    function schedule() { if (!frame && !document.hidden) frame = requestAnimationFrame(update); }
    const sceneObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        element.dataset.inView = String(entry.isIntersecting);
        if (entry.isIntersecting) visible.add(element); else visible.delete(element);
      }
      schedule();
    });
    [...scenes, ...depths].forEach(element => sceneObserver.observe(element));

    const reveals = [...page.querySelectorAll<HTMLElement>('[data-lp-reveal]')];
    const revealObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
      }
    }, {rootMargin: '0px 0px -36px 0px', threshold: 0});
    // Re-arm well outside the viewport, avoiding a loop at the reveal boundary.
    const replayObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting && !entry.target.contains(document.activeElement)) entry.target.classList.remove('is-visible');
      }
    }, {rootMargin: '120px 0px', threshold: 0});
    reveals.forEach(element => {
      // Already-scrolled content must remain readable on a restored page or motion toggle.
      if (element.getBoundingClientRect().bottom < 0) element.classList.add('is-visible');
      revealObserver.observe(element);
      replayObserver.observe(element);
    });
    page.dataset.revealsReady = 'true';

    function move(event: PointerEvent) {
      if (!finePointer.matches || event.pointerType === 'touch') return;
      pointer = {element: event.currentTarget as HTMLElement, x: event.clientX, y: event.clientY};
      schedule();
    }
    function reset(event: Event) {
      const element = event.currentTarget as HTMLElement;
      element.style.removeProperty('--lp-tilt-x');
      element.style.removeProperty('--lp-tilt-y');
      pointer = undefined;
    }
    tilts.forEach(element => {
      element.addEventListener('pointermove', move, {passive: true});
      element.addEventListener('pointerleave', reset);
      element.addEventListener('pointercancel', reset);
    });
    const navObserver = new MutationObserver(() => { navDirty = true; schedule(); });
    if (navigation) navObserver.observe(navigation, {subtree: true, attributes: true, attributeFilter: ['aria-current', 'class']});
    const resizeObserver = new ResizeObserver(() => {navDirty = true; schedule();});
    resizeObserver.observe(page);
    if (navigation) resizeObserver.observe(navigation);
    function onVisibility() { if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else schedule(); }
    window.addEventListener('scroll', schedule, {passive: true});
    window.addEventListener('resize', schedule, {passive: true});
    document.addEventListener('visibilitychange', onVisibility);
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      sceneObserver.disconnect();
      revealObserver.disconnect();
      replayObserver.disconnect();
      resizeObserver.disconnect();
      navObserver.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('visibilitychange', onVisibility);
      delete page.dataset.revealsReady;
      if (navigation) delete navigation.dataset.indicator;
      [...scenes, ...depths, ...tilts].forEach(element => {
        delete element.dataset.inView;
        ['--lp-unfold', '--lp-travel', '--lp-tilt-x', '--lp-tilt-y', '--lp-light-x', '--lp-light-y'].forEach(property => element.style.removeProperty(property));
      });
      tilts.forEach(element => {
        element.removeEventListener('pointermove', move);
        element.removeEventListener('pointerleave', reset);
        element.removeEventListener('pointercancel', reset);
      });
    };
  }, [root, paused]);
}
