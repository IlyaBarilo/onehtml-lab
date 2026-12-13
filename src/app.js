const codeField = document.querySelector('#code');
const preview = document.querySelector('#preview');
const pasteButton = document.querySelector('#paste');
const clearButton = document.querySelector('#clear');
const saveButton = document.querySelector('#save');
const shareButton = document.querySelector('#share');
const runButton = document.querySelector('#run');
const expertButton = document.querySelector('#expert-toggle');
const networkButton = document.querySelector('#network-toggle');
const storageButton = document.querySelector('#storage-toggle');
const libraryRequest = document.querySelector('#library-request');
const libraryRequestText = document.querySelector('#library-request-text');
const libraryDownloadButton = document.querySelector('#library-download');
const librarySkipButton = document.querySelector('#library-skip');
const libraryFilesButton = document.querySelector('#library-files-button');
const libraryFiles = document.querySelector('#library-files');
const expertTools = document.querySelector('#expert-tools');
const importButton = document.querySelector('#import');
const compareButton = document.querySelector('#compare');
const historyButton = document.querySelector('#history-open');
const extractionButton = document.querySelector('#library-extract-open');
const extractionPanel = document.querySelector('#library-extraction');
const extractionList = document.querySelector('#library-extraction-list');
const extractionSummary = document.querySelector('#library-extraction-summary');
const extractionApply = document.querySelector('#library-extract-apply');
const conversionLoad = document.querySelector('#library-convert-load');
const historyView = document.querySelector('#history-view');
const historyList = document.querySelector('#history-list');
const currentHistory = document.querySelector('#history-current');
const checkpointDialog = document.querySelector('#checkpoint-dialog');
const checkpointCreate = document.querySelector('#checkpoint-create');
const checkpointList = document.querySelector('#checkpoint-list');
const comparison = document.querySelector('#comparison');
const comparisonSource = document.querySelector('#comparison-source');
const comparisonTotal = document.querySelector('#comparison-total');
const comparisonAdded = document.querySelector('#comparison-added');
const comparisonRemoved = document.querySelector('#comparison-removed');
const comparisonScrollbar = document.querySelector('#comparison-scrollbar');
const comparisonScrollbarThumb = document.querySelector('#comparison-scrollbar-thumb');
const diffContent = document.querySelector('#diff-content');
const importFile = document.querySelector('#import-file');
const draftStatus = document.querySelector('#draft-status');
const draftWarning = document.querySelector('#draft-warning');
const status = document.querySelector('#status');
const networkStatus = document.querySelector('#network-status');
const networkCountField = document.querySelector('#network-count');
const networkKbField = document.querySelector('#network-kb');
const runtimeError = document.querySelector('#runtime-error');
const runtimeErrorMessage = document.querySelector('#runtime-error-message');
const localAccessStatus = document.querySelector('#local-access-status');
const aiButton = document.querySelector('#ai-open');
const examplesButton = document.querySelector('#examples-open');
const aiDialog = document.querySelector('#ai-dialog');
const examplesDialog = document.querySelector('#examples-dialog');
const exampleList = document.querySelector('#example-list');
const copyDialog = document.querySelector('#copy-dialog');
const copyTextField = document.querySelector('#copy-text');
const saveDialog = document.querySelector('#save-dialog');
const saveOptions = document.querySelector('#save-options');
const saveFilesPanel = document.querySelector('#save-files');
const saveFileList = document.querySelector('#save-file-list');
const saveTitle = document.querySelector('#save-title');
const confirmSaveButton = document.querySelector('#confirm-save');
const cancelSaveButton = document.querySelector('#cancel-save');
const clearDialog = document.querySelector('#clear-dialog');
const replaceDialog = document.querySelector('#replace-dialog');
const filenameField = document.querySelector('#filename');
const saveLibrariesField = document.querySelector('#save-libraries');
const saveLibrariesHint = document.querySelector('#save-libraries-hint');
const saveLibrariesOption = document.querySelector('#save-libraries-option');
const saveLibrariesLabel = document.querySelector('#save-libraries-label');
const saveLibrariesMode = document.querySelector('#save-libraries-mode');
let saveLibrariesDescription = null;
let running = false;
let previewCode = null;
let runtimeErrorCode = null;
let readingClipboard = false;
let replaceOnNextPaste = false;
let currentFilename = 'game.html';
let statusTimeout;
const settingsKey = 'onehtml-lab-settings';
const storedSettings = readSettings();
let expertMode = storedSettings.expertMode;
let networkAllowed = storedSettings.networkAllowed;
let gameStorageAllowed = storedSettings.gameStorageAllowed;
let pendingLibraryAction = null;
let pendingLocalLibrarySource = null;
let previewRequest = 0;
let modeBusy = false;
let draftAvailable = false;
let draftConflict = false;
let draftSaveTimer;
let draftRevision = 0;
let draftQueue = Promise.resolve();
let historyState = { entries: [], checkpoints: [], verifiedCode: null };
let historyRevision = 0;
let savedHistoryRevision = 0;
let pendingNativePaste = null;
let comparisonOpen = false;
let historyOpen = false;
let extractionOpen = false;
let extractionBusy = false;
let extractionRequest = 0;
let extractionMode = 'cdn';
let extractionPlan = null;
let extractionCode = '';
let activeFrame = null;
let activeBundledLibraries = [];
let activeResourceWarning = '';
let networkCount = 0;
let networkBytes = 0;
let runtimeErrorReport = '';
let runtimeErrorReportBase = '';
let runtimeErrorMessageBase = '';
let runtimeErrorCount = 0;
const localApisUsed = new Set();
const localApiNames = ['localStorage', 'sessionStorage', 'indexedDB', 'caches', 'document.cookie'];
let selectedPlatform = 'mobile';
let selectedExampleCategory = 'games';

function readSettings() {
  try {
    const value = JSON.parse(localStorage.getItem(settingsKey));
    return {
      expertMode: value?.mode === 'expert',
      networkAllowed: value?.networkAllowed !== false,
      gameStorageAllowed: value?.gameStorageAllowed !== false
    };
  } catch {
    return { expertMode: false, networkAllowed: true, gameStorageAllowed: true };
  }
}

function saveSettings() {
  try {
    localStorage.setItem(settingsKey, JSON.stringify({
      mode: expertMode ? 'expert' : 'simple',
      networkAllowed,
      gameStorageAllowed
    }));
    return true;
  } catch {
    inform('Не удалось сохранить настройки режима, интернета и хранилища в браузере.', true, true);
    return false;
  }
}

function previewNetworkAllowed() {
  return networkAllowed;
}

function resetNetworkStatus() {
  networkCount = 0;
  networkBytes = 0;
  networkCountField.textContent = '0';
  networkKbField.textContent = '(нет данных)';
  networkStatus.hidden = true;
}

window.addEventListener('message', event => {
  if (handleGameStorageMessage(event)) {
    updateLocalAccessHint();
    return;
  }
  if (!running || !activeFrame || event.source !== activeFrame.contentWindow) return;
  if (event.data?.type === 'onehtml-lab:local-access') {
    if (!localApiNames.includes(event.data.api)) return;
    localApisUsed.add(event.data.api);
    updateLocalAccessHint();
    return;
  }
  if (event.data?.type === 'onehtml-lab:runtime-error') {
    const detail = event.data;
    if (!['error', 'rejection', 'warning', 'console-error', 'resource'].includes(detail.kind) || typeof detail.message !== 'string') return;
    if (detail.kind === 'warning') {
      addDiagnosticEntry(detail, `Предупреждение: ${detail.message.slice(0, 500)}`);
      return;
    }
    runtimeErrorCode = previewCode;
    const message = detail.message === 'Script error.'
      ? 'Ошибка JavaScript (браузер не сообщил подробности)'
      : detail.message.slice(0, 500);
    locateRuntimeError(detail);
    document.querySelector('#error-line').hidden = !errorTarget;
    const line = errorTarget?.line || detail.line;
    const column = errorTarget?.column || detail.column;
    const place = Number.isInteger(line) && line > 0
      ? ` (строка ${errorTarget ? 'кода' : typeof detail.filename === 'string' && detail.filename && !detail.filename.startsWith('about:') ? 'скрипта' : 'предпросмотра'} ${line}${Number.isInteger(column) && column > 0 ? `, столбец ${formatUIInteger(column)}` : ''})`
      : '';
    runtimeErrorCount += 1;
    const errorLabel = { rejection: 'Необработанный Promise', resource: 'Ошибка загрузки', 'console-error': 'console.error' }[detail.kind] || 'Ошибка JavaScript';
    runtimeErrorReportBase = `${errorLabel}: ${message}${place}`;
    runtimeErrorMessageBase = `Ошибка игры${runtimeErrorCount > 1 ? ` (${formatUIInteger(runtimeErrorCount)})` : ''}: ${message}${place}`;
    addDiagnosticEntry(detail, runtimeErrorReportBase);
    runtimeError.classList.remove('is-warning');
    runtimeError.hidden = false;
    updateLocalAccessHint();
    return;
  }
  if (!previewNetworkAllowed() || event.data?.type !== 'onehtml-lab:network-resource') return;
  const bytes = event.data.bytes;
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return;
  networkCount += 1;
  networkBytes = Math.min(Number.MAX_SAFE_INTEGER, networkBytes + Math.floor(bytes));
  networkCountField.textContent = formatUIInteger(networkCount);
  const kb = networkBytes / 1024;
  networkKbField.textContent = networkBytes === 0 ? '(нет данных)' : kb < 0.1
    ? '<0,1 КБ' : `${kb.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} КБ`;
  if (networkCount === 1) networkStatus.hidden = false;
});

function updateLocalAccessHint() {
  const hints = [];
  if (gameStorageAllowed && localApisUsed.has('localStorage')) {
    hints.push(gameStoragePersistent
      ? 'Игра использует виртуальный localStorage.'
      : 'Игра использует виртуальный localStorage, но браузер не сохранил данные. Они доступны только до закрытия страницы.');
  }
  const blockedApis = [...localApisUsed].filter(api => api !== 'localStorage' || !gameStorageAllowed);
  if (blockedApis.length) hints.push(`Игра обратилась к ${blockedApis.join(', ')}. В изолированном предпросмотре доступ к этим данным браузера ограничен; попросите ИИ обработать отсутствие доступа.`);
  const hint = hints.join(' ');
  const libraryHint = activeBundledLibraries.length ? `Встроено: ${activeBundledLibraries.join(', ')}.` : '';
  const statusHint = [runtimeError.hidden ? hint : '', libraryHint, activeResourceWarning].filter(Boolean).join(' ');
  localAccessStatus.textContent = statusHint;
  localAccessStatus.hidden = !statusHint;
  if (!runtimeError.hidden) {
    const stale = runtimeErrorCode !== null && runtimeErrorCode !== codeField.value
      ? ' Ошибка относится к запущенной версии. Код в редакторе уже изменён.' : '';
    runtimeErrorMessage.textContent = `${runtimeErrorMessageBase}${hint ? ` ${hint}` : ''}${stale}`;
    runtimeErrorReport = `${runtimeErrorReportBase}${hint ? `\n${hint}` : ''}${stale}`;
    document.querySelector('#error-line').hidden = !errorTarget || Boolean(stale);
  }
  updateAiControls();
}

function clearRuntimeError() {
  runtimeErrorCode = null;
  errorTarget = null;
  errorSource = null;
  document.querySelector('#error-line').hidden = true;
  runtimeErrorReport = '';
  runtimeErrorReportBase = '';
  runtimeErrorMessageBase = '';
  runtimeErrorCount = 0;
  activeBundledLibraries = [];
  activeResourceWarning = '';
  localApisUsed.clear();
  runtimeErrorMessage.textContent = '';
  runtimeError.hidden = true;
  localAccessStatus.textContent = '';
  localAccessStatus.hidden = true;
}

