import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const releaseMatch = args.length === 1 ? /^--release-tag=(v\d+(?:\.\d+){0,3})$/.exec(args[0]) : null;
if (args.length && !releaseMatch) throw new Error('Use: node build.mjs [--release-tag=v1.2.3]');
const releaseTag = releaseMatch?.[1];
const releaseVersion = releaseTag?.slice(1);
let template = await readFile(join(root, 'src/template.html'), 'utf8');
template = template.replace(/^([ \t]*)<!-- APP_VERSION -->\r?\n/m, (_, indent) =>
  releaseVersion ? `${indent}<span class="app-version" aria-label="Версия ${releaseVersion}">${releaseVersion}</span>\n` : '');
const appIcon = await readFile(join(root, 'src/icons/app.svg'), 'utf8');
template = template.replace('<!-- APP_FAVICON -->', `data:image/svg+xml,${encodeURIComponent(appIcon)}`);
for (const name of ['app', 'paste', 'clear', 'save', 'share', 'play', 'stop', 'expert', 'network-on', 'network-off', 'storage-on', 'storage-off', 'import', 'compare', 'history', 'library-out', 'expand', 'edit', 'split', 'diagnostics']) {
  const icon = await readFile(join(root, 'src/icons', name + '.svg'), 'utf8');
  template = template.replace(`<!-- ICON:${name} -->`, () => icon.trim());
}
// Compact only spacing at rule and declaration boundaries. Keep strings,
// escapes, comments, selector combinators and spaces inside values intact.
const css = (await Promise.all(['styles.css', 'library-ui.css', 'panel-ui.css', 'ai-ui.css']
  .map(name => readFile(join(root, 'src', name), 'utf8')))).join('\n')
  .replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|[ \t]*([{}])[ \t]*|(;)[ \t]+/g,
    (token, brace, separator) => brace || separator || token);
