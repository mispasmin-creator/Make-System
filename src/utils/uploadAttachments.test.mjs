import assert from 'node:assert/strict';
import { uploadAttachments } from './uploadAttachments.mjs';

const files = Array.from({ length: 5 }, (_, id) => ({ id, base64Data: 'file' }));
let active = 0, peak = 0;
const pending = new Map();
const completed = [];
const result = uploadAttachments(files, file => {
  active++; peak = Math.max(peak, active);
  return new Promise(resolve => pending.set(file.id, () => {
    active--; resolve({ id: file.id, url: 'https://drive.test/' + file.id });
  }));
}, (file, saved) => completed.push(saved));
assert.deepEqual([...pending.keys()], [0, 1]);
for (const id of [1, 0, 3, 2, 4]) {
  pending.get(id)();
  await new Promise(resolve => setImmediate(resolve));
}
assert.equal(peak, 2);
assert.deepEqual((await result).map(file => file.id), [0, 1, 2, 3, 4]);
assert.equal(completed.length, 5);

// A failed upload waits for its active sibling and preserves successful uploads for retry.
const retryFiles = files.slice(0, 3).map(file => ({ ...file }));
let finishSibling;
let settled = false;
const failure = uploadAttachments(retryFiles, file => {
  if (file.id === 0) return Promise.reject(new Error('Drive unavailable'));
  return new Promise(resolve => { finishSibling = () => resolve({ id: file.id, url: 'https://drive.test/1' }); });
}, (file, saved) => { retryFiles[file.id] = saved; });
const rejected = assert.rejects(failure, /Drive unavailable/).then(() => { settled = true; });
await new Promise(resolve => setImmediate(resolve));
assert.equal(settled, false);
finishSibling();
await rejected;
const retried = [];
await uploadAttachments(retryFiles, async file => { retried.push(file.id); return { id: file.id, url: 'saved' }; });
assert.deepEqual(retried, [0, 2]);
assert.deepEqual(await uploadAttachments([], () => assert.fail('No files to upload')), []);
console.log('PASS: uploads run two at a time, retain order, wait on failure and reuse completed uploads on retry.');
