// Run: node --experimental-strip-types tests/test_portal_logic.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  ACCOUNT_TITLES,
  EDUCATION_STATUS_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  REGIONS,
  REGION_NAMES,
  REGION_BY_NAME,
  WORK_MODE_OPTIONS,
  matchesKeyword,
  parseSalaryBound,
  overlapsSalary,
  recommendRoles,
  buildJobsUrl,
  buildWorkerUrl,
  readHashRoute,
} from '../frontend/src/data/constants.ts';

// 1. REGIONS invariants
assert.equal(REGIONS.length, 27);
assert.equal(REGIONS.filter(region => region.type === 'Kabupaten').length, 18);
assert.equal(REGIONS.filter(region => region.type === 'Kota').length, 9);
for (const region of REGIONS) {
  assert.match(region.id, /^32(0[1-9]|1[0-8]|7[1-9])$/, `Invalid region id: ${region.id}`);
}
assert.equal(REGION_NAMES.size, 27);
assert.equal(REGION_BY_NAME.size, 27);

// 1b. Work mode, employment type, education status, and account title constants
assert.deepEqual([...WORK_MODE_OPTIONS], ['Onsite', 'Hybrid', 'Remote']);
assert.deepEqual([...EMPLOYMENT_TYPE_OPTIONS], ['Full-time', 'Magang', 'Kontrak', 'Part-time']);
assert.deepEqual([...EDUCATION_STATUS_OPTIONS], ['Lulus', 'Sedang kuliah', 'Sedang sekolah']);
assert.equal(ACCOUNT_TITLES.dashboard, 'Dasbor');
assert.equal(ACCOUNT_TITLES.profil, 'Edit profil & CV');
assert.equal(ACCOUNT_TITLES.pengaturan, 'Pengaturan & Hub AI');

