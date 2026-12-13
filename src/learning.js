// Read locations from the editor's syntax tree, never from offsets supplied
// by the preview. The running DOM can contain nodes that do not exist here.
function studySource(source, element, rules) {
  const links = [], parameters = [], candidates = [];
  if (source.length > 500000) return { links, parameters, note: 'Файл слишком большой для разбора. Используйте поиск в редакторе.' };
  const parser = OneHTMLCodeMirror.html().language.parser;
  const tree = parser.parse(source);
  const text = node => source.slice(node.from, node.to);
  const line = pos => source.slice(0, pos).split('\n').length;
  const paths = new Map(), siblings = new Map();
  const bodyPath = path => path.replace(/^html:nth-of-type\(1\) > /, '').replace(/^body:nth-of-type\(1\) > /, '');
  const selectorKey = selector => selector.trim().replace(/\s*([,>+~])\s*/g, '$1').replace(/\s+/g, ' ');
  const occurrences = new Map();
  const matched = new Set(rules.map(row => row.occurrence + ':' + row.index + ':' + selectorKey(row.selector)));
  let styleIndex = -1;
  function link(label, node) {
    links.push({ label, line: line(node.from), start: node.from, end: node.to });
  }
  function parameter(label, from, raw, unit = '', priority = 1) {
    if (parameters.length >= 100 || (!raw.startsWith('#') && (Number(raw) > 100000 || Number(raw) < 0.001))) return;
    parameters.push({ label, from, to: from + raw.length, line: line(from), raw, unit, priority });
  }
  function declarations(block, label, offset = 0, priority = 1) {
    if (!block) return;
    for (const node of block.getChildren('Declaration')) {
      const start = node.from + offset;
      const value = source.slice(start, node.to + offset);
      const [prefix, property, raw, unit] = /^([\w-]+)\s*:\s*(#[\da-f]{6}|#[\da-f]{3}|(?:\d*\.)?\d+)(px|rem|em|%|s|ms|vw|vh)?(?=\s*(?:!important)?\s*$)/i.exec(value) || [];
      if (!prefix) continue;
      if (raw.startsWith('#')) {
        if (unit || !/^(?:--.+|[\w-]*color|background|fill|stroke)$/i.test(property)) continue;
      } else if (!unit || !/^(?:--.+|(?:min-|max-)?(?:width|height)|font-size|border-radius|(?:animation|transition)-(?:duration|delay)|(?:row-|column-)?gap)$/i.test(property)) continue;
      const firstChoice = /^(?:background|color|background-color|animation-duration|font-size)$/i.test(property);
      parameter(label + ' · ' + property, start + prefix.lastIndexOf(raw), raw, unit, priority + (firstChoice ? 0 : 1));
    }
  }
  function inlineStyle(attr, label, priority) {
    const value = attr.getChild('AttributeValue') || attr.getChild('UnquotedAttributeValue');
    if (!value || value.to - value.from > 4096) return;
    const quoted = value.name === 'AttributeValue';
    const start = value.from + Number(quoted);
    const css = source.slice(start, value.to - Number(quoted));
    const prefix = '<style>x{';
    const wrapped = parser.parse(prefix + css + '}</style>');
    wrapped.iterate({ enter(node) {
      if (node.name === 'RuleSet') {
        declarations(node.node.getChild('Block'), label, start - prefix.length, priority);
        return false;
      }
    } });
  }
  tree.iterate({ enter(ref) {
    if (ref.name === 'Element') {
      const opening = ref.node.firstChild, name = opening?.getChild('TagName');
      if (!name) return;
      const tag = text(name).toLowerCase();
      if (tag === 'style') styleIndex++;
      if (tag === 'template' || tag === 'noscript') return false;
      const attributes = opening.getChildren('Attribute');
      const attribute = key => attributes.find(attr => attr.firstChild && text(attr.firstChild).toLowerCase() === key);
      if (tag === 'script' && (attribute('data-onehtml-library') || attribute('src'))) return false;
      const style = attribute('style');
      if (!element) {
        if (style && parameters.length < 100) inlineStyle(style, tag + ' · style', 1);
        return;
      }
      const parent = ref.node.parent, base = parent.name === 'Element' ? paths.get(parent.from) : '';
      const key = parent.name + ':' + parent.from + ':' + tag, index = (siblings.get(key) || 0) + 1;
      siblings.set(key, index);
      const path = ((base ? base + ' > ' : '') + tag + ':nth-of-type(' + index + ')').slice(-700);
      paths.set(ref.from, path);
      if (tag !== element.tag) return;
      const attrs = scriptAttributes(source.slice(name.to, opening.to - 1));
      const id = decodeScriptUrl(attrs.get('id')?.value || '');
      if (id !== element.id) return;
      if (!id && (bodyPath(element.path) !== bodyPath(path) ||
        decodeScriptUrl(attrs.get('class')?.value || '').replace(/\s+/g, ' ') !== element.classes)) return;
      const content = opening.nextSibling;
      if (!id && element.text && content?.name === 'Text' && content.nextSibling?.name === 'CloseTag' &&
        decodeScriptUrl(text(content)).replace(/\s+/g, ' ').slice(0, 240) !== element.text) return;
      candidates.push({ opening, style });
    } else if (ref.name === 'RuleSet') {
      const block = ref.node.getChild('Block');
      if (!block) return;
      const selector = source.slice(ref.from, block.from).trim();
      if (element) {
        const key = styleIndex + ':' + selectorKey(selector);
        const occurrence = occurrences.get(key) || 0;
        occurrences.set(key, occurrence + 1);
        if (!matched.has(occurrence + ':' + key)) return;
      }
      const label = selector.slice(0, 60);
      if (element && links.length < 40) link('CSS · ' + label, ref.node);
      const priority = element && element.id && selector.includes('#' + element.id) ? 1
        : /^[.#]/.test(selector) ? 3 : 5;
      declarations(block, label, 0, priority);
    } else if (ref.name === 'VariableDeclaration') {
      // Only a single literal in a top-level declaration, never an expression,
      // string of code, loop counter, vendored library or function body.
      if (ref.node.parent.name !== 'Script' || ref.to - ref.from > 160) return;
      const value = text(ref);
      const match = /^(?:const|let|var)\s+([a-z_$][\w$]*)\s*=\s*(?:(['"])(#[\da-f]{3}(?:[\da-f]{3})?)\2|(\d+(?:\.\d+)?))\s*;?$/i.exec(value);
      if (!match) return;
      const [, name, , color, number] = match;
      if (!color && !/(?:speed|duration|delay|interval|size|width|height|radius|threshold|step|points|frequency|timeLimit|seconds)(?:Ms|Px|Hz)?$/i.test(name)) return;
      const raw = color || number;
      parameter('JS · ' + name, ref.from + value.lastIndexOf(raw), raw, '', element ? 7 : 0);
    }
  } });
  if (candidates.length === 1) {
    const { opening, style } = candidates[0];
    link('HTML · <' + element.tag + '>', opening);
    if (style) {
      link('CSS · style', style);
      inlineStyle(style, 'style', 0);
    }
    links.sort((a, b) => Number(b.label.startsWith('HTML')) - Number(a.label.startsWith('HTML')));
  }
  const note = [];
  if (element) {
    if (element.tag === 'canvas') note.push('Выбрано всё поле Canvas. Отдельные нарисованные объекты не имеют своих HTML-тегов.');
    if (candidates.length !== 1) note.push('Не удалось однозначно найти тег. Элемент мог быть создан или изменён скриптом.');
    if (!links.some(item => item.label.startsWith('CSS'))) note.push('Связанных стилей в этом HTML не найдено.');
    if (links.length) note.push('Нажмите на строку, чтобы выделить код.');
  }
  parameters.sort((a, b) => a.priority - b.priority || a.from - b.from);
  return { links, parameters, note: note.join(' ') };
}

// The trial keeps its own edits, frame and generation. No trial frame is
// registered as a game storage writer or as the main preview.
const studyDialog = document.querySelector('#study-dialog');
const studyPart = id => studyDialog.querySelector('#' + id);
const trialChoice = studyPart('trial-parameter');
const trialSlider = studyPart('trial-slider');
const trialNumber = studyPart('trial-number');
const trialColor = studyPart('trial-color');
const trialStage = studyPart('trial-stage');
const trialStatus = studyPart('trial-status');
let study = null;

function clearTrial() {
  if (!study) return;
  clearTimeout(study.timer);
  study.revision++;
  study.started = false;
  study.frame?.remove();
  study.frame = null;
  studyPart('trial-start').hidden = false;
}

function studyCurrent(session) {
  return study === session && studyDialog.open && expertMode && !modeBusy && !readingClipboard &&
    codeField.value === session.source && sameDraftContext(session.context);
}

function showStudyLinks() {
  clearTrial();
  studyPart('study-title').textContent = 'Код элемента';
  studyPart('study-source').hidden = false;
  studyPart('study-trial').hidden = true;
  studyPart('study-try').disabled = !study.parameters.length;
  studyPart('study-note').textContent = study.note + (!study.parameters.length ? ' Для эксперимента нет подходящих значений.' : '');
  studyDialog.scrollTop = 0;
}

function openStudy(element = null, rules = []) {
  if (!expertMode || modeBusy || readingClipboard || studyDialog.open || !codeField.value.trim()) return;
  clearTrial();
  const source = codeField.value;
  let analysis;
  try { analysis = studySource(source, element, rules); }
  catch { analysis = { links: [], parameters: [], note: 'Не удалось разобрать код. Используйте поиск.' }; }
  study = { source, context: currentDraftContext(), element, ...analysis, changes: new Map(), revision: 0 };
  const links = studyPart('study-links');
  links.replaceChildren();
  studyPart('study-element').textContent = element ? pickedElementTitle(element) : '';
  for (const [index, item] of study.links.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.studyLink = index;
    button.textContent = item.label + ' · строка ' + formatUIInteger(item.line);
    links.append(button);
  }
  trialChoice.replaceChildren();
  for (const [index, item] of study.parameters.entries()) {
    trialChoice.add(new Option(item.label + ' · стр. ' + formatUIInteger(item.line), String(index)));
  }
  if (element) showStudyLinks();
  else showTrial();
  studyDialog.showModal();
}

function showTrial() {
  studyPart('study-title').textContent = 'Эксперимент на копии';
  studyPart('study-source').hidden = true;
  studyPart('study-trial').hidden = false;
  studyPart('study-back').hidden = !study.element;
  const empty = !study.parameters.length;
  studyPart('trial-tools').hidden = trialStage.hidden = studyPart('trial-apply').hidden = studyPart('trial-reset').hidden = empty;
  if (empty) {
    trialStatus.textContent = study.note || 'Не найдено простых значений для изменения. Попробуйте мини-пример или задайте в CSS цвет #3366ff, размер в px или длительность в s.';
    return;
  }
  showTrialValue();
  trialStatus.textContent = 'Запустите копию без сети. Изменение значения перезапустит её. Код в редакторе изменится только после «Применить».';
  studyDialog.scrollTop = 0;
}

function trialColorHex(color) {
  return (color.length === 4 ? '#' + [...color.slice(1)].map(c => c + c).join('') : color).toLowerCase();
}

function showTrialValue() {
  const item = study.parameters[trialChoice.selectedIndex];
  const value = study.changes.get(item) ?? item.raw;
  const color = item.raw.startsWith('#');
  trialColor.hidden = !color;
  trialSlider.hidden = trialNumber.hidden = color;
  studyPart('trial-unit').textContent = color ? value : item.unit;
  if (color) trialColor.value = trialColorHex(value);
  else {
    const n = Number(item.raw);
    const step = n < 1 ? 0.01 : n < 10 || !Number.isInteger(n) ? 0.1 : 1;
    trialSlider.min = String(Math.min(n, step));
    trialSlider.max = String(Math.max(n * 3, 10 * step));
    trialSlider.step = String(step);
    trialNumber.min = '0.001';
    trialNumber.max = '100000';
    trialNumber.step = 'any';
    trialSlider.value = trialNumber.value = value;
  }
  updateTrialActions();
}

function updateTrialActions() {
  const item = study.parameters[trialChoice.selectedIndex];
  studyPart('trial-original').textContent = 'Было ' + item.raw + item.unit + ' · Изменено параметров: ' + study.changes.size;
  studyPart('trial-reset').disabled = !study.changes.size;
  studyPart('trial-apply').disabled = !study.changes.size || codeField.readOnly || Boolean(draftConflict);
}

function trialCode(session) {
  return moduleReplace(session.source, Array.from(session.changes, ([item, text]) => ({ from: item.from, to: item.to, text })));
}

function changeTrialValue(event) {
  const item = study.parameters[trialChoice.selectedIndex];
  const input = event.target;
  const value = input === trialColor ? input.value : String(input.valueAsNumber);
  if (input === trialNumber && (!input.value || !input.validity.valid || !Number.isFinite(input.valueAsNumber))) {
    studyPart('trial-apply').disabled = true;
    trialStatus.textContent = 'Введите число от 0,001 до 100 000.';
    return;
  }
  if (input === trialColor) studyPart('trial-unit').textContent = value;
  else if (input === trialNumber) trialSlider.value = value;
  else trialNumber.value = value;
  const same = input === trialColor ? trialColorHex(item.raw) === value : Number(item.raw) === Number(value);
  if (same) study.changes.delete(item);
  else study.changes.set(item, value);
  updateTrialActions();
  if (study.started) scheduleTrial();
  else trialStatus.textContent = 'Нажмите «Запустить копию» для проверки без сети. Редактор пока не изменён.';
}

function scheduleTrial(delay = 220) {
  const session = study, revision = ++session.revision;
  clearTimeout(session.timer);
  session.started = true;
  studyPart('trial-start').hidden = true;
  trialStatus.textContent = 'Подготовка копии…';
  session.timer = setTimeout(async () => {
    const current = () => study === session && revision === session.revision && studyDialog.open;
    try {
      const prepared = await prepareApplicationHtml(trialCode(session));
      if (!current()) return;
      if (!studyCurrent(session)) { trialStatus.textContent = 'Исходник изменился. Откройте эксперимент заново.'; return; }
      const frame = makePreview(prepared.html, false, gameStorageAllowed ? [] : null);
      frame.title = 'Предпросмотр эксперимента';
      session.frame?.remove();
      session.frame = frame;
      trialStage.append(frame);
      trialStatus.textContent = prepared.missingLibraries?.length || prepared.missingMedia?.length
        ? 'Часть ресурсов недоступна без сети. Подготовьте их в редакторе.' : 'Копия без сети. Изменения пока видны только здесь.';
    } catch {
      if (!current()) return;
      clearTrial();
      trialStatus.textContent = 'Не удалось подготовить копию. Проверьте подключения в редакторе.';
    }
  }, delay);
}

studyPart('study-close').addEventListener('click', () => studyDialog.close());
studyDialog.addEventListener('close', () => {
  if (studyDialog.open) return;
  clearTrial();
  study = null;
  trialChoice.replaceChildren();
  studyPart('study-links').replaceChildren();
});
studyPart('study-links').addEventListener('click', event => {
  const item = study.links[event.target.dataset.studyLink];
  if (!item) return;
  if (!studyCurrent(study)) { studyPart('study-note').textContent = 'Код изменился. Выберите элемент заново.'; return; }
  studyDialog.close();
  revealCodeRange(item.start, item.end);
});
studyPart('study-try').addEventListener('click', showTrial);
studyPart('study-back').addEventListener('click', showStudyLinks);
studyPart('trial-start').addEventListener('click', () => scheduleTrial(0));
trialChoice.addEventListener('change', () => {
  if (!trialNumber.hidden && (!trialNumber.value || !trialNumber.validity.valid)) {
    trialStatus.textContent = 'Неверное число пропущено. Сохранены последние допустимые значения.';
  }
  showTrialValue();
});
for (const input of [trialSlider, trialNumber, trialColor]) input.addEventListener('input', changeTrialValue);
studyPart('trial-reset').addEventListener('click', () => {
  study.changes.clear();
  showTrialValue();
  if (study.started) scheduleTrial(0);
  else trialStatus.textContent = 'Все значения сброшены. Запустите копию для проверки без сети.';
});
studyPart('trial-apply').addEventListener('click', () => {
  if (!studyCurrent(study) || draftConflict || codeField.disabled || codeField.readOnly) {
    trialStatus.textContent = 'Код или режим изменился. Откройте эксперимент заново.';
    return;
  }
  if (!study.changes.size) return;
  const session = study, code = trialCode(session);
  const first = [...session.changes.keys()].sort((a, b) => a.from - b.from)[0];
  const start = first.from, end = start + session.changes.get(first).length;
  studyDialog.close();
  if (running) stopPreview();
  closeWorkspacePanels(false);
  archiveCode(session.source, code);
  changeCodeFromEditor(code, { start, end });
  revealCodeRange(start, end);
  inform('Параметры применены. Изменения можно отменить одним действием.');
});
window.addEventListener('message', event => {
  if (!study?.frame || event.source !== study.frame.contentWindow || event.data?.type !== 'onehtml-lab:runtime-error') return;
  if (['error', 'rejection'].includes(event.data.kind)) trialStatus.textContent = 'Ошибка в копии. Проверьте код и доступность ресурсов без сети.';
});