function inform(text = '', error = false, persistent = false) {
  clearTimeout(statusTimeout);
  status.textContent = text;
  status.hidden = !text;
  status.classList.toggle('error', error);
  if (text && !error && !persistent) statusTimeout = setTimeout(() => { status.hidden = true; }, 6000);
}

function hideLibraryRequest() {
  pendingLibraryAction = null;
  pendingLocalLibrarySource = null;
  libraryRequest.hidden = true;
  libraryDownloadButton.disabled = false;
  librarySkipButton.disabled = false;
  libraryFilesButton.disabled = false;
  if (currentPanel() === activityPanel) closeWorkspacePanel();
}

function libraryActionIsCurrent(pending) {
  return pending === pendingLibraryAction && (pending.action === 'compare'
    ? comparisonOpen && comparisonGameMode && comparisonSession === pending.session && comparisonSide === pending.side
    : pending.code === codeField.value);
}

function requestLibraries(prepared, action, code = codeField.value) {
  if (!prepared.missingLibraries?.length) return false;
  pendingLibraryAction = { action, code, references: prepared.missingLibraries, session: action === 'compare' ? comparisonSession : null, side: comparisonSide };
  const titles = prepared.missingLibraries.map(item => item.title
    + (Number.isFinite(item.downloadBytes) && item.downloadBytes > 0 ? ` (≈${formatLibrarySize(item.downloadBytes)})` : '')).join(', ');
  const downloadable = prepared.missingLibraries.filter(item => item.url && item.licenseUrl);
  const local = prepared.missingLibraries.filter(item => item.localPath);
  const installable = prepared.missingLibraries.filter(item => libraryCatalogReference(item.catalogKey || item.key));
  const hosts = [...new Set(downloadable.flatMap(item => [item.url, ...(item.licenseText ? [] : [item.licenseUrl]), ...(item.noticeUrl ? [item.noticeUrl] : [])].flatMap(url => libraryResourceUrls(item, url)).map(url => new URL(url).hostname).concat(item.key === 'p5@2.3.4' ? ['raw.githubusercontent.com (processing/p5.js)'] : [])))].join(', ');
  libraryRequestText.textContent = `Для автономной игры нужны: ${titles}.`
    + (downloadable.length ? ` Скачать с ${hosts}.` : '')
    + (prepared.missingLibraries.some(item => item.downloadBytes > 0) ? ' Размер загрузки без сетевого сжатия.' : '')
    + (local.length ? ` Локальный файл: ${local[0].localPath}. Можно выбрать подготовленный JS с полными условиями лицензии и NOTICE. Исходные p5.js и Havok установите через «Подготовить библиотеки» вместе с зависимостями.` : '')
    + (action === 'convert' ? ' После получения нажмите «Применить», чтобы встроить копию и лицензию в код.'
      : ' Копия будет доступна для предпросмотра и встраивания при сохранении.');
  libraryDownloadButton.hidden = !downloadable.length;
  libraryFilesButton.hidden = !local.length && !installable.length;
  libraryFilesButton.textContent = local.length ? 'Выбрать JS и лицензию' : 'Установить из файлов';
  libraryRequest.hidden = false;
  setDiagnosticTab(action === 'inspect' ? 'libraries' : 'errors');
  if (currentPanel() !== activityPanel) showWorkspacePanel(activityPanel, false, action === 'compare');
  return true;
}

libraryDownloadButton.addEventListener('click', async () => {
  const pending = pendingLibraryAction;
  if (!pending) return;
  libraryDownloadButton.disabled = true;
  librarySkipButton.disabled = true;
  libraryFilesButton.disabled = true;
  let downloading;
  try {
    let persisted = true;
    for (const reference of pending.references.filter(item => item.url && item.licenseUrl)) {
      if (cachedLibrary(reference)) continue;
      downloading = reference;
      libraryRequestText.textContent = `Загружается ${reference.title} и её лицензия…`;
      persisted = await downloadLibrary(reference, {onProgress: text => {if (pending === pendingLibraryAction) libraryRequestText.textContent = text + '…';}}) && persisted;
    }
    const prepared = await prepareGameHtml(pending.code);
    if (!libraryActionIsCurrent(pending)) return;
    hideLibraryRequest();
    if (pending.action === 'compare') { await startComparisonGame(); return; }
    if (pending.action === 'convert') { openLibraryExtraction('embed'); return; }
    if (pending.action === 'inspect') { openDiagnostics('libraries'); inform(persisted ? 'Копия сохранена в браузере.' : 'Копия доступна только в этом сеансе.', !persisted); return; }
    if (pending.code === codeField.value) requestLibraries(prepared, pending.action);
    inform(persisted
      ? 'Библиотеки сохранены в браузере. Повторите запуск, сохранение или отправку.'
      : 'Библиотеки загружены для этого сеанса, но браузер не сохранил их. Повторите действие.', !persisted, !persisted);
  } catch (error) {
    if (pending !== pendingLibraryAction) return;
    libraryRequestText.textContent = libraryDownloadMessage(error, downloading);
    pending.fileReference = downloading;
    if (downloading?.key === 'p5@2.3.4' && ['архив исходников', 'исходник'].includes(error.resource)) {
      libraryRequestText.textContent += ' Можно установить p5.js из файлов: JS, полная лицензия и p5-source-2.3.4.tar.gz.';
    }
    libraryDownloadButton.disabled = false;
    librarySkipButton.disabled = false;
    libraryFilesButton.disabled = false;
  }
});

libraryFilesButton.addEventListener('click', () => {
  if (!pendingLibraryAction) return;
  const reference = pendingLibraryAction.fileReference || pendingLibraryAction.references.find(item => item.localPath && !cachedLibrary(item))
    || pendingLibraryAction.references.find(item => !cachedLibrary(item) && libraryCatalogReference(item.catalogKey || item.key));
  if (!reference) return;
  pendingLibraryAction.fileReference = reference;
  if (!reference.localPath) libraryRequestText.textContent = `Выберите файлы для «${reference.title}»: JS, полную лицензию${libraryNeedsNotice(reference) ? ' и NOTICE' : ''}${reference.key === 'p5@2.3.4' ? ' и p5-source-2.3.4.tar.gz' : reference.key === '@babylonjs/havok@1.3.14' ? ' и HavokPhysics.wasm' : ''}.`;
  libraryFiles.value = '';
  libraryFiles.click();
});

libraryFiles.addEventListener('change', async () => {
  const pending = pendingLibraryAction;
  const reference = pending?.fileReference || pending?.references.find(item => item.localPath && !cachedLibrary(item))
    || pending?.references.find(item => !cachedLibrary(item) && libraryCatalogReference(item.catalogKey || item.key));
  const files = Array.from(libraryFiles.files || []);
  libraryFiles.value = '';
  if (!pending || !reference || !files.length) return;
  libraryDownloadButton.disabled = true;
  librarySkipButton.disabled = true;
  libraryFilesButton.disabled = true;
  try {
    if (!libraryActionIsCurrent(pending)) throw new Error('Код изменился. Повторите действие.');
    if (!reference.localPath) {
      const entries = await readRawLibraryFiles(libraryCatalogReference(reference.catalogKey || reference.key),
        await Promise.all(files.map(async file => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }))));
      if (!libraryActionIsCurrent(pending)) return;
      const persisted = await installLibraryPack(entries);
      const prepared = await prepareGameHtml(pending.code);
      if (!libraryActionIsCurrent(pending)) return;
      hideLibraryRequest();
      if (pending.action === 'compare') { await startComparisonGame(); return; }
      if (pending.action === 'convert') { openLibraryExtraction('embed'); return; }
      if (pending.action === 'inspect') { openDiagnostics('libraries'); inform(persisted ? 'Копия сохранена в браузере.' : 'Копия доступна только в этом сеансе.', !persisted); return; }
      requestLibraries(prepared, pending.action);
      inform(persisted ? 'Библиотека и лицензия установлены. Повторите запуск, сохранение или отправку.' : 'Библиотека доступна для этого сеанса. Повторите действие.', !persisted, !persisted);
      return;
    }
    const scripts = files.filter(file => /\.js$/i.test(file.name));
    const notices = files.filter(file => /^NOTICE(?:\.[\w-]+)?$/i.test(file.name));
    const licenses = files.filter(file => !/\.js$/i.test(file.name) && !notices.includes(file));
    if (scripts.length > 1 || licenses.length > 1 || notices.length > 1) throw new Error('Выберите один JS-файл, его лицензию и NOTICE при наличии.');
    if (scripts.length) {
      const file = scripts[0];
      if (file.name.toLowerCase() !== reference.filename.toLowerCase()) throw new Error(`Нужен файл ${reference.filename}.`);
      if (!file.size) throw new Error('JS-файл пуст.');
      const source = await file.text();
      pendingLocalLibrarySource = { key: reference.key, source };
    }
    const source = pendingLocalLibrarySource?.key === reference.key ? pendingLocalLibrarySource.source : '';
    if (!source) throw new Error(`Сначала выберите ${reference.filename}.`);
    const included = localLibraryNotices(source);
    let license = pendingLocalLibrarySource.license || included.license;
    if (licenses.length) {
      license = await licenses[0].text();
    }
    const notice = notices.length ? await notices[0].text() : pendingLocalLibrarySource.notice || included.notice;
    Object.assign(pendingLocalLibrarySource, { license, notice });
    if (!license) {
      libraryRequestText.textContent = `${reference.filename} прочитан. Выберите полные условия лицензии (MIT, Apache-2.0 или LGPL-2.1) и NOTICE при наличии.`;
      libraryFilesButton.textContent = 'Выбрать лицензию';
      return;
    }
    if (libraryNeedsNotice(reference) && !notice) {
      libraryRequestText.textContent = 'Для Babylon.js нужен также файл NOTICE поставки. Выберите его вместе с лицензией или отдельно.';
      libraryFilesButton.textContent = 'Выбрать NOTICE'; return;
    }
    if (!validLibraryEntry({ ...reference, source, license, notice })) throw new Error('Нужны безопасный для встраивания JS-файл, полная MIT или Apache-2.0 и авторские уведомления.');
    if (!libraryActionIsCurrent(pending)) return;
    const persisted = await importLocalLibrary(reference, source, license, notice);
    const prepared = await prepareGameHtml(pending.code);
    if (!libraryActionIsCurrent(pending)) return;
    hideLibraryRequest();
    if (pending.action === 'compare') { await startComparisonGame(); return; }
    if (pending.action === 'convert') { openLibraryExtraction('embed'); return; }
    if (pending.action === 'inspect') { openDiagnostics('libraries'); inform(persisted ? 'Копия сохранена в браузере.' : 'Копия доступна только в этом сеансе.', !persisted); return; }
    requestLibraries(prepared, pending.action);
    inform(persisted ? 'Библиотека и лицензия сохранены. Повторите запуск, сохранение или отправку.'
      : 'Библиотека доступна для этого сеанса. Повторите действие.', !persisted, !persisted);
  } catch (error) {
    if (pending === pendingLibraryAction) libraryRequestText.textContent = error.message || 'Не удалось прочитать библиотеку.';
  } finally {
    libraryDownloadButton.disabled = false;
    librarySkipButton.disabled = false;
    libraryFilesButton.disabled = false;
  }
});

librarySkipButton.addEventListener('click', async () => {
  const pending = pendingLibraryAction;
  if (!pending) return;
  const valid = libraryActionIsCurrent(pending);
  hideLibraryRequest();
  if (!valid) {
    inform('Код изменился. Повторите действие с актуальным кодом.', true);
    return;
  }
  try {
    if (pending.action === 'convert') openLibraryExtraction('embed');
    else if (pending.action === 'compare') await startComparisonGame(false);
    else if (pending.action === 'run') await startPreview(false);
    else if (pending.action === 'share') {
      const result = await shareHtml(pending.code, currentFilename);
      if (result === 'unsupported') inform('Передача HTML-файла здесь недоступна. Сохраните его и отправьте через приложение «Файлы».');
    }
  } catch {
    inform('Не удалось выполнить действие. Код остался в поле.', true);
  }
  updateControls();
});

