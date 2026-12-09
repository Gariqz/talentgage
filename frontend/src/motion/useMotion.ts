import { useEffect, type RefObject } from 'react';
import 'lenis/dist/lenis.css';
import Lenis from 'lenis';
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

const DESKTOP_MOTION_QUERY =
  '(min-width: 901px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

let activeLenis: Lenis | null = null;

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
}

/**
 * Enable Lenis smooth wheel scrolling on desktop fine-pointer devices when
 * reduced motion is not preferred, bound to GSAP's ticker and ScrollTrigger.
 */
export function useLenisScroll(enabled = true): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia(DESKTOP_MOTION_QUERY);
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
 * Orchestrate landing page hero entrance, scrubbed Gagi field-map unfolding,
 * and viewport card reveals with responsive and reduced-motion fallbacks.
 */
export function useLandingChoreography(rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined') return;

    const mm = gsap.matchMedia(root);

    mm.add(
      {
        desktop: DESKTOP_MOTION_QUERY,
        reduced: REDUCED_MOTION_QUERY,
        mobile: '(max-width: 900px), (hover: none), (pointer: coarse)',
      },
      context => {
        const isDesktop = Boolean(context.conditions?.desktop);
        const isReduced = Boolean(context.conditions?.reduced);
        const gagi = root.querySelector<HTMLElement>('.gagi-scene');

        if (!isDesktop || isReduced) {
          if (gagi) {
            gsap.set(gagi, {
              '--gagi-left-fold': '8deg',
              '--gagi-right-fold': '-8deg',
              '--gagi-trail-offset': 0,
            });
          }

          const staticTargets = root.querySelectorAll<HTMLElement>(
            '.landing-intro h1, .landing-intro > p, .landing-search, .tg-landing-pills a, .landing-hero-map, .tg-guide-cards li, .gagi-scene__waypoint, .tg-rec-card',
          );
          if (staticTargets.length) {
            gsap.set(staticTargets, { opacity: 1, clearProps: 'transform' });
          }
          return;
        }

        const heroLead = root.querySelectorAll<HTMLElement>(
          '.landing-intro h1, .landing-intro > p, .landing-search',
        );
        if (heroLead.length) {
          gsap.from(heroLead, {
            y: 16,
            opacity: 0,
            duration: 0.52,
            stagger: 0.06,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          });
        }

        const heroPills = root.querySelectorAll<HTMLElement>('.tg-landing-pills a');
        if (heroPills.length) {
          gsap.from(heroPills, {
            y: 10,
            opacity: 0,
            duration: 0.42,
            stagger: 0.04,
            delay: 0.14,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          });
        }

        const heroMap = root.querySelector<HTMLElement>('.landing-hero-map');
        if (heroMap) {
          gsap.from(heroMap, {
            y: 18,
            opacity: 0,
            duration: 0.6,
            delay: 0.08,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          });
        }

        const guideSection = root.querySelector<HTMLElement>('.tg-landing-guide');
        if (guideSection && gagi) {
          const waypoints = guideSection.querySelectorAll<SVGElement>('.gagi-scene__waypoint');
          const guideCards = guideSection.querySelectorAll<HTMLElement>('.tg-guide-cards li');

          const guideTimeline = gsap.timeline({
            scrollTrigger: {
              trigger: guideSection,
              start: 'top 90%',
              end: 'bottom 94%',
              scrub: 0.6,
            },
          });

          guideTimeline.fromTo(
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
              duration: 1,
            },
            0,
          );

          if (waypoints.length) {
            guideTimeline.fromTo(
              waypoints,
              { scale: 0.6, opacity: 0.35, transformOrigin: 'center' },
              {
                scale: 1,
                opacity: 1,
                stagger: 0.14,
                ease: 'back.out(1.6)',
                duration: 0.38,
              },
              0.2,
            );
          }

          if (guideCards.length) {
            guideTimeline.fromTo(
              guideCards,
              { y: 18, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                stagger: 0.14,
                ease: 'power2.out',
                duration: 0.52,
              },
              0.08,
            );
          }
        }

        const recCards = root.querySelectorAll<HTMLElement>('.tg-rec-card');
        if (recCards.length) {
          gsap.from(recCards, {
            y: 16,
            opacity: 0,
            duration: 0.48,
            stagger: 0.08,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: recCards[0].parentElement ?? recCards[0],
              start: 'top 88%',
              once: true,
            },
          });
        }
      },
    );

    return () => mm.revert();
  }, [rootRef]);
}

/**
 * Subtle 12px GPU stagger reveal when list cards mount or update, skipped
 * automatically when the user prefers reduced motion.
 */
export function useStaggerReveal(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  triggerKey: string,
): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia(REDUCED_MOTION_QUERY).matches;
    if (reducedMotion) return;

    const items = Array.from(container.querySelectorAll<HTMLElement>(selector));
    if (!items.length) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        items,
        { y: 12, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.4,
          stagger: items.length > 8 ? { amount: 0.28 } : 0.04,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          overwrite: 'auto',
        },
      );
    }, container);

    return () => ctx.revert();
  }, [containerRef, selector, triggerKey]);
}
