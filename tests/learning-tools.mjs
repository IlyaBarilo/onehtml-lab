import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';
import { useNativeEditor } from './native-editor.mjs';

const url = new URL('../onehtml-lab.html', import.meta.url).href;
const requested = process.argv.find(arg => arg.startsWith('--engines='))?.split('=')[1];
const source = '<!doctype html><style>\n/* #test{color:#000} */\n' +
  'main > button, .badge { background: #3276de; width: 144px; height: 54px }\n' +
  '.other { color:#eee }\n@media (min-width:5000px){main > button, .badge {color:#eee}}</style>\n' +
  '<main><button id="test" style="border-radius: 12px">Проверить</button>' +
  '<canvas width="90" height="50"></canvas><p>Первый</p><p>Второй</p></main>' +
  '<script>const speed = 5; const delay = 20 * 10; const size = "300";\n' +
  'const markup = \'<button id="test">Копия</button>\';' +
  'document.querySelector("main").insertAdjacentHTML("beforeend","<b id=dynamic>Новый</b>");' +
  'const button = document.querySelector("#test");button.textContent = "Шаг " + speed;' +
  'button.onclick = () => { localStorage.setItem("test", "trial"); button.textContent = "Нажато"; };' +
  'window.oldResult = localStorage.getItem("test");</script>';

