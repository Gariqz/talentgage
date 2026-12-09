export type CompanyRecord = {
  id: string;
  name: string;
  city: string;
  regionId: string;
  sector: string;
  description: string;
};

export type JobRecord = {
  id: string;
  title: string;
  company: string;
  city: string;
  regionId: string;
  education: string;
  experience: string;
  salary: readonly [number, number] | null;
  description: string;
  task: string;
};

export type PortalCatalog = {
  status: string;
  sourceNote: string;
  companies: CompanyRecord[];
  jobs: JobRecord[];
};

const CATALOG_URL = '/data/portal-catalog.json';
const MAX_CATALOG_BYTES = 2_000_000;

let cached: PortalCatalog | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength && !!value.trim();
}

function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9-]+$/.test(value) && value.length <= 128;
}

function isValidSalary(value: unknown): value is readonly [number, number] | null {
  if (value === null) return true;
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [min, max] = value;
  return (
    typeof min === 'number' &&
    typeof max === 'number' &&
    Number.isSafeInteger(min) &&
    Number.isSafeInteger(max) &&
    min >= 0 &&
    min <= max
  );
}

function isCompanyRecord(value: unknown): value is CompanyRecord {
  return (
    isRecord(value) &&
    isValidSlug(value.id) &&
    isNonEmptyString(value.name, 160) &&
    isNonEmptyString(value.city, 120) &&
    isNonEmptyString(value.regionId, 16) &&
    isNonEmptyString(value.sector, 120) &&
    isNonEmptyString(value.description, 1000)
  );
}

function isJobRecord(value: unknown, companyIds: Set<string>): value is JobRecord {
  return (
    isRecord(value) &&
    isValidSlug(value.id) &&
    isNonEmptyString(value.title, 160) &&
    typeof value.company === 'string' &&
    companyIds.has(value.company) &&
    isNonEmptyString(value.city, 120) &&
    isNonEmptyString(value.regionId, 16) &&
    isNonEmptyString(value.education, 64) &&
    isNonEmptyString(value.experience, 64) &&
    isValidSalary(value.salary) &&
    isNonEmptyString(value.description, 1500) &&
    isNonEmptyString(value.task, 1500)
  );
}

function parseCatalog(data: unknown): PortalCatalog {
  if (
    !isRecord(data) ||
    !isNonEmptyString(data.status, 64) ||
    !isNonEmptyString(data.sourceNote, 500) ||
    !Array.isArray(data.companies) ||
    data.companies.length === 0 ||
    data.companies.length > 500 ||
    !Array.isArray(data.jobs) ||
    data.jobs.length === 0 ||
    data.jobs.length > 2000
  ) {
    throw new Error('Data katalog portal tidak sesuai.');
  }

  const companyIds = new Set<string>();
  for (const item of data.companies) {
    if (!isCompanyRecord(item) || companyIds.has(item.id)) {
      throw new Error('Data perusahaan pada katalog tidak sesuai.');
    }
    companyIds.add(item.id);
  }

  const jobIds = new Set<string>();
  for (const item of data.jobs) {
    if (!isJobRecord(item, companyIds) || jobIds.has(item.id)) {
      throw new Error('Data lowongan pada katalog tidak sesuai.');
    }
    jobIds.add(item.id);
  }

  return data as PortalCatalog;
}

export function clearCatalogCache(): void {
  cached = null;
}

export async function loadPortalCatalog(signal?: AbortSignal): Promise<PortalCatalog> {
  if (cached) return cached;

  const response = await fetch(CATALOG_URL, { mode: 'same-origin', signal }).catch(() => {
    throw new Error('Katalog lowongan tidak dapat dimuat. Coba muat ulang halaman.');
  });

  if (!response.ok || Number(response.headers.get('content-length')) > MAX_CATALOG_BYTES) {
    throw new Error('Katalog lowongan tidak dapat dimuat. Coba muat ulang halaman.');
  }

  const data: unknown = await response.json().catch(() => {
    throw new Error('Data katalog lowongan tidak dapat dibaca.');
  });

  if (signal?.aborted) {
    throw new Error('Permintaan katalog dibatalkan.');
  }

  const catalog = parseCatalog(data);
  cached = catalog;
  return catalog;
}
