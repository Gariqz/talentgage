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
    await page.getByRole('heading', { name: 'Cari kerja di Jawa Barat.' }).waitFor();
    await page.keyboard.press('Tab');
    check(await page.getByRole('link', { name: 'Lewati ke konten' }).evaluate(link => link === document.activeElement), 'Keyboard skip link');
    await page.keyboard.press('Enter');
    check(await page.locator('main h1').evaluate(heading => heading === document.activeElement), 'Skip link moves focus to page heading');
    await page.locator('main h1').blur();
    const gagi = page.getByRole('button', { name: 'Tanya Gagi' });
    await gagi.focus();
    await page.keyboard.press('Enter');
    check(await gagi.innerText() === '', 'Mascot is the trigger, not a labeled visual button');
    await page.locator('.gagi-scene__bubble').getByRole('link', { name: 'Cari lowongan', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    check(await gagi.getAttribute('aria-expanded') === 'false', 'Mascot dialogue closes and preserves keyboard focus');
    await gagi.blur();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: '.impeccable/review/portal-landing-desktop.png' });
    if (await page.evaluate(() => matchMedia('(pointer: fine)').matches)) {
      for (const id of ['search', 'detail']) {
        const scene = page.locator(`#scene-${id}`);
        await scene.locator('.story-chapter').last().evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
        await scene.locator('.story-track[data-stage="2"]').waitFor();
        await scene.locator('.story-stage').screenshot({ path: `.impeccable/review/portal-showcase-${id}.png` });
        await scene.locator('.story-chapter').first().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await scene.locator('.story-track[data-stage="0"]').waitFor();
      }
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => [...document.querySelectorAll('.story-stage')].every(el => getComputedStyle(el).position !== 'sticky'));
    const preview = page.locator('.landing-hero-map');
    await preview.getByLabel('Pilih wilayah').selectOption('3275');
    await preview.getByRole('button', { name: 'Cari contoh lowongan' }).click();
    await page.waitForURL('**/#/lowongan?lokasi=Kota%20Bekasi');
    check(await page.getByLabel('Lokasi penempatan').inputValue() === 'Kota Bekasi', 'Landing map sets catalog placement filter');
    await page.goto(origin + '#/');
    await page.getByRole('searchbox', { name: 'Cari posisi atau perusahaan' }).fill('Gudang');
    await page.getByRole('button', { name: 'Cari lowongan' }).click();
    await page.waitForURL('**/#/lowongan?q=Gudang');
    await page.getByRole('heading', { name: 'Contoh lowongan kerja' }).waitFor();
    check((await page.locator('main').innerText()).includes('fiktif'), 'Visible sample warning');
    await page.getByLabel('Lokasi penempatan').selectOption('Kota Bekasi');
    const detailLink = page.getByRole('link', { name: 'Admin Gudang' });
    await detailLink.click();
    await page.getByRole('heading', { name: 'Admin Gudang', level: 1, exact: true }).waitFor();
    check((await page.locator('main').innerText()).includes('tidak menerima lamaran'), 'Demo cannot apply');
    await page.goBack();
    await detailLink.waitFor();
    check(await page.getByLabel('Lokasi penempatan').inputValue() === 'Kota Bekasi', 'Filter persists on back');
    check(await detailLink.evaluate(el => el === document.activeElement), 'Returning restores link focus');
    await page.getByRole('navigation').getByRole('link', { name: 'Lowongan' }).click();
    await page.getByRole('heading', { name: 'Contoh lowongan kerja' }).waitFor();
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
    await page.getByRole('navigation').getByRole('link', { name: 'Data tenaga kerja' }).click();
    await page.getByRole('heading', { name: 'Data tenaga kerja Jawa Barat' }).waitFor();
    await page.locator('.tg-worker-map').waitFor();
    check((await page.locator('main').innerText()).includes('Agustus 2026') && (await page.locator('main').innerText()).includes('5 November 2026'), 'Observation and release dates distinct');
    const explorer = page.locator('.tg-worker-explorer');
    const map = explorer.getByRole('group', { name: 'Peta kabupaten dan kota di Jawa Barat' });
    await map.waitFor();
    check(await map.getByRole('button').count() === 27, '27 verified regions');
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
    await explorer.getByText('Lihat grafik dan tabel wilayah', { exact: true }).click();
    await explorer.getByRole('table').getByRole('button', { name: 'Kota Bandung', exact: true }).click();
    check(await explorer.getByLabel('Pilih wilayah').inputValue() === '3273', 'Table selection syncs to map');
    await explorer.getByRole('searchbox').fill('Cirebon');
    check(await explorer.getByRole('table').getByRole('row').count() === 3, 'City and district stay distinct in search');
    await explorer.getByRole('searchbox').fill('');
    await explorer.getByText('Lihat grafik dan tabel wilayah', { exact: true }).click();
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
    await page.getByRole('navigation').getByRole('link', { name: 'Perusahaan' }).click();
    const companyTitle = page.getByRole('heading', { name: 'Contoh perusahaan', level: 1 });
    await companyTitle.waitFor();
    check(await companyTitle.evaluate(el => el === document.activeElement && getComputedStyle(el).outlineStyle === 'none'), 'Mouse navigation focuses heading without a ring');
    check(await page.locator('main').evaluate(el => el !== document.activeElement && getComputedStyle(el).outlineStyle === 'none'), 'No outline around main');
    for (const name of ['Lowongan', 'Perusahaan']) {
      await page.getByRole('navigation').getByRole('link', { name, exact: true }).focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement === document.querySelector('main h1') && document.activeElement.matches(':focus-visible'));
    }
    await page.getByLabel('Sektor').selectOption('Pergudangan');
    check(await page.getByRole('link', { name: /Petak Nusa Logistik/ }).isVisible(), 'Company sector filter');
    await page.getByRole('searchbox', { name: 'Kata kunci' }).fill('tidak ada');
    await page.getByRole('heading', { name: 'Tidak ada contoh perusahaan yang cocok' }).waitFor();
    await page.getByRole('button', { name: 'Hapus kata kunci dan filter' }).click();
    check(await page.getByRole('searchbox', { name: 'Kata kunci' }).inputValue() === '', 'Empty state resets company filters');
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 820 });
      for (const hash of ['#/', '#/lowongan', '#/perusahaan', '#/data-tenaga-kerja']) {
        await page.goto(origin + hash);
        const headings = { '#/': 'Cari kerja di Jawa Barat.', '#/lowongan': 'Contoh lowongan kerja', '#/perusahaan': 'Contoh perusahaan', '#/data-tenaga-kerja': 'Data tenaga kerja Jawa Barat' };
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
    return { passed: true, widths: [320, 390, 768, 1024, 1440], routes: 4 };
  } finally {
    page.off('pageerror', error);
    await page.emulateMedia({ reducedMotion: null });
  }
}
