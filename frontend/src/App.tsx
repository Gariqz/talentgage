import { useEffect, useRef, useState, type ReactNode } from 'react';
import { analyze, initialSelection, type Analysis, type DataTable, type Selection, type Statistic, type Step } from './api';

const options = {
  indicator: [['pencari_kerja', 'Pencari kerja terdaftar'], ['lowongan', 'Lowongan terdaftar'], ['penempatan', 'Penempatan tenaga kerja']],
  sex: [['Total', 'Jumlah (L + P)'], ['L', 'Laki-laki'], ['P', 'Perempuan']],
  scope: [['Semua', 'Semua wilayah'], ['Kabupaten', 'Kabupaten'], ['Kota', 'Kota']],
  denominator: [['n-1', 'n − 1 (konvensi sd R)'], ['n', 'n (populasi wilayah terpilih)']],
} as const;
const statistics: [Statistic, string][] = [['mean', 'Mean · rata-rata'], ['median', 'Median'], ['sd', 'Simpangan baku']];
const stepLabels = ['Konteks data', 'Nilai yang dipakai', 'Rumus & aturan', 'Masukkan nilai', 'Hasil & makna'];
const selectionKeys = ['dataset_id', 'indicator', 'sex', 'scope', 'statistic', 'denominator'] as const;
const contextText = (data: Analysis) => `${data.context.indicator_label} · ${data.context.sex_label} · ${data.context.scope_label} · ${data.context.year}`;
const formula = (data: Analysis) => data.context.statistic === 'mean' ? 'Rata-rata = Σxᵢ / n'
  : data.context.statistic === 'median' ? 'Median = nilai tengah setelah diurutkan'
  : `SD = √[Σ(xᵢ − x̄)² / ${data.context.denominator === 'n-1' ? '(n − 1)' : 'n'}]`;

function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return <><details className="screen-only"><summary>{label}</summary><div className="disclosure-body">{children}</div></details>
    <div className="print-only"><h4>{label}</h4>{children}</div></>;
}

function Table({ table }: { table: DataTable }) {
  return <div className="table-scroll" role="region" aria-label={table.caption} tabIndex={0}>
    <table><caption>{table.caption}</caption><thead><tr>{table.columns.map(column =>
      <th key={column.key} scope="col" className={column.numeric ? 'numeric' : ''}>{column.label}</th>)}</tr></thead>
      <tbody>{table.rows.map((row, index) => <tr key={index}>{table.columns.map((column, columnIndex) => {
        const value = row[column.key];
        const text = value === null ? 'Tidak tersedia' : typeof value === 'boolean' ? (value ? 'Ya' : 'Tidak') : String(value);
        return columnIndex === 0 ? <th scope="row" key={column.key} className={column.numeric ? 'numeric' : ''}>{text}</th>
          : <td key={column.key} className={column.numeric ? 'numeric' : ''}>{text}</td>;
      })}</tr>)}</tbody></table>
  </div>;
}

function Values({ data, excerpt = false, matches = false }: { data: Analysis; excerpt?: boolean; matches?: boolean }) {
  return <Table table={{ caption: excerpt ? 'Tiga nilai pertama dalam urutan sumber' : matches ? `Wilayah dengan nilai di atas ${data.overview.cutoff}` : `Nilai sumber · ${contextText(data)}`,
    columns: [{ key: 'region', label: 'Wilayah', numeric: false }, { key: 'display', label: 'Nilai', numeric: true },
      ...(!excerpt && !matches ? [{ key: 'above', label: `Di atas ${data.overview.cutoff}`, numeric: false }] : [])],
    rows: excerpt ? data.values.slice(0, 3) : matches ? data.values.filter(row => row.above) : data.values }} />;
}

