import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { loadCatalog } from '../scripts/catalog-data.mjs';
import { groupPoets } from '../scripts/poets.mjs';
import { renderHome, renderPoem } from '../scripts/templates.mjs';
import { associatedPlaces, filterPoems, placeCounts, readingLanguages, recordedYearRanges, yearRangeCounts } from '../src/catalog.mjs';

const port = 43817;
const base = `http://127.0.0.1:${port}/ai-poems/`;
let server, browser;
const poems = await loadCatalog();
const feedUpdates = JSON.parse(await readFile(new URL('../content/updates.json', import.meta.url), 'utf8'));
const totalText = `${poems.length} poems found`;
before(async () => {
  server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Preview server did not start')), 5000);
    server.stdout.on('data', () => { clearTimeout(timeout); resolve(); });
    server.on('exit', code => { clearTimeout(timeout); reject(new Error(`Preview server exited: ${code}`)); });
  });
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
});
after(async () => { await browser?.close(); server?.kill(); });

test('Tahirih-attributed Persian saqi-nama searches and renders its complete RTL reading', async () => {
  const poem = poems.find(item => item.id === 'tahirih-saqi-nama-1918');
  assert.ok(poem);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('ایاغی کرم کن');
  const count = filterPoems(poems, { query: 'ایاغی کرم کن' }).length;
  await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const result = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
  await result.waitFor();
  await result.click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'fa');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.match(await page.locator('.reader-byline').textContent(), /Attribution: Táhirih/);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false });
  const staticPage = await fallback.newPage();
  await staticPage.goto(`${base}poems/${poem.id}/`);
  assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('dir'), 'rtl');
  await fallback.close();
});

test('Source-reviewed Crapsey, Eguren, Liiv, Cavalcanti, Veintimilla, and Patkanian records render complete mobile readers', async () => {
  const ids = [
    'adelaide-crapsey-november-night-1922',
    'source-review-eguren-los-reyes-rojos',
    'source-review-liiv-ta-lendab-mesipuu-poole',
    'source-review-cavalcanti-perchio-non-spero',
    'dolores-veintimilla-quejas-1866',
    'raphael-patkanian-araxes-1881',
  ];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  for (const poem of selected) {
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), poem.title);
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('dir'), poem.direction);
    assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await page.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    const metadata = await page.locator('.context-card').textContent();
    for (const value of [poem.author, poem.country, poem.form, poem.language]) assert.ok(metadata.includes(value), `${poem.id}: ${value}`);
    assert.match(await page.locator('body').textContent(), /public domain in the United States.*check local law/s);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.getByRole('heading', { level: 1 }).textContent(), poem.title);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('dir'), poem.direction);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    const metadata = await staticPage.locator('.context-card').textContent();
    for (const value of [poem.author, poem.country, poem.form, poem.language]) assert.ok(metadata.includes(value), `${poem.id}: ${value}`);
    assert.match(await staticPage.locator('body').textContent(), /public domain in the United States.*check local law/s);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Carlos Pezoa 1912 poems support Spanish search and complete witness-specific static readers', async () => {
  const ids = ['el-perro-vagabundo', 'el-pintor-pereza', 'nada', 'el-organillo', 'pancho-y-tomas', 'alma-chilena']
    .map(key => `chile-pezoa-1912-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
    }
    const query = poem.title === 'Nada' ? poem.text.split('\n')[0] : poem.title;
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    const result = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
    await result.waitFor();
    await result.click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'es');
    assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await page.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'es');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.match(await staticPage.locator('body').textContent(), /Chile is an association through the poet/);
    if (poem.title === 'Alma chilena') {
      assert.match(await staticPage.locator('body').textContent(), /complete transcription of that witness, not a claim to the fullest authorial version/);
    }
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Lampman readings support search and complete 1888-witness static readers', async () => {
  const ids = [
    'recognized-lampman-1888-frogs',
    'recognized-lampman-1888-heat',
    'recognized-lampman-1888-morning-on-the-lievres',
  ];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  for (const poem of selected) {
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    for (const query of [poem.title, ...(poem.searchAliases || [])]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await page.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    if (poem.title === 'The Frogs') {
      assert.match(await page.locator('body').textContent(), /final six lines.*complete section V/s);
    }
    if (poem.title === 'Morning on the Lièvres') {
      assert.match(await page.locator('body').textContent(), /1888 heading reads.*plural.*search alias/s);
    }
  }
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  }
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Lampman’s 1894 Atlantic poem supports title-variant search and static reading', async () => {
  const poem = poems.find(item => item.id === 'recognized-lampman-1894-city-of-end-of-things');
  assert.ok(poem);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  for (const query of [poem.title, ...poem.searchAliases]) {
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    const result = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
    await result.waitFor();
    await result.click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await page.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.match(await page.locator('body').textContent(), /leafless tracts.*dismal tracts/s);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
  assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'en');
  assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await fallback.close();
});

test('Edward Thomas 1917 poems support mobile discovery and static readers', async () => {
  const ids = ['the-owl', 'in-memoriam', 'adlestrop', 'lights-out', 'aspens']
    .map(key => `edward-thomas-1917-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const aliases = ['Downhill I came hungry', 'The flowers left thick at nightfall', 'Yes I remember Adlestrop',
    'I must enter and leave alone', 'The aspens at the crossroads talk together'];
  const seed = { saved: ['old-pond-basho', 'obstfelder-1893-regn', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('English');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'English');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('English');
    for (const query of [poem.title, aliases[index]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'English', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      const result = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
      while (!await result.count() && await page.locator('#show-more').isVisible()) await page.locator('#show-more').click();
      assert.equal(await result.count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await page.locator('#original-panel .verse').evaluate(element => getComputedStyle(element).whiteSpace), 'pre-wrap');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'English');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[1]}/`);
  assert.match(await staticPage.locator('body').textContent(), /manuscript dated 6\.IV\.15.*heading and when are uncertain/s);
  await staticPage.goto(`${base}poems/${ids[2]}/`);
  assert.match(await staticPage.locator('body').textContent(), /1917 book opens 'Yes\. I remember'.*1920.*'Yes, I remember'/s);
  await staticPage.goto(`${base}poems/${ids[3]}/`);
  assert.match(await staticPage.locator('body').textContent(), /no comma after 'travellers'.*other editions differ/s);
  await staticPage.goto(`${base}poems/${ids[4]}/`);
  assert.match(await staticPage.locator('body').textContent(), /saw proofs.*does not prove.*every other sound/s);
  await fallback.close();
});

test('Obstfelder 1893 supports Norwegian mobile search and complete static readers', async () => {
  const ids = ['jeg-ser', 'navnlos', 'vaar', 'regn'].map(key => `obstfelder-1893-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const aliases = ['Jeg ser på den hvite himmel', 'Mørkets tåke senker seg', 'Vår', 'Zik zak'];
  const seed = { saved: ['old-pond-basho', 'koltsov-early-rye', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Norwegian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Norwegian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Norwegian');
    for (const query of [poem.title, aliases[index]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Norwegian', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      const result = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
      while (!await result.count() && await page.locator('#show-more').isVisible()) await page.locator('#show-more').click();
      assert.equal(await result.count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'nb');
    assert.equal(await page.locator('#original-panel .verse').evaluate(element => getComputedStyle(element).whiteSpace), 'pre-wrap');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Norwegian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-Norwegian a[href$="/poems/${poem.id}/"]`).count(), 1);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'nb');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  await staticPage.goto(`${base}poems/${ids[1]}/`);
  assert.match(await staticPage.locator('body').textContent(), /uncertain whether a stanza break.*without an inserted blank line/s);
  await staticPage.goto(`${base}poems/${ids[2]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Relative verse indentation.*interrupted words/s);
  await staticPage.goto(`${base}poems/${ids[3]}/`);
  assert.match(await staticPage.locator('body').textContent(), /repeated opening passage on p\. 75/);
  assert.match(await staticPage.locator('body').textContent(), /1892 Samtiden.*tik, tak.*regn, regn.*1893.*tik tak.*regn regn/s);
  await fallback.close();
});

test('Koltsov harvest and forest support mobile discovery and static readers', async () => {
  const ids = ['koltsov-harvest-1836', 'koltsov-forest-1838'];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const aliases = ['Красным полымем', 'Что дремучий лес'];
  const seed = { saved: ['old-pond-basho', 'koltsov-early-rye', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Russian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Russian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Russian');
    for (const query of [poem.title, aliases[index]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Russian', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      const result = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
      while (!await result.count() && await page.locator('#show-more').isVisible()) await page.locator('#show-more').click();
      assert.equal(await result.count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ru');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Russian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-Russian a[href$="/poems/${poem.id}/"]`).count(), 1);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'ru');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  await staticPage.goto(`${base}poems/${ids[0]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Понесли ее.*1846.*Понесут ее.*Рожъ.*Рожь/s);
  await staticPage.goto(`${base}poems/${ids[1]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Pushkin epigraph, omitted.*подрезала.*1846.*дорезала/s);
  await fallback.close();
});

test('Koltsov early printings support mobile discovery, saved data and static readers', async () => {
  const ids = ['old-man', 'nightingale', 'rye', 'ploughman', 'reflection', 'peasant']
    .map(key => `koltsov-early-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const aliases = ['Оседлаю коня', 'Под моим окном', 'Спелым колосом',
    'Мать земля сырая', 'Сяду я за стол', 'Ведь весна на дворе'];
  const seed = { saved: ['old-pond-basho', 'russian-witness-pushkin-demons', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Russian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Russian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Russian');
    for (const query of [poem.title, aliases[index]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Russian', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ru');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Russian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-Russian a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'ru');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[3]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Я сам, друг, с тобою.*1846.*Я сам-друг с тобою/s);
  await staticPage.goto(`${base}poems/${ids[4]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Русская песня.*Всю размыкала/s);
  await fallback.close();
});

test('Russian anthology witnesses support mobile discovery, saved data and static readers', async () => {
  const ids = ['pushkin-winter-road', 'pushkin-demons', 'tyutchev-spring-waters', 'tyutchev-autumn',
    'tyutchev-murderously', 'tyutchev-last-love', 'lermontov-cliff'].map(key => `russian-witness-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const aliases = [
    'Сквозь волнистые туманы', 'Освещает снег летучий', 'Ещё в полях белеет снег',
    'Весь день стоит как бы хрустальный', 'Что сердцу нашему милей',
    'О, как на склоне наших лет', 'Ночевала тучка золотая',
  ];
  const seed = { saved: ['old-pond-basho', 'russian-first-pushkin-siberia', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Russian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Russian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Russian');
    for (const query of [poem.title, aliases[index]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Russian', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ru');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Russian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-Russian a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'ru');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[1]}/`);
  assert.match(await staticPage.locator('body').textContent(), /мрак летучий.*Озаряет снег.*Освещает снег.*printing error/s);
  await staticPage.goto(`${base}poems/${ids[3]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Прозрачный воздух.*1868.*Весь день стоит как бы хрустальный/s);
  await fallback.close();
});

test('Russian first printings support mobile discovery, saved data and static readers', async () => {
  const ids = ['fet-greeting', 'fet-whisper', 'tyutchev-russia', 'pushkin-siberia']
    .map(key => `russian-first-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const aliases = ['Рассказать, что солнце встало', 'Шёпот, робкое дыханье', 'Аршином общим не измерить', 'Во глубине сибирских руд'];
  const seed = { saved: ['old-pond-basho', 'recognized-housman-1914-athlete', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Russian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Russian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Russian');
    for (const query of [poem.title, aliases[index]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Russian', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ru');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Russian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-Russian a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'ru');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[1]}/`);
  assert.match(await staticPage.locator('body').textContent(), /1856.*Шёпот, робкое дыханье.*one work/s);
  await staticPage.goto(`${base}poems/${ids[3]}/`);
  assert.match(await staticPage.locator('body').textContent(), /No autograph survives.*Разбудит.*Пробудит/s);
  await fallback.close();
});

test('Housman readings support mobile search, saved state and static readers', async () => {
  const ids = ['loveliest', 'one-and-twenty', 'athlete', 'bredon-hill', 'wenlock', 'blue-hills', 'rue']
    .map(key => `recognized-housman-1914-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const aliases = [
    'cherry hung with snow', 'When I was one and twenty', 'The time you won your town the race',
    'In summertime on Bredon', 'On Wenlock Edge', 'blue remembered hills', 'golden friends I had',
  ];
  const seed = { saved: ['old-pond-basho', 'recognized-ady-1918-orizem', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('English');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'English');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('English');
    for (const query of [poem.title, aliases[index]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'English', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'en');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'English');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[2]}/`);
  assert.match(await staticPage.locator('body').textContent(), /its echoes.*no comma.*the echoes/s);
  await staticPage.goto(`${base}poems/${ids[3]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Breedon.*footnote is not a verse line/s);
  await fallback.close();
});

test('Ady’s Őrizem a szemed supports Hungarian mobile search and a static reader', async () => {
  const poem = poems.find(item => item.id === 'recognized-ady-1918-orizem');
  assert.ok(poem);
  const seed = { saved: ['old-pond-basho', 'recognized-elegies-egidius', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Hungarian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Hungarian');
  for (const query of ['Őrizem a szemed', 'Orizem a szemed', 'Már vénülő kezemmel']) {
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { language: 'Hungarian', query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
  }
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'hu');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, poem.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Hungarian');
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Hungarian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  assert.equal(await staticPage.locator(`#index-original-Hungarian a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
  assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'hu');
  assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
  assert.match(await staticPage.locator('body').textContent(), /1916 Nyugat.*not a facsimile.*Hatvany/s);
  assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await fallback.close();
});

test('historical elegies support mobile search, saved state and static readers', async () => {
  const ids = ['egidius', 'vondel-kinder-lijck', 'quevedo-amor-constante']
    .map(key => `recognized-elegies-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [
    ['Egidiuslied', 'Egidius waer bestu bleven', 'Gruuthuse II 98'],
    ['Kinder-lyck', 'Constantijntje', 'Joost van den Vondel'],
    ['Amor constante mas alla de la muerte', 'Cerrar podrá mis ojos la postrera', 'Francisco de Quevedo'],
  ];
  const seed = { saved: ['old-pond-basho', 'recognized-dutch-lyrics-hooft-grysaert', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Dutch');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Dutch');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: poem.language, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Dutch');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[0]}/`);
  assert.match(await staticPage.locator('body').textContent(), /abbreviates the final refrain.*21 lines.*Authorship is disputed/s);
  await staticPage.goto(`${base}poems/${ids[2]}/`);
  assert.match(await staticPage.locator('body').textContent(), /extra 'se'.*1648.*plural.*ceniça/s);
  await fallback.close();
});

test('Dutch lyrics support mobile search, saved state and static readers', async () => {
  const ids = ['hooft-grysaert', 'gezelle-ruischen', 'gezelle-dien-avond']
    .map(key => `recognized-dutch-lyrics-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [
    ['Ghesvvinde Grysaert', 'Gezwinde grijsaard', 'Pieter Corneliszoon Hooft'],
    ["O 't ruisen van het ranke riet", 'De Bedroefde', 'Guido Gezelle'],
    ['Dien avond en die roze', 'menig menig uur bij u', 'Guido Gezelle'],
  ];
  const seed = { saved: ['old-pond-basho', 'recognized-german-women-brun-chamounix', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Dutch');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Dutch');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Dutch');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Dutch', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'nl');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Dutch');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Dutch a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'nl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[1]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Homeric motto.*not part.*1903.*undated.*1858/s);
  await staticPage.goto(`${base}poems/${ids[2]}/`);
  assert.match(await staticPage.locator('body').textContent(), /first printed in 1863.*1862.*1879.*menig menig/s);
  await fallback.close();
});

test('German women poets support mobile search, saved state and static readers', async () => {
  const ids = ['brun-chamounix', 'guenderrode-die-eine-klage'].map(key => `recognized-german-women-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [['Chamounix beym Sonnenaufgange', 'Chamonix', 'Frederikke Brun'],
    ['Die eine Klage', 'Karoline von Guenderrode', 'Wer die tiefste aller Wunden']];
  const seed = { saved: ['world-rizal-farewell', 'recognized-norwegian-fjelli', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('German');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'German');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('German');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'German', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'de');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'German');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-German a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'de');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[0]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Metastasio motto and three prose notes.*26 lines.*20.*recast/s);
  await staticPage.goto(`${base}poems/${ids[1]}/`);
  assert.match(await staticPage.locator('body').textContent(), /suppressed.*larger contents.*incomplete.*four complete stanzas/s);
  await fallback.close();
});

test('Czech classics support mobile search, preference, saved state and static readers', async () => {
  const ids = ['vrchlicky-za-trochu-lasky', 'sladek-lesni-studanka', 'nemcova-zenam-ceskym']
    .map(key => `recognized-czech-classics-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [
    ['Za trochu lásky'.normalize('NFD'), 'Za trochu lasky', 'šel v ledu'],
    ['Lesní studánka', 'Lesni studanka', 'Znam kristalovou studanku'],
    ['Ženám českým'.normalize('NFD'), 'Zenam ceskym', 'Bozena Nemcova'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-norwegian-fjelli', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  const other = await context.newPage();
  await other.goto(base);
  await other.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Czech');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await other.waitForFunction(() => document.querySelector('[data-preferred-language]')?.value === 'Czech');
  await other.close();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Czech');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Czech');
    assert.match(await page.locator('#search-spelling-note').textContent(), /Czech searches preserve accents and carons/);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Czech', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'cs');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Czech');
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Czech');
  await page.getByLabel('Search the poetry library').fill('\u030c');
  await page.getByText('0 poems found', { exact: true }).waitFor();
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Czech a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'cs');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  assert.match(await staticPage.locator('body').textContent(), /signed 1843.*1891.*Jmenujme.*censorship-proof variant/s);
  await fallback.close();
});

test('Venezuela, Wales, and Czechia readings support original-language discovery and static reading', async () => {
  const ids = [
    'bello-el-anauco', 'bello-a-un-saman', 'bello-victoria-bailen',
    'davies-the-example', 'davies-in-may', 'davies-the-flood',
    'neruda-dedova-misa', 'neruda-vsim-jsem-byl-rad', 'neruda-nasel-jsem-se',
  ].map(key => `underrepresented-places-vwc-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [
    'El Anauco', 'A un Samán', 'Victoria de Bailén',
    'A Butterfly', 'In May', 'The Flood',
    'Dedova misa', 'Vsim jsem byl rad', 'Nasel jsem se',
  ];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: poem.language, query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    const result = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
    while (!await result.count() && await page.locator('#show-more').isVisible()) await page.locator('#show-more').click();
    assert.equal(await result.count(), 1, queries[index]);
    await result.click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[8]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Za zimy 1871.*not treated as the 1873 collection's publication year/);
  await fallback.close();
});

test('Czech search and poet directory distinguish letters without changing legacy names', async () => {
  const example = { ...poems[0], language: 'Czech', lang: 'cs', direction: 'ltr', authorOriginal: '', authorAliases: [], searchAliases: [], translations: [] };
  const sample = [
    { ...example, id: 'directory-czech-order', authorId: 'directory-czech-order', author: 'Řád Nový', title: 'First fixture', text: 'řád' },
    { ...example, id: 'directory-czech-glad', authorId: 'directory-czech-glad', author: 'Rád Nový', title: 'Second fixture', text: 'rád' },
    poems.find(poem => poem.id === 'recognized-czech-classics-nemcova-zenam-ceskym'),
    { ...example, id: 'directory-mixed-cs', authorId: 'directory-mixed-cs-es', author: 'Café', title: 'Third fixture', text: 'other' },
    { ...example, id: 'directory-mixed-es', authorId: 'directory-mixed-cs-es', author: 'Café', language: 'Spanish', lang: 'es', title: 'Fourth fixture', text: 'other' },
    poems.find(poem => poem.author === 'José Martí'),
  ];
  assert.ok(sample.every(Boolean));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route(base, route => route.fulfill({ contentType: 'text/html', body: renderHome(sample, '/ai-poems/') }));
  await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
  await page.goto(base);
  await page.getByText('6 poems found', { exact: true }).waitFor();
  const search = page.getByLabel('Search the poetry library');
  for (const [query, id] of [['řád', 'directory-czech-order'], ['r\u030ca\u0301d', 'directory-czech-order'], ['rád', 'directory-czech-glad']]) {
    await search.fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1, query);
  }
  await search.fill('');
  await page.locator('.poet-directory summary').click();
  const input = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  const visible = page.locator('.poet-list a:not([hidden])');
  assert.match(await page.locator('#poet-spelling-note').textContent(), /Czech-only entries preserve accents and carons/);
  for (const [query, name] of [['r\u030ca\u0301d novy\u0301', 'Řád Nový'], ['rád nový', 'Rád Nový'], ['Bozena Nemcova', 'Božena Němcová'], ['cafe', 'Café'], ['jose marti', 'José Martí']]) {
    await input.fill(query);
    assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), [name], query);
  }
  await input.fill('\u030c');
  assert.deepEqual((await visible.evaluateAll(links => links.map(link => link.dataset.author))).sort(), ['Café', 'José Martí'].sort());
  assert.match(await page.locator('#poet-count').textContent(), /^2 matches\.$/);
  await context.close();
});

test('Czech translation fixtures carry language tags in static and interactive readers', async () => {
  const original = poems.find(poem => poem.id === 'recognized-british-classics-davies-leisure');
  const fixture = { ...original, translations: [
    { language: 'Czech', title: 'Zkouška', text: 'Řád a láska', translator: 'Test fixture', rights: 'Test fixture', source: 'https://example.com/' },
  ] };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const url = `${base}poems/${fixture.id}/`;
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: renderPoem(fixture, poems, '/ai-poems/') }));
  await page.goto(url);
  assert.equal(await page.locator('#translations .verse').getAttribute('lang'), 'cs');
  await page.locator('#translation-select').selectOption('0');
  assert.equal(await page.locator('#translation-panel .verse').textContent(), 'Řád a láska');
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'cs');
  await context.close();
});

test('early Nynorsk classics support mobile search, saved state and static readers', async () => {
  const ids = ['gamle-norig', 'nordmannen', 'gamle-grendi', 'den-saerde', 'vaaren']
    .map(key => `recognized-nynorsk-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = ['Gamle Noreg', 'Mellom bakkar og berg', 'Gamle grenda', 'Den sårede', 'Våren'];
  const seed = { saved: ['recognized-norwegian-fjelli', 'world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
    }
    await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Norwegian');
    await page.getByRole('status').getByText('Language preference saved.').waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Norwegian');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'Norwegian', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'nn');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Norwegian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Norwegian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'nn');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  assert.match(await staticPage.locator('body').textContent(), /four glosses, not verse.*kralla.*Saagiddren.*Fivreld.*Eim/s);
  await fallback.close();
});

test('Norwegian classics support mobile search, preferences, saved state and static readers', async () => {
  const ids = ['pigen', 'foraaret', 'gyldenlak', 'vaarnat', 'digtets-aand', 'fjelli']
    .map(key => `recognized-norwegian-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = ['Pigen på Anatomikammeret', 'Til våren', 'Til min gyllenlakk', 'En vårnatt'.normalize('NFD'), 'Diktets ånd', 'Dei gamle fjella'];
  const seed = { saved: ['recognized-ukrainian-2-hymn', 'world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
    }
    await page.getByLabel('Preferred reading language', { exact: true }).selectOption(poem.language);
    await page.getByRole('status').getByText('Language preference saved.').waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: poem.language, query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    await page.waitForFunction(() => {
      const select = document.querySelector('[data-preferred-language]');
      return select && !select.disabled;
    });
    assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), poem.language);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Norwegian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Norwegian historical readings support mobile discovery and complete static readers', async () => {
  const ids = [
    'bjornson-jeg-vaelger-april', 'thoresen-jeg-har-sogt', 'krag-fandango',
    'bull-fra-mezzaninvinduet', 'bull-stenen', 'bull-metope', 'hamsun-skaergaardso',
  ].map(key => `norwegian-historical-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [
    'Jeg velger meg april', 'Jeg har søkt', 'Ikke janitscharmusik',
    'Samtidige i rummets bleke dage', 'Jeg var i den yderste evighed',
    'Dig vil jeg ømt i rytmer nagle fast', 'Skærgaardsøen',
  ];
  const seed = { saved: ['recognized-norwegian-fjelli', 'world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Norwegian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();

  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Norwegian');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'Norwegian', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    const result = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
    while (!await result.count() && await page.locator('#show-more').isVisible()) await page.locator('#show-more').click();
    assert.equal(await result.count(), 1, queries[index]);
    await result.click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'nb');
    assert.equal(await page.locator('#original-panel .verse').evaluate(element => getComputedStyle(element).whiteSpace), 'pre-wrap');
    assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await page.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Norwegian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'nb');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Danish and Norwegian poet-directory spelling preserves letter distinctions and legacy names', async () => {
  const example = { ...poems[0], direction: 'ltr', authorOriginal: '', authorAliases: [] };
  const sample = [
    { ...example, id: 'directory-da-a', authorId: 'directory-da-a', author: 'Åse Fjord', language: 'Danish', lang: 'da' },
    { ...example, id: 'directory-da-b', authorId: 'directory-da-b', author: 'Ase Fjord', language: 'Danish', lang: 'da' },
    { ...example, id: 'directory-nn-a', authorId: 'directory-nn-a', author: 'Åge Fjell', language: 'Norwegian', lang: 'nn' },
    { ...example, id: 'directory-nn-b', authorId: 'directory-nn-b', author: 'Age Fjell', language: 'Norwegian', lang: 'nn' },
    poems.find(poem => poem.author === 'José Martí'),
  ];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route(base, route => route.fulfill({ contentType: 'text/html', body: renderHome(sample, '/ai-poems/') }));
  await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
  await page.goto(base);
  await page.getByText('5 poems found', { exact: true }).waitFor();
  await page.locator('.poet-directory summary').click();
  const input = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  const visible = page.locator('.poet-list a:not([hidden])');
  assert.match(await page.locator('#poet-spelling-note').textContent(), /Danish-only and Norwegian-only entries/);
  for (const [query, expected] of [['a\u030ase', 'Åse Fjord'], ['ase', 'Ase Fjord'], ['a\u030age', 'Åge Fjell'], ['age', 'Age Fjell'], ['jose marti', 'José Martí']]) {
    await input.fill(query);
    assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), [expected]);
  }
  await input.fill('\u030a');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['José Martí']);
  await context.close();
});

test('Danish and Norwegian translation fixtures carry language tags in static and interactive readers', async () => {
  const original = poems.find(poem => poem.id === 'recognized-british-classics-davies-leisure');
  const fixture = { ...original, translations: [
    { language: 'Danish', title: 'Prøve', text: 'Blå himmel', translator: 'Test fixture', rights: 'Test fixture', source: 'https://example.com/' },
    { language: 'Norwegian', title: 'Prøve', text: 'Blå himmel', translator: 'Test fixture', rights: 'Test fixture', source: 'https://example.com/' },
  ] };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const url = `${base}poems/${fixture.id}/`;
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: renderPoem(fixture, poems, '/ai-poems/') }));
  await page.goto(url);
  assert.deepEqual(await page.locator('#translations .verse').evaluateAll(nodes => nodes.map(node => node.lang)), ['da', 'no']);
  for (const [index, lang] of ['da', 'no'].entries()) {
    await page.locator('#translation-select').selectOption(String(index));
    assert.equal(await page.locator('#translation-panel .verse').textContent(), 'Blå himmel');
    assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), lang);
  }
  await context.close();
});

test('additional Dutch classics support mobile search, saved state and static readers', async () => {
  const ids = ['ik-ween-om-bloemen', 'de-waterlelie'].map(key => `recognized-dutch-classics-2-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [
    ['Ik ween om bloemen in de knop gebroken', 'geblaerte'],
    ['De waterlelie', 'Ik heb de witte waterlelie lief', 'donker-koelen vijvergrond'],
  ];
  const seed = { saved: ['recognized-dutch-classics-het-schryverke', 'world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Dutch');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Dutch');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Dutch');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Dutch', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'nl');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Dutch');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Dutch a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'nl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('additional Swedish classics support mobile search, saved state and static readers', async () => {
  const ids = ['spelmannen', 'minnet', 'jag-har-dromt']
    .map(key => `recognized-swedish-classics-2-andersson-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [['Spelmannen', 'gravöl'], ['Minnet', 'Raiskis'], ['Jag har drömt'.normalize('NFD'), 'tjärnlanden'.normalize('NFD')]];
  const seed = { saved: ['recognized-world-classics-6-andersson-spelmans-jordafard', 'world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Swedish');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Swedish');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Swedish');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Swedish', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'sv');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Swedish');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Swedish a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'sv');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('central Greek classics support modern spelling search, saved state and static readers', async () => {
  const ids = ['city', 'barbarians'].map(id => `recognized-greek-classics-3-cavafy-${id}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [['Η πολις', 'Καινουριους'], ['Περιμενοντας τους βαρβαρους', 'συναθροισμένοι', 'σκαλιγμένα'.normalize('NFD')]];
  const seed = { saved: ['cavafy-1911-ithaka', 'recognized-greek-classics-2-cavafy-trojans', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Greek');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Greek');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Greek');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Greek', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'el');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Greek');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Greek a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'el');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('additional Greek classics support mobile search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-greek-classics-2-'));
  assert.equal(selected.length, 2);
  const queries = [['Τρωες', 'Ἀχιλλεὺς'], ['πρωτο σκαλι', 'ἀναιβῶ'.normalize('NFD')]];
  const seed = { saved: ['cavafy-1911-ithaka', 'recognized-hungarian-poems-kolcsey-hymnus', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Greek');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Greek');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Greek');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Greek', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'el');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Greek');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Greek a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'el');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('additional Hungarian poems support mobile search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-hungarian-poems-'));
  assert.equal(selected.length, 5);
  const queries = [
    ['Egy gondolat bant engemet', 'nyúgatig'],
    ['Foltamadott a tenger', 'fölűl'.normalize('NFD')],
    ['Az alfold', 'vadlúdak'],
    ['A Tisza', 'alkonyúlatánál'],
    ['Himnusz', "Tokaj'"],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-slovenian-classics-preseren-kam', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Hungarian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Hungarian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Hungarian');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Hungarian', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'hu');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Hungarian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Hungarian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'hu');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Slovenian classics support mobile search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-slovenian-classics-'));
  assert.equal(selected.length, 2);
  const queries = [
    ['Kam?', 'semtertje'],
    ['Slovo od mladosti', 'vender po tvoji temni'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-hungarian-classics-petofi-nemzeti-dal', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Slovenian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Slovenian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Slovenian');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Slovenian', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'sl');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Slovenian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Slovenian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'sl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Danish classics support mobile search, saved state and static readers', async () => {
  const ids = [
    'oehlenschlaeger-faedrelands-sang', 'andersen-danmark', 'andersen-jylland',
    'boennelycke-gaden', 'knudsen-se-nu-stiger-solen',
  ].map(id => `recognized-danish-classics-${id}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [
    ['Der er et yndigt land', 'Faedrelands-Sang'], ['I Danmark er jeg født', 'I Danmark er jeg fodt'],
    ['Jylland mellem tvende have', 'Runestav'], ['Sporvogn, der brummer', 'Vindver'],
    ['Se, nu stiger solen', 'Morgensang'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-slovenian-classics-preseren-kam', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Danish');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Danish');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Danish');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Danish', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'da');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Danish');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Danish a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'da');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Further Danish poems support mobile search, saved state and static readers', async () => {
  const ids = [
    'oehlenschlaeger-guldhornene', 'aakjaer-jens-vejmand', 'aakjaer-havren', 'ingemann-boernenes-julesang',
  ].map(id => `recognized-danish-poems-${id}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [
    ['Guldhornene', 'De higer og soger'], ['Jens Vejmand', 'Hvem sidder der bag skærmen'],
    ['Jeg er havren', 'Bøgetrær'], ['Børnenes Julesang', 'Julen har bragt velsignet bud'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-danish-classics-andersen-jylland', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Danish');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Danish');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Danish');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Danish', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'da');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Danish');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Danish a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'da');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${ids[2]}/`);
  assert.match(await staticPage.locator('body').textContent(), /Bøgetrær.*gi.*forstaa/s);
  await fallback.close();
});

test('Slovenian lyrics support mobile search, saved state and static readers', async () => {
  const ids = ['pod-oknom', 'prosnja', 'ukazi', 'k-slovesu', 'sila-spomina', 'izgubljena-vera', 'mornar']
    .map(id => `recognized-slovenian-lyrics-preseren-${id}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = [
    ['Pod oknam', 'Luna sije'], ['Prosnja', 'repetnic'], ['Ukazi', 'pokoren bit'],
    ['K slovesu', 'Bog te obar'], ['Sila spomina', 'tvoje srce me pogresa'],
    ['Zgubljena vera', 'Izgubljena vera'], ['Mornar', 'nezvesta bodi zdrava'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-slovenian-classics-preseren-kam', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Slovenian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Slovenian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Slovenian');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Slovenian', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'sl');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Slovenian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Slovenian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'sl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Hungarian classics support canonical mobile search, preference, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-hungarian-classics-'));
  assert.equal(selected.length, 3);
  const queries = [
    ['Szeptember vegen', 'o\u030bszbe'],
    ['Nemzeti dal', 'Eszküszünk'],
    ['Szozat', 'rendületlenűl'.normalize('NFD')],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-galician-classics-adios-rios', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  const other = await context.newPage();
  await other.goto(base);
  await other.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Hungarian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await other.waitForFunction(() => document.querySelector('[data-preferred-language]')?.value === 'Hungarian');
  await other.close();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Hungarian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Hungarian');
    assert.match(await page.locator('#search-spelling-note').textContent(), /Hungarian searches distinguish accented vowels/);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Hungarian', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'hu');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Hungarian');
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Hungarian');
  await page.getByLabel('Search the poetry library').fill('\u0301');
  await page.getByText('0 poems found', { exact: true }).waitFor();
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Hungarian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'hu');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Hungarian-only poet names distinguish accented vowels without changing mixed-language names', async () => {
  const example = { ...poems[0], language: 'Hungarian', lang: 'hu', direction: 'ltr', authorOriginal: '', authorAliases: [] };
  const sample = [
    { ...example, id: 'directory-hungarian-a', authorId: 'directory-hungarian-a', author: 'Kőrösi' },
    { ...example, id: 'directory-hungarian-b', authorId: 'directory-hungarian-b', author: 'Korosi' },
    poems.find(poem => poem.id === 'recognized-hungarian-classics-petofi-nemzeti-dal'),
    { ...example, id: 'directory-mixed-hu', authorId: 'directory-mixed', author: 'Café' },
    { ...example, id: 'directory-mixed-es', authorId: 'directory-mixed', author: 'Café', language: 'Spanish', lang: 'es' },
    poems.find(poem => poem.author === 'José Martí'),
  ];
  assert.ok(sample.every(Boolean));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route(base, route => route.fulfill({ contentType: 'text/html', body: renderHome(sample, '/ai-poems/') }));
  await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
  await page.goto(base);
  await page.getByText('6 poems found', { exact: true }).waitFor();
  await page.locator('.poet-directory summary').click();
  const input = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  const visible = page.locator('.poet-list a:not([hidden])');
  assert.match(await page.locator('#poet-spelling-note').textContent(), /Hungarian-only entries distinguish accented vowels/);
  await input.fill('Ko\u030bro\u0308si');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Kőrösi']);
  await input.fill('korosi');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Korosi']);
  await input.fill('Petofi Sandor');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Sándor Petőfi']);
  await input.fill('cafe');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Café']);
  assert.equal(await visible.getAttribute('data-search-language'), null);
  await input.fill('\u0301');
  assert.deepEqual((await visible.evaluateAll(links => links.map(link => link.dataset.author))).sort(), ['Café', 'José Martí'].sort());
  assert.match(await page.locator('#poet-count').textContent(), /^2 matches\.$/);
  await input.fill('jose marti');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['José Martí']);
  await context.close();
});

test('Hungarian translation fixtures carry language tags in static and interactive readers', async () => {
  const original = poems.find(poem => poem.id === 'recognized-british-classics-davies-leisure');
  const fixture = { ...original, translations: [
    { language: 'Hungarian', title: 'Próba', text: 'Kő és tűz', translator: 'Test fixture', rights: 'Test fixture', source: 'https://example.com/' },
  ] };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const url = `${base}poems/${fixture.id}/`;
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: renderPoem(fixture, poems, '/ai-poems/') }));
  await page.goto(url);
  assert.equal(await page.locator('#translations .verse').getAttribute('lang'), 'hu');
  await page.locator('#translation-select').selectOption('0');
  assert.equal(await page.locator('#translation-panel .verse').textContent(), 'Kő és tűz');
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'hu');
  await context.close();
});

test('British classics support mobile search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-british-classics-'));
  assert.equal(selected.length, 4);
  const queries = ['stand and stare', 'the old lost road through the woods', 'Our England is a garden', 'palms before my feet'];
  const seed = { saved: ['world-rizal-farewell', 'recognized-galician-classics-adios-rios', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Galician');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Galician');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('English');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'English', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'en');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Galician');
  await context.close();
  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('additional Ukrainian classics support mobile search, saved state and static readers', async () => {
  const selected = ['dosvitni', 'yak-dytynoyu', 'slovo', 'kamenyari', 'hymn']
    .map(key => poems.find(poem => poem.id === `recognized-ukrainian-2-${key}`));
  assert.ok(selected.every(Boolean));
  const queries = ['Досвітні вогні', 'Як дитиною, бувало', 'Слово моя ти єдиная зброє', 'Я бачив дивний сон', 'Вічний революціонер'];
  const seed = { saved: ['ukrainka-1892-contra-spem-spero', 'recognized-galician-2-xusticia', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Ukrainian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Ukrainian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Ukrainian');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'Ukrainian', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'uk');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Ukrainian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Ukrainian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'uk');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('additional Galician classics support mobile search, saved state and static readers', async () => {
  const selected = ['xusticia', 'pra-habana'].map(key => poems.find(poem => poem.id === `recognized-galician-2-${key}`));
  assert.ok(selected.every(Boolean));
  const queries = ['A xustiza pola man', 'Este vaise e aquel vaise'];
  const seed = { saved: ['recognized-galician-classics-adios-rios', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Galician');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Galician');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Galician');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'Galician', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'gl');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Galician');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Galician a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'gl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Pondal 1886 reading supports Galician search, source links and no-JavaScript readers', async () => {
  const poem = poems.find(item => item.id === 'pondal-queixumes-1886-mazarico');
  assert.ok(poem);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Galician');
  await page.getByLabel('Search the poetry library').fill('Ou mazarico que cantas');
  const count = filterPoems(poems, { language: 'Galician', query: 'Ou mazarico que cantas' }).length;
  await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'gl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  assert.equal(await staticPage.locator(`#index-original-Galician a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
  assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'gl');
  assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  await fallback.close();
});

test('Pondal Queixumes batch searches and renders all nine complete Galician readings', async () => {
  const ids = [
    'pondal-queixumes-1886-pol-o-baixo',
    'pondal-queixumes-1886-pois-eu-aborrezo',
    'pondal-queixumes-1886-podes-deter',
    'pondal-queixumes-1886-muitas-veces',
    'pondal-queixumes-1886-que-barba',
    'pondal-queixumes-1886-morrer-brando-leito',
    'pondal-queixumes-1886-africanas-prayas',
    'pondal-queixumes-1886-nhai-fonte',
    'pondal-queixumes-1886-camelle-baixos',
  ];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  for (const poem of selected) {
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Galician');
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { language: 'Galician', query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'gl');
    assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await page.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-Galician a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  }
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'gl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Galician classics support preference, canonical search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-galician-classics-'));
  assert.equal(selected.length, 3);
  const queries = [['Adiós ríos, adiós fontes', 'Miña terra'], ['Airiños, airiños, aires', 'airin\u0303os da min\u0303a terra'], ['Campanas de Bastavales', 'Cando vos oio tocar']];
  const seed = { saved: ['world-rizal-farewell', 'recognized-world-classics-8-castro-dicen', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  const other = await context.newPage();
  await other.goto(base);
  await other.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Galician');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await other.waitForFunction(() => document.querySelector('[data-preferred-language]')?.value === 'Galician');
  await other.close();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Galician');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Galician');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Galician', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'gl');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Galician');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Galician a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'gl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Galician-only poet names distinguish ñ without changing mixed-language names', async () => {
  const example = { ...poems[0], language: 'Galician', lang: 'gl', direction: 'ltr', authorOriginal: '', authorAliases: [] };
  const sample = [
    { ...example, id: 'directory-galician-a', authorId: 'directory-galician-a', author: 'Niño' },
    { ...example, id: 'directory-galician-b', authorId: 'directory-galician-b', author: 'Nino' },
    poems.find(poem => poem.id === 'recognized-galician-classics-adios-rios'),
    poems.find(poem => poem.id === 'recognized-world-classics-8-castro-dicen'),
    poems.find(poem => poem.author === 'José Martí'),
  ];
  assert.ok(sample.every(Boolean));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route(base, route => route.fulfill({ contentType: 'text/html', body: renderHome(sample, '/ai-poems/') }));
  await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
  await page.goto(base);
  await page.getByText('5 poems found', { exact: true }).waitFor();
  await page.locator('.poet-directory summary').click();
  const input = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  const visible = page.locator('.poet-list a:not([hidden])');
  assert.match(await page.locator('#poet-spelling-note').textContent(), /Galician-only poet entries distinguish ñ from n/);
  await input.fill('nin\u0303o');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Niño']);
  await input.fill('nino');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Nino']);
  await input.fill('rosalia de castro');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Rosalía de Castro']);
  assert.equal(await visible.getAttribute('data-search-language'), null);
  await input.fill('jose marti');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['José Martí']);
  await context.close();
});

test('world classics 8 support mobile multilingual search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-world-classics-8-'));
  assert.equal(selected.length, 4);
  const queries = [
    ['不论平地与山尖', '不知辛苦为谁甜'],
    ['Dicen que no hablan las plantas', 'Rosalia de Castro'],
    ['God’s Grandeur', 'the dearest freshness deep down things'],
    ['Song of the Wandering Aengus', 'the silver apples of the moon'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-world-classics-7-li-wujiang', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Spanish');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Spanish');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: poem.language, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Spanish');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('world classics 7 support mobile variant search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-world-classics-7-'));
  assert.equal(selected.length, 7);
  const queries = [
    ['夏日绝句', '生当作人杰'],
    ['示儿', '家祭毋忘告乃翁'],
    ['画眉鸟', '百啭千声任意移'],
    ['Herbst', 'Einer, welcher dieses Fallen'],
    ['The Wild Swans at Coole', 'nine and fifty swans'],
    ['An Irish Airman Foresees His Death', 'Nor public men, nor cheering crowds'],
    ['The Stolen Child', 'Come away O human child'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-world-classics-6-andersson-till-min-syster', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Chinese');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Chinese');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: poem.language, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Chinese');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('world classics 6 support mobile variant search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-world-classics-6-'));
  assert.equal(selected.length, 3);
  const queries = [
    ['Omkring tiggarn från Luossa', 'Det är något bortom bergen'],
    ['En spelmans jordafärd', 'Himmelmora kam'],
    ['Till min syster', 'En sång till dej min syster'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-world-classics-5-andersson-jag-vantar', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Swedish');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Swedish');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Swedish');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Swedish', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'sv');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Swedish');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Swedish a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'sv');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('world classics 5 support mobile variant search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-world-classics-5-'));
  assert.equal(selected.length, 5);
  const queries = [
    ['题西林壁', '横看成岭侧成峰'],
    ['官仓鼠', '官倉老鼠大如牛'],
    ['咏萤', '飘摇弱翅轻'],
    ['Jag väntar', 'Jag väntar vid min mila'],
    ['Hälgdagskväll i timmerkojan', 'Helgdagskväll i timmerkojan'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-world-classics-4-hopkins-windhover', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Swedish');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Swedish');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: poem.language, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Swedish');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('world classics 4 support mobile variant search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-world-classics-4-'));
  assert.equal(selected.length, 6);
  const queries = [
    ['Ode to the West Wind', 'O uncontrollable'],
    ['The Windhover', "kingdom of daylight's dauphin"],
    ['Pied Beauty', 'He fathers forth'],
    ['Grodek', 'Von tödlichen Waffen'],
    ['Silentium!', 'Безмолвно как звезды в ночи'],
    ['Весенняя гроза', 'ветреная Геба'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-world-classics-3-leino-rauhattoman-rukous', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Russian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Russian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: poem.language, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Russian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('world classics 3 support mobile variants, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-world-classics-3-'));
  assert.equal(selected.length, 8);
  const queries = [
    ['张若虚', '落月摇情满江树'],
    ['暮江吟', '露似珍珠月似弓'],
    ['江村即事', '钓罢归来不系船'],
    ['小松初数尺', '闲即旁边立'],
    ['A Roosevelt', 'Walt Whitman'],
    ['Canción de otoño en primavera', 'Juventud, divino tesoro'],
    ['Mientras por competir con tu cabello', 'del luciente cristal'],
    ['Rauhattoman rukous', 'Minä täällä olen vieras'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'recognized-world-classics-2-lamartine-le-lac', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Finnish');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Finnish');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: poem.language, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Finnish');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  await fallback.close();
});

test('world classics support mobile variant search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-world-classics-2-'));
  assert.equal(selected.length, 7);
  const queries = [
    ['泊船瓜洲', '春风又绿江南岸'],
    ['淮中晚泊犊头', '春阴垂野草青青'],
    ['Escrito está en mi alma', 'escribir de vos deseo'],
    ['A Dafne ya los brazos', 'llorarla crezca cada día'],
    ['Sensation', 'soirs bleus d’été'],
    ['Heureux qui, comme Ulysse', 'Quand reverrai-je'],
    ['Le Lac', 'Ô temps suspends ton vol'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('French');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'French');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: poem.language, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'French');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  await fallback.close();
});

test('multilingual classics support mobile search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-multilingual-classics-'));
  assert.equal(selected.length, 6);
  const queries = [
    ['江南春绝句', '千里莺啼绿映红'],
    ['朱熹', '胜日寻芳泗水滨'],
    ['游园不值', '应怜屐齿印苍苔'],
    ['题临安邸', '暖风熏得游人醉'],
    ['赠刘景文', '苏东坡'],
    ['Mending Wall', 'frozen-ground-swell'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Chinese');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Chinese');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: poem.language, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Chinese');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  await fallback.close();
});

test('Song classics support mobile variant search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-song-classics-'));
  assert.equal(selected.length, 4);
  const queries = [
    ['墙角数枝梅', '王安石'],
    ['春风送暖入屠苏', '总把新桃换旧符'],
    ['登飞来峰', '飞来峰上千寻塔'],
    ['泉眼无声惜细流', '杨万里'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Chinese');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Chinese');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Chinese');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Chinese', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Chinese');
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.locator('.poet-directory summary').click();
  const finder = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  for (const [query, id] of [['王安石', 'wang-anshi'], ['杨万里', 'yang-wanli']]) {
    await finder.fill(query);
    assert.equal(await page.locator(`#poet-list a[href$="/poets/${id}/"]`).isVisible(), true, query);
  }
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'zh-Hant');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Dutch classics support mobile search, saved state and static readers', async () => {
  const ids = ['zie-je-ik-hou-van-je', 'de-pruimeboom', 'het-schryverke']
    .map(key => `recognized-dutch-classics-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const queries = ['Zie je, ik hou van je', 'De pruimenboom', 'Het schrijverke'];
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Dutch');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Dutch');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Dutch');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'Dutch', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'nl');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Dutch');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Dutch a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'nl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Owen classics support mobile search, saved state and Latin static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-owen-classics-'));
  assert.equal(selected.length, 3);
  const queries = ['Anthem for Doomed Youth', 'Bitter as the cud', 'Futility'];
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('English');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'English');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('English');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'English', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'en');
    if (poem.titleLang === 'la') {
      assert.equal(await page.locator('h1').getAttribute('lang'), 'la');
      assert.deepEqual(await page.locator('#original-panel .verse span[lang="la"]').allTextContents(), ['Dulce et decorum est', 'Pro patria mori.']);
    }
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'English');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    if (poem.titleLang === 'la') {
      assert.equal(await staticPage.locator('h1').getAttribute('lang'), 'la');
      assert.deepEqual(await staticPage.locator('#original-panel .verse span[lang="la"]').allTextContents(), ['Dulce et decorum est', 'Pro patria mori.']);
    }
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Coșbuc classics support mobile search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-cosbuc-classics-'));
  assert.equal(selected.length, 2);
  const queries = ['Nunta Zamfirii', 'Punându-și sacul, iacă'];
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Romanian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Romanian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Romanian');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'Romanian', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ro');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Romanian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Romanian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'ro');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('additional Romanian classics support mobile search, saved state and static readers', async () => {
  const selected = ['o-ramai', 'glossa'].map(key => poems.find(poem => poem.id === `recognized-romanian-2-${key}`));
  assert.ok(selected.every(Boolean));
  const queries = ['O rămâi rămâi la mine', 'Vreme trece, vreme vine'];
  const seed = { saved: ['recognized-romanian-classics-lacul', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Romanian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Romanian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Romanian');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'Romanian', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ro');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Romanian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Romanian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'ro');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Romanian classics support mobile search, preference, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-romanian-classics-'));
  assert.equal(selected.length, 6);
  const queries = ['Lacul', 'Vino-n codru la izvorul', 'Floare albastra', 'Somnoroase păsărele', 'Și dacă', 'Pe langa plopii fara sot'];
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Romanian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Romanian');
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Romanian');
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: 'Romanian', query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ro');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Romanian');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Romanian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'ro');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Slovenian and Dutch works support mobile search, preferences, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-european-classics-'));
  assert.equal(selected.length, 3);
  const queries = ['Zdravica', 'Povodni moz', 'Wilhelmus van Nassouwe'];
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  let preference = '';
  for (const [index, poem] of selected.entries()) {
    if (index) {
      await page.goto(base);
      await page.getByText(totalText, { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), preference);
    }
    if (preference !== poem.language) {
      await page.getByLabel('Preferred reading language', { exact: true }).selectOption(poem.language);
      await page.getByRole('status').getByText('Language preference saved.').waitFor();
      preference = poem.language;
    }
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    await page.getByLabel('Search the poetry library').fill(queries[index]);
    const count = filterPoems(poems, { language: poem.language, query: queries[index] }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Dutch');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('anthology classics support mobile discovery, saved state and complete static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-anthology-classics-'));
  assert.equal(selected.length, 6);
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('English');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  for (const poem of selected) {
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('English');
    const query = poem.author;
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { language: 'English', query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'en');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'English');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Chinese classics support simplified search, poet names, saves and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-chinese-classics-'));
  assert.equal(selected.length, 5);
  const queries = [
    ['江南可采莲', '鱼戏莲叶东'], ['长歌行', '青青园中葵'], ['咏鹅', '曲项向天歌'],
    ['解落三秋叶', '李峤'], ['咏柳', '绿丝绦'],
  ];
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [index, poem] of selected.entries()) {
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Chinese');
    for (const query of queries[index]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Chinese', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.locator('.poet-directory summary').click();
  const finder = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  for (const [query, id] of [['骆宾王', 'luo-binwang'], ['駱賓王', 'luo-binwang'], ['贺知章', 'he-zhizhang'], ['李峤', 'li-qiao'], ['Li Jiao', 'li-qiao']]) {
    await finder.fill(query);
    assert.equal(await page.locator(`#poet-list a[href$="/poets/${id}/"]`).isVisible(), true, query);
  }
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'zh-Hant');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('lyric classics support mobile discovery, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-lyric-classics-'));
  assert.equal(selected.length, 7);
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const poem of selected) {
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    await page.getByLabel('Search the poetry library').fill(poem.displayTitle || poem.title);
    const count = filterPoems(poems, { language: poem.language, query: poem.displayTitle || poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    if (poem.id.endsWith('machado-la-saeta')) {
      assert.match(await staticPage.locator('body').textContent(), /traditional epigraph[\s\S]*not attributed to Machado/);
    }
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('early classics support mobile discovery, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-early-classics-'));
  assert.equal(selected.length, 5);
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const poem of selected) {
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { language: poem.language, query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Finnish originals support mobile spelling-sensitive search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-finnish-'));
  assert.equal(selected.length, 4);
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Finnish');
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Finnish');
  const search = page.getByLabel('Search the poetry library');
  assert.match(await page.locator('#search-spelling-note').textContent(), /distinguish ä and ö/);
  await search.fill('pa\u0308iva\u0308');
  const matchingDay = filterPoems(poems, { language: 'Finnish', query: 'päivä' });
  assert.ok(matchingDay.some(poem => poem.id === 'recognized-early-classics-leino-hautalaulu'));
  assert.ok(matchingDay.some(poem => poem.id === 'recognized-early-classics-leino-mirjamin-laulu'));
  await page.getByText(`${matchingDay.length} poems found`, { exact: true }).waitFor();
  await search.fill('paiva');
  await page.getByText('0 poems found', { exact: true }).waitFor();
  for (const poem of selected) {
    await search.fill(poem.title);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'fi');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Finnish');
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Finnish');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Finnish a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'fi');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Finnish-only poet directory entries distinguish letters without changing older names', async () => {
  const example = { ...poems[0], language: 'Finnish', lang: 'fi', direction: 'ltr', authorOriginal: '' };
  const sample = [
    { ...example, id: 'directory-finnish-a', authorId: 'directory-finnish-a', author: 'Aino Pääri' },
    { ...example, id: 'directory-finnish-b', authorId: 'directory-finnish-b', author: 'Aino Paari' },
    poems.find(poem => poem.author === 'José Martí'),
  ];
  assert.ok(sample.every(Boolean));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route(base, route => route.fulfill({ contentType: 'text/html', body: renderHome(sample, '/ai-poems/') }));
  await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
  await page.goto(base);
  await page.getByText('3 poems found', { exact: true }).waitFor();
  await page.locator('.poet-directory summary').click();
  const input = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  const visible = page.locator('.poet-list a:not([hidden])');
  assert.match(await page.locator('#poet-spelling-note').textContent(), /ä and ö/);
  await input.fill('pa\u0308a\u0308ri');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Aino Pääri']);
  await input.fill('paari');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Aino Paari']);
  await input.fill('jose marti');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['José Martí']);
  await context.close();
});

test('Swedish originals support mobile spelling-sensitive discovery, saved state and static readers', async () => {
  const ids = [
    'dagen-svalnar', 'vierge-moderne', 'landet-som-icke-ar', 'i-rorelse', 'jag-vill-mota',
    'fran-en-stygg-flicka', 'du-ar-min-renaste-trost', 'morgon',
  ].map(key => `recognized-swedish-classics-${key}`);
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.reload();
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Swedish');
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Swedish');
  const search = page.getByLabel('Search the poetry library');
  assert.match(await page.locator('#search-spelling-note').textContent(), /Swedish searches also distinguish å, ä and ö/);
  await search.fill('so\u0308dergran');
  await page.getByText('3 poems found', { exact: true }).waitFor();
  await search.fill('sodergran');
  await page.getByText('0 poems found', { exact: true }).waitFor();
  await search.fill('Edith Irene Södergran');
  await page.getByText('3 poems found', { exact: true }).waitFor();
  for (const poem of selected) {
    await search.fill(poem.title);
    const count = filterPoems(poems, { language: 'Swedish', query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'sv');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption('Swedish');
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Swedish');
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Swedish a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'sv');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Swedish-only poet directory names and aliases distinguish letters without changing older names', async () => {
  const example = { ...poems[0], language: 'Swedish', lang: 'sv', direction: 'ltr', authorOriginal: '', authorAliases: [] };
  const sample = [
    { ...example, id: 'directory-swedish-a', authorId: 'directory-swedish-a', author: 'Åse Ärlig' },
    { ...example, id: 'directory-swedish-b', authorId: 'directory-swedish-b', author: 'Ase Arlig' },
    poems.find(poem => poem.id === 'recognized-swedish-classics-dagen-svalnar'),
    poems.find(poem => poem.author === 'José Martí'),
  ];
  assert.ok(sample.every(Boolean));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route(base, route => route.fulfill({ contentType: 'text/html', body: renderHome(sample, '/ai-poems/') }));
  await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(sample) }));
  await page.goto(base);
  await page.getByText('4 poems found', { exact: true }).waitFor();
  await page.locator('.poet-directory summary').click();
  const input = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  const visible = page.locator('.poet-list a:not([hidden])');
  assert.match(await page.locator('#poet-spelling-note').textContent(), /Swedish also distinguishes å, ä and ö/);
  await input.fill('a\u030ase');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Åse Ärlig']);
  await input.fill('ase');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Ase Arlig']);
  await input.fill('ärlig');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Åse Ärlig']);
  await input.fill('arlig');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Ase Arlig']);
  await input.fill('edith irene so\u0308dergran');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['Edith Södergran']);
  await input.fill('edith irene sodergran');
  assert.equal(await visible.count(), 0);
  await input.fill('jose marti');
  assert.deepEqual(await visible.evaluateAll(links => links.map(link => link.dataset.author)), ['José Martí']);
  await context.close();
});

test('crossroads readings support multilingual mobile discovery, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-crossroads-'));
  assert.equal(selected.length, 4);
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const poem of selected) {
    await page.goto(base);
    await page.getByText(totalText, { exact: true }).waitFor();
    await page.locator('#filter-summary').click();
    await page.getByLabel('Original language').selectOption(poem.language);
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { language: poem.language, query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...selected.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  for (const poem of selected) {
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
    assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Atlantic readings support mobile discovery, saved state and static readers', async () => {
  const ids = ['recognized-atlantic-rimbaud-bateau-ivre', 'recognized-atlantic-mistral-sonetos'];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const [rimbaud, mistral] = selected;
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('French');
  await page.getByLabel('Search the poetry library').fill('Le Bateau ivre');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${rimbaud.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), rimbaud.text);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, rimbaud.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(base);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Spanish');
  await page.getByLabel('Search the poetry library').fill('Los sonetos de la muerte');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator(`#results a[href$="/poems/${mistral.id}/"]`).count(), 1);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('next recognized readings support mobile search, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('recognized-next-'));
  assert.equal(selected.length, 4);
  const yosano = selected.find(poem => poem.id === 'recognized-next-yosano-kimi-shinitamau');
  const mask = selected.find(poem => poem.id === 'recognized-next-dunbar-we-wear-the-mask');
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Japanese');
  await page.getByLabel('Search the poetry library').fill('君死にたまふことなかれ');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${yosano.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), yosano.text);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, yosano.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(base);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('English');
  await page.getByLabel('Search the poetry library').fill('We wear the mask that grins and lies');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator(`#results a[href$="/poems/${mask.id}/"]`).count(), 1);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  await fallback.close();
});

test('recognized global works support multilingual mobile search, saved state and static readers', async () => {
  const ids = [
    'recognized-konopnicka-rota', 'recognized-mickiewicz-romantycznosc', 'recognized-kipling-if',
    'recognized-arnold-dover-beach', 'recognized-vallejo-heraldos', 'recognized-garcilaso-soneto-xxiii',
  ];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const [rota, romantic, kipling, , vallejo] = selected;
  const seed = { saved: ['world-rizal-farewell', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Spanish');
  await page.getByLabel('Search the poetry library').fill('Hay golpes en la vida');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${vallejo.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), vallejo.text);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, vallejo.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(base);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Polish');
  await page.getByLabel('Search the poetry library').fill('Nie rzucim ziemi');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator(`#results a[href$="/poems/${rota.id}/"]`).count(), 1);
  await page.getByLabel('Search the poetry library').fill(romantic.title);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${romantic.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), romantic.text);
  assert.equal(await page.locator('#original-panel .verse [lang="en"]').count(), 4);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.goto(base);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('English');
  await page.getByLabel('Search the poetry library').fill('If you can keep your head');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator(`#results a[href$="/poems/${kipling.id}/"]`).count(), 1);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poems/${romantic.id}/`);
  assert.equal(await staticPage.locator('#original-panel .verse [lang="en"]').count(), 4);
  await fallback.close();
});

test('world classics support multilingual discovery, translation, saved state and static readers', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('world-'));
  const rizal = selected.find(poem => poem.id === 'world-rizal-farewell');
  const pushkin = selected.find(poem => poem.id === 'world-pushkin-kern');
  const frost = selected.find(poem => poem.id === 'world-frost-stopping-by-woods');
  const seed = { saved: ['tagore-baul-eka', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  assert.equal(selected.length, 13);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Spanish');
  await page.getByLabel('Search the poetry library').fill('Farewell, dear Fatherland');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${rizal.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), rizal.text);
  await page.getByRole('button', { name: 'Translation', exact: true }).click();
  assert.equal(await page.locator('#translation-panel .verse').textContent(), rizal.translations[0].text);
  assert.ok((await page.locator('#translation-panel .translation-rights').textContent()).includes('1921'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, rizal.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.goto(base);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Russian');
  await page.getByLabel('Search the poetry library').fill('Я помню чудное мгновенье');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator(`#results a[href$="/poems/${pushkin.id}/"]`).count(), 1);
  await page.getByLabel('Original language').selectOption('English');
  await page.getByLabel('Search the poetry library').fill(frost.title);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator(`#results a[href$="/poems/${frost.id}/"]`).count(), 1);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    if (poem.translations.length) assert.equal(await staticPage.locator('#translations .verse').textContent(), poem.translations[0].text);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('1916 Bengali readings support discovery, self-reworking, saved state and static reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('tagore-1916-'));
  const prayer = selected.find(poem => poem.id === 'tagore-1916-naibedya-72');
  const seed = { saved: ['tagore-baul-eka', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  assert.equal(selected.length, 3);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Bengali');
  await page.getByLabel('Search the poetry library').fill(prayer.displayTitle);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('Where the mind is without fear');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${prayer.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), prayer.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'bn');
  await page.getByRole('button', { name: 'Translation', exact: true }).click();
  assert.equal(await page.locator('#translation-panel .verse').textContent(), prayer.translations[0].text);
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'en');
  assert.ok((await page.locator('#translation-panel .translation-rights').textContent()).includes('predates the selected 1916'));
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, prayer.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Bengali a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'bn');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    if (poem.translations.length) assert.equal(await staticPage.locator('#translations .verse').textContent(), poem.translations[0].text);
    await staticPage.evaluate(() => document.fonts.ready);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('early Baul songs support Bengali and transliterated search, saved state and static reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('tagore-baul-'));
  const song = selected.find(poem => poem.id === 'tagore-baul-eka');
  assert.equal(selected.length, 3);
  const seed = { saved: ['hafez-1902-shirazi-turk', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Bengali');
  await page.getByLabel('Search the poetry library').fill(song.displayTitle);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill(song.text.split('\n')[0]);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${song.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), song.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'bn');
  assert.equal(await page.locator('.reader-intro h1').getAttribute('lang'), 'bn-Latn');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, song.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Bengali a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'bn');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Persian ghazals support mixed-language RTL discovery, saves and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'hafez-shirazi');
  const first = selected.find(poem => poem.id === 'hafez-1802-ala-ya-ayyoha-saqi');
  const turk = selected.find(poem => poem.id === 'hafez-1902-shirazi-turk');
  assert.equal(selected.length, 2);
  const persianCount = filterPoems(poems, { language: 'Persian' }).length;
  const hafizCount = filterPoems(poems, { language: 'Persian', query: 'حافظ' }).length;
  const seed = { saved: ['kabir-1928-maya-mui', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Persian');
  await page.getByText(`${persianCount} ${persianCount === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Persian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.getByLabel('Search the poetry library').fill('حافظ');
  await page.getByText(`${hafizCount} ${hafizCount === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const card = page.locator('#results .poem-card').filter({ has: page.locator(`a[href$="/poems/${first.id}/"]`) });
  assert.equal(await card.locator('h3').getAttribute('lang'), 'ar');
  assert.equal(await card.locator('h3').getAttribute('dir'), 'rtl');
  assert.equal(await card.locator('.card-excerpt').getAttribute('lang'), 'fa');
  assert.equal(await card.locator('.card-excerpt span[lang="ar"]').textContent(), first.text.split('\n')[0]);
  assert.equal(await card.locator('.card-excerpt').textContent(), first.text.split('\n').slice(0, 2).join(' / '));
  const saveCard = card.getByRole('button', { name: `Save to shelf: ${first.title}` });
  assert.equal(await saveCard.locator('span[lang="ar"]').textContent(), first.title);
  await saveCard.click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  await card.getByRole('button', { name: `Remove from shelf: ${first.title}` }).click();
  await page.getByRole('status').getByText('Removed from your shelf.').waitFor();
  await page.locator(`#results a[href$="/poems/${turk.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), turk.text);
  assert.equal(await page.locator('#original-panel .verse span[lang="ar"]').textContent(), 'عفاک الله');
  const journeyTitle = page.locator(`#reading-journey a[href$="/poems/${first.id}/"] strong`);
  assert.equal(await journeyTitle.getAttribute('lang'), 'ar');
  await journeyTitle.click();
  assert.equal(await page.locator(`#reading-journey a[href$="/poems/${turk.id}/"] strong`).getAttribute('lang'), 'fa');
  assert.equal(await page.locator(`#reading-journey a[href$="/poems/${turk.id}/"] strong`).getAttribute('dir'), 'auto');
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), first.text);
  assert.equal(await verse.getAttribute('lang'), 'fa');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.deepEqual(await verse.locator('span[lang="ar"]').allTextContents(), [first.text.split('\n')[0], first.text.split('\n').at(-1)]);
  assert.equal(await page.locator('.reader-intro h1').getAttribute('lang'), 'ar');
  assert.equal(await page.locator('#translation-panel').isVisible(), false);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('English');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  assert.equal(await page.locator('#original-panel').isVisible(), true);
  assert.equal(await page.locator('#translation-panel .verse').textContent(), first.translations[0].text);
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'en');
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('dir'), 'ltr');
  assert.match(await page.locator('#translation-panel .translation-rights').textContent(), /free literary paraphrase, not a literal translation/);
  await page.reload();
  await page.locator('#translation-panel .verse').waitFor();
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'English');
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, first.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-Persian a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'fa');
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    if (poem.id === first.id) {
      assert.equal(await staticPage.locator('.reader-intro h1').getAttribute('lang'), 'ar');
      assert.deepEqual(await staticPage.locator('#original-panel .verse span[lang="ar"]').allTextContents(), [first.text.split('\n')[0], first.text.split('\n').at(-1)]);
      assert.equal(await staticPage.locator('#translations .verse').textContent(), first.translations[0].text);
      assert.match(await staticPage.locator('#translations').textContent(), /not a literal translation/);
    } else {
      assert.equal(await staticPage.locator('#original-panel .verse span[lang="ar"]').textContent(), 'عفاک الله');
    }
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  await fallback.close();
});

test('Kabir-attributed dohas support Hindi discovery, preserved saves and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'kabir');
  const example = selected.find(poem => poem.id === 'kabir-1928-maya-mui');
  assert.equal(selected.length, 7);
  const seed = { saved: ['tagore-gitanjali-bengali-021', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Hindi');
  await page.getByText('11 poems found', { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Hindi');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.getByLabel('Search the poetry library').fill('कबीर');
  await page.getByText('7 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill(example.title);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${example.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), example.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'hi');
  assert.match(await page.locator('.reader-byline').textContent(), /Attribution:\s*Kabir/);
  assert.match(await page.title(), /attributed to Kabir/);
  const heading = await page.locator('.reader-intro h1').evaluate(element => {
    const style = getComputedStyle(element);
    return { lineHeight: parseFloat(style.lineHeight), fontSize: parseFloat(style.fontSize), letterSpacing: style.letterSpacing };
  });
  assert.ok(heading.lineHeight / heading.fontSize >= 1.3);
  assert.equal(heading.letterSpacing, 'normal');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, example.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Hindi');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Hindi a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'hi');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Rahim-attributed dohas support Hindi search, saved state and attribution-aware static readers', async () => {
  const selected = poems.filter(poem => poem.authorId === 'rahim');
  const example = selected.find(poem => poem.id === 'rahim-1926-dekhi-baren');
  assert.equal(selected.length, 4);
  const seed = { saved: ['kabir-1928-maya-mui', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Hindi');
  await page.getByText('11 poems found', { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Hindi');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.getByLabel('Search the poetry library').fill('रहिमन');
  await page.getByText('4 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill(example.title);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const cardCredit = await page.locator(`#results a[href$="/poems/${example.id}/"] .card-author`).textContent();
  assert.match(cardCredit, /Traditionally attributed to Rahim/);
  await page.locator(`#results a[href$="/poems/${example.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), example.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'hi');
  assert.match(await page.locator('.reader-byline').textContent(), /Attribution:\s*Rahim/);
  assert.match(await page.title(), /attributed to Rahim/);
  assert.match(await page.locator('.source-note').textContent(), /scan rights as ‘Not Available’/);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, example.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Hindi');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Hindi a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'hi');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/rahim/`);
  assert.match(await staticPage.locator('.poet-intro').textContent(), /TRADITIONAL ATTRIBUTIONS[\s\S]*not establish authorship of each poem/);
  await fallback.close();
});

test('Polish classics support discovery, saved data and static reading', async () => {
  const selected = poems.filter(poem => poem.language === 'Polish');
  const photograph = selected.find(poem => poem.id === 'pawlikowska-1926-fotografja');
  assert.equal(selected.length, 61);
  const seed = { saved: ['shevchenko-1908-zapovit', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Polish');
  await page.getByText(`${selected.length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Polish');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.getByLabel('Search the poetry library').fill('Fotografia');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${photograph.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), photograph.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'pl');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, photograph.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Polish');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Polish a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'pl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Ukrainian classics support discovery, saved data and static reading', async () => {
  const ids = [
    'shevchenko-1908-zapovit', 'shevchenko-1908-vechir',
    'ukrainka-1892-contra-spem-spero', 'ukrainka-1892-nadiya',
    'petrenko-1908-nedolia', 'hlibov-1908-zhurba', 'starytskyi-1908-vyklyk',
  ];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const testament = selected.find(poem => poem.id === 'shevchenko-1908-zapovit');
  const seed = { saved: ['cavafy-1911-ithaka', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Ukrainian');
  await page.getByText(`${poems.filter(poem => poem.language === 'Ukrainian').length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Ukrainian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.getByLabel('Search the poetry library').fill('Заповіт');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${testament.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), testament.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'uk');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, testament.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Ukrainian');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Ukrainian a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'uk');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Greek and Russian historical-print classics support discovery, saved data and static reading', async () => {
  const ids = [
    'cavafy-1926-candles', 'cavafy-1926-supplication', 'cavafy-1926-walls', 'cavafy-1926-windows',
    'cavafy-1927-voices', 'cavafy-1927-thermopylae', 'cavafy-1911-antony', 'cavafy-1911-ithaka',
    'akhmatova-1912-clasped-hands', 'akhmatova-1912-last-meeting', 'akhmatova-1912-grey-eyed-king',
  ];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const greek = selected.filter(poem => poem.language === 'Greek');
  const ithaka = selected.find(poem => poem.id === 'cavafy-1911-ithaka');
  assert.equal(selected.length, 11);
  assert.equal(greek.length, 8);
  const seed = { saved: ['tagore-gitanjali-bengali-120', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Greek');
  await page.getByText(`${poems.filter(poem => poem.language === 'Greek').length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Greek');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.getByLabel('Search the poetry library').fill('Ιθακη');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${ithaka.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), ithaka.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'el');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ithaka.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.equal(stored.preferredLanguage, 'Greek');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Russian and scan-backed Chinese classics support mobile search, preserved saves and static reading', async () => {
  const russian = poems.filter(poem => poem.language === 'Russian');
  const angel = russian.find(poem => poem.id === 'lermontov-1917-the-angel');
  const selected = [...russian, ...poems.filter(poem => poem.id.startsWith('shijing-1871-')), poems.find(poem => poem.id === 'goethe-1900-erlkoenig')];
  const seed = { saved: ['tagore-gitanjali-bengali-120', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Russian');
  await page.getByText(`${russian.length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Russian');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.getByLabel('Search the poetry library').fill('Ангел');
  const matching = filterPoems(poems, { language: 'Russian', query: 'Ангел' });
  assert.ok(matching.some(poem => poem.id === angel.id));
  await page.getByText(`${matching.length} ${matching.length === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${angel.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), angel.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ru');
  await page.getByRole('button', { name: 'Translation', exact: true }).click();
  assert.equal(await page.locator('#translation-panel .verse').textContent(), angel.translations[0].text);
  assert.ok((await page.locator('#translation-panel .translation-credit').textContent()).includes('Babette Deutsch and Avrahm Yarmolinsky'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.equal(stored.preferredLanguage, 'Russian');
  for (const id of [...seed.saved, angel.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    if (poem.translations.length) assert.equal(await staticPage.locator('#translations .verse').textContent(), poem.translations[0].text);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Bengali songs support mobile discovery, saved state and an attributed self-reworking', async () => {
  const selected = poems.filter(poem => poem.language === 'Bengali');
  const song = selected.find(poem => poem.id === 'tagore-gitanjali-bengali-120');
  const english = song.translations[0];
  const seed = { saved: ['goethe-ein-gleiches', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Bengali');
  await page.getByText(`${selected.length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Bengali');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.getByLabel('Search the poetry library').fill(song.title);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${song.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), song.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'bn');
  await page.getByRole('button', { name: 'Translation', exact: true }).click();
  assert.equal(await page.locator('#translation-panel .verse').textContent(), english.text);
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'en');
  assert.ok((await page.locator('#translation-panel .translation-credit').textContent()).includes('self-reworking'));
  assert.ok((await page.locator('#translation-panel .translation-rights').textContent()).includes('not a literal line-by-line translation'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.equal(stored.preferredLanguage, 'Bengali');
  for (const id of [...seed.saved, song.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Bengali a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of [selected[0], selected[10], song]) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'bn');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  assert.equal(await staticPage.locator('#translations .verse').textContent(), english.text);
  assert.equal(await staticPage.locator('#translations .verse').getAttribute('lang'), 'en');
  assert.ok((await staticPage.locator('#translations').textContent()).includes('self-reworking'));
  await fallback.close();
});

test('German discovery, saved preference and static readers work on mobile', async () => {
  const selected = poems.filter(poem => poem.language === 'German');
  const lorelei = selected.find(poem => poem.id === 'heine-die-lorelei');
  const seed = { saved: ['montes-del-valle-1883-una-azucena', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('German');
  await page.getByText(`${selected.length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('German');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.getByLabel('Search the poetry library').fill('Lorelei');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${lorelei.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), lorelei.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'de');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.equal(stored.preferredLanguage, 'German');
  for (const id of [...seed.saved, lorelei.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-German a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const id of ['heine-die-lorelei', 'goethe-der-zauberlehrling', 'schiller-an-die-freude', 'eichendorff-sehnsucht']) {
    const poem = selected.find(item => item.id === id);
    assert.equal((await staticPage.goto(`${base}poems/${id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'de');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  await fallback.close();
});

test('recognized international works support mobile search, saved state and static readers', async () => {
  const ids = [
    'recognized-verlaine-mon-reve-familier', 'recognized-verlaine-chanson-dautomne',
    'recognized-rilke-der-panther', 'recognized-rilke-torso-apollos',
    'recognized-yeats-second-coming', 'recognized-yeats-easter-1916',
    'recognized-naidu-palanquin-bearers', 'recognized-naidu-indian-weavers',
    'recognized-naidu-coromandel-fishers', 'recognized-naidu-bangle-sellers',
    'tagore-gitanjali-bengali-021',
  ];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  const samples = [selected[1], selected[2], selected[8], selected[10]];
  const seed = { saved: ['tagore-gitanjali-bengali-120', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const poem of samples) {
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await page.goto(base);
    await page.getByText(totalText).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1, poem.id);
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200, poem.id);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('popular multilingual works support search, saved state and static mobile reading', async () => {
  const ids = ['frost-1916-the-road-not-taken', 'rimbaud-1895-le-dormeur-du-val', 'rimbaud-1895-voyelles', 'machado-1917-a-un-olmo-seco', 'pessoa-1926-o-menino-da-sua-mae', 'shiki-1902-kaki-kueba'];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  const samples = [selected[0], selected[5]];
  const seed = { saved: ['montes-del-valle-1883-una-azucena', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const poem of samples) {
    const query = poem.displayTitle || poem.title;
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(base);
    await page.getByText(totalText).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), poem.lang);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes('public domain in the United States'));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('search, filters, shelf and history work across page loads', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const hero = page.waitForResponse(response => response.url().endsWith('/assets/verso-garden.webp'));
  await page.goto(base);
  assert.equal((await hero).status(), 200);
  await page.getByText(totalText).waitFor();
  await page.getByRole('link', { name: /Chinese poetry/ }).click();
  const chineseCount = filterPoems(poems, { language: 'Chinese' }).length;
  await page.getByText(`${chineseCount} poems found`).waitFor();
  assert.equal(await page.getByLabel('Original language').inputValue(), 'Chinese');
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.getByLabel('Search the poetry library').fill('Cultivo una rosa blanca');
  await page.getByText('1 poem found').waitFor();
  assert.equal(await page.locator('#results').getByText('José Martí').count(), 1);
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.getByLabel('Original language').selectOption('Arabic');
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} ${filterPoems(poems, { language: 'Arabic' }).length === 1 ? 'poem' : 'poems'} found`).waitFor();
  assert.ok(await page.locator('#results .card-excerpt[lang="ar"][dir="rtl"]').count() >= 1);
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  await page.getByRole('button', { name: /Save poem/ }).click();
  assert.equal(await page.getByRole('button', { name: /Saved to your shelf/ }).getAttribute('aria-pressed'), 'true');
  await page.getByLabel('Reading theme').selectOption('sepia');
  await page.getByRole('status').getByText('Theme saved.').waitFor();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'sepia');
  assert.equal(await page.locator('#shelf-items').getByText('Sonnet 18').count(), 1);
  assert.equal(await page.locator('#recent-items').getByText('Sonnet 18').count(), 1);
  await page.reload();
  await page.getByText(totalText).waitFor();
  assert.equal(await page.locator('#shelf-items').getByText('Sonnet 18').count(), 1);
  await context.close();
});

test('shareable filters survive the reader and surprise respects the current results', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.copiedSearchLink = text; } } }));
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&sort=title#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese' }).length} poems found`).waitFor();
  const search = page.getByLabel('Search the poetry library');
  await search.fill('Florbela');
  await page.getByText('32 poems found').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('q'), 'Florbela');
  await page.getByRole('button', { name: 'Copy search link' }).click();
  await page.getByRole('status').getByText('Search link copied.').waitFor();
  const copied = new URL(await page.evaluate(() => window.copiedSearchLink));
  assert.equal(copied.searchParams.get('language'), 'Portuguese');
  assert.equal(copied.searchParams.get('q'), 'Florbela');
  assert.equal(copied.hash, '#explore');
  // Hold the reader module to exercise the static fallback before hydration.
  let releaseReaderScript;
  const readerScriptGate = new Promise(resolve => { releaseReaderScript = resolve; });
  await page.route('**/app.mjs', async route => { await readerScriptGate; await route.continue(); });
  const returnLink = page.getByRole('link', { name: 'Back to the library' });
  try {
    await page.locator('#results .poem-card-link').first().click({ noWaitAfter: true });
    await page.waitForURL('**/poems/**', { waitUntil: 'commit' });
    await returnLink.waitFor({ state: 'attached' });
    assert.equal(await returnLink.getAttribute('href'), '/ai-poems/#explore');
  } finally {
    releaseReaderScript();
  }
  await page.waitForFunction(() => {
    const link = document.querySelector('[data-back-to-library]');
    if (!link) return false;
    const params = new URL(link.href).searchParams;
    return params.get('language') === 'Portuguese' && params.get('q') === 'Florbela' && params.get('sort') === 'title';
  });
  await page.unroute('**/app.mjs');
  await returnLink.click();
  await page.getByText('32 poems found').waitFor();
  assert.equal(await search.inputValue(), 'Florbela');
  assert.equal(await page.getByLabel('Original language').inputValue(), 'Portuguese');
  assert.equal(await page.getByLabel('Sort').inputValue(), 'title');
  await page.getByRole('button', { name: /Surprise me/ }).click();
  await page.waitForURL('**/poems/**');
  const id = await page.locator('body').getAttribute('data-poem-id');
  assert.equal(poems.find(p => p.id === id).author, 'Florbela Espanca');
  await context.close();
});

test('mobile filters collapse, empty searches disable surprise, and translation credits remain visible', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  assert.equal(await page.locator('#filter-drawer').getAttribute('open'), null);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Arabic');
  const arabicCount = filterPoems(poems, { language: 'Arabic' }).length;
  await page.getByText(`${arabicCount} ${arabicCount === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  assert.equal(await page.locator('#filter-summary').textContent(), 'Filters (1 active)');
  await page.getByLabel('Search the poetry library').fill('nothing-matches-this-phrase');
  await page.getByText('0 poems found').waitFor();
  assert.equal(await page.getByRole('button', { name: /Surprise me/ }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: /Show more poems/ }).isVisible(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.goto(`${base}poems/baudelaire-la-muse-venale/`);
  await page.getByRole('button', { name: 'Side by side' }).click();
  await page.locator('#translation-panel').getByText(/F\. P\. Sturm/).waitFor();
  assert.equal(await page.locator('#original-panel').isVisible(), true);
  assert.equal(await page.locator('#translation-panel').isVisible(), true);
  await context.close();
});

test('country flags and counts link to the matching country results', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const section = page.locator('#countries');
  const count = placeCounts(poems).find(item => item.place === 'United States').count;
  const card = section.getByRole('link', { name: new RegExp(`^United States ${count} poems$`) });
  assert.equal(await card.locator('.country-flag img').getAttribute('src'), '/ai-poems/assets/flags/us.svg');
  assert.equal(await card.locator('.country-flag img').getAttribute('alt'), '');
  await section.locator('.more-countries summary').click();
  assert.equal(await section.getByRole('link', { name: /Not established/ }).locator('.country-flag').textContent(), '⌁');
  assert.equal(await section.getByRole('link', { name: /Arabian Peninsula/ }).locator('.country-flag').textContent(), '⌁');
  const flags = await section.locator('.country-flag img').evaluateAll(async images => {
    return Promise.all(images.map(async image => {
      image.loading = 'eager';
      await image.decode();
      return { src: new URL(image.src).pathname, width: image.naturalWidth };
    }));
  });
  assert.deepEqual(flags.map(flag => flag.src.split('/').pop()).sort(), ['br.svg', 'ca.svg', 'cl.svg', 'cn.svg', 'cu.svg', 'es.svg', 'fr.svg', 'gb-eng.svg', 'it.svg', 'jm.svg', 'jp.svg', 'pt.svg', 'us.svg', 've.svg']);
  assert.ok(flags.every(flag => flag.src.startsWith('/ai-poems/assets/flags/') && flag.width > 0));
  await card.click();
  await page.getByText(`${count} poems found`).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('country'), 'United States');
  await page.locator('#filter-summary').click();
  assert.equal(await page.getByRole('combobox', { name: 'Country or region', exact: true }).inputValue(), 'United States');
  assert.ok(filterPoems(poems, { country: 'United States' }).some(p => p.author === 'Claude McKay'));
  await page.getByRole('button', { name: 'Remove Country or region: United States filter' }).click();
  await page.getByText(totalText).waitFor();
  assert.equal(new URL(page.url()).searchParams.has('country'), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.setViewportSize({ width: 320, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();
});

test('Montes del Valle poems support Colombian search, saved state and static mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('montes-del-valle-1883-'));
  const samples = ['una-azucena', 'a-magdalena-giraldo-de-a'].map(slug => selected.find(poem => poem.id === `montes-del-valle-1883-${slug}`));
  const seed = { saved: ['agustini-1913-tu-boca', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filterUrl = `${base}?language=Spanish&country=Colombia#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText('13 poems found', { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Agripina Montes del Valle');
  await page.getByText('13 poems found', { exact: true }).waitFor();
  for (const poem of samples) {
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { language: 'Spanish', country: 'Colombia', query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    if (poem.id.endsWith('a-magdalena-giraldo-de-a')) {
      assert.ok((await page.locator('body').textContent()).includes('book’s errata') || (await page.locator('body').textContent()).includes("book's errata"));
      assert.equal(await page.getByRole('link', { name: poem.contextSourceTitle }).getAttribute('href'), poem.contextSource);
    }
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText('13 poems found', { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-Spanish a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'es');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes('public domain in the United States'));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Agustini poems support Uruguayan search, distinct Nocturnos and static mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('agustini-1913-'));
  const nocturnos = ['nocturno-invierno', 'nocturno-lago'].map(slug => selected.find(poem => poem.id === `agustini-1913-${slug}`));
  const seed = { saved: ['haiti-morpeau-1925-labandonnee', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filterUrl = `${base}?language=Spanish&country=Uruguay#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText('13 poems found', { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Delmira Agustini');
  await page.getByText('13 poems found', { exact: true }).waitFor();
  for (const poem of nocturnos) {
    await page.getByLabel('Search the poetry library').fill('Nocturno');
    await page.getByText('2 poems found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    assert.ok((await page.locator('.reader-disambiguation').textContent()).includes(poem.disambiguation));
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText('13 poems found', { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...nocturnos.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    const link = staticPage.locator(`#index-original-Spanish a[href$="/poems/${poem.id}/"]`);
    assert.equal(await link.count(), 1);
    if (poem.disambiguation) assert.ok((await link.textContent()).includes(poem.disambiguation));
  }
  for (const poem of selected) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'es');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes('public domain in the United States'));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Haitian poems support search, preserved saves and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('haiti-morpeau-1925-'));
  const samples = ['labandonnee', 'le-fils-du-noir'].map(slug => selected.find(poem => poem.id === `haiti-morpeau-1925-${slug}`));
  const seed = { saved: ['storni-1918-asi', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'French', country: 'Haiti' };
  const haitianFrenchCount = filterPoems(poems, filters).length;
  assert.equal(haitianFrenchCount, 9);
  const filterUrl = `${base}?language=French&country=Haiti#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${haitianFrenchCount} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Virginie Sampeur');
  await page.getByText('3 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('Oswald Durand');
  await page.getByText('6 poems found', { exact: true }).waitFor();
  for (const poem of samples) {
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { ...filters, query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${haitianFrenchCount} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-French a[href$="/poems/${poem.id}/"]`).count(), 1);
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'fr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes('public domain in the United States'));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Storni poems support Argentine search, preserved saves and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('storni-1918-'));
  const samples = ['tu-me-quieres-blanca', 'sabado', 'dos-palabras', 'que-diria', 'el-extrano-deseo'].map(slug => selected.find(poem => poem.id === `storni-1918-${slug}`));
  const seed = { saved: ['dario-1896-sonatina', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filterUrl = `${base}?language=Spanish&country=Argentina#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText('28 poems found', { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Alfonsina Storni');
  await page.getByText('28 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('extra fantasía');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator('#results a[href$="/poems/storni-1918-que-diria/"]').count(), 1);
  for (const poem of samples) {
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { language: 'Spanish', country: 'Argentina', query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText('28 poems found', { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Spanish a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of samples) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'es');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes('public domain in the United States'));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await fallback.close();
});

test('Darío poems support Nicaragua search, preserved saves and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('dario-1896-'));
  const samples = ['sonatina', 'del-campo', 'margarita', 'ite-misa-est'].map(slug => selected.find(poem => poem.id === `dario-1896-${slug}`));
  const seed = { saved: ['marti-versos-sencillos-009', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Spanish', country: 'Nicaragua' };
  const filterUrl = `${base}?language=Spanish&country=Nicaragua#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Rubén Darío');
  await page.getByText(`${filterPoems(poems, { ...filters, query: 'Rubén Darío' }).length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('Ite, missa est');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator('#results a[href$="/poems/dario-1896-ite-misa-est/"]').count(), 1);
  for (const poem of samples) {
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { ...filters, query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Spanish a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of samples) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'es');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes('public domain in the United States'));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Martí poems support search, preserved saves and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('marti-versos-sencillos-'));
  const samples = [1, 9, 30, 46].map(number => selected.find(poem => poem.id === `marti-versos-sencillos-${String(number).padStart(3, '0')}`));
  const seed = { saved: ['rosa-blanca-marti', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Spanish', country: 'Cuba' };
  const filterUrl = `${base}?language=Spanish&country=Cuba#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('José Martí');
  await page.getByText('46 poems found', { exact: true }).waitFor();
  for (const poem of samples) {
    await page.getByLabel('Search the poetry library').fill(poem.title);
    const count = filterPoems(poems, { ...filters, query: poem.title }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(poem => poem.id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Spanish a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of samples) {
    assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'es');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Yu Xuanji poems support Chinese search, preserved saves and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('yu-xuanji-1899-'));
  assert.equal(selected.length, 2);
  const seed = { saved: ['teasdale-love-songs-barter', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Chinese', country: 'China' };
  const filterUrl = `${base}?language=Chinese&country=China#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['Yu Xuanji', '魚玄機']) {
    await page.getByLabel('Search the poetry library').fill(query);
    assert.equal(filterPoems(poems, { ...filters, query }).length, selected.length);
    await page.getByText('2 poems found', { exact: true }).waitFor();
  }
  const samples = [['willow', '瀟瀟風雨夜'], ['neighbour', '難得有心郎']];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `yu-xuanji-1899-${slug}`);
    for (const query of [poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `yu-xuanji-1899-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'zh-Hant');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/yu-xuanji/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('three Tang poets support search, saved data and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('qt805-'));
  assert.equal(selected.length, 18);
  const seed = { saved: ['li-he-siku-one', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Chinese', country: 'China' };
  const filterUrl = `${base}?language=Chinese&country=China#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [query, expected] of [['Li Ye', 15], ['李冶', 15], ['Yuan Chun', 2], ['元淳', 2], ['Haiyin', 1], ['海印', 1]]) {
    await page.getByLabel('Search the poetry library').fill(query);
    assert.equal(filterPoems(poems, { ...filters, query }).length, expected);
    await page.getByText(`${expected} ${expected === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  }
  const samples = [['ly-eight', '至高至明日月'], ['ly-longing', '絃腸一時斷'], ['yc-sisters', '題詩憑雁翼'], ['hy-boat', '水色連天色']];
  for (const [slug, query] of samples) {
    const poem = selected.find(item => item.id === `qt805-${slug}`);
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { ...filters, query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `qt805-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'zh-Hant');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  for (const author of ['li-ye', 'yuan-chun', 'haiyin']) {
    await staticPage.goto(`${base}poets/${author}/`);
    for (const poem of selected.filter(item => item.authorId === author)) {
      assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
    }
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Li He horse poems support variant search, saved data and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('li-he-horses-'));
  assert.equal(selected.length, 21);
  const seed = { saved: ['li-he-siku-one', 'qt805-ly-eight', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Chinese', country: 'China' };
  const filterUrl = `${base}?language=Chinese&country=China#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [query, expected] of [['Li He', 32], ['李賀', 32], ['馬詩二十三首', 21]]) {
    await page.getByLabel('Search the poetry library').fill(query);
    assert.equal(filterPoems(poems, { ...filters, query }).length, expected);
    await page.getByText(`${expected} poems found`, { exact: true }).waitFor();
  }
  const five = selected.find(poem => poem.id === 'li-he-horses-five');
  for (const query of ['大漠山如雪', '大漠沙如雪']) {
    await page.getByLabel('Search the poetry library').fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${five.id}/"]`).count(), 1, query);
  }
  const samples = [['two', '先擬蒺藜銜'], ['five', '大漠沙如雪'], ['six', '鬣焦朱色落'], ['nine', '飂叔去匆匆'], ['sixteen', '唐劍斬隋公'], ['twenty-three', '不解上青天']];
  for (const [slug, query] of samples) {
    const poem = selected.find(item => item.id === `li-he-horses-${slug}`);
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { ...filters, query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    if (slug === 'five') {
      assert.ok((await page.locator('.story').textContent()).includes('not inserted into this verse'));
      assert.equal(await page.locator('#original-panel .verse').textContent(), five.text);
    }
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `li-he-horses-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'zh-Hant');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/li-he/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Li He poems support Chinese search, saved data and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('li-he-siku-'));
  assert.equal(selected.length, 11);
  const seed = { saved: ['rossetti-1906-remember', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Chinese', country: 'China' };
  const filterUrl = `${base}?language=Chinese&country=China#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [query, expected] of [['Li He', 32], ['李賀', 32], ['南園十三首', 11]]) {
    await page.getByLabel('Search the poetry library').fill(query);
    assert.equal(filterPoems(poems, { ...filters, query }).length, expected);
    await page.getByText(`${expected} poems found`, { exact: true }).waitFor();
  }
  const samples = [['three', '桃膠迎夏香琥珀'], ['five', '男兒何不帶吳鈎'], ['ten', '邊讓今朝憶蔡邕'], ['thirteen', '燒燭照漁船']];
  for (const [slug, query] of samples) {
    const poem = selected.find(item => item.id === `li-he-siku-${slug}`);
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { ...filters, query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `li-he-siku-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'zh-Hant');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/li-he/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Rossetti poems support search, preserved saves and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('rossetti-1906-'));
  assert.equal(selected.length, 25);
  const seed = { saved: ['xue-tao-1906-friend', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'English', country: 'England' };
  const filterUrl = `${base}?language=English&country=England#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Christina Rossetti');
  assert.equal(filterPoems(poems, { ...filters, query: 'Christina Rossetti' }).length, 25);
  await page.getByText('25 poems found', { exact: true }).waitFor();
  const samples = [
    ['remember', 'remember me when I am gone away'],
    ['up-hill', 'beds for all who come'],
    ['may', 'nor any bird foregone its mate'],
    ['song-when-i-am-dead', 'plant thou no roses at my head'],
  ];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `rossetti-1906-${slug}`);
    await page.getByLabel('Search the poetry library').fill(fragment);
    const count = filterPoems(poems, { ...filters, query: fragment }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, fragment);
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `rossetti-1906-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'en');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/christina-rossetti/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected.filter(item => item.title === 'Song')) {
    assert.ok((await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).textContent()).includes(poem.disambiguation));
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Teasdale poems support English search, preserved saves and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('teasdale-love-songs-'));
  assert.equal(selected.length, 25);
  const seed = { saved: ['xue-tao-1906-friend', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'English', country: 'United States' };
  const filterUrl = `${base}?language=English&country=United+States#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Sara Teasdale');
  const authorMatches = filterPoems(poems, { ...filters, query: 'Sara Teasdale' });
  assert.ok(selected.every(poem => authorMatches.includes(poem)));
  assert.ok(authorMatches.some(poem => poem.id === 'recognized-lyric-classics-teasdale-soft-rains'));
  await page.getByText(`${authorMatches.length} poems found`, { exact: true }).waitFor();
  const samples = [
    ['barter', 'life has loveliness to sell'],
    ['i-shall-not-care', 'lean above me broken-hearted'],
    ['swans', 'tremulous water to hold'],
    ['spring-rain', 'lightning scrawled on the sky'],
  ];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `teasdale-love-songs-${slug}`);
    for (const query of [poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `teasdale-love-songs-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'en');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/sara-teasdale/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Further Xue Tao poems support Chinese search, saved data and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('xue-tao-further-1906-'));
  assert.equal(selected.length, 12);
  const seed = { saved: ['yu-xuanji-1899-willow', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Chinese', country: 'China' };
  const filterUrl = `${base}?language=Chinese&country=China#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['Xue Tao', '薛濤']) {
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { ...filters, query }).length;
    assert.equal(count, 26);
    await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  }
  const samples = [
    ['ninth-day-two', '金菊寒花滿院香'], ['painting', '白波分去遠荊吳'],
    ['new-clothes-two', '五靈仙馭五雲車'], ['zhang', '鷺識朱衣自不驚'],
  ];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `xue-tao-further-1906-${slug}`);
    for (const query of [poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `xue-tao-further-1906-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'zh-Hant');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/xue-tao/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Xue Tao poems support Chinese search, saved data and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('xue-tao-1906-'));
  assert.equal(selected.length, 14);
  const seed = { saved: ['whitman-1918-captain', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Chinese', country: 'China' };
  const filterUrl = `${base}?language=Chinese&country=China#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['Xue Tao', '薛濤']) {
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { ...filters, query }).length;
    await page.getByText(`${count} poems found`, { exact: true }).waitFor();
    assert.equal(count, selected.length + poems.filter(poem => poem.id.startsWith('xue-tao-further-1906-')).length);
  }
  const samples = [['pipes', '罷閱梵書聊一弄'], ['governor-one', '因令明月當庭燎'], ['scholar', '何用春闈榜下看'], ['willow', '一任南飛又北飛']];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `xue-tao-1906-${slug}`);
    for (const query of [poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `xue-tao-1906-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'zh-Hant');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/xue-tao/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Whitman poems support English search, saved data and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('whitman-1918-'));
  assert.equal(selected.length, 20);
  const seed = { saved: ['li-qingzhao-1881-more-seeking', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'English', country: 'United States' };
  const filterUrl = `${base}?language=English&country=United+States#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Walt Whitman');
  const authorCount = filterPoems(poems, { ...filters, query: 'Walt Whitman' }).length;
  await page.getByText(`${authorCount} poems found`, { exact: true }).waitFor();
  const samples = [['captain', 'our fearful trip is done'], ['america', 'varied carols I hear'], ['weave', 'the wiry threads to weave'], ['drums', "No bargainers' bargains by day"]];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `whitman-1918-${slug}`);
    for (const query of [poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `whitman-1918-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'en');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/walt-whitman/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Keats 1909 poems support English search, saved data and JavaScript-free reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('keats-1909-'));
  assert.equal(selected.length, 9);
  const seed = { saved: ['tao-yuanming-drinking-ming-04', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'English' };
  const filterUrl = `${base}?language=English#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('John Keats');
  const authorCount = filterPoems(poems, { ...filters, query: 'John Keats' }).length;
  await page.getByText(`${authorCount} poems found`, { exact: true }).waitFor();
  const samples = [['nightingale', 'beaded bubbles winking'], ['autumn', 'mists and mellow fruitfulness'], ['mermaid', 'Mermaid in the Zodiac']];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `keats-1909-${slug}`);
    for (const query of [poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `keats-1909-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'en');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/john-keats/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Blake copy Y poems support English search, saved data and JavaScript-free reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'william-blake');
  assert.equal(selected.length, 12);
  const seed = { saved: ['tao-yuanming-drinking-ming-05', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'English' };
  const filterUrl = `${base}?language=English#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('William Blake');
  await page.getByText('12 poems found', { exact: true }).waitFor();
  const samples = [['tyger', 'dare sieze the fire'], ['lilly', 'beauty bright'], ['garden-of-love', 'walking their rounds']];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `blake-copy-y-${slug}`);
    for (const query of [poem.displayTitle || poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `blake-copy-y-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'en');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/william-blake/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Obata versions support Chinese and English discovery and static reading', async () => {
  const ids = ['tang-316', 'tang-317', 'tang-318', 'tang-255', 'tang-269', 'tang-101', 'tang-100'];
  const seed = { saved: ['quiet-night-thought-li-bai', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Chinese#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Chinese' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const id of ids) {
    const poem = poems.find(item => item.id === id);
    const translation = poem.translations[0];
    const filters = { language: 'Chinese', readable: 'English' };
    await page.goto(`${base}?language=Chinese&readable=English#explore`);
    for (const query of [poem.text.split('\n')[0], translation.text.split('\n')[0]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByLabel('Translation language').selectOption({ label: 'English' });
    await page.getByRole('button', { name: 'Side by side' }).click();
    assert.equal(await page.locator('#translation-panel .verse').textContent(), translation.text);
    assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await page.locator('#translation-panel .translation-credit').textContent(), translation.translator);
    assert.ok((await page.locator('#translation-panel .translation-rights').textContent()).includes(translation.rights));
    assert.equal(await page.locator('#translation-panel .translation-rights a').getAttribute('href'), translation.source);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(base);
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('English');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.goto(`${base}poems/tang-269/`);
  await page.locator('#translation-panel').getByText(/Shigeyoshi Obata/).waitFor();
  await page.getByRole('button', { name: 'Focus mode' }).click();
  await page.setViewportSize({ width: 320, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const id of ids) {
    const poem = poems.find(item => item.id === id);
    const translation = poem.translations[0];
    assert.equal((await staticPage.goto(`${base}poems/${id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    const section = staticPage.locator('#translations section');
    assert.equal(await section.count(), 1);
    assert.equal(await section.locator('.verse').textContent(), translation.text);
    assert.equal(await section.locator('.verse').getAttribute('lang'), 'en');
    assert.ok((await section.textContent()).includes(translation.translator));
    assert.ok((await section.textContent()).includes(translation.rights));
    assert.equal(await section.locator('a').getAttribute('href'), translation.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Chamberlain versions support Japanese and English discovery and static reading', async () => {
  const ids = ['summer-grass-basho', 'basho-nozarashi-28', 'buson-1926-12', 'buson-1926-13', 'chiyo-ni-1927-46'];
  const seed = { saved: ['old-pond-basho', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Japanese' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const id of ids) {
    const poem = poems.find(item => item.id === id);
    const translation = poem.translations.find(item => item.language === 'English');
    const filters = { language: 'Japanese', readable: 'English' };
    await page.goto(`${base}?language=Japanese&readable=English#explore`);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
    for (const query of [poem.text, translation.text.split('\n')[0]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByLabel('Translation language').selectOption({ label: 'English' });
    await page.getByRole('button', { name: 'Side by side' }).click();
    assert.equal(await page.locator('#translation-panel .verse').textContent(), translation.text);
    assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await page.locator('#translation-panel .translation-credit').textContent(), translation.translator);
    assert.ok((await page.locator('#translation-panel .translation-rights').textContent()).includes(translation.rights));
    assert.equal(await page.locator('#translation-panel .translation-rights a').getAttribute('href'), translation.source);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(base);
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('English');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.goto(`${base}poems/summer-grass-basho/`);
  await page.locator('#translation-panel').getByText(/Basil Hall Chamberlain/).waitFor();
  await context.close();

  const fallback = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await fallback.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const id of ids) {
    const poem = poems.find(item => item.id === id);
    const translation = poem.translations.find(item => item.language === 'English');
    assert.equal((await staticPage.goto(`${base}poems/${id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    const section = staticPage.locator('#translations section');
    assert.equal(await section.count(), 1);
    assert.equal(await section.locator('.verse').textContent(), translation.text);
    assert.equal(await section.locator('.verse').getAttribute('lang'), 'en');
    assert.ok((await section.textContent()).includes(translation.translator));
    assert.ok((await section.textContent()).includes(translation.rights));
    assert.equal(await section.locator('a').getAttribute('href'), translation.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await fallback.close();
});

test('Fir-Flower versions support bilingual search, saved data and static reading', async () => {
  const cases = [
    ['tang-015', '言入黃花川', 'Every time I have started for the Yellow Flower River'],
    ['tang-016', '斜光照墟落', 'The slanting sun shines on the cluster of small houses'],
    ['tang-022', '絕頂一茅茨', 'On the Nothing-Beyond Peak'],
    ['tang-023', '幽意無斷絕', 'Solitary meditation is not suddenly snapped off'],
    ['tang-102', '青山橫北郭', 'Clear green hills at a right angle to the North wall'],
    ['tang-175', '鳳凰臺上鳳凰遊', 'The silver-crested love-pheasants strutted'],
    ['tang-268', '故人西辭黃鶴樓', 'I take leave of my dear old friend at the Yellow Crane Tower'],
  ];
  const seed = { saved: ['tang-006', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Chinese#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Chinese' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [id, original, translated] of cases) {
    const poem = poems.find(item => item.id === id);
    const translation = poem.translations.find(item => item.language === 'English');
    const filters = { language: 'Chinese', readable: 'English' };
    await page.goto(`${base}?language=Chinese&readable=English#explore`);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
    for (const query of [original, translated]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByLabel('Translation language').selectOption({ label: 'English' });
    await page.getByRole('button', { name: 'Side by side' }).click();
    assert.equal(await page.locator('#translation-panel .verse').textContent(), translation.text);
    if (id === 'tang-175') {
      assert.match(translation.text, /\n\nThe three hills/);
      assert.match(translation.text, /\n  Therefore am I sorrowful\.$/);
      assert.equal(await page.locator('#translation-panel .verse').evaluate(node => getComputedStyle(node).whiteSpace), 'pre-wrap');
    }
    assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await page.locator('#translation-panel .translation-credit').textContent(), translation.translator);
    assert.ok((await page.locator('#translation-panel .translation-rights').textContent()).includes(translation.rights));
    assert.equal(await page.locator('#translation-panel .translation-rights a').getAttribute('href'), translation.source);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...cases.map(([id]) => id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(base);
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('English');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.goto(`${base}poems/tang-015/`);
  await page.locator('#translation-panel').getByText(/Florence Ayscough.*Amy Lowell/).waitFor();
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [id] of cases) {
    const poem = poems.find(item => item.id === id);
    const translation = poem.translations.find(item => item.language === 'English');
    assert.equal((await staticPage.goto(`${base}poems/${id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    const section = staticPage.locator('#translations section');
    assert.equal(await section.count(), 1);
    assert.equal(await section.locator('.verse').textContent(), translation.text);
    assert.equal(await section.locator('.verse').getAttribute('lang'), 'en');
    assert.ok((await section.textContent()).includes(translation.translator));
    assert.ok((await section.textContent()).includes(translation.rights));
    assert.equal(await section.locator('a').getAttribute('href'), translation.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('early Tang translations support French and English discovery and static reading', async () => {
  const cases = [
    ['tang-020', 'French', '夕陽度西嶺', 'Le soleil a franchi'],
    ['tang-020', 'English', '夕陽度西嶺', 'Over the chain of giant peaks'],
    ['tang-128', 'French', '故人具雞黍', 'Un ancien ami m’offre une poule'],
    ['tang-041', 'English', '長安一片月', 'Beneath the light of the crescent moon'],
  ];
  const seed = { saved: ['tang-006', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const saved = new Set();
  await page.goto(`${base}?language=Chinese#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Chinese' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [id, language, original, translated] of cases) {
    const poem = poems.find(item => item.id === id);
    const translation = poem.translations.find(item => item.language === language);
    const filters = { language: 'Chinese', readable: language };
    await page.goto(`${base}?language=Chinese&readable=${language}#explore`);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
    for (const query of [original, translated]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByLabel('Translation language').selectOption({ label: language });
    await page.getByRole('button', { name: 'Side by side' }).click();
    assert.equal(await page.locator('#translation-panel .verse').textContent(), translation.text);
    assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), language === 'French' ? 'fr' : 'en');
    assert.equal(await page.locator('#translation-panel .translation-credit').textContent(), translation.translator);
    assert.ok((await page.locator('#translation-panel .translation-rights').textContent()).includes(translation.rights));
    assert.equal(await page.locator('#translation-panel .translation-rights a').getAttribute('href'), translation.source);
    if (!saved.has(id)) {
      await page.getByRole('button', { name: /Save poem/ }).click();
      await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
      saved.add(id);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...saved]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(base);
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('French');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.goto(`${base}poems/tang-020/`);
  const french = poems.find(poem => poem.id === 'tang-020').translations.find(item => item.language === 'French');
  await page.locator('#translation-panel').getByText(/Hervey de Saint-Denys/).waitFor();
  assert.equal(await page.locator('#translation-panel .verse').textContent(), french.text);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const id of ['tang-020', 'tang-128', 'tang-041']) {
    const poem = poems.find(item => item.id === id);
    const response = await staticPage.goto(`${base}poems/${id}/`);
    assert.equal(response.status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#translations section').count(), poem.translations.length);
    for (const [index, translation] of poem.translations.entries()) {
      const section = staticPage.locator('#translations section').nth(index);
      assert.equal(await section.locator('.verse').textContent(), translation.text);
      assert.equal(await section.locator('.verse').getAttribute('lang'), translation.language === 'French' ? 'fr' : 'en');
      assert.ok((await section.textContent()).includes(translation.translator));
      assert.ok((await section.textContent()).includes(translation.rights));
      assert.equal(await section.locator('a').getAttribute('href'), translation.source);
    }
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Waley translations support bilingual discovery, saved data and static reading', async () => {
  const cases = [
    ['tao-yuanming-drinking-ming-05', '採菊東籬下', 'I pluck chrysanthemums under the eastern hedge'],
    ['tao-yuanming-drinking-ming-09', '清晨聞叩門', 'In the quiet of the morning I heard a knock at my door'],
    ['tang-006', '花間一壺酒', 'A cup of wine, under the flowering trees'],
  ];
  const seed = { saved: ['li-he-horses-five', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const filters = { language: 'Chinese', readable: 'English' };
  const filterUrl = `${base}?language=Chinese&readable=English#explore`;
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [id, original, english] of cases) {
    const poem = poems.find(item => item.id === id);
    const translation = poem.translations[0];
    for (const query of [original, english]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: 'Side by side' }).click();
    assert.equal(await page.locator('#translation-panel .verse').textContent(), translation.text);
    assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'en');
    assert.equal(await page.locator('#translation-panel .translation-credit').textContent(), translation.translator);
    assert.ok((await page.locator('#translation-panel .translation-rights').textContent()).includes(translation.rights));
    assert.equal(await page.locator('#translation-panel .translation-rights a').getAttribute('href'), translation.source);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...cases.map(([id]) => id)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('English');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.goto(`${base}poems/tao-yuanming-drinking-ming-05/`);
  await page.locator('#translation-panel').getByText(/Arthur Waley/).waitFor();
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [id] of cases) {
    const poem = poems.find(item => item.id === id);
    const translation = poem.translations[0];
    const response = await staticPage.goto(`${base}poems/${id}/`);
    assert.equal(response.status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.locator('#translations .verse').textContent(), translation.text);
    assert.equal(await staticPage.locator('#translations .verse').getAttribute('lang'), 'en');
    assert.ok((await staticPage.locator('#translations').textContent()).includes(translation.translator));
    assert.ok((await staticPage.locator('#translations').textContent()).includes(translation.rights));
    assert.equal(await staticPage.locator('#translations a').getAttribute('href'), translation.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Tao Yuanming poems support Chinese search, saved data and JavaScript-free reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'tao-yuanming');
  assert.ok(selected.length >= 18);
  const seed = { saved: ['li-qingzhao-1881-red-lotus', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Chinese', country: 'China' };
  const filterUrl = `${base}?language=Chinese&country=China#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const name of ['Tao Yuanming', '陶淵明']) {
    await page.getByLabel('Search the poetry library').fill(name);
    const count = filterPoems(poems, { ...filters, query: name }).length;
    await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  }
  const samples = [['05', '採菊東籬下'], ['09', '清晨聞叩門'], ['17', '幽蘭生前庭'], ['04', '厲響思清晨'], ['15', '歲月相從過'], ['18', '載醪祛所感'], ['19', '拂衣歸田里']];
  for (const [number, fragment] of samples) {
    const poem = selected.find(item => item.id === `tao-yuanming-drinking-ming-${number}`);
    for (const query of [poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([number]) => `tao-yuanming-drinking-ming-${number}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'zh-Hant');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/tao-yuanming/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Li Qingzhao lyrics support Chinese search, saved data and JavaScript-free reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('li-qingzhao-1881-') && !poem.id.startsWith('li-qingzhao-1881-more-'));
  assert.equal(selected.length, 12);
  const seed = { saved: ['poe-1900-raven', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Chinese', country: 'China' };
  const filterUrl = `${base}?language=Chinese&country=China#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const name of ['Li Qingzhao', '李清照']) {
    await page.getByLabel('Search the poetry library').fill(name);
    const count = filterPoems(poems, { ...filters, query: name }).length;
    await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  }
  const samples = [
    ['red-lotus', '才下眉頭'],
    ['small-courtyard', '遠岫出山'],
    ['chrysanthemum', '人比黃花瘦'],
  ];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `li-qingzhao-1881-${slug}`);
    for (const query of [poem.displayTitle || poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `li-qingzhao-1881-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'zh-Hant');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/li-qingzhao/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('further Li Qingzhao lyrics support search, saved data and static mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('li-qingzhao-1881-more-'));
  assert.equal(selected.length, 6);
  const seed = { saved: ['li-qingzhao-1881-red-lotus', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'Chinese', country: 'China' };
  const filterUrl = `${base}?language=Chinese&country=China#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const name of ['Li Qingzhao', '李清照']) {
    await page.getByLabel('Search the poetry library').fill(name);
    const count = filterPoems(poems, { ...filters, query: name }).length;
    await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  }
  const samples = [['cold-window', '酒闌愛喜'], ['desolate-court', '清露晨梳'], ['seeking', '尋尋覓覓']];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `li-qingzhao-1881-more-${slug}`);
    for (const query of [poem.displayTitle || poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `li-qingzhao-1881-more-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Chinese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'zh-Hant');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/li-qingzhao/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Poe poems support English search, preserved saves and JavaScript-free reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'edgar-allan-poe');
  assert.equal(selected.length, 10);
  const seed = { saved: ['bilac-tarde-1919-remorso', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const filters = { language: 'English', country: 'United States' };
  const filterUrl = `${base}?language=English&country=United+States#explore`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Edgar Allan Poe');
  await page.getByText('10 poems found', { exact: true }).waitFor();
  const samples = [
    ['raven', 'darkness gave no token'],
    ['bells', 'tintinnabulation that so musically wells'],
    ['dreamland', 'bottomless vales and boundless floods'],
  ];
  for (const [slug, fragment] of samples) {
    const poem = selected.find(item => item.id === `poe-1900-${slug}`);
    for (const query of [poem.title, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...samples.map(([slug]) => `poe-1900-${slug}`)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-English a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'en');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/edgar-allan-poe/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Lorca romances support Spanish search, saved data and JavaScript-free mobile reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'federico-garcia-lorca');
  assert.equal(selected.length, 18);
  const seed = { saved: ['shakespeare-sonnet-18', 'unknown-preserved-id'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Spanish&country=Spain#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Spanish', country: 'Spain' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('federico garcia lorca');
  await page.getByText('18 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('verde que te quiero verde');
  const matches = filterPoems(poems, { language: 'Spanish', country: 'Spain', query: 'verde que te quiero verde' });
  await page.getByText(`${matches.length} ${matches.length === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const poem = selected.find(item => item.id === 'lorca-romancero-04');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, poem.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Spanish a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'es');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), item.id);
  }
  await staticPage.goto(`${base}poets/federico-garcia-lorca/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Bilac sonnets support Brazilian search, preserved saves and complete static reading', async () => {
  const ids = ['bilac-tarde-1919-cyclo', 'bilac-tarde-1919-patria', 'bilac-tarde-1919-lingua', 'bilac-tarde-1919-poeta', 'bilac-tarde-1919-sinos'];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const seed = { saved: ['hafiz-ibrahim-1922-virtues', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const filters = { language: 'Portuguese', country: 'Brazil' };
  await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [poem, fragment] of [[selected[2], 'virgens selvas e de oceano largo'], [selected[3], 'andaimes do edificio'], [selected[4], 'aspiração mais vasta']]) {
    for (const query of ['Olavo Bilac', poem.title, ...(poem.displayTitle ? [poem.displayTitle] : []), fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids.slice(2)]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/olavo-bilac/`);
  for (const id of ids) assert.equal(await staticPage.locator(`a[href$="/poems/${id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('further Bilac sonnets support complete search, saved data and static mobile reading', async () => {
  const ids = ['bilac-tarde-1919-fogo', 'bilac-tarde-1919-remorso', 'bilac-tarde-1919-symphonia'];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  const fragments = ['anciedade absurda', 'sinto o que esperdicei', 'adagio em harpas e violinos'];
  assert.ok(selected.every(Boolean));
  const seed = { saved: ['bilac-tarde-1919-lingua', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const filters = { language: 'Portuguese', country: 'Brazil' };
  const filterUrl = `${base}?language=Portuguese&country=Brazil#explore`;
  await page.goto(filterUrl);
  await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [index, poem] of selected.entries()) {
    for (const query of ['Olavo Bilac', poem.title, ...(poem.displayTitle ? [poem.displayTitle] : []), fragments[index]]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { ...filters, query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(filterUrl);
    await page.getByText(`${filterPoems(poems, filters).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/olavo-bilac/`);
  for (const id of [...seed.saved.slice(0, 1), ...ids]) assert.equal(await staticPage.locator(`a[href$="/poems/${id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('new Gonçalves Dias poems support Brazilian search and complete static reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('dias-cantos-1860-'));
  assert.equal(selected.length, 15);
  const seed = { saved: ['cancao-do-exilio-goncalves-dias', 'unknown-preserved-id'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese', country: 'Brazil' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('goncalves dias');
  await page.getByText('19 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('Porque tardas, Jatyr');
  const matches = filterPoems(poems, { language: 'Portuguese', country: 'Brazil', query: 'Porque tardas, Jatyr' });
  await page.getByText(`${matches.length} ${matches.length === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const poem = selected.find(item => item.id === 'dias-cantos-1860-leito');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, poem.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), item.id);
  }
  await staticPage.goto(`${base}poets/goncalves-dias/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Brazilian originals support place discovery, search and static reading', async () => {
  const ids = ['cancao-do-exilio-goncalves-dias', 'cachias-goncalves-dias', 'desejo-goncalves-dias', 'te-deum-goncalves-dias'];
  const selected = ids.map(id => poems.find(p => p.id === id));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const seed = { saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } };
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.locator('#countries .more-countries summary').click();
  const count = placeCounts(poems).find(p => p.place === 'Brazil').count;
  const card = page.locator('#countries').getByRole('link', { name: `Brazil ${count} poems`, exact: true });
  assert.equal(await card.locator('img').getAttribute('src'), '/ai-poems/assets/flags/br.svg');
  await card.click();
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('country'), 'Brazil');
  assert.ok(await page.locator('#results .poem-card-link').count() > 0);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Portuguese');
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese', country: 'Brazil' }).length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('gorgeiao');
  const searchCount = filterPoems(poems, { language: 'Portuguese', country: 'Brazil', query: 'gorgeiao' }).length;
  await page.getByText(`${searchCount} ${searchCount === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const exile = selected.find(p => p.id.startsWith('cancao-do-exilio'));
  await page.locator(`#results a[href$="/poems/${exile.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), exile.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'pt');
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.deepEqual(stored.saved, seed.saved);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    const link = staticPage.locator('#index-original-Portuguese').locator(`a[href$="/poems/${poem.id}/"]`);
    assert.equal(await link.count(), 1);
    await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    await staticPage.getByRole('link', { name: poem.author, exact: true }).click();
    assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/goncalves-dias/');
    for (const other of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${other.id}/"]`).count(), 1);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await staticPage.goto(base);
    await staticPage.locator('#complete-index summary').click();
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Auta de Souza originals support Brazilian search, sources and static reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('auta-horto-'));
  assert.equal(selected.length, 7);
  const seed = { saved: ['cancao-do-exilio-goncalves-dias'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
  const count = filterPoems(poems, { language: 'Portuguese', country: 'Brazil' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Auta de Sousa');
  await page.getByText('7 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('tudo desparece');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const poem = selected.find(p => p.id === 'auta-horto-supplica');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/auta-de-souza/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Castro Alves originals support Brazilian search, sources and static reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('castro-alves-'));
  assert.equal(selected.length, 9);
  const seed = { saved: ['cancao-do-exilio-goncalves-dias'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese', country: 'Brazil' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Castro Alves');
  await page.getByText('9 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('quero viver');
  const matching = filterPoems(poems, { language: 'Portuguese', country: 'Brazil', query: 'quero viver' });
  await page.getByText(`${matching.length} poems found`, { exact: true }).waitFor();
  const poem = selected.find(p => p.id === 'castro-alves-mocidade-e-morte');
  assert.equal(await page.locator('#results a[href$="/poems/firmina-cantos-uns-olhos/"]').count(), 1);
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/castro-alves/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Alphonsus originals support historical and modern-title search and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'alphonsus-de-guimaraens');
  assert.equal(selected.length, 8);
  const seed = { saved: ['cancao-do-exilio-goncalves-dias'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese', country: 'Brazil' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Alphonsus de Guimaraens');
  await page.getByText('8 poems found', { exact: true }).waitFor();
  for (const poem of selected) {
    const heading = page.locator(`#results a[href$="/poems/${poem.id}/"] h3`);
    assert.equal(await heading.textContent(), poem.displayTitle || poem.title);
    assert.equal(await heading.getAttribute('lang'), 'pt');
    assert.equal(await heading.getAttribute('dir'), poem.displayTitle ? 'auto' : 'ltr');
  }
  const cardIds = await page.locator('#results .poem-card-link').evaluateAll(links => links.map(link => new URL(link.href).pathname.split('/').filter(Boolean).at(-1)));
  const nextIndex = cardIds.findIndex((id, index) => index > 0 && selected.find(poem => poem.id === id)?.displayTitleLang);
  assert.ok(nextIndex > 0);
  await page.locator('#results .poem-card-link').nth(nextIndex - 1).click();
  const nextTitle = page.locator('[data-journey-next] strong');
  await nextTitle.waitFor({ state: 'visible' });
  assert.equal(await nextTitle.textContent(), selected.find(poem => poem.id === cardIds[nextIndex]).displayTitle);
  assert.equal(await nextTitle.getAttribute('lang'), 'pt');
  assert.equal(await nextTitle.getAttribute('dir'), 'auto');
  await page.goBack();
  await page.getByText('8 poems found', { exact: true }).waitFor();
  const ysmalia = selected.find(poem => poem.id === 'alphonsus-ysmalia');
  for (const query of ['Ismália', 'Ysmalia']) {
    await page.getByLabel('Search the poetry library').fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${ysmalia.id}/"]`).count(), 1);
  }
  await page.locator(`#results a[href$="/poems/${ysmalia.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), ysmalia.text);
  assert.ok((await page.locator('main').textContent()).includes('Ysmalia'));
  assert.equal(await page.getByRole('link', { name: ysmalia.sourceTitle }).getAttribute('href'), ysmalia.source);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(ysmalia.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  for (const section of ['#shelf-items', '#recent-items']) {
    const title = page.locator(`${section} a[href$="/poems/${ysmalia.id}/"] strong`);
    assert.equal(await title.textContent(), 'Ismália');
    assert.equal(await title.getAttribute('lang'), 'pt');
    assert.equal(await title.getAttribute('dir'), 'auto');
  }
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) {
    const link = staticPage.locator(`#index-original-Portuguese a[href$="/poems/${item.id}/"]`);
    assert.equal(await link.count(), 1);
    assert.equal(await link.locator('span').first().getAttribute('lang'), 'pt');
  }
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await staticPage.locator('.reader-intro h1').getAttribute('lang'), 'pt');
    assert.equal(await staticPage.locator('.reader-intro h1').getAttribute('dir'), item.displayTitle ? 'auto' : 'ltr');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/alphonsus-de-guimaraens/`);
  for (const item of selected) {
    const link = staticPage.locator(`a[href$="/poems/${item.id}/"]`);
    assert.equal(await link.count(), 1);
    assert.equal(await link.locator('strong').getAttribute('lang'), 'pt');
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Dante poems support Italian discovery, preserved saves and complete static reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('dante-vita-nuova-'));
  assert.equal(selected.length, 30);
  const seed = { saved: ['amor-e-fogo-camoes'], recent: ['castellana-095'], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Italian&country=Italy#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Italian', country: 'Italy' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const search = page.getByLabel('Search the poetry library');
  await search.fill('Dante Alighieri');
  await page.getByText('30 poems found', { exact: true }).waitFor();
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const [query, id] of [['tanto gentile e tanto onesta pare', 'dante-vita-nuova-018'], ['era venuta ne la mente mia', 'dante-vita-nuova-024'], ['li occhi dolenti per pieta del core', 'dante-vita-nuova-021']]) {
    await search.fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1);
  }
  const poem = selected.find(item => item.id === 'dante-vita-nuova-021');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Italian a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200, item.id);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'it');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/dante-alighieri/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Camões sonnets support Portuguese discovery, existing saves and static mixed-language reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('camoes-soneto-1843-'));
  assert.equal(selected.length, 48);
  const seed = { saved: ['amor-e-fogo-camoes'], recent: ['castellana-095'], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&country=Portugal#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese', country: 'Portugal' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const search = page.getByLabel('Search the poetry library');
  await search.fill('Luis de Camoes');
  await page.getByText('49 poems found', { exact: true }).waitFor();
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.equal(await page.locator('#results a[href$="/poems/amor-e-fogo-camoes/"]').count(), 1);
  for (const [query, id] of [['sete anos de pastor jaco', 'camoes-soneto-1843-029'], ['razao e ja que minha confianca', 'camoes-soneto-1843-049'], ['algua cousa a dor que me ficou', 'camoes-soneto-1843-019']]) {
    await search.fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1);
  }
  await search.fill('sete anos de pastor jaco');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const poem = selected.find(item => item.id === 'camoes-soneto-1843-029');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(`${base}poems/camoes-soneto-1843-043/`);
  const foreignLine = page.locator('#original-panel .verse span[lang="es"]');
  assert.equal(await foreignLine.textContent(), 'La vuestra falsa fe, y el amor mio.');
  assert.equal(await foreignLine.getAttribute('dir'), 'auto');
  await page.getByRole('button', { name: 'Focus mode' }).click();
  await page.getByRole('button', { name: 'Exit focus mode' }).waitFor();
  assert.equal(await foreignLine.textContent(), 'La vuestra falsa fe, y el amor mio.');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200, item.id);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    if (item.id === 'camoes-soneto-1843-043') assert.equal(await verse.locator('span[lang="es"]').textContent(), 'La vuestra falsa fe, y el amor mio.');
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/luis-de-camoes/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.equal(await staticPage.locator('a[href$="/poems/amor-e-fogo-camoes/"]').count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Bécquer Rimas support discovery, existing saves and JavaScript-free reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('becquer-rima-'));
  assert.equal(selected.length, 74);
  const seed = { saved: ['castellana-095'], recent: ['castellana-096'], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Spanish&country=Spain#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Spanish', country: 'Spain' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const search = page.getByLabel('Search the poetry library');
  await search.fill('Becquer');
  await page.getByText('76 poems found', { exact: true }).waitFor();
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const id of ['castellana-095', 'castellana-096']) assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1);
  const poem = selected.find(item => item.id === 'becquer-rima-053');
  for (const query of ['volveran las oscuras golondrinas', 'como yo te he querido']) {
    await search.fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.ok((await page.locator('.source-note').textContent()).includes('Online Distributed Proofreading Team'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Spanish a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'es');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/gustavo-a-becquer/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const id of ['castellana-095', 'castellana-096']) assert.equal(await staticPage.locator(`a[href$="/poems/${id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Maria Firmina originals support Brazilian discovery, saved data and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'maria-firmina-dos-reis');
  assert.equal(selected.length, 11);
  const seed = { saved: ['sor-juana-1689-hombres-necios'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese', country: 'Brazil' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const search = page.getByLabel('Search the poetry library');
  await search.fill('Maria Firmina dos Reis');
  await page.getByText('11 poems found', { exact: true }).waitFor();
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  const poem = selected.find(item => item.id === 'firmina-cantos-uma-tarde-no-cuman');
  for (const query of ['uma tarde no cuma', 'phrases tuas']) {
    await search.fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.ok((await page.locator('.story').textContent()).includes('modernized transcription give ‘fases’'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/maria-firmina-dos-reis/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Sor Juana originals support Mexican discovery, saved data and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'sor-juana-ines-de-la-cruz');
  assert.equal(selected.length, 22);
  const seed = { saved: ['may-ziade-fleurs-automne'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Spanish&country=Mexico#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Spanish', country: 'Mexico' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const search = page.getByLabel('Search the poetry library');
  await search.fill('Sor Juana Ines');
  await page.getByText('22 poems found', { exact: true }).waitFor();
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  const poem = selected.find(item => item.id === 'sor-juana-1689-perseguirme-mundo');
  for (const query of ['en perseguirme, mundo, que interesas', 'despojo civil']) {
    await search.fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.ok((await page.locator('.story').textContent()).includes('later editions use ‘pensamiento’'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Spanish a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'es');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/sor-juana-ines-de-la-cruz/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('May Ziadé originals support multilingual discovery, saved data and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'may-ziade');
  assert.equal(selected.length, 18);
  const seed = { saved: ['narcisa-nebulosas-voto'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=French&country=Lebanon#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'French', country: 'Lebanon' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const search = page.getByLabel('Search the poetry library');
  for (const query of ['May Ziade', 'Isis Copia', 'مي زيادة']) {
    await search.fill(query);
    await page.getByText('18 poems found', { exact: true }).waitFor();
  }
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  await search.fill('frisson de baiser');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const poem = selected.find(item => item.id === 'may-ziade-fleurs-apres-le-travail');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-French a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'fr');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/may-ziade/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Narcisa Amália originals support Brazilian search, saved data and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'narcisa-amalia');
  assert.equal(selected.length, 11);
  const seed = { saved: ['teresa-fuente-1877-01'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese', country: 'Brazil' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const search = page.getByLabel('Search the poetry library');
  await search.fill('Narcisa Amalia');
  await page.getByText('11 poems found', { exact: true }).waitFor();
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  await search.fill('aflita');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator('#results a[href$="/poems/narcisa-nebulosas-afflicta/"]').count(), 1);
  await search.fill('sulcado de dor');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const poem = selected.find(item => item.id === 'narcisa-nebulosas-o-africano-e-o-poeta');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/narcisa-amalia/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Francisca Júlia originals support discovery, preserved saves and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'francisca-julia');
  assert.equal(selected.length, 24);
  const seed = { saved: ['cancao-do-exilio-goncalves-dias'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese', country: 'Brazil' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Francisca Julia');
  await page.getByText('24 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('musa impassivel');
  await page.getByText('2 poems found', { exact: true }).waitFor();
  const opening = selected.find(poem => poem.id === 'francisca-julia-marmores-01');
  const closing = selected.find(poem => poem.id === 'francisca-julia-ballada-18');
  for (const poem of [opening, closing]) {
    const card = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
    assert.equal(await card.count(), 1);
    assert.ok((await card.textContent()).includes(poem.disambiguation));
  }
  await page.locator(`#results a[href$="/poems/${opening.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), opening.text);
  assert.equal(await page.getByRole('link', { name: opening.sourceTitle }).getAttribute('href'), opening.source);
  assert.equal(await page.getByRole('link', { name: `${opening.contextSourceTitle} ↗` }).getAttribute('href'), opening.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(opening.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'pt');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/francisca-julia/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('expanded French classics support search, attribution and static reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('hugo-contemplations-'));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=French#explore`);
  const count = filterPoems(poems, { language: 'French' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  const seed = { saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } };
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('mes vers fuiraient');
  const matches = filterPoems(poems, { language: 'French', query: 'mes vers fuiraient' });
  await page.getByText(`${matches.length} ${matches.length === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const poem = selected.find(p => p.id === 'hugo-contemplations-2-02');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'fr');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.deepEqual(stored.saved, seed.saved);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) {
    assert.equal(await staticPage.locator(`#index-original-French a[href$="/poems/${item.id}/"]`).count(), 1);
  }
  for (const id of ['hugo-contemplations-1-15', 'hugo-contemplations-2-02', 'hugo-contemplations-3-27']) {
    const item = poems.find(p => p.id === id);
    await staticPage.goto(`${base}poems/${id}/`);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), item.text);
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Victor Hugo', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/victor-hugo/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Baudelaire additions support discovery, saved data and complete static mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('baudelaire-fleurs-1861-'));
  assert.equal(selected.length, 48);
  const seed = { saved: ['baudelaire-l-albatros'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=French#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'French' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Charles Baudelaire');
  await page.getByText('62 poems found', { exact: true }).waitFor();
  await page.goto(`${base}?language=French&form=Sonnet&q=Charles%20Baudelaire#explore`);
  await page.getByText('32 poems found', { exact: true }).waitFor();
  await page.goto(`${base}?language=French#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'French' }).length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('la rue assourdissante autour de moi hurlait');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const passante = selected.find(poem => poem.id.endsWith('-093'));
  await page.locator(`#results a[href$="/poems/${passante.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), passante.text);
  assert.equal(await page.getByRole('link', { name: passante.sourceTitle }).getAttribute('href'), passante.source);
  assert.equal(await page.getByRole('link', { name: `${passante.contextSourceTitle} ↗` }).getAttribute('href'), passante.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(passante.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-French a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    await staticPage.goto(`${base}poems/${poem.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await staticPage.locator('.reader-intro h1').textContent(), poem.title);
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'fr');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), poem.id);
  }
  await staticPage.goto(`${base}poets/charles-baudelaire/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.equal(await staticPage.locator('a[href$="/poems/baudelaire-l-albatros/"]').count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Apollinaire originals support complete discovery, saved data and static mobile reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('apollinaire-alcools-'));
  assert.equal(selected.length, 34);
  const seed = { saved: ['demain-des-laube-hugo'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=French#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'French' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Guillaume Apollinaire');
  await page.getByText('34 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('devant devant le zinc');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const zone = selected.find(p => p.id === 'apollinaire-alcools-01');
  await page.locator(`#results a[href$="/poems/${zone.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), zone.text);
  assert.equal(await page.getByRole('link', { name: zone.sourceTitle }).getAttribute('href'), zone.source);
  assert.equal(await page.getByRole('link', { name: `${zone.contextSourceTitle} ↗` }).getAttribute('href'), zone.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(zone.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-French a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'fr');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/guillaume-apollinaire/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Desbordes-Valmore originals support full-text search, saved data and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'marceline-desbordes-valmore');
  assert.equal(selected.length, 14);
  const seed = { saved: ['demain-des-laube-hugo'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=French&country=France#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'French', country: 'France' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Marceline Desbordes-Valmore');
  await page.getByText('14 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('lointain hameau');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const fiancee = selected.find(poem => poem.id.endsWith('-fiancee'));
  await page.locator(`#results a[href$="/poems/${fiancee.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), fiancee.text);
  assert.equal(await page.getByRole('link', { name: fiancee.sourceTitle }).getAttribute('href'), fiancee.source);
  assert.equal(await page.getByRole('link', { name: `${fiancee.contextSourceTitle} ↗` }).getAttribute('href'), fiancee.contextSource);
  assert.ok((await page.locator('.story').textContent()).includes('partly ink-obscured'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(fiancee.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-French a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'fr');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/marceline-desbordes-valmore/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('expanded Italian classics support search, attribution and static reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('leopardi-canti-'));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Italian#explore`);
  const count = filterPoems(poems, { language: 'Italian' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  const seed = { saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } };
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('rimembri ancora');
  const matches = filterPoems(poems, { language: 'Italian', query: 'rimembri ancora' });
  await page.getByText(`${matches.length} ${matches.length === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const poem = selected.find(p => p.id === 'leopardi-canti-21');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'it');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.deepEqual(stored.saved, seed.saved);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Italian a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const id of ['leopardi-canti-21', 'leopardi-canti-25', 'leopardi-canti-34']) {
    const item = poems.find(p => p.id === id);
    await staticPage.goto(`${base}poems/${id}/`);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), item.text);
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Giacomo Leopardi', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/giacomo-leopardi/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Petrarch sonnets support Italian search, source credits and static mobile reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('petrarch-rime-'));
  assert.equal(selected.length, 59);
  const seed = { saved: ['linfinito-leopardi'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Italian#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Italian' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Francesco Petrarca');
  await page.getByText('59 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('fuggir intenti');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const solo = selected.find(p => p.id === 'petrarch-rime-028');
  await page.locator(`#results a[href$="/poems/${solo.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), solo.text);
  assert.equal(await page.getByRole('link', { name: solo.sourceTitle }).getAttribute('href'), solo.source);
  assert.equal(await page.getByRole('link', { name: `${solo.contextSourceTitle} ↗` }).getAttribute('href'), solo.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
  assert.ok((await page.locator('main').textContent()).includes('not the modern Canzoniere sequence'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(solo.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Italian a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'it');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/francesco-petrarca/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Machado originals support Brazilian discovery, source credits and static reading', async () => {
  const selected = poems.filter(p => p.authorId === 'machado-de-assis');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Portuguese&country=Brazil#explore`);
  const count = filterPoems(poems, { language: 'Portuguese', country: 'Brazil' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  const seed = { saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } };
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('bailando no ar');
  const matches = filterPoems(poems, { language: 'Portuguese', country: 'Brazil', query: 'bailando no ar' });
  await page.getByText(`${matches.length} ${matches.length === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const poem = selected.find(p => p.id === 'machado-circulo-vicioso');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'pt');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.deepEqual(stored.saved, seed.saved);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Portuguese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const id of ['machado-circulo-vicioso', 'machado-fe', 'machado-caridade']) {
    const item = poems.find(p => p.id === id);
    await staticPage.goto(`${base}poems/${id}/`);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), item.text);
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Machado de Assis', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/machado-de-assis/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Bashō travel verses support Japanese search, credits and static reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('basho-oku-'));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese#explore`);
  const count = filterPoems(poems, { language: 'Japanese' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  const seed = { saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } };
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('閑さや岩にしみ入る');
  const matches = filterPoems(poems, { language: 'Japanese', query: '閑さや岩にしみ入る' });
  await page.getByText(`${matches.length} ${matches.length === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const poem = selected.find(p => p.id === 'basho-oku-22');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ja');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes('CC BY-SA 4.0'));
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.deepEqual(stored.saved, seed.saved);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Japanese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const id of ['basho-oku-20', 'basho-oku-22', 'basho-oku-38', 'basho-oku-40', 'old-pond-basho', 'summer-grass-basho', 'mogami-river-basho']) {
    const item = poems.find(p => p.id === id);
    await staticPage.goto(`${base}poems/${id}/`);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), item.text);
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Matsuo Bashō', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/matsuo-basho/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Bashō Nozarashi verses support search, credits and static reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('basho-nozarashi-'));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese&country=Japan#explore`);
  const count = filterPoems(poems, { language: 'Japanese', country: 'Japan' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  const seed = { saved: ['old-pond-basho'], recent: [], extra: { keep: true } };
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('山路來て何やらゆかし');
  const matches = filterPoems(poems, { language: 'Japanese', country: 'Japan', query: '山路來て何やらゆかし' });
  await page.getByText(`${matches.length} ${matches.length === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const poem = selected.find(p => p.id === 'basho-nozarashi-35');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ja');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.match(await page.locator('.source-note').textContent(), /CC BY-SA 4\.0/);
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.deepEqual(stored.saved, seed.saved);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Japanese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const id of ['basho-nozarashi-15', 'basho-nozarashi-31', 'basho-nozarashi-35', 'basho-oku-22', 'old-pond-basho']) {
    const item = poems.find(p => p.id === id);
    await staticPage.goto(`${base}poems/${id}/`);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), item.text);
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Matsuo Bashō', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/matsuo-basho/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Buson verses support search, preserved saves, credits and static reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('buson-1926-'));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese&country=Japan#explore`);
  const count = filterPoems(poems, { language: 'Japanese', country: 'Japan' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  const seed = { saved: ['spring-sea-buson'], recent: [], extra: { keep: true } };
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const poem = selected.find(p => p.id === 'buson-1926-20');
  await page.getByLabel('Search the poetry library').fill(poem.text);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ja');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.match(await page.locator('.source-note').textContent(), /public domain in the United States/);
  await page.getByRole('button', { name: /Save poem/ }).click();
  assert.equal(await page.getByRole('button', { name: /Saved to your shelf/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('spring-sea-buson'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Japanese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const id of ['buson-1926-01', 'buson-1926-12', 'buson-1926-20', 'buson-1926-30', 'spring-sea-buson', 'rapeseed-flowers-buson']) {
    const item = poems.find(p => p.id === id);
    await staticPage.goto(`${base}poems/${id}/`);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), item.text);
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Yosa Buson', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/yosa-buson/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Issa hokku support Japanese discovery, saved data and static mobile reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'kobayashi-issa');
  assert.equal(selected.length, 39);
  const seed = { saved: ['spring-sea-buson'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese&country=Japan#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Japanese', country: 'Japan' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('小林一茶');
  await page.getByText('39 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('蕎麦屋の前の箸の山');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const poem = selected.find(item => item.text.includes('蕎麦屋の前の箸の山'));
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.match(await page.locator('.story').textContent(), /蕎麦屋の前.*そば屋が前/);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Japanese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'ja');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/kobayashi-issa/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Chiyo-ni hokku support Japanese search, preserved saves and static mobile reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'kaga-no-chiyo');
  assert.equal(selected.length, 73);
  const seed = { saved: ['issa-1902-14'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese&country=Japan#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Japanese', country: 'Japan' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('加賀千代女');
  await page.getByText('73 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('千代尼');
  await page.getByText('73 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('どちらの世話で水の音');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const poem = selected.find(item => item.text.includes('どちらの世話で水の音'));
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Japanese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'ja');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/kaga-no-chiyo/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Ogura waka support Japanese discovery, saved data and complete static mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('ogura-1900-') && Number(poem.id.slice(-3)) <= 40);
  assert.equal(selected.length, 40);
  const seed = { saved: ['issa-1902-14'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese&country=Japan#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Japanese', country: 'Japan' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('元良親王');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('みをつくしても');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const poem = selected[19];
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.story').textContent()).includes('あはんこそ思ふ'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Japanese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'ja');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/prince-motoyoshi/`);
  assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('further Ogura waka support native-name search, saved data and static mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('ogura-1900-') && Number(poem.id.slice(-3)) >= 41 && Number(poem.id.slice(-3)) <= 65);
  assert.equal(selected.length, 25);
  const seed = { saved: ['ogura-1900-020'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese&country=Japan#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Japanese', country: 'Japan' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('紫式部');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('よはの月影');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const poem = selected.find(item => item.id === 'ogura-1900-057');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.story').textContent()).includes('夜半の月かな'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Japanese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'ja');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/murasaki-shikibu/`);
  assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('final Ogura waka support Japanese search, saved data and static mobile reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('ogura-1900-') && Number(poem.id.slice(-3)) >= 66 && Number(poem.id.slice(-3)) <= 100);
  assert.equal(selected.length, 35);
  const seed = { saved: ['ogura-1900-057'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese&country=Japan#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Japanese', country: 'Japan' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('式子内親王');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('よはりもぞする');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  const poem = selected.find(item => item.id === 'ogura-1900-089');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Japanese a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'ja');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/princess-shikishi/`);
  assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('al-Mutanabbī poems support Arabic search, RTL, saved data and static reading', async () => {
  const selected = poems.filter(p => p.id.startsWith('mutanabbi-1890-'));
  assert.equal(selected.length, 10);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  const count = filterPoems(poems, { language: 'Arabic' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const poem = selected[7];
  await page.getByLabel('Search the poetry library').fill(poem.title);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ar');
  assert.equal(await page.locator('#original-panel .verse').getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('let-the-days-do-as-they-will'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'ar');
    assert.equal(await verse.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'al-Mutanabbī', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/al-mutanabbi/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Abū Firās poems support Arabic search, RTL, saved data and static reading', async () => {
  const selected = poems.filter(poem => poem.id.startsWith('abu-firas-1895-'));
  assert.equal(selected.length, 10);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  const count = filterPoems(poems, { language: 'Arabic' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const poem = selected.find(entry => entry.id === 'abu-firas-1895-dove');
  await page.getByLabel('Search the poetry library').fill(poem.title);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('let-the-days-do-as-they-will'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Abū Firās al-Ḥamdānī', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/abu-firas-al-hamdani/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('al-Khansāʾ originals support Arabic search, source notes and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'al-khansa');
  assert.equal(selected.length, 8);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('الخنساء');
  const matches = filterPoems(poems, { language: 'Arabic', query: 'الخنساء' });
  assert.ok(matches.some(item => item.id === 'taymur-1303-biyad-al-afaf'));
  await page.getByText(`${matches.length} poems found`, { exact: true }).waitFor();
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.equal(await page.locator('#results a[href$="/poems/taymur-1303-biyad-al-afaf/"]').count(), 1);
  const poem = selected.find(item => item.id === 'khansa-1895-women-say');
  await page.getByLabel('Search the poetry library').fill(poem.title);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('let-the-days-do-as-they-will'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'al-Khansāʾ', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/al-khansa/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Warda al-Yazijī originals support Arabic search, saved data and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'warda-al-yaziji');
  assert.equal(selected.length, 18);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('وردة اليازجي');
  await page.getByText('18 poems found', { exact: true }).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  await page.getByLabel('Search the poetry library').fill('ذابت عليها بالصبابة مهجتي');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator('#results a[href$="/poems/warda-yaziji-more-friend-letter/"]').count(), 1);
  const poem = selected.find(item => item.id === 'warda-yaziji-1887-friend-away');
  await page.getByLabel('Search the poetry library').fill('فجرت دموعي كالسحائب عندما');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(poem.rights));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('let-the-days-do-as-they-will'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Warda al-Yazijī', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/warda-al-yaziji/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Nasif response supports complete-text discovery, saved data and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'malak-hifni-nasif');
  assert.equal(selected.length, 1);
  const [poem] = selected;
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['ملك حفني ناصف', 'Malak Hifni Nasif', 'الضرورة للخروج فحيهل', 'لم ترى رأيي فيا ويل']) {
    await page.getByLabel('Search the poetry library').fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(poem.rights));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('let-the-days-do-as-they-will'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${poem.id}/"]`).count(), 1);
  await staticPage.goto(`${base}poems/${poem.id}/`);
  const original = staticPage.locator('#original-panel .verse');
  assert.equal(await original.textContent(), poem.text);
  assert.equal(await original.getAttribute('lang'), 'ar');
  assert.equal(await original.getAttribute('dir'), 'rtl');
  assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
  assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await staticPage.getByRole('link', { name: 'Malak Hifni Nasif', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/malak-hifni-nasif/');
  assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('al-Zahawi originals support Arabic discovery, saved data and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'jamil-sidqi-al-zahawi');
  assert.equal(selected.length, 2);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['جميل صدقي الزهاوي', 'Jamil Sidqi al-Zahawi']) {
    await page.getByLabel('Search the poetry library').fill(query);
    await page.getByText('2 poems found', { exact: true }).waitFor();
    for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  }
  const poem = selected.find(item => item.id === 'zahawi-1909-tumbler-pigeons');
  await page.getByLabel('Search the poetry library').fill('تصعيد ورقص في الهواء');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(poem.rights));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('let-the-days-do-as-they-will'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Jamīl Ṣidqī al-Zahāwī', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/jamil-sidqi-al-zahawi/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Marrash originals support Arabic discovery, faith and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'maryana-marrash');
  assert.equal(selected.length, 22);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['مريانا مراش', 'Maryana Marrash']) {
    await page.getByLabel('Search the poetry library').fill(query);
    await page.getByText('22 poems found', { exact: true }).waitFor();
    for (let shown = 8; shown < selected.length; shown += 8) {
      await page.getByRole('button', { name: /Show more poems/ }).click();
    }
    for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  }
  await page.getByLabel('Search the poetry library').fill('ليت النسا لا يلدن مثلهن');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator('#results a[href$="/poems/maryana-marrash-1893-salma-elegy/"]').count(), 1);
  const poem = selected.find(item => item.id === 'maryana-marrash-1893-mary-inscription');
  await page.goto(`${base}?language=Arabic&theme=Faith&q=${encodeURIComponent('مريانا مراش')}#explore`);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(poem.rights));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('let-the-days-do-as-they-will'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Maryana Marrash', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/maryana-marrash/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('additional Arabic voices support complete-text search, saved data and static RTL reading', async () => {
  const ids = [
    'hafiz-ibrahim-1922-truth-and-homeland',
    'maryana-marrash-1893-newborn-greeting',
    'maryana-marrash-1893-photograph',
    'maryana-marrash-1893-bereaved-mother',
  ];
  const selected = ids.map(id => poems.find(poem => poem.id === id));
  assert.ok(selected.every(Boolean));
  const [hafiz, newborn] = selected;
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['حافظ إبراهيم', 'Hafiz Ibrahim', 'فإنما في القلة المنجح']) {
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { language: 'Arabic', query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${hafiz.id}/"]`).count(), 1, query);
  }
  await page.locator(`#results a[href$="/poems/${hafiz.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), hafiz.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: hafiz.sourceTitle }).getAttribute('href'), hafiz.source);
  assert.equal(await page.getByRole('link', { name: `${hafiz.contextSourceTitle} ↗` }).getAttribute('href'), hafiz.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByLabel('Search the poetry library').fill('فإنها ملاك بالبشر يبتسم');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${newborn.id}/"]`).click();
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [seed.saved[0], hafiz.id, newborn.id]) assert.ok(stored.saved.includes(id));
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    await staticPage.goto(`${base}poems/${poem.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), poem.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Ḥāfiẓ Ibrāhīm language poem supports title search, saved data and static RTL reading', async () => {
  const poem = poems.find(item => item.id === 'hafiz-ibrahim-language-1922');
  assert.ok(poem);
  const seed = { saved: ['hafiz-ibrahim-1922-truth-and-homeland', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic&country=Egypt#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic', country: 'Egypt' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['حافظ إبراهيم', 'Hafiz Ibrahim', 'لسان حال اللغة العربية', 'اللغة العربية تنعى حظها بين أهلها', 'أنا البحر في أحشائه الدر كامن']) {
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { language: 'Arabic', country: 'Egypt', query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
  }
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, poem.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${poem.id}/"]`).count(), 1);
  const response = await staticPage.goto(`${base}poems/${poem.id}/`);
  assert.equal(response.status(), 200);
  const original = staticPage.locator('#original-panel .verse');
  assert.equal(await original.textContent(), poem.text);
  assert.equal(await original.getAttribute('lang'), 'ar');
  assert.equal(await original.getAttribute('dir'), 'rtl');
  assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
  assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
  assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await staticPage.goto(`${base}poets/hafiz-ibrahim/`);
  for (const id of [seed.saved[0], poem.id]) assert.equal(await staticPage.locator(`a[href$="/poems/${id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('additional 1922 Ḥāfiẓ Ibrāhīm poems support title and joined-text search and static RTL reading', async () => {
  const ids = ['hafiz-ibrahim-1922-virtues', 'hafiz-ibrahim-1922-privileges'];
  const selected = ids.map(id => poems.find(item => item.id === id));
  assert.ok(selected.every(Boolean));
  const seed = { saved: ['hafiz-ibrahim-language-1922', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic&country=Egypt#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic', country: 'Egypt' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [poem, fragment] of [[selected[0], 'بخصب النفوس فرويتهن'], [selected[1], 'أمة اليابان جازت دارة الشهب']]) {
    for (const query of [poem.title, poem.displayTitle, fragment]) {
      await page.getByLabel('Search the poetry library').fill(query);
      const count = filterPoems(poems, { language: 'Arabic', country: 'Egypt', query }).length;
      await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
      assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1, query);
    }
    await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
    const verse = page.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'ar');
    assert.equal(await verse.getAttribute('dir'), 'rtl');
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(`${base}?language=Arabic&country=Egypt#explore`);
    await page.getByText(`${filterPoems(poems, { language: 'Arabic', country: 'Egypt' }).length} poems found`, { exact: true }).waitFor();
  }
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, ...ids]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), poem.text);
    assert.equal(await verse.getAttribute('lang'), 'ar');
    assert.equal(await verse.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/hafiz-ibrahim/`);
  for (const id of [seed.saved[0], ...ids]) assert.equal(await staticPage.locator(`a[href$="/poems/${id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Teresa poems support bilingual search, historical translations and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'teresa-of-avila');
  assert.equal(selected.length, 11);
  assert.equal(selected.filter(poem => poem.translations.length).length, 7);
  const poem = selected.find(item => item.id === 'teresa-fuente-1877-01');
  const translation = poem.translations[0];
  const seed = { saved: ['labe-1887-14'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Spanish#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Spanish' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const search = page.getByLabel('Search the poetry library');
  await search.fill('Teresa de Jesus');
  await page.getByText('11 poems found', { exact: true }).waitFor();
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const query of ['aquesta divina union', 'wherein I die because I do not die']) {
    await search.fill(query);
    await page.getByText('1 poem found', { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  await page.getByRole('button', { name: 'Side by side' }).click();
  assert.equal(await page.locator('#translation-panel .verse').textContent(), translation.text);
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('lang'), 'en');
  assert.equal(await page.locator('#translation-panel .translation-credit').textContent(), translation.translator);
  assert.ok((await page.locator('#translation-panel .translation-rights').textContent()).includes(translation.rights));
  assert.equal(await page.locator('#translation-panel .translation-rights a').getAttribute('href'), translation.source);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Spanish a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'es');
    assert.equal(await original.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    if (item.translations.length) {
      const translated = item.translations[0];
      assert.equal(await staticPage.locator('#translations .verse').textContent(), translated.text);
      assert.equal(await staticPage.locator('#translations .verse').getAttribute('lang'), 'en');
      assert.ok((await staticPage.locator('#translations').textContent()).includes(translated.translator));
      assert.ok((await staticPage.locator('#translations').textContent()).includes(translated.rights));
      assert.equal(await staticPage.locator('#translations a').getAttribute('href'), translated.source);
    } else assert.equal(await staticPage.locator('#translations').count(), 0);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/teresa-of-avila/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Labé sonnets support French and Italian discovery, saved data and static reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'louise-labe');
  assert.equal(selected.length, 24);
  const french = selected.filter(poem => poem.language === 'French');
  const italian = selected.filter(poem => poem.language === 'Italian');
  assert.equal(french.length, 23);
  assert.equal(italian.length, 1);
  const sonnet = selected.find(poem => poem.id === 'labe-1887-14');
  const seed = { saved: ['chiyo-ni-1927-01'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=French#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'French' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('Louise Labé');
  await page.getByText('23 poems found', { exact: true }).waitFor();
  const showMore = page.getByRole('button', { name: /Show more poems/ });
  while (await showMore.isVisible()) await showMore.click();
  for (const poem of french) assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  await page.getByLabel('Search the poetry library').fill('larmes espandre');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${sonnet.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), sonnet.text);
  assert.ok((await page.locator('.story').textContent()).includes('Huchon'));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(sonnet.id));
  assert.deepEqual(stored.extra, seed.extra);
  await page.goto(`${base}?language=Italian#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Italian' }).length} poems found`, { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('Louise Labé');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator(`#results a[href$="/poems/${italian[0].id}/"]`).count(), 1);
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) {
    assert.equal(await staticPage.locator(`#index-original-${poem.language} a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  for (const poem of selected) {
    const response = await staticPage.goto(`${base}poems/${poem.id}/`);
    assert.equal(response.status(), 200);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), poem.text);
    assert.equal(await original.getAttribute('lang'), poem.lang);
    assert.equal(await original.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.goto(`${base}poets/louise-labe/`);
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Italian women sonnets support discovery, saved data and static reading', async () => {
  const stampa = poems.filter(poem => poem.authorId === 'gaspara-stampa');
  const colonna = poems.filter(poem => poem.authorId === 'vittoria-colonna');
  const selected = [...stampa, ...colonna];
  assert.equal(stampa.length, 12);
  assert.equal(colonna.length, 14);
  const devotional = colonna.find(poem => poem.id === 'colonna-spiritual-001');
  const seed = { saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Italian#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Italian' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [query, expected] of [['Gaspara Stampa', stampa], ['Vittoria Colonna', colonna]]) {
    await page.getByLabel('Search the poetry library').fill(query);
    await page.getByText(`${expected.length} poems found`, { exact: true }).waitFor();
    const showMore = page.getByRole('button', { name: /Show more poems/ });
    while (await showMore.isVisible()) await showMore.click();
    for (const poem of expected) assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  await page.getByLabel('Search the poetry library').fill('santi chiodi omai sieno mie penne');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${devotional.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), devotional.text);
  assert.equal(await page.getByRole('link', { name: devotional.sourceTitle }).getAttribute('href'), devotional.source);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(devotional.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Italian a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    await staticPage.goto(`${base}poems/${poem.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), poem.text);
    assert.equal(await original.getAttribute('lang'), 'it');
    assert.equal(await original.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Vittoria Colonna', exact: true }).click();
  for (const poem of colonna) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Qābāḍū originals support Arabic discovery, saved data and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'mahmud-qabadu');
  assert.equal(selected.length, 8);
  const satire = selected.find(poem => poem.id === 'qabadu-tunis-couscous');
  assert.ok(satire);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['محمود قابادو', 'Mahmud Qabadu']) {
    await page.getByLabel('Search the poetry library').fill(query);
    await page.getByText('8 poems found', { exact: true }).waitFor();
    for (const poem of selected) assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  await page.getByLabel('Search the poetry library').fill('يكسكس ما تلا صبحا مساء');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${satire.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), satire.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: satire.sourceTitle }).getAttribute('href'), satire.source);
  assert.ok((await page.locator('.source-note').textContent()).includes(satire.rights));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(satire.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    await staticPage.goto(`${base}poems/${poem.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), poem.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Mahmud Qabadu', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/mahmud-qabadu/');
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('al-Maʿarrī originals support full-text discovery, saved data and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'abu-al-ala-al-maarri');
  assert.equal(selected.length, 6);
  const mother = selected.find(poem => poem.id === 'al-maarri-1901-mother-elegy');
  assert.ok(mother);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['أبو العلاء المعري', 'Abu al-Ala al-Maarri']) {
    await page.getByLabel('Search the poetry library').fill(query);
    await page.getByText('6 poems found', { exact: true }).waitFor();
    for (const poem of selected) assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  await page.getByLabel('Search the poetry library').fill('طوتهم شهور في التراب وأحوال');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${mother.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), mother.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: mother.sourceTitle }).getAttribute('href'), mother.source);
  assert.equal(await page.getByRole('link', { name: `${mother.contextSourceTitle} ↗` }).getAttribute('href'), mother.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(mother.rights));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(mother.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const poem of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${poem.id}/"]`).count(), 1);
  for (const poem of selected) {
    await staticPage.goto(`${base}poems/${poem.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), poem.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Abu al-Ala al-Maarri', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/abu-al-ala-al-maarri/');
  for (const poem of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Taymur originals support Arabic search, saved data and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'aisha-taymur');
  assert.equal(selected.length, 7);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('عائشة التيمورية');
  await page.getByText('7 poems found', { exact: true }).waitFor();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  const poem = selected.find(item => item.id === 'taymur-1303-elegy-for-tawhida');
  await page.getByLabel('Search the poetry library').fill('Aisha Taymur');
  await page.getByText('7 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill(poem.title);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(poem.rights));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('let-the-days-do-as-they-will'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Aisha Taymur', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/aisha-taymur/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Mutran magazine originals support complete-text search, saved data and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'khalil-mutran');
  assert.equal(selected.length, 8);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('خليل مطران');
  await page.getByText('8 poems found', { exact: true }).waitFor();
  for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  await page.getByLabel('Search the poetry library').fill('Khalil Mutran');
  await page.getByText('8 poems found', { exact: true }).waitFor();
  const poem = selected.find(item => item.id === 'mutran-magazines-saba');
  await page.getByLabel('Search the poetry library').fill('معطفه رقة من الميد');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(poem.rights));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('let-the-days-do-as-they-will'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Khalil Mutran', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/khalil-mutran/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Shawqi aviation poem supports search, saved data and complete static RTL reading', async () => {
  const poem = poems.find(item => item.id === 'shawqi-schools-aviation');
  assert.ok(poem);
  const seed = { saved: ['let-the-days-do-as-they-will', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic&country=Egypt#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic', country: 'Egypt' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['أحمد شوقي', 'Ahmad Shawqi', 'ما بنى الناس جميعا للعفاء']) {
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { language: 'Arabic', country: 'Egypt', query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${poem.id}/"]`).count(), 1);
  }
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, poem.id]) assert.ok(stored.saved.includes(id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${poem.id}/"]`).count(), 1);
  const response = await staticPage.goto(`${base}poems/${poem.id}/`);
  assert.equal(response.status(), 200);
  const original = staticPage.locator('#original-panel .verse');
  assert.equal(await original.textContent(), poem.text);
  assert.equal(await original.getAttribute('lang'), 'ar');
  assert.equal(await original.getAttribute('dir'), 'rtl');
  assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
  assert.ok((await staticPage.locator('.story').textContent()).includes(poem.context));
  assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await staticPage.getByRole('link', { name: 'Ahmad Shawqi', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/ahmad-shawqi/');
  assert.equal(await staticPage.locator(`a[href$="/poems/${poem.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('additional Shawqi poems support Arabic search and complete static RTL reading', async () => {
  const selected = poems.filter(poem => ['shawqi-schools-bank', 'shawqi-schools-exile'].includes(poem.id));
  assert.equal(selected.length, 2);
  const seed = { saved: ['shawqi-schools-aviation', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic&country=Egypt#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic', country: 'Egypt' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await page.getByLabel('Search the poetry library').fill('أحمد شوقي');
  await page.getByText('5 poems found', { exact: true }).waitFor();
  await page.getByLabel('Search the poetry library').fill('ويا وطني لقيتك بعد يأس');
  const matches = filterPoems(poems, { language: 'Arabic', country: 'Egypt', query: 'ويا وطني لقيتك بعد يأس' });
  await page.getByText(`${matches.length} ${matches.length === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const poem = selected.find(item => item.id === 'shawqi-schools-exile');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, poem.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), item.id);
  }
  await staticPage.goto(`${base}poets/ahmad-shawqi/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('historical Shawqi readings support rejoined-word search and complete static RTL reading', async () => {
  const selected = poems.filter(poem => ['shawqi-schools-anas', 'shawqi-schools-women'].includes(poem.id));
  assert.equal(selected.length, 2);
  const seed = { saved: ['shawqi-schools-exile', 'unknown-future-poem'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic&country=Egypt#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic', country: 'Egypt' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const [query, id] of [['نفض الصانع منه اليدين', 'shawqi-schools-anas'], ['عندهمو الصنائع والفنون', 'shawqi-schools-women']]) {
    await page.getByLabel('Search the poetry library').fill(query);
    const count = filterPoems(poems, { language: 'Arabic', country: 'Egypt', query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator(`#results a[href$="/poems/${id}/"]`).count(), 1);
  }
  const poem = selected.find(item => item.id === 'shawqi-schools-women');
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  for (const id of [...seed.saved, poem.id]) assert.ok(stored.saved.includes(id), id);
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    const response = await staticPage.goto(`${base}poems/${item.id}/`);
    assert.equal(response.status(), 200);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok((await staticPage.locator('.story').textContent()).includes(item.context));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), item.id);
  }
  await staticPage.goto(`${base}poets/ahmad-shawqi/`);
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Sabri magazine originals support complete-text search, saved data and static RTL reading', async () => {
  const selected = poems.filter(poem => poem.authorId === 'ismail-sabri');
  assert.equal(selected.length, 6);
  const seed = { saved: ['let-the-days-do-as-they-will'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  for (const query of ['إسماعيل صبري', 'Ismail Sabri']) {
    await page.getByLabel('Search the poetry library').fill(query);
    await page.getByText('6 poems found', { exact: true }).waitFor();
    for (const item of selected) assert.equal(await page.locator(`#results a[href$="/poems/${item.id}/"]`).count(), 1);
  }
  const poem = selected.find(item => item.id === 'sabri-magazines-friend');
  await page.getByLabel('Search the poetry library').fill('تقاص منك ظل');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'ar');
  assert.equal(await verse.getAttribute('dir'), 'rtl');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(poem.rights));
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes(seed.saved[0]));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Arabic a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const original = staticPage.locator('#original-panel .verse');
    assert.equal(await original.textContent(), item.text);
    assert.equal(await original.getAttribute('lang'), 'ar');
    assert.equal(await original.getAttribute('dir'), 'rtl');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.equal(await staticPage.getByRole('link', { name: `${item.contextSourceTitle} ↗` }).getAttribute('href'), item.contextSource);
    assert.ok((await staticPage.locator('.source-note').textContent()).includes(item.rights));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticPage.getByRole('link', { name: 'Ismail Sabri', exact: true }).click();
  assert.equal(new URL(staticPage.url()).pathname, '/ai-poems/poets/ismail-sabri/');
  for (const item of selected) assert.equal(await staticPage.locator(`a[href$="/poems/${item.id}/"]`).count(), 1);
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Francis and Jacopone originals support search, sources, saved data and static reading', async () => {
  const selected = poems.filter(p => p.id === 'francis-laudes-creaturarum' || p.id.startsWith('jacopone-ferri-'));
  assert.equal(selected.length, 6);
  const seed = { saved: ['linfinito-leopardi'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Italian#explore`);
  const count = filterPoems(poems, { language: 'Italian' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const poem = selected.find(p => p.id === 'jacopone-ferri-93');
  await page.getByLabel('Search the poetry library').fill('Donna del paradiso');
  await page.getByText('1 poem found', { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.match(await page.locator('#original-panel .verse').textContent(), /figlio, hatte la gente/);
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
  assert.ok(stored.saved.includes('linfinito-leopardi'));
  assert.ok(stored.saved.includes(poem.id));
  assert.deepEqual(stored.extra, seed.extra);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  await staticPage.goto(base);
  await staticPage.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  await staticPage.locator('#complete-index summary').click();
  for (const item of selected) assert.equal(await staticPage.locator(`#index-original-Italian a[href$="/poems/${item.id}/"]`).count(), 1);
  for (const item of selected) {
    await staticPage.goto(`${base}poems/${item.id}/`);
    const verse = staticPage.locator('#original-panel .verse');
    assert.equal(await verse.textContent(), item.text);
    assert.equal(await verse.getAttribute('lang'), 'it');
    assert.equal(await verse.getAttribute('dir'), 'ltr');
    assert.equal(await staticPage.getByRole('link', { name: item.sourceTitle }).getAttribute('href'), item.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  for (const [poet, id] of [['francis-of-assisi', 'francis-laudes-creaturarum'], ['jacopone-da-todi', 'jacopone-ferri-93']]) {
    await staticPage.goto(`${base}poets/${poet}/`);
    assert.equal(await staticPage.locator(`a[href$="/poems/${id}/"]`).count(), 1);
  }
  assert.deepEqual(JSON.parse(await staticPage.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await staticContext.close();
});

test('Thompson’s Hound of Heaven supports Faith discovery and complete static reading', async () => {
  const poem = poems.find(item => item.id === 'francis-thompson-hound-of-heaven-1893');
  assert.ok(poem);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${base}?theme=Faith#explore`);
  const count = filterPoems(poems, { theme: 'Faith' }).length;
  await page.getByText(`${count} poems found`, { exact: true }).waitFor();
  await page.locator(`#results a[href$="/poems/${poem.id}/"]`).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'en');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(poem.rights));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
  assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
  assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await staticContext.close();
});

test('Koidula’s 1867 Estonian lyric searches and renders completely with or without JavaScript', async () => {
  const poem = poems.find(item => item.id === 'lydia-koidula-sind-surmani-1867');
  assert.ok(poem);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText, { exact: true }).waitFor();
  assert.match(await page.locator('#search-spelling-note').textContent(), /Estonian searches preserve õ, ä, ö, ü, š and ž/);
  await page.locator('#filter-summary').click();
  await page.getByLabel('Original language').selectOption('Estonian');
  const query = 'o\u0303itsew';
  await page.getByLabel('Search the poetry library').fill(query);
  const count = filterPoems(poems, { language: 'Estonian', query }).length;
  await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  const result = page.locator(`#results a[href$="/poems/${poem.id}/"]`);
  assert.equal(await result.count(), 1);
  await page.locator('.poet-directory summary').click();
  const poetFinder = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  await poetFinder.fill('Lydia Koidula');
  assert.equal(await page.locator('#poet-list a[href$="/poets/lydia-koidula/"]').isVisible(), true);
  await result.click();
  const verse = page.locator('#original-panel .verse');
  assert.equal(await verse.textContent(), poem.text);
  assert.equal(await verse.getAttribute('lang'), 'et');
  assert.equal(await verse.getAttribute('dir'), 'ltr');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
  assert.ok((await page.locator('.source-note').textContent()).includes(poem.rights));
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Estonian');
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), 'Estonian');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  const staticPage = await staticContext.newPage();
  assert.equal((await staticPage.goto(`${base}poems/${poem.id}/`)).status(), 200);
  assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await staticPage.locator('#original-panel .verse').getAttribute('lang'), 'et');
  assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.ok((await staticPage.locator('.source-note').textContent()).includes(poem.rights));
  assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await staticContext.close();
});

test('reviewed poet places have matching counts, sources and static reader pages', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.locator('#countries .more-countries summary').click();
  for (const [place, code, id] of [['Canada', 'ca', 'american-1922-00633'], ['Chile', 'cl', 'castellana-072']]) {
    const count = placeCounts(poems).find(item => item.place === place).count;
    const label = `${count} ${count === 1 ? 'poem' : 'poems'}`;
    const card = page.locator('#countries').getByRole('link', { name: `${place} ${label}` });
    assert.equal(await card.locator('img').getAttribute('src'), `/ai-poems/assets/flags/${code}.svg`);
    await card.click();
    await page.getByText(`${label} found`, { exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('country'), place);
    assert.equal(await page.locator(`#results a[href*="/poems/${id}/"]`).count(), 1);
    await page.goto(base);
    await page.getByText(totalText).waitFor();
    await page.locator('#countries .more-countries summary').click();
  }
  for (const [place, author] of [
    ['England', 'Andrés Bello'],
    ['Venezuela', 'Andrés Bello'],
    ['United States', 'R. Nathaniel Dett'],
    ['Mexico', 'José María Heredia'],
    ['Spain', 'Gertrudis Gómez de Avellaneda'],
  ]) {
    const params = new URLSearchParams({ country: place, author });
    await page.goto(`${base}?${params}#explore`);
    const count = filterPoems(poems, { country: place, author }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await page.locator('#filter-country').inputValue(), place);
    assert.equal(await page.locator('#filter-country option:checked').textContent(), `${place} (${count})`);
  }
  await context.close();

  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const staticPage = await staticContext.newPage();
  for (const [id, years, creationPlace] of [
    ['castellana-072', '1781–1865', 'Not established'],
    ['american-1922-00633', '1882–1943', 'Not established'],
    ['castellana-073', '1803–1839', 'Niagara Falls (Canadian side)'],
    ['castellana-086', '1814–1873', 'Not established'],
  ]) {
    const poem = poems.find(p => p.id === id);
    await staticPage.goto(`${base}poems/${id}/`);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    assert.equal(await staticPage.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
    assert.equal(await staticPage.getByRole('link', { name: `${poem.contextSourceTitle} ↗` }).getAttribute('href'), poem.contextSource);
    assert.equal(await staticPage.locator('.context-card dt').evaluateAll(items => items.find(item => item.textContent === 'Created in')?.nextElementSibling?.textContent), creationPlace);
    assert.match(await staticPage.locator('.story').textContent(), /places describe the poet, not necessarily where this poem was written/);
    await staticPage.getByRole('link', { name: poem.author, exact: true }).click();
    assert.equal(new URL(staticPage.url()).pathname, `/ai-poems/poets/${poem.authorId}/`);
    const facts = await staticPage.locator('.poet-facts').textContent();
    assert.match(facts, new RegExp(years));
    for (const place of associatedPlaces(poem)) assert.ok(facts.includes(place));
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await staticContext.close();
});

test('filter option counts follow the other filters without changing values or accessible chips', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?country=Jamaica&language=English#explore`);
  await page.getByText(`${filterPoems(poems, { country: 'Jamaica', language: 'English' }).length} poems found`).waitFor();
  await page.locator('#filter-summary').click();
  await page.locator('#advanced-filters summary').click();
  const option = (name, value) => page.locator(`#filter-${name}`).evaluate((select, selected) => [...select.options].find(item => item.value === selected)?.textContent, value);
  const expected = filters => filterPoems(poems, filters).length.toLocaleString('en-US');
  assert.equal(await option('country', ''), `All places (${expected({ language: 'English' })})`);
  assert.equal(await option('country', 'United States'), `United States (${expected({ language: 'English', country: 'United States' })})`);
  assert.equal(await option('country', 'Jamaica'), `Jamaica (${expected({ language: 'English', country: 'Jamaica' })})`);
  assert.equal(await option('language', 'French'), `French (${expected({ country: 'Jamaica', language: 'French' })})`);
  assert.equal(await option('length', '5-14'), `5–14 lines (${expected({ country: 'Jamaica', language: 'English', length: '5-14' })})`);
  assert.equal(await option('translation', ''), `All poems (${expected({ country: 'Jamaica', language: 'English' })})`);
  assert.equal(await page.locator('#filter-country').getAttribute('aria-describedby'), 'filter-count-note');
  assert.equal(await page.getByRole('button', { name: 'Remove Country or region: Jamaica filter' }).count(), 1);
  assert.equal(new URL(page.url()).searchParams.get('country'), 'Jamaica');
  await page.getByLabel('Search the poetry library').fill('nothing-matches-this-phrase');
  await page.getByText('0 poems found').waitFor();
  assert.equal(await option('country', 'United States'), 'United States (0)');
  assert.equal(await option('language', 'English'), 'English (0)');
  assert.equal(await page.locator('#filter-country').inputValue(), 'Jamaica');
  await page.reload();
  await page.getByText('0 poems found').waitFor();
  assert.equal(await page.locator('#filter-country').inputValue(), 'Jamaica');
  assert.equal(await option('country', 'Jamaica'), 'Jamaica (0)');
  await page.locator('#filter-summary').click();
  await page.locator('#advanced-filters summary').click();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px`);
  }
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}?readable=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { readable: 'Arabic' }).length} poems found`).waitFor();
  assert.equal(await option('language', 'Chinese'), `Chinese (${expected({ readable: 'Arabic', language: 'Chinese' })})`);
  await page.locator('#filter-summary').click();
  const language = page.locator('#filter-language');
  await language.focus();
  await language.selectOption('Chinese');
  assert.equal(await language.inputValue(), 'Chinese');
  assert.equal(await language.evaluate(element => document.activeElement === element), true);
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('#filter-readable').evaluate(element => document.activeElement === element), true);
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('#filter-country').evaluate(element => document.activeElement === element), true);
  await context.close();
});

test('length filters and search journeys work on mobile', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  let releaseCatalogue;
  const catalogueGate = new Promise(resolve => { releaseCatalogue = resolve; });
  await page.route('**/data/catalog.json', async route => { await catalogueGate; await route.continue(); });
  const requested = page.waitForRequest('**/data/catalog.json');
  try {
    await page.goto(`${base}?country=Italy&length=5-14#explore`, { waitUntil: 'commit' });
    await requested;
    assert.equal(await page.locator('#advanced-filters').getAttribute('open'), null);
  } finally { releaseCatalogue(); }
  const shortCount = filterPoems(poems, { country: 'Italy', length: '5-14' }).length;
  await page.getByText(`${shortCount} ${shortCount === 1 ? 'poem' : 'poems'} found`).waitFor();
  assert.equal(await page.locator('#advanced-filters').getAttribute('open'), '');
  assert.equal(await page.locator('#results').getByText('La ricordanza').count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Remove Length: 5–14 lines filter' }).count(), 1);
  await page.getByRole('button', { name: 'Remove Length: 5–14 lines filter' }).click();
  const count = filterPoems(poems, { country: 'Italy' }).length;
  await page.getByText(`${count} poems found`).waitFor();
  await page.locator('#results .poem-card-link').first().click();
  await page.getByText(`Poem 1 of ${count} in your search`).waitFor();
  assert.equal(await page.locator('[data-journey-previous]').isVisible(), false);
  await page.getByRole('link', { name: /Next poem/ }).click();
  await page.getByText(`Poem 2 of ${count} in your search`).waitFor();
  assert.equal(await page.locator('[data-journey-previous]').isVisible(), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await page.getByRole('link', { name: 'Back to results ↗' }).click();
  await page.getByText(`${count} poems found`).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('country'), 'Italy');
  await context.close();
});

test('returning from an expanded search restores the list and focuses the poem', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=English&sort=title#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  const link = page.locator('#results .poem-card-link').nth(8);
  const href = await link.getAttribute('href');
  await link.focus();
  await page.keyboard.press('Enter');
  await page.getByText(/Poem 9 of .* in your search/).waitFor();
  await page.reload();
  await page.getByText(/Poem 9 of .* in your search/).waitFor();
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  const restored = page.locator('#results .poem-card-link').nth(8);
  assert.equal(await page.locator('#results .poem-card').count(), 16);
  assert.equal(await restored.getAttribute('href'), href);
  assert.equal(await restored.evaluate(element => element === document.activeElement), true);
  assert.equal(await restored.evaluate(element => { const box = element.getBoundingClientRect(); return box.top < innerHeight && box.bottom > 0; }), true);
  assert.equal(new URL(page.url()).searchParams.get('sort'), 'title');
  assert.equal(new URL(page.url()).searchParams.get('language'), 'English');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await context.close();
});

test('returning after moving beyond expanded results reveals the last poem read', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=English#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  await page.locator('#results .poem-card-link').nth(15).click();
  await page.getByText(/Poem 16 of .* in your search/).waitFor();
  await page.getByRole('link', { name: /Next poem/ }).click();
  await page.getByText(/Poem 17 of .* in your search/).waitFor();
  const id = await page.locator('body').getAttribute('data-poem-id');
  await page.getByRole('link', { name: 'Back to results ↗' }).click();
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  assert.equal(await page.locator('#results .poem-card').count(), 24);
  const restored = page.locator('#results .poem-card-link').nth(16);
  assert.equal(await restored.getAttribute('href'), `/ai-poems/poems/${id}/`);
  assert.equal(await restored.evaluate(element => element === document.activeElement), true);
  await context.close();
});

test('a distant surprise returns to the loaded results without rendering the entire catalogue', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await context.addInitScript(() => { Math.random = () => 0.999999; });
  const page = await context.newPage();
  await page.goto(`${base}?language=English#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  await page.getByRole('button', { name: /Surprise me/ }).click();
  await page.locator('#reading-journey').waitFor();
  assert.ok(await page.evaluate(() => {
    const journey = JSON.parse(sessionStorage.getItem('verso-reading-journey-v1'));
    return journey.items.findIndex(item => item.id === journey.resumeId) >= 16;
  }));
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByRole('status').getByText(/surprise poem is beyond the loaded results/).waitFor();
  assert.equal(await page.locator('#results .poem-card').count(), 16);
  assert.equal(await page.getByRole('button', { name: /Surprise me/ }).evaluate(element => element === document.activeElement), true);
  await context.close();
});

test('browser history restores the matching expanded search without affecting direct links', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=English#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  const href = await page.locator('#results .poem-card-link').nth(8).getAttribute('href');
  await page.locator('#results .poem-card-link').nth(8).click();
  await page.getByText(/Poem 9 of .* in your search/).waitFor();
  await page.goBack();
  await page.waitForFunction(() => document.querySelectorAll('#results .poem-card').length === 16);
  assert.equal(await page.locator('#results .poem-card-link').nth(8).getAttribute('href'), href);
  await page.waitForFunction(() => document.activeElement === document.querySelectorAll('#results .poem-card-link')[8]);
  assert.equal(await page.locator('#results .poem-card-link').nth(8).evaluate(element => { const box = element.getBoundingClientRect(); return box.top < innerHeight && box.bottom > 0; }), true);
  await page.goForward();
  await page.locator('#original-panel .verse').waitFor();
  await page.goBack();
  await page.waitForFunction(() => document.querySelectorAll('#results .poem-card').length === 16);
  const other = await browser.newContext();
  const direct = await other.newPage();
  await direct.goto(`${base}?language=English#explore`);
  await direct.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  assert.equal(await direct.locator('#results .poem-card').count(), 8);
  await other.close();
  await context.close();
});

test('a direct poem visit does not reuse a previously completed search journey', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=English#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  const href = await page.locator('#results .poem-card-link').nth(8).getAttribute('href');
  await page.locator('#results .poem-card-link').nth(8).click();
  await page.getByText(/Poem 9 of .* in your search/).waitFor();
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.waitForFunction(() => document.querySelectorAll('#results .poem-card').length === 16);
  const referrer = page.url();
  await page.goto(new URL(href, base).href, { referer: referrer });
  await page.getByRole('button', { name: 'Focus mode' }).waitFor();
  assert.equal(await page.locator('#reading-journey').isVisible(), false);
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  assert.equal(await page.locator('#results .poem-card').count(), 8);
  await context.close();
});

test('browser Back through a reading journey returns to the poem last viewed', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=English#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  const href = await page.locator('#results .poem-card-link').nth(8).getAttribute('href');
  await page.locator('#results .poem-card-link').nth(8).click();
  await page.getByText(/Poem 9 of .* in your search/).waitFor();
  await page.getByRole('link', { name: /Next poem/ }).click();
  await page.getByText(/Poem 10 of .* in your search/).waitFor();
  await page.goBack();
  await page.getByText(/Poem 9 of .* in your search/).waitFor();
  await page.goBack();
  await page.waitForFunction(() => document.querySelectorAll('#results .poem-card').length === 16);
  const restored = page.locator('#results .poem-card-link').nth(8);
  assert.equal(await restored.getAttribute('href'), href);
  await page.waitForFunction(() => document.activeElement === document.querySelectorAll('#results .poem-card-link')[8]);
  await context.close();
});

test('blocked session storage falls back to the first results without breaking navigation', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await context.addInitScript(() => Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('Storage blocked'); } }));
  const page = await context.newPage();
  await page.goto(`${base}?language=English#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  await page.locator('#results .poem-card-link').nth(8).click();
  await page.waitForFunction(() => new URL(document.querySelector('[data-back-to-library]').href).searchParams.get('language') === 'English');
  assert.equal(await page.locator('#reading-journey').isVisible(), false);
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  assert.equal(await page.locator('#results .poem-card').count(), 8);
  await context.close();
});

test('mismatched and malformed journeys do not expand or focus stale results', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=English#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  await page.locator('#results .poem-card-link').nth(8).click();
  await page.getByText(/Poem 9 of .* in your search/).waitFor();
  const reader = page.url();
  await page.goto(`${base}?language=Portuguese#explore`, { referer: reader });
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese' }).length} poems found`).waitFor();
  assert.equal(await page.locator('#results .poem-card').count(), 8);
  await page.goto(`${base}?language=English#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  await page.getByRole('button', { name: /Show more poems/ }).click();
  await page.locator('#results .poem-card-link').nth(8).click();
  await page.getByText(/Poem 9 of .* in your search/).waitFor();
  await page.evaluate(() => {
    const journey = JSON.parse(sessionStorage.getItem('verso-reading-journey-v1'));
    journey.limit = Number.MAX_SAFE_INTEGER;
    sessionStorage.setItem('verso-reading-journey-v1', JSON.stringify(journey));
  });
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByText(`${filterPoems(poems, { language: 'English' }).length} poems found`).waitFor();
  assert.equal(await page.locator('#results .poem-card').count(), 8);
  assert.equal(await page.locator('#results .poem-card-link').first().evaluate(element => element === document.activeElement), false);
  await page.goto(`${base}?language=Portuguese#explore`);
  await page.getByText(`${filterPoems(poems, { language: 'Portuguese' }).length} poems found`).waitFor();
  assert.equal(await page.locator('#results .poem-card').count(), 8);
  await context.close();
});

test('clearing the shelf requires an explicit confirmation', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  await page.goto(`${base}#shelf`);
  await page.getByText(totalText).waitFor();
  const shelf = page.locator('#shelf-items');
  assert.equal(await shelf.getByText('Sonnet 18').count(), 1);
  const confirm = page.getByRole('button', { name: 'Yes, clear saved poems' });
  assert.equal(await confirm.isVisible(), false);
  await page.getByText('Clear saved poems', { exact: true }).click();
  assert.equal(await shelf.getByText('Sonnet 18').count(), 1);
  await confirm.click();
  assert.equal(await shelf.getByText('Sonnet 18').count(), 0);
  assert.equal(await page.getByText('Clear saved poems', { exact: true }).evaluate(element => element === document.activeElement), true);
  await context.close();
});

test('reader switches languages and shows provenance and RTL text', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  let catalogueRequests = 0;
  page.on('request', request => { if (request.url().endsWith('/data/catalog.json')) catalogueRequests++; });
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  await page.locator('#translation-select').selectOption({ label: 'Arabic' });
  assert.equal(await page.locator('#static-reading-note').isVisible(), false);
  assert.equal(await page.locator('#translations').getAttribute('open'), null);
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), '');
  await page.locator('#translation-panel').getByText('AI-assisted, not yet independently reviewed', { exact: false }).waitFor();
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('dir'), 'rtl');
  await page.getByRole('button', { name: 'Side by side' }).click();
  assert.equal(await page.locator('#original-panel').isVisible(), true);
  assert.equal(await page.locator('#translation-panel').isVisible(), true);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'zh-Hant');
  assert.equal(catalogueRequests, 0, 'reader does not download the whole catalogue');
  const relatedSave = page.locator('.related-section [data-save]').first();
  const relatedId = await relatedSave.getAttribute('data-save');
  await relatedSave.click();
  assert.equal(await relatedSave.getAttribute('aria-pressed'), 'true');
  assert.match(await relatedSave.getAttribute('aria-label'), /Remove from shelf/);
  assert.ok(poems.some(p => p.id === relatedId));
  await context.close();
});

test('same-language versions have distinct choices while only language persists', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    if (!localStorage.getItem('verso-library-v1')) localStorage.setItem('verso-library-v1', JSON.stringify({
      saved: ['shakespeare-sonnet-18'], recent: [], theme: 'sepia', font: 1, typeface: 'clear',
      language: 'Arabic', preferredLanguage: '', focus: false, external: 'preserve me',
    }));
  });
  const page = await context.newPage();
  const poem = poems.find(item => item.id === 'quiet-night-thought-li-bai');
  await page.goto(`${base}poems/${poem.id}/`);
  const select = page.getByLabel('Translation language', { exact: true });
  await select.waitFor({ state: 'visible' });
  assert.equal(await select.inputValue(), '6');
  assert.equal(await select.getAttribute('aria-describedby'), 'translation-version-note');
  assert.equal(await page.locator('#translation-version-note').textContent(), 'Only the language can be saved; choose a version each visit.');
  const options = await select.locator('option').allTextContents();
  assert.equal(new Set(options).size, 9);
  assert.deepEqual(options.slice(1, 7), ['Spanish', 'Portuguese', 'French', 'Italian', 'Japanese', 'Arabic']);
  assert.match(options[0], /^English · Verso reading aid · AI-assisted, not yet independently reviewed/);
  assert.match(options[7], /^English · L\. Cranmer-Byng · London 1909 · Thoughts in a Tranquil Night$/);
  assert.match(options[8], /^English · Shigeyoshi Obata · London and Toronto 1923 · On a Quiet Night$/);
  for (const index of [7, 8]) {
    await select.selectOption(String(index));
    await page.getByRole('status').getByText('Language saved. This version is selected for this visit.').waitFor();
    const panel = page.locator('#translation-panel');
    assert.equal(await panel.locator('h2').textContent(), poem.translations[index].title);
    assert.equal(await panel.locator('.verse').textContent(), poem.translations[index].text);
    assert.equal(await panel.locator('.translation-credit').textContent(), poem.translations[index].translator);
    assert.equal(await panel.locator('.translation-rights a').getAttribute('href'), poem.translations[index].source);
    assert.ok((await panel.locator('.translation-rights').textContent()).includes(poem.translations[index].rights));
  }
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')));
  assert.equal(state.language, 'English');
  assert.equal(state.preferredLanguage, '');
  assert.deepEqual(state.saved, ['shakespeare-sonnet-18']);
  assert.equal(state.theme, 'sepia');
  assert.equal(state.font, 1);
  assert.equal(state.typeface, 'clear');
  assert.equal(state.external, 'preserve me');
  assert.deepEqual(Object.keys(state).sort(), ['_versoRevision', 'external', 'focus', 'font', 'language', 'preferredLanguage', 'recent', 'saved', 'theme', 'typeface'].sort());
  const preferred = page.getByLabel('Preferred reading language', { exact: true });
  await preferred.selectOption('English');
  await page.getByRole('status').getByText(/Language preference saved/).waitFor();
  assert.equal(await select.inputValue(), '8', 'applying the same language keeps the selected version');
  assert.equal(await page.locator('#original-panel').isVisible(), true);
  assert.equal(await page.locator('#translation-panel h2').textContent(), poem.translations[8].title);
  await preferred.selectOption('Arabic');
  assert.equal(await select.inputValue(), '6');
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('dir'), 'rtl');
  await preferred.selectOption('English');
  assert.equal(await select.inputValue(), '0', 'returning to a language selects its first version');
  await select.selectOption('8');
  await page.getByRole('status').getByText('Language saved. This version is selected for this visit.').waitFor();
  await page.reload();
  await select.waitFor({ state: 'visible' });
  assert.equal(await select.inputValue(), '0', 'an individual version is not persisted');
  assert.equal(await preferred.inputValue(), 'English');
  assert.equal(await page.locator('#translation-panel .translation-credit').textContent(), poem.translations[0].translator);
  assert.equal(await page.locator('#translation-panel .verse').textContent(), poem.translations[0].text);
  assert.ok((await page.locator('#translation-panel .translation-credit').textContent()).includes('AI-assisted, not yet independently reviewed'));
  await context.close();
});

test('historical versions remain readable and accessible in mobile focus mode', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const poem = poems.find(item => item.id === 'quiet-night-thought-li-bai');
  await page.goto(`${base}poems/${poem.id}/`);
  await page.getByRole('button', { name: 'Focus mode' }).click();
  const select = page.getByLabel('Translation language', { exact: true });
  for (const index of [7, 8]) {
    await select.selectOption(String(index));
    assert.equal(await page.locator('#translation-panel .verse').textContent(), poem.translations[index].text);
    for (const width of [320, 390, 701, 768, 900, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => {
        const toolbar = document.querySelector('.reading-toolbar').getBoundingClientRect();
        const options = document.querySelector('.reading-options').getBoundingClientRect();
        const verse = document.querySelector('#translation-panel .verse');
        return document.documentElement.scrollWidth <= innerWidth + 1 && options.right <= toolbar.right + 1 && verse.scrollWidth <= verse.clientWidth + 1;
      }), `version ${index} fits at ${width}px`);
    }
  }
  await page.setViewportSize({ width: 320, height: 844 });
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await context.close();
});

test('both Quiet Night historical versions are searchable without duplicating the work', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Chinese&readable=English#explore`);
  const search = page.getByLabel('Search the poetry library');
  const result = page.locator('#results a[href$="/poems/quiet-night-thought-li-bai/"]');
  for (const query of ['牀前明月光', 'I watch the moonbeams cast a trail', 'I saw the moonlight before my couch']) {
    await search.fill(query);
    const count = filterPoems(poems, { language: 'Chinese', readable: 'English', query }).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    assert.equal(await result.count(), 1, query);
  }
  await context.close();
});

test('related poems explain varied suggestions and keep authored connections distinct', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  const related = page.locator('.related-section');
  assert.equal(await related.getByText(/not claims of historical influence/).isVisible(), true);
  assert.equal(await related.locator('.poem-card').count(), 3);
  const labels = await related.locator('.card-reason').allTextContents();
  assert.equal(labels[0], 'Same poet');
  assert.ok(labels.some(label => label.startsWith('Shared theme:')));
  assert.ok(labels.some(label => label.startsWith('Same original language:')));
  const links = await related.locator('.poem-card-link').evaluateAll(elements => elements.map(element => element.getAttribute('href')));
  assert.equal(new Set(links).size, links.length);
  assert.ok(!links.includes('/ai-poems/poems/shakespeare-sonnet-18/'));
  const save = related.locator('[data-save]').first();
  await save.click();
  assert.equal(await save.getAttribute('aria-pressed'), 'true');
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `related poems fit at ${width}px`);
  }
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Reading theme').selectOption(theme);
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], `related poems / ${theme}`);
  }
  await page.goto(`${base}poems/linfinito-leopardi/`);
  assert.equal(await page.locator('.connections-section').getByRole('link', { name: /La sera del giorno festivo/ }).count(), 1);
  assert.equal(await page.locator('.related-section a[href="/ai-poems/poems/leopardi-sera-giorno-festivo/"]').count(), 0);
  await context.close();
});

test('varied related poems remain readable and navigable without JavaScript', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  const section = page.locator('.related-section');
  assert.equal(await section.locator('.poem-card').count(), 3);
  assert.equal(await section.locator('.card-reason').first().textContent(), 'Same poet');
  assert.equal(await section.locator('[data-save]').first().isVisible(), false);
  const firstChoice = await section.locator('.poem-card-link').first().getAttribute('href');
  await page.goto(`${base}poems/shakespeare-sonnet-19/`);
  assert.notEqual(await section.locator('.poem-card-link').first().getAttribute('href'), firstChoice);
  const choice = section.locator('.poem-card-link').first();
  const target = await choice.getAttribute('href');
  await choice.focus();
  const navigation = page.waitForURL(url => url.pathname === target);
  await page.keyboard.press('Enter');
  await navigation;
  assert.equal(new URL(page.url()).pathname, target);
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  await context.close();
});

test('typeface choice persists, scales and remains available in focus mode across scripts', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  const typeface = page.getByLabel('Poem typeface');
  const verse = page.locator('#original-panel .verse');
  await page.locator('.typeface-control summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.typeface-control').getAttribute('open'), '');
  assert.equal(await typeface.inputValue(), 'literary');
  assert.match(await verse.evaluate(element => getComputedStyle(element).fontFamily), /Cormorant/);
  await typeface.selectOption('clear');
  assert.match(await verse.evaluate(element => getComputedStyle(element).fontFamily), /DM Sans/);
  const size = await verse.evaluate(element => parseFloat(getComputedStyle(element).fontSize));
  await page.getByRole('button', { name: 'A+ Increase poem text size' }).click();
  assert.ok(await verse.evaluate(element => parseFloat(getComputedStyle(element).fontSize)) > size);
  await page.getByRole('button', { name: 'Focus mode' }).click();
  assert.equal(await typeface.isVisible(), true);
  await page.waitForFunction(() => {
    const state = JSON.parse(localStorage.getItem('verso-library-v1') || '{}');
    return state.focus === true && state.typeface === 'clear' && state.font === 1;
  });
  await page.reload();
  await page.getByRole('button', { name: 'Exit focus mode' }).waitFor();
  assert.equal(await typeface.inputValue(), 'clear');
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  await page.getByRole('button', { name: 'Exit focus mode' }).waitFor();
  assert.equal(await typeface.inputValue(), 'clear');
  assert.match(await verse.evaluate(element => getComputedStyle(element).fontFamily), /PingFang TC/);
  await page.getByLabel('Translation language').selectOption({ label: 'Arabic' });
  const translated = page.locator('#translation-panel .verse');
  assert.equal(await translated.getAttribute('dir'), 'rtl');
  assert.match(await translated.evaluate(element => getComputedStyle(element).fontFamily), /Geeza Pro/);
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  for (const width of [320, 390, 701, 768, 900, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => {
      const toolbar = document.querySelector('.reading-toolbar').getBoundingClientRect();
      const options = document.querySelector('.reading-options').getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth + 1 && options.right <= toolbar.right + 1;
    }), `typeface controls fit at ${width}px`);
  }
  await context.close();
});

test('focus mode is saved before a reload is treated as durable', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const page = await context.newPage();
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('verso-library-v1') || '{}').recent?.includes('shakespeare-sonnet-18'));
  const holder = await context.newPage();
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await page.getByRole('button', { name: 'Focus mode' }).click();
    assert.equal(await page.getByRole('button', { name: 'Exit focus mode' }).isVisible(), true);
    assert.notEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).focus), true);
    await page.getByRole('status').getByText('Saving changes…').waitFor();
    assert.equal(await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), true);
    await holder.evaluate(() => window.releaseTestLock());
    await page.getByRole('status').getByText('Focus mode on.').waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).focus), true);
    assert.equal(await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), false);
    await page.reload();
    await page.getByRole('button', { name: 'Exit focus mode' }).waitFor();
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('mobile navigation has clear, keyboard-accessible targets', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  const links = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link');
  assert.deepEqual(await links.allTextContents(), ['Explore', 'Collections', 'Countries', 'Poets', 'My shelf ']);
  const boxes = await links.evaluateAll(elements => elements.map(element => {
    const box = element.getBoundingClientRect();
    return { left: box.left, right: box.right, width: box.width, height: box.height };
  }));
  assert.ok(boxes.every(box => box.width >= 44 && box.height >= 44));
  assert.ok(boxes.every((box, index) => !index || box.left >= boxes[index - 1].right));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const collections = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Collections' });
  await collections.focus();
  await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, '#collections');
  assert.equal(await page.locator('#collections').isVisible(), true);
  await page.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['test-one'] })));
  await page.goto(base);
  await page.getByText('1', { exact: true }).waitFor();
  const oneSavedTops = await links.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
  assert.equal(new Set(oneSavedTops).size, 1, 'one saved poem keeps navigation on one row');
  await page.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: Array.from({ length: 1000 }, (_, index) => `test-${index}`) })));
  await page.goto(base);
  await page.getByText('1000', { exact: true }).waitFor();
  const savedBoxes = await links.evaluateAll(elements => elements.map(element => {
    const box = element.getBoundingClientRect();
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
  }));
  assert.ok(savedBoxes.every(box => box.width >= 44 && box.height >= 44 && box.right <= 320));
  assert.ok(savedBoxes.every((box, index) => savedBoxes.slice(0, index).every(other => box.left >= other.right || box.top >= other.bottom)));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();
});

test('homepage entry and reading preference remain clear and usable at small widths', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const preferred = page.getByLabel('Preferred reading language', { exact: true });
  assert.equal(await preferred.inputValue(), '');
  assert.equal(await preferred.locator('option:checked').textContent(), 'No preference');
  assert.equal(await page.locator('.announcement').count(), 0);
  assert.equal(await page.locator('.hero').getByRole('link', { name: /Find a poem/ }).getAttribute('href'), '#explore');
  assert.equal(await page.locator('.trust-strip').textContent(), '♡ Free to read✧ No account needed');
  for (const width of [320, 390, 401, 440, 441, 768, 900, 1050, 1051, 1100, 1200, 1201, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.evaluate(() => {
      const select = document.querySelector('[data-preferred-language]');
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      context.font = getComputedStyle(select).font;
      return { viewport: innerWidth, documentWidth: document.documentElement.scrollWidth, selectWidth: select.clientWidth, textWidth: context.measureText(select.selectedOptions[0].textContent).width };
    });
    assert.ok(layout.documentWidth <= layout.viewport + 1, `${width}px ${JSON.stringify(layout)}`);
    assert.ok(layout.selectWidth >= layout.textWidth + 16, `preference label should fit at ${width}px ${JSON.stringify(layout)}`);
    const controls = await page.locator('.nav-actions select:visible').evaluateAll(elements => elements.map(element => {
      const box = element.getBoundingClientRect();
      return { width: box.width, height: box.height };
    }));
    assert.equal(controls.length, 2);
    assert.ok(controls.every(box => box.width >= 44 && box.height >= 44), `${width}px ${JSON.stringify(controls)}`);
    const targets = await page.locator('.site-header a:visible, .hero-actions a:visible').evaluateAll(elements => elements.map(element => {
      const box = element.getBoundingClientRect();
      return { label: element.getAttribute('aria-label') || element.textContent.trim(), width: box.width, height: box.height };
    }));
    assert.ok(targets.every(box => box.width >= 44 && box.height >= 44), `${width}px ${JSON.stringify(targets)}`);
  }
  await page.setViewportSize({ width: 320, height: 844 });
  const wideFallback = await page.addStyleTag({ content: '.site-header, .site-header * { font-family: monospace !important; }' });
  const wideLayout = await page.evaluate(() => {
    const select = document.querySelector('[data-preferred-language]');
    const context = document.createElement('canvas').getContext('2d');
    context.font = getComputedStyle(select).font;
    return { viewport: innerWidth, documentWidth: document.documentElement.scrollWidth, selectWidth: select.clientWidth, textWidth: context.measureText(select.selectedOptions[0].textContent).width };
  });
  assert.ok(wideLayout.documentWidth <= wideLayout.viewport + 1, JSON.stringify(wideLayout));
  assert.ok(wideLayout.selectWidth >= wideLayout.textWidth + 16, JSON.stringify(wideLayout));
  await wideFallback.evaluate(element => element.remove());
  await preferred.selectOption('Portuguese');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.reload();
  assert.equal(await preferred.inputValue(), 'Portuguese');
  await preferred.selectOption('');
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.reload();
  assert.equal(await preferred.inputValue(), '');
  assert.equal(await preferred.locator('option:checked').textContent(), 'No preference');
  await page.locator('.hero').getByRole('link', { name: /Find a poem/ }).focus();
  await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, '#explore');
  assert.equal(await page.locator('#search').isEnabled(), true);
  await context.close();
});

test('interaction motion is subtle and stops for reduced-motion preferences', async () => {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, reducedMotion });
    const page = await context.newPage();
    await page.goto(base);
    const link = page.locator('.hero-text-link');
    await link.hover();
    const arrow = link.locator('span');
    const duration = await arrow.evaluate(element => getComputedStyle(element).transitionDuration);
    if (reducedMotion === 'reduce') {
      assert.equal(duration, '0s');
      assert.equal(await arrow.evaluate(element => getComputedStyle(element).transform), 'none');
      const card = page.locator('.collection-card').first();
      await card.hover();
      assert.equal(await card.evaluate(element => getComputedStyle(element).transform), 'none');
    } else {
      assert.notEqual(duration, '0s');
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.hero-text-link span')).transform !== 'none');
    }
    await context.close();
  }
});

test('hero text remains legible over the artwork at mobile and tablet widths', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => localStorage.setItem('verso-library-v1', JSON.stringify({ theme: 'dark', saved: [], recent: [] })));
  const page = await context.newPage();
  await page.goto(base);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.hero-eyebrow span').evaluate(element => { element.style.visibility = 'hidden'; });
  for (const width of [320, 401, 701, 730]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [selector, minimum] of [['.hero-eyebrow', 4.5], ['.hero h1 em', 3], ['.hero-copy', 4.5]]) {
      const text = page.locator(selector);
      const info = await text.evaluate(element => ({ color: getComputedStyle(element).color, rect: element.getBoundingClientRect().toJSON() }));
      const visible = (await page.screenshot()).toString('base64');
      await text.evaluate(element => { element.style.visibility = 'hidden'; });
      const backdrop = (await page.screenshot()).toString('base64');
      await text.evaluate(element => { element.style.visibility = ''; });
      const contrast = await page.evaluate(async ({ visible, backdrop, info }) => {
        const pixels = async data => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width; canvas.height = image.height;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          return context;
        };
        const first = await pixels(visible), second = await pixels(backdrop);
        const left = Math.max(0, Math.ceil(info.rect.left)), top = Math.max(0, Math.ceil(info.rect.top));
        const right = Math.min(innerWidth, Math.floor(info.rect.right)), bottom = Math.min(innerHeight, Math.floor(info.rect.bottom));
        const visiblePixels = first.getImageData(left, top, right - left, bottom - top).data;
        const backgroundPixels = second.getImageData(left, top, right - left, bottom - top).data;
        const luminance = color => {
          const channels = color.map(value => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
        };
        const foreground = luminance(info.color.match(/[\d.]+/g).map(Number).slice(0, 3));
        let samples = 0, lowest = Infinity;
        for (let index = 0; index < visiblePixels.length; index += 4) {
          const difference = [0, 1, 2].reduce((sum, offset) => sum + Math.abs(visiblePixels[index + offset] - backgroundPixels[index + offset]), 0);
          if (difference <= 40) continue;
          const background = luminance([...backgroundPixels.slice(index, index + 3)]);
          lowest = Math.min(lowest, (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05));
          samples++;
        }
        return { samples, lowest };
      }, { visible, backdrop, info });
      assert.ok(contrast.samples > 20 && contrast.lowest >= minimum, `${width}px ${selector}: ${JSON.stringify(contrast)}`);
    }
  }
  await context.close();
});

test('mobile focus mode keeps reading controls and provenance, persists, and is easy to exit', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  await page.getByLabel('Reading theme').selectOption('dark');
  const focus = page.getByRole('button', { name: 'Focus mode' });
  await focus.click();
  const exitFocus = page.getByRole('button', { name: 'Exit focus mode' });
  assert.equal(await exitFocus.isVisible(), true);
  assert.equal(await page.locator('.site-header').isVisible(), false);
  assert.equal(await page.locator('.story').isVisible(), false);
  assert.equal(await page.locator('.source-note').isVisible(), true);
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  assert.equal(await page.getByText('Li Bai', { exact: true }).first().isVisible(), true);
  await page.getByLabel('Preferred reading language in focus mode').selectOption({ label: 'Arabic' });
  await page.getByRole('button', { name: 'Side by side' }).click();
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('dir'), 'rtl');
  assert.equal(await page.locator('#translation-panel .translation-rights').isVisible(), true);
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await page.getByLabel('Focus theme').selectOption('sepia');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'sepia');
  await page.getByLabel('Focus theme').selectOption('dark');
  await page.locator('.source-note').scrollIntoViewIfNeeded();
  const bounds = await exitFocus.boundingBox();
  assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 844);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Focus theme').selectOption(theme);
    await page.getByRole('status').getByText('Theme saved.').waitFor();
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], `focus / ${theme}`);
  }
  await page.waitForFunction(() => {
    const state = JSON.parse(localStorage.getItem('verso-library-v1') || '{}');
    return state.focus === true && state.theme === 'dark' && state.preferredLanguage === 'Arabic';
  });
  await page.reload();
  await page.getByRole('button', { name: 'Exit focus mode' }).waitFor();
  assert.equal(await page.locator('.site-header').isVisible(), false);
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.getByRole('button', { name: 'Exit focus mode' }).waitFor();
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  await exitFocus.focus();
  await page.keyboard.press('Space');
  assert.equal(await focus.isVisible(), true);
  assert.equal(await page.locator('.site-header').isVisible(), true);
  assert.equal(await page.locator('.story').isVisible(), true);
  await context.close();
});

test('preferred language finds originals and translations and explains missing ones', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const preferred = page.getByLabel('Preferred reading language', { exact: true });
  assert.equal(await preferred.inputValue(), '');
  await preferred.selectOption('English');
  const button = page.getByRole('button', { name: 'Show poems available in English' });
  await button.click();
  const count = filterPoems(poems, { readable: 'English' }).length;
  await page.getByText(`${count} poems found`).waitFor();
  assert.equal(await page.locator('#readable-note').isVisible(), true);
  assert.equal(new URL(page.url()).searchParams.get('readable'), 'English');
  assert.equal(await button.getAttribute('aria-pressed'), 'true');
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await preferred.selectOption('Portuguese');
  const portuguese = filterPoems(poems, { readable: 'Portuguese' }).length;
  await page.getByText(`${portuguese} poems found`).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('readable'), 'Portuguese');
  await preferred.selectOption('English');
  await page.getByText(`${count} poems found`).waitFor();
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  await page.goto(`${base}poems/leopardi-ricordanza/`);
  await page.locator('#translation-panel').getByText(/Frederick Townsend/).waitFor();
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  assert.equal(await preferred.inputValue(), 'English');
  await preferred.selectOption('Japanese');
  await page.getByText('No Japanese translation is available.', { exact: false }).waitFor();
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  assert.equal(await page.locator('#translation-panel').isVisible(), false);
  await page.getByRole('button', { name: 'Focus mode' }).click();
  await page.getByLabel('Preferred reading language in focus mode').selectOption('English');
  await page.locator('#translation-panel').getByText(/Frederick Townsend/).waitFor();
  await page.getByRole('status').getByText('Language preference saved.').waitFor();
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.reload();
  await page.locator('#translation-panel').getByText(/Frederick Townsend/).waitFor();
  assert.equal(await page.getByLabel('Preferred reading language in focus mode').inputValue(), 'English');
  await context.close();
});

test('language availability is directly discoverable without changing the reading preference', async () => {
  const seed = { preferredLanguage: 'Portuguese', language: 'Portuguese', saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } };
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  await context.addInitScript(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.locator('#filter-summary').click();
  const available = page.getByRole('combobox', { name: 'Available in (original or translation)', exact: true });
  const preferred = page.getByLabel('Preferred reading language', { exact: true });
  assert.equal(await preferred.inputValue(), 'Portuguese');
  for (const language of readingLanguages) {
    const count = filterPoems(poems, { readable: language }).length;
    assert.equal(await available.locator(`option[value="${language}"]`).textContent(), `${language} (${count.toLocaleString('en-US')})`);
  }
  await page.getByLabel('Original language').focus();
  await page.keyboard.press('Tab');
  assert.equal(await available.evaluate(element => document.activeElement === element), true);
  await page.keyboard.press('a');
  const arabic = filterPoems(poems, { readable: 'Arabic' }).length;
  await page.getByText(`${arabic} poems found`, { exact: true }).waitFor();
  assert.equal(await available.inputValue(), 'Arabic');
  assert.equal(new URL(page.url()).searchParams.get('readable'), 'Arabic');
  assert.match(await page.locator('#readable-note').textContent(), /originals and available translations.*AI-assisted.*not yet independently reviewed/);
  assert.equal(await preferred.inputValue(), 'Portuguese');
  assert.equal(await page.getByRole('button', { name: 'Show poems available in Portuguese' }).getAttribute('aria-pressed'), 'false');
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  await page.getByLabel('Original language').selectOption('Chinese');
  const arabicChinese = filterPoems(poems, { readable: 'Arabic', language: 'Chinese' });
  await page.getByText(`${arabicChinese.length} poem found`, { exact: true }).waitFor();
  assert.ok(arabicChinese.some(poem => poem.id === 'quiet-night-thought-li-bai'));
  for (const language of readingLanguages) {
    const count = filterPoems(poems, { readable: language, language: 'Chinese' }).length;
    assert.equal(await available.locator(`option[value="${language}"]`).textContent(), `${language} (${count.toLocaleString('en-US')})`);
  }
  assert.equal(await available.locator('option[value="Italian"]').textContent(), 'Italian (1)');
  await page.getByRole('button', { name: 'Show poems available in Portuguese' }).click();
  assert.equal(await available.inputValue(), 'Portuguese');
  assert.equal(new URL(page.url()).searchParams.get('readable'), 'Portuguese');
  assert.equal(await page.getByRole('button', { name: 'Show poems available in Portuguese' }).getAttribute('aria-pressed'), 'true');
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1'))), seed);
  for (const width of [320, 390, 700, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const box = await available.boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44, `language target at ${width}px`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px`);
  }
  await page.setViewportSize({ width: 320, height: 844 });
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Reading theme').selectOption(theme);
    await page.getByRole('status').getByText('Theme saved.').waitFor();
    const accessibility = await new AxeBuilder({ page }).include('.filter-drawer').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], theme);
  }
  await context.close();
});

test('unknown available-language links remain zero-result filters and survive reload', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const value = 'Unavailable <language>';
  await page.goto(`${base}?readable=${encodeURIComponent(value)}#explore`);
  await page.getByText('0 poems found', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('readable'), value);
  await page.locator('#filter-summary').click();
  const available = page.getByRole('combobox', { name: 'Available in (original or translation)', exact: true });
  assert.equal(await available.inputValue(), value);
  assert.equal(await available.locator('option:checked').textContent(), `${value} (0)`);
  assert.equal(await page.getByRole('button', { name: `Remove Available in: ${value} filter` }).count(), 1);
  await page.reload();
  await page.getByText('0 poems found', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('readable'), value);
  await page.locator('#filter-summary').click();
  assert.equal(await available.inputValue(), value);
  await page.getByRole('button', { name: `Remove Available in: ${value} filter` }).click();
  await page.getByText(totalText).waitFor();
  assert.equal(new URL(page.url()).searchParams.has('readable'), false);
  await context.close();
});

test('available-language options include catalogue languages and count overlapping translations once', async () => {
  const translation = { language: 'Welsh', title: 'Test', text: 'Test' };
  const sample = [
    { ...poems[0], id: 'language-sample-a', language: 'English', translations: [translation, translation] },
    { ...poems[0], id: 'language-sample-b', language: 'Welsh', translations: [translation] },
    { ...poems[0], id: 'language-sample-c', language: 'French', translations: [] },
  ];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route('**/ai-poems/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: renderHome(sample, '/ai-poems/') }));
  await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json; charset=utf-8', body: JSON.stringify(sample) }));
  await page.goto(base);
  await page.getByText('3 poems found', { exact: true }).waitFor();
  await page.locator('#filter-summary').click();
  const available = page.getByRole('combobox', { name: 'Available in (original or translation)', exact: true });
  assert.equal(await available.locator('option[value="Welsh"]').textContent(), 'Welsh (2)');
  assert.equal(await available.locator('option[value="Arabic"]').textContent(), 'Arabic (0)');
  await available.selectOption('Welsh');
  await page.getByText('2 poems found', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('readable'), 'Welsh');
  await available.selectOption('Arabic');
  await page.getByText('0 poems found', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('readable'), 'Arabic');
  await context.close();
});

test('language discovery falls back to the static index when scripts or the catalogue fail', async () => {
  for (const mode of ['no JavaScript', 'catalogue failure', 'module failure']) {
    const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: mode !== 'no JavaScript', reducedMotion: 'reduce' });
    const page = await context.newPage();
    if (mode === 'catalogue failure') await page.route('**/data/catalog.json', route => route.abort());
    if (mode === 'module failure') await page.route('**/app.mjs', route => route.abort());
    await page.goto(base);
    if (mode === 'catalogue failure') await page.getByText(/The library could not load/).waitFor();
    const seed = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } });
    await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
    assert.equal(await page.locator('#filter-readable').isDisabled(), true, mode);
    assert.equal(await page.locator('#filter-readable').isVisible(), false, mode);
    await page.locator('#complete-index summary').click();
    assert.equal(await page.locator('#complete-index').getByRole('link', { name: /The Old Pond — Matsuo Bashō/ }).count(), 1, mode);
    assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed, mode);
    await context.close();
  }
});

test('a shared available-language link works without changing the reader preference', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}?readable=Arabic#explore`);
  const count = filterPoems(poems, { readable: 'Arabic' }).length;
  await page.getByText(`${count} poems found`).waitFor();
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), '');
  assert.equal(await page.getByRole('button', { name: 'Remove Available in: Arabic filter' }).isVisible(), true);
  assert.equal(await page.locator('#readable-note').isVisible(), true);
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Portuguese');
  assert.equal(new URL(page.url()).searchParams.get('readable'), 'Arabic');
  assert.equal(await page.getByText(`${count} poems found`).isVisible(), true);
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('');
  assert.equal(new URL(page.url()).searchParams.get('readable'), 'Arabic');
  await context.close();
});

test('availability links preserve year filters and mobile browser history', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const filters = { readable: 'English', from: '1800', to: '1899' };
  const expected = filterPoems(poems, filters).length;
  const resultText = `${expected} ${expected === 1 ? 'poem' : 'poems'} found`;
  await page.goto(`${base}?readable=English&from=1800&to=1899#explore`);
  await page.getByText(resultText, { exact: true }).waitFor();
  await page.locator('#filter-summary').click();
  const available = page.getByRole('combobox', { name: 'Available in (original or translation)', exact: true });
  assert.equal(await available.inputValue(), 'English');
  assert.equal(await page.locator('#filter-from').inputValue(), '1800');
  assert.equal(await page.locator('#filter-to').inputValue(), '1899');
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), '');
  await page.goto(`${base}?readable=Arabic#explore`);
  await page.getByText(`${filterPoems(poems, { readable: 'Arabic' }).length} poems found`, { exact: true }).waitFor();
  await page.goBack();
  await page.getByText(resultText, { exact: true }).waitFor();
  if (await page.locator('#filter-drawer').getAttribute('open') === null) await page.locator('#filter-summary').click();
  assert.equal(await available.inputValue(), 'English');
  assert.equal(await page.locator('#filter-from').inputValue(), '1800');
  assert.equal(await page.locator('#filter-to').inputValue(), '1899');
  assert.equal(new URL(page.url()).searchParams.get('readable'), 'English');
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), '');
  await context.close();
});

test('focus mode can choose a translation without changing the preferred language', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  await page.getByRole('button', { name: 'Focus mode' }).click();
  await page.getByLabel('Translation language', { exact: true }).selectOption({ label: 'Arabic' });
  assert.equal(await page.locator('#translation-panel .verse').getAttribute('dir'), 'rtl');
  assert.equal(await page.getByLabel('Preferred reading language in focus mode').inputValue(), '');
  for (const width of [320, 390, 701, 768, 900, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => {
      const toolbar = document.querySelector('.reading-toolbar').getBoundingClientRect();
      const options = document.querySelector('.reading-options').getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth + 1 && options.right <= toolbar.right + 1;
    }), `focus controls fit at ${width}px`);
  }
  await page.waitForFunction(() => {
    const state = JSON.parse(localStorage.getItem('verso-library-v1') || '{}');
    return state.focus === true && state.language === 'Arabic';
  });
  await page.reload();
  await page.getByRole('button', { name: 'Exit focus mode' }).waitFor();
  assert.equal(await page.getByLabel('Preferred reading language in focus mode').inputValue(), '');
  assert.equal(await page.getByLabel('Translation language', { exact: true }).inputValue(), '6');
  assert.equal(await page.locator('#original-panel').isVisible(), true);
  await context.close();
});

test('existing saved translation settings do not silently enable a preferred language', async () => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem('verso-library-v1', JSON.stringify({ language: 'Arabic', saved: [], recent: [] })));
  const page = await context.newPage();
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  await page.getByRole('button', { name: 'Focus mode' }).waitFor();
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), '');
  assert.equal(await page.getByLabel('Poem typeface').inputValue(), 'literary');
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  assert.equal(await page.locator('#translation-panel').isVisible(), false);
  assert.equal(await page.locator('#translation-select').inputValue(), '6');
  await context.close();
});

test('expanded catalogue supports multilingual and native-name searches', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const search = page.getByLabel('Search the poetry library');
  await search.fill('杜甫');
  await page.locator('#results').getByText('Du Fu').first().waitFor();
  await search.fill('Florbela Espanca');
  await page.locator('#results').getByText('Florbela Espanca').first().waitFor();
  await search.fill('If we must die');
  await page.locator('#results').getByText('Claude McKay').first().waitFor();
  await page.goto(`${base}poems/american-1922-00659/`);
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'en');
  assert.ok(await page.getByText('Pressed to the wall, dying, but—fighting back!', { exact: false }).count());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();
});

test('mobile layout fits and static poems remain readable without JavaScript', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  const page = await context.newPage();
  const response = await page.goto(`${base}poems/old-pond-basho/`);
  assert.equal(response.status(), 200);
  assert.equal(await page.getByText('古池や蛙とびこむ水の音').count(), 1);
  assert.equal(await page.getByText('Lafcadio Hearn, 1898').count(), 1);
  assert.equal(await page.getByLabel('Poem typeface').isDisabled(), true);
  assert.equal(await page.locator('.typeface-control').isVisible(), false);
  assert.equal(await page.locator('#reading-journey').isVisible(), false);
  assert.equal(await page.locator('#focus-toggle').isVisible(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.goto(base);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole('link', { name: 'RSS updates ↗' }).getAttribute('href'), '/ai-poems/feed.xml');
  assert.equal(await page.getByText(`Browse the complete poetry index (${poems.length})`).count(), 1);
  assert.equal(await page.getByRole('link', { name: 'complete index' }).first().getAttribute('href'), '#complete-index');
  assert.equal(await page.locator('.poet-directory').isVisible(), true);
  assert.equal(await page.locator('#poets').getByText(/Poet filters need JavaScript/).count(), 0);
  await context.close();
});

test('the collection label is neutral without changing historical attribution or text', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  const page = await context.newPage();
  const poem = poems.find(p => p.id === 'american-1922-00659');
  await page.goto(`${base}poems/${poem.id}/`);
  const collection = await page.locator('.context-card dt').evaluateAll(items => items.find(item => item.textContent === 'Collection')?.nextElementSibling?.textContent);
  assert.equal(collection, 'American poetry · 1922 anthology');
  assert.equal(await page.getByRole('link', { name: poem.sourceTitle }).getAttribute('href'), poem.source);
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();
});

test('Japanese additions are searchable and readable on mobile with and without JavaScript', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}?language=Japanese&country=Japan#explore`);
  const japanese = filterPoems(poems, { language: 'Japanese', country: 'Japan' }).length;
  await page.getByText(`${japanese} poems found`).waitFor();
  assert.equal(japanese, 6 + poems.filter(p => p.id.startsWith('basho-oku-') || p.id.startsWith('basho-nozarashi-') || p.id.startsWith('buson-1926-') || p.id.startsWith('issa-1902-') || p.id.startsWith('chiyo-ni-1927-') || p.id.startsWith('ogura-1900-') || p.id === 'recognized-next-yosano-kimi-shinitamau').length);
  await page.getByLabel('Search the poetry library').fill('のたりのたり');
  await page.getByText('1 poem found').waitFor();
  const result = page.locator('#results .poem-card-link');
  assert.equal(await result.getAttribute('href'), '/ai-poems/poems/spring-sea-buson/');
  await result.click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), '春の海ひねもすのたりのたりかな');
  assert.equal(await page.locator('#original-panel .verse').getAttribute('lang'), 'ja');
  assert.equal(await page.getByText('Original only · translation not yet available').isVisible(), true);
  assert.ok(await page.locator('.source-note a[href="https://dl.ndl.go.jp/pid/875927/1/75"]').count());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await context.close();

  const staticContext = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: false, reducedMotion: 'reduce' });
  const staticPage = await staticContext.newPage();
  for (const id of ['summer-grass-basho', 'mogami-river-basho', 'rapeseed-flowers-buson', 'spring-sea-buson']) {
    const poem = poems.find(p => p.id === id);
    assert.equal((await staticPage.goto(`${base}poems/${id}/`)).status(), 200);
    assert.equal(await staticPage.locator('#original-panel .verse').textContent(), poem.text);
    if (id === 'summer-grass-basho') {
      const translation = poem.translations[0];
      assert.equal(await staticPage.locator('#translations .verse').textContent(), translation.text);
      assert.equal(await staticPage.locator('#translations a').getAttribute('href'), translation.source);
      assert.equal(await staticPage.getByText(/available in the original only/).count(), 0);
    } else {
      assert.equal(await staticPage.getByText(/available in the original only/).isVisible(), true);
      assert.equal(await staticPage.locator('#translations').count(), 0);
    }
    assert.equal(await staticPage.locator('.source-note a').getAttribute('href'), poem.source);
    assert.ok(await staticPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id);
  }
  await staticContext.close();
});

test('without JavaScript, translations and their sources are discoverable without dead controls', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: false, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  assert.equal(await page.locator('#translation-select').isDisabled(), true);
  assert.equal(await page.locator('#translation-select').isVisible(), false);
  assert.equal(await page.getByRole('button', { name: 'Translation', exact: true }).count(), 0);
  assert.equal(await page.locator('.reader-save').isDisabled(), true);
  assert.equal(await page.locator('.reader-save').isVisible(), false);
  const translations = page.locator('#translations');
  assert.equal(await translations.getAttribute('open'), '');
  assert.equal(await translations.locator('section').count(), 9);
  assert.equal(await translations.locator('.verse[lang="ar"][dir="rtl"]').count(), 1);
  assert.ok(await translations.getByText(/AI-assisted, not yet independently reviewed/).count() > 0);
  assert.equal(await translations.locator('section a[href^="https://"]').count(), 9);
  for (const [index, item] of poems.find(poem => poem.id === 'quiet-night-thought-li-bai').translations.entries()) {
    const section = translations.locator('section').nth(index);
    assert.equal(await section.locator('.verse').textContent(), item.text);
    assert.equal(await section.locator('a').getAttribute('href'), item.source);
  }
  const jump = page.getByRole('link', { name: /Read the available translations and reading aids/ });
  await jump.focus();
  await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, '#translations');
  assert.equal(await translations.locator('section').first().isVisible(), true);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `static reader fits at ${width}px`);
  }
  await page.goto(`${base}poems/old-pond-basho/`);
  const hearn = poems.find(poem => poem.id === 'old-pond-basho').translations[0];
  assert.equal(await page.locator('#translations').getAttribute('open'), '');
  assert.equal(await page.locator('#translations').getByText('Lafcadio Hearn, 1898').isVisible(), true);
  assert.equal(await page.locator('#translations').getByRole('link', { name: /Source/ }).getAttribute('href'), hearn.source);
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  assert.equal(await page.locator('#translations').count(), 0);
  assert.equal(await page.getByText(/available in the original only/).isVisible(), true);
  await context.close();
});

test('without JavaScript, the home page offers the static index instead of inert filters and shelf controls', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: false, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  const seed = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: ['old-pond-basho'] });
  await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
  await page.reload();
  assert.equal(await page.locator('#search').isDisabled(), true);
  assert.equal(await page.locator('#search-form').isVisible(), false);
  assert.equal(await page.locator('#filter-drawer').isVisible(), false);
  assert.equal(await page.locator('#clear-shelf').isDisabled(), true);
  assert.equal(await page.locator('#shelf-items').isVisible(), false);
  assert.equal(await page.locator('#shelf').getByText(/existing saved data is not changed/).isVisible(), true);
  assert.equal(await page.locator('#collections .collection-card').first().isVisible(), false);
  assert.equal(await page.locator('#countries .country-card').first().isVisible(), false);
  assert.equal(await page.locator('.poet-directory').isVisible(), true);
  const heroIndex = page.locator('.hero').getByRole('link', { name: /Browse poem index/ });
  assert.equal(await heroIndex.getAttribute('href'), '#complete-index');
  assert.equal(await page.locator('.hero').getByRole('link', { name: /Find a poem/ }).count(), 0);
  await heroIndex.focus();
  await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, '#complete-index');
  const indexLink = page.locator('#explore').getByRole('link', { name: 'complete index' });
  await indexLink.focus();
  await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, '#complete-index');
  await page.locator('#complete-index summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#complete-index').getAttribute('open'), '');
  assert.equal(await page.locator('#complete-index').getByRole('link', { name: /The Old Pond — Matsuo Bashō/ }).count(), 1);
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();
});

test('the complete index groups every poem once and supports keyboard browsing without JavaScript', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: false, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  const seed = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } });
  await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
  const index = page.locator('#complete-index');
  await index.locator('summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await index.getAttribute('open'), '');
  assert.match(await index.locator('.index-intro').textContent(), /original language.*Translations and reading aids, when available/);
  const items = await index.locator('.index-group li a').evaluateAll(links => links.map(link => new URL(link.href).pathname.split('/').filter(Boolean).at(-1)));
  assert.equal(items.length, poems.length);
  assert.deepEqual(items.toSorted(), poems.map(poem => poem.id).toSorted());
  const languages = [...new Set(poems.map(poem => poem.language))];
  assert.equal(await index.locator('.index-group').count(), languages.length);
  for (const language of languages) {
    const count = poems.filter(poem => poem.language === language).length;
    const groupId = `index-original-${encodeURIComponent(language)}`;
    const group = page.locator(`[id="${groupId}"]`);
    assert.equal(await group.locator('li a').count(), count, language);
    assert.equal(await index.getByRole('link', { name: `${language} ${count.toLocaleString('en-US')} ${count === 1 ? 'poem' : 'poems'}`, exact: true }).count(), 1, language);
  }
  assert.ok(await page.locator('#index-original-Chinese [lang|="zh"]').count() > 0);
  const navigation = index.getByRole('navigation', { name: 'Index by language of the original' });
  const links = navigation.locator('a');
  const expectedLanguages = languages.toSorted((a, b) => a.localeCompare(b));
  assert.deepEqual(
    await links.evaluateAll(items => items.map(item => decodeURIComponent(new URL(item.href).hash.slice(1)))),
    expectedLanguages.map(language => `index-original-${encodeURIComponent(language)}`),
  );
  await links.first().focus();
  for (let position = 0; position < expectedLanguages.length; position++) {
    assert.equal(await links.nth(position).evaluate(element => document.activeElement === element), true, expectedLanguages[position]);
    if (position < expectedLanguages.length - 1) await page.keyboard.press('Tab');
  }
  const chinese = navigation.getByRole('link', { name: `Chinese ${poems.filter(poem => poem.language === 'Chinese').length} poems`, exact: true });
  await chinese.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL('**/#index-original-Chinese');
  assert.equal(await page.locator('#index-original-Chinese').isVisible(), true);
  await navigation.getByRole('link', { name: `Japanese ${poems.filter(poem => poem.language === 'Japanese').length} poems`, exact: true }).click();
  await page.waitForURL('**/#index-original-Japanese');
  await page.locator('#index-original-Japanese').getByRole('link', { name: /The Old Pond — Matsuo Bashō/ }).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), poems.find(poem => poem.id === 'old-pond-basho').text);
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed);
  await context.close();
});

test('index language fragments survive direct visits, reload and browser history', async () => {
  for (const js of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: js, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const verify = async (requireInView = true) => {
      if (js) await page.getByText(totalText).waitFor();
      const group = page.locator('#index-original-Japanese');
      await group.waitFor({ state: 'visible' });
      assert.equal(await page.locator('#complete-index').getAttribute('open'), '');
      if (requireInView) assert.ok(await group.evaluate(element => {
        const top = element.getBoundingClientRect().top;
        return top >= 0 && top < innerHeight;
      }), `Japanese group in viewport, JavaScript ${js}`);
    };
    await page.goto(`${base}#index-original-Japanese`);
    await verify();
    await page.reload();
    await verify();
    await page.locator('.index-jumps').getByRole('link', { name: /Chinese/ }).click();
    await page.waitForURL('**/#index-original-Chinese');
    await page.goBack();
    await page.waitForURL('**/#index-original-Japanese');
    await verify(false);
    await context.close();
  }
});

test('index navigation remains accessible and fits across themes and screen widths', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.locator('#complete-index summary').click();
  const index = page.locator('#complete-index');
  for (const width of [320, 390, 700, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px`);
    for (const link of await index.locator('.index-jumps a').all()) {
      const box = await link.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, `index target at ${width}px`);
    }
  }
  await page.setViewportSize({ width: 320, height: 844 });
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Reading theme').selectOption(theme);
    await page.getByRole('status').getByText('Theme saved.').waitFor();
    const accessibility = await new AxeBuilder({ page }).include('.index-jumps').include('#index-original-Japanese').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], theme);
  }
  await context.close();
});

test('unusual original-language names have distinct safe index links', async () => {
  const sample = [
    { ...poems[0], id: 'index-sample-a', language: 'A & <B>' },
    { ...poems[0], id: 'index-sample-b', language: 'A%20& <B>' },
  ];
  for (const js of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: js, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.route('**/ai-poems/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: renderHome(sample, '/ai-poems/') }));
    await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json; charset=utf-8', body: JSON.stringify(sample) }));
    await page.goto(base);
    if (js) await page.getByText('2 poems found', { exact: true }).waitFor();
    await page.locator('#complete-index summary').click();
    for (const poem of sample) {
      const id = `index-original-${encodeURIComponent(poem.language)}`;
      const link = page.locator('.index-jumps').getByRole('link', { name: `${poem.language} 1 poem`, exact: true });
      assert.equal(await link.getAttribute('href'), `#${encodeURIComponent(id)}`);
      await link.click();
      assert.equal(decodeURIComponent(new URL(page.url()).hash.slice(1)), id);
      assert.equal(await page.evaluate(groupId => document.getElementById(groupId)?.querySelectorAll('li a').length, id), 1);
      await page.reload();
      if (js) await page.getByText('2 poems found', { exact: true }).waitFor();
      assert.equal(await page.locator('#complete-index').getAttribute('open'), '');
      assert.equal(await page.evaluate(groupId => document.getElementById(groupId)?.querySelectorAll('li a').length, id), 1);
    }
    await context.close();
  }
});

test('index groups remain usable when the catalogue or app module fails', async () => {
  for (const mode of ['catalogue failure', 'module failure']) {
    const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    if (mode === 'catalogue failure') await page.route('**/data/catalog.json', route => route.abort());
    else await page.route('**/app.mjs', route => route.abort());
    await page.goto(base);
    if (mode === 'catalogue failure') await page.getByText(/The library could not load/).waitFor();
    const seed = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } });
    await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
    await page.locator('#complete-index summary').click();
    await page.locator('.index-jumps').getByRole('link', { name: /Japanese/ }).click();
    await page.waitForURL('**/#index-original-Japanese');
    assert.equal(await page.locator('#index-original-Japanese').getByRole('link', { name: /The Old Pond — Matsuo Bashō/ }).count(), 1, mode);
    assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed, mode);
    await context.close();
  }
});

test('static fallback markup passes automated WCAG checks when the app module is blocked', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route('**/app.mjs', route => route.abort());
  for (const path of ['', 'poems/quiet-night-thought-li-bai/']) {
    await page.goto(`${base}${path}`);
    // Axe needs script execution, so expose the same noscript markup in a script-enabled test page.
    await page.evaluate(() => {
      for (const node of [...document.querySelectorAll('noscript')]) {
        const template = document.createElement('template');
        template.innerHTML = node.textContent;
        if (node.parentElement.tagName === 'HEAD') node.replaceWith(template.content);
        else {
          const mirror = document.createElement('div');
          mirror.className = 'noscript-mirror';
          mirror.append(template.content);
          node.replaceWith(mirror);
        }
      }
      const style = document.createElement('style');
      style.textContent = 'main .noscript-mirror a{color:var(--olive-dark);font-weight:700;text-decoration:underline;text-underline-offset:3px}.reading-paths .noscript-mirror p{color:var(--muted);font-size:12px}';
      document.head.append(style);
    });
    if (path) assert.equal(await page.locator('.static-reading-note').isVisible(), true);
    else assert.equal(await page.locator('#explore .noscript-mirror').getByText(/Search needs JavaScript/).isVisible(), true);
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], path || 'home');
  }
  await context.close();
});

test('if the application module fails to load, interactive controls stay disabled and translations remain open', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route('**/app.mjs', route => route.abort());
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  assert.equal(await page.locator('#translation-select').isDisabled(), true);
  assert.equal(await page.locator('[data-view="translation"]').isDisabled(), true);
  assert.equal(await page.locator('.reader-save').isDisabled(), true);
  assert.equal(await page.getByLabel('Reading theme').isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'A+ Increase poem text size' }).isDisabled(), true);
  assert.equal(await page.locator('#translations').getAttribute('open'), '');
  assert.equal(await page.locator('#translations .verse[lang="ar"]').isVisible(), true);
  assert.equal(await page.getByRole('link', { name: /Read the available translations and reading aids/ }).isVisible(), true);
  await page.goto(base);
  assert.equal(await page.locator('#search').isDisabled(), true);
  assert.equal(await page.locator('#filter-language').isDisabled(), true);
  assert.equal(await page.locator('#sort').isDisabled(), true);
  assert.equal(await page.locator('#clear-shelf').isDisabled(), true);
  assert.equal(await page.getByText(/Search is unavailable until the library loads/).isVisible(), true);
  assert.equal(await page.locator('.hero').getByRole('link', { name: /Find a poem/ }).getAttribute('href'), '#explore');
  assert.equal(await page.locator('#collections .collection-card').first().isVisible(), false);
  assert.equal(await page.locator('#countries .country-card').first().isVisible(), false);
  assert.equal(await page.locator('.poet-directory').isVisible(), true);
  assert.equal(await page.locator('#poet-finder').isVisible(), false);
  assert.equal(await page.locator('#poet-list a').count(), groupPoets(poems).length);
  await context.close();
});

test('homepage uses progressive discovery without breaking filters or poet links', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  assert.deepEqual(await page.locator('.page-wrap > section').evaluateAll(sections => sections.map(section => section.id)), ['collections', 'explore', 'countries', 'poets', 'shelf']);
  assert.equal(await page.locator('#results .poem-card').count(), 8);
  await page.getByRole('button', { name: /Show more poems/ }).click();
  assert.equal(await page.locator('#results .poem-card').count(), 16);
  await page.locator('#filter-summary').click();
  assert.equal(await page.locator('#advanced-filters').getAttribute('open'), null);
  assert.equal(await page.getByLabel('Original language').isVisible(), true);
  assert.equal(await page.getByLabel('Poem length').isVisible(), false);
  await page.locator('#advanced-filters summary').focus();
  await page.keyboard.press('Enter');
  await page.setViewportSize({ width: 320, height: 844 });
  assert.equal(await page.locator('.advanced-filter-fields').evaluate(element => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length), 1);
  const filtersA11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(filtersA11y.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await page.getByLabel('Poem length').selectOption('1-4');
  assert.equal(new URL(page.url()).searchParams.get('length'), '1-4');
  const short = filterPoems(poems, { length: '1-4' }).length;
  await page.getByText(`${short} poems found`).waitFor();
  await page.reload();
  await page.getByText(`${short} poems found`).waitFor();
  assert.equal(await page.locator('#advanced-filters').getAttribute('open'), '');
  await page.locator('#filter-summary').click();
  assert.equal(await page.getByLabel('Poem length').inputValue(), '1-4');
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.getByText(totalText).waitFor();
  const directory = page.locator('.poet-directory');
  assert.equal(await directory.getAttribute('open'), null);
  await directory.locator('summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await directory.getAttribute('open'), '');
  const directoryA11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(directoryA11y.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await directory.locator('[data-author="Giacomo Leopardi"]').click();
  assert.equal(new URL(page.url()).pathname, '/ai-poems/poets/giacomo-leopardi/');
  await page.getByRole('link', { name: 'Filter these poems in the library ↗' }).click();
  const leopardi = filterPoems(poems, { author: 'Giacomo Leopardi' }).length;
  await page.getByText(`${leopardi} poems found`).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('author'), 'Giacomo Leopardi');
  await page.goto(base);
  await page.getByRole('link', { name: /American poetry/ }).click();
  const american = filterPoems(poems, { country: 'United States' }).length;
  await page.getByText(`${american} poems found`).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('country'), 'United States');
  assert.ok(filterPoems(poems, { country: 'United States' }).some(p => p.author === 'Emily Dickinson'));
  assert.ok(filterPoems(poems, { country: 'United States' }).some(p => p.author === 'Claude McKay'));
  await page.goto(`${base}?collection=${encodeURIComponent('The Book of American Negro Poetry')}#explore`);
  await page.getByText('113 poems found').waitFor();
  assert.equal(await page.locator('#filter-collection').inputValue(), 'The Book of American Negro Poetry');
  assert.equal(await page.locator('#filter-collection option:checked').textContent(), 'American poetry · 1922 anthology (113)');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();
});

test('poet pages are shareable, responsive and do not fetch the full catalogue', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  let catalogueRequests = 0;
  await page.route('**/data/catalog.json', route => { catalogueRequests++; return route.abort(); });
  const response = await page.goto(`${base}poets/william-shakespeare/`);
  assert.equal(response.status(), 200);
  const stored = JSON.stringify({ saved: ['old-pond-basho'], recent: ['old-pond-basho'], theme: 'sepia', extra: { keep: true } });
  await page.evaluate(value => localStorage.setItem('verso-library-v1', value), stored);
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'sepia');
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), stored);
  assert.equal(await page.locator('[data-shelf-count]').first().textContent(), '1');
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'William Shakespeare');
  assert.equal(await page.locator('.poet-works-list a').count(), 154);
  assert.equal(await page.locator('.poet-more').getAttribute('open'), null);
  await page.locator('.poet-more summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.poet-more').getAttribute('open'), '');
  assert.equal(await page.locator('.poet-works-list').getByRole('link', { name: /Sonnet 154/ }).isVisible(), true);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px`);
  }
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Reading theme').selectOption(theme);
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], theme);
  }
  assert.equal(catalogueRequests, 0);
  await context.close();
});

test('poet directory search is usable while the catalogue request is pending', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/data/catalog.json', async route => { await gate; await route.abort(); });
  try {
    const request = page.waitForRequest('**/data/catalog.json');
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await request;
    await page.locator('.poet-directory summary').click();
    const input = page.getByRole('searchbox', { name: 'Find a poet or voice' });
    await input.fill('杜甫');
    assert.equal(await page.locator('#poet-count').textContent(), '1 match.');
    assert.equal(await page.locator('.poet-list a:not([hidden])').getAttribute('data-author'), 'Du Fu');
    assert.equal(await page.locator('#search').isDisabled(), true);
    release();
    await page.getByText(/The library could not load/).waitFor();
    assert.equal(await input.inputValue(), '杜甫');
  } finally {
    release();
    await context.close();
  }
});

test('poet directory search handles native names, accents, empty results and catalogue failure', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route('**/data/catalog.json', route => route.abort());
  await page.goto(`${base}?country=Japan#poets`);
  await page.getByText(/The library could not load/).waitFor();
  const seed = JSON.stringify({ saved: ['old-pond-basho'], recent: [], extra: { keep: true } });
  await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
  const directory = page.locator('.poet-directory');
  await directory.locator('summary').focus();
  await page.keyboard.press('Enter');
  const input = page.getByRole('searchbox', { name: 'Find a poet or voice' });
  const clear = page.getByRole('button', { name: 'Clear', exact: true });
  const count = page.locator('#poet-count');
  const visible = directory.locator('.poet-list a:not([hidden])');
  assert.equal(await input.isVisible(), true);
  assert.equal(await input.getAttribute('aria-controls'), 'poet-list');
  assert.equal(await input.getAttribute('aria-describedby'), 'poet-count poet-spelling-note');
  assert.equal(await count.getAttribute('aria-live'), 'polite');
  assert.equal(await count.textContent(), 'Showing all names and voices.');
  assert.equal(await visible.count(), groupPoets(poems).length);
  assert.equal(await clear.isDisabled(), true);
  await input.fill('BASHO');
  assert.equal(await count.textContent(), '1 match.');
  assert.equal(await visible.count(), 1);
  assert.match(await visible.first().textContent(), /Matsuo Bashō.*松尾芭蕉/);
  await input.fill('松尾芭蕉');
  assert.equal(await visible.count(), 1);
  assert.equal(await visible.first().getAttribute('data-author'), 'Matsuo Bashō');
  await input.fill('杜甫');
  assert.equal(await visible.count(), 1);
  assert.equal(await visible.first().getAttribute('data-author'), 'Du Fu');
  await input.fill('jose marti');
  assert.equal(await visible.count(), 1);
  assert.equal(await visible.first().getAttribute('data-author'), 'José Martí');
  await input.fill('no-poet-matches-this');
  assert.equal(await visible.count(), 0);
  assert.equal(await count.textContent(), '0 matches. Try another name.');
  assert.equal(new URL(page.url()).searchParams.get('country'), 'Japan');
  assert.equal(await page.locator('#search').inputValue(), '');
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed);
  await clear.click();
  assert.equal(await input.inputValue(), '');
  assert.equal(await input.evaluate(element => document.activeElement === element), true);
  assert.equal(await clear.isDisabled(), true);
  assert.equal(await count.textContent(), 'Showing all names and voices.');
  assert.equal(await visible.count(), groupPoets(poems).length);
  await input.fill('BASHO');
  await visible.first().focus();
  const navigation = page.waitForURL(url => url.pathname === '/ai-poems/poets/matsuo-basho/');
  await page.keyboard.press('Enter');
  await navigation;
  assert.equal(new URL(page.url()).pathname, '/ai-poems/poets/matsuo-basho/');
  await page.goBack();
  await directory.locator('summary').waitFor();
  if (!(await directory.evaluate(element => element.open))) await directory.locator('summary').click();
  const restored = await input.inputValue();
  assert.ok(restored === '' || restored === 'BASHO');
  assert.equal(await visible.count(), restored ? 1 : groupPoets(poems).length);
  await input.fill('杜甫');
  await page.reload();
  await page.getByText(/The library could not load/).waitFor();
  if (!(await directory.evaluate(element => element.open))) await directory.locator('summary').click();
  const reloaded = await input.inputValue();
  assert.ok(reloaded === '' || reloaded === '杜甫');
  assert.equal(await visible.count(), reloaded ? 1 : groupPoets(poems).length);
  await input.fill('杜甫');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.evaluate(() => {
      const documentWidth = document.documentElement.scrollWidth;
      const overflow = documentWidth <= innerWidth + 1 ? [] : [...document.querySelectorAll('body *')].flatMap(element => {
        const rect = element.getBoundingClientRect();
        if (!rect.width || rect.right + scrollX <= innerWidth + 1) return [];
        return [{ tag: element.tagName, id: element.id, class: element.getAttribute('class'), right: Math.round(rect.right + scrollX), width: Math.round(rect.width), clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }];
      }).sort((a, b) => b.right - a.right).slice(0, 20);
      return { viewportWidth: innerWidth, documentWidth, scrollX, overflow };
    });
    assert.ok(layout.documentWidth <= layout.viewportWidth + 1, `${width}px ${JSON.stringify(layout)}`);
    assert.ok(await input.evaluate(element => parseFloat(getComputedStyle(element).fontSize) >= 16), `${width}px search text`);
  }
  await page.setViewportSize({ width: 320, height: 844 });
  const wideFallback = await page.addStyleTag({ content: '.poet-directory, .poet-directory * { font-family: monospace !important; }' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'directory must fit with a wide fallback font');
  assert.equal(await input.inputValue(), '杜甫');
  assert.equal(await visible.count(), 1);
  await wideFallback.evaluate(element => element.remove());
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Reading theme', { exact: true }).selectOption(theme);
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], theme);
  }
  await context.close();
});

test('the poet directory and every linked work remain available without JavaScript', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: false, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.locator('.poet-directory summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#poet-finder').isVisible(), false);
  assert.equal(await page.locator('#poet-list a').count(), groupPoets(poems).length);
  assert.equal(await page.locator('.poet-directory [data-author="Matsuo Bashō"] [lang="ja"]').textContent(), '松尾芭蕉');
  await page.locator('.poet-directory [data-author="Matsuo Bashō"]').click();
  assert.equal(new URL(page.url()).pathname, '/ai-poems/poets/matsuo-basho/');
  assert.equal(await page.locator('.poet-works-list a').count(), groupPoets(poems).find(poet => poet.id === 'matsuo-basho').poems.length);
  assert.equal(await page.getByRole('link', { name: /Filter these poems/ }).count(), 0);
  await page.locator('.poet-works-list').getByRole('link', { name: /The Old Pond/ }).click();
  assert.equal(await page.locator('#original-panel .verse').textContent(), '古池や蛙とびこむ水の音');
  assert.equal(await page.locator('.reader-byline a').getAttribute('href'), '/ai-poems/poets/matsuo-basho/');
  await page.goto(`${base}poets/traditional-anonymous-romances-viejos/`);
  assert.equal(await page.getByText(/not necessarily by the same person/).isVisible(), true);
  assert.equal(await page.locator('.poet-works-list a').count(), 8);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();
});

test('recorded-year shortcuts preserve other filters and report contextual counts', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const entry = page.getByRole('link', { name: 'Browse by recorded year' });
  await entry.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL('**/#year-ranges');
  assert.equal(await page.locator('#filter-drawer').getAttribute('open'), '');
  assert.equal(await page.locator('#advanced-filters').getAttribute('open'), '');
  const ranges = page.locator('#year-ranges');
  assert.equal(await ranges.evaluate(element => document.activeElement === element), true);
  const dated = poems.filter(poem => poem.year !== null).length;
  const unknown = poems.length - dated;
  const countLabel = count => `${count.toLocaleString('en-US')} ${count === 1 ? 'poem' : 'poems'}`;
  assert.ok((await ranges.textContent()).includes(`${dated.toLocaleString('en-US')} ${dated === 1 ? 'poem has' : 'poems have'} a recorded year; ${unknown.toLocaleString('en-US')} without one ${unknown === 1 ? 'is' : 'are'} excluded from year filters`));
  assert.match(await ranges.textContent(), /composition, publication, an edition or a traditional date/);
  assert.match(await ranges.textContent(), /Bounds are inclusive; counts reflect your other filters/);
  const before = ranges.locator('[data-year-range="0"]');
  const nineteenth = ranges.locator('[data-year-range="2"]');
  const globalRanges = yearRangeCounts(poems);
  assert.equal(await ranges.locator('[data-year-range]').count(), globalRanges.filter(range => range.count).length);
  for (const [index, range] of globalRanges.entries()) {
    if (range.count) assert.equal(await ranges.locator(`[data-year-range="${index}"] small`).textContent(), countLabel(range.count));
    else assert.equal(await ranges.locator(`[data-year-range="${index}"]`).count(), 0);
  }
  for (const width of [320, 390, 700, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px`);
    for (const button of await ranges.locator('[data-year-range]').all()) {
      const box = await button.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, `year-range target at ${width}px`);
    }
  }
  await page.setViewportSize({ width: 320, height: 844 });
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Reading theme').selectOption(theme);
    await page.getByRole('status').getByText('Theme saved.').waitFor();
    const accessibility = await new AxeBuilder({ page }).include('#year-ranges').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], theme);
  }
  await page.getByLabel('Original language').selectOption('Japanese');
  const japanese = { language: 'Japanese' };
  const beforeJapanese = yearRangeCounts(poems, japanese)[0].count;
  assert.equal(await before.locator('small').textContent(), countLabel(beforeJapanese));
  assert.equal(await nineteenth.locator('small').textContent(), '0 poems');
  assert.equal(await nineteenth.isDisabled(), true);
  await before.focus();
  await page.keyboard.press('Enter');
  await page.getByText(`${beforeJapanese} ${beforeJapanese === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  assert.equal(await page.locator('#filter-language').inputValue(), 'Japanese');
  assert.equal(await page.locator('#filter-from').inputValue(), '');
  assert.equal(await page.locator('#filter-to').inputValue(), '1699');
  assert.equal(new URL(page.url()).searchParams.get('language'), 'Japanese');
  assert.equal(new URL(page.url()).searchParams.get('to'), '1699');
  await page.getByRole('button', { name: 'Clear all', exact: true }).click();
  const search = page.getByLabel('Search the poetry library');
  await search.fill('Leopardi');
  const leopardi = { query: 'Leopardi' };
  assert.equal(await before.isDisabled(), yearRangeCounts(poems, leopardi)[0].count === 0);
  const nineteenthCount = yearRangeCounts(poems, leopardi)[2].count;
  assert.equal(await nineteenth.locator('small').textContent(), countLabel(nineteenthCount));
  await nineteenth.click();
  await page.getByText(`${nineteenthCount} ${nineteenthCount === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
  assert.equal(await search.inputValue(), 'Leopardi');
  assert.equal(await page.locator('#filter-from').inputValue(), '1800');
  assert.equal(await page.locator('#filter-to').inputValue(), '1899');
  assert.equal(new URL(page.url()).searchParams.get('q'), 'Leopardi');
  assert.equal(new URL(page.url()).searchParams.get('from'), '1800');
  assert.equal(new URL(page.url()).searchParams.get('to'), '1899');
  await page.goBack();
  await page.getByText(totalText).waitFor();
  assert.equal(await search.inputValue(), '');
  assert.equal(new URL(page.url()).searchParams.has('from'), false);
  await context.close();
});

test('recorded-year links reopen the filters on mobile after reload and browser history', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const url = `${base}?language=Japanese#year-ranges`;
  const verify = async () => {
    const ranges = page.locator('#year-ranges');
    await ranges.waitFor({ state: 'visible' });
    assert.equal(await page.locator('#filter-drawer').getAttribute('open'), '');
    assert.equal(await page.locator('#advanced-filters').getAttribute('open'), '');
    assert.equal(await page.locator('#filter-language').inputValue(), 'Japanese');
    assert.equal(await ranges.locator('[data-year-range="0"] small').textContent(), '1 poem');
    assert.equal(await ranges.locator('[data-year-range="2"]').isDisabled(), true);
    assert.ok(await ranges.evaluate(element => {
      const box = element.getBoundingClientRect();
      return box.top >= 0 && box.top < innerHeight;
    }), 'year controls are scrolled into view');
  };
  await page.goto(url);
  await verify();
  await page.reload();
  await verify();
  await page.goto(`${base}?language=Japanese#explore`);
  await page.goBack();
  await verify();
  await context.close();
});

test('all recorded-year shortcuts honor synthetic boundary years and unknown dates', async () => {
  const years = [-44, 0, 1699, 1700, 1799, 1800, 1899, 1900, 1999, 2000, 2026, null];
  const sample = years.map((year, index) => ({ ...poems[0], id: `year-sample-${index}`, title: `Year sample ${index}`, displayTitle: `Year sample ${index}`, year, yearLabel: year === null ? 'Exact year unknown' : `Recorded ${year}` }));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route('**/ai-poems/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: renderHome(sample, '/ai-poems/') }));
  await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json; charset=utf-8', body: JSON.stringify(sample) }));
  await page.goto(base);
  await page.getByText('12 poems found', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Browse by recorded year' }).click();
  const ranges = page.locator('#year-ranges');
  assert.match(await ranges.textContent(), /11 poems have a recorded year; 1 without one is excluded from year filters/);
  assert.equal(await ranges.locator('[data-year-range]').count(), recordedYearRanges.length);
  for (const [index, range] of recordedYearRanges.entries()) {
    const expected = filterPoems(sample, { from: range.from, to: range.to }).map(poem => poem.id).sort();
    const button = ranges.locator(`[data-year-range="${index}"]`);
    assert.equal(await button.locator('small').textContent(), `${expected.length} poems`);
    await button.click();
    await page.waitForFunction(ids => [...document.querySelectorAll('#results .poem-card-link')].map(link => new URL(link.href).pathname.split('/').filter(Boolean).at(-1)).sort().join(',') === ids.join(','), expected);
    assert.equal(await page.locator('#filter-from').inputValue(), range.from);
    assert.equal(await page.locator('#filter-to').inputValue(), range.to);
    assert.equal(new URL(page.url()).searchParams.get('from') || '', range.from);
    assert.equal(new URL(page.url()).searchParams.get('to') || '', range.to);
  }
  await context.close();
});

test('a catalogue without recorded years has no empty shortcut entry', async () => {
  const sample = [{ ...poems[0], year: null }];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.route('**/ai-poems/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: renderHome(sample, '/ai-poems/') }));
  await page.route('**/data/catalog.json', route => route.fulfill({ contentType: 'application/json; charset=utf-8', body: JSON.stringify(sample) }));
  await page.goto(base);
  await page.getByText('1 poem found', { exact: true }).waitFor();
  assert.equal(await page.locator('.year-range-entry').count(), 0);
  assert.equal(await page.locator('#year-ranges').count(), 0);
  await page.locator('#filter-summary').click();
  await page.locator('#advanced-filters summary').click();
  assert.equal(await page.getByText(/No poems currently have a recorded year/).isVisible(), true);
  await page.getByLabel('From year').fill('0');
  await page.getByText('0 poems found', { exact: true }).waitFor();
  await context.close();
});

test('recorded-year entry does not become a dead control without JavaScript or catalogue access', async () => {
  for (const mode of ['no JavaScript', 'catalogue failure', 'module failure']) {
    const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: mode !== 'no JavaScript', reducedMotion: 'reduce' });
    const page = await context.newPage();
    if (mode === 'catalogue failure') await page.route('**/data/catalog.json', route => route.abort());
    if (mode === 'module failure') await page.route('**/app.mjs', route => route.abort());
    await page.goto(base);
    if (mode === 'catalogue failure') await page.getByText(/The library could not load/).waitFor();
    const seed = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } });
    await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
    assert.equal(await page.locator('.year-range-entry').isVisible(), false, mode);
    assert.equal(await page.locator('[data-year-range]').first().isDisabled(), true, mode);
    await page.locator('#complete-index summary').click();
    assert.equal(await page.locator('#complete-index').getAttribute('open'), '', mode);
    assert.equal(await page.locator('#complete-index').getByRole('link', { name: /The Old Pond — Matsuo Bashō/ }).count(), 1, mode);
    assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed, mode);
    await context.close();
  }
});

test('discovery cards show matching poets and counts and lead to the same filters', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const paths = [
    ['Chinese poetry', { language: 'Chinese' }, ['li-bai', 'du-fu']],
    ['Spanish poetry', { language: 'Spanish' }, ['jose-marti', 'andres-bello']],
    ['American poetry', { country: 'United States' }, ['emily-dickinson', 'claude-mckay']],
    ['The sonnet', { form: 'Sonnet' }, ['william-shakespeare', 'florbela-espanca']],
  ];
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const grid = page.locator('.collection-grid');
  assert.equal(await grid.locator('.collection-card').count(), paths.length);
  assert.match(await page.locator('#collections .section-heading').textContent(), /associated place.*more than one path/);
  for (const [label, filters, ids] of paths) {
    const matches = filterPoems(poems, filters);
    const card = grid.getByRole('link', { name: new RegExp(label) });
    assert.equal(await card.locator('em').textContent(), `${matches.length.toLocaleString('en-US')} poems`);
    assert.equal(await card.locator('.collection-examples').textContent(), `Featuring ${ids.map(id => matches.find(poem => poem.authorId === id).author).join(' · ')}`);
    assert.equal(await card.getAttribute('href'), `/ai-poems/?${new URLSearchParams(filters)}#explore`);
  }
  for (const width of [320, 390, 440, 441, 700, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px`);
    for (const card of await grid.locator('.collection-card').all()) {
      const box = await card.boundingBox();
      const copy = await card.locator('.collection-copy').boundingBox();
      assert.ok(box && copy && box.width >= 44 && box.height >= 44, `touch target at ${width}px`);
      assert.ok(copy.x >= box.x && copy.x + copy.width <= box.x + box.width + 1 && copy.y >= box.y && copy.y + copy.height <= box.y + box.height + 1, `card content fits at ${width}px`);
      assert.equal(await card.locator('.collection-example-secondary').isVisible(), width > 440, `secondary example at ${width}px`);
    }
  }
  await page.setViewportSize({ width: 320, height: 844 });
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Reading theme').selectOption(theme);
    const accessibility = await new AxeBuilder({ page }).include('.collection-grid').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], theme);
  }
  await page.locator('#collections .text-link').focus();
  await page.keyboard.press('Tab');
  assert.equal(await grid.locator('.collection-card').first().evaluate(element => document.activeElement === element), true);
  await page.keyboard.press('Enter');
  await page.getByText(`${filterPoems(poems, paths[0][1]).length} poems found`, { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('language'), 'Chinese');
  for (const [label, filters] of paths.slice(1)) {
    await page.goto(base);
    await page.getByText(totalText).waitFor();
    await grid.getByRole('link', { name: new RegExp(label) }).click();
    const count = filterPoems(poems, filters).length;
    await page.getByText(`${count} ${count === 1 ? 'poem' : 'poems'} found`, { exact: true }).waitFor();
    const [name, value] = Object.entries(filters)[0];
    assert.equal(new URL(page.url()).searchParams.get(name), value);
    assert.equal(await page.locator(`#filter-${name}`).inputValue(), value);
  }
  await context.close();
});

test('discovery falls back to the static index when JavaScript or the catalogue is unavailable', async () => {
  for (const mode of ['no JavaScript', 'catalogue failure', 'module failure']) {
    const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: mode !== 'no JavaScript', reducedMotion: 'reduce' });
    const page = await context.newPage();
    if (mode === 'catalogue failure') await page.route('**/data/catalog.json', route => route.abort());
    if (mode === 'module failure') await page.route('**/app.mjs', route => route.abort());
    await page.goto(base);
    if (mode === 'catalogue failure') await page.getByText(/The library could not load/).waitFor();
    const seed = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } });
    await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
    assert.equal(await page.locator('.collection-grid').isVisible(), false, mode);
    assert.equal(await page.locator('.featured-reading').isVisible(), true, mode);
    await page.locator('#complete-index summary').click();
    assert.equal(await page.locator('#complete-index').getAttribute('open'), '', mode);
    assert.equal(await page.locator('#complete-index').getByRole('link', { name: /The Old Pond — Matsuo Bashō/ }).count(), 1, mode);
    assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed, mode);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), mode);
    await context.close();
  }
});

test('featured reading is sourced, responsive, accessible and keyboard navigable', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const poem = poems.find(item => item.id === 'old-pond-basho');
  const translation = poem.translations.find(item => item.translator === 'Lafcadio Hearn, 1898');
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const feature = page.locator('.featured-reading');
  const link = feature.getByRole('link', { name: 'Read poem & sources' });
  assert.equal(await feature.getByRole('heading', { name: 'The Old Pond' }).count(), 1);
  assert.equal(await feature.locator('.featured-reading-byline').textContent(), 'Matsuo Bashō · Japanese');
  assert.equal(await feature.locator('.featured-reading-original[lang="ja"][dir="ltr"]').textContent(), '古池や蛙とびこむ水の音');
  assert.equal(await feature.locator('.featured-reading-translation[lang="en"][dir="ltr"]').textContent(), 'Old pond—frogs jumping in—sound of water.');
  assert.match(await feature.locator('.featured-reading-footer p').textContent(), /Wikisource · Bashō Haiku Collection \(1903\).*Lafcadio Hearn, 1898/);
  assert.equal(await link.getAttribute('href'), `/ai-poems/poems/${poem.id}/`);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px`);
    const box = await link.boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44, `touch target at ${width}px`);
    assert.ok(await feature.evaluate(element => element.scrollWidth <= element.clientWidth + 1), `feature fits at ${width}px`);
  }
  await page.setViewportSize({ width: 320, height: 844 });
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Reading theme').selectOption(theme);
    assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
    const accessibility = await new AxeBuilder({ page }).include('.featured-reading').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], theme);
  }
  await page.locator('.collection-card').last().focus();
  await page.keyboard.press('Tab');
  assert.equal(await link.evaluate(element => document.activeElement === element), true);
  await page.keyboard.press('Enter');
  await page.waitForURL(`**/poems/${poem.id}/`);
  assert.equal(new URL(page.url()).pathname, `/ai-poems/poems/${poem.id}/`);
  assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text);
  assert.equal(await page.locator('.source-note a').getAttribute('href'), poem.source);
  assert.equal(await page.locator('#translations .verse').textContent(), translation.text);
  assert.equal(await page.locator('#translations a').getAttribute('href'), translation.source);
  await context.close();
});

test('featured reading and its sources remain available with no JavaScript, a failed catalogue or a failed module', async () => {
  const poem = poems.find(item => item.id === 'old-pond-basho');
  const translation = poem.translations.find(item => item.translator === 'Lafcadio Hearn, 1898');
  for (const mode of ['no JavaScript', 'catalogue failure', 'module failure']) {
    const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: mode !== 'no JavaScript', reducedMotion: 'reduce' });
    const page = await context.newPage();
    if (mode === 'catalogue failure') await page.route('**/data/catalog.json', route => route.abort());
    if (mode === 'module failure') await page.route('**/app.mjs', route => route.abort());
    await page.goto(base);
    if (mode === 'catalogue failure') await page.getByText(/The library could not load/).waitFor();
    const seed = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } });
    await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
    const feature = page.locator('.featured-reading');
    assert.equal(await feature.locator('.featured-reading-original').textContent(), poem.text, mode);
    assert.equal(await feature.locator('.featured-reading-translation').textContent(), translation.text, mode);
    assert.match(await feature.textContent(), /Lafcadio Hearn, 1898/, mode);
    assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed, mode);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), mode);
    const link = feature.getByRole('link', { name: 'Read poem & sources' });
    await link.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(`**/poems/${poem.id}/`);
    assert.equal(new URL(page.url()).pathname, `/ai-poems/poems/${poem.id}/`, mode);
    assert.equal(await page.locator('#original-panel .verse').textContent(), poem.text, mode);
    assert.equal(await page.locator('.source-note a').getAttribute('href'), poem.source, mode);
    assert.equal(await page.locator('#translations .verse').textContent(), translation.text, mode);
    assert.equal(await page.locator('#translations a').getAttribute('href'), translation.source, mode);
    if (mode !== 'catalogue failure') assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed, mode);
    await context.close();
  }
});

test('the sourced sonnet path exposes both works and evidence accessibly', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const first = poems.find(poem => poem.id === 'shakespeare-sonnet-18');
  const next = poems.find(poem => poem.id === 'shakespeare-sonnet-19');
  const card = page.locator('.sequence-path');
  const start = card.getByRole('link', { name: 'Read Sonnet 18' });
  const target = card.getByRole('link', { name: 'Read Sonnet 19' });
  const source = card.getByRole('link', { name: 'View sequence source' });
  assert.equal(await card.getByRole('heading', { name: 'Two sonnets by William Shakespeare' }).count(), 1);
  assert.equal(await card.locator('.sequence-note').textContent(), first.connections[0].note);
  assert.match(await card.textContent(), /sequence link, not a claim of influence/);
  assert.equal(await start.getAttribute('href'), `/ai-poems/poems/${first.id}/`);
  assert.equal(await target.getAttribute('href'), `/ai-poems/poems/${next.id}/`);
  assert.equal(await source.getAttribute('href'), first.connections[0].source);
  assert.equal(await source.getAttribute('rel'), 'noopener noreferrer');
  for (const width of [320, 390, 700, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px`);
    for (const link of [start, target, source]) {
      const box = await link.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, `sequence target at ${width}px`);
    }
    assert.ok(await card.evaluate(element => element.scrollWidth <= element.clientWidth + 1), `sequence fits at ${width}px`);
  }
  await page.setViewportSize({ width: 320, height: 844 });
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Reading theme').selectOption(theme);
    await page.getByRole('status').getByText('Theme saved.').waitFor();
    const accessibility = await new AxeBuilder({ page }).include('.sequence-path').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], theme);
  }
  await start.focus();
  await page.keyboard.press('Tab');
  assert.equal(await target.evaluate(element => document.activeElement === element), true);
  await page.keyboard.press('Tab');
  assert.equal(await source.evaluate(element => document.activeElement === element), true);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await page.waitForURL(`**/poems/${next.id}/`);
  assert.equal(await page.locator('#original-panel .verse').textContent(), next.text);
  await context.close();
});

test('the sourced sonnet path works without JavaScript or catalogue access', async () => {
  for (const mode of ['no JavaScript', 'catalogue failure', 'module failure']) {
    const context = await browser.newContext({ viewport: { width: 320, height: 844 }, javaScriptEnabled: mode !== 'no JavaScript', reducedMotion: 'reduce' });
    const page = await context.newPage();
    if (mode === 'catalogue failure') await page.route('**/data/catalog.json', route => route.abort());
    if (mode === 'module failure') await page.route('**/app.mjs', route => route.abort());
    await page.goto(base);
    if (mode === 'catalogue failure') await page.getByText(/The library could not load/).waitFor();
    const seed = { saved: ['old-pond-basho'], recent: [], extra: { keep: true } };
    await page.evaluate(value => localStorage.setItem('verso-library-v1', JSON.stringify(value)), seed);
    const card = page.locator('.sequence-path');
    assert.equal(await card.isVisible(), true, mode);
    assert.equal(await card.getByRole('link', { name: 'View sequence source' }).getAttribute('href'), 'https://www.gutenberg.org/ebooks/1041', mode);
    await card.getByRole('link', { name: 'Read Sonnet 18' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/poems/shakespeare-sonnet-18/');
    assert.equal(await page.locator('#original-panel .verse').textContent(), poems.find(poem => poem.id === 'shakespeare-sonnet-18').text, mode);
    assert.equal(await page.locator('.connections-section').getByRole('link', { name: /Sonnet 19/ }).count(), 1, mode);
    const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('verso-library-v1')));
    assert.deepEqual(stored.saved, seed.saved, mode);
    assert.deepEqual(stored.extra, seed.extra, mode);
    if (mode !== 'catalogue failure') assert.deepEqual(stored, seed, mode);
    await context.close();
  }
});

test('editorial paths lead to short poems and the sourced edition sequence', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  let releaseCatalogue;
  const catalogueGate = new Promise(resolve => { releaseCatalogue = resolve; });
  await page.route('**/data/catalog.json', async route => { await catalogueGate; await route.continue(); });
  const requested = page.waitForRequest('**/data/catalog.json');
  const paths = page.getByRole('navigation', { name: 'Suggested reading paths' });
  const short = filterPoems(poems, { length: '1-4' }).length;
  const shortCount = paths.getByText(`${short.toLocaleString('en-US')} poems · lines in the original`);
  try {
    await page.goto(base, { waitUntil: 'commit' });
    await requested;
    assert.equal(await shortCount.isVisible(), false);
  } finally { releaseCatalogue(); }
  await shortCount.waitFor({ state: 'visible' });
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  const shortLink = paths.getByRole('link', { name: /Poems in 1–4 lines/ });
  await shortLink.focus();
  await page.keyboard.press('Enter');
  await page.getByText(`${short} poems found`).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('length'), '1-4');
  assert.equal(await page.locator('#advanced-filters').getAttribute('open'), '');
  await page.goto(base);
  await paths.getByRole('link', { name: /Three Leopardi idylls/ }).click();
  assert.equal(await page.locator('body').getAttribute('data-poem-id'), 'linfinito-leopardi');
  const connections = page.locator('.connections-section');
  await connections.getByText(/edition sequence, not a claim of influence/).waitFor();
  await connections.getByRole('link', { name: /La sera del giorno festivo/ }).click();
  assert.equal(await page.locator('body').getAttribute('data-poem-id'), 'leopardi-sera-giorno-festivo');
  await connections.getByRole('link', { name: /La ricordanza/ }).click();
  assert.equal(await page.locator('body').getAttribute('data-poem-id'), 'leopardi-ricordanza');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();
});

test('the edition path remains readable without JavaScript', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(base);
  assert.equal(await page.getByText(/Short-poem filtering needs JavaScript/).isVisible(), true);
  await page.getByRole('link', { name: /Three Leopardi idylls/ }).click();
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  assert.equal(await page.locator('.connections-section').getByRole('link', { name: /La sera del giorno festivo/ }).count(), 1);
  await context.close();
});

test('the real catalogue total is visible near the entry point without JavaScript', async () => {
  const context = await browser.newContext({ javaScriptEnabled: false, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const total = `${poems.length.toLocaleString('en-US')} poems`;
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(base);
    const count = page.locator('.hero-copy strong');
    assert.equal(await count.textContent(), total);
    const box = await count.boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= 844, `hero total in viewport at ${width}px`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.match(await page.locator('#countries .country-note').textContent(), /Some works appear under more than one place/);
  }
  await context.close();
});

test('RSS is discoverable and parses as a feed of real, dated poem updates', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base);
  const alternate = page.locator('head link[rel="alternate"][type="application/rss+xml"]');
  assert.equal(await alternate.getAttribute('href'), '/ai-poems/feed.xml');
  assert.equal(await page.getByRole('link', { name: 'RSS updates ↗' }).getAttribute('href'), '/ai-poems/feed.xml');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const response = await page.request.get(`${base}feed.xml`);
  assert.equal(response.status(), 200);
  const parsed = await page.evaluate(text => {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const items = [...doc.querySelectorAll('channel > item')].map(item => ({
      title: item.querySelector('title')?.textContent,
      link: item.querySelector('link')?.textContent,
      guid: item.querySelector('guid')?.textContent,
      isPermaLink: item.querySelector('guid')?.getAttribute('isPermaLink'),
      date: item.querySelector('pubDate')?.textContent,
      description: item.querySelector('description')?.textContent,
    }));
    const self = doc.getElementsByTagNameNS('http://www.w3.org/2005/Atom', 'link')[0];
    return { errors: doc.getElementsByTagName('parsererror').length, version: doc.documentElement.getAttribute('version'), self: self?.getAttribute('href'), items };
  }, await response.text());
  assert.equal(parsed.errors, 0);
  assert.equal(parsed.version, '2.0');
  assert.equal(parsed.self, 'https://dmoliveira.github.io/ai-poems/feed.xml');
  assert.equal(parsed.items.length, feedUpdates.length);
  assert.equal(new Set(parsed.items.map(item => item.guid)).size, parsed.items.length);
  assert.deepEqual(parsed.items.map(item => Date.parse(item.date)), parsed.items.map(item => Date.parse(item.date)).toSorted((a, b) => b - a));
  for (const item of parsed.items) {
    const update = feedUpdates.find(entry => item.guid === `verso:${entry.id}`);
    assert.ok(update);
    assert.equal(item.title, update.title);
    assert.equal(item.description, update.description);
    assert.equal(item.isPermaLink, 'false');
    assert.equal(item.date, new Date(update.publishedAt).toUTCString());
    const path = new URL(item.link).pathname;
    assert.match(path, /^\/ai-poems\/poems\/[a-z0-9-]+\/$/);
    assert.equal(path, `/ai-poems/poems/${update.poemId}/`);
    assert.equal((await page.request.get(`${base}${path.slice('/ai-poems/'.length)}`)).status(), 200);
  }
  await page.goto(`${base}poems/leopardi-ricordanza/`);
  assert.equal(await alternate.getAttribute('href'), '/ai-poems/feed.xml');
  await context.close();
});

test('blocked browser storage does not falsely claim a durable save', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage blocked'); } }));
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  const warning = page.locator('main > .storage-warning');
  await warning.getByText(/This page will not overwrite it/).waitFor();
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText(/Added to the shelf on this page only/).waitFor();
  await page.getByLabel('Preferred reading language', { exact: true }).selectOption('Portuguese');
  await page.getByRole('status').getByText(/Language preference changed on this page/).waitFor();
  await page.locator('.typeface-control summary').click();
  await page.getByLabel('Poem typeface').selectOption('clear');
  await page.getByRole('status').getByText(/Typeface changed on this page/).waitFor();
  await page.getByLabel('Translation language').selectOption({ label: 'Arabic' });
  await page.getByRole('status').getByText(/Translation choice changed on this page/).waitFor();
  await page.getByLabel('Translation language').selectOption('8');
  await page.getByRole('status').getByText(/Translation choice changed on this page.*lost when you leave or reload/).waitFor();
  assert.equal(await page.locator('#translation-panel h2').textContent(), 'On a Quiet Night');
  await page.getByRole('button', { name: 'A+ Increase poem text size' }).click();
  await page.getByRole('status').getByText(/Text size changed on this page/).waitFor();
  await page.getByRole('button', { name: 'Focus mode' }).click();
  assert.equal(await page.getByRole('button', { name: 'Exit focus mode' }).isVisible(), true);
  await page.clock.fastForward(5000);
  assert.equal(await warning.isVisible(), true);
  for (const theme of ['light', 'sepia', 'dark']) {
    await page.getByLabel('Focus theme').selectOption(theme);
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], `blocked storage / ${theme}`);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.goto(`${base}#shelf`);
  await page.getByText(totalText).waitFor();
  assert.equal(await page.locator('#shelf .shelf-storage-warning').isVisible(), true);
  assert.equal(await page.locator('#shelf-items').getByText(/saved poems will appear here/).count(), 0);
  assert.equal(await page.locator('#recent-items').getByText(/could not be read/).count(), 1);
  await page.locator('#results [data-save]').first().click();
  assert.equal(await page.locator('#shelf-items a').count(), 1);
  await page.getByText('Clear saved poems', { exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Yes, clear saved poems' }).click();
  assert.equal(await page.locator('#shelf-items a').count(), 0);
  assert.equal(await page.getByText('Clear saved poems', { exact: true }).evaluate(element => element === document.activeElement), true);
  await page.getByText('Clear history', { exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear history' }).click();
  await page.getByRole('status').getByText(/Reading history cleared on this page only/).waitFor();
  await page.reload();
  await page.getByText(totalText).waitFor();
  assert.equal(await page.locator('#shelf-items a').count(), 0);
  assert.equal(await page.locator('#shelf .shelf-storage-warning').isVisible(), true);
  await page.route('**/data/catalog.json', route => route.abort());
  await page.reload();
  await page.getByText(/The library could not load/).waitFor();
  assert.equal(await page.locator('#shelf .shelf-storage-warning').isVisible(), true);
  assert.equal(await page.locator('#shelf-items').getByText(/saved poems will appear here/).count(), 0);
  await context.close();
});

test('a transient initial storage read failure cannot overwrite data after storage recovers', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const stored = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: ['shakespeare-sonnet-18'], theme: 'sepia', extra: { keep: true } });
  await page.evaluate(value => localStorage.setItem('verso-library-v1', value), stored);
  await context.addInitScript(() => {
    const getItem = Storage.prototype.getItem;
    const setItem = Storage.prototype.setItem;
    window.versoWriteAttempts = 0;
    Storage.prototype.getItem = function (key) {
      if (this === localStorage && key === 'verso-library-v1' && !getItem.call(sessionStorage, 'verso-test-read-failed')) {
        setItem.call(sessionStorage, 'verso-test-read-failed', 'yes');
        throw new Error('Transient read failure');
      }
      return getItem.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === 'verso-library-v1') window.versoWriteAttempts++;
      return setItem.call(this, key, value);
    };
  });
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.getByRole('status').getByText(/Saved data could not be read/).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), stored);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByLabel('Reading theme').selectOption('dark');
  assert.equal(await page.evaluate(() => window.versoWriteAttempts), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), stored);
  await page.goto(`${base}#shelf`);
  await page.getByText(totalText).waitFor();
  assert.equal(await page.locator('#shelf-items').getByText('Sonnet 18').count(), 1);
  assert.equal(await page.locator('#shelf-items a').count(), 1);
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'sepia');
  assert.equal(await page.locator('main > .storage-warning').isVisible(), false);
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), stored);
  await context.close();
});

test('malformed saved state is preserved byte for byte, including when clearing temporary lists', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await context.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    window.versoWriteAttempts = 0;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === 'verso-library-v1') window.versoWriteAttempts++;
      return setItem.call(this, key, value);
    };
  });
  const invalid = ['', '{', 'null', '[]', '1', '"text"', '{"saved":null}', '{"saved":{}}', '{"saved":["shakespeare-sonnet-18",4]}', '{"recent":null}', '{"recent":["old-pond-basho",false]}', '{"font":{"valueOf":1,"toString":2}}', '{"theme":"unknown"}', '{"focus":"true"}', '{"preferredLanguage":null}', '{"typeface":[]}', '{"_versoRevision":"1"}'];
  for (const raw of invalid) {
    await page.evaluate(value => localStorage.setItem('verso-library-v1', value), raw);
    await page.goto(`${base}poems/old-pond-basho/`);
    await page.getByRole('status').getByText(/Saved data could not be read/).waitFor();
    await page.getByRole('button', { name: /Save poem/ }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), raw, `preserve ${raw}`);
    assert.equal(await page.evaluate(() => window.versoWriteAttempts), 0, `no writes for ${raw}`);
  }
  const raw = invalid.at(-1);
  await page.goto(`${base}#shelf`);
  await page.getByText(totalText).waitFor();
  await page.getByText('Clear saved poems', { exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear saved poems' }).click();
  await page.getByText('Clear history', { exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear history' }).click();
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), raw);
  assert.equal(await page.evaluate(() => window.versoWriteAttempts), 0);
  await context.close();
});

test('a failed storage write is not retried from stale state even when storage recovers', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const stored = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], theme: 'sepia', extra: { keep: true } });
  await page.evaluate(value => localStorage.setItem('verso-library-v1', value), stored);
  await context.addInitScript(() => {
    const getItem = Storage.prototype.getItem;
    const setItem = Storage.prototype.setItem;
    window.versoWriteAttempts = 0;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === 'verso-library-v1') {
        window.versoWriteAttempts++;
        if (!getItem.call(sessionStorage, 'verso-test-write-failed')) {
          setItem.call(sessionStorage, 'verso-test-write-failed', 'yes');
          throw new Error('Transient write failure');
        }
      }
      return setItem.call(this, key, value);
    };
  });
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  await page.getByRole('status').getByText(/Browser storage could not be updated/).waitFor();
  assert.equal(await page.getByRole('button', { name: /Saved to your shelf/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: /Saved to your shelf/ }).click();
  await page.getByLabel('Reading theme').selectOption('dark');
  assert.equal(await page.locator('main > .storage-warning').isVisible(), true);
  assert.equal(await page.evaluate(() => window.versoWriteAttempts), 1);
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), stored);
  await page.reload();
  await page.getByRole('button', { name: /Saved to your shelf/ }).waitFor();
  assert.equal(await page.locator('main > .storage-warning').isVisible(), false);
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'sepia');
  const recovered = await page.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')));
  assert.deepEqual(recovered.saved, ['shakespeare-sonnet-18']);
  assert.deepEqual(recovered.recent, ['shakespeare-sonnet-18']);
  assert.deepEqual(recovered.extra, { keep: true });
  await context.close();
});

test('legacy saved state without newer fields remains usable and preserves unknown fields', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['shakespeare-sonnet-18'], language: 'Arabic', extra: { keep: true } })));
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  await page.getByRole('button', { name: 'Focus mode' }).waitFor();
  assert.equal(await page.locator('main > .storage-warning').isVisible(), false);
  assert.equal(await page.getByLabel('Preferred reading language', { exact: true }).inputValue(), '');
  assert.equal(await page.getByLabel('Translation language').inputValue(), '6');
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')));
  assert.deepEqual(state.saved, ['shakespeare-sonnet-18']);
  assert.deepEqual(state.recent, ['quiet-night-thought-li-bai']);
  assert.deepEqual(state.extra, { keep: true });
  await context.close();
});

// waitForFunction treats a Promise as truthy before it resolves, so it cannot
// poll an async predicate. Poll in Node, outside any frozen browser clock.
async function waitForAsyncCondition(page, predicate, arg, { timeout = 30000 } = {}) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out waiting for an asynchronous browser condition')), timeout);
  });
  try {
    for (;;) {
      const result = await Promise.race([page.evaluate(predicate, arg), deadline]);
      if (result) return result;
      await Promise.race([delay(25), deadline]);
    }
  } finally { clearTimeout(timer); }
}

test('asynchronous browser-condition waits retry false results and time out', async () => {
  const context = await browser.newContext();
  await context.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await context.clock.pauseAt(new Date('2026-01-01T00:00:00Z'));
  const page = await context.newPage();
  try {
    await page.goto('about:blank');
    await page.evaluate(() => { window.conditionAttempts = 0; });
    const result = await waitForAsyncCondition(page, async () => ++window.conditionAttempts >= 3 && { ready: true });
    assert.deepEqual(result, { ready: true });
    assert.equal(await page.evaluate(() => window.conditionAttempts), 3);
    await assert.rejects(waitForAsyncCondition(page, async () => false, undefined, { timeout: 150 }), /Timed out waiting for an asynchronous browser condition/);
    await assert.rejects(waitForAsyncCondition(page, () => new Promise(() => {}), undefined, { timeout: 150 }), /Timed out waiting for an asynchronous browser condition/);
  } finally { await context.close(); }
});

async function installReadingStateClock(context) {
  // Playwright's clock is shared by every page in a context. Install it once,
  // before application code creates any native timers.
  await context.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
}

async function pauseReadingStateClock(context) {
  const page = context.pages().find(item => item.url().startsWith(base));
  await waitForAsyncCondition(page, async () => {
    const locks = await navigator.locks.query();
    return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
  });
  const paused = new Date('2026-01-01T01:00:00Z');
  await context.clock.pauseAt(paused);
  const pages = context.pages().filter(item => item.url().startsWith(base));
  assert.deepEqual(await Promise.all(pages.map(item => item.evaluate(() => Date.now()))), pages.map(() => paused.getTime()));
}

async function holdReadingStateLock(page) {
  await page.evaluate(() => {
    window.testLockHeld = false;
    window.testLockRequest = navigator.locks.request('verso-library-v1', async () => {
      await new Promise(resolve => { window.releaseTestLock = resolve; window.testLockHeld = true; });
    });
  });
  await page.waitForFunction(() => window.testLockHeld);
}

async function pendingReadingStateLocks(page, count) {
  // A visible saving message precedes the asynchronous lock-manager enqueue.
  try {
    return await waitForAsyncCondition(page, async expected => {
      const snapshot = await navigator.locks.query();
      const pending = snapshot.pending.filter(lock => lock.name === 'verso-library-v1');
      return snapshot.held.some(lock => lock.name === 'verso-library-v1') && pending.length === expected && pending;
    }, count);
  } catch (error) {
    throw new Error(`Expected ${count} pending shelf locks: ${JSON.stringify(await readingStateDiagnostics(page))}`, { cause: error });
  }
}

async function readingStateDiagnostics(holder) {
  const pages = await Promise.all(holder.context().pages().map(async page => {
    try {
      return await page.evaluate(() => ({
        path: location.pathname,
        documentMarker: window.__shelfTestMarker,
        navigationType: performance.getEntriesByType('navigation')[0]?.type,
        stored: localStorage.getItem('verso-library-v1'),
        notice: document.querySelector('.toast[role="status"]')?.textContent,
        readerSave: document.querySelector('.reader-save')?.outerHTML,
        warning: document.querySelector('main > .storage-warning')?.textContent,
        warningHidden: document.querySelector('main > .storage-warning')?.hidden,
        conflict: document.querySelector('.clear-conflict')?.textContent,
      }));
    } catch (error) { return { error: String(error) }; }
  }));
  let locks;
  try { locks = await holder.evaluate(() => navigator.locks.query()); }
  catch (error) { locks = { error: String(error) }; }
  return { pages, locks };
}

test('simultaneous saves in open tabs preserve both poems and synchronize their controls', async () => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await first.goto(`${base}poems/shakespeare-sonnet-18/`);
  await second.goto(`${base}poems/old-pond-basho/`);
  await second.waitForFunction(() => JSON.parse(localStorage.getItem('verso-library-v1') || '{}').recent?.includes('old-pond-basho'));
  await Promise.all([
    first.getByRole('button', { name: /Save poem/ }).click(),
    second.getByRole('button', { name: /Save poem/ }).click(),
  ]);
  await first.waitForFunction(() => {
    const saved = JSON.parse(localStorage.getItem('verso-library-v1') || '{}').saved || [];
    return saved.includes('shakespeare-sonnet-18') && saved.includes('old-pond-basho');
  });
  await first.goto(`${base}#shelf`);
  await first.getByText(totalText).waitFor();
  assert.equal(await first.locator('#shelf-items a').count(), 2);
  await second.getByRole('button', { name: /Saved to your shelf/ }).click();
  await second.getByRole('status').getByText('Removed from your shelf.').waitFor();
  await first.locator('#shelf-items').getByText('Sonnet 18').waitFor();
  await first.waitForFunction(() => document.querySelectorAll('#shelf-items a').length === 1);
  assert.deepEqual(await first.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).saved), ['shakespeare-sonnet-18']);
  const shelfLink = first.locator('#shelf-items a').first();
  await shelfLink.focus();
  await second.goto(`${base}poems/quiet-night-thought-li-bai/`);
  await first.locator('#recent-items').getByText('Quiet Night Thought').waitFor();
  assert.equal(await shelfLink.evaluate(element => element === document.activeElement), true);
  await context.close();
});

test('queued writes cancel a stale shelf clear rather than discard a concurrent addition', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const home = await context.newPage();
  await home.goto(base);
  await home.getByText(totalText).waitFor();
  await home.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } })));
  await home.reload();
  await home.locator('#shelf-items').getByText('Sonnet 18').waitFor();
  const reader = await context.newPage();
  await reader.goto(`${base}poems/old-pond-basho/`);
  await reader.waitForFunction(() => JSON.parse(localStorage.getItem('verso-library-v1')).recent.includes('old-pond-basho'));
  await reader.evaluate(() => { window.__shelfTestMarker = 'original reader document'; });
  const holder = await context.newPage();
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await reader.getByRole('button', { name: /Save poem/ }).click();
    await reader.getByRole('status').getByText('Saving changes…').waitFor();
    const [saveRequest] = await pendingReadingStateLocks(holder, 1);
    assert.equal(await reader.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), true);
    const dialogPromise = reader.waitForEvent('dialog');
    const navigation = reader.getByRole('link', { name: 'Back to the library' }).click({ noWaitAfter: true });
    const dialog = await dialogPromise;
    assert.equal(dialog.type(), 'beforeunload');
    await dialog.dismiss();
    await navigation;
    assert.match(reader.url(), /old-pond-basho/);
    assert.equal(await reader.evaluate(() => window.__shelfTestMarker), 'original reader document');
    assert.equal((await pendingReadingStateLocks(holder, 1))[0].clientId, saveRequest.clientId);
    await home.getByText('Clear saved poems', { exact: true }).click();
    await home.getByRole('button', { name: 'Yes, clear saved poems' }).click();
    await home.getByRole('status').getByText('Saving changes…').waitFor();
    const queued = await pendingReadingStateLocks(holder, 2);
    assert.equal(queued[0].clientId, saveRequest.clientId);
    assert.notEqual(queued[1].clientId, saveRequest.clientId);
    await context.clock.fastForward(3999);
    const stillQueued = await pendingReadingStateLocks(holder, 2);
    assert.equal(stillQueued[0].clientId, saveRequest.clientId);
    const beforeRelease = await readingStateDiagnostics(holder);
    const readerBeforeRelease = beforeRelease.pages.find(page => page.path === '/ai-poems/poems/old-pond-basho/');
    assert.deepEqual(JSON.parse(readerBeforeRelease.stored).saved, ['shakespeare-sonnet-18']);
    assert.equal(readerBeforeRelease.notice, 'Saving changes…');
    assert.equal(readerBeforeRelease.warningHidden, true);
    await holder.evaluate(() => window.releaseTestLock());
    try {
      await reader.getByRole('status').getByText('Saved to your shelf.').waitFor();
      await home.locator('.clear-conflict').getByText(/Review your shelf and confirm again/).waitFor();
    } catch (error) {
      throw new Error(`Missing saved state or shelf conflict: ${JSON.stringify({ beforeRelease, afterRelease: await readingStateDiagnostics(holder) })}`, { cause: error });
    }
    await home.waitForFunction(() => {
      const saved = JSON.parse(localStorage.getItem('verso-library-v1')).saved;
      return saved.length === 2 && saved.includes('old-pond-basho') && saved.includes('shakespeare-sonnet-18');
    });
    assert.deepEqual(await home.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).extra), { keep: true });
    assert.equal(await reader.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), false);
    await home.getByRole('button', { name: 'Yes, clear saved poems' }).click();
    await home.getByRole('status').getByText('Saved poems present at confirmation were cleared.').waitFor();
    assert.deepEqual(await home.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).saved), []);
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('a stale localStorage cache cannot make a queued shelf clear erase a newer save', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const home = await context.newPage();
  await home.goto(base);
  await home.getByText(totalText).waitFor();
  await home.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } })));
  await home.reload();
  await home.locator('#shelf-items').getByText('Sonnet 18').waitFor();
  const reader = await context.newPage();
  await reader.goto(`${base}poems/old-pond-basho/`);
  await home.locator('#recent-items').getByText('The Old Pond').waitFor();
  const holder = await context.newPage();
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await home.evaluate(() => {
      const get = Storage.prototype.getItem;
      window.staleShelfRaw = get.call(localStorage, 'verso-library-v1');
      window.staleShelfReads = 0;
      Storage.prototype.getItem = function (name) {
        if (this === localStorage && name === 'verso-library-v1' && window.returnStaleShelf) { window.staleShelfReads++; return window.staleShelfRaw; }
        return get.call(this, name);
      };
    });
    await reader.getByRole('button', { name: /Save poem/ }).click();
    const [saveRequest] = await pendingReadingStateLocks(holder, 1);
    await home.getByText('Clear saved poems', { exact: true }).click();
    await home.getByRole('button', { name: 'Yes, clear saved poems' }).click();
    assert.equal((await pendingReadingStateLocks(holder, 2))[0].clientId, saveRequest.clientId);
    await home.evaluate(() => { window.returnStaleShelf = true; });
    await holder.evaluate(() => window.releaseTestLock());
    await reader.getByRole('status').getByText('Saved to your shelf.').waitFor();
    await home.locator('.clear-conflict').getByText(/Review your shelf and confirm again/).waitFor();
    assert.ok(await home.evaluate(() => window.staleShelfReads > 0));
    await home.evaluate(() => { window.returnStaleShelf = false; });
    const stored = await home.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')));
    assert.deepEqual(stored.saved, ['shakespeare-sonnet-18', 'old-pond-basho']);
    assert.deepEqual(stored.extra, { keep: true });
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('a clear queued before a new save removes only the confirmed poems', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const home = await context.newPage();
  await home.goto(base);
  await home.getByText(totalText).waitFor();
  await home.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } })));
  await home.reload();
  await home.locator('#shelf-items').getByText('Sonnet 18').waitFor();
  const reader = await context.newPage();
  await reader.goto(`${base}poems/old-pond-basho/`);
  await home.locator('#recent-items').getByText('The Old Pond').waitFor();
  const holder = await context.newPage();
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await home.getByText('Clear saved poems', { exact: true }).click();
    await home.getByRole('button', { name: 'Yes, clear saved poems' }).click();
    await home.getByRole('status').getByText('Saving changes…').waitFor();
    const [clearRequest] = await pendingReadingStateLocks(holder, 1);
    await reader.getByRole('button', { name: /Save poem/ }).click();
    await reader.getByRole('status').getByText('Saving changes…').waitFor();
    const queued = await pendingReadingStateLocks(holder, 2);
    assert.equal(queued[0].clientId, clearRequest.clientId);
    assert.notEqual(queued[1].clientId, clearRequest.clientId);
    await holder.evaluate(() => window.releaseTestLock());
    await reader.getByRole('status').getByText('Saved to your shelf.').waitFor();
    const stored = await home.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')));
    assert.deepEqual(stored.saved, ['old-pond-basho']);
    assert.deepEqual(stored.extra, { keep: true });
    assert.equal(await home.locator('.clear-conflict').count(), 0);
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('a stale localStorage cache cannot resurrect poems when a save follows a clear', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const home = await context.newPage();
  await home.goto(base);
  await home.getByText(totalText).waitFor();
  await home.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } })));
  await home.reload();
  await home.locator('#shelf-items').getByText('Sonnet 18').waitFor();
  const reader = await context.newPage();
  await reader.goto(`${base}poems/old-pond-basho/`);
  await home.locator('#recent-items').getByText('The Old Pond').waitFor();
  const holder = await context.newPage();
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await reader.evaluate(() => {
      const get = Storage.prototype.getItem;
      const set = Storage.prototype.setItem;
      window.staleShelfRaw = get.call(localStorage, 'verso-library-v1');
      window.staleShelfReads = 0;
      Storage.prototype.getItem = function (name) {
        if (this === localStorage && name === 'verso-library-v1' && window.returnStaleShelf) { window.staleShelfReads++; return window.staleShelfRaw; }
        return get.call(this, name);
      };
      Storage.prototype.setItem = function (name, value) {
        if (this === localStorage && name === 'verso-library-v1') window.returnStaleShelf = false;
        return set.call(this, name, value);
      };
    });
    await home.getByText('Clear saved poems', { exact: true }).click();
    await home.getByRole('button', { name: 'Yes, clear saved poems' }).click();
    const [clearRequest] = await pendingReadingStateLocks(holder, 1);
    await reader.getByRole('button', { name: /Save poem/ }).click();
    assert.equal((await pendingReadingStateLocks(holder, 2))[0].clientId, clearRequest.clientId);
    await reader.evaluate(() => { window.returnStaleShelf = true; });
    await holder.evaluate(() => window.releaseTestLock());
    await reader.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.ok(await reader.evaluate(() => window.staleShelfReads > 0));
    await reader.evaluate(() => { window.returnStaleShelf = false; });
    const stored = await home.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')));
    assert.deepEqual(stored.saved, ['old-pond-basho']);
    assert.deepEqual(stored.extra, { keep: true });
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('tabs merge preference changes with queued saves without overwriting unrelated state', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const first = await context.newPage();
  const second = await context.newPage();
  const holder = await context.newPage();
  await first.goto(`${base}poems/shakespeare-sonnet-18/`);
  await second.goto(`${base}poems/old-pond-basho/`);
  await second.waitForFunction(() => JSON.parse(localStorage.getItem('verso-library-v1') || '{}').recent?.includes('old-pond-basho'));
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await first.getByLabel('Reading theme').selectOption('sepia');
    await second.getByRole('button', { name: /Save poem/ }).click();
    await holder.evaluate(() => window.releaseTestLock());
    await second.getByRole('status').getByText('Saved to your shelf.').waitFor();
    await second.waitForFunction(() => document.documentElement.dataset.theme === 'sepia');
    const stored = await first.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')));
    assert.equal(stored.theme, 'sepia');
    assert.deepEqual(stored.saved, ['old-pond-basho']);
    assert.ok(stored.recent.includes('shakespeare-sonnet-18') && stored.recent.includes('old-pond-basho'));
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('clear confirmation cannot erase a concurrent remove and re-add of the same poem', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const reader = await context.newPage();
  await reader.goto(`${base}poems/shakespeare-sonnet-18/`);
  await reader.getByRole('button', { name: /Save poem/ }).click();
  await reader.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const home = await context.newPage();
  await home.goto(`${base}#shelf`);
  await home.locator('#shelf-items').getByText('Sonnet 18').waitFor();
  const holder = await context.newPage();
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await reader.getByRole('button', { name: /Saved to your shelf/ }).click();
    await reader.getByRole('button', { name: /Save poem/ }).click();
    await home.getByText('Clear saved poems', { exact: true }).click();
    await home.getByRole('button', { name: 'Yes, clear saved poems' }).click();
    await holder.evaluate(() => window.releaseTestLock());
    await home.locator('.clear-conflict').getByText(/Review your shelf and confirm again/).waitFor();
    assert.deepEqual(await home.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).saved), ['shakespeare-sonnet-18']);
    assert.equal(await home.locator('#shelf-items').getByText('Sonnet 18').count(), 1);
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('success feedback waits for newer queued preference changes', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const page = await context.newPage();
  const holder = await context.newPage();
  await page.goto(`${base}poems/quiet-night-thought-li-bai/`);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('verso-library-v1') || '{}').recent?.includes('quiet-night-thought-li-bai'));
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    const preferred = page.getByLabel('Preferred reading language', { exact: true });
    await preferred.selectOption('Japanese');
    await preferred.selectOption('English');
    await page.getByRole('status').getByText('Saving changes…').waitFor();
    await holder.evaluate(() => window.releaseTestLock());
    await page.getByRole('status').getByText('Language preference saved.').waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).preferredLanguage), 'English');
    await page.reload();
    assert.equal(await preferred.inputValue(), 'English');
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('clear history asks for reconfirmation when a poem is read concurrently', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const first = await context.newPage();
  await first.goto(`${base}poems/shakespeare-sonnet-18/`);
  await first.waitForFunction(() => JSON.parse(localStorage.getItem('verso-library-v1') || '{}').recent?.includes('shakespeare-sonnet-18'));
  const home = await context.newPage();
  await home.goto(`${base}#shelf`);
  await home.locator('#recent-items').getByText('Sonnet 18').waitFor();
  const holder = await context.newPage();
  await holder.goto(base);
  const reader = await context.newPage();
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await reader.goto(`${base}poems/old-pond-basho/`);
    await reader.getByRole('button', { name: 'Focus mode' }).waitFor();
    await home.getByText('Clear history', { exact: true }).click();
    await home.getByRole('button', { name: 'Yes, clear history' }).click();
    await holder.evaluate(() => window.releaseTestLock());
    await home.locator('.clear-conflict').getByText(/Review your history and confirm again/).waitFor();
    const recent = await home.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).recent);
    assert.ok(recent.includes('shakespeare-sonnet-18') && recent.includes('old-pond-basho'));
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('unavailable browser locks and malformed external updates preserve existing stored data', async () => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await first.goto(`${base}poems/shakespeare-sonnet-18/`);
  await second.goto(base);
  await second.getByText(totalText).waitFor();
  const raw = '{"saved":["shakespeare-sonnet-18",null]}';
  await first.evaluate(value => localStorage.setItem('verso-library-v1', value), raw);
  await second.locator('main > .storage-warning').getByText(/Saved data could not be read/).waitFor();
  await second.locator('#results [data-save]').first().click();
  assert.equal(await second.evaluate(() => localStorage.getItem('verso-library-v1')), raw);
  await context.close();

  const noLocks = await browser.newContext();
  const page = await noLocks.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const seed = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], theme: 'sepia' });
  await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
  await noLocks.addInitScript(() => Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined }));
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.locator('main > .storage-warning').getByText(/cannot safely coordinate/).waitFor();
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText(/on this page only/).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed);
  await noLocks.close();
});

test('an unavailable catalogue keeps saved and recent IDs usable and recovers after refresh', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  const home = await context.newPage();
  await home.goto(base);
  await home.getByText(totalText).waitFor();
  const seed = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: ['old-pond-basho'], theme: 'sepia', extra: { keep: true } });
  await home.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
  await home.route('**/data/catalog.json', route => route.abort());
  await home.goto(`${base}#shelf`);
  await home.reload();
  await home.getByText(/The library could not load/).waitFor();
  assert.equal(await home.evaluate(() => localStorage.getItem('verso-library-v1')), seed);
  await home.locator('.hero').getByRole('link', { name: /Find a poem/ }).focus();
  await home.keyboard.press('Enter');
  await home.waitForURL('**/#explore');
  assert.equal(new URL(home.url()).hash, '#explore');
  assert.equal(await home.locator('#search').isDisabled(), true);
  assert.equal(await home.getByText(/The library could not load/).isVisible(), true);
  const shelf = home.locator('#shelf-items');
  assert.equal(await shelf.getByText(/Saved poems could not be loaded/).isVisible(), true);
  assert.equal(await shelf.getByText(/Your saved poems will appear here/).count(), 0);
  assert.equal(await shelf.getByRole('link', { name: /shakespeare-sonnet-18/ }).getAttribute('href'), '/ai-poems/poems/shakespeare-sonnet-18/');
  assert.equal(await home.locator('#recent-items').getByRole('link', { name: /old-pond-basho/ }).getAttribute('href'), '/ai-poems/poems/old-pond-basho/');
  assert.ok(await home.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const accessibility = await new AxeBuilder({ page: home }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(accessibility.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
  await shelf.getByRole('link', { name: /Browse the complete index/ }).focus();
  await home.keyboard.press('Enter');
  assert.equal(await home.locator('#complete-index').getAttribute('open'), '');
  assert.equal(await home.locator('#complete-index summary').evaluate(element => element === document.activeElement), true);

  const other = await context.newPage();
  await other.goto(`${base}poems/old-pond-basho/`);
  await other.getByRole('button', { name: /Save poem/ }).click();
  await other.getByRole('status').getByText('Saved to your shelf.').waitFor();
  await shelf.getByRole('link', { name: /old-pond-basho/ }).waitFor();
  assert.equal(await shelf.getByText(/Saved poems could not be loaded/).isVisible(), true);
  const stored = await home.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')));
  assert.deepEqual(stored.saved, ['shakespeare-sonnet-18', 'old-pond-basho']);
  assert.deepEqual(stored.extra, { keep: true });
  await home.unroute('**/data/catalog.json');
  await home.reload();
  await home.getByText(totalText).waitFor();
  assert.equal(await shelf.getByText('Sonnet 18').count(), 1);
  assert.equal(await shelf.getByText('The Old Pond').count(), 1);
  assert.equal(await shelf.getByText(/Saved poems could not be loaded/).count(), 0);
  await context.close();
});

test('catalogue errors never turn invalid or empty stored IDs into unsafe links or a false empty shelf', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 } });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.route('**/data/catalog.json', route => route.fulfill({ status: 503, body: 'Unavailable' }));
  for (const saved of [['shakespeare-sonnet-18', '../other', '<script>'], []]) {
    const seed = JSON.stringify({ saved, recent: [] });
    await page.evaluate(value => localStorage.setItem('verso-library-v1', value), seed);
    await page.goto(`${base}#shelf`);
    await page.reload();
    await page.getByText(/The library could not load/).waitFor();
    const shelf = page.locator('#shelf-items');
    assert.equal(await shelf.getByText(/Saved poems could not be loaded/).isVisible(), true);
    assert.equal(await shelf.getByText(/Your saved poems will appear here/).count(), 0);
    assert.equal(await shelf.locator('script').count(), 0);
    assert.equal(await shelf.locator('a[href*="../"]').count(), 0);
    assert.equal(await shelf.getByText(/Some stored IDs cannot be displayed as links/).count(), saved.length ? 1 : 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), seed);
  }
  await context.close();
});

test('repeated pending toggles and simultaneous saves of the same poem do not duplicate it', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const first = await context.newPage();
  const second = await context.newPage();
  const holder = await context.newPage();
  await first.goto(`${base}poems/shakespeare-sonnet-18/`);
  await second.goto(`${base}poems/shakespeare-sonnet-18/`);
  await second.waitForFunction(() => JSON.parse(localStorage.getItem('verso-library-v1') || '{}').recent?.includes('shakespeare-sonnet-18'));
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await first.getByRole('button', { name: /Save poem/ }).click();
    await first.getByRole('button', { name: /Saved to your shelf/ }).click();
    await first.getByRole('button', { name: /Save poem/ }).click();
    await second.getByRole('button', { name: /Save poem/ }).click();
    await holder.evaluate(() => window.releaseTestLock());
    await second.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.deepEqual(await second.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).saved), ['shakespeare-sonnet-18']);
    await first.reload();
    await first.getByRole('button', { name: /Saved to your shelf/ }).waitFor();
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('a timed-out browser lock cannot later write stale pending changes', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const page = await context.newPage();
  const holder = await context.newPage();
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('verso-library-v1') || '{}').recent?.includes('shakespeare-sonnet-18'));
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  const before = await page.evaluate(() => localStorage.getItem('verso-library-v1'));
  try {
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saving changes…').waitFor();
    await page.clock.fastForward(5000);
    await page.locator('main > .storage-warning').getByText(/cannot safely coordinate/).waitFor();
    await holder.evaluate(() => window.releaseTestLock());
    await holder.evaluate(() => window.testLockRequest);
    assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), before);
    assert.equal(await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), false);
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('external corruption while a write is queued cancels the pending durable update', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await installReadingStateClock(context);
  const page = await context.newPage();
  const holder = await context.newPage();
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('verso-library-v1') || '{}').recent?.includes('shakespeare-sonnet-18'));
  await holder.goto(base);
  await pauseReadingStateClock(context);
  await holdReadingStateLock(holder);
  try {
    await page.getByRole('button', { name: /Save poem/ }).click();
    await page.getByRole('status').getByText('Saving changes…').waitFor();
    await holder.evaluate(() => localStorage.setItem('verso-library-v1', '{bad'));
    await page.locator('main > .storage-warning').getByText(/Saved data could not be read/).waitFor();
    await holder.evaluate(() => window.releaseTestLock());
    await page.getByRole('status').getByText(/on this page only/).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), '{bad');
    assert.equal(await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), false);
  } finally {
    await holder.evaluate(() => window.releaseTestLock?.());
    await context.close();
  }
});

test('unavailable transactional storage preserves legacy saved data without claiming a save', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  const legacy = JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } });
  await page.evaluate(value => localStorage.setItem('verso-library-v1', value), legacy);
  await context.addInitScript(() => Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('IndexedDB blocked'); } }));
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.locator('main > .storage-warning').getByText(/cannot safely coordinate/).waitFor();
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText(/on this page only/).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), legacy);
  await context.close();
});

test('an unrecognized valid external update is not overwritten', async () => {
  const context = await browser.newContext();
  const reader = await context.newPage();
  await reader.goto(`${base}poems/shakespeare-sonnet-18/`);
  await reader.getByRole('button', { name: /Save poem/ }).click();
  await reader.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const other = await context.newPage();
  await other.goto(base);
  await other.getByText(totalText).waitFor();
  const external = JSON.stringify({ saved: ['unknown-external-poem'], recent: [], extra: { external: true } });
  await other.evaluate(value => localStorage.setItem('verso-library-v1', value), external);
  await reader.locator('main > .storage-warning').getByText(/cannot safely coordinate/).waitFor();
  await reader.getByRole('button', { name: /Saved to your shelf/ }).click();
  assert.equal(await other.evaluate(() => localStorage.getItem('verso-library-v1')), external);
  const record = await readingStateRecord(reader);
  assert.ok(JSON.parse(record.raw).saved.includes('shakespeare-sonnet-18'));
  await context.close();
});

test('a corrupt transactional record cannot overwrite a valid legacy mirror', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}poems/shakespeare-sonnet-18/`);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  const mirror = await page.evaluate(() => localStorage.getItem('verso-library-v1'));
  await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('verso-reading-state-v1', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction('reading-state', 'readwrite');
      const store = transaction.objectStore('reading-state');
      const request = store.get('library');
      request.onsuccess = () => store.put({ ...request.result, digest: '0'.repeat(64) }, 'library');
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onabort = () => reject(transaction.error);
    };
  }));
  await page.reload();
  await page.locator('main > .storage-warning').getByText(/This page will not overwrite it/).waitFor();
  await page.getByRole('button', { name: /Saved to your shelf/ }).click();
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), mirror);
  const record = await readingStateRecord(page);
  assert.equal(record.digest, '0'.repeat(64));
  await context.close();
});

test('an external update during preparation preserves both the prior state and the external bytes', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } })));
  await page.goto(`${base}poems/old-pond-basho/`);
  await waitForAsyncCondition(page, async () => {
    if (!JSON.parse(localStorage.getItem('verso-library-v1')).recent.includes('old-pond-basho')) return false;
    const locks = await navigator.locks.query();
    return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
  });
  await waitForCommittedReadingState(page);
  await page.goto(`${base}#shelf`);
  await page.locator('#shelf-items').getByText('Sonnet 18').waitFor();
  const before = await readingStateRecord(page);
  const external = JSON.stringify({ saved: ['external-sentinel'], recent: [], extra: { external: true } });
  await page.evaluate(value => {
    const put = IDBObjectStore.prototype.put;
    let injected = false;
    IDBObjectStore.prototype.put = function (record, ...args) {
      const request = put.call(this, record, ...args);
      if (this.name === 'reading-state' && record?.pending && !injected) {
        injected = true;
        request.addEventListener('success', () => localStorage.setItem('verso-library-v1', value));
      }
      return request;
    };
  }, external);
  await page.getByText('Clear saved poems', { exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear saved poems' }).click();
  await page.locator('main > .storage-warning').getByText(/cannot safely coordinate/).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), external);
  const after = await readingStateRecord(page);
  assert.equal(after.raw, before.raw);
  assert.equal(after.pending, undefined);
  assert.deepEqual(JSON.parse(after.raw).saved, ['shakespeare-sonnet-18']);
  await context.close();
});

async function readingStateRecord(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('verso-reading-state-v1', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction('reading-state', 'readonly');
      const request = transaction.objectStore('reading-state').get('library');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => database.close();
    };
  }));
}

async function waitForCommittedReadingState(page, { recent, mirror = false } = {}) {
  return waitForAsyncCondition(page, expected => new Promise(resolve => {
    const open = indexedDB.open('verso-reading-state-v1', 1);
    open.onerror = () => resolve(false);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction('reading-state', 'readonly');
      const request = transaction.objectStore('reading-state').get('library');
      request.onsuccess = () => {
        const record = request.result;
        if (!record || record.pending || typeof record.raw !== 'string') return resolve(false);
        try {
          if (expected.recent && JSON.stringify(JSON.parse(record.raw).recent) !== JSON.stringify(expected.recent)) return resolve(false);
          if (expected.mirror && localStorage.getItem('verso-library-v1') !== record.raw) return resolve(false);
          resolve(record);
        } catch { resolve(false); }
      };
      request.onerror = () => resolve(false);
      transaction.oncomplete = () => database.close();
    };
  }), { recent, mirror });
}

test('committed-state wait does not accept a still-pending first history write', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.addInitScript(() => {
      const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
      Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
        ...descriptor,
        set(handler) {
          descriptor.set.call(this, function (event) {
            if (this.holdFirstHistoryWrite) {
              window.firstHistoryPrepared = true;
              window.releaseFirstHistory = () => handler.call(this, event);
            } else handler.call(this, event);
          });
        },
      });
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (record, ...args) {
        if (this.name === 'reading-state' && record?.pendingKind === 'recent' && !window.heldFirstHistory) {
          window.heldFirstHistory = true;
          this.transaction.holdFirstHistoryWrite = true;
        }
        return put.call(this, record, ...args);
      };
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (...args) {
        const request = get.call(this, ...args);
        if (this.name === 'reading-state' && this.transaction.mode === 'readonly') {
          request.addEventListener('success', () => {
            if (request.result?.pending) window.pendingHistoryReads = (window.pendingHistoryReads || 0) + 1;
          });
        }
        return request;
      };
    });
    await page.goto(`${base}poems/old-pond-basho/`);
    await page.waitForFunction(() => window.firstHistoryPrepared);
    let completed = false;
    const waiting = waitForCommittedReadingState(page).then(() => { completed = true; });
    await page.waitForFunction(() => window.pendingHistoryReads >= 2);
    assert.equal(completed, false);
    await page.evaluate(() => window.releaseFirstHistory());
    await waiting;
    const record = await readingStateRecord(page);
    assert.equal(record.pending, undefined);
    assert.deepEqual(JSON.parse(record.raw).saved, []);
    assert.ok(JSON.parse(record.raw).recent.includes('old-pond-basho'));
  } finally { await context.close(); }
});

test('committed-state wait requires the expected history, not an earlier commit', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(`${base}poems/old-pond-basho/`);
    await waitForCommittedReadingState(page, { recent: ['old-pond-basho'], mirror: true });
    await page.evaluate(() => {
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (...args) {
        const request = get.call(this, ...args);
        if (this.name === 'reading-state' && this.transaction.mode === 'readonly') {
          request.addEventListener('success', () => {
            if (request.result && !request.result.pending) window.earlierCommittedReads = (window.earlierCommittedReads || 0) + 1;
          });
        }
        return request;
      };
    });
    let completed = false;
    const waiting = waitForCommittedReadingState(page, { recent: ['quiet-night-thought-li-bai', 'old-pond-basho'], mirror: true })
      .then(record => { completed = true; return record; });
    await page.waitForFunction(() => window.earlierCommittedReads >= 2);
    assert.equal(completed, false);
    const other = await context.newPage();
    await other.goto(`${base}poems/quiet-night-thought-li-bai/`);
    const record = await waiting;
    assert.equal(record.pending, undefined);
    assert.deepEqual(JSON.parse(record.raw).recent, ['quiet-night-thought-li-bai', 'old-pond-basho']);
  } finally { await context.close(); }
});

async function stageInterruptedReadingState(page, publishCandidate, kind = '') {
  return page.evaluate(async ({ publish, kind }) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('verso-reading-state-v1', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const record = await new Promise((resolve, reject) => {
      const request = database.transaction('reading-state', 'readonly').objectStore('reading-state').get('library');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const next = JSON.parse(record.raw);
    if (kind === 'forged-recent-delete') next.recent = [];
    else if (kind === 'recent') next.recent = ['quiet-night-thought-li-bai', ...next.recent.filter(id => id !== 'quiet-night-thought-li-bai')].slice(0, 20);
    else next.saved = [...new Set([...next.saved, 'old-pond-basho'])];
    next._versoRevision++;
    const raw = JSON.stringify(next);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`string:${raw}`));
    const digest = [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const pending = { raw, digest, ancestors: [...new Set([record.digest, ...record.ancestors])].slice(0, 16) };
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('reading-state', 'readwrite');
      const pendingKind = ['recent', 'forged-recent', 'forged-recent-delete'].includes(kind) ? 'recent' : undefined;
      transaction.objectStore('reading-state').put({ ...record, pending, ...(pendingKind ? { pendingKind } : {}) }, 'library');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
    if (publish) localStorage.setItem('verso-library-v1', raw);
    return { previous: record.raw, candidate: raw };
  }, { publish: publishCandidate, kind });
}

test('an interrupted shelf write preserves both versions instead of guessing', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } })));
  await page.goto(`${base}poems/old-pond-basho/`);
  await waitForAsyncCondition(page, async () => {
    if (!JSON.parse(localStorage.getItem('verso-library-v1')).recent.includes('old-pond-basho')) return false;
    const locks = await navigator.locks.query();
    return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
  });
  await waitForCommittedReadingState(page);
  const staged = await stageInterruptedReadingState(page, false);
  await page.reload();
  await page.locator('main > .storage-warning').getByText(/Both versions are preserved/).waitFor();
  await page.getByRole('button', { name: /Save poem/ }).click();
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), staged.previous);
  const record = await readingStateRecord(page);
  assert.equal(record.raw, staged.previous);
  assert.equal(record.pending.raw, staged.candidate);
  assert.deepEqual(JSON.parse(record.raw).saved, ['shakespeare-sonnet-18']);
  assert.deepEqual(JSON.parse(record.pending.raw).saved, ['shakespeare-sonnet-18', 'old-pond-basho']);
  await context.close();
});

test('a published interrupted shelf write is recovered on reload', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } })));
  await page.goto(`${base}poems/old-pond-basho/`);
  await waitForAsyncCondition(page, async () => {
    if (!JSON.parse(localStorage.getItem('verso-library-v1')).recent.includes('old-pond-basho')) return false;
    const locks = await navigator.locks.query();
    return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
  });
  await waitForCommittedReadingState(page);
  await stageInterruptedReadingState(page, true);
  await page.reload();
  await page.getByRole('button', { name: /Saved to your shelf/ }).waitFor();
  await waitForAsyncCondition(page, async () => {
    const locks = await navigator.locks.query();
    return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
  });
  const record = await readingStateRecord(page);
  assert.equal(record.pending, undefined);
  assert.deepEqual(JSON.parse(record.raw).saved, ['shakespeare-sonnet-18', 'old-pond-basho']);
  assert.equal(await page.locator('main > .storage-warning').isVisible(), false);
  await context.close();
});

test('an interrupted automatic history update recovers without blocking the shelf', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['shakespeare-sonnet-18'], recent: [], extra: { keep: true } })));
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.getByRole('button', { name: /Save poem/ }).waitFor();
  await waitForCommittedReadingState(page, { recent: ['old-pond-basho'], mirror: true });
  const staged = await stageInterruptedReadingState(page, false, 'recent');
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), staged.previous);
  await page.reload();
  await page.getByRole('button', { name: /Save poem/ }).waitFor();
  const record = await waitForCommittedReadingState(page, { recent: ['old-pond-basho', 'quiet-night-thought-li-bai'], mirror: true });
  assert.equal(record.pending, undefined);
  assert.deepEqual(JSON.parse(record.raw).saved, ['shakespeare-sonnet-18']);
  assert.ok(JSON.parse(record.raw).recent.includes('quiet-night-thought-li-bai'));
  assert.deepEqual(JSON.parse(record.raw).extra, { keep: true });
  assert.equal(await page.locator('main > .storage-warning').isVisible(), false);
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText('Saved to your shelf.').waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).saved), ['shakespeare-sonnet-18', 'old-pond-basho']);
  await context.close();
});

test('an interrupted first history update recovers without resurrecting a later deleted mirror', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(async () => {
    const hash = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const initial = await hash('null');
    const raw = JSON.stringify({ saved: [], recent: ['old-pond-basho'], _versoRevision: 1 });
    const pending = { raw, digest: await hash(`string:${raw}`), ancestors: [initial] };
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('verso-reading-state-v1', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('reading-state', 'readwrite');
      transaction.objectStore('reading-state').put({ raw: null, digest: initial, ancestors: [], pending, pendingKind: 'recent' }, 'library');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
  });
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), null);
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.getByRole('button', { name: /Save poem/ }).waitFor();
  await waitForAsyncCondition(page, async () => {
    if (localStorage.getItem('verso-library-v1') === null) return false;
    const locks = await navigator.locks.query();
    return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
  });
  await waitForCommittedReadingState(page);
  const record = await readingStateRecord(page);
  assert.equal(record.initialMirrorMissing, undefined);
  assert.deepEqual(JSON.parse(record.raw).saved, []);
  assert.ok(JSON.parse(record.raw).recent.includes('old-pond-basho'));
  assert.equal(await page.locator('main > .storage-warning').isVisible(), false);
  await page.evaluate(() => localStorage.removeItem('verso-library-v1'));
  await page.goto(base);
  await page.locator('main > .storage-warning').getByText(/cannot safely coordinate/).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), null);
  assert.deepEqual(JSON.parse((await readingStateRecord(page)).raw).saved, []);
  await context.close();
});

test('another tab can recover an in-flight first history update without stranding its writer', async () => {
  const context = await browser.newContext();
  const home = await context.newPage();
  await home.goto(base);
  await home.getByText(totalText).waitFor();
  const reader = await context.newPage();
  await reader.addInitScript(() => {
    const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
    Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
      ...descriptor,
      set(handler) {
        descriptor.set.call(this, function (event) {
          if (this.holdSyntheticCompletion) {
            window.historyWritePrepared = true;
            window.releaseHistoryWrite = () => handler.call(this, event);
          } else handler.call(this, event);
        });
      },
    });
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (record, ...args) {
      if (this.name === 'reading-state' && record?.pendingKind === 'recent' && !window.historyWriteHeldOnce) {
        window.historyWriteHeldOnce = true;
        this.transaction.holdSyntheticCompletion = true;
      }
      return put.call(this, record, ...args);
    };
  });
  await reader.goto(`${base}poems/old-pond-basho/`);
  await reader.waitForFunction(() => window.historyWritePrepared);
  assert.equal(await reader.evaluate(() => localStorage.getItem('verso-library-v1')), null);
  await home.reload();
  await home.locator('#recent-items').getByText('The Old Pond').waitFor();
  assert.equal(await home.locator('main > .storage-warning').isVisible(), false);
  await reader.evaluate(() => window.releaseHistoryWrite());
  await waitForAsyncCondition(reader, async () => {
    if (localStorage.getItem('verso-library-v1') === null) return false;
    const locks = await navigator.locks.query();
    return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
  });
  const record = await readingStateRecord(reader);
  assert.equal(record.pending, undefined);
  assert.equal(record.initialMirrorMissing, undefined);
  const warning = reader.locator('main > .storage-warning');
  assert.equal(await warning.isVisible(), false, JSON.stringify({ warning: await warning.textContent(), notice: await reader.getByRole('status').textContent(), stored: await reader.evaluate(() => localStorage.getItem('verso-library-v1')), record }));
  await reader.getByRole('button', { name: /Save poem/ }).click();
  await reader.getByRole('status').getByText('Saved to your shelf.').waitFor();
  assert.deepEqual(await reader.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).saved), ['old-pond-basho']);
  await context.close();
});

async function exerciseConcurrentHistoryRecovery(mode) {
  const context = await browser.newContext();
  const home = await context.newPage();
  const reader = await context.newPage();
  const cleaner = await context.newPage();
  try {
    await home.goto(base);
    await home.getByText(totalText).waitFor();
    await reader.addInitScript(() => {
      const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
      Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
        ...descriptor,
        set(handler) {
          descriptor.set.call(this, function (event) {
            if (this.holdPreparedCompletion) {
              window.historyPrepared = true;
              window.releasePrepared = () => handler.call(this, event);
            } else if (this.holdMarkerCompletion) {
              window.markerRead = true;
              window.releaseMarker = () => handler.call(this, event);
            } else handler.call(this, event);
          });
        },
      });
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (record, ...args) {
        if (this.name === 'reading-state' && record?.pendingKind === 'recent' && !window.heldPreparedOnce) {
          window.heldPreparedOnce = true;
          this.transaction.holdPreparedCompletion = true;
        }
        return put.call(this, record, ...args);
      };
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (...args) {
        const request = get.call(this, ...args);
        if (this.name === 'reading-state' && this.transaction.mode === 'readonly') {
          request.addEventListener('success', () => {
            if (window.holdMarkerRead && request.result?.initialMirrorMissing && !request.result.pending) this.transaction.holdMarkerCompletion = true;
          });
        }
        return request;
      };
    });
    await reader.goto(`${base}poems/old-pond-basho/`);
    await reader.waitForFunction(() => window.historyPrepared);
    await home.reload();
    await home.locator('#recent-items').getByText('The Old Pond').waitFor();
    assert.equal((await readingStateRecord(home)).initialMirrorMissing, true);
    await cleaner.route('**/app.mjs', route => route.abort());
    await cleaner.goto(base);
    await home.close();
    await reader.evaluate(() => { window.holdMarkerRead = true; window.releasePrepared(); });
    await reader.waitForFunction(() => window.markerRead);
    await cleaner.waitForFunction(() => localStorage.getItem('verso-library-v1') !== null);
    const cleaned = await cleaner.evaluate(async mode => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('verso-reading-state-v1', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const before = await new Promise((resolve, reject) => {
        const request = database.transaction('reading-state', 'readonly').objectStore('reading-state').get('library');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const { initialMirrorMissing, ...published } = before;
      let next = published;
      if (mode === 'different') {
        const state = JSON.parse(published.raw);
        state.saved = ['concurrent-user-poem'];
        state._versoRevision++;
        const raw = JSON.stringify(state);
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`string:${raw}`));
        const digest = [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
        next = { raw, digest, ancestors: [published.digest, ...published.ancestors].slice(0, 16) };
      }
      await new Promise((resolve, reject) => {
        const transaction = database.transaction('reading-state', 'readwrite');
        transaction.objectStore('reading-state').put(next, 'library');
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
      });
      database.close();
      return before;
    }, mode);
    assert.equal(cleaned.initialMirrorMissing, true);
    assert.equal(cleaned.pending, undefined);
    if (mode === 'corrupt') {
      await cleaner.evaluate(() => localStorage.setItem('verso-library-v1', '{bad'));
      await reader.locator('main > .storage-warning').getByText(/Saved data could not be read/).waitFor();
    }
    await reader.evaluate(() => window.releaseMarker());
    await waitForAsyncCondition(reader, async () => {
      const locks = await navigator.locks.query();
      return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
    });
    const record = await readingStateRecord(reader);
    const warning = reader.locator('main > .storage-warning');
    if (mode === 'different') {
      await warning.getByText(/could not be updated or confirmed/).waitFor();
      const mirror = await reader.evaluate(() => localStorage.getItem('verso-library-v1'));
      assert.deepEqual(JSON.parse(record.raw).saved, ['concurrent-user-poem']);
      assert.deepEqual(JSON.parse(mirror).saved, []);
      await reader.getByRole('button', { name: /Save poem/ }).click();
      assert.equal(await reader.evaluate(() => localStorage.getItem('verso-library-v1')), mirror);
      assert.deepEqual(await readingStateRecord(reader), record);
      return;
    }
    if (mode === 'corrupt') {
      await warning.getByText(/could not be updated or confirmed/).waitFor();
      assert.deepEqual(JSON.parse(record.raw).saved, []);
      assert.equal(await reader.evaluate(() => localStorage.getItem('verso-library-v1')), '{bad');
      await reader.getByRole('button', { name: /Save poem/ }).click();
      assert.equal(await reader.evaluate(() => localStorage.getItem('verso-library-v1')), '{bad');
      assert.deepEqual(await readingStateRecord(reader), record);
      return;
    }
    assert.equal(await warning.isVisible(), false, JSON.stringify({ warning: await warning.textContent(), record, mirror: await reader.evaluate(() => localStorage.getItem('verso-library-v1')) }));
    await reader.getByRole('button', { name: /Save poem/ }).click();
    await reader.getByRole('status').getByText('Saved to your shelf.').waitFor();
    assert.deepEqual(await reader.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).saved), ['old-pond-basho']);
  } finally {
    await context.close();
  }
}

test('a concurrently completed history recovery does not strand its original writer', async () => {
  await exerciseConcurrentHistoryRecovery('same');
});

test('a different concurrent state is never accepted as a completed recovery', async () => {
  await exerciseConcurrentHistoryRecovery('different');
});

test('a corrupt external update cannot become a successful history recovery', async () => {
  await exerciseConcurrentHistoryRecovery('corrupt');
});

test('history recovery does not overwrite an unrecognized external update', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.getByRole('button', { name: /Save poem/ }).waitFor();
  await waitForCommittedReadingState(page);
  const staged = await stageInterruptedReadingState(page, false, 'recent');
  const external = JSON.stringify({ saved: ['external-sentinel'], recent: [], extra: { external: true } });
  await page.evaluate(value => localStorage.setItem('verso-library-v1', value), external);
  await page.reload();
  await page.locator('main > .storage-warning').getByText(/cannot safely coordinate/).waitFor();
  const record = await readingStateRecord(page);
  assert.equal(record.raw, staged.previous);
  assert.equal(record.pending.raw, staged.candidate);
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), external);
  await context.close();
});

test('a forged history-only intent cannot discard or change saved poems', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.getByRole('button', { name: /Save poem/ }).waitFor();
  await waitForCommittedReadingState(page);
  const staged = await stageInterruptedReadingState(page, false, 'forged-recent');
  await page.reload();
  await page.locator('main > .storage-warning').getByText(/This page will not overwrite it/).waitFor();
  const record = await readingStateRecord(page);
  assert.equal(record.raw, staged.previous);
  assert.equal(record.pending.raw, staged.candidate);
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), staged.previous);
  await context.close();
});

test('a forged history-only intent cannot erase prior reading history', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.getByRole('button', { name: /Save poem/ }).waitFor();
  await waitForCommittedReadingState(page);
  const staged = await stageInterruptedReadingState(page, false, 'forged-recent-delete');
  await page.reload();
  await page.locator('main > .storage-warning').getByText(/This page will not overwrite it/).waitFor();
  const record = await readingStateRecord(page);
  assert.equal(record.raw, staged.previous);
  assert.equal(record.pending.raw, staged.candidate);
  assert.ok(JSON.parse(record.raw).recent.includes('old-pond-basho'));
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), staged.previous);
  await context.close();
});

test('a corrupt prepared transition is preserved instead of being finalized', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}poems/old-pond-basho/`);
  await page.getByRole('button', { name: /Save poem/ }).waitFor();
  await waitForCommittedReadingState(page);
  const staged = await stageInterruptedReadingState(page, true);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('verso-reading-state-v1', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction('reading-state', 'readwrite');
      const store = transaction.objectStore('reading-state');
      const request = store.get('library');
      request.onsuccess = () => store.put({ ...request.result, pending: { ...request.result.pending, ancestors: [] } }, 'library');
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onabort = () => reject(transaction.error);
    };
  }));
  await page.reload();
  await page.locator('main > .storage-warning').getByText(/This page will not overwrite it/).waitFor();
  const record = await readingStateRecord(page);
  assert.equal(record.raw, staged.previous);
  assert.equal(record.pending.raw, staged.candidate);
  assert.equal(await page.evaluate(() => localStorage.getItem('verso-library-v1')), staged.candidate);
  await context.close();
});

test('a failed finalization warns instead of claiming success and recovers its published write', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}poems/old-pond-basho/`);
  await waitForAsyncCondition(page, async () => {
    if (!JSON.parse(localStorage.getItem('verso-library-v1') || '{}').recent?.includes('old-pond-basho')) return false;
    const locks = await navigator.locks.query();
    return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
  });
  await waitForCommittedReadingState(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    let fail = true;
    IDBObjectStore.prototype.put = function (record, ...args) {
      if (this.name === 'reading-state' && record?.raw && !record.pending && fail) {
        fail = false;
        throw new Error('Synthetic finalization failure');
      }
      return put.call(this, record, ...args);
    };
  });
  await page.getByRole('button', { name: /Save poem/ }).click();
  await page.getByRole('status').getByText(/could not be updated or confirmed/).waitFor();
  const pending = await readingStateRecord(page);
  assert.ok(pending.pending);
  assert.deepEqual(JSON.parse(pending.raw).saved, []);
  assert.deepEqual(JSON.parse(pending.pending.raw).saved, ['old-pond-basho']);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('verso-library-v1')).saved), ['old-pond-basho']);
  await page.reload();
  await page.getByRole('button', { name: /Saved to your shelf/ }).waitFor();
  await waitForAsyncCondition(page, async () => {
    const locks = await navigator.locks.query();
    return ![...locks.held, ...locks.pending].some(lock => lock.name === 'verso-library-v1');
  });
  const recovered = await readingStateRecord(page);
  assert.equal(recovered.pending, undefined);
  assert.deepEqual(JSON.parse(recovered.raw).saved, ['old-pond-basho']);
  await context.close();
});

test('a completed shelf clear does not retain deleted shelf contents in transactional history', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(base);
  await page.getByText(totalText).waitFor();
  await page.evaluate(() => localStorage.setItem('verso-library-v1', JSON.stringify({ saved: ['known-deleted-sentinel'], recent: [] })));
  await page.reload();
  await page.getByText(totalText).waitFor();
  await page.getByText('Clear saved poems', { exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear saved poems' }).click();
  await page.getByRole('status').getByText('Saved poems present at confirmation were cleared.').waitFor();
  const record = await readingStateRecord(page);
  assert.deepEqual(JSON.parse(record.raw).saved, []);
  assert.equal(JSON.stringify(record).includes('known-deleted-sentinel'), false);
  assert.equal(record.pending, undefined);
  await context.close();
});

test('blocked session storage keeps the reader and filtered return link usable', async () => {
  const context = await browser.newContext();
  await context.addInitScript(() => Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('Storage blocked'); } }));
  const page = await context.newPage();
  await page.goto(`${base}?country=Italy#explore`);
  const count = filterPoems(poems, { country: 'Italy' }).length;
  await page.getByText(`${count} poems found`).waitFor();
  await page.locator('#results .poem-card-link').first().click();
  await page.waitForFunction(() => new URL(document.querySelector('[data-back-to-library]').href).searchParams.get('country') === 'Italy');
  assert.equal(await page.locator('#reading-journey').isVisible(), false);
  assert.equal(await page.locator('#original-panel .verse').isVisible(), true);
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByText(`${count} poems found`).waitFor();
  await context.close();
});

test('home and reader pass automated WCAG checks in each theme', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const heroLinkContrast = link => link.evaluate(element => {
    const style = getComputedStyle(element);
    const parse = value => value.match(/[\d.]+/g).map(Number);
    const foreground = parse(style.color), background = parse(style.backgroundColor);
    if ((foreground[3] ?? 1) !== 1 || (background[3] ?? 1) !== 1) return 0;
    const luminance = color => {
      const channels = color.slice(0, 3).map(value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    const first = luminance(foreground), second = luminance(background);
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  });
  for (const path of ['', 'poems/quiet-night-thought-li-bai/']) {
    await page.goto(`${base}${path}`);
    if (!path) await page.getByText(totalText).waitFor();
    for (const theme of ['light', 'sepia', 'dark']) {
      await page.getByLabel('Reading theme').selectOption(theme);
      if (!path) {
        const heroLink = page.locator('.hero-text-link');
        assert.ok(await heroLinkContrast(heroLink) >= 4.5, `${theme} hero link`);
        await heroLink.hover();
        assert.ok(await heroLinkContrast(heroLink) >= 4.5, `${theme} hero link hover`);
        await heroLink.focus();
        assert.ok(await heroLinkContrast(heroLink) >= 4.5, `${theme} hero link focus`);
      }
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      assert.deepEqual(result.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), [], `${path || 'home'} / ${theme}`);
    }
  }
  await context.close();
});
