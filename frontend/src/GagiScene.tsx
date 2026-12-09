import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import gsap from 'gsap';
import './gagi-scene.css';

const body = 'M234 67C210 36 178 21 139 21 70 21 24 68 24 141c0 73 47 123 119 123 38 0 69-13 94-36v-87H132v43h54v22c-12 7-26 11-42 11-37 0-63-25-63-66 0-35 24-59 59-59 23 0 40 8 54 27z';
const depths = [1, .8, .6, .4, .2, 0];
const panels = [
  { side: 'left', route: 'M22 106C43 107 49 85 66 82q12-2 24-12', pin: [22, 106] },
  { side: 'middle', route: 'M0 70c15-11 29-12 45-10s22 9 45-12', pin: [45, 60] },
  { side: 'right', route: 'M0 48c14-14 25-21 60-23', pin: [60, 25] },
] as const;

function Gagi({ paint }: { paint: string }) {
  return <span className="gagi-scene__body">
    {depths.map((depth, index) => <svg key={depth} className="gagi-scene__edge" viewBox="0 0 270 280" style={{ '--gagi-layer': depth, fill: ['#143d35', '#17483c', '#1c5444', '#21624e', '#2a725b', '#327e64'][index] } as CSSProperties}>
      <path d={body} stroke="currentColor" strokeWidth="2" />
    </svg>)}
    <svg className="gagi-scene__face" viewBox="0 0 270 280">
      <defs><linearGradient id={paint} x1="0" y1="0" x2=".75" y2="1">
        <stop stopColor="#b2d9a0" /><stop offset=".46" stopColor="#75b997" /><stop offset="1" stopColor="#438e74" />
      </linearGradient></defs>
      <path d={body} fill={`url(#${paint})`} stroke="#235844" strokeWidth="2" />
      <path d="M42 118c7-36 33-65 64-77m9-3 13-2M146 148h80" fill="none" stroke="#e0edb9" strokeWidth="3.5" strokeLinecap="round" opacity=".74" />
      <path d="M42 178c11 32 35 57 58 65" fill="none" stroke="#519a79" strokeWidth="2.5" strokeLinecap="round" />
      <g fill="#df9b79" opacity=".67"><ellipse cx="90" cy="76" rx="8" ry="3.5" /><ellipse cx="171" cy="75" rx="8" ry="3.5" /></g>
      <g className="gagi-scene__mood-calm" fill="#14372d">
        <ellipse cx="107" cy="61" rx="5.5" ry="8" /><ellipse cx="154" cy="60" rx="5.5" ry="8" />
        <path d="M125 76q7 7 14-1" fill="none" stroke="#14372d" strokeWidth="3.5" strokeLinecap="round" />
      </g>
      <g className="gagi-scene__mood-happy" fill="#14372d">
        <path d="M99 62q8-13 16 0m31-1q8-13 16 0" fill="none" stroke="#14372d" strokeWidth="3.8" strokeLinecap="round" />
        <path d="M122 74q9 4 21-1-4 13-11 13-7 0-10-12Z" /><path d="M128 83q5-4 10-1-5 5-10 1Z" fill="#e1a286" />
      </g>
    </svg>
  </span>;
}

function FieldMap() {
  return <span className="gagi-scene__map">
    {panels.map(({ side, route, pin: [x, y] }) => <span className={`gagi-scene__page gagi-scene__page--${side}`} key={side}>
      <svg className="gagi-scene__map-front" viewBox="0 0 90 132" preserveAspectRatio="none">
        <path d="M0 39c33-3 56-6 90-28v32C58 67 33 52 0 75ZM0 114c31-19 58-15 90-36v54H0Z" fill="#c9ddba" />
        <path d="M0 48c39-1 57-22 90-21M0 87c33-4 54-13 90-14M0 94c33-4 54-14 90-14M0 119c30 0 60-10 90-27" fill="none" stroke="#95b39b" strokeWidth=".8" opacity=".7" />
        <path d="M14 32v-9m-4 4h8m54 86v-8m-4 4h8" stroke="#78977b" strokeWidth="1" />
        <path d={route} fill="none" stroke="#186856" strokeWidth="2.5" strokeDasharray="3 4.5" strokeLinecap="round" />
        <circle cx={x} cy={y} r="6" fill={side === 'right' ? '#a84d30' : '#186856'} stroke="#fff8df" strokeWidth="2" />
        {side === 'right' && <circle cx={x} cy={y} r="10" fill="none" stroke="#a84d30" strokeWidth="1" />}
      </svg>
      {side !== 'middle' && <svg className="gagi-scene__map-back" viewBox="0 0 90 132" preserveAspectRatio="none">
        <path d="M0 102c36-35 49-42 90-47v33c-32 2-60 21-90 33Z" fill="#c5d6ad" />
        <path d="M0 48c26-29 53-32 90-53M0 53C26 24 54 19 90 0M0 58c26-28 54-32 90-53M0 127c26-9 57-34 90-33" fill="none" stroke="#879d7f" strokeWidth=".8" />
        <path d="M45 30l3 11 11 3-11 3-3 11-3-11-11-3 11-3z" fill="#2d6a54" /><circle cx="45" cy="44" r="18" fill="none" stroke="#2d6a54" strokeWidth=".8" />
        <path d="M16 113h20m-20 4h12" stroke="#638369" strokeWidth="1.5" opacity=".75" />
      </svg>}
    </span>)}
    <svg className="gagi-scene__grip" viewBox="0 0 90 132" preserveAspectRatio="none">
      <path d="M-8 107q5-14 14-11 6 2 2 7 7 2 4 9-4 9-15 8-10-1-5-13ZM98 109q-4-15-13-12-6 2-3 7-7 1-4 8 4 10 14 9 10 0 6-12Z" fill="#81bb91" stroke="#235844" strokeWidth="2.5" />
      <path d="m-1 101 5-2m82 1 5 3" stroke="#d4e5ad" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  </span>;
}

