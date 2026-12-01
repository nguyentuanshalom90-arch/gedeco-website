import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createContentSelector, resolveContentSelector } from '../public/cms-dom-bindings.mjs';

const first = new JSDOM('<body><main id="content"><p>Đoạn A</p><p>Đoạn B</p><img src="/original-a.webp"><img src="/original-b.webp"></main></body>');
const document = first.window.document;
const text = document.querySelectorAll('p')[1];
const image = document.querySelectorAll('img')[1];
const textSelector = createContentSelector(document, text);
const imageSelector = createContentSelector(document, image);
const reordered = new JSDOM('<body><main id="content"><p>Đoạn thêm mới</p><p>Đoạn B</p><img src="/original-b.webp"><p>Đoạn A</p><img src="/new.webp"><img src="/original-a.webp"></main></body>');
try {
  const fresh = reordered.window.document;
  assert.equal(resolveContentSelector(fresh, textSelector)?.textContent, 'Đoạn B', 'A fresh document must locate the original text after insertion and reorder');
  assert.equal(resolveContentSelector(fresh, imageSelector)?.getAttribute('src'), '/original-b.webp', 'A fresh document must locate the original image after insertion and reorder');
  assert.equal(createContentSelector(fresh, fresh.querySelectorAll('p')[1]), textSelector, 'Reordered source must reuse its database key');
  const cache = new Map();
  const target = resolveContentSelector(fresh, textSelector, cache);
  target.textContent = 'Bản sửa trong CMS';
  fresh.querySelector('main').append(target);
  assert.equal(resolveContentSelector(fresh, textSelector, cache), target, 'Live edited element must retain its binding when moved');
  target.remove();
  assert.equal(resolveContentSelector(fresh, textSelector, cache), null, 'Deleted fields must never bind a neighboring paragraph');
  assert.equal(resolveContentSelector(fresh, '@cms-origin:broken'), null);
  assert.equal(resolveContentSelector(fresh, '['), null);
  console.log('PASS: fresh-page text/image identity across insertion/reorder, live edits and deletion without neighbor fallback');
} finally {
  first.window.close(); reordered.window.close();
}
