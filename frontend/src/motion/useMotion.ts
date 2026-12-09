import { useEffect, type RefObject } from 'react';
import 'lenis/dist/lenis.css';
import Lenis from 'lenis';
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

const LENIS_MOTION_QUERY =
  '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

let activeLenis: Lenis | null = null;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  );
}

function splitByViewportPosition(elements: HTMLElement[]): {
  aboveViewport: HTMLElement[];
  toReveal: HTMLElement[];
} {
  const aboveViewport: HTMLElement[] = [];
  const toReveal: HTMLElement[] = [];

  for (const el of elements) {
    const rect = el.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom <= 0) {
      aboveViewport.push(el);
    } else {
      toReveal.push(el);
    }
  }

  return { aboveViewport, toReveal };
}

function batchScrollReveal(
  targets: HTMLElement[],
  options: {
    y: number;
    scale?: number;
    stagger: number;
    duration: number;
    start: string;
  },
): void {
  if (!targets.length) return;
  const { aboveViewport, toReveal } = splitByViewportPosition(targets);

  if (aboveViewport.length) {
    gsap.set(aboveViewport, { opacity: 1, clearProps: 'transform' });
  }
  if (!toReveal.length) return;

  gsap.set(toReveal, {
    y: options.y,
    opacity: 0,
    ...(options.scale !== undefined ? { scale: options.scale } : {}),
  });

  ScrollTrigger.batch(toReveal, {
    start: options.start,
    once: true,
    onEnter: batch => {
      gsap.to(batch, {
        y: 0,
        opacity: 1,
        ...(options.scale !== undefined ? { scale: 1 } : {}),
        duration: options.duration,
        stagger: options.stagger,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        overwrite: 'auto',
      });
    },
    onEnterBack: batch => {
      gsap.to(batch, {
        y: 0,
        opacity: 1,
        ...(options.scale !== undefined ? { scale: 1 } : {}),
        duration: options.duration * 0.75,
        stagger: options.stagger,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        overwrite: 'auto',
      });
    },
  });
}

function revealSingleOnScroll(
  el: HTMLElement,
  triggerEl: HTMLElement,
  start: string,
  y = 26,
  duration = 0.6,
): void {
  const rect = triggerEl.getBoundingClientRect();
  if (rect.height > 0 && rect.bottom <= 0) {
    gsap.set(el, { opacity: 1, clearProps: 'transform' });
    return;
  }

  gsap.fromTo(
    el,
    { y, opacity: 0 },
    {
      y: 0,
      opacity: 1,
      duration,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
      overwrite: 'auto',
      scrollTrigger: {
        trigger: triggerEl,
        start,
        once: true,
      },
    },
  );
}

function observeLayoutRefresh(target: HTMLElement): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  let rafId = 0;
  let lastHeight = target.scrollHeight;

  const observer = new ResizeObserver(() => {
    const nextHeight = target.scrollHeight;
    if (Math.abs(nextHeight - lastHeight) < 4) return;
    lastHeight = nextHeight;
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });
  });

  observer.observe(target);
  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    observer.disconnect();
  };
}

/**
 * Scroll immediately to `y`, syncing both Lenis (when active) and native scroll
 * so hash-route scroll restoration never fights smooth scrolling.
 */
export function scrollInstant(y = 0): void {
  if (typeof window === 'undefined') return;
  if (activeLenis) {
    activeLenis.scrollTo(y, { immediate: true });
  }
  window.scrollTo({ top: y, behavior: 'instant' });
  window.requestAnimationFrame(() => {
    ScrollTrigger.refresh();
  });
}

/**
 * Enable Lenis smooth wheel scrolling on fine-pointer desktop devices when
 * reduced motion is not preferred, bound to GSAP's ticker and ScrollTrigger.
 */
export function useLenisScroll(enabled = true): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia(LENIS_MOTION_QUERY);
    let lenis: Lenis | null = null;
    let tick: ((time: number) => void) | null = null;

    const teardown = () => {
      if (tick) {
        gsap.ticker.remove(tick);
        tick = null;
      }
      if (lenis) {
        lenis.off('scroll', ScrollTrigger.update);
        lenis.destroy();
        if (activeLenis === lenis) {
          activeLenis = null;
        }
        lenis = null;
      }
    };

    const setup = () => {
      if (!mediaQuery.matches || lenis) return;

      const instance = new Lenis({
        lerp: 0.1,
        smoothWheel: true,
        anchors: false,
      });

      const onTick = (time: number) => {
        instance.raf(time * 1000);
      };

      instance.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(onTick);
      gsap.ticker.lagSmoothing(0);

      lenis = instance;
      tick = onTick;
      activeLenis = instance;
      window.requestAnimationFrame(() => {
        ScrollTrigger.refresh();
      });
    };

    const handleChange = () => {
      if (mediaQuery.matches) {
        setup();
      } else {
        teardown();
      }
    };

    setup();
    mediaQuery.addEventListener('change', handleChange);

    return () => {
      mediaQuery.removeEventListener('change', handleChange);
      teardown();
    };
  }, [enabled]);
}

/**
 * Orchestrate landing page hero entrance (once on mount) plus scroll-triggered
 * section reveals, scrubbed Gagi field-map unfolding, and layout refresh tracking.
 */
