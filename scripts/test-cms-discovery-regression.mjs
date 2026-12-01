import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import * as domBindings from '../public/cms-dom-bindings.mjs';

const dom = new JSDOM(`<!doctype html><body><header><nav><a href="/gioi-thieu">Giới thiệu chung</a></nav><img src="/assets/logo.webp"></header><aside><p>Thông báo tĩnh ngoài main</p></aside><main>
  <div id="vietnamese">Ừ</div><p id="number">2026</p>
  <div id="group"><span>Đoạn một</span><strong>Đoạn hai</strong></div>
  <p id="mixed">Liên hệ <strong>GEDECO</strong> ngay <a href="/lien-he">tại đây</a>.</p>
  <div id="text-background" style="background-image:url('/assets/background.webp')">Text trên ảnh nền</div>
  <article class="product-card"><h3>Tên sản phẩm động</h3><img src="/assets/product.webp"></article>
  <section data-cms-dynamic><p>Bài viết động</p></section>
  <section class="home-products"><h2 id="static-product-heading">Tiêu đề sản phẩm tĩnh mới</h2><img id="static-product-banner" src="/assets/banner.webp"><article class="shop-product-card"><h3>Tên hàng từ database</h3><img src="/assets/item.webp"></article></section>
  <section class="news"><p id="static-news-copy">Giới thiệu tin tức tĩnh mới</p><article class="inner-news-card"><h3>Bài viết từ database</h3><img src="/assets/news.webp"></article></section>
  <img id="static-image" src="/assets/photo.webp" alt="Ảnh tĩnh">
  <picture><source srcset="/assets/wide.webp" media="(min-width: 700px)"><img id="responsive-image" src="/assets/small.webp" srcset="/assets/small-2x.webp 2x" alt="Cũ"></picture>
  </main><footer><p>Liên hệ chung</p><img src="/assets/footer.webp"></footer></body>`, { url: 'https://gedeco.vn/?cmsPreview=1', runScripts: 'outside-only' });
