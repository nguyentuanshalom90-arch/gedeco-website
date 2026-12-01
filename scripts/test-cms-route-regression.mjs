import assert from 'node:assert/strict';
import { cmsPageKeyFromPath } from '../lib/dashboard/cms-auto.ts';
import { contentPageScope, discoveredPageKey, sharedContentPageKey } from '../lib/dashboard/cms-scope.ts';

for (const [path, expected] of [
  ['/', 'home'], ['/en', 'home'], ['/en/', 'home'],
  ['/en/about', 'gioi-thieu'], ['/en/news', 'tin-tuc'],
  ['/en/products', 'san-pham'], ['/en/contact', 'lien-he'],
  ['/gioi-thieu/', 'gioi-thieu'],
  ['/pages/new-page', 'pages/new-page'],
  ['/en/pages/new-page', 'pages/new-page'],
  ['/enterprise', 'enterprise'],
  ['/san-pham/new-product', 'san-pham/new-product'],
]) {
  assert.equal(cmsPageKeyFromPath(path), expected, path);
}
console.log('PASS: 12 CMS route isolation and language mapping cases');
assert.equal(discoveredPageKey('home', 'header'), sharedContentPageKey);
assert.equal(discoveredPageKey('gioi-thieu', 'footer'), sharedContentPageKey);
assert.equal(discoveredPageKey('home', 'page'), 'home');
assert.equal(discoveredPageKey('home', 'invalid'), 'home');
assert.deepEqual(contentPageScope('home'), { OR: [{ pageKey: 'home' }, { pageKey: sharedContentPageKey, sectionKey: '__auto' }] });
console.log('PASS: shared shell fields and page-specific body scope stay separate');
