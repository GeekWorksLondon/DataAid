import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeBmp, makePdf, syntheticBmp } from './raster.mjs';

test('Bottom-up and top-down BMPs preserve RGB and row order', () => {
  const fixture = syntheticBmp();
  assert.deepEqual([...decodeBmp(fixture).rgb], [0, 0, 255, 255, 0, 0]);
  new DataView(fixture).setInt32(22, -2, true);
  assert.deepEqual([...decodeBmp(fixture).rgb], [255, 0, 0, 0, 0, 255]);
});

test('Invalid dimensions, bit depth and truncated rows are rejected', () => {
  assert.throws(() => decodeBmp(new ArrayBuffer(0)), /Expected/);
  for (const [offset, value] of [[18, 0], [22, 4097], [28, 32], [10, 58]]) {
    const input = syntheticBmp();
    new DataView(input).setUint16(offset, value, true);
    assert.throws(() => decodeBmp(input), /Expected/);
  }
});

test('PDF contains the exact RGB stream and a working cross-reference table', async () => {
  const image = decodeBmp(syntheticBmp());
  const bytes = Buffer.from(await makePdf(image).arrayBuffer());
  const pdf = bytes.toString('latin1');
  const stream = pdf.indexOf('stream\n') + 7;
  assert.match(pdf, /^%PDF-1.4/);
  assert.deepEqual(bytes.subarray(stream, stream + image.rgb.length), Buffer.from(image.rgb));
  const xref = Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1]);
  assert.match(pdf.slice(xref), /^xref/);
  pdf.slice(xref).split('\n').slice(3, 8).forEach((entry, index) => {
    const pos = Number(entry.slice(0, 10));
    assert.ok(pdf.startsWith((index + 1) + ' 0 obj', pos));
  });
});

import { inflateSync } from 'node:zlib';
import { syntheticDicom } from './fixture.mjs';
import { openImage } from './image.mjs';

async function pngRow(blob) {
  const bytes = Buffer.from(await blob.arrayBuffer());
  const chunks = [];
  assert.equal(bytes.readUInt32BE(0), 0x89504e47);
  for (let offset = 8; offset < bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    if (bytes.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
      chunks.push(bytes.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }
  return [...inflateSync(Buffer.concat(chunks))];
}

test('generated DICOM navigates frames, exports display PDF/PNG and preserves stored pixels', async () => {
  const result = openImage(syntheticDicom());
  assert.equal(result.count, 2);
  const first = result.read(0);
  const second = result.read(1);
  assert.equal(first.width, 2);
  assert.notDeepEqual(await pngRow(first.png()), await pngRow(second.png()));
  assert.deepEqual(await pngRow(second.raw()), [0, 0, 220, 0, 15]);
  const pdf = Buffer.from(await second.pdf().arrayBuffer()).toString('latin1');
  assert.match(pdf, /^%PDF-/);
  assert.match(pdf, /startxref\s+\d+\s+%%EOF/);
  assert.throws(() => result.read(2));
  assert.throws(() => openImage(syntheticDicom().slice(0, -1)));
});

test('page module opens generated DICOM, navigates, cancels stale input and clears exports', async t => {
  const nodes = new Map();
  const node = () => ({
    children: [], actions: {}, hidden: true,
    append(...items) { this.children.push(...items); },
    replaceChildren() { this.children.length = 0; },
    addEventListener(type, action) { this.actions[type] = action; },
    focus() { this.focused = true; },
  });
  const old = globalThis.document;
  globalThis.document = {
    getElementById(id) { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); },
    createElement: node,
  };
  t.after(() => { globalThis.document = old; });
  let id = 0;
  const revoked = [];
  t.mock.method(URL, 'createObjectURL', () => 'blob:fixture-' + ++id);
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url));
  await import('./app.mjs');
  nodes.get('dicom').actions.click();
  await new Promise(setImmediate);
  assert.match(nodes.get('status').textContent, /Frame 1 of 2/);
  nodes.get('next').actions.click();
  assert.match(nodes.get('status').textContent, /Frame 2 of 2/);
  assert.equal(nodes.get('exports').children.filter(item => item.download).length, 3);
  assert.equal(revoked.length, 3);
  const picker = nodes.get('source');
  let finish;
  picker.files = [{ size: 300, arrayBuffer: () => new Promise(resolve => { finish = resolve; }) }];
  picker.actions.change();
  nodes.get('clear').actions.click();
  finish(syntheticDicom());
  await new Promise(setImmediate);
  assert.equal(nodes.get('exports').children.length, 0);
  assert.equal(nodes.get('status').textContent, 'Image cleared.');
  assert.equal(picker.focused, true);
});
