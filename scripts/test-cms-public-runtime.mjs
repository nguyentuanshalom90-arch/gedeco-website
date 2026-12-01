import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import * as domBindings from '../public/cms-dom-bindings.mjs';

const dom = new JSDOM(`<!doctype html><body><main>
  <section class="home-products"><h2 id="heading">Tiêu đề gốc</h2>
    <article class="shop-product-card"><h3 id="product-title">Tên sản phẩm từ DB</h3><img id="product-image" src="/product.webp"></article>
  </section>
  <section class="news"><article class="inner-news-card"><h3 id="news-title">Bài viết từ DB</h3></article></section>
  <p id="mixed">Liên hệ <b>thương hiệu</b> hôm nay</p>
  <img id="banner" src="/old.webp">
  <div id="combined" style="background-image:url('/old-background.webp')">Cũ</div>
  <section id="duplicate-labels"><p>Nhãn giống nhau</p><p>Nhãn giống nhau</p></section>
</main></body>`, { url: 'https://gedeco.vn/', runScripts: 'outside-only' });
const { window } = dom;
const duplicateSelectors = Array.from(window.document.querySelectorAll('#duplicate-labels p')).map(element => domBindings.createContentSelector(window.document, element));
let cleanup;
const source = readFileSync(new URL('../app/components/CmsAutoTextRuntime.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
window.exports = {};
window.require = name => {
  if (name === 'react') return { useEffect: effect => { cleanup = effect(); } };
  if (name === 'next/navigation') return { usePathname: () => '/' };
  if (name === '@/lib/dashboard/cms-auto') return { cmsPageKeyFromPath: () => 'home' };
  if (name === '@/public/cms-dom-bindings.mjs') return domBindings;
  throw new Error(name);
};
window.fetch = async () => ({ ok: true, json: async () => ({
  autoValues: { '[': 'Invalid selector', '#heading': 'Tiêu đề đã sửa', '#product-title': 'Không được ghi đè', '#news-title': 'Không được ghi đè', '#mixed::cms-text(0)': 'Gọi', '#late': 'Nội dung mới đã lưu', '#combined': 'Text mới', [duplicateSelectors[0]]: 'Nhãn thứ nhất đã sửa', [duplicateSelectors[1]]: 'Nhãn thứ hai đã sửa' },
  autoMedia: { '[': { url: '/bad.webp' }, '#product-image': { url: '/wrong.webp', altText: '' }, '#banner': { url: '/new.webp', altText: 'Banner mới' }, '#combined::cms-background': { url: '/new-background.webp', altText: '' } },
}) });
try {
  // jsdom exposes textContent but not rendered innerText.
  Object.defineProperty(window.HTMLElement.prototype, 'innerText', { get() { return this.textContent; }, set(value) { this.textContent = value; } });
  window.eval(compiled);
  window.exports.CmsAutoTextRuntime();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(window.document.querySelector('#heading').textContent, 'Tiêu đề đã sửa');
  assert.equal(window.document.querySelector('#product-title').textContent, 'Tên sản phẩm từ DB');
  assert.equal(window.document.querySelector('#news-title').textContent, 'Bài viết từ DB');
  assert.equal(window.document.querySelector('#product-image').getAttribute('src'), '/product.webp');
  assert.equal(window.document.querySelector('#banner').getAttribute('src'), '/new.webp');
  assert.equal(window.document.querySelector('#combined').textContent, 'Text mới');
  assert.deepEqual(Array.from(window.document.querySelectorAll('#duplicate-labels p'), element => element.textContent), ['Nhãn thứ nhất đã sửa', 'Nhãn thứ hai đã sửa']);
  assert(window.document.querySelector('#combined').style.backgroundImage.includes('/new-background.webp'));
  assert.equal(window.document.querySelector('#mixed').textContent, 'Gọi thương hiệu hôm nay');
  const late = window.document.createElement('p');
  late.id = 'late'; late.textContent = 'Mới xuất hiện';
  window.document.querySelector('main').append(late);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(late.textContent, 'Nội dung mới đã lưu');
  console.log('PASS: public runtime applies saved static text/media and late content, skips dynamic cards and isolates invalid selectors');
} finally {
  cleanup?.();
  window.close();
}
