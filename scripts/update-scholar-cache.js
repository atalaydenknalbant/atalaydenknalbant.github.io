const fs = require("node:fs/promises");
const path = require("node:path");
const { fresh, isPublishedPaper, paperType, serpRequest, uniquePapers } = require('./publication-utils.cjs');

const authorId = "Mkpm2noAAAAJ";

const readCurrentCache = async (cachePath) => {
  try {
    const raw = await fs.readFile(cachePath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
};

const isFresh = (cache, now = Date.now()) => {
  if (!cache || cache.source === "manual") return false;

  return fresh(cache.updatedAt, now);
};

const sanitizeText = (value) => String(value || "").replace(/\u2026/g, "...");

const normalizeArticle = (article) => ({
  title: sanitizeText(article.title),
  year: sanitizeText(article.year),
  publication: sanitizeText(article.publication || article.journal || article.conference || article.book),
  publisher: sanitizeText(article.publisher),
  doi: sanitizeText(article.doi),
  link: sanitizeText(article.link) || 'https://scholar.google.com/citations?' +
    new URLSearchParams({ view_op: 'view_citation', user: authorId, citation_for_view: article.citation_id }),
  citationId: sanitizeText(article.citation_id),
  authors: sanitizeText(article.authors),
});

async function collectArticles(apiKey, request = serpRequest, force = false) {
  const articles = [];
  for (let start = 0; start < 2000; start += 100) {
    const params = { author_id: authorId, sort: 'pubdate', num: '100', start: String(start) };
    if (force) params.no_cache = 'true';
    const payload = await request(params, apiKey);
    if (!Array.isArray(payload.articles) || !payload.articles.length) throw new Error('Missing Scholar articles; existing cache retained');
    if (payload.articles.some(article => !article?.title || !article.citation_id))
      throw new Error("Invalid Scholar record; existing cache retained");
    articles.push(...payload.articles);
    if (!payload.serpapi_pagination?.next && !payload.serpapi_pagination?.next_link) {
      return uniquePapers(articles.map(normalizeArticle));
    }
  }
  throw new Error('Scholar pagination exceeded limit; existing cache retained');
}

const updateScholarCache = async ({
  directory = path.join(__dirname, ".."),
  apiKey = process.env.SERPAPI_KEY,
  request = serpRequest,
  force = process.env.SCHOLAR_REFRESH_FORCE === "true",
  now = new Date().toISOString(),
  summaryPath = process.env.GITHUB_STEP_SUMMARY,
} = {}) => {
  const cachePath = path.join(directory, "assets", "scholar-stats.json");
  const currentCache = await readCurrentCache(cachePath);
  const report = async (cache, message) => {
    if (summaryPath) await fs.appendFile(summaryPath,
      `${message} Published papers: ${cache?.paperCount ?? 'unknown'}. Preprints: ${cache?.preprintCount ?? 0}.\n`);
  };

  if (!force && (isFresh(currentCache, Date.parse(now)) || fresh(currentCache?.lastAttemptAt, Date.parse(now)))) {
    console.log("Scholar cache is newer than five days. No SerpApi request made.");
    await report(currentCache, '5 day cache guard: 0 author API requests.');
    return;
  }

  if (!apiKey) {
    throw new Error("SERPAPI_KEY is not set.");
  }

  let papers;
  try { papers = await collectArticles(apiKey, request, force); }
  catch {
    if (force) throw new Error('Fresh Scholar lookup failed; previous cache retained.');
    if (!Array.isArray(currentCache?.papers)) throw new Error('Scholar unavailable and no usable cache');
    await fs.writeFile(cachePath, JSON.stringify({ ...currentCache, lastAttemptAt: now }, null, 2) + '\n');
    console.warn('SerpApi refresh failed. Existing papers retained; retry after 5 days.');
    await report(currentCache, 'SerpApi refresh failed; previous cache retained.');
    return;
  }

  const nextCache = {
    updatedAt: now,
    source: "serpapi_google_scholar_author",
    paperCount: papers.filter(isPublishedPaper).length,
    preprintCount: papers.filter(p => paperType(p) === 'preprint').length,
    papers,
  };

  await fs.writeFile(cachePath, `${JSON.stringify(nextCache, null, 2)}\n`, "utf8");
  console.log(`Scholar cache updated with ${papers.length} papers.`);
  await report(nextCache, 'Publication count checked through SerpApi.');
};

module.exports = { collectArticles, isFresh, updateScholarCache };
if (require.main === module) updateScholarCache().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