export function useLandingChoreography(
  rootRef: RefObject<HTMLElement | null>,
  layoutKey = '',
): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined' || prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      const heroLead = root.querySelectorAll<HTMLElement>(
        '.landing-intro h1, .landing-intro > p, .landing-search',
      );
      if (heroLead.length) {
        gsap.from(heroLead, {
          y: 18,
          opacity: 0,
          duration: 0.56,
          stagger: 0.06,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        });
      }

      const heroPills = root.querySelectorAll<HTMLElement>(
        '.tg-recent-chips a, .tg-landing-pills a',
      );
      if (heroPills.length) {
        gsap.from(heroPills, {
          y: 12,
          opacity: 0,
          duration: 0.44,
          stagger: 0.04,
          delay: 0.14,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        });
      }

      const heroMap = root.querySelector<HTMLElement>('.landing-hero-map');
      if (heroMap) {
        gsap.from(heroMap, {
          y: 20,
          opacity: 0,
          duration: 0.62,
          delay: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        });
      }
    }, root);

    return () => ctx.revert();
  }, [rootRef]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined') return;

    const gagi = root.querySelector<HTMLElement>('.gagi-scene');
    if (prefersReducedMotion()) {
      if (gagi) {
        gsap.set(gagi, {
          '--gagi-left-fold': '8deg',
          '--gagi-right-fold': '-8deg',
          '--gagi-trail-offset': 0,
        });
      }
      const staticTargets = root.querySelectorAll<HTMLElement>(
        '.tg-landing-recs-head, .tg-rec-card, .tg-guide-heading, .tg-guide-cards li, .gagi-scene__waypoint, .landing-end',
      );
      if (staticTargets.length) {
        gsap.set(staticTargets, { opacity: 1, clearProps: 'transform' });
      }
      return;
    }

    const ctx = gsap.context(() => {
      const recsHead = root.querySelector<HTMLElement>('.tg-landing-recs-head');
      if (recsHead) {
        revealSingleOnScroll(recsHead, recsHead, 'top 90%', 26, 0.58);
      }

      const recCards = Array.from(root.querySelectorAll<HTMLElement>('.tg-rec-card'));
      batchScrollReveal(recCards, {
        y: 30,
        scale: 0.985,
        stagger: 0.08,
        duration: 0.62,
        start: 'top 92%',
      });

      const guideSection = root.querySelector<HTMLElement>('.tg-landing-guide');
      if (guideSection) {
        const guideHeading = guideSection.querySelector<HTMLElement>('.tg-guide-heading');
        if (guideHeading) {
          revealSingleOnScroll(guideHeading, guideHeading, 'top 90%', 24, 0.56);
        }

        if (gagi) {
          const waypoints = Array.from(
            guideSection.querySelectorAll<SVGElement>('.gagi-scene__waypoint'),
          );

          gsap.fromTo(
            gagi,
            {
              '--gagi-left-fold': '145deg',
              '--gagi-right-fold': '-115deg',
              '--gagi-trail-offset': 1,
              '--gagi-tilt-x': '4deg',
              '--gagi-tilt-y': '-13deg',
            },
            {
              '--gagi-left-fold': '8deg',
              '--gagi-right-fold': '-8deg',
              '--gagi-trail-offset': 0,
              '--gagi-tilt-x': '1deg',
              '--gagi-tilt-y': '-4deg',
              ease: 'none',
              scrollTrigger: {
                trigger: guideSection,
                start: 'top 88%',
                end: 'center 52%',
                scrub: 0.6,
              },
            },
          );

          if (waypoints.length) {
            gsap.fromTo(
              waypoints,
              { scale: 0.55, opacity: 0.35, transformOrigin: 'center' },
              {
                scale: 1,
                opacity: 1,
                stagger: 0.14,
                duration: 0.45,
                ease: 'back.out(1.6)',
                scrollTrigger: {
                  trigger: gagi,
                  start: 'top 86%',
                  once: true,
                },
              },
            );
          }
        }

        const guideCards = Array.from(
          guideSection.querySelectorAll<HTMLElement>('.tg-guide-cards li'),
        );
        batchScrollReveal(guideCards, {
          y: 30,
          stagger: 0.12,
          duration: 0.64,
          start: 'top 88%',
        });
      }

      const landingEnd = root.querySelector<HTMLElement>('.landing-end');
      if (landingEnd) {
        revealSingleOnScroll(landingEnd, landingEnd, 'top 94%', 24, 0.58);
      }
    }, root);

    const stopObserving = observeLayoutRefresh(root);
    ScrollTrigger.refresh();

    return () => {
      stopObserving();
      ctx.revert();
    };
  }, [rootRef, layoutKey]);
}

/**
 * Scroll-triggered GSAP batch stagger reveal for card grids and lists as the
 * user scrolls down, respecting reduced-motion preferences cleanly.
 */
export function useStaggerReveal(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  triggerKey: string,
): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined' || prefersReducedMotion()) return;

    const items = Array.from(container.querySelectorAll<HTMLElement>(selector));
    if (!items.length) return;

    const ctx = gsap.context(() => {
      batchScrollReveal(items, {
        y: 26,
        stagger: 0.06,
        duration: 0.56,
        start: 'top 92%',
      });
    }, container);

    const stopObserving = observeLayoutRefresh(container);
    ScrollTrigger.refresh();

    return () => {
      stopObserving();
      ctx.revert();
    };
  }, [containerRef, selector, triggerKey]);
}

/**
 * Reveal major content sections one by one along scrolling inside detail,
 * explorer, and dashboard views while honoring prefers-reduced-motion.
 */
export function useScrollRevealSections(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  triggerKey = '',
): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !selector.trim() || typeof window === 'undefined' || prefersReducedMotion()) {
      return;
    }

    const sections = Array.from(container.querySelectorAll<HTMLElement>(selector));
    if (!sections.length) return;

    const ctx = gsap.context(() => {
      for (const section of sections) {
        revealSingleOnScroll(section, section, 'top 90%', 26, 0.6);
      }
    }, container);

    const stopObserving = observeLayoutRefresh(container);
    ScrollTrigger.refresh();

    return () => {
      stopObserving();
      ctx.revert();
    };
  }, [containerRef, selector, triggerKey]);
}
