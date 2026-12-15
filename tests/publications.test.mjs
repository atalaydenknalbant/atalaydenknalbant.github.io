import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { fresh, isPublishedPaper, paperType, uniquePapers, publicUrl, publisherMetadata } = require('../scripts/publication-utils.cjs');
const { collectArticles, isFresh, updateScholarCache } = require('../scripts/update-scholar-cache.js');
const { renderHtml, enrich, syncPublications, samePaper } = require('../scripts/update-publications.js');
const sharp = require('sharp');
const now = '2026-09-07T10:00:00.000Z';
const paper = { citationId: 'author:new', title: 'New segmentation study', publication: 'IEEE Conference 2026', year: '2026', link: 'https://scholar.google.com/citations?citation_for_view=author:new' };
const { load } = require('cheerio');
const template = `<main>
  <section id="publications"><!-- AUTO-PUBLICATIONS:START --><!-- AUTO-PUBLICATIONS:END --></section>
  <section id="preprints"><!-- AUTO-PREPRINTS:START --><!-- AUTO-PREPRINTS:END --></section>
  <p>Keep curated content</p>
</main>`;

test('publication filtering excludes arXiv and unpublished records', () => {
  assert.ok(isPublishedPaper(paper));
  for (const publication of ['arXiv:123', 'bioRxiv preprint', 'Doctoral thesis', 'Working paper', '']) assert.equal(isPublishedPaper({ ...paper, publication }), false);
  assert.equal(isPublishedPaper({ ...paper, link: 'https://arxiv.org/abs/123' }), false);
});
test('5 day freshness includes future clock protection', () => {
  assert.ok(fresh('2026-09-03T10:00:00Z', Date.parse(now)));
  assert.equal(fresh('2026-09-02T10:00:00Z', Date.parse(now)), false);
  assert.equal(fresh('2027-09-02T10:00:00Z', Date.parse(now)), false);
});
test('SerpApi cache remains fresh for 5 days, but manual counts require refresh', () => {
  const updatedAt = new Date().toISOString();
  assert.equal(isFresh({ source: 'serpapi_google_scholar_author', updatedAt }), true);
  assert.equal(isFresh({ source: 'manual', updatedAt }), false);
  assert.equal(isFresh({ source: 'serpapi_google_scholar_author', updatedAt: new Date(Date.now() - 6 * 86400000).toISOString() }), false);
});
test('missing identifiers do not make unrelated papers duplicates', () => {
  assert.equal(samePaper({ title: 'Study A' }, { title: 'Study B' }), false);
});
test('pagination and duplicate titles do not inflate the count', async () => {
  const offsets = [];
  const papers = await collectArticles('test', async params => {
    offsets.push(params.start);
    return params.start === '0' ? { articles: [{ ...paper, citation_id: 'a' }], serpapi_pagination: { next: 'unused' } }
      : { articles: [{ ...paper, citation_id: 'b' }, { ...paper, title: 'Other study', citation_id: 'c' }, { ...paper, title: 'Preprint', publication: 'arxiv', citation_id: 'd' }] };
  });
  assert.deepEqual(offsets, ['0', '100']);
  assert.equal(papers.length, 3);
  assert.equal(papers.filter(isPublishedPaper).length, 2);
  assert.equal(paperType(papers[2]), 'preprint');
  await assert.rejects(collectArticles('test', async () => ({})), /Missing/);
});
test('HTML rendering is idempotent, escaped and preserves curated content', () => {
  const html = renderHtml(template, [{ ...paper, title: '<script>alert(1)</script>', description: '<img src=x onerror=bad>' }]);
  assert.equal(renderHtml(html, [{ ...paper, title: '<script>alert(1)</script>', description: '<img src=x onerror=bad>' }]), html);
  assert.ok(html.includes('Keep curated content'));
  assert.equal((html.match(/data-publication-id=/g) || []).length, 1);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img src=x'));
  assert.throws(() => renderHtml('<main/>', []), /markers/);
});
test('URL and metadata parsing reject active URLs and prefer real figure candidates', () => {
  for (const url of ['javascript:alert(1)', 'file:///secret', 'http://example.com', 'https://user:pass@example.com', 'https://localhost/', 'https://example.com:8443']) assert.equal(publicUrl(url), '');
  const meta = publisherMetadata('<meta property="og:image" content="/logo.png"><figure><img src="/fig1.png"></figure><meta name="citation_doi" content="10.1/test">', 'https://publisher.example/paper');
  assert.deepEqual(meta.images, ['https://publisher.example/fig1.png']);
  assert.equal(meta.doi, '10.1/test');
  assert.ok(samePaper({ ...paper, doi: '10.1/X' }, { citationId: 'different', title: 'Other title', doi: 'https://doi.org/10.1/x' }));
});
test('citation enrichment downloads a validated figure and uses source description', async () => {
  const bytes = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#4499aa' } }).png().toBuffer();
  let saved = false;
  const result = await enrich(paper, null, { now, request: async () => ({ citation: { title: paper.title, conference: paper.publication, link: 'https://publisher.example/study', description: '<p>Actual abstract.</p>', authors: 'A. Author' } }),
    get: async url => url.endsWith('.png') ? { bytes, type: 'image/png', url } : { bytes: Buffer.from('<figure><img src="/figure.png"></figure>'), type: 'text/html', url },
    saveImage: async image => { saved = (await sharp(image).metadata()).format === 'webp'; return 'assets/publications/abc.webp'; } });
  assert.ok(saved);
  assert.equal(result.description, 'Actual abstract.');
  assert.equal(result.authors, 'A. Author');
  assert.equal(result.imageStatus, 'downloaded');
});
test('blocked publisher retains citation and link without a broken figure', async () => {
  const result = await enrich(paper, { ...paper, detailsFetchedAt: now, publisherUrl: 'https://publisher.example/study' }, {
    now, request: async () => { throw new Error('Should not call'); }, get: async () => { throw new Error('403'); },
  });
  assert.equal(result.imageStatus, 'unavailable');
  const doc = load(renderHtml(template, [result]));
  assert.equal(doc('figure').length, 0);
  assert.equal(doc('h3 a').attr('href'), 'https://publisher.example/study');
  assert.equal(doc('[data-cite]').length, 1);
});