let pendingManualCopy = null;
async function copyOrSelect(text, successMessage, onCopied = null) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard-unavailable');
    await navigator.clipboard.writeText(text);
    pendingManualCopy = null;
    onCopied?.();
    inform(successMessage);
  } catch {
    pendingManualCopy = { text, onCopied };
    copyTextField.value = text;
    showWorkspacePanel(copyDialog, true);
    copyTextField.focus();
    copyTextField.select();
  }
}

copyTextField.addEventListener('copy', event => {
  const pending = pendingManualCopy;
  if (!pending?.onCopied || copyTextField.value !== pending.text || copyTextField.selectionStart !== 0 || copyTextField.selectionEnd !== pending.text.length) return;
  queueMicrotask(() => {
    if (event.defaultPrevented || pendingManualCopy !== pending) return;
    pendingManualCopy = null;
    pending.onCopied();
  });
});

function loadExampleCopy(example) {
  if (running) stopPreview();
  replaceOnNextPaste = false;
  replaceCode(example.code, true, false, { scope: `example:${example.id}`, filename: 'game.html' });
  setAiProject(example.category === 'media' ? 'application' : 'game');
  inform(example.category === 'fix'
    ? `Игра «${example.title}» открыта. Запустите её и попробуйте исправить ошибки.`
    : example.category === 'tests' ? `Тест «${example.title}» открыт. Запустите его для проверки библиотек, FPS и касаний.`
    : `Пример «${example.title}» открыт. Измените код и сохраните свою версию.`);
}

const libraryDemo = document.querySelector('#library-demo');
const libraryDemoButton = document.querySelector('#library-demo-open');
const libraryDemoStage = document.querySelector('#library-demo-stage');
const libraryDemoExample = examples.find(example => example.id === 'performance-libraries');

function closeLibraryDemo(restoreFocus = false) {
  if (libraryDemo.hidden) return;
  libraryDemo.hidden = true;
  libraryDemoButton.setAttribute('aria-expanded', 'false');
  libraryDemoStage.replaceChildren();
  updateExampleCategoryButtons();
  if (restoreFocus) libraryDemoButton.focus();
}

libraryDemoButton.addEventListener('click', async () => {
  if (!libraryDemo.hidden) { closeLibraryDemo(true); return; }
  const loading = document.createElement('p');
  loading.setAttribute('role', 'status');
  loading.textContent = 'Подготовка теста…';
  libraryDemoStage.replaceChildren(loading);
  libraryDemo.hidden = false;
  libraryDemoButton.setAttribute('aria-expanded', 'true');
  updateExampleCategoryButtons();
  libraryDemo.focus();
  try {
    const prepared = await prepareGameHtml(libraryDemoExample.code);
    if (!loading.isConnected) return;
    const frame = makePreview(prepared.html, previewNetworkAllowed());
    frame.title = libraryDemoExample.title;
    loading.replaceWith(frame);
  } catch {
    loading.textContent = 'Не удалось подготовить тест. Закройте предпросмотр и попробуйте снова.';
  }
});
document.querySelector('#library-demo-close').addEventListener('click', () => closeLibraryDemo(true));
document.querySelector('#library-demo-copy').addEventListener('click', async () => {
  if (!await confirmReplacement(libraryDemoExample.code)) return;
  loadExampleCopy(libraryDemoExample);
});

// Read the catalogue index only. Opening a card must never fetch a dependency
// or load the contents of a cached game engine.
const exampleRequirements = new Map();
const offlineModes = {
  'generative-art': 'Canvas', 'pixi-poster': 'Canvas', 'music-lab': 'Web Audio',
  'performance-libraries': 'встроенные технологии'
};

function refreshExampleReadiness() {
  for (const card of exampleList.querySelectorAll('.example-card')) {
    const id = card.dataset.exampleId;
    if (!exampleRequirements.has(id)) {
      const { code } = examples.find(item => item.id === id);
      const refs = [...libraryMatches(code), ...scanModules(code).references];
      exampleRequirements.set(id, [...new Map(refs.map(ref => [ref.key, ref])).values()]);
    }
    const refs = exampleRequirements.get(id);
    const missing = refs.filter(ref => {
      const copy = cachedLibrary(ref);
      return !copy || copy.cacheError || copy.invalid;
    });
    const status = card.querySelector('.example-offline');
    status.dataset.state = !missing.length ? 'ready' : offlineModes[id] ? 'partial' : 'required';
    const names = missing.map(ref => ref.format === 'module' ? ref.title : ref.title.split(' · ')[0]);
    const needs = [...new Set(names)].join(', ');
    status.textContent = !refs.length ? 'Без сети' : !missing.length ? 'Без сети · библиотеки в кэше'
      : offlineModes[id] ? `Без сети · ${offlineModes[id]}` : `Для работы без сети подготовьте ${needs}`;
    status.title = missing.length ? `Для всех возможностей подготовьте ${needs}` : status.textContent;
  }
}

function renderExamples() {
  exampleList.replaceChildren();
  const query = document.querySelector('#example-search').value.trim().toLocaleLowerCase('ru');
  const visible = examples.filter(item => (item.category || 'games') === selectedExampleCategory &&
    (selectedExampleCategory !== 'games' || item.platform === selectedPlatform) &&
    `${item.title} ${item.description}`.toLocaleLowerCase('ru').includes(query));
  for (const example of visible) {
    const card = document.createElement('div');
    card.className = 'example-card';
    card.dataset.exampleId = example.id;
    const title = document.createElement('strong');
    title.textContent = example.title;
    const description = document.createElement('span');
    description.textContent = example.description;
    const button = document.createElement('button');
    button.type = 'button';
    panelIconButton(button, 'open', 'Открыть копию');
    button.classList.add('example-open-copy');
    button.addEventListener('click', async () => {
      closeWorkspacePanels();
      if (!await confirmReplacement(example.code)) return;
      loadExampleCopy(example);
    });
    const actions = document.createElement('div');
    actions.className = 'example-actions';
    actions.append(button);
    if (example.id === 'glb-model') {
      const modelButton = document.createElement('button'); modelButton.type = 'button'; panelIconButton(modelButton, 'download', 'Скачать GLB');
      modelButton.addEventListener('click', () => {
        try {
          const data = /data-model-src="data:model\/gltf-binary;base64,([A-Za-z\d+/=]+)"/.exec(example.code)?.[1];
          const bytes = Uint8Array.from(atob(data || ''), char => char.charCodeAt(0)); glbInfo(bytes);
          downloadBlob(new Blob([bytes], {type:glbType}), 'satellite.glb');
        } catch { inform('Не удалось подготовить модель.', true); }
      });
      actions.append(modelButton);
    }
    const content = document.createElement('div'); content.className = 'example-details';
    const offline = document.createElement('small');
    offline.className = 'example-offline';
    content.append(title, description, offline);
    card.append(content, actions);
    appendExampleLesson(card, actions, example);
    exampleList.append(card);
  }
  if (visible.length) refreshExampleReadiness();
  document.querySelector('#example-count').textContent = `Показано: ${formatUIInteger(visible.length)}`;
  if (!visible.length) {
    const empty = document.createElement('p'); empty.className = 'panel-ui-empty';
    empty.textContent = 'Ничего не найдено. Измените запрос или выберите другой раздел.';
    exampleList.append(empty);
  }
  updateExampleLessonControls();
}

function updateExampleCategoryButtons() {
  for (const tab of document.querySelectorAll('.example-category')) {
    tab.setAttribute('aria-pressed', String(libraryDemo.hidden && tab.dataset.exampleCategory === selectedExampleCategory));
  }
}

let beforeMiniExamples = null;
const miniExamples = document.querySelector('#mini-examples');
miniExamples.addEventListener('click', () => setExampleCategory(beforeMiniExamples?.category || 'mini'));

function setExampleCategory(category) {
  if (!['games', 'media', 'fix', 'tests', 'mini'].includes(category)) return;
  const search = document.querySelector('#example-search');
  if (category === 'mini' && !beforeMiniExamples) {
    beforeMiniExamples = { category: selectedExampleCategory, query: search.value };
    search.value = '';
  } else if (category !== 'mini' && beforeMiniExamples) {
    search.value = category === beforeMiniExamples.category ? beforeMiniExamples.query : '';
    beforeMiniExamples = null;
  }
  miniExamples.textContent = category === 'mini' ? 'К разделам' : 'Мини-примеры';
  document.querySelector('#examples-title').textContent = category === 'mini' ? 'Мини-примеры' : 'Примеры';
  selectedExampleCategory = category;
  if (libraryDemo.hidden) updateExampleCategoryButtons();
  else closeLibraryDemo();
  document.querySelector('#example-platform-tabs').hidden = category !== 'games';
  document.querySelector('#example-guide').textContent = category === 'mini'
    ? 'Откройте задание значком книги, затем откройте копию. В «Редактировании» выберите «Эксперимент на копии» или перейдите к участку кода. Все шесть примеров работают без сети.'
    : category === 'fix'
    ? 'Это исходные игры ИИ с ошибками. Откройте копию, запустите и попробуйте исправить её. При первом запуске загрузите Three.js; сохранённая копия работает без интернета игры.'
    : category === 'tests' ? 'Тест работы библиотек на телефоне и компьютере: FPS, касания и нагрузка. При первом запуске можно скачать библиотеки и проверить их встраивание при сохранении.'
    : category === 'media' ? 'Откройте копию или раскройте задание. На карточках указано, что работает без сети. Если нужна библиотека, загрузите её заранее и выберите встраивание при сохранении.'
    : 'Откройте копию примера, измените код и сохраните свою версию.';
  renderExamples();
}

function setPlatform(platform) {
  if (!['mobile', 'desktop'].includes(platform)) return;
  selectedPlatform = platform;
  saveAiPromptSettings();
  for (const tab of document.querySelectorAll('.platform-tab')) {
    tab.setAttribute('aria-selected', String(tab.dataset.platform === platform));
  }
  if (selectedExampleCategory === 'games') renderExamples();
  updateAiControls();
}

for (const tab of document.querySelectorAll('.platform-tab')) {
  tab.addEventListener('click', () => setPlatform(tab.dataset.platform));
}
for (const tab of document.querySelectorAll('.example-category')) {
  tab.addEventListener('click', () => setExampleCategory(tab.dataset.exampleCategory));
}
initPanelUI();
renderExamples();
aiButton.addEventListener('click', () => openAiPrompts());
examplesButton.addEventListener('click', () => {
  if (!expertMode || modeBusy) return;
  refreshExampleReadiness();
  showWorkspacePanel(examplesDialog);
});
document.querySelector('#ai-close').addEventListener('click', () => closeWorkspacePanel());
document.querySelector('#examples-close').addEventListener('click', () => closeWorkspacePanel());
document.querySelector('#copy-close').addEventListener('click', () => closeWorkspacePanel());
document.querySelector('#copy-error').addEventListener('click', () => {
  if (runtimeErrorReport) void copyOrSelect(runtimeErrorReport, 'Ошибка игры скопирована.');
});

function setDraftStatus(text, error = false) {
  draftStatus.textContent = text;
  draftStatus.classList.toggle('error', error);
}

function latestHistory() {
  return historyState.entries[0] ?? null;
}

function persistHistory() {
  historyRevision++;
  scheduleDraftSave();
}

function currentDraftContext() {
  return { scope: gameStorageScope, filename: currentFilename };
}

function sameDraftContext(context) {
  return context.scope === gameStorageScope && context.filename === currentFilename;
}

function captureVersion(code) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    code, context: currentDraftContext(), createdAt: Date.now(),
    verified: historyState.verifiedCode === code
  };
}

function archiveCode(before, after, nextContext = null) {
  if (before === after && (!nextContext || sameDraftContext(nextContext))) return;
  if (before) {
    historyState.entries.unshift(captureVersion(before));
    historyState.entries.length = Math.min(historyState.entries.length, 20);
  }
  historyState.verifiedCode = null;
  persistHistory();
  updateControls();
}

