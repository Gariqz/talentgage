import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useScrollRevealSections, useStaggerReveal } from './motion/useMotion';
import './team.css';

export type TeamPageProps = {
  navigate?: (url: string) => void;
};

type AiModelId =
  | 'antigravity'
  | 'claude'
  | 'openai'
  | 'openrouter'
  | 'gemini'
  | 'deepseek';

type AiModelMeta = {
  id: AiModelId;
  title: string;
  alt: string;
  src: string;
};

type DeveloperProfile = {
  id: string;
  name: string;
  role: string;
  photo: string;
  models: readonly AiModelId[];
};

const AI_MODELS: Record<AiModelId, AiModelMeta> = {
  antigravity: {
    id: 'antigravity',
    title: 'Antigravity',
    alt: 'Antigravity',
    src: '/icons/ai/antigravity.svg',
  },
  claude: {
    id: 'claude',
    title: 'Claude',
    alt: 'Claude',
    src: '/icons/ai/claude.svg',
  },
  openai: {
    id: 'openai',
    title: 'ChatGPT / OpenAI',
    alt: 'ChatGPT / OpenAI',
    src: '/icons/ai/openai.svg',
  },
  openrouter: {
    id: 'openrouter',
    title: 'OpenRouter',
    alt: 'OpenRouter',
    src: '/icons/ai/openrouter.svg',
  },
  gemini: {
    id: 'gemini',
    title: 'Gemini',
    alt: 'Gemini',
    src: '/icons/ai/gemini.svg',
  },
  deepseek: {
    id: 'deepseek',
    title: 'DeepSeek',
    alt: 'DeepSeek',
    src: '/icons/ai/deepseek.svg',
  },
};

const DEVELOPERS: readonly DeveloperProfile[] = [
  {
    id: 'juan-rezel',
    name: 'Juan Rezel Oktara Ramadan',
    role: 'UI/UX & Front End Engineer',
    photo: '/team/juan-rezel.jpg',
    models: ['claude', 'gemini', 'antigravity'],
  },
  {
    id: 'ghassan-ariq',
    name: 'Ghassan Ariq Muzakki',
    role: 'Back End Engineer & Business Analyst',
    photo: '/team/ghassan-ariq.jpg',
    models: ['antigravity', 'claude', 'openai', 'openrouter'],
  },
  {
    id: 'mursyid-daniswara',
    name: 'Mursyid Daniswara',
    role: 'Software Analyst & QA Specialist',
    photo: '/team/mursyid-daniswara.jpg',
    models: ['openai', 'deepseek', 'gemini'],
  },
];

const LECTURER = {
  eyebrow: 'Dosen Pengampu',
  name: 'Dr. Muh. Asriadi AM, S.Pd., M.Pd.',
  photo: '/team/dr-muh-asriadi.jpg',
} as const;