function Overview({ data, current }: { data: Analysis; current: boolean }) {
  const { cutoff, matching, total, groups } = data.overview;
  return <>
    {!current && <p className="old-context"><strong>Hasil sebelumnya.</strong> Pilihan terbaru belum dihitung.</p>}
    <div className="overview-lead"><div>
      <h1>Berapa wilayah yang nilainya di atas {cutoff}?</h1>
      <p className="question-context">{data.context.indicator_label} · {data.context.sex_label}<br />{data.context.scope_label} · Jawa Barat · {data.context.year}<br />BPS · Tabel 3.2.17</p>
    </div><p className="overview-answer"><strong>{matching} dari {total}</strong> {data.context.scope === 'Semua' ? 'kabupaten/kota' : data.context.scope.toLowerCase()}</p></div>
    <p>Data per wilayah, bukan jawaban responden atau hitungan orang unik. Batas {cutoff} dipakai untuk membandingkan, bukan untuk menilai daerah.</p>
    {data.audit.delta !== null && data.audit.delta !== 0 && <p className="overview-note"><strong>Catatan sumber:</strong> {data.audit.active}</p>}
    <div className="overview-actions"><details>
      <summary>Lihat cara hitung</summary>
      <div className="disclosure-body"><ol>
        <li>Ambil {total} baris sesuai pilihan. Baris total provinsi tidak ikut dihitung.</li>
        <li>Tandai nilai yang <strong>lebih dari {cutoff}</strong>. Nilai tepat {cutoff} tidak ikut.</li>
        <li>{groups.map(group => `${group.matching} ${group.label.toLowerCase()}`).join(' + ')}{groups.length > 1 ? ` = ${matching} wilayah` : ''}. Jadi {matching} dari {total} wilayah.</li>
      </ol>{matching === '0' ? <p>Tidak ada wilayah yang melewati ambang.</p> : <Values data={data} matches />}
      <p className="overview-source">{data.provenance.source} {data.provenance.pages}.</p></div>
    </details><a href="#source-values">Lihat data sumber</a></div>
  </>;
}

