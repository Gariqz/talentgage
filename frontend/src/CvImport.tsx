import { useEffect, useId, useRef, useState } from 'react';
import './cv-import.css';

type CvFields = { skills?: string[]; experience?: string; education?: string };
const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text).length;
const maxTextBytes = 3200;
const maxBodyBytes = 4096;
const experienceOptions = ['', 'Tanpa pengalaman', 'Kurang dari 1 tahun', '1–3 tahun', '3–5 tahun', 'Lebih dari 5 tahun'];
const educationOptions = ['', 'SD', 'SMP', 'SMA/SMK', 'D1/D2', 'D3', 'D4/S1', 'S2', 'S3'];
const profileField = (value: unknown): value is string => typeof value === 'string' &&
  value.length <= 128 && Array.from(value).length <= 64 && !/[<>\p{Cc}]/u.test(value);

function readSuggestions(value: unknown): Required<CvFields> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { skills, experience, education } = value as Record<string, unknown>;
  if (Object.keys(value).length !== 3 || !Array.isArray(skills) || skills.length > 20 ||
      !skills.every(skill => profileField(skill) && skill.trim()) ||
      typeof experience !== 'string' || !experienceOptions.includes(experience) ||
      typeof education !== 'string' || !educationOptions.includes(education) ||
      (!skills.length && !experience.trim() && !education.trim())) return null;
  return { skills, experience, education };
}

function requestError(status: number) {
  switch (status) {
    case 400: case 413: return 'Kutipan tidak valid atau terlalu panjang. Periksa teks lalu coba lagi.';
    case 401: return 'Sesi berakhir. Masuk kembali untuk menggunakan impor CV.';
    case 403: return 'Impor CV memerlukan akun terverifikasi dan sesi aktif. Periksa akun atau isi profil secara manual.';
    case 422: return 'Tidak ada saran yang dapat dipakai. Coba kutipan lain atau isi profil secara manual.';
    case 429: return 'Terlalu banyak percobaan. Coba lagi nanti atau isi profil secara manual.';
    case 503: return 'Impor CV belum diaktifkan. Isi profil secara manual.';
    default: return 'Saran CV tidak dapat diambil. Coba lagi nanti atau isi profil secara manual.';
  }
}

export default function CvImport({ onApply }: { onApply: (fields: CvFields) => void }) {
  const id = useId();
  const excerpt = useRef<HTMLTextAreaElement>(null);
  const review = useRef<HTMLHeadingElement>(null);
  const current = useRef<AbortController | null>(null);
  const [text, setText] = useState('');
  const [suggestions, setSuggestions] = useState<Required<CvFields> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const textBytes = bytes(text);
  const body = JSON.stringify({ text });
  const tooLong = textBytes > maxTextBytes || bytes(body) > maxBodyBytes;

  useEffect(() => () => {
    const pending = current.current;
    current.current = null;
    pending?.abort();
  }, []);
  useEffect(() => { if (suggestions) review.current?.focus(); }, [suggestions]);

  async function requestSuggestions() {
    if (!text.trim() || tooLong || current.current) return;
    const controller = new AbortController();
    current.current = controller;
    const deadline = window.setTimeout(() => controller.abort(), 15000);
    const options = { mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: controller.signal } as const;
    setBusy(true);
    setNotice('');
    setError('');
    setSuggestions(null);
    try {
      const session = await fetch('/account/session', options);
      if (current.current !== controller || controller.signal.aborted) return;
      if (!session.ok) { setError(requestError(session.status)); return; }
      const data = await session.json();
      if (current.current !== controller || controller.signal.aborted) return;
      if (!data?.user || typeof data.csrf !== 'string' || !/^[a-f0-9]{64}$/.test(data.csrf)) {
        setError(requestError(401)); return;
      }
      if (data.user.verified !== true) { setError(requestError(403)); return; }
      const response = await fetch('/account/cv', {
        ...options, method: 'POST', headers: {
          'Content-Type': 'application/json', 'X-TalentGage-Request': '1', 'X-TalentGage-CSRF': data.csrf,
        }, body,
      });
      const result = response.ok && readSuggestions(await response.json());
      if (current.current === controller) {
        if (result && !controller.signal.aborted) setSuggestions(result);
        else setError(requestError(response.ok ? 502 : response.status));
      }
    } catch {
      if (current.current === controller) setError(requestError(502));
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
    setBusy(false);
    setText('');
    setSuggestions(null);
    setError('');
    setNotice(message);
    excerpt.current?.focus();
  }

  function apply() {
    if (!suggestions) return;
    const { skills, experience, education } = suggestions;
    onApply({ ...(skills.length && { skills }), ...(experience && { experience }), ...(education && { education }) });
    clear('Saran ditambahkan ke isian profil. Periksa sebelum menyimpan.');
  }

  return (
    <details className="tg-cv" onToggle={event => { if (!event.currentTarget.open) clear(); }}>
      <summary>Impor dari CV (opsional)</summary>
      <div className="tg-cv-content">
        <p id={`${id}-privacy`}>Unggah PDF belum didukung. Salin bagian keterampilan, pengalaman, atau pendidikan ke kotak ini. Hapus nama, kontak, alamat, dan data sensitif sebelum mengirim. Anda juga bisa langsung mengisi profil secara manual.</p>
        <label htmlFor={`${id}-excerpt`}>Kutipan CV yang akan dikirim</label>
        <textarea ref={excerpt} id={`${id}-excerpt`} value={text} readOnly={busy} rows={5} autoComplete="off" spellCheck={false}
          aria-describedby={`${id}-privacy ${id}-limit ${id}-consent`} aria-invalid={tooLong || undefined}
          onChange={event => { setText(event.target.value); setSuggestions(null); setError(''); setNotice(''); }} />
        <p id={`${id}-limit`} className="tg-cv-limit" data-over={tooLong || undefined}>
          {tooLong ? 'Kutipan terlalu panjang. Kurangi teks sebelum mengirim.' : `${textBytes.toLocaleString('id-ID')} dari 3.200 byte UTF-8`}
        </p>
        <p id={`${id}-consent`}>Tombol “Kirim kutipan dan buat saran” mengirim teks di atas ke OpenAI untuk diproses. TalentGage tidak menyimpan kutipan ini. Saran tidak mengubah profil sebelum Anda menyetujuinya.</p>
        <div className="tg-cv-actions">
          <button type="button" disabled={busy || tooLong || !text.trim() || !!suggestions} onClick={requestSuggestions}>Kirim kutipan dan buat saran</button>
          <button type="button" disabled={!text && !busy} onClick={() => clear('Kutipan dan saran dibuang.')}>Buang kutipan</button>
        </div>
        <p role="status">{busy ? 'Mengambil saran CV…' : notice}</p>
        {error && <p role="alert">{error}</p>}
        {suggestions && (
          <div className="tg-cv-review">
            <h3 ref={review} tabIndex={-1}>Periksa saran CV</h3>
            <p>Periksa apakah saran ini benar. Anda masih bisa mengubah isian profil sebelum menyimpannya.</p>
            <dl>
              {suggestions.skills.length > 0 && <><dt>Keterampilan</dt><dd>{suggestions.skills.join(', ')}</dd></>}
              {suggestions.experience && <><dt>Pengalaman</dt><dd>{suggestions.experience}</dd></>}
              {suggestions.education && <><dt>Pendidikan</dt><dd>{suggestions.education}</dd></>}
            </dl>
            <button type="button" onClick={apply}>Gunakan saran di profil</button>
          </div>
        )}
      </div>
    </details>
  );
}