async function checkStudy(page, width) {
  const click = id => page.locator('#' + id).click();
  const code = page.locator('#code');
  const selected = () => code.evaluate(field => field.value.slice(field.selectionStart, field.selectionEnd));
  const setCode = value => code.evaluate((field, value) => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  await setCode(source);
  const preview = page.frameLocator('#preview iframe');
  const trial = page.frameLocator('#trial-stage iframe');
  const option = async label => {
    const value = await page.locator('#trial-parameter option').filter({ hasText: label }).first().getAttribute('value');
    await page.selectOption('#trial-parameter', value);
  };
  async function pick(selector) {
    await page.waitForFunction(() => !document.querySelector('#preview-pick').disabled);
    await click('preview-pick');
    await page.waitForFunction(() => document.querySelector('#preview-pick').getAttribute('aria-busy') === 'false');
    const target = preview.locator(selector);
    if (width === 320) await target.tap();
    else await target.click();
    await click('picker-code');
    await page.locator('#study-source').waitFor();
    assert(await page.locator('#study-dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
  }
  await click('run');
  await pick('#dynamic');
  assert.match(await page.innerText('#study-note'), /однозначно/);
  assert.equal(await page.locator('[data-study-link]').count(), 0);
  await click('study-close');
  await pick('canvas');
  assert.match(await page.innerText('#study-note'), /всё поле Canvas/);
  assert.match(await page.innerText('#study-links'), /HTML · <canvas>/);
  await click('study-close');
  await pick('p:nth-of-type(2)');
  await page.locator('[data-study-link]').first().click();
  assert.equal(await selected(), '<p>');
  assert.equal(await code.evaluate(el => el.selectionStart), source.indexOf('<p>Второй'));
  await click('run');
  await pick('#test');
  const links = page.locator('#study-links button');
  assert.equal(await links.count(), 3, await page.innerText('#study-links'));
  await links.filter({ hasText: 'main > button' }).click();
  assert.equal(await selected(), 'main > button, .badge { background: #3276de; width: 144px; height: 54px }');
  await click('run');
  await pick('#test');
  await links.filter({ hasText: 'HTML' }).click();
  assert.equal(await selected(), '<button id="test" style="border-radius: 12px">');
  await click('run');
  await pick('#test');
  await click('study-try');
  assert.equal(await page.locator('#trial-stage iframe').count(), 0);
  assert.doesNotMatch(await page.textContent('#trial-parameter'), /delay|size|other/);
  await option('style · border-radius');
  await page.fill('#trial-number', '20');
  await option('background');
  await page.locator('#trial-color').evaluate(el => {
    el.value = '#ff8800';
    el.dispatchEvent(new Event('input'));
  });
  await option('JS · speed');
  await page.fill('#trial-number', '8');
  await click('trial-start');
  await trial.getByText('Шаг 8', { exact: true }).waitFor();
  assert.equal(await page.getAttribute('#trial-stage iframe', 'sandbox'), 'allow-scripts');
  const button = trial.locator('#test');
  assert.deepEqual(await button.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.backgroundColor, style.borderRadius];
  }), ['rgb(255, 136, 0)', '20px']);
  assert(await page.locator('#study-dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
  await button.click();
  await trial.getByText('Нажато').waitFor();
  assert.equal(await code.inputValue(), source);
  assert.equal(await preview.locator('#test').textContent(), 'Шаг 5');
  await click('trial-reset');
  await trial.getByText('Шаг 5').waitFor();
  assert(await page.isDisabled('#trial-apply'));
  await page.fill('#trial-number', '9');
  await trial.getByText('Шаг 9').waitFor();
  await click('study-close');
  await page.locator('#trial-stage iframe').waitFor({ state: 'detached' });
  assert.equal(await code.inputValue(), source);
  await click('run');
  await click('run');
  await preview.locator('#test').waitFor();
  assert.equal(await preview.locator('#test').evaluate(() => window.oldResult), null);
  await click('run');
  await click('edit-open');
  await click('study-open');
  await option('JS · speed');
  await page.fill('#trial-number', '-3');
  assert(await page.isDisabled('#trial-apply'));
  await page.fill('#trial-number', '7');
  await option('width');
  await page.fill('#trial-number', '165');
  await click('trial-apply');
  assert.equal(await code.inputValue(), source.replace('144px', '165px').replace('speed = 5', 'speed = 7'));
  await click('edit-quick-undo');
  assert.equal(await code.inputValue(), source, 'All trial changes are one edit');
  await click('edit-open');
  await click('study-open');
  await option('JS · speed');
  await page.fill('#trial-number', '12');
  await setCode('<h1>Новая версия</h1>');
  await click('trial-apply');
  assert.equal(await code.inputValue(), '<h1>Новая версия</h1>');
  assert.match(await page.innerText('#trial-status'), /изменился/);
  await click('study-close');
  await click('edit-close');
}

async function checkMiniExamples(page) {
  const click = id => page.locator('#' + id).click();
  const preview = page.frameLocator('#preview iframe');
  await click('examples-open');
  await page.fill('#example-search', 'Поймай');
  await click('mini-examples');
  assert.equal(await page.locator('.example-card').count(), 6);
  await click('mini-examples');
  assert.equal(await page.inputValue('#example-search'), 'Поймай');
  await click('mini-examples');
  await page.fill('#example-search', 'свайп');
  assert.equal(await page.locator('.example-card').count(), 1);
  await page.fill('#example-search', '');
  for (const id of ['timer','score','drag','motion','sound','swipe']) {
    const card = page.locator('[data-example-id="mini-' + id + '"]');
    assert.equal(await card.locator('.example-offline').textContent(), 'Без сети');
    await card.locator('.example-task-toggle').click();
    assert.equal(await card.locator('.example-task-check').count(), 2);
    await card.locator('summary').first().click();
    assert(await card.locator('details p').first().isVisible());
    await card.locator('.example-open-copy').click();
    await page.locator('#replace-dialog [value=replace]').click();
    const original = (await readFile(new URL('../src/examples/mini-' + id + '.html', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
    await page.waitForFunction(value => document.querySelector('#code').value === value, original);
    await click('edit-open');
    assert(await page.locator('#code-guide').isVisible());
    assert.equal(await page.locator('[data-guide-part]:disabled').count(), 0, id);
    await click('edit-close');
    await click('run');
    await preview.locator('main').waitFor();
    assert(await preview.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (id === 'timer') {
      await preview.locator('#start').click();
      await preview.locator('#seconds').getByText('9', {exact:true}).waitFor();
      await preview.locator('#start').click();
      assert.equal(await preview.locator('#status').innerText(), 'Пауза');
      await preview.locator('#reset').click();
      assert.equal(await preview.locator('#seconds').innerText(), '10');
    } else if (id === 'score') {
      await preview.locator('#star').click();
      assert.equal(await preview.locator('#score').innerText(), '5');
      await preview.locator('#reset').click();
      assert.equal(await preview.locator('#score').innerText(), '0');
    } else if (id === 'motion') {
      const orbit = preview.locator('#orbit');
      const state = () => orbit.evaluate(el => getComputedStyle(el).animationPlayState);
      const before = await state();
      await preview.locator('#pause').click();
      assert.notEqual(await state(), before);
    } else if (id === 'sound') {
      const tone = preview.locator('#play');
      const supported = await tone.evaluate(() => Boolean(window.AudioContext || window.webkitAudioContext));
      await tone.click();
      if (supported) {
        const frame = await (await page.locator('#preview iframe').elementHandle()).contentFrame();
        await frame.waitForFunction(() => audio?.state === 'running');
        assert.equal(await preview.locator('#note').innerText(), '440 Гц');
      } else {
        assert.match(await preview.locator('#note').innerText(), /440 Гц · звук недоступен/);
      }
    } else {
      const target = preview.locator(id === 'swipe' ? '#card' : '#piece');
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + (id === 'swipe' ? -90 : 60), y, {steps: 6});
      await page.mouse.up();
      if (id === 'swipe') {
        assert.match(await target.innerText(), /Лес/);
        await preview.locator('#prev').click();
        assert.match(await target.innerText(), /Море/);
      } else {
        const left = await target.evaluate(el => el.offsetLeft);
        assert(left > 50);
        await target.press('ArrowLeft');
        assert.equal(await target.evaluate(el => el.offsetLeft), left - 12);
      }
    }
    await click('run');
    assert.equal(await page.inputValue('#code'), original);
    await click('examples-open');
    assert(await card.locator('[data-lesson-prompt]').first().isEnabled());
  }
}

for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  if (requested && requested !== name) continue;
  const browser = await engine.launch();
  try {
    for (const width of [320, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: width === 320 ? 568 : 800 }, hasTouch: width === 320 });
      page.setDefaultTimeout(7500);
      const errors = [], external = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route(/^https?:/, route => { external.push(route.request().url()); return route.abort(); });
      if (width === 1280) await useNativeEditor(page);
      await page.goto(url);
      await page.waitForFunction(() => !document.querySelector('#code').disabled);
      assert(await page.isHidden('#mini-examples') && await page.isHidden('#study-open'));
      await page.click('#expert-toggle');
      if (width === 1280) await page.click('#theme-toggle');
      await checkStudy(page, width);
      await checkMiniExamples(page);
      assert.deepEqual(errors, []);
      assert.deepEqual(external, []);
      console.log(name, width, 'HTML/CSS links, isolated trial, undo, six offline examples and tasks passed');
      await page.close();
    }
  } finally { await browser.close(); }
}
