import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function range(start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, `source boundary ${start}`);
  return source.slice(a, b);
}

const lifecycleSource = [
  range('  function openPreviewDialog(title,note){', '  function previewPages(documentValue){'),
  range('  function closeDraftPreview(){', '  function openWebsitePreview(){'),
].join('\n');

let releases = 0;
const title = { textContent: '' };
const note = { textContent: '' };
const dialog = {
  hidden: false,
  open: false,
  showModal() { assert.equal(this.hidden, false, 'native dialog is unhidden before showModal'); this.open = true; },
  close() { this.open = false; },
  removeAttribute(name) { if (name === 'open') this.open = false; },
  setAttribute(name) { if (name === 'open') this.open = true; },
};
const nodes = {
  'ob-ww-preview-dialog': dialog,
  'ob-ww-preview-title': title,
  'ob-ww-preview-note': note,
};
const context = {
  byId: id => nodes[id] || null,
  clean: value => String(value || '').trim(),
  releasePreviewUrl: () => { releases += 1; },
};
vm.createContext(context);
vm.runInContext(lifecycleSource, context);

context.closeDraftPreview();
assert.equal(dialog.hidden, false, 'closed native cleanup does not leave the dialog hidden');
assert.equal(releases, 1);

assert.equal(context.openPreviewDialog('Draft preview', 'Nothing is published'), true);
assert.equal(dialog.open, true);
assert.equal(dialog.hidden, false, 'preview is visible after prior closed cleanup');
assert.equal(title.textContent, 'Draft preview');

context.closeDraftPreview();
assert.equal(dialog.open, false);
assert.equal(dialog.hidden, false, 'native close remains reopenable');
assert.equal(context.openPreviewDialog('Draft preview', 'Nothing is published'), true);
assert.equal(dialog.open, true, 'native dialog reopens after close');

console.log('website preview dialog lifecycle: PASS');