const MOTE_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export function TeamPage(_props: TeamPageProps) {
  const rootRef = useRef<HTMLElement>(null);
  const lecturerStageRef = useRef<HTMLElement>(null);
  const pointerRafRef = useRef<number | null>(null);
  const interactiveEnabledRef = useRef(false);

  useStaggerReveal(rootRef, '.tg-dev-card', 'team-developers');
  useScrollRevealSections(rootRef, '.tg-team-reveal', 'team-lecturer');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      interactiveEnabledRef.current = false;
      return;
    }

    const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    const syncCapability = () => {
      interactiveEnabledRef.current =
        finePointerQuery.matches && !reducedMotionQuery.matches;

      const stage = lecturerStageRef.current;
      if (stage && !interactiveEnabledRef.current) {
        stage.removeAttribute('data-pointer-active');
        stage.style.setProperty('--mx', '50%');
        stage.style.setProperty('--my', '50%');
        stage.style.setProperty('--tilt-x', '0deg');
        stage.style.setProperty('--tilt-y', '0deg');
      }
    };

    syncCapability();
    finePointerQuery.addEventListener('change', syncCapability);
    reducedMotionQuery.addEventListener('change', syncCapability);

    return () => {
      finePointerQuery.removeEventListener('change', syncCapability);
      reducedMotionQuery.removeEventListener('change', syncCapability);
      if (pointerRafRef.current !== null) {
        window.cancelAnimationFrame(pointerRafRef.current);
        pointerRafRef.current = null;
      }
    };
  }, []);

  const handleStagePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!interactiveEnabledRef.current || event.pointerType !== 'mouse') {
        return;
      }
      const stage = lecturerStageRef.current;
      if (!stage) return;

      const clientX = event.clientX;
      const clientY = event.clientY;

      if (pointerRafRef.current !== null) {
        window.cancelAnimationFrame(pointerRafRef.current);
      }

      pointerRafRef.current = window.requestAnimationFrame(() => {
        pointerRafRef.current = null;
        const rect = stage.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const normX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const normY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
        const tiltY = (normX - 0.5) * 7.2;
        const tiltX = (0.5 - normY) * 5.6;

        stage.setAttribute('data-pointer-active', 'true');
        stage.style.setProperty('--mx', `${(normX * 100).toFixed(2)}%`);
        stage.style.setProperty('--my', `${(normY * 100).toFixed(2)}%`);
        stage.style.setProperty('--tilt-x', `${tiltX.toFixed(2)}deg`);
        stage.style.setProperty('--tilt-y', `${tiltY.toFixed(2)}deg`);
      });
    },
    [],
  );

  const handleStagePointerLeave = useCallback(() => {
    if (pointerRafRef.current !== null) {
      window.cancelAnimationFrame(pointerRafRef.current);
      pointerRafRef.current = null;
    }
    const stage = lecturerStageRef.current;
    if (!stage) return;

    stage.removeAttribute('data-pointer-active');
    stage.style.setProperty('--mx', '50%');
    stage.style.setProperty('--my', '50%');
    stage.style.setProperty('--tilt-x', '0deg');
    stage.style.setProperty('--tilt-y', '0deg');
  }, []);

  return (
    <main id="main-content" className="tg-team-page" lang="id" ref={rootRef}>
      <section className="tg-team-section" aria-labelledby="tg-team-heading">
        <header className="tg-team-header">
          <h1 id="tg-team-heading" tabIndex={-1}>
            Tim Pengembang
          </h1>
        </header>

        <ul className="tg-team-grid">
          {DEVELOPERS.map(member => (
            <li key={member.id} className="tg-dev-card">
              <div className="tg-dev-depth-back" aria-hidden="true">
                <div className="tg-dev-backdrop-glow" />
                {member.models.slice(0, 2).map((modelId, index) => {
                  const model = AI_MODELS[modelId];
                  return (
                    <span
                      key={`${member.id}-back-${model.id}`}
                      className={`tg-dev-back-emblem tg-dev-back-emblem--pos-${index}`}
                    >
                      <img
                        src={model.src}
                        alt=""
                        loading="eager"
                        decoding="async"
                      />
                    </span>
                  );
                })}
              </div>

              <div className="tg-dev-card-shell">
                <figure className="tg-dev-portrait-frame">
                  <img
                    src={member.photo}
                    alt={member.name}
                    loading="eager"
                    decoding="async"
                    className="tg-dev-portrait-img"
                  />
                </figure>

                <div className="tg-dev-identity">
                  <h2 className="tg-dev-name">{member.name}</h2>
                  <p className="tg-dev-role">{member.role}</p>
                </div>
              </div>

              <div className="tg-dev-float-layer" aria-label={`Model AI yang digunakan ${member.name}`}>
                {member.models.map((modelId, index) => {
                  const model = AI_MODELS[modelId];
                  return (
                    <span
                      key={`${member.id}-float-${model.id}`}
                      className={`tg-dev-float-badge tg-dev-float-badge--slot-${index}`}
                      title={model.title}
                      data-tooltip={model.title}
                      aria-label={model.title}
                    >
                      <img
                        src={model.src}
                        alt={model.alt}
                        loading="eager"
                        decoding="async"
                        width={24}
                        height={24}
                      />
                    </span>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section
        className="tg-lecturer-section tg-team-reveal"
        aria-labelledby="tg-lecturer-heading"
      >
        <div className="tg-lecturer-aura">
          <article
            ref={lecturerStageRef}
            className="tg-lecturer-stage"
            onPointerMove={handleStagePointerMove}
            onPointerLeave={handleStagePointerLeave}
          >
            <div className="tg-lecturer-cursor-glow" aria-hidden="true" />
            <div className="tg-lecturer-sweep" aria-hidden="true" />
            <div className="tg-lecturer-filigree" aria-hidden="true">
              <span className="tg-lecturer-crest tg-lecturer-crest--top" />
              <span className="tg-lecturer-crest tg-lecturer-crest--bottom" />
            </div>

            <div className="tg-lecturer-motes" aria-hidden="true">
              {MOTE_INDICES.map(index => (
                <span
                  key={index}
                  className={`tg-lecturer-mote tg-lecturer-mote--${index}`}
                />
              ))}
            </div>

            <div className="tg-lecturer-content">
              <p className="tg-lecturer-eyebrow">{LECTURER.eyebrow}</p>

              <div className="tg-lecturer-portrait-stage">
                <div className="tg-lecturer-corona" aria-hidden="true">
                  <span className="tg-lecturer-halo tg-lecturer-halo--outer" />
                  <span className="tg-lecturer-halo tg-lecturer-halo--inner" />
                  <span className="tg-lecturer-rays" />
                </div>

                <div className="tg-lecturer-portrait-wrap">
                  <div className="tg-lecturer-ring-outer" aria-hidden="true" />
                  <div className="tg-lecturer-ring-inner" aria-hidden="true" />
                  <div className="tg-lecturer-bezel">
                    <figure className="tg-lecturer-portrait-frame">
                      <img
                        src={LECTURER.photo}
                        alt={LECTURER.name}
                        loading="eager"
                        decoding="async"
                        className="tg-lecturer-portrait-img"
                      />
                    </figure>
                  </div>
                </div>
              </div>

              <div className="tg-lecturer-rule" aria-hidden="true">
                <span className="tg-lecturer-rule-gem" />
              </div>

              <h2 id="tg-lecturer-heading" className="tg-lecturer-name">
                {LECTURER.name}
              </h2>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}

export default TeamPage;
