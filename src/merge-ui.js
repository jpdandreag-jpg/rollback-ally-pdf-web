import { mergePdfs, mergedFileName } from './merge-pdfs.js';

export function initMergeDialog({ downloadFile }) {
  const byId = id => document.getElementById(id);
  const dialog = byId('mergeDialog');
  const input = byId('mergeInput');
  const add = byId('mergeAdd');
  const list = byId('mergeList');
  const summary = byId('mergeSummary');
  const name = byId('mergeName');
  const run = byId('mergeRun');
  const close = byId('mergeClose');
  const resultBox = byId('mergeResult');
  const status = byId('mergeStatus');
  const download = byId('mergeDownload');
  const share = byId('mergeShare');

  let files = [], result = null, busy = false;
  function formatSize(bytes) {
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }
  function showStatus(message, kind = '') {
    status.textContent = message;
    status.dataset.kind = kind;
    status.hidden = !message;
  }
  function invalidate() {
    result = null;
    showStatus('');
    resultBox.classList.add('hidden');
  }
  function changeOrder(from, to) {
    if (busy || to < 0 || to >= files.length) return;
    [files[from], files[to]] = [files[to], files[from]];
    invalidate();
    render();
  }
  function rowButton(label, title, action, disabled = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'merge-row-button';
    button.textContent = label;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.disabled = busy || disabled;
    button.addEventListener('click', action);
    return button;
  }
  function render() {
    list.replaceChildren();
    summary.textContent = files.length
      ? files.length + (files.length === 1 ? ' archivo' : ' archivos') + ' · ' +
        formatSize(files.reduce((total, file) => total + file.size, 0))
      : 'Ningún archivo seleccionado';
    files.forEach((file, i) => {
      const row = document.createElement('li');
      const index = document.createElement('span');
      index.className = 'merge-index';
      index.textContent = String(i + 1);
      index.setAttribute('aria-hidden', 'true');
      const info = document.createElement('div');
      info.className = 'merge-file-info';
      const title = document.createElement('strong');
      title.textContent = file.name;
      const size = document.createElement('small');
      size.textContent = formatSize(file.size);
      info.append(title, size);
      const actions = document.createElement('div');
      actions.className = 'merge-file-actions';
      actions.append(
        rowButton('↑', 'Subir ' + file.name, () => changeOrder(i, i - 1), i === 0),
        rowButton('↓', 'Bajar ' + file.name, () => changeOrder(i, i + 1), i === files.length - 1),
        rowButton('×', 'Quitar ' + file.name, () => {
          if (busy) return;
          files.splice(i, 1); invalidate(); render();
        })
      );
      row.append(index, info, actions);
      list.append(row);
    });
    run.disabled = busy || files.length < 2;
    close.disabled = busy;
    add.disabled = busy;
    name.disabled = busy;
    run.textContent = busy ? 'Uniendo documentos…' : 'Unir documentos';
    resultBox.classList.toggle('hidden', !result);
  }
  function reset() {
    files = [];
    busy = false;
    name.value = 'documentos-unidos.pdf';
    input.value = '';
    invalidate();
    render();
  }
  function show() {
    reset();
    if (!dialog.open) dialog.showModal();
  }
  byId('heroMerge').addEventListener('click', show);
  byId('mergeButton').addEventListener('click', show);
  add.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    if (busy) return;
    const selected = Array.from(input.files || []);
    input.value = '';
    const pdfs = selected.filter(file =>
      file.type === 'application/pdf' || /\.pdf$/i.test(file.name));
    if (pdfs.length) {
      files.push(...pdfs);
      invalidate();
      render();
    }
    if (pdfs.length !== selected.length) showStatus('Solo se admiten archivos PDF.', 'error');
  });
  close.addEventListener('click', () => { if (!busy) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', reset);
  run.addEventListener('click', async () => {
    if (busy || files.length < 2) return;
    busy = true;
    invalidate();
    render();
    showStatus('Preparando los PDF…');
    // Allow the status to paint before processing large files.
    await new Promise(resolve => setTimeout(resolve, 0));
    try {
      result = await mergePdfs(files, (current, total) => {
        showStatus('Procesando archivo ' + current + ' de ' + total + '…');
      });
      showStatus('Listo: ' + files.length + ' archivos unidos en ' + result.pageCount +
        (result.pageCount === 1 ? ' página.' : ' páginas.'), 'success');
    } catch (error) {
      showStatus(error.message || String(error), 'error');
    } finally {
      busy = false;
      render();
    }
  });
  function outputFile() {
    return result && new File([result.bytes], mergedFileName(name.value), { type: 'application/pdf' });
  }
  download.addEventListener('click', () => {
    const file = outputFile();
    if (file) downloadFile(file);
  });
  share.addEventListener('click', () => {
    const file = outputFile();
    if (!file) return;
    // Native iOS/Android sharing must start during the tap, not after a merge.
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        navigator.share({ files: [file], title: file.name }).catch(error => {
          if (error.name !== 'AbortError') downloadFile(file);
        });
        return;
      }
    } catch (_) { /* fall back to download */ }
    downloadFile(file);
  });
}