function RegionLessons({ data }: { data: Analysis }) {
  const [widthIndex, setWidthIndex] = useState(1);
  const [answer, setAnswer] = useState('');
  const [simulationIndex, setSimulationIndex] = useState(0);
  const simulation = data.simulations[simulationIndex];
  const distribution = data.distributions[widthIndex];
  const mean = data.summary.find(item => item.key === 'mean')?.display;
  const quartile = (key: 'q1' | 'q3' | 'iqr') => data.summary.find(item => item.key === key)?.display;
  const { cutoff, matching, total, percent, groups } = data.overview;
  return <div className="region-lessons screen-only">
    {data.audit.comparable && data.audit.delta !== 0 && <details><summary>Kenapa dua totalnya berbeda?</summary><div className="disclosure-body">
      <p>Hitung jumlah dari tabel wilayah. Bandingkan dengan total provinsi yang dicetak di bawah tabel BPS. Apakah keduanya boleh ditukar?</p>
      <details><summary>Lihat pembahasan</summary><div className="disclosure-body"><p>{data.audit.active} Total provinsi bukan wilayah tambahan. Jangan menambahkan baris itu atau mengubah angka supaya cocok.</p></div></details>
    </div></details>}
    <details><summary>Bandingkan kelompok nilai</summary><div className="disclosure-body">
      <p>Gabungkan wilayah dengan nilai berdekatan. Banyak wilayah di tiap kelompok disebut frekuensi.</p>
      <label className="lesson-field">Lebar kelas<select value={widthIndex} onChange={event => setWidthIndex(Number(event.target.value))}>
        {data.distributions.map((item, index) => <option key={item.width} value={index}>{item.width}</option>)}
      </select></label>
      <figure className="histogram" aria-label="Histogram; angka tiap kelas tersedia di tabel"><svg viewBox={`0 0 ${distribution.histogram.width} 28`} aria-hidden="true" preserveAspectRatio="none">
        <path className="histogram-bars" d={distribution.histogram.bars} />
        <path d={`M0 27h${distribution.histogram.width}`} />
      </svg><figcaption>Kelas dari nilai terkecil ke terbesar. Tinggi batang menunjukkan jumlah wilayah; angka tiap kelas ada di tabel.</figcaption></figure>
      <Table table={distribution.table} />
      <p>Perkiraan rata-rata dari titik tengah setiap kelas: <strong>{distribution.grouped_mean}</strong>. Rata-rata dari nilai asli: <strong>{mean}</strong>.</p>
      <details><summary>Lihat cara hitung</summary><div className="disclosure-body"><p>Kalikan titik tengah setiap kelas dengan jumlah wilayah dalam kelas itu. Jumlahkan hasilnya, lalu bagi dengan {total}. Pengelompokan mengganti semua nilai asli dalam kelas dengan satu nilai perkiraan.</p></div></details>
    </div></details>
    <details><summary>Seberapa lebar sebaran nilai tengah?</summary><div className="disclosure-body">
      <p>Urutkan nilai wilayah. Bagian tengah sebaran dibatasi oleh dua angka yang disebut kuartil bawah dan kuartil atas.</p>
      <details><summary>Lihat cara hitung</summary><div className="disclosure-body">
        <p>Kuartil bawah: <strong>{quartile('q1')}</strong>. Kuartil atas: <strong>{quartile('q3')}</strong>. Kurangkan keduanya; lebar bagian tengah (IQR) = <strong>{quartile('iqr')}</strong>.</p>
        <p>R memakai kuartil tipe 7: dari nilai yang sudah diurutkan, cari posisi 1 + (n − 1) × p. Jika posisi di antara dua nilai, ambil angka di antara keduanya sesuai jarak posisinya. Untuk kuartil bawah p = 0,25; untuk kuartil atas p = 0,75.</p>
      </div></details>
    </div></details>
    <details><summary>Undi wilayah: penyebut mana yang benar?</summary><div className="disclosure-body">
      <p>Bayangkan satu wilayah diundi dari daftar ini. Semua wilayah punya peluang yang sama untuk terpilih.</p>
      <label className="lesson-field">Untuk peluang nilai di atas {cutoff}, apa pembaginya?<select value={answer} onChange={event => setAnswer(event.target.value)}>
        <option value="">Pilih jawaban</option><option value="above">Jumlah wilayah di atas {cutoff}</option><option value="all">Jumlah semua wilayah di daftar</option>
      </select></label>
      <p role="status">{answer === 'all' ? `Tepat. Dari ${total} wilayah yang bisa terpilih, ${matching} melewati ambang.` : answer === 'above' ? 'Belum tepat. Wilayah di bawah atau tepat di ambang juga bisa terpilih.' : ''}</p>
      <details><summary>Lihat cara hitung</summary><div className="disclosure-body">
        <p>Nilai di atas {cutoff}: <strong>{matching} dari {total} ({percent})</strong>.</p>
        <Table table={{ caption: 'Bandingkan syarat undian', columns: [
          { key: 'label', label: 'Jenis wilayah', numeric: false }, { key: 'fraction', label: 'Melewati ambang dalam jenis ini', numeric: false },
          { key: 'reversed', label: 'Jenis ini di antara yang melewati ambang', numeric: false }], rows: groups }} />
        <p>Kolom tengah membagi dengan jumlah wilayah dari jenis itu. Kolom kanan membagi dengan jumlah semua wilayah yang melewati ambang. Inilah peluang bersyarat: penyebut berubah sesuai informasi yang sudah diketahui.</p>
      </div></details>
    </div></details>
    <details><summary>Undi tiga kali: wilayah dikembalikan atau tidak?</summary><div className="disclosure-body">
      <p>Tebak dulu: mana yang lebih mungkin menghasilkan tiga nilai di atas {cutoff}? Bandingkan jawabannya. Ini undian dari daftar wilayah, bukan peluang mendapat kerja.</p>
      <details><summary>Lihat cara hitung</summary><div className="disclosure-body">
        <p>Jika dikembalikan, tiap undian mulai dari daftar yang sama (binomial). Jika tidak, jumlah wilayah yang tersisa berubah (hipergeometrik).</p>
        <p><strong>Dikembalikan:</strong> {data.three_draws.replacement}<br /><strong>Tidak dikembalikan:</strong> {data.three_draws.no_replacement}</p>
        <Table table={data.draws} />
      </div></details>
      <label className="lesson-field">Ulangi percobaan tiga undian<select value={simulationIndex} onChange={event => setSimulationIndex(Number(event.target.value))}>
        {data.simulations.map((item, index) => <option key={item.repeats} value={index}>{item.repeats} percobaan</option>)}
      </select></label>
      <p role="status">Tiga wilayah melewati ambang dalam <strong>{simulation.replacement}</strong> percobaan dengan pengembalian dan <strong>{simulation.no_replacement}</strong> tanpa pengembalian.</p>
      <p>Ini simulasi dengan urutan acak tetap, bukan data baru. Bandingkan bagian yang berhasil dengan peluang teoretis di atas; keduanya tidak harus sama.</p>
    </div></details>
    <details><summary>Tulis kesimpulan yang bisa dibuktikan</summary><div className="disclosure-body">
      <p>Tulis satu kalimat tentang hasil pilihanmu. Sebutkan nilai, jumlah wilayah yang dibandingkan, lalu satu hal yang tidak boleh disimpulkan.</p>
      <label className="lesson-field">Kesimpulanmu (tidak disimpan)<textarea rows={3} /></label>
      <details><summary>Cek dengan contoh jawaban</summary><div className="disclosure-body">
        <p>Di daftar terpilih, {matching} dari {total} kabupaten/kota mencatat nilai {data.context.indicator_label.toLowerCase()} di atas {cutoff}. Angka ini tidak menunjukkan peluang individu mendapat kerja.</p>
        <p>Cek jawabanmu: unitnya wilayah, penyebutnya sesuai pilihan, dan klaimnya tidak berubah menjadi pernyataan tentang individu.</p>
      </div></details>
    </div></details>
  </div>;
}