function symbolCount(code) {
  let count = 0;
  for (const symbol of code) count++;
  return count;
}

function formatSymbolCount(count) {
  const lastTwo = count % 100;
  const last = count % 10;
  const unit = lastTwo >= 11 && lastTwo <= 14 ? 'символов' : last === 1 ? 'символ' : last >= 2 && last <= 4 ? 'символа' : 'символов';
  return `${formatUIInteger(count)} ${unit}`;
}

function changedSymbols(before, after) {
  let added = 0;
  let removed = 0;
  for (const part of codeDiff(before, after)) {
    if (part.type === 'added') added += symbolCount(part.text);
    if (part.type === 'removed') removed += symbolCount(part.text);
  }
  return { added, removed };
}

function formatVersionDate(timestamp) {
  const value = new Date(timestamp);
  const twoDigits = number => String(number).padStart(2, '0');
  return {
    date: `${twoDigits(value.getDate())}.${twoDigits(value.getMonth() + 1)}.${value.getFullYear()}`,
    time: `${twoDigits(value.getHours())}:${twoDigits(value.getMinutes())}:${twoDigits(value.getSeconds())}`
  };
}

function historyIcon(kind) {
  const paths = {
    delete: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7',
    restore: 'M4 8V4m0 4h4M4 8a8 8 0 1 1-1 6M12 7v5l3 2',
    rename: 'M4 16 16 4l4 4L8 20H4zM13 7l4 4',
    check: 'M4 12l5 5L20 6'
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', paths[kind]);
  svg.append(path);
  return svg;
}

function historyAction(kind, label, click) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'history-action';
  button.setAttribute('aria-label', label);
  button.title = label;
  if (kind) button.append(historyIcon(kind));
  button.addEventListener('click', click);
  return button;
}

// Entries are immutable. Recalculate only the changed pair when a neighbour
// is removed or aged out. Weak keys let discarded snapshots be collected.
const historyCounts = new WeakMap();
const historySizes = new WeakMap();
let currentMeasurement = null;

function historyMetrics(entry, older) {
  const metrics = document.createElement('div');
  metrics.className = 'history-metrics';
  let changes = historyCounts.get(entry);
  if (!changes || changes.olderId !== older?.id) {
    changes = { olderId: older?.id, ...changedSymbols(older?.code ?? '', entry.code) };
    historyCounts.set(entry, changes);
  }
  for (const [kind, amount, label] of [['added', changes.added, 'Добавлено'], ['removed', changes.removed, 'Удалено']]) {
    if (amount === 0) continue;
    const metric = document.createElement('span');
    metric.className = `history-metric history-${kind}`;
    metric.setAttribute('aria-label', `${label} ${formatSymbolCount(amount)}`);
    const icon = document.createElement('span');
    icon.className = 'history-metric-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = kind === 'added' ? '+' : '−';
    const value = document.createElement('span');
    value.className = 'history-metric-value';
    value.setAttribute('aria-hidden', 'true');
    value.textContent = formatUIInteger(amount);
    metric.append(icon, value);
    metrics.append(metric);
  }
  return metrics;
}

function historyTime(timestamp, current = false, migrated = false) {
  const time = document.createElement('span');
  time.className = 'history-time';
  if (current) {
    time.textContent = 'Сейчас';
    return time;
  }
  const formatted = formatVersionDate(timestamp);
  const date = document.createElement('span');
  date.className = 'history-date';
  date.textContent = formatted.date;
  const clock = document.createElement('span');
  clock.className = 'history-clock';
  clock.textContent = formatted.time;
  time.append(date, clock);
  time.setAttribute('aria-label', `${formatted.date} ${formatted.time}`);
  time.title = `${formatted.date} ${formatted.time}` + (migrated ? ' · время переноса старой версии' : '');
  return time;
}

function historyMeta(time, entry) {
  const meta = document.createElement('div');
  meta.className = 'history-meta';
  const size = document.createElement('span');
  size.className = 'history-size';
  if (!historySizes.has(entry)) historySizes.set(entry, new TextEncoder().encode(entry.code).length);
  const bytes = historySizes.get(entry);
  size.textContent = `${formatUIInteger(bytes)} байт`;
  size.setAttribute('aria-label', `Размер HTML в UTF-8: ${formatUIInteger(bytes)} байт`);
  size.title = size.getAttribute('aria-label');
  meta.append(time, size);
  return meta;
}

function formatLibrarySize(bytes) {
  return bytes < 1024 ? `${formatUIInteger(bytes)} Б` : `${(bytes / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} КБ`;
}

function libraryPlacementHint(mode) {
  if (mode === 'files') return 'На телефоне скачанный HTML часто не может прочитать JS-файлы рядом в «Загрузках». Встройте библиотеки в HTML или используйте ссылки через интернет. На сервере файлы рядом работают.';
  if (mode === 'embed' || mode === 'inline') return 'Размер HTML увеличится; повторное редактирование такого файла будет сложнее. Для анализа ИИ можно снова заменить библиотеки ссылками.';
  return 'Библиотеки подключаются ссылками через интернет. Для запуска сохранённого файла понадобится доступ к сети.';
}

function closeLibraryExtraction() {
  if (!extractionOpen) return;
  extractionOpen = false;
  extractionBusy = false;
  extractionRequest += 1;
  extractionPlan = null;
  extractionCode = '';
  extractionPanel.hidden = true;
  extractionList.replaceChildren();
  if (!running && !comparisonOpen && !historyOpen) codeField.hidden = false;
  restoreEditorPosition();
  updateControls();
}

async function refreshLibraryExtraction() {
  const request = ++extractionRequest;
  const code = codeField.value;
  extractionBusy = true;
  extractionPlan = null;
  extractionApply.disabled = true;
  conversionLoad.hidden = true;
  extractionSummary.textContent = 'Проверяю библиотеки…';
  document.querySelector('#library-placement-hint').textContent = libraryPlacementHint(extractionMode);
  try {
    const plan = extractionMode === 'embed' ? await planLibraryEmbedding(code) : await planLibraryExtraction(code, extractionMode);
    if (!extractionOpen || request !== extractionRequest) return;
    if (code !== codeField.value) { closeLibraryExtraction(); return; }
    extractionPlan = plan;
    extractionCode = code;
    extractionList.replaceChildren();
    for (const row of plan.rows) {
      const item = document.createElement('li');
      item.className = 'library-extraction-row';
      item.classList.toggle('is-blocked', !row.removable);
      const title = document.createElement('strong');
      title.textContent = row.title;
      item.append(title);
      if (row.filename) {
        const filename = document.createElement('span'); filename.className = 'extraction-file'; filename.textContent = row.filename; item.append(filename);
      }
      if (row.removable) {
        const size = document.createElement('span');
        size.className = 'extraction-size';
        size.textContent = (row.removedBytes < 0 ? '+' : '−') + formatLibrarySize(Math.abs(row.removedBytes));
        item.append(size);
      } else {
        const note = document.createElement('span');
        note.className = 'extraction-note';
        note.textContent = row.note;
        item.append(note);
      }
      if (row.warning) {
        const note = document.createElement('span'); note.className = 'extraction-note'; note.textContent = row.warning; item.append(note);
      }
      extractionList.append(item);
    }
    extractionSummary.textContent = plan.count ? `${plan.removedBytes < 0 ? 'Увеличение' : 'Уменьшение'}: ${formatLibrarySize(Math.abs(plan.removedBytes))}`
      : plan.rows.length ? 'Нет библиотек для выбранного варианта.'
      : extractionMode === 'embed' ? 'Поддерживаемые ссылки на библиотеки не найдены.' : 'Встроенные копии OneHTML Lab не найдены.';
    conversionLoad.hidden = !plan.missingLibraries?.length;
    extractionApply.disabled = !plan.count;
  } catch (error) {
    if (request === extractionRequest && extractionOpen) extractionSummary.textContent = libraryCacheMessage(error, 'Не удалось проверить библиотеки. Код сохранён.');
  } finally {
    if (request === extractionRequest) extractionBusy = false;
  }
}

function openLibraryExtraction(mode) {
  if (!expertMode || running || modeBusy || readingClipboard || codeField.readOnly) return;
  if (extractionOpen) { closeLibraryExtraction(); return; }
  rememberEditorPosition();
  closeWorkspacePanels(false);
  closeHistory();
  closeComparison();
  hideLibraryRequest();
  inform();
  extractionOpen = true;
  extractionMode = ['embed', 'cdn', 'files'].includes(mode) ? mode : /data-onehtml-(?:library|modules)\s*=/i.test(codeField.value) ? 'cdn' : 'embed';
  extractionPlan = null;
  extractionPanel.hidden = false;
  codeField.hidden = true;
  extractionPanel.querySelector('.library-extraction-body').scrollTop = 0;
  for (const button of document.querySelectorAll('.library-extraction-mode')) button.setAttribute('aria-pressed', String(button.dataset.libraryMode === extractionMode));
  updateControls();
  void refreshLibraryExtraction();
}

extractionButton.addEventListener('click', () => openLibraryExtraction());
conversionLoad.addEventListener('click', () => {
  if (!extractionOpen || extractionBusy || extractionMode !== 'embed' || extractionCode !== codeField.value || !extractionPlan?.missingLibraries?.length) return;
  const prepared = extractionPlan;
  closeLibraryExtraction();
  requestLibraries(prepared, 'convert');
});
document.querySelector('#library-extract-close').addEventListener('click', () => { closeLibraryExtraction(); extractionButton.focus(); });
for (const button of document.querySelectorAll('.library-extraction-mode')) button.addEventListener('click', () => {
  if (!extractionOpen || extractionMode === button.dataset.libraryMode) return;
  extractionMode = button.dataset.libraryMode;
  for (const tab of document.querySelectorAll('.library-extraction-mode')) tab.setAttribute('aria-pressed', String(tab.dataset.libraryMode === extractionMode));
  void refreshLibraryExtraction();
});
extractionApply.addEventListener('click', async () => {
  if (!extractionOpen || extractionBusy || !extractionPlan?.count || extractionCode !== codeField.value || codeField.readOnly) return;
  const plan = extractionPlan;
  const code = extractionCode;
  const request = extractionRequest;
  extractionBusy = true;
  extractionApply.disabled = true;
  try {
    const persisted = await retainExtractionAssets(plan);
    if (!extractionOpen || request !== extractionRequest || code !== codeField.value || codeField.readOnly) return;
    closeLibraryExtraction();
    replaceCode(plan.html, true);
    extractionButton.focus();
    inform(plan.mode === 'embed' ? `Встроено с лицензиями: ${plan.libraryLabels.join(', ')}. Предыдущий вариант доступен в истории.`
      : persisted ? 'Библиотеки заменены ссылками. Предыдущий вариант доступен в истории.'
      : 'Библиотеки заменены ссылками и доступны сейчас. Сохраните HTML и JS до закрытия редактора.', !persisted, !persisted);
  } catch {
    if (request === extractionRequest && extractionOpen) {
      extractionBusy = false;
      extractionApply.disabled = false;
      inform('Не удалось преобразовать библиотеки. Код остался в поле.', true);
    }
  }
});

function closeHistory() {
  if (!historyOpen) return;
  historyOpen = false;
  historyView.hidden = true;
  if (!running && !comparisonOpen && !extractionOpen) codeField.hidden = false;
  restoreEditorPosition();
  updateControls();
}

function openHistory() {
  if (historyOpen || running || modeBusy || !expertMode) return;
  rememberEditorPosition();
  closeWorkspacePanels(false);
  closeLibraryExtraction();
  closeComparison();
  renderHistory();
  codeField.hidden = true;
  historyView.hidden = false;
  historyOpen = true;
  document.querySelector('#history-body').scrollTop = 0;
  updateControls();
}