const files = ['format.js', 'vendor/codemirror.bundle.js', 'game-storage.js', 'library-bundle.js', 'p5-source.js', 'library-additions.js', 'library-modules.js', 'library-portable.js', 'media-models.js', 'media-assets.js', 'media-prompts.js', 'media-images.js', 'quality.js', 'sandbox.js', 'exporter.js', 'library-extract.js', 'draft.js', 'compare.js', 'comparison-game.js', 'workspace.js', 'syntax.js', 'editor.js', 'alternative-editor.js', 'desktop.js', 'readiness.js', 'diagnostics.js', 'library-preparation.js', 'library-ui.js', 'panel-ui.js', 'ai-profiles.js', 'ai-prompts.js', 'ai-session.js', 'preview-picker.js', 'learning.js', 'example-lessons.js', 'code-guide.js', 'app.js'];
const exampleFiles = [
  { id: 'mini-timer', category: 'mini', platform: 'all', title: 'Таймер', description: 'Обратный отсчёт, пауза и сброс.' },
  { id: 'mini-score', category: 'mini', platform: 'all', title: 'Счёт и очки', description: 'Зарабатывайте очки нажатием на звезду.' },
  { id: 'mini-drag', category: 'mini', platform: 'all', title: 'Перетаскивание', description: 'Двигайте фишку по полю и следите за координатами.' },
  { id: 'mini-motion', category: 'mini', platform: 'all', title: 'Анимация', description: 'Управляйте движением спутника по орбите.' },
  { id: 'mini-sound', category: 'mini', platform: 'all', title: 'Звук', description: 'Меняйте высоту ноты и время её звучания.' },
  { id: 'mini-swipe', category: 'mini', platform: 'all', title: 'Свайпы', description: 'Листайте карточки жестом или кнопками.' },
  { id: 'catch-circle', platform: 'mobile', title: 'Поймай круг', description: 'Касайтесь цели на всём экране.' },
  { id: 'memory', platform: 'mobile', title: 'Найди пару', description: 'Открывайте пары касанием карточек.' },
  { id: 'reaction', platform: 'mobile', title: 'Проверь реакцию', description: 'Коснитесь экрана после смены цвета.' },
  { id: 'interactive-poster', category: 'media', platform: 'mobile', title: 'Интерактивная афиша', description: 'Анимация, программа мероприятия и смена темы.' },
  { id: 'pixi-poster', category: 'media', platform: 'all', title: 'Афиша: Canvas и PixiJS', description: 'Одна композиция, маска изображения и движение. Перетаскивайте изображение и сравнивайте способы отрисовки.' },
  { id: 'generative-art', category: 'media', platform: 'all', title: 'Живая композиция: Canvas и p5.js', description: 'Линии, палитры и касания. Сравните API браузера и библиотеку генеративной графики.' },
  { id: 'model-exhibit', category: 'media', platform: 'all', title: 'Экспонат: model-viewer', description: 'Карточка GLB-модели: камера, подписи и анимация.' },
  { id: 'virtual-exhibition', category: 'media', platform: 'all', title: 'Виртуальная выставка: A-Frame', description: 'Три работы, свет и осмотр пространства касаниями или мышью.' },
  { id: 'physics-comparison', category: 'media', platform: 'all', title: 'Сравнение 3D-физики', description: 'Одна башня: cannon-es, Rapier и Havok. Масса, трение, отскок и FPS.' },
  { id: 'branching-story', category: 'media', platform: 'mobile', title: 'История с выбором', description: 'Развилки, разные окончания и возврат к выбору.' },
  { id: 'interactive-infographic', category: 'media', platform: 'mobile', title: 'Интерактивная инфографика', description: 'Данные, диаграмма и пояснения по нажатию.' },
  { id: 'sound-panel', category: 'media', platform: 'all', title: 'Звуковая панель', description: 'Четыре синтезируемых звука, формы и цвета. Работает без внешних ресурсов.' },
  { id: 'music-lab', category: 'media', platform: 'all', title: 'Музыкальный пульт: Web Audio и Tone.js', description: 'Одна мелодия, четыре инструмента, темп и эхо. Сравните звук браузера с музыкальной библиотекой.' },
  { id: '3d-showcase', category: 'media', platform: 'all', title: '3D-витрина', description: 'Лампа, материалы, свет и тени. Three.js r160 можно встроить при сохранении.' },
  { id: 'glb-model', category: 'media', platform: 'all', title: '3D-модель GLB', description: 'Спутник с текстурой и анимацией. Вращение касанием или мышью, масштаб и скачивание модели.' },
  { id: '3d-physics', category: 'media', platform: 'all', title: '3D-физика: башня и шар', description: 'Сбивайте башню шаром. Three.js рисует, cannon-es рассчитывает падение, вращение, трение и отскок.' },
  { id: 'snake', platform: 'desktop', title: 'Змейка', description: 'Управляйте стрелками или WASD.' },
  { id: 'falling-stars', platform: 'desktop', title: 'Лови звёзды', description: 'Двигайте платформу мышью.' },
  { id: 'space-reaction', platform: 'desktop', title: 'Реакция на пробел', description: 'Нажмите пробел после сигнала.' },
  { id: 'performance-libraries', category: 'tests', platform: 'all', title: 'Тест работы библиотек', description: 'Canvas, WebGL, SVG, HTML/CSS, звук и движки. Общая сцена сравнения, нагрузка до 10 000 объектов, FPS и пояснения.' },
  { id: 'snake3d-turns', category: 'fix', platform: 'mobile', title: 'Змейка 3D: повороты', description: 'Первый ответ ИИ: повороты влево и вправо перепутаны.' },
  { id: 'snake3d-rewrite', category: 'fix', platform: 'mobile', title: 'Змейка 3D: после правки', description: 'Следующий ответ ИИ: игра переписана, камера смотрит сквозь голову.' }
];
const examples = await Promise.all(exampleFiles.map(async entry => {
  let code = (await readFile(join(root, 'src/examples', entry.id + '.html'), 'utf8')).replace(/\r\n/g, '\n');
  if (['glb-model', 'model-exhibit'].includes(entry.id)) code = code.replace('data-model-src="satellite.glb"', `data-model-src="data:model/gltf-binary;base64,${(await readFile(join(root,'src/examples/satellite.glb'))).toString('base64')}"`);
  return { ...entry, code };
}));
const toneLicense = (await readFile(join(root, 'src/vendor/tone-LICENSE.txt'), 'utf8')).trim().replace(/\r\n?/g, '\n');
const pixiLicense = (await readFile(join(root, 'src/vendor/pixi-LICENSE.txt'), 'utf8')).trim().replace(/\r\n?/g, '\n');
const addedLicenses = Object.fromEntries(await Promise.all([['p5@2.3.4','p5'],['@babylonjs/havok@1.3.14','havok'],['@google/model-viewer@4.4.0','model-viewer'],['aframe@1.8.0','aframe']].map(async ([key,name]) => [key,(await readFile(join(root, 'src/vendor', name+'-LICENSE.txt'), 'utf8')).trim().replace(/\r\n?/g,'\n')])));
const p5Manifest = JSON.parse(await readFile(join(root, 'src/vendor/p5-source-2.3.4.json'), 'utf8'));
// One raw LZ4 block for the UTF-8 catalogue. Only the small decoder ships.
// Four-byte matches share a 64 KiB window across consecutive examples.
function packExamples(input) {
  const last = new Map(), output = [];
  function extra(length) {
    if (length < 15) return;
    for (length -= 15; length >= 255; length -= 255) output.push(255);
    output.push(length);
  }
  let start = 0;
  function literals(end, match = 0) {
    const length = end - start;
    output.push((Math.min(length, 15) << 4) | Math.min(match, 15));
    extra(length);
    for (let i = start; i < end; i++) output.push(input[i]);
  }
  // Leave the final five bytes literal and begin the last match at least
  // twelve bytes before the end, as required by the block format.
  for (let i = 0; i <= input.length - 12; i++) {
    const key = input.readUInt32LE(i), previous = last.get(key);
    last.set(key, i);
    if (i < start || previous === undefined || i - previous > 65535) continue;
    let length = 4;
    while (i + length < input.length - 5 && input[previous + length] === input[i + length]) length++;
    literals(i, length - 4);
    const offset = i - previous;
    output.push(offset & 255, offset >> 8);
    extra(length - 4);
    start = i + length;
  }
  literals(input.length);
  return Buffer.from(output).toString('base64');
}