async function fixture(fn) {
  const directory = await mkdtemp(join(tmpdir(), 'portfolio-publications-'));
  try {
    await mkdir(join(directory, 'assets'));
    await writeFile(join(directory, 'index.html'), template);
    await writeFile(join(directory, 'assets/publications.json'), JSON.stringify({ papers: [{ citationId: 'old', title: 'Curated', curated: true }] }));
    await writeFile(join(directory, 'assets/scholar-stats.json'), JSON.stringify({ papers: [paper], paperCount: 1, updatedAt: now }));
    await fn(directory);
  } finally { await rm(directory, { recursive: true, force: true }); }
}
test('author refresh preserves papers on failure and respects both 5 day guards', async () => fixture(async directory => {
  const file = join(directory, 'assets/scholar-stats.json');
  const original = JSON.parse(await readFile(file));
  let calls = 0;
  const refresh = date => updateScholarCache({
    directory, now: date, summaryPath: null, apiKey: 'test',
    request: async () => {
      calls++;
      if (calls === 1) return { articles: [] };
      return { articles: [
        { ...paper, citation_id: 'author:1' },
        { title: 'Other study', publication: 'arXiv', citation_id: 'author:2' },
      ] };
    },
  });
  await refresh('2026-09-12T10:00:00Z');
  assert.deepEqual(JSON.parse(await readFile(file)).papers, original.papers);
  await refresh('2026-09-17T09:59:59Z');
  assert.equal(calls, 1);
  await refresh('2026-09-17T10:00:00Z');
  await refresh('2026-09-21T10:00:00Z');
  assert.equal(calls, 2);
  const updated = JSON.parse(await readFile(file));
  assert.equal(updated.paperCount, 1);
  assert.equal(updated.preprintCount, 1);
  assert.equal(updated.papers.length, 2);
}));