// 1c. validPassword from session.ts accepts >= 8 bytes and rejects < 8 bytes
const testRootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nodeRequire = createRequire(import.meta.url);
const tsCompiler = nodeRequire(
  path.join(testRootDir, 'frontend', 'node_modules', 'typescript', 'lib', 'typescript.js'),
) as typeof import('typescript');
const reactModuleUrl = pathToFileURL(
  nodeRequire.resolve('react', { paths: [path.join(testRootDir, 'frontend')] }),
).href;
const reactJsxRuntimeUrl = pathToFileURL(
  nodeRequire.resolve('react/jsx-runtime', { paths: [path.join(testRootDir, 'frontend')] }),
).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'react') {
      return { url: reactModuleUrl, shortCircuit: true };
    }
    if (specifier === 'react/jsx-runtime') {
      return { url: reactJsxRuntimeUrl, shortCircuit: true };
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z0-9]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (fs.existsSync(fileURLToPath(candidate))) {
        return nextResolve(`${specifier}.ts`, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.tsx')) {
      const sourceText = fs.readFileSync(fileURLToPath(url), 'utf8');
      const { outputText } = tsCompiler.transpileModule(sourceText, {
        compilerOptions: {
          module: tsCompiler.ModuleKind.ESNext,
          target: tsCompiler.ScriptTarget.ES2022,
          jsx: tsCompiler.JsxEmit.ReactJSX,
        },
      });
      return { format: 'module', source: outputText, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { validPassword } = await import('../frontend/src/account/session.ts');
assert.equal(validPassword('12345678'), true);
assert.equal(validPassword('sandi888'), true);
assert.equal(validPassword('éééé'), true);
assert.equal(validPassword('a'.repeat(72)), true);
assert.equal(validPassword('1234567'), false);
assert.equal(validPassword('ééé'), false);
assert.equal(validPassword(''), false);
assert.equal(validPassword('        '), false);
assert.equal(validPassword('a'.repeat(73)), false);
assert.equal(validPassword('abc\ndefgh'), false);

// 2. matchesKeyword
assert.equal(matchesKeyword('', 'Admin Gudang Kota Bekasi'), true);
assert.equal(matchesKeyword('   ', 'Admin Gudang Kota Bekasi'), true);
assert.equal(matchesKeyword('gudang bekasi', 'Admin Gudang di Kota Bekasi'), true);
assert.equal(matchesKeyword('ADMIN GUDANG', 'admin gudang pt petak'), true);
assert.equal(matchesKeyword('gudang bandung', 'Admin Gudang di Kota Bekasi'), false);
assert.equal(matchesKeyword('akuntan', 'Admin Gudang di Kota Bekasi'), false);

// 3. parseSalaryBound & overlapsSalary
assert.equal(parseSalaryBound(''), null);
assert.equal(parseSalaryBound('   '), null);
assert.equal(parseSalaryBound('6000000'), 6000000);
assert.equal(Number.isNaN(parseSalaryBound('6.000.000')), true);
assert.equal(Number.isNaN(parseSalaryBound('-500000')), true);
assert.equal(Number.isNaN(parseSalaryBound('abc')), true);

assert.equal(overlapsSalary([4000000, 6000000], 6000000, 6000000, false), true);
assert.equal(overlapsSalary([4000000, 6000000], 6000001, 7000000, false), false);
assert.equal(overlapsSalary([4000000, 6000000], 3000000, 4000000, false), true);
assert.equal(overlapsSalary(null, 4000000, 6000000, false), false);
assert.equal(overlapsSalary(null, 4000000, 6000000, true), true);
assert.equal(overlapsSalary(null, null, null, false), true);

// 4. recommendRoles
assert.deepEqual(recommendRoles({ roles: [], skills: [] }), []);

const recommended = recommendRoles({
  roles: ['Staf penjualan'],
  skills: [
    'Microsoft Excel',
    'Excel',
    'Google Sheets',
    'Entri data',
    'Pengarsipan',
    'Inventaris',
    'Stok opname',
    'Pergudangan',
    'Komunikasi',
    'Layanan pelanggan',
    'CRM',
    'SQL',
  ],
});
assert.equal(recommended.length, 3);
assert.equal(recommended[0].name, 'Staf penjualan');
assert.equal(recommended[0].chosen, true);

const adminRole = recommendRoles({
  roles: [],
  skills: ['Microsoft Excel', 'Excel', 'Google Sheets'],
}).find(role => role.name === 'Staf administrasi');
assert.ok(adminRole);
assert.equal(
  adminRole.matches.filter(skill => /excel/i.test(skill)).length,
  1,
  'Microsoft Excel and Excel aliases should deduplicate',
);
assert.equal(adminRole.matches.length, 2);

// 5. buildJobsUrl, buildWorkerUrl, and readHashRoute round-trip
assert.deepEqual(readHashRoute('#/'), { kind: 'landing', path: '/' });
assert.deepEqual(readHashRoute(''), { kind: 'landing', path: '/' });

const builtJobsUrl = buildJobsUrl({
  q: 'Gudang',
  lokasi: 'Kota Bekasi',
  pendidikan: 'SMA/SMK',
  urut: 'title',
  tersimpan: true,
});
assert.equal(
  builtJobsUrl,
  '/lowongan?q=Gudang&lokasi=Kota+Bekasi&pendidikan=SMA%2FSMK&urut=title&tersimpan=1',
);

const parsedJobsRoute = readHashRoute(
  '#/lowongan?q=Gudang&lokasi=Kota+Bekasi&pendidikan=SMA%2FSMK&urut=title&tersimpan=1',
);
assert.equal(parsedJobsRoute.kind, 'portal');
if (parsedJobsRoute.kind === 'portal') {
  assert.equal(parsedJobsRoute.view, 'lowongan');
  assert.equal(parsedJobsRoute.query, 'Gudang');
  assert.equal(parsedJobsRoute.placement, 'Kota Bekasi');
  assert.equal(parsedJobsRoute.education, 'SMA/SMK');
  assert.equal(parsedJobsRoute.sort, 'title');
  assert.equal(parsedJobsRoute.savedOnly, true);
}

const companyDetailRoute = readHashRoute('#/perusahaan/arunika');
assert.equal(companyDetailRoute.kind, 'portal');
if (companyDetailRoute.kind === 'portal') {
  assert.equal(companyDetailRoute.view, 'perusahaan');
  assert.equal(companyDetailRoute.detailId, 'arunika');
}

const builtWorkerUrl = buildWorkerUrl({
  wilayah: '3273',
  indikator: 'employed',
  tipe: 'Kota',
  banding: '3275',
});
assert.equal(
  builtWorkerUrl,
  '/data-tenaga-kerja?wilayah=3273&indikator=employed&tipe=Kota&banding=3275',
);

const workerRoute = readHashRoute(
  '#/data-tenaga-kerja?wilayah=3273&indikator=employed&tipe=Kota&banding=3275',
);
assert.equal(workerRoute.kind, 'portal');
if (workerRoute.kind === 'portal') {
  assert.equal(workerRoute.view, 'data-tenaga-kerja');
  assert.equal(workerRoute.regionId, '3273');
  assert.equal(workerRoute.indicator, 'employed');
  assert.equal(workerRoute.regionType, 'Kota');
  assert.equal(workerRoute.compareId, '3275');
}

assert.equal(
  buildWorkerUrl({ wilayah: '3273', banding: '3273' }),
  '/data-tenaga-kerja?wilayah=3273',
);
const selfCompareRoute = readHashRoute('#/data-tenaga-kerja?wilayah=3273&banding=3273');
assert.equal(selfCompareRoute.kind, 'portal');
if (selfCompareRoute.kind === 'portal') {
  assert.equal(selfCompareRoute.regionId, '3273');
  assert.equal(selfCompareRoute.compareId, undefined);
}

assert.deepEqual(readHashRoute('#/dashboard'), {
  kind: 'account',
  path: '/dashboard',
  accountView: 'dashboard',
});
assert.deepEqual(readHashRoute('#/halaman-asing'), {
  kind: 'not-found',
  path: '/halaman-asing',
});

// 5b. buildJobsUrl & readHashRoute with workMode, employmentType, page, and recommended/newest sort
const recommendedUrl = buildJobsUrl({
  q: 'Engineer',
  lokasi: 'Kota Bandung',
  workMode: 'Hybrid',
  employmentType: 'Full-time',
  urut: 'recommended',
  page: 2,
});
assert.equal(
  recommendedUrl,
  '/lowongan?q=Engineer&lokasi=Kota+Bandung&workMode=Hybrid&employmentType=Full-time&urut=recommended&page=2',
);

const parsedRecommended = readHashRoute(`#${recommendedUrl}`);
assert.equal(parsedRecommended.kind, 'portal');
if (parsedRecommended.kind === 'portal') {
  assert.equal(parsedRecommended.view, 'lowongan');
  assert.equal(parsedRecommended.query, 'Engineer');
  assert.equal(parsedRecommended.placement, 'Kota Bandung');
  assert.equal(parsedRecommended.workMode, 'Hybrid');
  assert.equal(parsedRecommended.employmentType, 'Full-time');
  assert.equal(parsedRecommended.sort, 'recommended');
  assert.equal(parsedRecommended.page, 2);
}

const newestUrl = buildJobsUrl({
  workMode: 'Remote',
  employmentType: 'Magang',
  urut: 'newest',
  page: 1,
});
assert.equal(
  newestUrl,
  '/lowongan?workMode=Remote&employmentType=Magang&urut=newest',
);

const parsedNewest = readHashRoute(`#${newestUrl}`);
assert.equal(parsedNewest.kind, 'portal');
if (parsedNewest.kind === 'portal') {
  assert.equal(parsedNewest.workMode, 'Remote');
  assert.equal(parsedNewest.employmentType, 'Magang');
  assert.equal(parsedNewest.sort, 'newest');
  assert.equal(parsedNewest.page, 1);
}

// 5c. buildJobsUrl & readHashRoute round-trip usia, jenisKelamin, urut: 'chance', #/profil, #/pengaturan
const chanceUrl = buildJobsUrl({
  q: 'Analis',
  usia: '23',
  jenisKelamin: 'Perempuan',
  urut: 'chance',
  page: 3,
});
assert.equal(
  chanceUrl,
  '/lowongan?q=Analis&usia=23&jenisKelamin=Perempuan&urut=chance&page=3',
);

const parsedChance = readHashRoute(`#${chanceUrl}`);
assert.equal(parsedChance.kind, 'portal');
if (parsedChance.kind === 'portal') {
  assert.equal(parsedChance.view, 'lowongan');
  assert.equal(parsedChance.query, 'Analis');
  assert.equal(parsedChance.usia, '23');
  assert.equal(parsedChance.jenisKelamin, 'Perempuan');
  assert.equal(parsedChance.sort, 'chance');
  assert.equal(parsedChance.page, 3);
}

assert.deepEqual(readHashRoute('#/profil'), {
  kind: 'account',
  path: '/profil',
  accountView: 'profil',
});
assert.deepEqual(readHashRoute('#/pengaturan'), {
  kind: 'account',
  path: '/pengaturan',
  accountView: 'pengaturan',
});

// 5d. Subscription hash routes & QrMatrix ISO finder-pattern verification
assert.deepEqual(readHashRoute('#/langganan'), {
  kind: 'subscription',
  plan: undefined,
  path: '/langganan',
});
assert.deepEqual(readHashRoute('#/subscription?paket=pro_karier'), {
  kind: 'subscription',
  plan: 'pro_karier',
  path: '/subscription?paket=pro_karier',
});

// 5e. Team hash routes and ai=1 query preservation
for (const teamHash of ['#/tim', '#/tentang-tim', '#/pengembang']) {
  assert.deepEqual(readHashRoute(teamHash), {
    kind: 'team',
    path: '/tim',
  });
}

const aiSeekerRoute = readHashRoute('#/lowongan?q=Analis&ai=1');
assert.equal(aiSeekerRoute.kind, 'portal');
if (aiSeekerRoute.kind === 'portal') {
  assert.equal(aiSeekerRoute.view, 'lowongan');
  assert.equal(aiSeekerRoute.query, 'Analis');
  assert.equal(aiSeekerRoute.path, '/lowongan?q=Analis&ai=1');
  assert.equal(new URLSearchParams(aiSeekerRoute.path.split('?')[1] ?? '').get('ai'), '1');
}

const { encodeQrMatrix } = await import('../frontend/src/components/QrMatrix.tsx');
assert.deepEqual(encodeQrMatrix('   '), []);

const demoQrisPayload = '00020101021226580016ID.CO.TALENTGAGE.WWW011893600000000000000153033605405543905802ID5910TALENTGAGE6007BANDUNG6304ABCD';
const qrMatrix = encodeQrMatrix(demoQrisPayload);
const qrSize = qrMatrix.length;
assert.ok(qrSize >= 25, `Expected QR size >= 25, got ${qrSize}`);
assert.equal((qrSize - 17) % 4, 0, `QR size ${qrSize} must match 4*V + 17`);
for (const row of qrMatrix) {
  assert.equal(row.length, qrSize, 'QR matrix must be square');
}

function assertFinderPattern(matrix: boolean[][], topRow: number, leftCol: number) {
  for (let dr = 0; dr < 7; dr++) {
    for (let dc = 0; dc < 7; dc++) {
      const isOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      const expected = isOuter || isCenter;
      assert.equal(
        matrix[topRow + dr][leftCol + dc],
        expected,
        `Finder mismatch at (${topRow + dr}, ${leftCol + dc})`,
      );
    }
  }
}

assertFinderPattern(qrMatrix, 0, 0);
assertFinderPattern(qrMatrix, 0, qrSize - 7);
assertFinderPattern(qrMatrix, qrSize - 7, 0);

// 6. Verify portal-catalog.json coverage and referential integrity
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = path.join(rootDir, 'frontend', 'public', 'data', 'portal-catalog.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as {
  companies: Array<{ id: string }>;
  jobs: Array<{ id: string; company: string; regionId: string }>;
};

const companyIds = new Set(catalog.companies.map(company => company.id));
const jobRegions = new Set(catalog.jobs.map(job => job.regionId));

for (const region of REGIONS) {
  assert.ok(
    jobRegions.has(region.id),
    `Region ${region.id} (${region.name}) is missing from portal-catalog.json jobs`,
  );
}
for (const job of catalog.jobs) {
  assert.ok(
    companyIds.has(job.company),
    `Job ${job.id} references unknown company ${job.company}`,
  );
}

// 7. Verify real_companies_jabar.json coverage and referential integrity
const realCatalogPath = path.join(rootDir, 'data', 'portal', 'real_companies_jabar.json');
const realCatalogRaw = fs.readFileSync(realCatalogPath, 'utf8');
assert.equal(
  realCatalogRaw.includes('\u2014'),
  false,
  'real_companies_jabar.json must not contain em-dashes',
);
assert.equal(
  realCatalogRaw.includes('.test'),
  false,
  'real_companies_jabar.json must not contain .test domains',
);

const realCatalog = JSON.parse(realCatalogRaw) as {
  companies: Array<{
    id: string;
    regionId: string;
    description?: string;
    address?: string;
    email?: string;
    phone?: string;
    companySize?: string;
    industry?: string;
  }>;
  jobs: Array<{ id: string; companyId: string; regionId: string }>;
};

assert.equal(
  realCatalog.companies.length,
  51,
  `Expected 51 real companies, got ${realCatalog.companies.length}`,
);
assert.ok(
  realCatalog.jobs.length >= 54,
  `Expected >= 54 real jobs, got ${realCatalog.jobs.length}`,
);

for (const company of realCatalog.companies) {
  for (const field of ['address', 'email', 'phone', 'companySize', 'industry'] as const) {
    const value = company[field];
    assert.equal(
      typeof value === 'string' && value.trim().length > 0,
      true,
      `Company ${company.id} must have non-empty ${field}`,
    );
  }
  const sentences = (company.description ?? '')
    .split(/[.!?]+/)
    .map(part => part.trim())
    .filter(Boolean);
  assert.ok(
    sentences.length >= 2,
    `Company ${company.id} description must have at least 2 sentences`,
  );
}

const realCompanyIds = new Set(realCatalog.companies.map(company => company.id));
const realJobRegions = new Set(realCatalog.jobs.map(job => job.regionId));

for (const region of REGIONS) {
  assert.ok(
    realJobRegions.has(region.id),
    `Region ${region.id} (${region.name}) is missing from real_companies_jabar.json jobs`,
  );
}
for (const job of realCatalog.jobs) {
  assert.ok(
    realCompanyIds.has(job.companyId),
    `Real job ${job.id} references unknown company ${job.companyId}`,
  );
}

// 8. Anti-em-dash checks across key source files + asset checks for team portraits & icons
const antiEmDashFiles = [
  'frontend/src/PublicApp.tsx',
  'frontend/src/TeamPage.tsx',
  'frontend/src/team.css',
  'frontend/src/components/GagiChatWidget.tsx',
  'frontend/src/WorkerExplorer.tsx',
  'data/portal/real_companies_jabar.json',
  'scripts/start_public_demo.sh',
  'tests/test_portal_logic.ts',
];

for (const relativePath of antiEmDashFiles) {
  const fullPath = path.join(rootDir, relativePath);
  assert.equal(fs.existsSync(fullPath), true, `Expected file to exist: ${relativePath}`);
  const content = fs.readFileSync(fullPath, 'utf8');
  assert.equal(
    content.includes('\u2014'),
    false,
    `${relativePath} must not contain em-dashes (U+2014)`,
  );
}

const teamPortraits = [
  'dr-muh-asriadi.jpg',
  'juan-rezel.jpg',
  'ghassan-ariq.jpg',
  'mursyid-daniswara.jpg',
];
for (const portrait of teamPortraits) {
  const portraitPath = path.join(rootDir, 'frontend', 'public', 'team', portrait);
  assert.equal(fs.existsSync(portraitPath), true, `Missing team portrait: ${portrait}`);
  const stat = fs.statSync(portraitPath);
  assert.ok(
    stat.size > 0 && stat.size < 250 * 1024,
    `Team portrait ${portrait} size ${stat.size} must be > 0 and < ${250 * 1024} bytes`,
  );
}

const aiIcons = [
  'antigravity.svg',
  'claude.svg',
  'deepseek.svg',
  'gemini.svg',
  'openai.svg',
  'openrouter.svg',
];
for (const icon of aiIcons) {
  const iconPath = path.join(rootDir, 'frontend', 'public', 'icons', 'ai', icon);
  assert.equal(fs.existsSync(iconPath), true, `Missing AI SVG icon: ${icon}`);
}

const paymentIcons = [
  'bca.svg',
  'bjb.svg',
  'bni.svg',
  'bri.svg',
  'dana.svg',
  'gopay.svg',
  'mandiri.svg',
  'mastercard.svg',
  'ovo.svg',
  'permata.svg',
  'qris.svg',
  'shopeepay.svg',
  'visa.svg',
];
for (const icon of paymentIcons) {
  const iconPath = path.join(rootDir, 'frontend', 'public', 'icons', 'payments', icon);
  assert.equal(fs.existsSync(iconPath), true, `Missing payment SVG icon: ${icon}`);
}

console.log(
  `Portal logic checks passed (${REGIONS.length} regions, ${catalog.jobs.length} snapshot jobs, ${realCatalog.jobs.length} real jobs, ${realCatalog.companies.length} real companies).`,
);
