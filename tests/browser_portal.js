// Run with Playwright browser_run_code_unsafe({filename: 'tests/browser_portal.js'}).
async (page) => {
  const origin = 'http://127.0.0.1:8768/';
  const check = (value, message) => { if (!value) throw new Error(message); };
  const errors = [];
  const error = reason => errors.push(reason.message);
  page.on('pageerror', error);
  try {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(origin);
    await page.getByRole('heading', { name: 'Cari kerja di Jawa Barat', level: 1 }).waitFor();
    await page.keyboard.press('Tab');
    check(await page.getByRole('link', { name: 'Lewati ke konten' }).evaluate(link => link === document.activeElement), 'Keyboard skip link');
    await page.keyboard.press('Enter');
    check(await page.locator('main h1').evaluate(heading => heading === document.activeElement), 'Skip link moves focus to page heading');
    await page.locator('main h1').blur();
    await page.getByRole('heading', { name: 'Cara pakai', level: 2 }).waitFor();
    const gagi = page.getByRole('button', { name: 'Tanya Gagi' });
    await gagi.click();
    check(await gagi.innerText() === '', 'Mascot is the trigger, not a labeled visual button');
    await page.locator('.gagi-scene__bubble').getByRole('link', { name: 'Cari lowongan', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    check(await gagi.getAttribute('aria-expanded') === 'false', 'Mascot dialogue closes on Escape');
    check(await gagi.evaluate(el => el === document.activeElement), 'Mascot dialogue restores keyboard focus on Escape');
    await gagi.blur();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: '.impeccable/review/portal-landing-desktop.png' });
    await page.locator('.tg-landing-guide').screenshot({ path: '.impeccable/review/portal-guide-desktop.png' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const preview = page.locator('.landing-hero-map');
    await preview.getByRole('heading', { name: 'Peta TPT Jawa Barat' }).waitFor();
    await preview.getByLabel('Pilih wilayah').selectOption('3275');
    await preview.getByRole('button', { name: 'Cari lowongan di Kota Bekasi' }).click();
    await page.waitForURL(/#\/lowongan\?lokasi=Kota(?:\+|%20)Bekasi/);
    check(await page.getByLabel('Lokasi penempatan').inputValue() === 'Kota Bekasi', 'Landing map sets catalog placement filter');
    await page.goto(origin + '#/');
    await page.getByRole('searchbox', { name: 'Cari posisi atau perusahaan' }).fill('Gudang');
    await page.getByRole('button', { name: 'Cari lowongan' }).click();
    await page.waitForURL('**/#/lowongan?q=Gudang');
    await page.getByRole('heading', { name: 'Lowongan Kerja', level: 1 }).waitFor();
    check((await page.locator('main').innerText()).includes('simulasi'), 'Visible simulation note');
    await page.getByLabel('Lokasi penempatan').selectOption('Kota Bekasi');
    const detailLink = page.getByRole('link', { name: 'Admin Gudang' });
    await detailLink.click();
    await page.getByRole('heading', { name: 'Admin Gudang', level: 1, exact: true }).waitFor();
    check((await page.locator('main').innerText()).includes('tidak dibuka untuk pendaftaran'), 'Demo cannot apply');
    await page.goBack();
    await detailLink.waitFor();
    check(await page.getByLabel('Lokasi penempatan').inputValue() === 'Kota Bekasi', 'Filter persists on back');
    check(await detailLink.evaluate(el => el === document.activeElement), 'Returning restores link focus');
    const mainNav = page.getByRole('navigation', { name: 'Navigasi utama' });
    await mainNav.getByRole('link', { name: 'Lowongan' }).click();
    await page.getByRole('heading', { name: 'Lowongan Kerja', level: 1 }).waitFor();
    const filterReset = page.getByRole('button', { name: /Atur ulang filter|Hapus filter/ }).first();
    if (await filterReset.isEnabled()) await filterReset.click();
    const min = page.getByRole('textbox', { name: /^Minimum/ });
    const max = page.getByRole('textbox', { name: /^Maksimum/ });
    await min.fill('6000000');
    await max.fill('6000000');
    check(await page.getByRole('link', { name: 'Desainer Grafis Junior' }).isVisible(), 'Salary overlap includes exact boundary');
    check(!(await page.getByRole('link', { name: 'Staf Layanan Pelanggan' }).count()), 'Unknown salary excluded');
    await page.getByRole('checkbox', { name: /tanpa info gaji/ }).check();
    check(await page.getByRole('link', { name: 'Staf Layanan Pelanggan' }).isVisible(), 'Unknown salary explicit opt-in');
    await min.fill('7000000');
    check(await page.getByText(/Gaji maksimum tidak boleh/).isVisible(), 'Reversed bounds reported');
    await filterReset.click();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: '.impeccable/review/portal-catalog-desktop.png' });
    await mainNav.getByRole('link', { name: 'Data tenaga kerja' }).click();
    await page.getByRole('heading', { name: 'Data Tenaga Kerja Jawa Barat', level: 1 }).waitFor();
    await page.locator('.tg-worker-map').waitFor();
    check((await page.locator('main').innerText()).includes('Agustus 2026') && (await page.locator('main').innerText()).includes('5 November 2026'), 'Observation and release dates distinct');
    const explorer = page.locator('.tg-worker-explorer');
    const map = explorer.getByRole('group', { name: 'Peta kabupaten dan kota di Jawa Barat' });
    await map.waitFor();
    check(await map.getByRole('button').count() === 27, '27 verified regions');
    await explorer.locator('.tg-worker-table').waitFor();
    const bogor = map.getByRole('button', { name: 'Kabupaten Bogor: 7,60%' });
    await bogor.focus();
    check((await explorer.locator('.tg-worker-reading').innerText()).includes('7,60%'), 'Map keyboard preview shows actual BPS value');
    await page.keyboard.press('Enter');
    check(await bogor.getAttribute('aria-pressed') === 'true', 'Keyboard pins map region');
    const otherRegion = map.getByRole('button', { name: /^Kota Depok:/ });
    const reading = explorer.locator('.tg-worker-reading');
    await otherRegion.hover();
    await reading.getByText('Pratinjau wilayah', { exact: true }).waitFor();
    check(await bogor.getAttribute('aria-pressed') === 'true', 'Hover does not replace selected region');
    await explorer.getByLabel('Pilih wilayah').hover();
    await reading.getByRole('heading', { name: 'Kabupaten Bogor' }).waitFor();
    await explorer.getByLabel('Cakupan').selectOption('Kota');
    check(await explorer.getByRole('table').getByRole('row').count() === 10, 'Cakupan Kota filters table to 9 cities');
    await explorer.getByLabel('Cakupan').selectOption('');
    await explorer.getByRole('table').getByRole('button', { name: 'Kota Bandung', exact: true }).click();
    check(await explorer.getByLabel('Pilih wilayah').inputValue() === '3273', 'Table selection syncs to map');
    await explorer.getByLabel('Bandingkan dengan').selectOption('3275');
    await explorer.locator('.tg-worker-compare').waitFor();
    check((await explorer.locator('.tg-worker-compare').innerText()).includes('Selisih:'), 'Two-region comparison shows difference');
    await explorer.getByRole('button', { name: 'Tutup perbandingan' }).click();
    check(!(await explorer.locator('.tg-worker-compare').count()), 'Two-region comparison closes');
    await explorer.getByRole('searchbox', { name: 'Cari wilayah' }).fill('Cirebon');
    check(await explorer.getByRole('table').getByRole('row').count() === 3, 'City and district stay distinct in search');
    await explorer.getByRole('searchbox', { name: 'Cari wilayah' }).fill('');
    await explorer.locator('.tg-worker-map-layout').screenshot({ path: '.impeccable/review/portal-worker-map.png' });
    const indicator = explorer.getByRole('combobox', { name: 'Indikator peta' });
    await indicator.selectOption('employed');
    const employedBogor = map.getByRole('button', { name: 'Kabupaten Bogor: 2.620.918 orang', exact: true });
    await employedBogor.waitFor();
    check((await explorer.locator('.tg-worker-period').innerText()).includes('Agustus 2025'), 'Worker counts use their own reference date');
    check((await explorer.locator('.tg-worker-period').innerText()).includes('orang'), 'Worker counts use persons, not TPT percentages');
    check(await explorer.getByLabel('Pilih wilayah').inputValue() === '3273', 'Indicator switch preserves selected region');
    await indicator.selectOption('tpt');
    await bogor.waitFor();
    await mainNav.getByRole('link', { name: 'Perusahaan' }).click();
    const companyTitle = page.getByRole('heading', { name: 'Perusahaan', level: 1 });
    await companyTitle.waitFor();
    check(await companyTitle.evaluate(el => el === document.activeElement && getComputedStyle(el).outlineStyle === 'none'), 'Mouse navigation focuses heading without a ring');
    check(await page.locator('main').evaluate(el => el !== document.activeElement && getComputedStyle(el).outlineStyle === 'none'), 'No outline around main');
    for (const name of ['Lowongan', 'Perusahaan']) {
      await mainNav.getByRole('link', { name, exact: true }).focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement === document.querySelector('main h1') && document.activeElement.matches(':focus-visible'));
    }
    await page.getByLabel('Sektor').selectOption('Pergudangan');
    check(await page.getByRole('link', { name: /Petak Nusa Logistik/ }).isVisible(), 'Company sector filter');
    await page.goto(origin + '#/perusahaan/petak');
    await page.getByRole('heading', { name: 'Petak Nusa Logistik', level: 1 }).waitFor();
    await page.getByRole('heading', { name: /Lowongan simulasi/ }).waitFor();
    await page.getByRole('link', { name: 'Kembali ke perusahaan' }).click();
    await companyTitle.waitFor();
    await page.getByRole('searchbox', { name: 'Kata kunci' }).fill('tidak ada');
    await page.getByRole('heading', { name: 'Perusahaan tidak ditemukan' }).waitFor();
    await page.getByRole('button', { name: 'Hapus kata kunci dan filter' }).click();
    check(await page.getByRole('searchbox', { name: 'Kata kunci' }).inputValue() === '', 'Empty state resets company filters');
    await page.goto(origin + '#/halaman-asing');
    await page.getByRole('heading', { name: 'Halaman tidak ditemukan', level: 1 }).waitFor();
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 820 });
      for (const hash of ['#/', '#/lowongan', '#/perusahaan', '#/data-tenaga-kerja', '#/halaman-asing']) {
        await page.goto(origin + hash);
        const headings = {
          '#/': 'Cari kerja di Jawa Barat',
          '#/lowongan': 'Lowongan Kerja',
          '#/perusahaan': 'Perusahaan',
          '#/data-tenaga-kerja': 'Data Tenaga Kerja Jawa Barat',
          '#/halaman-asing': 'Halaman tidak ditemukan',
        };
        await page.getByRole('heading', { name: headings[hash], exact: true, level: 1 }).waitFor();
        if (hash === '#/data-tenaga-kerja') await map.waitFor();
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Horizontal overflow ${width} ${hash}`);
        check(!(await page.getByText(/Open Measure|Lihat cara hitung/).count()), 'No old UI on public routes');
        if (width === 390 && hash === '#/') {
          await page.locator('#main-content').blur();
          await page.screenshot({ path: '.impeccable/review/portal-landing-mobile.png' });
        }
      }
    }
    check(!errors.length, errors.join('\n'));
    return { passed: true, widths: [320, 390, 768, 1024, 1440], routes: 5 };
  } finally {
    page.off('pageerror', error);
    await page.emulateMedia({ reducedMotion: null });
  }
}