test('manual refresh bypasses both author caches without changing the scheduled guard', async () => fixture(async directory => {
  const file = join(directory, 'assets/scholar-stats.json');
  const requests = [];
  const options = {
    directory, now, summaryPath: null, apiKey: 'test',
    request: async params => {
      requests.push(params);
      return { articles: [{ ...paper, citation_id: paper.citationId }] };
    },
  };
  await updateScholarCache({ ...options, force: true });
  assert.equal(requests[0].no_cache, 'true');
  await updateScholarCache({ ...options, force: false });
  assert.equal(requests.length, 1);
  const saved = await readFile(file, 'utf8');
  await assert.rejects(updateScholarCache({
    ...options, force: true, request: async () => ({ articles: [] }),
  }), /Fresh Scholar lookup failed/);
  assert.equal(await readFile(file, 'utf8'), saved);
  await updateScholarCache({ ...options, force: false, now: '2026-09-12T10:00:00Z' });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].no_cache, undefined);
}));

test('new paper works even without count growth; repeated sync makes no requests or changes', async () => fixture(async directory => {
  let calls = 0;
  const options = { directory, now, request: async () => { calls++; return { citation: { title: paper.title, journal: paper.publication, description: 'Source abstract' } }; } };
  await syncPublications(options);
  const first = await readFile(join(directory, 'index.html'), 'utf8');
  const catalog = await readFile(join(directory, 'assets/publications.json'), 'utf8');
  await syncPublications(options);
  assert.equal(calls, 1);
  assert.equal(await readFile(join(directory, 'index.html'), 'utf8'), first);
  assert.equal(await readFile(join(directory, 'assets/publications.json'), 'utf8'), catalog);
  assert.ok(first.includes('New segmentation study'));
}));
test('citation errors retry only after 5 days and retain existing entries', async () => fixture(async directory => {
  let calls = 0;
  const options = { directory, now, request: async () => { calls++; throw new Error('Rate limit'); } };
  await syncPublications(options);
  await syncPublications(options);
  assert.equal(calls, 1);
  await syncPublications({ ...options, now: '2026-09-12T10:00:00.000Z' });
  assert.equal(calls, 2);
  const catalog = JSON.parse(await readFile(join(directory, 'assets/publications.json')));
  assert.equal(catalog.papers.length, 2);
}));
test('arXiv found only in citation details is kept under Preprints', async () => fixture(async directory => {
  const options = { directory, now, request: async () => ({ citation: { title: paper.title, journal: 'arXiv preprint', link: 'https://arxiv.org/abs/123' } }) };
  await syncPublications(options);
  let requests = 0;
  await syncPublications({ directory, now: '2026-09-14T10:00:00Z', request: async () => { requests++; } });
  assert.equal(requests, 0);
  const doc = load(await readFile(join(directory, 'index.html')));
  assert.equal(doc('#publications article').length, 0);
  assert.equal(doc('#preprints h3 a').attr('href'), 'https://arxiv.org/abs/123');
  const cache = JSON.parse(await readFile(join(directory, 'assets/scholar-stats.json')));
  assert.equal(cache.paperCount, 0);
  assert.equal(cache.preprintCount, 1);
}));

test('arXiv classification checks titles, venues, DOIs, publishers and URLs', () => {
  for (const info of [
    { title: 'New study (ArXiv)' }, { publication: 'arXiv:2512.12345' },
    { publisherUrl: 'https://arxiv.org/abs/123' }, { link: 'https://arxiv.org/pdf/123' },
    { doi: '10.48550/arXiv.123' }, { publisher: 'ARXIV' },
  ]) assert.equal(paperType({ ...paper, ...info }), 'preprint');
});

test('a matched published version wins regardless of listing order', () => {
  const preprint = { ...paper, publication: 'arXiv', citationId: 'other' };
  for (const pair of [[preprint, paper], [paper, preprint]]) {
    assert.deepEqual(uniquePapers(pair), [paper]);
    const doc = load(renderHtml(template, pair));
    assert.equal(doc('#publications article').length, 1);
    assert.equal(doc('#preprints article').length, 0);
  }
});