function unpackExamples(data, size) {
  const input = atob(data), output = new Uint8Array(size);
  let pos = 0, end = 0;
  const byte = () => input.charCodeAt(pos++);
  function length(n) {
    if (n === 15) {
      let next;
      do { next = byte(); n += next; } while (next === 255);
    }
    return n;
  }
  while (pos < input.length) {
    const token = byte(), count = length(token >> 4);
    for (let i = 0; i < count; i++) output[end++] = byte();
    if (pos === input.length) break;
    const offset = byte() | (byte() << 8), match = length(token & 15) + 4;
    if (!offset || offset > end || end + match > size) throw Error('Invalid example block');
    for (let i = 0; i < match; i++, end++) output[end] = output[end - offset];
  }
  if (end !== size) throw Error('Incomplete example block');
  return new TextDecoder('utf-8', { fatal: true }).decode(output);
}

const exampleText = JSON.stringify(examples);
const exampleBytes = Buffer.from(exampleText);
const packed = packExamples(exampleBytes);
if (unpackExamples(packed, exampleBytes.length) !== exampleText) throw Error('Example round trip failed');
const script = '(function () {\n"use strict";\n'
  + `${unpackExamples.toString()}\nconst examples = JSON.parse(unpackExamples('${packed}', ${exampleBytes.length}));\n`
  + (await Promise.all(files.map(name => readFile(join(root, 'src', name), 'utf8')))).join('\n').replace('/* TONE_LICENSE */ null', () => JSON.stringify(toneLicense)).replace('/* PIXI_LICENSE */ null', () => JSON.stringify(pixiLicense)).replace('/* ADDED_LICENSES */ null', () => JSON.stringify(addedLicenses)).replace('/* P5_SOURCE_MANIFEST */ null', () => JSON.stringify(p5Manifest)) + '\n})();';
const license = (await readFile(join(root, 'LICENSE'), 'utf8')).trim();
const html = template.replace('/* APP_STYLES */', () => css.replace(/<\/style/gi, '<\\/style'))
  .replace('/* APP_SCRIPT */', () => script.replace(/<\/script/gi, '<\\/script'))
  .replace('<!doctype html>', `<!doctype html>\n<!--\n${license}\n-->`)
  .replace(/\r?\n/g, '\r\n');
await writeFile(join(root, 'onehtml-lab.html'), html, 'utf8');
console.log(`Built onehtml-lab.html (${Buffer.byteLength(html)} bytes)${releaseTag ? ` for ${releaseTag}` : ''}; no runtime dependencies.`);
