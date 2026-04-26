import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { POEMS, type Poem } from '../data/poems.js';
import { getHudPluginDir } from '../claude-config-dir.js';
import { dim, cyan } from './colors.js';

const POOL_SIZE = 100;

interface QuoteCache {
  currentIndex: number;
  selectedIndices: number[];
  sessionStart: number;
  lastUpdate: number;
  sourceFile?: string;
}

function getQuoteCachePath(): string {
  const homeDir = os.homedir();
  return path.join(getHudPluginDir(homeDir), '.quote-cache.json');
}

function loadQuoteCache(): QuoteCache {
  const cachePath = getQuoteCachePath();
  try {
    if (fs.existsSync(cachePath)) {
      const content = fs.readFileSync(cachePath, 'utf-8');
      const cache = JSON.parse(content) as QuoteCache;
      if (cache.selectedIndices && cache.selectedIndices.length > 0) {
        return cache;
      }
    }
  } catch {
    // Ignore errors
  }
  return { currentIndex: 0, selectedIndices: [], sessionStart: 0, lastUpdate: 0 };
}

function saveQuoteCache(cache: QuoteCache): void {
  const cachePath = getQuoteCachePath();
  try {
    fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2));
  } catch {
    // Ignore errors
  }
}

function shuffleArray<T>(array: T[], random: () => number): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function seededRandom(seed: number): () => number {
  let s = seed;
  return function(): number {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function loadCustomPoems(quoteFile: string): Poem[] | null {
  if (!quoteFile) return null;
  try {
    const resolved = path.resolve(quoteFile);
    if (!fs.existsSync(resolved)) return null;
    const content = fs.readFileSync(resolved, 'utf-8');
    const items = JSON.parse(content);
    if (!Array.isArray(items) || items.length === 0) return null;
    return items.filter((item: any) => item && typeof item.text === 'string').map((item: any) => ({
      text: String(item.text),
      author: item.author ? String(item.author) : '佚名',
      source: item.source ? String(item.source) : '',
    }));
  } catch {
    return null;
  }
}

function generateNewPool(count: number): number[] {
  const seed = Date.now();
  const random = seededRandom(seed);
  const allIndices = Array.from({ length: count }, (_, i) => i);
  const shuffled = shuffleArray(allIndices, random);
  return shuffled.slice(0, Math.min(POOL_SIZE, count));
}

function getNextPoem(poems: Poem[], cache: QuoteCache, sourceFile?: string): Poem {
  const needsRegen = cache.selectedIndices.length === 0
    || (sourceFile && cache.sourceFile !== sourceFile)
    || cache.selectedIndices.length > poems.length;

  if (needsRegen) {
    cache.selectedIndices = generateNewPool(poems.length);
    cache.currentIndex = 0;
    cache.sessionStart = Date.now();
    cache.sourceFile = sourceFile;
  }

  const poemIndex = cache.selectedIndices[cache.currentIndex];
  cache.currentIndex = (cache.currentIndex + 1) % cache.selectedIndices.length;
  cache.lastUpdate = Date.now();
  saveQuoteCache(cache);

  return poems[poemIndex % poems.length];
}

export function renderQuoteLine(quoteFile?: string): string | null {
  const cache = loadQuoteCache();

  const customPoems = quoteFile ? loadCustomPoems(quoteFile) : null;
  const poems = customPoems ?? POEMS;
  const sourceFile = quoteFile || undefined;

  const poem = getNextPoem(poems, cache, sourceFile);

  const quoteText = cyan(`"${poem.text}"`);
  const authorText = poem.author || poem.source
    ? dim(`—— ${poem.author}${poem.source ? `《${poem.source}》` : ''}`)
    : '';

  return authorText ? `${quoteText} ${authorText}` : quoteText;
}