test('a listing without a venue waits for detail metadata instead of being lost', async () => fixture(async directory => {
  const papers = await collectArticles('test', async () => ({
    articles: [{ title: paper.title, citation_id: paper.citationId }],
  }));
  assert.equal(papers.length, 1);
  assert.equal(paperType(papers[0]), 'pending');
  assert.equal(load(renderHtml(template, papers))('article').length, 0);
  await writeFile(join(directory, 'assets/scholar-stats.json'), JSON.stringify({ papers }));
  await syncPublications({ directory, now, request: async () => ({
    citation: { title: paper.title, conference: 'Vision Conference', publication_date: '2026/12/15' },
  }) });
  const doc = load(await readFile(join(directory, 'index.html')));
  assert.equal(doc('#publications .venue').text(), 'Vision Conference');
  assert.equal(doc('#publications time').text(), '2026');
  assert.match(doc('#publications h3 a').attr('href'), /^https:\/\/scholar\.google\.com\/citations/);
}));

test('current catalog reproduces the CV with working navigation and no projects section', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const catalog = JSON.parse(await readFile(new URL('../assets/publications.json', import.meta.url)));
  assert.equal(renderHtml(html, catalog.papers), html);
  const doc = load(html);
  assert.equal(doc('.research-statement > p').length, 1);
  assert.equal(doc('aside #contact').length, 1);
  assert.equal(doc('section#contact').length, 0);
  assert.equal(doc('#education article').length, 4);
  assert.equal(doc('.orbit-label').length, 3);
  assert.equal(doc('#work, #all-projects, .project-card, .filter-bar').length, 0);
  const targets = doc('nav a').toArray().map(link => doc(link).attr('href'));
  assert.deepEqual(targets, ['#top', '#publications', '#education', '#experience', '#contact']);
  for (const target of targets) assert.equal(doc(target).length, 1);
});

test('a changed venue promotes a preprint and replaces stale links', async () => fixture(async directory => {
  const file = join(directory, 'assets/scholar-stats.json');
  const save = record => writeFile(file, JSON.stringify({ papers: [record] }));
  await save({ ...paper, publication: 'arXiv preprint arXiv:123' });
  await syncPublications({ directory, now, request: async () => ({ citation: { title: paper.title, link: 'https://arxiv.org/abs/123' } }) });
  const initial = load(await readFile(join(directory, 'index.html')));
  assert.equal(initial('#preprints article').length, 1);
  await save({ ...paper, citationId: 'journal:published', year: '2027' });
  let calls = 0;
  const options = { directory, now, request: async () => {
    calls++;
    return { citation: { title: paper.title, journal: 'Journal of Vision', doi: '10.1234/final' } };
  } };
  await syncPublications(options);
  await syncPublications(options);
  const doc = load(await readFile(join(directory, 'index.html')));
  assert.equal(calls, 1);
  assert.equal(doc('#preprints article').length, 0);
  assert.equal(doc('#publications h3 a').attr('href'), 'https://doi.org/10.1234/final');
  assert.equal(doc('#publications article').length, 1);
  const cache = JSON.parse(await readFile(file));
  assert.equal(cache.paperCount, 1);
  assert.equal(cache.preprintCount, 0);
}));

test('rendering sorts curated and imported papers together without duplicates', () => {
  const curated = { ...paper, title: 'Older', year: '2024', citationId: 'older', curated: true, anchor: 'older', doi: '10.1000/test' };
  const newer = { ...paper, year: '2026', authors: 'Atalay Denknalbant, Coauthor' };
  const arxiv = { ...paper, title: 'Preprint study', citationId: 'arxiv', publication: 'arXiv' };
  const doc = load(renderHtml(template, [curated, newer, arxiv]));
  assert.deepEqual(doc('#publications h3').toArray().map(el => doc(el).text()), [newer.title, curated.title]);
  assert.equal(doc('#older h3 a').attr('href'), 'https://doi.org/10.1000/test');
  assert.equal(doc('#publications strong').text(), 'Atalay Denknalbant');
  assert.equal(doc('#preprints h3').text(), arxiv.title);
  assert.equal(doc('article').length, 3);
});
