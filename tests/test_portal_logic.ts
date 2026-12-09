// Run: node --experimental-strip-types tests/test_portal_logic.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
const realCatalog = JSON.parse(fs.readFileSync(realCatalogPath, 'utf8')) as {
  companies: Array<{ id: string; regionId: string }>;
  jobs: Array<{ id: string; companyId: string; regionId: string }>;
};

assert.ok(
  realCatalog.companies.length >= 50,
  `Expected >= 50 real companies, got ${realCatalog.companies.length}`,
);
assert.ok(
  realCatalog.jobs.length >= 54,
  `Expected >= 54 real jobs, got ${realCatalog.jobs.length}`,
);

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

console.log(
  `Portal logic checks passed (${REGIONS.length} regions, ${catalog.jobs.length} snapshot jobs, ${realCatalog.jobs.length} real jobs, ${realCatalog.companies.length} real companies).`,
);
