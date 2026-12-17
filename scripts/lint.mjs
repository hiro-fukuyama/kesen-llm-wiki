import { loadCollection, extractWikiLinks } from './lib.mjs';

const pages = loadCollection('wiki');
const sources = loadCollection('sources');
const errors = [];
const warnings = [];
const pageSlugs = new Set();
const sourceSlugs = new Set(sources.map((s) => s.data.slug));
const validTypes = new Set(['region', 'place', 'person', 'organization', 'event', 'concept', 'topic', 'timeline', 'source-note']);
const validStatus = new Set(['seed', 'draft', 'reviewed', 'stale']);
const today = new Date().toISOString().slice(0, 10);

for (const source of sources) {
  for (const field of ['title', 'slug', 'publisher', 'accessed']) {
    if (!source.data[field]) errors.push(`source ${source.file}: missing ${field}`);
  }
}

const inbound = new Map();
for (const page of pages) {
  const d = page.data;
  for (const field of ['title', 'slug', 'type', 'status', 'updated', 'summary']) {
    if (!d[field]) errors.push(`wiki ${page.file}: missing ${field}`);
  }
  if (pageSlugs.has(d.slug)) errors.push(`duplicate slug: ${d.slug}`);
  pageSlugs.add(d.slug);
  if (d.type && !validTypes.has(d.type)) errors.push(`${d.slug}: invalid type ${d.type}`);
  if (d.status && !validStatus.has(d.status)) errors.push(`${d.slug}: invalid status ${d.status}`);
  if (!Array.isArray(d.sources) || d.sources.length === 0) {
    if (d.status === 'reviewed') errors.push(`${d.slug}: reviewed page must have sources`);
    else warnings.push(`${d.slug}: no sources yet`);
  } else {
    for (const source of d.sources) {
      if (!sourceSlugs.has(source)) errors.push(`${d.slug}: missing source card ${source}`);
    }
  }
  if (d.type === 'topic') {
    if (!d.review_by && !d.valid_until) errors.push(`${d.slug}: topic needs review_by or valid_until`);
    const due = d.review_by || d.valid_until;
    if (due && due < today) warnings.push(`${d.slug}: topic review date passed (${due})`);
  }
  for (const link of extractWikiLinks(page.body)) {
    inbound.set(link.slug, (inbound.get(link.slug) || 0) + 1);
  }
}

for (const page of pages) {
  for (const link of extractWikiLinks(page.body)) {
    if (!pageSlugs.has(link.slug)) warnings.push(`${page.data.slug}: seed link to missing page ${link.slug}`);
  }
  if (!inbound.get(page.data.slug) && page.data.slug !== 'kesen-region') {
    warnings.push(`${page.data.slug}: orphan page (no inbound links)`);
  }
}

for (const warning of warnings) console.warn(`WARN ${warning}`);
if (errors.length) {
  for (const error of errors) console.error(`ERROR ${error}`);
  process.exit(1);
}
console.log(`Lint passed: ${pages.length} pages, ${sources.length} sources, ${warnings.length} warnings`);