async function editCheckpoint(entry = null, remove = false) {
  if (!historyOpen || modeBusy || (!entry && !codeField.value.trim())) return;
  const name = document.querySelector('#checkpoint-name');
  document.querySelector('#checkpoint-title').textContent = remove ? 'Удалить контрольную версию?' :
    entry ? 'Переименовать версию' : 'Контрольная версия';
  document.querySelector('#checkpoint-confirm').textContent = remove ? 'Удалить' : entry ? 'Переименовать' : 'Закрепить';
  document.querySelector('#checkpoint-note').textContent = remove ? `Версия «${entry.name}» будет удалена. Текущий код останется в редакторе.` :
    !draftAvailable || draftConflict || !draftWarning.hidden ? 'Автосохранение недоступно. Изменения могут остаться только в этой вкладке.' :
    'Копия кода останется в браузере, даже когда обновятся все 20 записей автоматической истории.';
  document.querySelector('#checkpoint-label').hidden = remove;
  name.disabled = remove;
  name.value = entry?.name ?? '';
  const choice = chooseDialog(checkpointDialog);
  if (!remove) { name.focus(); name.select(); }
  if (await choice !== 'confirm' || !historyOpen) return;
  const label = name.value.trim();
  if (!remove && !label) return;
  const list = historyState.checkpoints;
  if (!entry) {
    list.unshift({ ...captureVersion(codeField.value), name: label });
    document.querySelector('#history-body').scrollTop = 0;
  } else {
    const index = list.indexOf(entry);
    if (index < 0) return;
    if (remove) list.splice(index, 1);
    else list[index] = { ...entry, name: label };
    if (aiComparisonEntry === entry) aiComparisonEntry = remove ? null : list[index];
  }
  persistHistory();
  renderHistory();
  updateControls();
  const target = remove ? null : checkpointList.children[entry ? list.findIndex(item => item.id === entry.id) : 0];
  (target?.querySelector('.checkpoint-name') || checkpointCreate).focus({ preventScroll: true });
}

checkpointCreate.addEventListener('click', () => editCheckpoint());
document.querySelector('#checkpoint-cancel').addEventListener('click', () => checkpointDialog.close('cancel'));

function renderHistory() {
  const latest = latestHistory();
  const currentVerified = historyState.verifiedCode === codeField.value;
  currentHistory.classList.toggle('is-verified', currentVerified);
  currentHistory.replaceChildren();
  const currentTime = historyTime(null, true);
  if (!currentMeasurement) currentMeasurement = { code: codeField.value };
  currentHistory.append(historyMeta(currentTime, currentMeasurement), historyMetrics(currentMeasurement, latest));
  checkpointCreate.disabled = !codeField.value.trim();
  const currentActions = document.createElement('div');
  currentActions.className = 'history-entry-actions';
  const compare = historyAction(null, 'Сравнить с последней прошлой версией', () => {
    closeHistory();
    openComparison();
  });
  compare.append(compareButton.querySelector('svg').cloneNode(true));
  compare.disabled = !latest || latest.code === codeField.value;
  const verified = historyAction('check', currentVerified ? 'Снять отметку верной версии' : 'Отметить текущую версию как верную', () => {
    historyState.verifiedCode = currentVerified ? null : codeField.value;
    persistHistory();
    renderHistory();
  });
  verified.setAttribute('aria-pressed', String(currentVerified));
  currentActions.append(compare, verified);
  currentHistory.append(currentActions);
  document.querySelector('#checkpoint-section').hidden = !historyState.checkpoints.length;
  checkpointList.replaceChildren();
  historyState.checkpoints.forEach(entry => {
    const rename = historyAction('rename', `Переименовать версию «${entry.name}»`, () => editCheckpoint(entry));
    rename.className = 'checkpoint-name';
    const label = document.createElement('span');
    label.textContent = entry.name;
    rename.prepend(label);
    checkpointList.append(historyRow(entry, rename, () => editCheckpoint(entry, true)));
  });
  historyList.replaceChildren();
  historyState.entries.forEach((entry, index) => {
    const metrics = historyMetrics(entry, historyState.entries[index + 1]);
    historyList.append(historyRow(entry, metrics, () => {
      historyState.entries.splice(index, 1);
      persistHistory();
      renderHistory();
      updateControls();
    }));
  });
  document.querySelector('#history-empty').hidden = historyState.entries.length > 0;
}

function historyRow(entry, content, onRemove) {
  const row = document.createElement('li');
  row.className = entry.name ? 'history-row checkpoint-row' : 'history-row history-entry';
  row.classList.toggle('is-verified', entry.verified);
  const time = historyTime(entry.createdAt, false, entry.migrated);
  if (entry.verified) {
    time.querySelector('.history-clock').append(' ✓');
    time.setAttribute('aria-label', `${time.getAttribute('aria-label')}, верная версия`);
  }
  row.append(historyMeta(time, entry), content);
  const actions = document.createElement('div');
  actions.className = 'history-entry-actions';
  const compareEntry = historyAction(null, 'Сравнить эту версию с текущей', () => {
    if (running || modeBusy) return;
    closeHistory();
    openComparison(entry);
  });
  compareEntry.append(compareButton.querySelector('svg').cloneNode(true));
  compareEntry.disabled = entry.code === codeField.value;
  const remove = historyAction('delete', entry.name ? 'Удалить контрольную версию' : 'Удалить версию', onRemove);
  const context = draftContext(entry.context);
  const restore = historyAction('restore', 'Вернуть версию', async () => {
    if (running || modeBusy) return;
    const current = codeField.value;
    closeHistory();
    if (!await confirmReplacement(entry.code, context) || codeField.value !== current) return;
    replaceCode(entry.code, true, false, context);
    const example = examples.find(item => context.scope === `example:${item.id}`);
    if (example) setAiProject(example.category === 'media' ? 'application' : 'game');
    historyState.verifiedCode = entry.verified ? entry.code : null;
    persistHistory();
    inform('Версия восстановлена. Предыдущий текущий код сохранён в истории.');
  });
  restore.disabled = entry.code === codeField.value && sameDraftContext(context);
  actions.append(compareEntry, remove, restore);
  row.append(actions);
  return row;
}

function closeComparison() {
  if (!comparisonOpen) return;
  comparisonOpen = false;
  resetComparisonGame();
  comparison.hidden = true;
  comparison.classList.remove('has-custom-scrollbar');
  comparisonScrollbar.hidden = true;
  comparisonSource.textContent = '';
  comparisonTotal.textContent = formatSymbolCount(0);
  comparisonAdded.textContent = formatSymbolCount(0);
  comparisonRemoved.textContent = formatSymbolCount(0);
  diffContent.replaceChildren();
  comparisonParts = [];
  comparisonExpanded.clear();
  clearComparisonEditor();
  if (!running && !historyOpen && !extractionOpen) codeField.hidden = false;
  restoreEditorPosition();
  updateControls();
}

let comparisonParts = [];
let comparisonCompact = true;
const comparisonExpanded = new Set();
const comparisonCompactButton = document.querySelector('#comparison-compact');

function comparisonHiddenGaps(parts) {
  return comparisonCompact ? comparisonLineGaps(parts).gaps.filter(gap => !comparisonExpanded.has(gap.id)) : [];
}

function comparisonGapButton(gap) {
  const suffix = gap.count % 10 === 1 && gap.count % 100 !== 11 ? 'а' : gap.count % 10 >= 2 && gap.count % 10 <= 4 && (gap.count % 100 < 12 || gap.count % 100 > 14) ? 'и' : '';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'comparison-gap';
  button.textContent = `… ${formatUIInteger(gap.count)} строк${suffix}`;
  button.setAttribute('aria-label', `Показать скрытые строки: ${formatUIInteger(gap.count)}`);
  button.title = 'Показать этот участок';
  button.dataset.lines = String(gap.count);
  button.addEventListener('click', () => {
    const top = comparisonScrollTarget().scrollTop;
    comparisonExpanded.add(gap.id);
    renderComparisonContent();
    const target = comparisonScrollTarget();
    target.scrollTop = top;
    requestAnimationFrame(() => { target.scrollTop = top; updateComparisonScrollbar(); });
  });
  return button;
}

function renderComparisonContent() {
  const nodes = comparisonChunks(comparisonParts, comparisonHiddenGaps(comparisonParts)).map(part => {
    if (part.type === 'gap') return comparisonGapButton(part.gap);
    if (part.type === 'same') return document.createTextNode(part.text);
    const mark = document.createElement('span');
    mark.className = `diff-${part.type}`;
    mark.textContent = part.text;
    return mark;
  });
  diffContent.replaceChildren(...nodes);
  comparisonCompactButton.setAttribute('aria-pressed', String(comparisonCompact));
  aiLabelButton(comparisonCompactButton,'fold',comparisonCompact ? 'Кратко' : 'Полностью');
  comparisonCompactButton.title = comparisonCompact ? 'Показать все строки' : 'Скрыть одинаковые строки';
  renderComparisonEditor(comparisonParts);
  updateComparisonScrollbar();
}

comparisonCompactButton.addEventListener('click', () => {
  comparisonCompact = !comparisonCompact;
  comparisonExpanded.clear();
  if (comparisonEditorView) OneHTMLCodeMirror.unfoldAll(comparisonEditorView);
  renderComparisonContent();
  comparisonScrollTarget().scrollTop = 0;
});

function openComparison(baseline = latestHistory()) {
  if (!baseline || running) return;
  rememberEditorPosition();
  closeWorkspacePanels(false);
  closeLibraryExtraction();
  clearComparisonEditor();
  comparisonParts = codeDiff(baseline.code, codeField.value);
  comparisonCompact = true;
  comparisonExpanded.clear();
  let added = 0;
  let removed = 0;
  for (const part of comparisonParts) {
    if (part.type === 'added') added += symbolCount(part.text);
    if (part.type === 'removed') removed += symbolCount(part.text);
  }
  comparisonTotal.textContent = formatSymbolCount(symbolCount(codeField.value));
  comparisonAdded.textContent = formatSymbolCount(added);
  comparisonRemoved.textContent = formatSymbolCount(removed);
  comparison.scrollTop = 0;
  comparison.hidden = false;
  codeField.hidden = true;
  comparisonOpen = true;
  resetComparisonGame(baseline);
  aiComparisonEntry = baseline;
  renderComparisonContent();
  updateControls();
}

function comparisonScrollTarget() { return comparisonEditorView?.scrollDOM || comparison; }

function positionComparisonScrollbar() {
  if (comparisonScrollbar.hidden) return;
  const target = comparisonScrollTarget();
  const scrollRange = target.scrollHeight - target.clientHeight;
  const travel = comparisonScrollbar.clientHeight - comparisonScrollbarThumb.offsetHeight;
  const progress = scrollRange > 0 ? target.scrollTop / scrollRange : 0;
  comparisonScrollbarThumb.style.transform = `translateY(${Math.round(travel * progress)}px)`;
  comparisonScrollbar.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
}

function updateComparisonScrollbar() {
  if (!comparisonOpen || comparisonGameMode) {
    comparisonScrollbar.hidden = true;
    comparison.classList.remove('has-custom-scrollbar');
    return;
  }
  const target = comparisonScrollTarget();
  const needed = target.scrollHeight > target.clientHeight + 1;
  comparison.classList.toggle('has-custom-scrollbar', needed);
  comparisonScrollbar.hidden = !needed;
  if (!needed) return;
  const trackHeight = comparisonScrollbar.clientHeight;
  comparisonScrollbarThumb.style.height = `${Math.min(trackHeight, Math.max(48, Math.round(trackHeight * target.clientHeight / target.scrollHeight)))}px`;
  positionComparisonScrollbar();
}