const { window } = dom;
window.__cmsDomBindings = domBindings;
let rows = [];
const discovered = [];
let finishSave;
let saveCalls = 0;
let rejectDiscovery = false;
const batchSizes = [];
window.fetch = async (url, options) => {
  if (String(url).includes('inline-save')) {
    saveCalls++;
    return new Promise(resolve => { finishSave = (ok = true) => resolve({ ok, json: async () => ({ ok, savedCount: ok ? 1 : 0, error: ok ? undefined : 'Lỗi lưu thử nghiệm' }) }); });
  }
  if (String(url).includes('auto-discover')) {
    if (rejectDiscovery) return { ok: false, status: 503 };
    const { items } = JSON.parse(options.body);
    batchSizes.push(items.length);
    discovered.push(...items);
    for (const item of items) {
      if (rows.some(row => row.autoSelector === item.selector)) continue;
      rows.push({ id: `row-${rows.length}`, sectionKey: '__auto', fieldKey: `field-${rows.length}`, autoSelector: item.selector, value: item.value, contentType: item.imageUrl ? 'IMAGE' : 'TEXT', imageUrl: item.imageUrl, altText: item.altText });
    }
    return { ok: true, json: async () => ({ ok: true }) };
  }
  return { ok: true, json: async () => ({ rows }) };
};
window.eval(readFileSync(new URL('../public/cms-overlay.js', import.meta.url), 'utf8'));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  await wait(100);
  assert(window.document.querySelector('header a').hasAttribute('contenteditable'), 'Static header navigation must be editable');
  assert(window.document.querySelector('footer p').hasAttribute('contenteditable'), 'Static footer text must be editable');
  assert(window.document.querySelector('aside p').hasAttribute('contenteditable'), 'Static content outside main must be editable');
  assert(window.document.querySelector('header img').hasAttribute('data-cms-id') && window.document.querySelector('footer img').hasAttribute('data-cms-id'), 'Header/footer images must have media pickers');
  assert.equal(discovered.find(item => item.value === 'Giới thiệu chung').area, 'header');
  assert.equal(discovered.find(item => item.value === 'Liên hệ chung').area, 'footer');
  assert(window.document.querySelector('#vietnamese').hasAttribute('contenteditable'), 'Single Vietnamese letter must be editable');
  assert(window.document.querySelector('#number').hasAttribute('contenteditable'), 'Static numbers must be editable');
  assert.equal(window.document.querySelector('#group').children.length, 2, 'Container structure must survive discovery');
  const mixed = window.document.querySelector('#mixed');
  assert.equal(mixed.textContent, 'Liên hệ GEDECO ngay tại đây.', 'Mixed text discovery must preserve spacing and punctuation');
  assert.equal(mixed.querySelectorAll('[data-cms-auto-text][contenteditable]').length, 3, 'Every direct text node must become editable');
  assert.equal(mixed.querySelector('a').getAttribute('href'), '/lien-he', 'Mixed text editing must preserve link target');
  assert.equal(mixed.querySelector('strong').textContent, 'GEDECO', 'Mixed text editing must preserve emphasis');
  assert(!window.document.querySelector('.product-card h3').hasAttribute('data-cms-id'), 'Product card must be excluded');
  assert(!window.document.querySelector('[data-cms-dynamic] p').hasAttribute('data-cms-id'), 'Dynamic region must be excluded');
  for (const id of ['static-product-heading', 'static-news-copy', 'static-product-banner']) {
    assert(window.document.getElementById(id).hasAttribute('data-cms-id'), 'Static content alongside dynamic cards must remain editable: ' + id);
  }
  assert.equal(window.document.querySelectorAll('.shop-product-card [data-cms-id],.inner-news-card [data-cms-id]').length, 0, 'Real product/news card components must be excluded including their images');
  assert(window.document.querySelector('#static-image').hasAttribute('data-cms-id'), 'Static image must be editable');
  const combined = window.document.querySelector('#text-background');
  const combinedTextId = combined.getAttribute('data-cms-id');
  const combinedImageId = combined.getAttribute('data-cms-background-id');
  assert(combinedTextId && combinedImageId && combinedTextId !== combinedImageId, 'Text and background on one element must have independent bindings');
  assert(combined.hasAttribute('contenteditable'), 'Background binding must preserve text editing');
  window.dispatchEvent(new window.MessageEvent('message', { source: window, origin: window.location.origin, data: { type: 'gedeco-cms-media-picked', id: combinedImageId, url: '/assets/replaced-background.webp', altText: '' } }));
  assert(combined.style.backgroundImage.includes('replaced-background.webp'), 'Media selection must update the background');
  assert.equal(combined.textContent, 'Text trên ảnh nền', 'Changing background must preserve text');
  const responsive = window.document.querySelector('#responsive-image');
  const pick = { type: 'gedeco-cms-media-picked', id: responsive.getAttribute('data-cms-id'), url: '/uploads/replacement.optimized.webp', altText: '' };
  window.dispatchEvent(new window.MessageEvent('message', { source: window, origin: 'https://untrusted.example', data: pick }));
  assert.notEqual(responsive.getAttribute('src'), pick.url, 'Foreign messages must not change media');
  window.dispatchEvent(new window.MessageEvent('message', { source: window, origin: window.location.origin, data: pick }));
  assert.equal(responsive.getAttribute('src'), pick.url, 'Media picker must update selected image');
  assert.equal(responsive.alt, '', 'Admin must be able to clear alt text');
  assert(!responsive.hasAttribute('srcset') && !responsive.closest('picture').querySelector('source').hasAttribute('srcset'), 'Old responsive sources must not override selected media');
  const imageBinding = rows.find(row => row.imageUrl === '/assets/photo.webp');
  const preceding = window.document.createElement('img');
  preceding.src = '/assets/preceding.webp';
  window.document.querySelector('#static-image').before(preceding);
  assert.equal(window.document.querySelector(imageBinding.autoSelector).id, 'static-image', 'Stable ID binding must survive insertion of same-tag siblings');
  const existing = window.document.querySelector('#vietnamese');
  const stableSaveButton = window.document.querySelector('#cms-btn-save');
  existing.textContent = 'Bản nháp chưa lưu';
  existing.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(window.document.querySelector('#cms-btn-save'), stableSaveButton, 'Toolbar updates must preserve button identity and focus');
  const late = window.document.createElement('p');
  late.textContent = 'Nội dung xuất hiện muộn';
  window.document.querySelector('main').append(late);
  const lateImage = window.document.createElement('img');
  lateImage.src = '/assets/late.webp';
  window.document.querySelector('main').append(lateImage);
  await wait(5000);
  assert(late.hasAttribute('contenteditable'), 'Late content must be discovered without reload');
  assert(lateImage.hasAttribute('data-cms-id'), 'Late image must be discovered without reload');
  const lateCard = window.document.createElement('article');
  lateCard.className = 'shop-product-card';
  lateCard.innerHTML = '<h3>Sản phẩm thêm mới</h3><img src="/assets/new-product.webp">';
  const lateStatic = window.document.createElement('p');
  lateStatic.textContent = 'Giới thiệu mới bên cạnh sản phẩm';
  window.document.querySelector('.home-products').append(lateCard, lateStatic);
  await wait(700);
  assert(lateStatic.hasAttribute('data-cms-id'), 'Future static siblings of products must be discovered');
  assert.equal(lateCard.querySelectorAll('[data-cms-id]').length, 0, 'Future dynamic card children must stay excluded');
  const deferredImage = window.document.createElement('img');
  deferredImage.id = 'deferred-image';
  const deferredText = window.document.createElement('p');
  deferredText.id = 'deferred-text';
  const textNode = window.document.createTextNode('');
  deferredText.append(textNode);
  const deferredBackground = window.document.createElement('p');
  deferredBackground.id = 'deferred-background';
  deferredBackground.textContent = 'Text có sẵn trước ảnh nền';
  window.document.querySelector('main').append(deferredImage, deferredText, deferredBackground);
  await wait(700);
  assert(!deferredImage.hasAttribute('data-cms-id'), 'An empty image must not be registered with the page URL');
  assert(deferredBackground.hasAttribute('contenteditable'));
  deferredImage.setAttribute('src', '/assets/deferred.webp');
  textNode.data = 'Text được gán muộn';
  deferredBackground.style.backgroundImage = 'url("/assets/deferred-background.webp")';
  await wait(700);
  assert(deferredImage.hasAttribute('data-cms-id'), 'Assigning src after insertion must discover the image');
  assert(deferredText.hasAttribute('contenteditable'), 'Changing an empty text node must discover its text');
  assert(deferredBackground.hasAttribute('data-cms-background-id'), 'Adding a background to already editable text must discover its image independently');
  assert.equal(existing.textContent, 'Bản nháp chưa lưu', 'Discovery must preserve pending edits');
  const count = rows.length;
  await wait(700);
  assert.equal(rows.length, count, 'Discovery must settle without creating duplicates');
  assert.equal(rows.filter(row => row.autoSelector.startsWith('[id="text-background"]')).length, 2, 'Repeated discovery must not duplicate combined text/background fields');
  combined.textContent = 'Text đang sửa trên nền mới';
  combined.dispatchEvent(new window.Event('input', { bubbles: true }));
  window.dispatchEvent(new window.MessageEvent('message', { source: window, origin: window.location.origin, data: { type: 'gedeco-cms-refresh' } }));
  await wait(100);
  assert.equal(combined.textContent, 'Text đang sửa trên nền mới', 'Editor refresh must preserve the text draft on a background element');
  assert(combined.style.backgroundImage.includes('replaced-background.webp'), 'Editor refresh must preserve the selected background draft');
  assert.equal(combined.getAttribute('data-cms-id'), combinedTextId);
  assert.equal(combined.getAttribute('data-cms-background-id'), combinedImageId);
  assert.equal(window.document.querySelectorAll('[data-cms-target-id="' + combinedImageId + '"]').length, 1, 'Refresh must leave exactly one background picker');
  window.document.querySelector('#cms-btn-save').click();
  window.document.querySelector('#cms-btn-save').click();
  assert.equal(saveCalls, 1, 'Repeated save must not start concurrent requests');
  existing.textContent = 'Sửa tiếp trong lúc lưu';
  existing.dispatchEvent(new window.Event('input', { bubbles: true }));
  finishSave();
  await wait(50);
  assert(existing.classList.contains('cms-dirty'), 'New edit during save must remain pending');
  assert(!window.document.querySelector('#cms-btn-save').disabled, 'Pending new edit must remain saveable');
  const messages = [];
  window.addEventListener('message', event => messages.push(event.data));
  window.document.querySelector('#cms-btn-save').click();
  finishSave(false);
  await wait(50);
  assert(messages.some(message => message.type === 'gedeco-cms-save-error'), 'Save failure must notify the dashboard so its saving state can reset');
  assert(existing.classList.contains('cms-dirty'), 'Failed save must preserve the draft');
  assert(!window.document.querySelector('#cms-btn-save').disabled, 'Failed save must allow retry');
  const bulk = window.document.createElement('section');
  for (let index = 0; index < 305; index++) {
    const field = window.document.createElement('p');
    field.textContent = `Trường thêm mới ${index}`;
    bulk.append(field);
  }
  const bulkStart = performance.now();
  window.document.querySelector('main').append(bulk);
  await wait(900);
  assert.equal(bulk.querySelectorAll('[contenteditable]').length, 305, 'All fields beyond the first batch must be annotated');
  console.log(`305-field discovery including debounce/wait: ${Math.round(performance.now() - bulkStart)}ms`);
  assert(batchSizes.every(size => size <= 300), 'Discovery batches must respect API limits');
  await wait(2000);
  rejectDiscovery = true;
  const failed = window.document.createElement('p');
  failed.textContent = 'Trường gặp lỗi mạng';
  const failedImage = window.document.createElement('img');
  window.document.querySelector('main').append(failed, failedImage);
  failedImage.src = '/assets/failure.webp';
  await wait(700);
  assert(window.document.querySelector('.cms-float-bar').textContent.includes('503'), 'Discovery failure must be visible to the editor');
  assert(!failed.hasAttribute('data-cms-id'), 'Failed discovery must not pretend a field is saved');
  console.log(`PASS: discovery, drafts, concurrent saves, 305-field batching, visible HTTP failures; ${rows.length} bindings`);
} finally {
  window.close();
}
