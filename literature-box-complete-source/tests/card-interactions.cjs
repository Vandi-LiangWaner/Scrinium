const assert = require('node:assert/strict');
const { chromium } = require(process.env.SCRINIUM_PLAYWRIGHT || 'playwright');
const { applyLibraryChanges } = require('../desktop/library-sync.cjs');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.SCRINIUM_CHROME && { executablePath: process.env.SCRINIUM_CHROME }) });
  try {
    for (const savedOrder of [true, false]) {
      const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
      const errors = [];
      page.on('pageerror', error => errors.push(String(error)));
      const base = { authors: 'Test author', year: '2026', journal: 'Ecology', doi: '', topics: [], keywords: [], projects: [], status: '', findings: '<p>Selectable profile text.</p>', methods: '', limitations: '', notes: '', link: '', images: [] };
      let state = { cards: [], statuses: ['First', 'Second'], topicOrder: [], collectionCategories: { author: ['First', 'Second'], journal: ['First', 'Second'], note: ['First', 'Second'] }, categoryOrder: {} };
      let id = 1, revision = 1;
      for (const kind of ['paper', 'author', 'journal', 'note']) {
        state.categoryOrder[kind] = savedOrder ? ['category:second', 'all', 'category:first', 'uncategorized'] : [];
        for (const category of ['First', 'Second']) for (const createdAt of [100, 300, 200]) {
          state.cards.push({ ...base, id: id++, kind, title: `${kind} ${category} ${createdAt}`, createdAt, categories: [category] });
        }
      }
      const target = state.cards.find(card => card.kind === 'author' && card.createdAt === 300);
      state.cards.filter(card => card.kind === 'paper').forEach(card => {
        card.findings += `<p><a href="#card-${target.id}">Linked author</a></p>`;
        card.images = [{ id: 501, name: 'Test figure', data: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="tan"/></svg>') }];
      });
      await page.exposeBinding('__load', (_, version) => version === revision ? null : { revision, json: JSON.stringify(state) });
      await page.exposeBinding('__save', (_, raw) => { const payload = JSON.parse(raw); state = applyLibraryChanges(state, payload.changes, payload.baseRevision !== revision, new Map()).state; return { revision: ++revision }; });
      await page.addInitScript(() => { window.literatureBox = { loadCards: r => window.__load(r), saveCards: p => window.__save(p), onCloseRequested: () => () => {}, exportFile: async () => true }; });
      await page.goto(process.env.SCRINIUM_URL || 'http://127.0.0.1:5186');
      const category = savedOrder ? 'Second' : 'First';
      await page.getByRole('heading', { name: `paper ${category} 300`, exact: true }).waitFor();
      assert.equal(await page.locator('[data-category-tab].active').getAttribute('data-category-tab'), `category:${category.toLowerCase()}`);
      assert.equal(await page.locator('[data-category-tab]').first().getAttribute('data-category-tab'), `category:${category.toLowerCase()}`);
      assert.equal(await page.locator('.sort select').inputValue(), 'newest');
      await page.locator('.sort select').selectOption('oldest');
      await page.getByRole('heading', { name: `paper ${category} 100`, exact: true }).waitFor();
      for (const [kind, label] of [['author', 'Authors'], ['journal', 'Journals'], ['note', 'Notes'], ['paper', 'Papers']]) {
        await page.getByRole('navigation', { name: 'Card boxes' }).getByRole('button', { name: new RegExp('^' + label) }).click();
        await page.getByRole('heading', { name: `${kind} ${category} 300`, exact: true }).waitFor();
        assert.equal(await page.locator('.sort select').inputValue(), 'newest');
        assert.equal(await page.locator('[data-category-tab].active').getAttribute('data-category-tab'), `category:${category.toLowerCase()}`);
      }
      await page.getByRole('navigation', { name: 'Card boxes' }).getByRole('button', { name: /^Authors/ }).click();
      const topEdit = page.getByRole('button', { name: /Read & edit author/ });
      if (await topEdit.count()) await topEdit.click(); else await page.locator('.deck-card .deck-edit').click();
      const editor = page.locator('.card-modal');
      const title = editor.getByRole('textbox', { name: 'Card title', exact: true });
      await title.fill('Edited author');
      await editor.getByRole('textbox', { name: 'Affiliation', exact: true }).fill('Edited affiliation');
      const rect = await title.boundingBox();
      await page.mouse.move(rect.x + 15, rect.y + 12); await page.mouse.down(); await page.mouse.move(8, 10, { steps: 12 }); await page.mouse.up();
      assert.equal(await editor.count(), 1, 'dragging an input outside keeps editor open');
      await page.mouse.move(8, 10); await page.mouse.down(); await page.mouse.move(rect.x + 15, rect.y + 12, { steps: 12 }); await page.mouse.up();
      assert.equal(await editor.count(), 1, 'outside-to-inside drag also keeps editor open');
      await page.mouse.click(8, 10);
      await editor.waitFor({ state: 'hidden' });
      await page.locator('.deck-card .deck-edit').click();
      assert.equal(await title.inputValue(), 'Edited author');
      assert.equal(await editor.getByRole('textbox', { name: 'Affiliation', exact: true }).inputValue(), 'Edited affiliation');
      await editor.getByRole('button', { name: 'Close card', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('.save-state')?.textContent.includes('Saved locally'));
      await page.reload();
      await page.getByRole('heading', { name: `paper ${category} 300`, exact: true }).waitFor();
      await page.getByRole('navigation', { name: 'Card boxes' }).getByRole('button', { name: /^Authors/ }).click();
      await page.locator('.deck-card .deck-edit').click();
      assert.equal(await title.inputValue(), 'Edited author', 'author edits survive reload');
      await editor.getByRole('button', { name: 'Close card', exact: true }).click();
      await page.getByRole('navigation', { name: 'Card boxes' }).getByRole('button', { name: /^Papers/ }).click();
      await page.getByRole('link', { name: 'Linked author', exact: true }).click();
      const front = page.locator('.linked-card-dialog');
      const heading = await front.locator('h2').boundingBox();
      await page.mouse.move(heading.x + 5, heading.y + 10); await page.mouse.down(); await page.mouse.move(8, 10, { steps: 12 }); await page.mouse.up();
      assert.equal(await front.count(), 1, 'linked card survives selection outside');
      await page.evaluate(() => getSelection().removeAllRanges()); await page.mouse.click(8, 10); await front.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Enlarge Test figure', exact: true }).click();
      const viewer = page.getByRole('dialog', { name: 'Figure viewer', exact: true });
      const image = await viewer.locator('img').boundingBox();
      await page.mouse.move(image.x + 5, image.y + 5); await page.mouse.down(); await page.mouse.move(8, 10, { steps: 12 }); await page.mouse.up();
      assert.equal(await viewer.count(), 1, 'figure viewer survives drag outside');
      await page.mouse.click(8, 10); await viewer.waitFor({ state: 'hidden' });
      assert.deepEqual(errors, []);
      console.log(`PASS ${savedOrder ? 'saved' : 'default'} tab order: all collections, newest sorting, author edits and reload, editor/linked-front/figure drag-out safety, intentional outside dismissal`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
