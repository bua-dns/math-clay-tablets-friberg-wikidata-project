// app.js (ESM) — Node 18+
//
// Fetches artifacts from CDLI filtered by collection and artifact type.
// Saves results in a file named after the collection.
//
// Examples:
//   node app.js
//   COLLECTION="Schøyen Collection, Oslo, Norway" ARTIFACT_TYPE="Tablet" node app.js
//   node app.js --collection="Schøyen Collection, Oslo, Norway" --artifactType="Tablet" --limit=200

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'fs';
import { dirname, join } from 'path';

// ─────────────────────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────────────────────
const BASE_URL = 'https://cdli.earth/search';

const DEFAULTS = {
  collection: 'Schøyen Collection, Oslo, Norway',
  artifact_type: 'Tablet',
  limit: 200,
  maxPages: 2000,
  requestDelayMs: 250,
  outputDir: './inspection',
};

// ─────────────────────────────────────────────────────────────────────────────
// CLI/env overrides
// ─────────────────────────────────────────────────────────────────────────────
function getArg(flag) {
  const idx = process.argv.findIndex(a => a === `--${flag}` || a.startsWith(`--${flag}=`));
  if (idx === -1) return undefined;
  const a = process.argv[idx];
  if (a.includes('=')) return a.split('=').slice(1).join('=');
  const next = process.argv[idx + 1];
  if (next && !next.startsWith('--')) return next;
  return true;
}

const CONFIG = {
  collection: getArg('collection') ?? process.env.COLLECTION ?? DEFAULTS.collection,
  artifact_type: getArg('artifactType') ?? process.env.ARTIFACT_TYPE ?? DEFAULTS.artifact_type,
  limit: Number(getArg('limit') ?? process.env.LIMIT ?? DEFAULTS.limit) || DEFAULTS.limit,
  maxPages: Number(getArg('maxPages') ?? process.env.MAX_PAGES ?? DEFAULTS.maxPages) || DEFAULTS.maxPages,
  requestDelayMs: Number(getArg('delay') ?? process.env.DELAY_MS ?? DEFAULTS.requestDelayMs) || DEFAULTS.requestDelayMs,
  outputDir: getArg('outputDir') ?? process.env.OUTPUT_DIR ?? DEFAULTS.outputDir,
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise(res => setTimeout(res, ms));

function ensureDirFor(filePath) {
  mkdirSync(dirname(filePath), { recursive: true });
}

// Generate safe filename based on collection name
function collectionToFilename(collectionName) {
  return collectionName
    .normalize('NFKD')                // remove accents like ø
    .replace(/[\u0300-\u036f]/g, '')  // strip diacritics
    .replace(/[^a-zA-Z0-9]+/g, '_')   // replace non-alphanumerics with _
    .replace(/^_+|_+$/g, '')          // trim leading/trailing underscores
    + '.json';
}

// Determine output path
const FILE_PATH = join(CONFIG.outputDir, collectionToFilename(CONFIG.collection));

function saveDataIncrementally(newData, isFirstPage = false) {
  ensureDirFor(FILE_PATH);

  let allData = [];
  if (!isFirstPage && existsSync(FILE_PATH)) {
    try {
      const existing = readFileSync(FILE_PATH, 'utf-8');
      allData = JSON.parse(existing);
      if (!Array.isArray(allData)) allData = [];
    } catch {
      allData = [];
    }
  }

  if (!Array.isArray(newData)) {
    if (Array.isArray(newData?.data)) newData = newData.data;
    else newData = [newData];
  }

  allData.push(...newData);
  writeFileSync(FILE_PATH, JSON.stringify(allData, null, 2), 'utf-8');
  return allData.length;
}

function buildUrl(page) {
  const params = new URLSearchParams({
    collection: CONFIG.collection,
    artifact_type: CONFIG.artifact_type,
    limit: String(CONFIG.limit),
    page: String(page),
  });
  return `${BASE_URL}?${params.toString()}`;
}

async function fetchPage(page) {
  const url = buildUrl(page);
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    redirect: 'follow',
  });

  // Graceful stop: 404 => no more pages
  if (res.status === 404) return null;

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }

  const data = await res.json();
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return data ? [data] : [];
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────
async function fetchAllFilteredArtifacts() {
  console.log('──────────────────────────────────────────────');
  console.log('CDLI filtered fetch starting…');
  console.log(`Collection     : ${CONFIG.collection}`);
  console.log(`Artifact Type  : ${CONFIG.artifact_type}`);
  console.log(`Page Size      : ${CONFIG.limit}`);
  console.log(`Max Pages      : ${CONFIG.maxPages}`);
  console.log('Output         :', FILE_PATH);
  console.log('──────────────────────────────────────────────');

  let totalItems = 0;
  let page = 1;

  while (true) {
    if (page > CONFIG.maxPages) {
      console.warn(`Reached maxPages=${CONFIG.maxPages}. Stopping.`);
      break;
    }

    try {
      const items = await fetchPage(page);

      if (items === null) { // 404 => end of results
        console.log(`Page ${page}: no more pages (404). Done.`);
        break;
      }

      if (!items || items.length === 0) {
        console.log(`Page ${page}: 0 items. Done.`);
        break;
      }

      totalItems = saveDataIncrementally(items, page === 1);
      console.log(`Page ${page}: fetched ${items.length} (total saved: ${totalItems})`);

      page += 1;

      if (CONFIG.requestDelayMs > 0) {
        await sleep(CONFIG.requestDelayMs);
      }
    } catch (err) {
      console.error(`Page ${page} failed: ${err.message}`);
      throw err;
    }
  }

  return totalItems;
}

// ─────────────────────────────────────────────────────────────────────────────
try {
  const total = await fetchAllFilteredArtifacts();
  console.log('──────────────────────────────────────────────');
  console.log('Fetch completed successfully.');
  console.log(`Saved to: ${FILE_PATH}`);
  console.log(`Total items fetched: ${total}`);
  console.log('──────────────────────────────────────────────');
} catch (error) {
  console.error('Fatal error:', error);
  process.exitCode = 1;
}
