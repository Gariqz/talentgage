import { useEffect, useId, useRef, useState } from 'react';
import { SAMPLE_PROFILES } from './account/sampleProfiles';
import { extractCvWithAi, fetchSession } from './account/session';
import './cv-import.css';

export type CvFields = {
  skills?: string[];
  experience?: string;
  experienceYears?: number | null;
  education?: string;
  educationStatus?: string;
  institution?: string;
  major?: string;
  semesterOrGradYear?: string;
  gpa?: string;
  certifications?: string[];
  bio?: string;
  roles?: string[];
  cvText?: string;
};

type CvImportProps = {
  onApply: (fields: CvFields) => void;
  csrf?: string;
};

type ExtractedPreview = {
  skills: string[];
  experience: string;
  experienceYears: number | null;
  education: string;
  educationStatus: string;
  institution: string;
  major: string;
  semesterOrGradYear: string;
  gpa: string;
  certifications: string[];
  bio: string;
  roles: string[];
  summary: string;
};

const MAX_CV_CHARS = 10_000;

export default function CvImport({ onApply, csrf }: CvImportProps) {
  const id = useId();
  const excerpt = useRef<HTMLTextAreaElement>(null);
  const review = useRef<HTMLHeadingElement>(null);
  const current = useRef<AbortController | null>(null);
  const prePresetTextRef = useRef<string | null>(null);

  const [text, setText] = useState('');
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [preview, setPreview] = useState<ExtractedPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const charCount = [...text].length;
  const tooLong = charCount > MAX_CV_CHARS;

  useEffect(() => () => {
    const pending = current.current;
    current.current = null;
    pending?.abort();
  }, []);

  useEffect(() => {
    if (preview) review.current?.focus();
  }, [preview]);

  async function requestSuggestions() {
    if (!text.trim() || tooLong || current.current) return;

    const controller = new AbortController();
    current.current = controller;
    const deadline = window.setTimeout(() => controller.abort(), 20_000);

    setBusy(true);
    setNotice('');
    setError('');
    setPreview(null);

    try {
      let activeCsrf = csrf?.trim() ?? '';
      if (!activeCsrf) {
        const session = await fetchSession(controller.signal);
        if (current.current !== controller || controller.signal.aborted) return;
        activeCsrf = session.csrf;
      }

      const result = await extractCvWithAi(text.trim(), activeCsrf, controller.signal);
      if (current.current !== controller || controller.signal.aborted) return;

      const skills = result.profile.skills.length
        ? result.profile.skills
        : result.extractedSkills;

      const hasAnyData =
        skills.length > 0 ||
        Boolean(result.profile.experience) ||
        Boolean(result.profile.education) ||
        Boolean(result.profile.educationStatus) ||
        Boolean(result.profile.institution) ||
        Boolean(result.profile.major) ||
        result.profile.certifications.length > 0 ||
        Boolean(result.profile.bio) ||
        result.profile.roles.length > 0;

      if (!hasAnyData) {
        setError('Belum ditemukan data profil dari teks CV tersebut. Coba tempelkan bagian keahlian, pendidikan, atau pengalaman kerja.');
        return;
      }

      setPreview({
        skills,
        experience: result.profile.experience,
        experienceYears: result.profile.experienceYears,
        education: result.profile.education,
        educationStatus: result.profile.educationStatus,
        institution: result.profile.institution,
        major: result.profile.major,
        semesterOrGradYear: result.profile.semesterOrGradYear,
        gpa: result.profile.gpa,
        certifications: result.profile.certifications,
        bio: result.profile.bio,
        roles: result.profile.roles,
        summary: result.summary,
      });
    } catch (err) {
      if (current.current === controller && !controller.signal.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : 'Data CV belum dapat dibaca saat ini. Coba lagi atau isi formulir di bawah secara manual.',
        );
      }
    } finally {
      window.clearTimeout(deadline);
      if (current.current === controller) {
        current.current = null;
        setBusy(false);
      }
    }
  }

  function clear(message = '') {
    const pending = current.current;
    current.current = null;
    pending?.abort();
    prePresetTextRef.current = null;
    setBusy(false);
    setText('');
    setActivePresetId(null);
    setPreview(null);
    setError('');
    setNotice(message);
    excerpt.current?.focus();
  }

  function apply() {
    if (!preview) return;
    onApply({
      ...(preview.skills.length ? { skills: preview.skills } : {}),
      ...(preview.experience ? { experience: preview.experience } : {}),
      ...(preview.experienceYears !== null ? { experienceYears: preview.experienceYears } : {}),
      ...(preview.education ? { education: preview.education } : {}),
      ...(preview.educationStatus ? { educationStatus: preview.educationStatus } : {}),
      ...(preview.institution ? { institution: preview.institution } : {}),
      ...(preview.major ? { major: preview.major } : {}),
      ...(preview.semesterOrGradYear ? { semesterOrGradYear: preview.semesterOrGradYear } : {}),
      ...(preview.gpa ? { gpa: preview.gpa } : {}),
      ...(preview.certifications.length ? { certifications: preview.certifications } : {}),
      ...(preview.bio ? { bio: preview.bio } : {}),
      ...(preview.roles.length ? { roles: preview.roles } : {}),
      ...(text.trim() ? { cvText: text.trim() } : {}),
    });
    clear('Data dan teks CV dimasukkan ke formulir. Periksa kembali sebelum menyimpan.');
  }

  function cancelSampleCv() {
    const restored = prePresetTextRef.current ?? '';
    prePresetTextRef.current = null;
    setText(restored);
    setPreview(null);
    setError('');
    setActivePresetId(null);
    setNotice('Contoh CV dibatalkan.');
    excerpt.current?.focus();
  }

  function applySampleCv(presetId: string, sampleCvText: string, label: string) {
    if (activePresetId === presetId) {
      cancelSampleCv();
      return;
    }
    if (activePresetId === null) {
      prePresetTextRef.current = text;
    }
    setText(sampleCvText);
    setPreview(null);
    setError('');
    setActivePresetId(presetId);
    setNotice(`Contoh CV "${label}" dimuat. Klik Ambil data dari CV untuk mengekstrak.`);
    excerpt.current?.focus();
  }

  return (
    <details
      className="tg-cv"
      onToggle={event => {
        if (!event.currentTarget.open) clear();
      }}
    >
      <summary>Isi otomatis dari CV (opsional)</summary>
      <div className="tg-cv-content">
        <p id={`${id}-privacy`}>
          Tempelkan teks CV lengkapmu (pengalaman kerja, pendidikan, keahlian, dan sertifikasi) untuk mengisi profil secara otomatis.
        </p>
        <div className="tg-preset-bar" role="group" aria-label="Isi Contoh CV">
          <span className="tg-preset-label">Isi Contoh CV:</span>
          {SAMPLE_PROFILES.map(preset => (
            <button
              key={preset.id}
              type="button"
              className={`tg-preset-btn${activePresetId === preset.id ? ' is-active' : ''}`}
              aria-pressed={activePresetId === preset.id}
              disabled={busy}
              onClick={() => applySampleCv(preset.id, preset.profile.cvText, preset.label)}
            >
              {preset.label}
            </button>
          ))}
          {activePresetId !== null && (
            <button
              type="button"
              className="tg-preset-cancel"
              disabled={busy}
              onClick={cancelSampleCv}
            >
              Batalkan contoh
            </button>
          )}
          {text && (
            <button
              type="button"
              className="tg-preset-clear"
              disabled={busy}
              onClick={() => clear('Teks dan hasil ekstraksi CV dibuang.')}
            >
              Bersihkan
            </button>
          )}
        </div>
        <label htmlFor={`${id}-excerpt`}>Teks CV</label>
        <textarea
          ref={excerpt}
          id={`${id}-excerpt`}
          value={text}
          readOnly={busy}
          rows={5}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${id}-privacy ${id}-limit`}
          aria-invalid={tooLong || undefined}
          onChange={event => {
            setText(event.target.value);
            setPreview(null);
            setError('');
            setNotice('');
          }}
        />
        <p id={`${id}-limit`} className="tg-cv-limit" data-over={tooLong || undefined}>
          {tooLong
            ? 'Teks terlalu panjang. Ringkas sebelum mengirim.'
            : `${charCount.toLocaleString('id-ID')} / ${MAX_CV_CHARS.toLocaleString('id-ID')} karakter`}
        </p>
        <div className="tg-cv-actions">
          <button
            type="button"
            disabled={busy || tooLong || !text.trim() || !!preview}
            onClick={() => void requestSuggestions()}
          >
            Ambil data dari CV
          </button>
          <button
            type="button"
            disabled={!text && !busy}
            onClick={() => clear('Teks dan hasil ekstraksi CV dibuang.')}
          >
            Bersihkan
          </button>
        </div>
        <p role="status">{busy ? 'Membaca dan mengekstrak data CV…' : notice}</p>
        {error && <p role="alert">{error}</p>}
        {preview && (
          <div className="tg-cv-review">
            <h3 ref={review} tabIndex={-1}>Hasil ekstraksi CV</h3>
            <p>{preview.summary || 'Periksa hasil ekstraksi lalu klik Masukkan ke profil.'}</p>
            <dl>
              {preview.education && (
                <>
                  <dt>Jenjang pendidikan</dt>
                  <dd>{preview.education}</dd>
                </>
              )}
              {preview.educationStatus && (
                <>
                  <dt>Status pendidikan</dt>
                  <dd>{preview.educationStatus}</dd>
                </>
              )}
              {preview.institution && (
                <>
                  <dt>Kampus / Sekolah</dt>
                  <dd>{preview.institution}</dd>
                </>
              )}
              {preview.major && (
                <>
                  <dt>Jurusan / Program Studi</dt>
                  <dd>{preview.major}</dd>
                </>
              )}
              {preview.experience && (
                <>
                  <dt>Pengalaman kerja</dt>
                  <dd>{preview.experience}</dd>
                </>
              )}
              {preview.skills.length > 0 && (
                <>
                  <dt>Keahlian</dt>
                  <dd>{preview.skills.join(', ')}</dd>
                </>
              )}
              {preview.certifications.length > 0 && (
                <>
                  <dt>Sertifikasi</dt>
                  <dd>{preview.certifications.join(', ')}</dd>
                </>
              )}
            </dl>
            <button type="button" onClick={apply}>
              Masukkan ke profil
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