const trail = 'M34 266C59 288 88 334 130 348s92 22 156 1 60-83 91-138 33-83 70-110';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export default function GagiScene() {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const skipAnimationRef = useRef(true);

  useEffect(() => {
    const el = bubble.current;
    if (!el) return;

    if (skipAnimationRef.current) {
      skipAnimationRef.current = false;
      return;
    }

    gsap.killTweensOf(el);

    if (prefersReducedMotion()) {
      gsap.set(el, { clearProps: 'transform,opacity' });
      setClosing(false);
      return;
    }

    if (open) {
      setClosing(false);
      gsap.fromTo(
        el,
        { opacity: 0, y: 8 },
        {
          opacity: 1,
          y: 0,
          duration: 0.24,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        },
      );
      return;
    }

    if (closing) {
      gsap.to(el, {
        opacity: 0,
        y: 6,
        duration: 0.16,
        ease: 'power2.in',
        onComplete: () => {
          setClosing(false);
          gsap.set(el, { clearProps: 'transform,opacity' });
        },
      });
    } else {
      gsap.set(el, { clearProps: 'transform,opacity' });
    }
  }, [open, closing]);

  function toggleBubble() {
    if (open) {
      setClosing(!prefersReducedMotion());
      setOpen(false);
    } else {
      setClosing(false);
      setOpen(true);
    }
  }

  return <div className="gagi-scene" data-open={open || undefined} onKeyDown={event => {
    if (open && event.key === 'Escape') {
      if (bubble.current) {
        gsap.killTweensOf(bubble.current);
        gsap.set(bubble.current, { clearProps: 'transform,opacity' });
      }
      setClosing(false);
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <div className="gagi-scene__art">
      <svg className="gagi-scene__terrain" viewBox="0 0 480 400" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="#a9bda1" strokeWidth="1.25">
          <path d="M-15 291c49-66 108-69 157-94s56-103 132-112c93-11 120 64 222 43M-15 271c47-66 98-69 147-94s55-101 131-115c92-17 129 63 233 42M-15 251c45-66 87-68 136-93s53-97 131-118c95-26 136 61 244 40M-15 231c35-62 77-69 126-94s50-91 127-117c97-33 151 55 258 35M-15 211c30-63 74-69 121-98s48-93 127-113c98-25 156 48 263 28" />
          <path d="M135 410c51-74 115-90 177-99s102 5 178-55m-132 154c45-33 82-33 132-64m-248 64c37-34 63-42 107-48s85-19 141-57m-297 105c41-55 84-63 135-70s104-13 162-60" />
        </g>
        <path d={trail} className="gagi-scene__trail-base" />
        <path d={trail} className="gagi-scene__trail" pathLength="1" />
        <circle className="gagi-scene__waypoint" cx="34" cy="266" r="5" />
        <circle className="gagi-scene__waypoint" cx="286" cy="349" r="5" />
        <circle className="gagi-scene__waypoint" cx="447" cy="101" r="5" />
        <g transform="translate(413 60)" fill="none" stroke="#668775" strokeWidth="1.1"><circle r="18" /><path d="M0-24v48m-24-24h48" /><path d="m0-13 4 13-4 13-4-13Z" fill="#668775" /></g>
      </svg>
      <div className="gagi-scene__shadow" />
      <div className="gagi-scene__pose">
        <svg className="gagi-scene__limbs" viewBox="0 0 480 400" preserveAspectRatio="none" aria-hidden="true">
          <g fill="none" stroke="#244d3e" strokeWidth="8" strokeLinecap="round"><path d="M154 279q-4 36-18 45m58-44q1 34 16 45M95 208q4 41 41 46 49 9 109-8m20-45q41 5 77 45" /></g>
          <g fill="#224c3d" stroke="#153f32" strokeWidth="2"><path d="M136 316q-31-6-42 13c-2 5 5 9 16 8l30-3q9-5-4-18ZM207 318q28-9 42 8c4 6-4 11-14 10l-26-2q-12-4-2-16Z" /></g>
          <path d="M103 326q11-8 24-7m89 0q14-2 25 8" fill="none" stroke="#598770" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
        <button ref={trigger} type="button" className="gagi-scene__trigger" aria-label="Tanya Gagi" aria-expanded={open} aria-controls={`${id}-bubble`} onClick={toggleBubble}>
          <span aria-hidden="true"><Gagi paint={`${id}-enamel`} /><FieldMap /></span>
        </button>
      </div>
    </div>
    <div className="gagi-scene__guide">
      <p className="gagi-scene__caption">Klik Gagi untuk pintasan cepat.</p>
      <div
        ref={bubble}
        id={`${id}-bubble`}
        className="gagi-scene__bubble"
        hidden={!open && !closing}
        aria-hidden={!open || undefined}
      >
        <p>Mau cari kerja di mana?</p>
        <a href="#/lowongan">Cari lowongan</a>
        <a href="#/data-tenaga-kerja">Lihat data tenaga kerja</a>
      </div>
    </div>
  </div>;
}
