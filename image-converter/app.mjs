import { openImage } from './image.mjs';
import { syntheticBmp } from './raster.mjs';
import { syntheticDicom } from './fixture.mjs';

const byId = id => document.getElementById(id);
const picker = byId('source');
const status = byId('status');
const exports = byId('exports');
const frames = byId('frames');
const prev = byId('previous');
const next = byId('next');
const urls = [];
let source;
let index = 0;
let generation = 0;

function clearExports() {
  for (const url of urls.splice(0)) URL.revokeObjectURL(url);
  exports.replaceChildren();
}

function showFrame() {
  clearExports();
  try {
    const frame = source.read(index);
    frames.hidden = source.count < 2;
    prev.disabled = index === 0;
    next.disabled = index + 1 >= source.count;
    for (const [make, label, suffix] of [
      [frame.pdf, 'Download PDF', 'pdf'],
      [frame.png, 'Download display PNG', 'png'],
      [frame.raw, 'Download stored-value 16-bit PNG', 'stored.png'],
    ]) {
      if (!make) continue;
      const link = document.createElement('a');
      link.textContent = label;
      link.download = 'dataaid-frame-' + (index + 1) + '.' + suffix;
      link.href = URL.createObjectURL(make());
      urls.push(link.href);
      exports.append(link, document.createElement('br'));
    }
    status.textContent = 'Frame ' + (index + 1) + ' of ' + source.count + '. ' +
      frame.width + ' × ' + frame.height + ' pixels.';
  } catch (error) {
    clearExports();
    status.textContent = 'Frame could not be converted: ' + error.message;
  }
}

function clear() {
  generation++;
  source = undefined;
  index = 0;
  frames.hidden = true;
  clearExports();
}

async function load(read) {
  clear();
  const current = generation;
  status.textContent = 'Reading image.';
  try {
    const buffer = await read();
    if (current !== generation) return;
    source = openImage(buffer);
    showFrame();
  } catch (error) {
    if (current === generation) status.textContent = error.message;
  }
}

picker.addEventListener('change', () => {
  const file = picker.files[0];
  picker.value = '';
  if (!file) return;
  load(() => {
    if (file.size > 32 * 1024 * 1024) throw new Error('File exceeds the 32 MiB input limit.');
    return file.arrayBuffer();
  });
});
byId('dicom').addEventListener('click', () => load(syntheticDicom));
byId('bmp').addEventListener('click', () => load(syntheticBmp));
byId('clear').addEventListener('click', () => {
  clear();
  status.textContent = 'Image cleared.';
  picker.focus();
});
prev.addEventListener('click', () => { if (source && index > 0) { index--; showFrame(); } });
next.addEventListener('click', () => { if (source && index + 1 < source.count) { index++; showFrame(); } });