comparison.addEventListener('scroll', positionComparisonScrollbar);
window.addEventListener('resize', updateComparisonScrollbar);
comparisonScrollbar.addEventListener('pointerdown', event => {
  if (comparisonScrollbar.hidden || event.button !== 0) return;
  event.preventDefault();
  const thumbTop = comparisonScrollbarThumb.getBoundingClientRect().top;
  const offset = event.target === comparisonScrollbarThumb ? event.clientY - thumbTop : comparisonScrollbarThumb.offsetHeight / 2;
  comparisonScrollbar.setPointerCapture(event.pointerId);
  function move(pointer) {
    const track = comparisonScrollbar.getBoundingClientRect();
    const travel = track.height - comparisonScrollbarThumb.offsetHeight;
    if (travel <= 0) return;
    const position = Math.max(0, Math.min(travel, pointer.clientY - track.top - offset));
    const target = comparisonScrollTarget();
    target.scrollTop = position / travel * (target.scrollHeight - target.clientHeight);
  }
  move(event);
  function stop() {
    comparisonScrollbar.removeEventListener('pointermove', move);
    comparisonScrollbar.removeEventListener('pointerup', stop);
    comparisonScrollbar.removeEventListener('pointercancel', stop);
  }
  comparisonScrollbar.addEventListener('pointermove', move);
  comparisonScrollbar.addEventListener('pointerup', stop);
  comparisonScrollbar.addEventListener('pointercancel', stop);
});
comparisonScrollbar.addEventListener('keydown', event => {
  const target = comparisonScrollTarget();
  const step = Math.max(40, Math.round(target.clientHeight * .1));
  const movements = { ArrowUp: -step, ArrowDown: step, PageUp: -target.clientHeight, PageDown: target.clientHeight };
  if (event.key in movements) target.scrollTop += movements[event.key];
  else if (event.key === 'Home') target.scrollTop = 0;
  else if (event.key === 'End') target.scrollTop = target.scrollHeight;
  else return;
  event.preventDefault();
});

function saveDraftNow(continueHere = false) {
  if (!draftAvailable || (draftConflict && !continueHere)) return Promise.resolve();
  clearTimeout(draftSaveTimer);
  draftSaveTimer = undefined;
  const code = codeField.value;
  const context = currentDraftContext();
  const history = { entries: historyState.entries.slice(), checkpoints: historyState.checkpoints.slice(), verifiedCode: historyState.verifiedCode };
  const historyVersion = historyRevision;
  const revision = ++draftRevision;
  setDraftStatus('Сохранение…');
  const operation = draftQueue.catch(() => {}).then(() => {
    if (draftConflict && !continueHere) throw Object.assign(new Error('Draft conflict'), { name: 'DraftConflictError' });
    return writeDraftSnapshot(code, context, history, continueHere, historyVersion !== savedHistoryRevision);
  });
  draftQueue = operation;
  operation.then(
    savedHistory => {
      savedHistoryRevision = historyVersion;
      if (continueHere) {
        historyState = savedHistory;
        draftConflict = false;
        document.querySelector('#draft-conflict').hidden = true;
      }
      draftWarning.hidden = true;
      if (revision === draftRevision) setDraftStatus('Сохранено');
    },
    error => {
      if (error?.name === 'DraftConflictError') {
        draftConflict = true;
        clearTimeout(draftSaveTimer);
        draftSaveTimer = undefined;
        document.querySelector('#draft-conflict').hidden = false;
        setDraftStatus('Другая вкладка', true);
        return;
      }
      if (revision === draftRevision) {
        setDraftStatus('Не сохранено', true);
        draftWarning.textContent = 'Черновик не сохранён. Сохраните код HTML-файлом.';
        draftWarning.hidden = false;
      }
    }
  );
  return operation;
}

function scheduleDraftSave() {
  if (currentMeasurement && currentMeasurement.code !== codeField.value) currentMeasurement = null;
  if (!draftAvailable || draftConflict) return;
  clearTimeout(draftSaveTimer);
  draftRevision += 1;
  setDraftStatus('Сохранение…');
  draftSaveTimer = setTimeout(() => { void saveDraftNow().catch(() => {}); }, 700);
}

function flushPendingDraft() {
  if (draftSaveTimer) void saveDraftNow().catch(() => {});
}
window.addEventListener('pagehide', flushPendingDraft);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushPendingDraft();
});
document.querySelector('#draft-continue').addEventListener('click', async () => {
  if (!draftConflict || modeBusy) return;
  modeBusy = true;
  codeField.disabled = true;
  updateControls();
  try {
    await saveDraftNow(true);
    inform('Работа продолжена здесь. Автосохранение включено.');
  } catch { /* The save handler keeps the conflict notice or reports storage failure. */ }
  finally { modeBusy = false; codeField.disabled = false; updateControls(); }
});

function chooseDialog(dialog) {
  return new Promise(resolve => {
    dialog.returnValue = '';
    dialog.addEventListener('close', () => resolve(dialog.returnValue || 'cancel'), { once: true });
    dialog.showModal();
  });
}

async function confirmReplacement(nextCode, nextContext = null) {
  if (!expertMode || !codeField.value || (codeField.value === nextCode && (!nextContext || sameDraftContext(nextContext)))) return true;
  return await chooseDialog(replaceDialog) === 'replace';
}

function replaceCode(code, archive = false, fromPrompt = false, nextContext = null) {
  if (fromPrompt) code = bindPromptMedia(code);
  closeWorkspacePanels(false);
  closeLibraryExtraction();
  closeHistory();
  if (archive) archiveCode(codeField.value, code, nextContext);
  else if (codeField.value !== code && historyState.verifiedCode !== null) {
    historyState.verifiedCode = null;
    persistHistory();
  }
  closeComparison();
  clearRuntimeError();
  if (nextContext) {
    selectGameStorage(nextContext.scope);
    currentFilename = nextContext.filename;
  }
  codeField.value = code;
  resetCodeEdits();
  codeField.scrollTop = 0;
  codeField.scrollLeft = 0;
  scheduleDraftSave();
  updateControls();
  requestSmartFold();
}

function offerManualPaste() {
  closeWorkspacePanels(false);
  replaceOnNextPaste = true;
  codeField.focus();
  codeField.select();
  inform('Буфер недоступен. Код выделен — выберите «Вставить» в меню поля.', false, true);
}