function WorkedStep({ step, full = false }: { step: Step; full?: boolean }) {
  const content = <><p className="step-text">{step.text}</p>{step.table && <Table table={step.table} />}</>;
  return <article className="worked-step"><h3><span className="step-number">{step.id}</span>{stepLabels[step.id - 1]}</h3>
    {step.id === 4 && !full ? <Disclosure label="Buka substitusi dan seluruh suku perhitungan">{content}</Disclosure>
      : <><p className="step-text">{step.text}</p>{step.table && (full ? <Table table={step.table} />
        : <Disclosure label="Lihat semua observasi dan alasan pemakaian"><Table table={step.table} /></Disclosure>)}</>}
  </article>;
}

export default function App() {
  const [selection, setSelection] = useState<Selection>(initialSelection);
  const [data, setData] = useState<Analysis | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(1);
  const [showAll, setShowAll] = useState(false);
  const sequence = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const explanation = useRef<HTMLHeadingElement>(null);
  const matches = !!data && selectionKeys.every(key => data.context[key] === selection[key]);
  const current = matches && !pending && !error;

  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    const id = ++sequence.current;
    const requestId = `ui-${Date.now()}-${id}`;
    setPending(true);
    setError('');
    analyze(selection, requestId, abort.signal).then(result => {
      if (abort.signal.aborted || sequence.current !== id) return;
      if (!selectionKeys.every(key => result.context[key] === selection[key])) throw new Error('Konteks respons tidak cocok. Hasil sebelumnya tidak diganti; coba lagi.');
      setData(result);
    }).catch((reason: unknown) => {
      if (!abort.signal.aborted && sequence.current === id) setError(reason instanceof Error && !(reason instanceof TypeError) ? reason.message : 'Tidak bisa terhubung ke layanan lokal. Pastikan layanan masih berjalan, lalu coba lagi.');
    }).finally(() => {
      if (!abort.signal.aborted && sequence.current === id) setPending(false);
    });
    return () => abort.abort();
  }, [selection, attempt]);

  function invalidate() {
    controller.current?.abort();
    sequence.current += 1;
    setPending(true);
    setError('');
  }
  function change<K extends keyof Selection>(key: K, value: Selection[K]) {
    if (selection[key] === value) return;
    invalidate();
    setSelection({ ...selection, [key]: value });
    if (key !== 'denominator' || selection.statistic === 'sd') { setStep(1); setShowAll(false); }
  }
  function learn() {
    explanation.current?.focus({ preventScroll: true });
    explanation.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  const result = data?.summary.find(item => item.key === data.context.statistic);
  const n = data?.summary.find(item => item.key === 'n_valid');
  const status = pending ? 'Sedang menyiapkan hasil…' : error ? 'Hasil belum diperbarui.' : 'Hasil siap.';

  return <div className={current ? 'app print-ready' : 'app print-blocked'}>
    <a className="skip-link" href="#pelajari">Lewati navigasi</a>
    <header className="topbar"><a className="brand" href="#ringkasan"><img src="/brand/talentgage-lab.svg" alt="" width="32" height="32" />TalentGage</a>
      <nav aria-label="Navigasi utama"><a href="#ringkasan">Ringkasan</a><a href="#data">Jelajahi data</a><a href="#latihan">Latihan</a></nav>
    </header>
    <main id="pelajari" tabIndex={-1}>
      <section className="overview screen-only" id="ringkasan" aria-label="Ringkasan data" aria-busy={pending}>
        {data ? <Overview data={data} current={current} /> : <><h1>Data ketenagakerjaan Jawa Barat</h1>
          <p>{pending ? 'Sedang menyiapkan ringkasan tahun 2025…' : 'Ringkasan belum bisa ditampilkan. Coba lagi di bawah.'}</p></>}
      </section>
      <section className="controls screen-only" id="pilihan" aria-label="Pilihan data">
        <div className="filters">{(['indicator', 'sex', 'scope'] as const).map(key => <label key={key}>
          <span>{key === 'indicator' ? 'Indikator' : key === 'sex' ? 'Jenis kelamin' : 'Cakupan wilayah'}</span>
          <select aria-label={key === 'indicator' ? 'Indikator' : key === 'sex' ? 'Jenis kelamin' : 'Cakupan wilayah'} value={selection[key]} onChange={event => change(key, event.target.value as Selection[typeof key])}>
            {options[key].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>)}<p className="dataset"><strong>Jawa Barat · 2025</strong><span>Data administratif per wilayah</span></p></div>
      </section>
      <div className="request-status screen-only"><p role="status" aria-live="polite" aria-atomic="true">{status}</p>
        {error && <div className="error"><p>{error}</p><button onClick={() => { invalidate(); setAttempt(value => value + 1); }}>Coba lagi</button></div>}
        {data && !current && <p className="old-context"><strong>Hasil sebelumnya, bukan pilihan aktif.</strong> Seluruh hasil, pembahasan, audit, dan tabel di bawah masih untuk {contextText(data)} · {data.context.statistic_label} · penyebut SD {data.context.denominator}.</p>}
      </div>
      {data && <div className="result-content" aria-busy={pending}>
          <section id="data" className="data-section" aria-labelledby="data-title"><div className="section-heading"><div><h2 id="data-title">Jelajahi data</h2><p>{!current && 'Hasil sebelumnya · '}{contextText(data)}</p></div></div>
            <div className="data-grid"><section id="source-values"><h3>Nilai sumber</h3><Values data={data} /></section>
              <section><h3>Bandingkan nilai antarwilayah</h3>{data.chart ? <figure><div className="chart-scroll" tabIndex={0} role="region" aria-label="Grafik; gulir horizontal untuk layar sempit">
                <img src={data.chart.src} alt={data.chart.alt} loading="lazy" /></div><figcaption>Besar angka bukan ukuran keberhasilan daerah. <a href="#source-values">Lihat versi tabel</a>.</figcaption></figure>
                : <p>Grafik belum tersedia. Lihat angka di tabel sumber.</p>}</section></div>
            <p className="overview-source">{data.provenance.source} {data.provenance.pages}. <a href="#sumber">Catatan sumber</a></p>
          </section>
          <section id="latihan" className="practice" aria-labelledby="practice-title">
          <div className="section-heading"><div><h2 id="practice-title">Latihan</h2><p>Pilih contoh hitungan atau coba soal di bawah. <a className="screen-only" href="#pilihan">Ubah pilihan data</a></p></div>
            <button className="screen-only" disabled={!current} onClick={() => { if (current) window.print(); }}>Cetak pembahasan lengkap</button></div>
          <div className="method-controls screen-only"><fieldset className="statistic"><legend>Ukuran yang dipelajari</legend><div className="segments">
            {statistics.map(([value, label]) => <label key={value}><input type="radio" name="statistic" value={value} checked={selection.statistic === value}
              onChange={() => change('statistic', value)} /><span>{label}</span></label>)}</div></fieldset>
            {selection.statistic === 'sd' && <label className="denominator"><span>Penyebut SD</span>
              <select aria-label="Penyebut SD" value={selection.denominator} onChange={event => change('denominator', event.target.value as Selection['denominator'])} aria-describedby="denominator-help">
                {options.denominator.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>}</div>
          {selection.statistic === 'sd' && <p id="denominator-help" className="control-help screen-only">Penyebut n − 1 mengikuti konvensi R, bukan bukti sampel acak. Penyebut n mendeskripsikan daftar wilayah terpilih.</p>}
          {!current && <p className="old-context screen-only">Contoh ini masih memakai pilihan sebelumnya: {contextText(data)} · {data.context.statistic_label}.</p>}
          <section className="question" aria-label="Pertanyaan dan hasil">
            <div><h3>Berapa {data.context.statistic_label.toLowerCase()} nilai {data.context.indicator_label.toLowerCase()} per wilayah?</h3>
              <p className="question-context">{data.context.sex_label} · {data.context.scope_label} · {data.context.year}</p>
              <p>{data.context.statistic === 'mean' ? 'Jumlahkan nilai semua wilayah, lalu bagi dengan jumlah wilayah.' : data.context.statistic === 'median'
                ? 'Urutkan nilai wilayah, lalu cari angka di tengah. Jika ada dua, ambil rata-ratanya. Angka ini disebut median.' : 'Lihat seberapa jauh nilai wilayah menyebar dari rata-rata. Ukuran ini disebut simpangan baku.'} Bukan ukuran mutu daerah.</p>
              <button className="primary screen-only" onClick={learn}>Lihat pembahasan<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15m-6-6 6 6 6-6" /></svg></button>
            </div>
            <section className="answer" aria-label="Hasil perhitungan R"><h2>{!current && <span className="previous-label">Hasil sebelumnya · </span>}{data.context.statistic_label} · {data.context.sex_label}</h2>
              <strong className="result-value">{result?.display ?? 'Tidak terdefinisi'}</strong><p className="unit">{data.context.unit}</p>
              <div className="calculation"><p className="formula">{formula(data)}</p><p>{n?.display} wilayah valid · {data.context.scope_label}</p>
                {data.context.statistic === 'sd' && <p>Penyebut {data.context.denominator} dipakai untuk hasil di atas.</p>}</div>
              {data.context.statistic === 'sd' && <p className="unit">Bandingkan: dengan n = <strong>{data.dispersion.n}</strong>; dengan n − 1 = <strong>{data.dispersion.n_minus_one}</strong>.</p>}
              <Disclosure label="Presisi hasil dan pembulatan"><p>Tampilan R dibulatkan maksimal dua desimal. Perhitungan internal tidak dibulatkan. Penjumlahan nilai tampilan dapat berbeda sedikit.</p>
                <p>Representasi presisi penuh dari R: <code>{result?.full_precision ?? 'Tidak terdefinisi'}</code>.</p></Disclosure>
            </section>
          </section>
          <section className="audit" aria-labelledby="audit-title"><h2 id="audit-title">Audit sumber · bersyarat</h2>
            <p><strong>Konteks hasil:</strong> {data.audit.active}</p><p><strong>Seluruh dataset:</strong> {data.audit.global}</p>
          </section>
          <section className="explanation" aria-labelledby="explanation-title">
            <div className="section-heading"><h2 id="explanation-title" ref={explanation} tabIndex={-1}>Pembahasan</h2><span className="screen-only" role="status">{showAll ? 'Semua tahap' : `Tahap ${step} dari 5: ${stepLabels[step - 1]}`}</span></div>
            <div className="explanation-grid"><div className="steps-column">
              <nav className="step-nav screen-only" aria-label="Lima tahap pembahasan"><ol>{stepLabels.map((label, index) => <li key={label}>
                <button aria-current={step === index + 1 ? 'step' : undefined} onClick={() => { setStep(index + 1); setShowAll(false); }}><span>{index + 1}</span>{label}</button>
              </li>)}</ol></nav>
              <div className="screen-only" key={data.request_id}>{(showAll ? data.steps : data.steps.filter(item => item.id === step)).map(item => <WorkedStep step={item} key={item.id} />)}</div>
              <div className="print-only">{data.steps.map(item => <WorkedStep step={item} full key={item.id} />)}</div>
              <div className="step-actions screen-only"><div><button disabled={showAll || step === 1} onClick={() => setStep(value => value - 1)}>Sebelumnya</button>
                <button disabled={showAll || step === 5} onClick={() => setStep(value => value + 1)}>Berikutnya</button></div>
                <button className="text-button" onClick={() => setShowAll(value => !value)}>{showAll ? `Kembali ke tahap ${step} terpilih` : 'Tampilkan semua tahap'}</button>
                <button className="text-button" disabled={!showAll && step === 1} onClick={() => { setStep(1); setShowAll(false); }}>Ulangi dari awal</button></div>
            </div><aside className="source-excerpt"><h3>Nilai sumber</h3><Values data={data} excerpt />
              <p>Tiga baris pertama. Perhitungan memakai seluruh wilayah dalam pilihan.</p><a href="#source-values">Lihat semua nilai</a></aside></div>
          </section>
          <Disclosure label="Ringkasan statistik"><label className="denominator screen-only" htmlFor="summary-denominator">Penyebut SD di ringkasan</label><select id="summary-denominator" className="screen-only" value={selection.denominator} onChange={event => change('denominator', event.target.value as Selection['denominator'])}>{options.denominator.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><Table table={{ caption: `Ringkasan R · penyebut SD ${data.context.denominator}`,
            columns: [{ key: 'label', label: 'Ukuran', numeric: false }, { key: 'display', label: 'Nilai', numeric: true }], rows: data.summary }} /></Disclosure>
          <Disclosure label="Lihat presisi penuh semua statistik"><Table table={{ caption: 'Presisi penuh dari R; titik adalah pemisah desimal',
            columns: [{ key: 'label', label: 'Ukuran', numeric: false }, { key: 'precision', label: 'Presisi penuh', numeric: false }],
            rows: data.summary.map(item => ({ label: item.label, precision: item.full_precision ?? 'Tidak terdefinisi' })) }} /></Disclosure>
          <RegionLessons data={data} key={`${data.context.indicator}-${data.context.sex}-${data.context.scope}`} />
          </section>
          <section id="sumber" className="sources" aria-labelledby="source-title"><h2 id="source-title">Sumber dan batas data</h2>
            <p>{data.provenance.source} {data.provenance.pages}.</p>
            <p>Data ini tidak menunjukkan tingkat pengangguran, lama mencari kerja, atau peluang mendapat kerja. Jumlah lowongan dan penempatan belum tentu merujuk pada kelompok yang sama.</p>
            <Disclosure label="Rincian sumber dan perhitungan"><p>{data.provenance.method}</p><dl><dt>Lingkungan perhitungan</dt><dd>{data.provenance.r_version}</dd>
              <dt>Identitas dataset</dt><dd>{data.context.dataset_id}</dd><dt>SHA-256 sumber</dt><dd><code>{data.provenance.checksum}</code></dd>
              <dt>ID respons R</dt><dd><code>{data.request_id}</code></dd><dt>Penyebut simpangan baku</dt><dd>{data.context.denominator}</dd></dl>
              <p>{data.audit.global}</p><p>{data.audit.active}</p></Disclosure>
            <Disclosure label="Bantuan membaca pembahasan"><p>Pilih indikator, jenis kelamin, dan cakupan. Di Latihan, pilih ukuran lalu buka “Lihat pembahasan” untuk menelusuri lima tahap.</p>
              <p>n berarti jumlah wilayah dengan nilai valid, bukan jumlah individu. xᵢ adalah nilai satu wilayah. Nilai hilang dikecualikan, bukan dianggap nol; pencilan tetap dipakai. Baris total provinsi tidak menjadi observasi tambahan.</p>
              <p>Perubahan data atau statistik mengembalikan pembahasan ke tahap pertama. Perubahan penyebut hanya mengulang tahap ketika simpangan baku sedang dipelajari; tahap mean dan median tetap tersimpan.</p>
              <p>Hasil sebelumnya diberi konteks lamanya selama pembaruan atau kegagalan. Gunakan “Coba lagi” bila layanan R belum merespons. Berpindah tahap tidak mengubah data.</p></Disclosure>
          </section>
        </div>}
      <p className="print-only print-warning">Pembahasan belum siap dicetak. Tunggu hasil terbaru sesuai pilihan aktif, atau perbaiki koneksi lalu coba lagi.</p>
    </main><footer>TalentGage <a href="#sumber">Sumber dan batas data</a></footer>
  </div>;
}
