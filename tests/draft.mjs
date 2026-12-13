import { useNativeEditor } from './native-editor.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, webkit } from 'playwright';

const appPath = fileURLToPath(new URL('../onehtml-lab.html', import.meta.url));
const html = await readFile(appPath);
const server = createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

const engine = process.argv.includes('--webkit') ? 'webkit' : 'chromium';
const browser = await (engine === 'webkit' ? webkit : chromium).launch();
try {
  for (const url of [pathToFileURL(appPath).href, `http://127.0.0.1:${server.address().port}/`]) {
    const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, acceptDownloads: true });
    try {
      await context.addInitScript(() => {
        window.__pasteCode = '<h1>Вставленный код</h1>';
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
          readText: () => Promise.resolve(window.__pasteCode)
        } });
      });
      const page = await context.newPage();
      await useNativeEditor(page);
      const code = page.locator('#code');
      const saved = () => page.waitForFunction(() => document.querySelector('#draft-status').textContent === 'Сохранено');
      await page.goto(url);
      assert(await page.locator('#expert-tools').isHidden());
      await code.fill('<h1>Простой черновик</h1>');
      await saved();
      await page.reload();
      await page.waitForFunction(() => document.querySelector('#code').value === '<h1>Простой черновик</h1>');
      assert(await page.locator('#expert-tools').isHidden());

      await page.locator('#paste').click();
      await page.waitForFunction(() => document.querySelector('#code').value === '<h1>Вставленный код</h1>');
      assert(await page.locator('#replace-dialog').isHidden());
      await saved();
      await page.locator('#expert-toggle').click();
      await page.locator('#expert-tools').waitFor({ state: 'visible' });
      assert.equal(await code.inputValue(), '<h1>Вставленный код</h1>');
      assert(await page.locator('#import').isVisible());

      const chooser = page.waitForEvent('filechooser');
      await page.locator('#import').click();
      await (await chooser).setFiles({ name: 'new.html', mimeType: 'text/html', buffer: Buffer.from('<h1>Импорт</h1>') });
      await page.locator('#replace-dialog').waitFor({ state: 'visible' });
      await page.locator('#replace-dialog button[value="cancel"]').click();
      await page.locator('#replace-dialog').waitFor({ state: 'hidden' });
      assert.equal(await code.inputValue(), '<h1>Вставленный код</h1>');
      const chooserAgain = page.waitForEvent('filechooser');
      await page.locator('#import').click();
      await (await chooserAgain).setFiles({ name: 'new.html', mimeType: 'text/html', buffer: Buffer.from('<h1>Импорт</h1>') });
      await page.locator('#replace-dialog').waitFor({ state: 'visible' });
      await page.locator('#replace-dialog button[value="replace"]').click();
      await page.waitForFunction(() => document.querySelector('#code').value === '<h1>Импорт</h1>');
      await saved();

      await page.locator('#paste').click();
      await page.locator('#replace-dialog').waitFor({ state: 'visible' });
      await page.locator('#replace-dialog button[value="cancel"]').click();
      await page.locator('#replace-dialog').waitFor({ state: 'hidden' });
      assert.equal(await code.inputValue(), '<h1>Импорт</h1>');
      await page.locator('#paste').click();
      await page.locator('#replace-dialog').waitFor({ state: 'visible' });
      await page.locator('#replace-dialog button[value="replace"]').click();
      await page.waitForFunction(() => document.querySelector('#code').value === '<h1>Вставленный код</h1>');
      await saved();
      await page.reload();
      await page.waitForFunction(() => document.querySelector('#code').value === '<h1>Вставленный код</h1>');
      assert(await page.locator('#expert-tools').isVisible());

      await page.locator('#expert-toggle').click();
      await page.locator('#expert-tools').waitFor({ state: 'hidden' });
      await code.fill('<h1>Изменено в простом</h1>');
      await saved();
      await page.reload();
      await page.waitForFunction(() => document.querySelector('#code').value === '<h1>Изменено в простом</h1>');
      assert(await page.locator('#expert-tools').isHidden());
      await page.locator('#expert-toggle').click();
      await page.locator('#expert-tools').waitFor({ state: 'visible' });
      assert.equal(await code.inputValue(), '<h1>Изменено в простом</h1>');
      console.log(`${engine} ${new URL(url).protocol} shared draft and expert-only controls passed.`);
    } finally {
      await context.close();
    }

    const blockedContext = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true });
    try {
      await blockedContext.addInitScript(() => {
        Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
      });
      const blockedPage = await blockedContext.newPage();
      await useNativeEditor(blockedPage);
      await blockedPage.goto(url);
      await blockedPage.locator('#activity-summary').getByText('Автосохранение недоступно.', { exact: false }).waitFor();
      await blockedPage.locator('#code').fill('<h1>Без хранилища</h1>');
      assert(await blockedPage.locator('#activity-toggle').isVisible());
      assert.match(await blockedPage.locator('#activity-summary').innerText(), /Автосохранение недоступно/);
      await blockedPage.locator('#run').click();
      await blockedPage.locator('#preview iframe').waitFor();
      await blockedPage.locator('#run').click();
      await blockedPage.locator('#activity-toggle').click();
      assert.match(await blockedPage.locator('#draft-warning').innerText(), /Сохраните код HTML-файлом/);
      await blockedPage.locator('#activity-close').click();
      assert(await blockedPage.locator('#save').isEnabled());
      await blockedPage.locator('#expert-toggle').click();
      await blockedPage.locator('#expert-tools').waitFor({ state: 'visible' });
      assert.equal(await blockedPage.locator('#draft-status').innerText(), 'Не сохраняется');
      assert.equal(await blockedPage.locator('#code').inputValue(), '<h1>Без хранилища</h1>');
      assert(await blockedPage.locator('#import').isEnabled());
    } finally {
      await blockedContext.close();
    }

    // CodeMirror must handle the real clipboard payload when scripted reading
    // fails. Replacing the whole selection must archive exactly one snapshot.
    const manual = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    try {
      await manual.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: { readText: async () => { throw new Error('denied'); } }
      }));
      await manual.goto(url);
      await manual.waitForFunction(() => !document.querySelector('#code').disabled);
      const content = manual.locator('#alternative-editor .cm-content');
      await content.fill('Исходник');
      const paste = async value => {
        await manual.locator('#paste').click();
        await manual.locator('#activity-summary').getByText(/Буфер недоступен/).waitFor();
        await content.evaluate((el, text) => {
          const transfer = new DataTransfer();
          transfer.setData('text/plain', text);
          el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
        }, value);
      };
      await paste('  ');
      assert.equal(await manual.inputValue('#code'), 'Исходник');
      await paste('Замена');
      assert.equal(await manual.inputValue('#code'), 'Замена');
      await manual.locator('#expert-toggle').click();
      await manual.locator('#history-open').click();
      assert.equal(await manual.locator('.history-entry').count(), 1);
      await manual.getByRole('button', { name: 'Вернуть версию' }).click();
      await manual.locator('#replace-dialog button[value="replace"]').click();
      await manual.waitForFunction(() => document.querySelector('#code').value === 'Исходник');
      console.log(`${engine} ${new URL(url).protocol} CodeMirror manual paste and persistent draft warning passed.`);
    } finally {
      await manual.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