async function readClipboardWithTimeout() {
  let timer;
  try {
    return await Promise.race([
      navigator.clipboard.readText(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('clipboard-timeout')), 12_000);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function updateControls() {
  updateQualityState();
  updatePreviewPicker();
  const empty = !codeField.value.trim();
  pasteButton.disabled = running || readingClipboard || modeBusy || extractionOpen || Boolean(currentPanel());
  clearButton.disabled = !codeField.value || running || readingClipboard || modeBusy || extractionOpen || Boolean(currentPanel());
  saveButton.disabled = empty || extractionOpen;
  shareButton.disabled = empty || extractionOpen;
  runButton.disabled = modeBusy || extractionOpen || comparisonOpen || (!running && (empty || readingClipboard));
  expertButton.disabled = modeBusy;
  importButton.disabled = modeBusy || extractionOpen;
  aiButton.disabled = modeBusy || extractionOpen;
  examplesButton.disabled = modeBusy || extractionOpen;
  extractionButton.disabled = !expertMode || running || modeBusy || readingClipboard || codeField.readOnly || (!extractionOpen && !/data-onehtml-(?:library|modules)\s*=|<script\b[^>]*\btype\s*=\s*["']?(?:module|importmap)\b/i.test(codeField.value) && !libraryMatches(codeField.value).length);
  extractionButton.setAttribute('aria-pressed', String(extractionOpen));
  extractionButton.title = extractionOpen ? 'Вернуться к редактору' : 'Встроить библиотеки или заменить их ссылками';
  const baseline = latestHistory();
  compareButton.disabled = !expertMode || running || modeBusy || (!comparisonOpen && (!baseline || baseline.code === codeField.value));
  historyButton.disabled = !expertMode || running || modeBusy;
  historyButton.setAttribute('aria-pressed', String(historyOpen));
  historyButton.title = historyOpen ? 'Закрыть историю версий' : 'История версий';
  compareButton.setAttribute('aria-pressed', String(comparisonOpen));
  compareButton.setAttribute('aria-label', comparisonOpen ? 'Закрыть сравнение' : 'Сравнить с последней прошлой версией');
  compareButton.title = comparisonOpen ? 'Закрыть сравнение' : 'Сравнить с последней прошлой версией';
  const action = running ? 'Стоп' : 'Запустить';
  runButton.setAttribute('aria-label', action);
  runButton.title = action;
  document.querySelector('#play-icon').hidden = running;
  document.querySelector('#stop-icon').hidden = !running;
  expertButton.setAttribute('aria-pressed', String(expertMode));
  expertButton.title = expertMode ? 'Вернуться в простой режим' : 'Включить экспертный режим';
  networkButton.disabled = modeBusy;
  networkButton.setAttribute('aria-pressed', String(networkAllowed));
  networkButton.title = networkAllowed
    ? 'Интернет включён — нажмите, чтобы выключить'
    : 'Интернет выключен — нажмите, чтобы включить';
  document.querySelector('#network-on-icon').hidden = !networkAllowed;
  document.querySelector('#network-off-icon').hidden = networkAllowed;
  networkButton.classList.toggle('is-off', !networkAllowed);
  storageButton.disabled = modeBusy;
  storageButton.setAttribute('aria-pressed', String(gameStorageAllowed));
  storageButton.title = gameStorageAllowed
    ? 'Хранилище игры включено — нажмите, чтобы выключить'
    : 'Хранилище игры выключено — нажмите, чтобы включить';
  document.querySelector('#storage-on-icon').hidden = !gameStorageAllowed;
  document.querySelector('#storage-off-icon').hidden = gameStorageAllowed;
  storageButton.classList.toggle('is-off', !gameStorageAllowed);
  updateWorkspaceUI();
  updateAlternativeEditor();
  updateCodeTools();
  updateAiControls();
  updateDiagnostics();
  updateExampleLessonControls();
  updateCodeGuide();
}

codeField.addEventListener('input', event => {
  const pasted = pendingNativePaste !== null || event?.inputType === 'insertFromPaste';
  cancelSmartFold();
  if (pasted) {
    const before=codeField.value, next=bindPromptMedia(before);
    if(next!==before) {
      const position=codeField.selectionStart, patch=editPatch(before,next);
      codeField.value=next;
      const caret=position<=patch.start?position:position+next.length-before.length;
      codeField.setSelectionRange(caret,caret);
    }
  }
  recordCodeEdit(event);
  closeLibraryExtraction();
  hideLibraryRequest();
  if (pendingNativePaste !== null) {
    archiveCode(pendingNativePaste, codeField.value);
    pendingNativePaste = null;
  } else if (historyState.verifiedCode !== null && historyState.verifiedCode !== codeField.value) {
    historyState.verifiedCode = null;
    persistHistory();
  }
  replaceOnNextPaste = false;
  inform();
  if (running) {
    errorTarget = null;
    document.querySelector('#error-line').hidden = true;
    updateLocalAccessHint();
  } else clearRuntimeError();
  scheduleDraftSave();
  updateControls();
  if (event?.inputType === 'insertFromPaste') promptMediaNotice();
  if (pasted) requestSmartFold();
});
function pasteHtmlBlocks(text) {
  if (!/^[ \t]{0,3}(?:`{3,}|~{3,})/m.test(text) || /^\s*<(?:!doctype\b|[a-z][\w:-]*\b)/i.test(text)) return [];
  return aiResponsePlan(text).blocks.filter(block => block.code.trim());
}

async function reviewPaste(text, blocks, replace, confirmed = false) {
  const before = codeField.value, context = currentDraftContext(), selection = editSelection();
  const dialog = document.querySelector('#paste-review');
  const choice = document.querySelector('#paste-review-choice');
  const source = document.querySelector('#paste-review-source');
  const confirm = document.querySelector('#paste-review-confirm');
  document.querySelector('#paste-review-note').textContent = replace ? 'Вставка заменит весь код в редакторе.'
    : selection.start === selection.end ? 'Вставка в позиции курсора.' : 'Вставка заменит выделенный текст.';
  choice.replaceChildren();
  if (blocks.length > 1) choice.add(new Option('Выберите блок HTML', ''));
  blocks.forEach(({ code }, i) => choice.add(new Option(`HTML${blocks.length > 1 ? ' ' + (i + 1) : ''} · ${formatUIInteger(symbolCount(code))} симв.`, String(i))));
  choice.add(new Option('Весь ответ с Markdown', 'raw'));
  function previewChoice() {
    const raw = choice.value === 'raw', block = blocks[choice.value];
    source.value = raw ? text : block?.code || '';
    source.scrollTop = source.scrollLeft = 0;
    confirm.disabled = !source.value;
    confirm.textContent = raw ? 'Вставить всё' : 'Вставить HTML';
    const notes = block ? aiResponseWarnings(block.code) : [];
    if (block && !block.completeFence) notes.unshift('Блок Markdown не закрыт. Ответ мог оборваться.');
    document.querySelector('#paste-review-warning').textContent = notes.join(' ');
  }
  choice.onchange = previewChoice;
  previewChoice();
  const action = await chooseDialog(dialog);
  const code = source.value;
  choice.onchange = null;
  source.value = '';
  if (action !== 'paste' || !code) return;
  if (replace && !confirmed && !await confirmReplacement(code)) return;
  if (codeField.value !== before || !sameDraftContext(context) || codeField.disabled || (!replace && codeField.readOnly)) {
    inform('Код или режим изменился. Повторите вставку.');
    return;
  }
  if (replace) {
    replaceCode(code, true, true);
    inform('Код вставлен. Можно запускать.');
  } else {
    const next = before.slice(0, selection.start) + code + before.slice(selection.end);
    const caret = selection.start + code.length;
    codeField.focus();
    if (next === before) { codeField.setSelectionRange(caret, caret); return; }
    pendingNativePaste = before;
    changeCodeFromEditor(next, { start: caret, end: caret });
  }
  promptMediaNotice();
}

// Keep ordinary native paste, including selection handling, in the editor.
function handleCodePaste(event) {
  const replace = replaceOnNextPaste;
  replaceOnNextPaste = false;
  const text = event.clipboardData?.getData('text/plain');
  if (typeof text === 'string' && !codeField.disabled && (replace || !codeField.readOnly)) {
    const blocks = pasteHtmlBlocks(text);
    if (blocks.length) {
      event.preventDefault();
      inform();
      void reviewPaste(text, blocks, replace, true);
      return true;
    }
  }
  if (!replace || typeof text !== 'string') {
    pendingNativePaste = codeField.value;
    setTimeout(() => { pendingNativePaste = null; }, 0);
    return false;
  }
  event.preventDefault();
  if (!text.trim()) {
    inform('В буфере обмена нет текста. Сначала скопируйте HTML-код.');
    return true;
  }
  replaceCode(text, true, true);
  inform('Код вставлен. Можно запускать.');
  promptMediaNotice();
  return true;
}
codeField.addEventListener('paste', handleCodePaste);
pasteButton.addEventListener('click', async () => {
  const previous = codeField.value;
  if (!navigator.clipboard?.readText) {
    if (await confirmReplacement(null)) offerManualPaste();
    return;
  }
  readingClipboard = true;
  updateControls();
  inform('Читаю буфер… Подтвердите вставку в запросе браузера.', false, true);
  try {
    const text = await readClipboardWithTimeout();
    if (codeField.value !== previous) {
      inform('Код уже изменён. Нажмите «Вставить» ещё раз, чтобы заменить его.');
      return;
    }
    if (!text.trim()) {
      inform('В буфере обмена нет текста. Сначала скопируйте HTML-код.');
      return;
    }
    const blocks = pasteHtmlBlocks(text);
    if (blocks.length) {
      inform();
      replaceOnNextPaste = false;
      await reviewPaste(text, blocks, true);
      return;
    }
    if (!await confirmReplacement(text)) {
      inform();
      return;
    }
    if (codeField.value !== previous) {
      inform('Код изменён. Нажмите «Вставить» ещё раз, чтобы заменить его.');
      return;
    }
    replaceOnNextPaste = false;
    replaceCode(text, true, true);
    inform('Код вставлен. Можно запускать.');
    promptMediaNotice();
  } catch {
    if (codeField.value === previous) {
      if (await confirmReplacement(null)) offerManualPaste();
    }
    else inform('Код изменён, пока браузер запрашивал буфер. Нажмите «Вставить» ещё раз.');
  } finally {
    readingClipboard = false;
    updateControls();
  }
});

function stopPreview() {
  cancelPreviewPicker(false, true);
  rememberEditorPosition();
  closeWorkspacePanels(false);
  previewRequest += 1;
  // Removing the document tears down its timers, media and event handlers.
  activeFrame = null;
  preview.replaceChildren();
  preview.hidden = true;
  codeField.hidden = false;
  running = false;
  previewCode = null;
  setPreviewExpanded(false);
  restoreEditorPosition();
  resetNetworkStatus();
  activeBundledLibraries = [];
  activeResourceWarning = '';
  updateLocalAccessHint();
}

async function startPreview(replaceLibraries = true) {
  rememberEditorPosition();
  closeWorkspacePanels(false);
  const request = ++previewRequest;
  const code = codeField.value;
  try {
    const prepared = await prepareApplicationHtml(code, replaceLibraries);
    if (request !== previewRequest || code !== codeField.value) return;
    if (requestLibraries(prepared, 'run')) return;
    hideLibraryRequest();
    closeHistory();
    closeComparison();
    clearRuntimeError();
    const frame = makePreview(prepared.html, previewNetworkAllowed(), gameStorageAllowed ? gameStorageSnapshot() : null);
    errorSource = prepared.html === code ? { code, ...frame.previewOffset } : null;
    beginDiagnosticRun(code, errorSource, prepared.html);
    resetNetworkStatus();
    if (!isSplitWorkspace()) codeField.blur();
    codeField.hidden = !isSplitWorkspace();
    preview.hidden = false;
    activeFrame = frame;
    sizeDesktopPreview();
    preview.replaceChildren(frame);
    if (gameStorageAllowed) registerGameStorageFrame(frame);
    running = true;
    previewCode = code;
    activeBundledLibraries = bundledLibraryLabels(prepared);
    activeResourceWarning = resourceSizeWarning(new Blob([prepared.html]).size, 'document')
      || resourceSizeWarning((prepared.bundledLibraryDetails || []).reduce((max, item) => Math.max(max, item.addedBytes), 0), 'library');
    mediaPreparationWarning(prepared);
    updateLocalAccessHint();
  } catch (error) {
    if (request !== previewRequest) return;
    stopPreview();
    inform(libraryCacheMessage(error, 'Не удалось открыть игру. Код остался в поле.'), true);
  } finally {
    if (request === previewRequest) updateControls();
  }
}

runButton.addEventListener('click', async () => {
  inform();
  if (running) stopPreview();
  else if (codeField.value.trim()) await startPreview();
  updateControls();
});

expertButton.addEventListener('click', () => {
  if (modeBusy) return;
  closeWorkspacePanels(false);
  closeLibraryExtraction();
  previewRequest += 1;
  const wasRunning = running;
  if (wasRunning) stopPreview();
  closeHistory();
  closeComparison();
  expertMode = !expertMode;
  const settingsSaved = saveSettings();
  if (wasRunning && settingsSaved) inform('Игра остановлена при смене режима.');
  updateControls();
});

networkButton.addEventListener('click', async () => {
  networkAllowed = !networkAllowed;
  const settingsSaved = saveSettings();
  if (comparisonOpen && comparisonGameMode) await startComparisonGame();
  if (running) {
    stopPreview();
    await startPreview();
    if (running && settingsSaved) inform('Настройка интернета изменена. Игра перезапущена.');
  }
  updateControls();
});

storageButton.addEventListener('click', async () => {
  if (!expertMode || modeBusy) return;
  gameStorageAllowed = !gameStorageAllowed;
  const settingsSaved = saveSettings();
  if (comparisonOpen && comparisonGameMode) await startComparisonGame();
  if (running) {
    stopPreview();
    await startPreview();
    if (running && settingsSaved) inform('Настройка хранилища изменена. Игра перезапущена.');
  }
  updateControls();
});

async function restoreStartupDraft() {
  modeBusy = true;
  codeField.disabled = true;
  setDraftStatus('Открываю черновик…');
  updateControls();
  let timer;
  try {
    const [saved, state, previous, context] = await Promise.race([
      readDraftSnapshot(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('draft-timeout')), 4000); })
    ]);
    draftAvailable = true;
    if (typeof saved === 'string') {
      const restored = draftContext(context ?? { scope: storedGameScope() });
      selectGameStorage(restored.scope);
      currentFilename = restored.filename;
      codeField.value = saved;
      if (!context) scheduleDraftSave();
    }
    if (state && Array.isArray(state.entries)) {
      const migratedAt = Date.now();
      const hasMissingTime = state.entries.some(entry => entry && !Number.isFinite(entry.createdAt));
      historyState = {
        checkpoints: draftCheckpoints(state),
        entries: draftVersions(state.entries).slice(0, 20).map(entry => ({
          id: entry.id,
          code: entry.code,
          context: draftContext(entry.context),
          createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : migratedAt,
          migrated: entry.migrated === true || !Number.isFinite(entry.createdAt),
          verified: entry.verified === true
        })),
        verifiedCode: typeof state.verifiedCode === 'string' && state.verifiedCode === codeField.value ? state.verifiedCode : null
      };
      if (hasMissingTime) persistHistory();
    } else if (previous !== null) {
      historyState.entries = [{ id: 'legacy-previous', code: previous, createdAt: Date.now(), migrated: true, verified: false }];
      persistHistory();
    }
    if (!draftSaveTimer) setDraftStatus('Сохранено');
  } catch {
    draftAvailable = false;
    setDraftStatus('Не сохраняется', true);
    draftWarning.textContent = 'Автосохранение недоступно. Сохраните код HTML-файлом.';
    draftWarning.hidden = false;
  } finally {
    clearTimeout(timer);
    await loadLibraryCache();
    await loadMediaCache();
    loadPromptMediaState();
    loadAiPromptSettings();
    modeBusy = false;
    codeField.disabled = false;
    resetCodeEdits();
    updateControls();
    requestSmartFold();
  }
}

importButton.addEventListener('click', () => {
  if (expertMode && !modeBusy) importFile.click();
});

compareButton.addEventListener('click', () => {
  if (!expertMode || running || modeBusy) return;
  closeHistory();
  if (comparisonOpen) closeComparison();
  else openComparison();
});

historyButton.addEventListener('click', () => {
  if (!expertMode || running || modeBusy) return;
  if (historyOpen) closeHistory();
  else openHistory();
});
document.querySelector('#history-close').addEventListener('click', closeHistory);
document.querySelector('#comparison-close').addEventListener('click', closeComparison);

importFile.addEventListener('change', async () => {
  const file = importFile.files?.[0];
  importFile.value = '';
  if (!expertMode || !file) return;
  if (!/\.html?$/i.test(file.name)) {
    inform('Выберите файл с расширением .html или .htm.', true);
    return;
  }
  try {
    const code = await file.text();
    if (!expertMode) return;
    const context = { scope: `file:${file.name.slice(0, 170)}`, filename: htmlFilename(file.name) };
    if (!await confirmReplacement(code, context)) return;
    if (running) stopPreview();
    replaceOnNextPaste = false;
    replaceCode(code, true, true, context);
    inform('HTML-файл открыт в редакторе.');
    promptMediaNotice();
  } catch {
    inform('Не удалось прочитать HTML-файл. Текущий код сохранён.', true);
  }
});

function updateSaveLibrariesDescription() {
  if (!saveLibrariesDescription) return;
  const { available, addedBytes, missing, modules } = saveLibrariesDescription;
  const checked = available && saveLibrariesField.checked;
  const separate = saveLibrariesMode.value === 'files';
  saveLibrariesMode.hidden = !checked;
  saveLibrariesMode.disabled = !checked;
  saveLibrariesLabel.textContent = separate ? 'Сохранить библиотеки рядом с HTML' : 'Встроить библиотеки в файл';
  if (checked && separate) {
    saveLibrariesHint.textContent = 'HTML и JS скачаются отдельными файлами. Сохраните их в одну папку. Лицензии включены в JS. ' + libraryPlacementHint('files')
      + (modules ? ' Модульные файлы требуют HTTP: для запуска без сервера выберите встраивание в HTML.' : '')
      + (missing ? ' Неподготовленные библиотеки останутся по исходным ссылкам.' : '');
  } else if (checked) {
    const size = (addedBytes / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
    saveLibrariesHint.textContent = `С библиотеками размер увеличится примерно на ${size} КБ; редактировать файл будет сложнее.`
      + (missing ? ' Остальные библиотеки останутся по внешним ссылкам.' : '');
  } else {
    saveLibrariesHint.textContent = available ? 'Подключения библиотек останутся как в исходном коде.'
      : missing ? 'Библиотек ещё нет в редакторе. Запустите игру, чтобы скачать их или выбрать локальные файлы.'
        : 'В этом коде нет библиотек для встраивания.';
  }
}

saveLibrariesField.addEventListener('change', () => { updateSaveLibrariesDescription(); void updateSaveMediaDescription(); });
saveLibrariesMode.addEventListener('change', () => { updateSaveLibrariesDescription(); void updateSaveMediaDescription(); });
let saveMediaRevision = 0;
let savePreparedExport = null;
async function updateSaveMediaDescription() {
  const revision = ++saveMediaRevision;
  savePreparedExport = null;
  document.querySelector('#save-dependencies').hidden = true;
  const send = document.querySelector('#save-send'); send.disabled = true;
  const sendStatus = document.querySelector('#save-send-status'); sendStatus.textContent = '';
  const field = document.querySelector('#save-media'), hint = document.querySelector('#save-media-hint');
  const code = codeField.value;
  const refs = mediaBindings(codeField.value).filter(ref => ref.id);
  const ids = [...new Set(refs.filter(ref => ref.entry).map(ref => ref.id))];
  const bytes = ids.reduce((sum,id) => sum + mediaCache.get(id).blob.size,0);
  hint.textContent = field.checked && !field.disabled
    ? `Медиа будут внутри HTML: ${diagnosticSize(bytes)} исходных файлов. При встраивании объём данных увеличивается примерно на треть.`
    : 'Медиа и модели сохранятся как в коде, без подстановки файлов из кэша.';
  if (refs.some(ref => !ref.entry)) hint.textContent += ' Часть выбранных файлов отсутствует. Выберите их снова в «Ресурсах».';
  if (scanMedia(codeField.value).reason) hint.textContent += ' ' + scanMedia(codeField.value).reason;
  const result = document.querySelector('#save-result-size');
  result.textContent = 'Считаю размер HTML…'; confirmSaveButton.disabled = true;
  try {
    const libraries = !saveLibrariesField.disabled && saveLibrariesField.checked;
    const media = !field.disabled && field.checked;
    const name = filenameField.value;
    const separate = libraries && saveLibrariesMode.value === 'files';
    const prepared = separate ? await prepareApplicationFiles(code, name, media) : await prepareApplicationHtml(code, libraries, media);
    if (revision !== saveMediaRevision || code !== codeField.value || name !== filenameField.value || currentPanel() !== saveDialog) return;
    const bytes = new Blob([prepared.html]).size;
    const total = prepared.files?.reduce((sum, file) => sum + new Blob([file.content]).size, 0) || bytes;
    const warning = resourceSizeWarning(total, 'document');
    result.textContent = `Размер HTML: ${diagnosticSize(bytes)}${prepared.files?.length > 1 ? '; все файлы: ' + diagnosticSize(total) + '. JS скачаются отдельно.' : '.'}${warning ? ' ' + warning : ''}`;
    result.classList.toggle('resource-warning', Boolean(warning));
    savePreparedExport = { code, name, prepared, separate };
    if (prepared.files?.length > 1) sendStatus.textContent = 'Для отправки одним файлом выберите «Внутри HTML».';
    else send.disabled = false;
    try { renderSaveReport(prepared); }
    catch { result.textContent += ' Не удалось проверить зависимости. Проверьте скачанный файл без сети.'; }
  } catch (error) {
    if (revision === saveMediaRevision) result.textContent = libraryCacheMessage(error, 'Размер не рассчитан. Попробуйте открыть сохранение ещё раз.');
  } finally {
    if (revision === saveMediaRevision) confirmSaveButton.disabled = false;
  }
}
document.querySelector('#save-media').addEventListener('change', updateSaveMediaDescription);
filenameField.addEventListener('input', () => {
  if (currentPanel() !== saveDialog) return;
  // Only a multi-file export needs to reserve the new name and rewrite paths.
  if (savePreparedExport && !savePreparedExport.separate && savePreparedExport.code === codeField.value) {
    savePreparedExport.name = filenameField.value;
    document.querySelector('#save-send-status').textContent = '';
  } else void updateSaveMediaDescription();
});

saveButton.addEventListener('click', async () => {
  if (currentPanel() === saveDialog) { closeWorkspacePanel(); return; }
  const code = codeField.value;
  let prepared;
  try { prepared = await prepareGameHtml(code); }
  catch (error) {
    inform(libraryCacheMessage(error, 'Не удалось подготовить HTML. Код остался в поле.'), true);
    return;
  }
  if (code !== codeField.value) return;
  saveOptions.hidden = false;
  document.querySelector('#save-dependencies').open = false;
  saveFilesPanel.hidden = true;
  saveFileList.replaceChildren();
  saveTitle.textContent = 'Сохранить HTML';
  document.querySelector('#save-send').hidden = false;
  confirmSaveButton.hidden = false;
  panelIconButton(cancelSaveButton, 'back', 'Отмена');
  const available = Boolean(prepared.bundledLibraries?.length);
  saveLibrariesField.disabled = !available;
  const preference = extractedSavePreference(code);
  saveLibrariesField.checked = available && preference !== 'cdn';
  saveLibrariesMode.value = preference === 'files' ? 'files' : 'inline';
  saveLibrariesOption.classList.toggle('is-disabled', !available);
  saveLibrariesDescription = { available, missing: Boolean(prepared.missingLibraries?.length), modules: prepared.modules,
    addedBytes: Math.max(0, new Blob([prepared.html]).size - new Blob([code]).size) };
  updateSaveLibrariesDescription();
  const mediaRefs = mediaBindings(code).filter(ref => ref.id), mediaField = document.querySelector('#save-media');
  document.querySelector('#save-media-options').hidden = !mediaRefs.length && !scanMedia(code).reason;
  mediaField.disabled = !mediaRefs.some(ref => ref.entry);
  mediaField.checked = !mediaField.disabled;
  filenameField.value = currentFilename;
  void updateSaveMediaDescription();
  showWorkspacePanel(saveDialog);
  filenameField.focus();
  filenameField.select();
});
clearButton.addEventListener('click', () => {
  if (!codeField.value || running) return;
  closeHistory();
  inform();
  clearDialog.showModal();
});
document.querySelector('#cancel-clear').addEventListener('click', () => clearDialog.close());
document.querySelector('#clear-form').addEventListener('submit', event => {
  event.preventDefault();
  if (running) return;
  clearDialog.close();
  replaceCode('', false, false, { scope: 'workspace', filename: 'game.html' });
  replaceOnNextPaste = false;
  inform('Код очищен.');
});
shareButton.addEventListener('click', async () => {
  if (!codeField.value.trim()) return;
  inform();
  try {
    const code = codeField.value;
    const prepared = await prepareApplicationHtml(code);
    if (code !== codeField.value) return;
    if (requestLibraries(prepared, 'share')) return;
    hideLibraryRequest();
    mediaPreparationWarning(prepared);
    const result = await shareHtml(prepared.html, currentFilename);
    if (result === 'unsupported') {
      inform('Передача HTML-файла здесь недоступна. Сохраните его и отправьте через приложение «Файлы».');
    }
  } catch (error) {
    inform(libraryCacheMessage(error, 'Не удалось отправить HTML-файл. Сохраните его и отправьте через приложение «Файлы».'), true);
  }
});
cancelSaveButton.addEventListener('click', () => closeWorkspacePanel());
document.querySelector('#save-send').addEventListener('click', async () => {
  const snapshot = savePreparedExport, button = document.querySelector('#save-send'), status = document.querySelector('#save-send-status');
  if (button.disabled || !snapshot || snapshot.code !== codeField.value || snapshot.name !== filenameField.value) return;
  button.disabled = true;
  try {
    const result = await shareHtml(snapshot.prepared.html, snapshot.name);
    if (snapshot !== savePreparedExport) return;
    status.textContent = result === 'shared' ? 'Файл передан в меню отправки.' : result === 'cancelled' ? 'Отправка отменена. Код сохранён в редакторе.' : 'Отправка файла здесь недоступна. Сохраните HTML и отправьте его через приложение «Файлы».';
  } catch { if (snapshot === savePreparedExport) status.textContent = 'Не удалось отправить файл. Сохраните HTML и отправьте его через приложение «Файлы».'; }
  finally { if (snapshot === savePreparedExport) button.disabled = false; }
});
function showSaveFiles(files) {
  saveOptions.hidden = true;
  saveFilesPanel.hidden = false;
  saveTitle.textContent = 'Скачать файлы';
  confirmSaveButton.hidden = true;
  document.querySelector('#save-send').hidden = true;
  panelIconButton(cancelSaveButton, 'back', 'Закрыть');
  saveFileList.replaceChildren();
  for (const file of files) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span'); name.textContent = file.name;
    const size = document.createElement('span'); size.textContent = diagnosticSize(new Blob([file.content]).size);
    button.append(name, size);
    button.setAttribute('aria-label', `Скачать ${file.name}`);
    button.addEventListener('click', () => {
      try { downloadGameFile(file); }
      catch { inform('Не удалось передать файл браузеру. Попробуйте скачать его ещё раз.', true); }
    });
    item.append(button);
    saveFileList.append(item);
  }
  cancelSaveButton.focus();
}
document.querySelector('#save-form').addEventListener('submit', event => {
  event.preventDefault();
  if (currentPanel() !== saveDialog || !saveFilesPanel.hidden || confirmSaveButton.disabled) return;
  if (!savePreparedExport || savePreparedExport.code !== codeField.value || savePreparedExport.name !== filenameField.value) {
    void updateSaveMediaDescription();
    return;
  }
  confirmSaveButton.disabled = true;
  try {
    const filename = htmlFilename(filenameField.value);
    const { prepared, separate } = savePreparedExport;
    hideLibraryRequest();
    mediaPreparationWarning(prepared);
    if (separate) {
      showSaveFiles(prepared.files);
      downloadGameFiles(prepared.files);
      rememberSavedFilename(prepared.files[0].name);
    } else {
      downloadHtml(prepared.html, filename);
      rememberSavedFilename(filename);
      closeWorkspacePanel();
      inform('Файл передан браузеру для сохранения.');
      mediaPreparationWarning(prepared);
    }
  } catch (error) {
    if (saveFilesPanel.hidden && currentPanel() === saveDialog) closeWorkspacePanel();
    inform(libraryCacheMessage(error, 'Не удалось передать все файлы браузеру. Код остался в поле.'), true);
  } finally {
    confirmSaveButton.disabled = false;
  }
});
function rememberSavedFilename(filename) {
  if (currentFilename === filename) return;
  currentFilename = filename;
  scheduleDraftSave();
}

initAiPrompts();
initPreviewPicker();
initCodeEditor();
initAlternativeEditor();
initWorkspaceUI();
initDesktopWorkspace();
initComparisonGame();
initDiagnostics();
updateControls();
void restoreStartupDraft();
