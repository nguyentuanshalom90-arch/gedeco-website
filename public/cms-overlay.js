/**
 * GEDECO CMS Inline Editor
 *
 * Visual in-place editor:
 * - Clean green bounding box around every editable element (NO text badges/labels)
 * - Click directly on text to edit in-place with blinking cursor (contenteditable)
 * - Hero banner switcher & editor (Banner 1 & Banner 2) directly on the hero
 * - Click directly on any media to open media picker (choose from library or upload)
 * - Floating save toolbar + parent postMessage bridge
 */
(async function () {
  'use strict';

  if (window.__geDecoCmsOverlayLoaded) return;
  window.__geDecoCmsOverlayLoaded = true;

  var params = new URLSearchParams(window.location.search);
  if (params.get('cmsPreview') !== '1') return;
  var domBindings = window.__cmsDomBindings || await import('/cms-dom-bindings.mjs');

  function norm(str) {
    return String(str || '').replace(/\s+/g, ' ').trim();
  }

  function strip(str) {
    return String(str || '').replace(/[\s\r\n\t\u00a0]+/g, '').toLowerCase();
  }

  function autoHash(value) {
    var hash = 2166136261;
    for (var i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  var autoTargets = new Map();
  var autoElementSelectors = new WeakMap();
  function resolveAutoTarget(selector) {
    var target = autoTargets.get(selector);
    if (target && target.isConnected) return target;
    if (selector.endsWith('::cms-background')) {
      target = resolveAutoTarget(selector.slice(0, -16));
      if (target) autoTargets.set(selector, target);
      return target;
    }
    var textMatch = /^(.*)::cms-text\((\d+)\)$/.exec(selector);
    if (textMatch) {
      var parent;
      parent = domBindings.resolveContentSelector(document, textMatch[1], autoTargets);
      if (!parent) return null;
      var nodes = Array.from(parent.childNodes).filter(function (node) {
        return node.nodeType === 3 && norm(node.textContent) || node.nodeType === 1 && node.hasAttribute('data-cms-auto-text');
      });
      var node = nodes[Number(textMatch[2])];
      if (!node) return null;
      if (node.nodeType === 3) {
        target = document.createElement('span');
        target.setAttribute('data-cms-auto-text', selector);
        node.replaceWith(target);
        target.appendChild(node);
      } else target = node;
      autoTargets.set(selector, target);
      return target;
    }
    target = domBindings.resolveContentSelector(document, selector, autoTargets);
    if (target) autoTargets.set(selector, target);
    else autoTargets.delete(selector);
    return target;
  }
  function autoSelector(el) {
    if (el.hasAttribute('data-cms-auto-text')) return el.getAttribute('data-cms-auto-text');
    if (autoElementSelectors.has(el)) return autoElementSelectors.get(el);
    var selector = domBindings.createContentSelector(document, el);
    autoElementSelectors.set(el, selector);
    autoTargets.set(selector, el);
    return selector;
  }

  var dynamicRegionSelector = '[data-cms-dynamic],.product-card,.shop-product-card,.news-card,.inner-news-card,.article-related-item';
  function isDynamicRegion(el) {
    return Boolean(el && el.closest(dynamicRegionSelector));
  }

  function contentArea(el) {
    var shell = el.closest('header,footer');
    return shell && !shell.closest('main,article,[data-cms-dynamic]') ? shell.tagName.toLowerCase() : 'page';
  }

  function isAutoTextCandidate(el) {
    if (!el || isDynamicRegion(el)) return false;
    if (!/^(H1|H2|H3|H4|H5|H6|P|A|SPAN|STRONG|SMALL|LI|LABEL|FIGCAPTION|DIV|BUTTON|EM|B|I)$/.test(el.tagName)) return false;
    if (el.closest('script,style,noscript,svg,[aria-hidden="true"],[data-cms-key],[data-cms-id],[data-cms-ignore]')) return false;
    if (el.closest('[data-cms-dynamic],.cms-img-btn,.cms-hero-banner-bar,.cms-float-bar')) return false;
    // Never flatten a container: its leaf text elements are discovered separately.
    if (el.children.length) return false;
    var text = norm(el.innerText || el.textContent || '');
    return text.length >= 1 && text.length <= 5000;
  }

  function discoverAutoText(rows) {
    // Give direct text nodes their own editing surface without flattening
    // links, emphasis, icons or form controls in their parent.
    document.querySelectorAll('body *').forEach(function (parent) {
      if (!parent.children.length || isDynamicRegion(parent) || parent.closest('script,style,svg,[data-cms-key],[data-cms-id],[data-cms-dynamic],.cms-float-bar,.cms-hero-banner-bar')) return;
      if (!/^(P|DIV|SPAN|A|LABEL|LI|H1|H2|H3|H4|H5|H6|BUTTON|FIGCAPTION)$/.test(parent.tagName)) return;
      var base = autoSelector(parent);
      var index = 0;
      Array.from(parent.childNodes).forEach(function (node) {
        if (node.nodeType === 1 && node.hasAttribute('data-cms-auto-text')) { index++; return; }
        if (node.nodeType !== 3 || !norm(node.textContent)) return;
        resolveAutoTarget(base + '::cms-text(' + index + ')');
        index++;
      });
    });
    var known = {};
    var knownElements = new WeakSet();
    var knownBackgrounds = new WeakSet();
    rows.forEach(function (row) {
      if (!row.autoSelector) return;
      known[row.autoSelector] = true;
      try {
        var target = resolveAutoTarget(row.autoSelector);
        if (target) {
          if (row.contentType === 'IMAGE' && target.tagName !== 'IMG') knownBackgrounds.add(target);
          else knownElements.add(target);
        }
      } catch (_) { /* A stale selector must not stop discovery of other fields. */ }
    });
    var items = [];
    Array.from(document.body.querySelectorAll('*')).forEach(function (el) {
      if (!isAutoTextCandidate(el) || knownElements.has(el)) return;
      var selector = autoSelector(el);
      if (known[selector]) return;
      known[selector] = true;
      items.push({ selector: selector, value: norm(el.innerText || el.textContent || ''), area: contentArea(el) });
    });
    document.querySelectorAll('body img').forEach(function (img) {
      if (knownElements.has(img) || isDynamicRegion(img)) return;
      if (img.closest('[data-cms-key],[data-cms-id],[data-cms-dynamic]')) return;
      var selector = autoSelector(img);
      if (known[selector]) return;
      var url;
      var source = img.currentSrc || img.getAttribute('src');
      if (!source || !source.trim()) return;
      try { url = new URL(source, location.origin); } catch (_) { return; }
      if (url.origin !== location.origin) return;
      known[selector] = true;
      items.push({ selector: selector, value: img.alt || 'Ảnh', imageUrl: url.pathname, altText: img.alt || '', area: contentArea(img) });
    });
    document.querySelectorAll('body *').forEach(function (el) {
      if (knownBackgrounds.has(el) || isDynamicRegion(el) || el.tagName === 'IMG') return;
      if (el.closest('[data-cms-dynamic],.hero,.inner-hero,.cms-img-btn,.cms-hero-banner-bar,.cms-float-bar')) return;
      var selector = autoSelector(el) + '::cms-background';
      if (known[selector]) return;
      var background = getComputedStyle(el).backgroundImage;
      var match = /^url\(["']?(.*?)["']?\)$/.exec(background);
      if (!match) return;
      var url;
      try { url = new URL(match[1], location.origin); } catch (_) { return; }
      if (url.origin !== location.origin) return;
      known[selector] = true;
      items.push({ selector: selector, value: 'Ảnh nền', imageUrl: url.pathname, altText: '', area: contentArea(el) });
    });
    if (!items.length) return Promise.resolve(rows);
    var chain = Promise.resolve();
    for (var start = 0; start < items.length; start += 300) {
      (function (batch) {
        chain = chain.then(function () {
          return fetch('/api/site-content/auto-discover', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pageKey: pageKey(), items: batch }),
          }).then(function (response) {
            if (!response.ok) throw new Error('Không thể nhận diện nội dung (HTTP ' + response.status + ').');
            return response.json();
          }).then(function (result) {
            if (!result.ok) throw new Error(result.error || 'Nhận diện nội dung thất bại.');
          });
        });
      })(items.slice(start, start + 300));
    }
    return chain.then(function () {
      return fetch('/api/site-content/fields?page=' + pageKey(), { cache: 'no-store' }).then(function (response) {
        if (!response.ok) throw new Error('Không thể tải các trường nội dung.');
        return response.json();
      });
    }).then(function (data) { return data.rows || rows; });
  }

  function pageKey() {
    var p = window.location.pathname.replace(/\/$/, '').replace(/^\/en(?=\/|$)/, '') || '/';
    var map = {
      '/': 'home',
      '/about': 'gioi-thieu',
      '/news': 'tin-tuc',
      '/products': 'san-pham',
      '/contact': 'lien-he',
      '/gioi-thieu': 'gioi-thieu',
      '/tin-tuc': 'tin-tuc',
      '/san-pham': 'san-pham',
      '/lien-he': 'lien-he',
      '/chinh-sach-hang-chinh-hang': 'chinh-sach-hang-chinh-hang',
      '/huong-dan-mua-hang': 'huong-dan-mua-hang',
      '/giao-hang-va-thanh-toan': 'giao-hang-va-thanh-toan',
      '/doi-tra-va-bao-hanh': 'doi-tra-va-bao-hanh',
    };
    return map[p] || p.slice(1);
  }

  var LOCKED_SECTIONS = ['news', 'products'];
  var LOCKED_OK_FIELDS = ['title', 'heading', 'eyebrow', 'allLabel'];
  function isLocked(row) {
    if (!LOCKED_SECTIONS.includes(row.sectionKey)) return false;
    return !LOCKED_OK_FIELDS.includes(row.fieldKey);
  }

  /* ── State ─────────────────────────────────────────────────── */
  var isEditMode = true;
  var byId = {};
  var annotated = []; // { el, row, origValue, isImg, isBanner }
  var pendingChanges = {}; // id -> { id, value?, imageUrl?, altText?, imageCaption? }
  var styleEl = null;
  var toolbarEl = null;
  var heroBannerBar = null;

  /* ── Inject Styles (No labels/badges, clean frames only) ────── */
  function injectStyles() {
    if (styleEl) return;
    styleEl = document.createElement('style');
    styleEl.textContent = [
      /* Bounding box when edit mode is active: clean green border, NO badges */
      '.cms-edit-active [data-cms-id],.cms-edit-active [data-cms-background-id]{',
      '  position: relative !important;',
      '  outline: 2px solid #0f7040 !important;',
      '  outline-offset: 3px !important;',
      '  cursor: text !important;',
      '  transition: outline .15s, box-shadow .15s !important;',
      '}',
      '.cms-edit-active .eyebrow[data-cms-id]{',
      '  width: fit-content !important;',
      '  display: inline-block !important;',
      '}',
      '.cms-edit-active [data-cms-id]:focus{',
      '  outline: 2.5px solid #0f7040 !important;',
      '  box-shadow: 0 0 0 3px rgba(15,112,64,.25) !important;',
      '}',
      '.cms-edit-active [data-cms-id].cms-dirty{',
      '  outline: 2.5px solid #2563eb !important;',
      '  box-shadow: 0 0 0 3px rgba(37,99,235,.2) !important;',
      '}',
      '.cms-edit-active [data-cms-id].cms-locked{',
      '  outline: 2px dashed #9ca3af !important;',
      '  cursor: not-allowed !important;',
      '}',
      /* Image wrapper and change overlay */
      '.cms-edit-active img[data-cms-id]{',
      '  cursor: pointer !important;',
      '}',
      '.cms-img-btn{',
      '  position: absolute !important;',
      '  top: 8px !important;',
      '  right: 8px !important;',
      '  z-index: 9999 !important;',
      '  background: #0f7040 !important;',
      '  color: #fff !important;',
      '  border: 0 !important;',
      '  border-radius: 6px !important;',
      '  padding: 6px 12px !important;',
      '  font-size: 12px !important;',
      '  font-weight: 700 !important;',
      '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;',
      '  cursor: pointer !important;',
      '  box-shadow: 0 3px 8px rgba(0,0,0,.25) !important;',
      '  display: flex !important;',
      '  align-items: center !important;',
      '  gap: 5px !important;',
      '  transition: transform .15s, background .15s !important;',
      '}',
      '.cms-img-btn:hover{',
      '  background: #09522d !important;',
      '  transform: scale(1.05) !important;',
      '}',
      /* Hero banner control bar */
      '.cms-hero-banner-bar{',
      '  position: absolute !important;',
      '  top: 76px !important;',
      '  right: 28px !important;',
      '  z-index: 9999 !important;',
      '  display: flex !important;',
      '  align-items: center !important;',
      '  gap: 8px !important;',
      '  background: rgba(15, 112, 64, 0.95) !important;',
      '  backdrop-filter: blur(8px) !important;',
      '  padding: 6px 14px !important;',
      '  border-radius: 999px !important;',
      '  box-shadow: 0 4px 16px rgba(0,0,0,0.3) !important;',
      '  border: 1px solid rgba(255,255,255,0.25) !important;',
      '}',
      '.cms-banner-title{',
      '  color: #fff !important;',
      '  font-size: 12px !important;',
      '  font-weight: 700 !important;',
      '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;',
      '  margin-right: 4px !important;',
      '}',
      '.cms-banner-btn{',
      '  background: #fff !important;',
      '  color: #0f7040 !important;',
      '  border: 0 !important;',
      '  border-radius: 999px !important;',
      '  padding: 5px 12px !important;',
      '  font-size: 12px !important;',
      '  font-weight: 700 !important;',
      '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;',
      '  cursor: pointer !important;',
      '  transition: transform .15s, background .15s, color .15s !important;',
      '  display: flex !important;',
      '  align-items: center !important;',
      '  gap: 4px !important;',
      '}',
      '.cms-banner-btn:hover{',
      '  background: #d1fae5 !important;',
      '  transform: scale(1.04) !important;',
      '}',
      '.cms-banner-btn.cms-dirty{',
      '  background: #2563eb !important;',
      '  color: #fff !important;',
      '}',
      /* Floating Toolbar */
      '.cms-float-bar{',
      '  position: fixed !important;',
      '  bottom: 24px !important;',
      '  left: 50% !important;',
      '  transform: translateX(-50%) !important;',
      '  z-index: 999999 !important;',
      '  background: #111827 !important;',
      '  color: #fff !important;',
      '  border-radius: 999px !important;',
      '  padding: 8px 18px !important;',
      '  display: flex !important;',
      '  align-items: center !important;',
      '  gap: 12px !important;',
      '  box-shadow: 0 10px 30px rgba(0,0,0,.4) !important;',
      '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;',
      '  font-size: 13px !important;',
      '}',
      '.cms-float-badge{',
      '  display: flex !important;',
      '  align-items: center !important;',
      '  gap: 6px !important;',
      '  font-weight: 700 !important;',
      '  color: #34d399 !important;',
      '}',
      '.cms-float-btn{',
      '  border: 0 !important;',
      '  border-radius: 999px !important;',
      '  padding: 7px 16px !important;',
      '  font-size: 13px !important;',
      '  font-weight: 800 !important;',
      '  cursor: pointer !important;',
      '  transition: transform .15s, opacity .15s !important;',
      '}',
      '.cms-float-save{',
      '  background: #0f7040 !important;',
      '  color: #fff !important;',
      '}',
      '.cms-float-save:hover{ background: #13894f !important; transform: translateY(-1px); }',
      '.cms-float-save:disabled{ opacity: .45 !important; cursor: not-allowed !important; transform: none !important; }',
      '.cms-float-toggle{',
      '  background: rgba(255,255,255,.15) !important;',
      '  color: #fff !important;',
      '}',
      '.cms-float-toggle:hover{ background: rgba(255,255,255,.25) !important; }',
      '.cms-float-notice{',
      '  font-size: 12px !important;',
      '  color: #6ee7b7 !important;',
      '}',
    ].join('\n');
    document.head.appendChild(styleEl);
  }

  /* ── Cleanup ───────────────────────────────────────────────── */
  function cleanup() {
    annotated.forEach(function (item) {
      if (item.events) item.events.abort();
      if (item.el) {
        item.el.removeAttribute('data-cms-id');
        item.el.removeAttribute('data-cms-background-id');
        item.el.removeAttribute('contenteditable');
        item.el.removeAttribute('spellcheck');
        item.el.removeAttribute('title');
        item.el.classList.remove('cms-locked', 'cms-dirty');
      }
      if (item.btn && item.btn.parentNode) item.btn.parentNode.removeChild(item.btn);
    });
    annotated = [];
    byId = {};
    if (heroBannerBar && heroBannerBar.parentNode) {
      heroBannerBar.parentNode.removeChild(heroBannerBar);
      heroBannerBar = null;
    }
  }

  /* ── Mark Text Element ─────────────────────────────────────── */
  function getEditableText(el) {
    if (!el) return '';
    var clone = el.cloneNode(true);
    clone.querySelectorAll('.required-mark,[aria-hidden="true"]').forEach(function (node) {
      node.remove();
    });
    return (clone.innerText || clone.textContent || '').trim();
  }

  function markTextEl(el, row) {
    if (!el || el.getAttribute('data-cms-id')) return;
    // An explicit frontend binding always owns its element, regardless of
    // the order in which legacy rows arrive from the database.
    var explicitKey = el.getAttribute('data-cms-key');
    if (explicitKey && explicitKey !== row.sectionKey + '.' + row.fieldKey) return;
    var locked = isLocked(row);
    el.setAttribute('data-cms-id', row.id);
    el.setAttribute('title', row.label || (row.sectionKey + '.' + row.fieldKey));
    if (locked) {
      el.classList.add('cms-locked');
    } else {
      el.setAttribute('contenteditable', 'true');
      el.setAttribute('spellcheck', 'false');
    }
    byId[row.id] = row;
    var events = new AbortController();
    var item = { el: el, row: row, origValue: getEditableText(el), isImg: false, events: events };
    annotated.push(item);

    // On input: capture value in DB format
    el.addEventListener('input', function () {
      var currentVal = getEditableText(el);
      el.classList.add('cms-dirty');
      pendingChanges[row.id] = { id: row.id, value: currentVal };
      updateToolbar();
      window.parent.postMessage({
        type: 'gedeco-cms-dirty',
        count: Object.keys(pendingChanges).length,
      }, '*');
    }, { signal: events.signal });

    // Prevent navigation if element is inside an <a>
    el.addEventListener('click', function (e) {
      // Language switching is a real navigation control. It must remain
      // clickable in CMS preview even though its visible label is discovered
      // as editable text by the overlay.
      var anchor = el.closest('a');
      if (anchor && anchor.closest('.language-switcher')) {
        e.preventDefault();
        e.stopPropagation();
        try {
          var targetUrl = new URL(anchor.href, window.location.href);
          sessionStorage.setItem('gedeco:language-scroll-position', JSON.stringify({
            path: window.location.pathname,
            targetPath: targetUrl.pathname,
            x: window.scrollX,
            y: window.scrollY,
          }));
        } catch (_) {}
        document.documentElement.dataset.gedecoLanguageTransition = 'true';
        window.location.assign(anchor.href);
        return;
      }
      e.stopPropagation();
      if (anchor || el.closest('label')) e.preventDefault();
    }, { capture: true, signal: events.signal });
    // Do not cancel mousedown/pointerdown here: contenteditable needs the
    // native focus/caret behavior. The click handler above prevents the
    // label's default control activation after the editor has received focus.
  }

  /* ── Mark Image Element ────────────────────────────────────── */
  function applyImageUrl(img, url, altText) {
    img.removeAttribute('srcset');
    var picture = img.closest('picture');
    if (picture) picture.querySelectorAll('source').forEach(function (source) {
      source.removeAttribute('srcset');
    });
    img.src = url;
    if (typeof altText === 'string') img.alt = altText;
  }
  function markImgEl(img, row) {
    if (!img) return;
    var bindingAttribute = img.tagName === 'IMG' ? 'data-cms-id' : 'data-cms-background-id';
    if (img.getAttribute(bindingAttribute)) return;
    var explicitKey = img.getAttribute('data-cms-key');
    if (img.tagName === 'IMG' && explicitKey && explicitKey !== row.sectionKey + '.' + row.fieldKey) return;
    var locked = isLocked(row);
    img.setAttribute(bindingAttribute, row.id);
    img.setAttribute('title', row.label || (row.sectionKey + '.' + row.fieldKey));
    if (locked) img.classList.add('cms-locked');
    byId[row.id] = row;

    var events = new AbortController();
    var btn = null;
    if (!locked && img.parentElement) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cms-img-btn';
      btn.textContent = img.tagName === 'IMG' ? '📷 Đổi ảnh' : '📷 Đổi ảnh nền';
      btn.setAttribute('data-cms-target-id', row.id);
      
      var parentPos = window.getComputedStyle(img.parentElement).position;
      if (parentPos === 'static') {
        img.parentElement.style.position = 'relative';
      }
      img.parentElement.appendChild(btn);

      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        triggerMediaPicker(row);
      });
    }

    if (img.tagName === 'IMG') img.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (!locked) triggerMediaPicker(row);
    }, { signal: events.signal });

    var item = { el: img, row: row, origValue: img.tagName === 'IMG' ? img.src : img.style.backgroundImage, isImg: img.tagName === 'IMG', isBanner: img.tagName !== 'IMG', btn: btn, events: events };
    annotated.push(item);
  }

  /* ── Setup Hero Banner Controls ────────────────────────────── */
  function setupHeroBanners(rows) {
    var heroSection = document.querySelector('section.hero');
    if (!heroSection) return;

    var banner1Row = rows.find(function (r) { return r.sectionKey === 'hero' && r.fieldKey === 'banner1'; });
    var banner2Row = rows.find(function (r) { return r.sectionKey === 'hero' && r.fieldKey === 'banner2'; });

    if (!banner1Row && !banner2Row) return;

    if (banner1Row) byId[banner1Row.id] = banner1Row;
    if (banner2Row) byId[banner2Row.id] = banner2Row;

    heroBannerBar = document.createElement('div');
    heroBannerBar.className = 'cms-hero-banner-bar';
    heroBannerBar.innerHTML = [
      '<span class="cms-banner-title">🖼️ Hero Banners:</span>',
      banner1Row ? '<button type="button" class="cms-banner-btn" id="cms-btn-banner-1">📷 Đổi Banner 1</button>' : '',
      banner2Row ? '<button type="button" class="cms-banner-btn" id="cms-btn-banner-2">📷 Đổi Banner 2</button>' : '',
    ].join('');

    heroSection.appendChild(heroBannerBar);

    var btn1 = document.getElementById('cms-btn-banner-1');
    if (btn1 && banner1Row) {
      btn1.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        // Switch to slide 0
        var dots = document.querySelectorAll('.hero-slide-dots button');
        if (dots[0]) dots[0].click();
        triggerMediaPicker(banner1Row);
      };
      annotated.push({ el: heroSection, row: banner1Row, isImg: false, isBanner: true, bannerIndex: 1, btn: btn1 });
    }

    var btn2 = document.getElementById('cms-btn-banner-2');
    if (btn2 && banner2Row) {
      btn2.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        // Switch to slide 1
        var dots = document.querySelectorAll('.hero-slide-dots button');
        if (dots[1]) dots[1].click();
        triggerMediaPicker(banner2Row);
      };
      annotated.push({ el: heroSection, row: banner2Row, isImg: false, isBanner: true, bannerIndex: 2, btn: btn2 });
    }
  }

  /* ── Setup Inner Page Hero Banner ──────────────────────────── */
  function setupInnerHeroBanner(rows) {
    var innerHero = document.querySelector('section.inner-hero');
    if (!innerHero) return;

    var bannerRow = rows.find(function (r) {
      return (r.sectionKey === 'hero' || r.sectionKey === 'intro') &&
        (r.fieldKey === 'image' || r.fieldKey === 'banner' || r.contentType === 'IMAGE');
    });

    if (!bannerRow) return;
    byId[bannerRow.id] = bannerRow;

    var bar = document.createElement('div');
    bar.className = 'cms-hero-banner-bar';
    bar.innerHTML = '<button type="button" class="cms-banner-btn" id="cms-btn-inner-banner">📷 Đổi Banner trang</button>';
    innerHero.appendChild(bar);

    var btn = document.getElementById('cms-btn-inner-banner');
    if (btn) {
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        triggerMediaPicker(bannerRow);
      };
      annotated.push({ el: innerHero, row: bannerRow, isImg: false, isBanner: true, btn: btn });
    }
  }

  function triggerMediaPicker(row) {
    window.parent.postMessage({
      type: 'gedeco-cms-pick-media',
      id: row.id,
      label: row.label,
      currentUrl: row.imageUrl,
      altText: row.altText,
      caption: row.imageCaption,
      sectionKey: row.sectionKey,
      fieldKey: row.fieldKey,
    }, '*');
  }

  /* ── Annotate ──────────────────────────────────────────────── */
  function annotate(rows, incremental) {
    if (!incremental) cleanup();
    injectStyles();

    // The redesigned product/news shells render their inner hero outside the
    // semantic <main> element. Restricting the scan to <main> therefore made
    // hero text look visible but silently non-editable in the CMS preview.
    // Scan the complete rendered document so every explicitly bound
    // data-cms-key is eligible for annotation, while still only touching
    // rows returned by the CMS API.
    var explicitTargets = new Map();
    document.querySelectorAll('[data-cms-key]').forEach(function (el) {
      var key = el.getAttribute('data-cms-key');
      if (!explicitTargets.has(key)) explicitTargets.set(key, el);
    });

    // 1. Setup Hero Banners (background images)
    if (!incremental) {
      setupHeroBanners(rows);
      setupInnerHeroBanner(rows);
    }

    // 2. Direct semantic mappings for high accuracy
    rows.forEach(function (row) {
      var matched = false;

      // Stable binding supplied by redesigned frontend components. This is
      // checked before selector/value heuristics so duplicate text and DOM
      // changes cannot attach a row to the wrong element.
      var cmsKey = row.sectionKey + '.' + row.fieldKey;
      var exact = row.autoSelector ? resolveAutoTarget(row.autoSelector) : explicitTargets.get(cmsKey);
      if (exact && isDynamicRegion(exact)) return;
      if (exact) {
        var bindingAttribute = row.contentType === 'IMAGE' && exact.tagName !== 'IMG' ? 'data-cms-background-id' : 'data-cms-id';
        if (exact.getAttribute(bindingAttribute)) return;
        if (row.autoSelector && !pendingChanges[row.id]) {
          if (row.contentType === 'IMAGE' && exact.tagName === 'IMG' && row.imageUrl) {
            applyImageUrl(exact, row.imageUrl, row.altText || '');
          } else if (row.contentType === 'IMAGE' && row.imageUrl) {
            exact.style.backgroundImage = 'url(' + JSON.stringify(row.imageUrl) + ')';
          } else if (row.contentType !== 'IMAGE' && exact.textContent !== row.value) {
            var originalText = exact.textContent || '';
            exact.textContent = exact.hasAttribute('data-cms-auto-text')
              ? (originalText.match(/^\s*/)[0] || '') + row.value + (originalText.match(/\s*$/)[0] || '')
              : row.value;
          }
        }
        if (row.contentType === 'IMAGE' || exact.tagName === 'IMG') {
          markImgEl(row.autoSelector || exact.tagName === 'IMG' ? exact : exact.querySelector('img'), row);
        } else {
          markTextEl(exact, row);
        }
        matched = true;
      }
      if (matched) return;

      // Hero Section Elements
      if (row.sectionKey === 'hero') {
        if (row.fieldKey === 'welcome') {
          var welcome = document.querySelector('.hero-welcome');
          if (welcome) { markTextEl(welcome, row); matched = true; }
        } else if (row.fieldKey === 'marqueeText') {
          var marquee = document.querySelector('.home-welcome-marquee span');
          if (marquee) { markTextEl(marquee, row); matched = true; }
        } else if (row.fieldKey === 'title') {
          var h1 = document.querySelector('.hero h1, .hero-content h1, main h1');
          if (h1) { markTextEl(h1, row); matched = true; }
        } else if (row.fieldKey === 'eyebrow') {
          var eb = document.querySelector('.hero .eyebrow, .hero-content .eyebrow');
          if (eb) { markTextEl(eb, row); matched = true; }
        } else if (row.fieldKey === 'copy') {
          var cp = document.querySelector('.hero .hero-copy, .hero-content .hero-copy');
          if (cp) { markTextEl(cp, row); matched = true; }
        } else if (row.fieldKey === 'exploreLabel') {
          var btnEx = document.querySelector('.hero-actions a.button-gold, .hero-actions a:first-child');
          if (btnEx) { markTextEl(btnEx, row); matched = true; }
        } else if (row.fieldKey === 'consultLabel') {
          var btnCs = document.querySelector('.hero-actions a.button-outline, .hero-actions a:last-child');
          if (btnCs) { markTextEl(btnCs, row); matched = true; }
        }
      }

      // Highlights
      if (row.sectionKey === 'highlights') {
        var hlMatch = row.fieldKey.match(/^(\d+)\.(title|body)$/);
        if (hlMatch) {
          var hlIdx = parseInt(hlMatch[1], 10);
          var hlType = hlMatch[2];
          var hlEl = document.querySelector('.hero-highlights > div:nth-child(' + hlIdx + ') ' + (hlType === 'title' ? 'strong' : 'small'));
          if (hlEl) { markTextEl(hlEl, row); matched = true; }
        }
      }

      // About Section
      if (row.sectionKey === 'about') {
        if (row.fieldKey === 'homeTitle') {
          var homeAbH2 = document.querySelector('.about-wide h2');
          if (homeAbH2) { markTextEl(homeAbH2, row); matched = true; }
        } else if (row.fieldKey === 'homeCopy') {
          var homeAbP1 = document.querySelector('.about-wide .about-copy p:nth-of-type(2)');
          if (homeAbP1) { markTextEl(homeAbP1, row); matched = true; }
        } else if (row.fieldKey === 'homeCopy2') {
          var homeAbP2 = document.querySelector('.about-wide .about-copy p:nth-of-type(3)');
          if (homeAbP2) { markTextEl(homeAbP2, row); matched = true; }
        } else if (row.fieldKey === 'homeButtonLabel') {
          var homeAbBtn = document.querySelector('.about-wide a.button');
          if (homeAbBtn) { markTextEl(homeAbBtn, row); matched = true; }
        } else if (row.fieldKey === 'title') {
          var abH2 = document.querySelector('.about h2');
          if (abH2) { markTextEl(abH2, row); matched = true; }
        } else if (row.fieldKey === 'copy') {
          var abP1 = document.querySelector('.about-copy p:nth-of-type(1)');
          if (abP1) { markTextEl(abP1, row); matched = true; }
        } else if (row.fieldKey === 'copy2') {
          var abP2 = document.querySelector('.about-copy p:nth-of-type(2)');
          if (abP2) { markTextEl(abP2, row); matched = true; }
        } else if (row.fieldKey === 'buttonLabel') {
          var abBtn = document.querySelector('.about a.button');
          if (abBtn) { markTextEl(abBtn, row); matched = true; }
        } else if (row.fieldKey === 'image' && row.imageUrl) {
          var abImg = document.querySelector('.about-image img, .about img');
          if (abImg) { markImgEl(abImg, row); matched = true; }
        }
      }

      // Projects Section
      if (row.sectionKey === 'projects') {
        if (row.fieldKey === 'title') {
          var prH2 = document.querySelector('.home-projects h2');
          if (prH2) { markTextEl(prH2, row); matched = true; }
        } else {
          var prMatch = row.fieldKey.match(/^(\d+)\.(title|copy|image)$/);
          if (prMatch) {
            var prIdx = parseInt(prMatch[1], 10);
            var prType = prMatch[2];
            var article = document.querySelector('.home-project-grid article:nth-child(' + prIdx + ')');
            if (article) {
              if (prType === 'title') {
                var tEl = article.querySelector('h3');
                if (tEl) { markTextEl(tEl, row); matched = true; }
              } else if (prType === 'copy') {
                var cEl = article.querySelector('p');
                if (cEl) { markTextEl(cEl, row); matched = true; }
              } else if (prType === 'image') {
                var iEl = article.querySelector('img');
                if (iEl) { markImgEl(iEl, row); matched = true; }
              }
            }
          }
        }
      }

      // Products Section Heading
      if (row.sectionKey === 'products') {
        if (row.fieldKey === 'title') {
          var prodH2 = document.querySelector('.home-products h2');
          if (prodH2) { markTextEl(prodH2, row); matched = true; }
        } else if (row.fieldKey === 'allLabel') {
          var prodAll = document.querySelector('.home-products .partner-head a');
          if (prodAll) { markTextEl(prodAll, row); matched = true; }
        }
      }

      // News Section Heading
      if (row.sectionKey === 'news') {
        if (row.fieldKey === 'title') {
          var newsH2 = document.querySelector('.news .news-intro h2');
          if (newsH2) { markTextEl(newsH2, row); matched = true; }
        } else if (row.fieldKey === 'allLabel') {
          var newsAll = document.querySelector('.news .news-all-link');
          if (newsAll) { markTextEl(newsAll, row); matched = true; }
        }
      }

      // About page redesign: activities and partner/supply network fields.
      if (row.sectionKey === 'activities' && row.fieldKey === 'eyebrow') {
        var actEyebrow = document.querySelector('.about-activities .eyebrow');
        if (actEyebrow) { markTextEl(actEyebrow, row); matched = true; }
      } else if (row.sectionKey === 'activities' && row.fieldKey === 'title') {
        var actTitle = document.querySelector('.about-activities h2');
        if (actTitle) { markTextEl(actTitle, row); matched = true; }
      } else {
        var actMatch = row.sectionKey === 'activities' && row.fieldKey.match(/^(\d+)\.(title|body|image)$/);
        if (actMatch) {
          var actArticle = document.querySelector('.about-activity-grid article:nth-child(' + parseInt(actMatch[1], 10) + ')');
          if (actArticle) {
            if (actMatch[2] === 'title') { var actH3 = actArticle.querySelector('h3'); if (actH3) { markTextEl(actH3, row); matched = true; } }
            if (actMatch[2] === 'body') { var actBody = actArticle.querySelector('div > p:last-child'); if (actBody) { markTextEl(actBody, row); matched = true; } }
            if (actMatch[2] === 'image') { var actImg = actArticle.querySelector('img'); if (actImg) { markImgEl(actImg, row); matched = true; } }
          }
        }
      }
      if (row.sectionKey === 'network') {
        var networkSelector = { eyebrow: '.about-network .eyebrow', title: '.about-network h2', body: '.about-network-grid > div:first-child > p:not(.eyebrow)', step1: '.about-network-steps > div:nth-child(1) span', step2: '.about-network-steps > div:nth-child(2) span', step3: '.about-network-steps > div:nth-child(3) span' }[row.fieldKey];
        var networkEl = networkSelector && document.querySelector(networkSelector);
        if (networkEl) { markTextEl(networkEl, row); matched = true; }
      }

      if (matched) return;

      // 3. No content-based fallback is allowed. A row may only be attached
      // through an explicit data-cms-key or a page-specific structural mapping
      // above. Matching by current text/URL is unsafe because edited values can
      // collide with another field and silently save to the wrong database row.
    });

    setEditMode(isEditMode);
  }

  /* ── Edit Mode Toggle ──────────────────────────────────────── */
  function setEditMode(active) {
    isEditMode = active;
    if (active) {
      document.body.classList.add('cms-edit-active');
    } else {
      document.body.classList.remove('cms-edit-active');
    }
    updateToolbar();
  }

  /* ── Floating Toolbar ──────────────────────────────────────── */
  function createToolbar() {
    if (toolbarEl) return;
    toolbarEl = document.createElement('div');
    toolbarEl.className = 'cms-float-bar';
    document.body.appendChild(toolbarEl);
    updateToolbar();
  }

  function updateToolbar(noticeText) {
    if (!toolbarEl) createToolbar();
    var dirtyCount = Object.keys(pendingChanges).length;
    if (!toolbarEl.children.length) {
      toolbarEl.innerHTML = '<div class="cms-float-badge"></div>' +
        '<button type="button" class="cms-float-btn cms-float-toggle" id="cms-btn-toggle"></button>' +
        '<button type="button" class="cms-float-btn cms-float-save" id="cms-btn-save"></button>' +
        '<span class="cms-float-notice" role="status"></span>';
    }
    toolbarEl.querySelector('.cms-float-badge').textContent = isEditMode ? '● Đang sửa trực tiếp' : '○ Chế độ xem';
    if (typeof noticeText === 'string') toolbarEl.querySelector('.cms-float-notice').textContent = noticeText;

    var toggleBtn = document.getElementById('cms-btn-toggle');
    if (toggleBtn) {
      toggleBtn.textContent = isEditMode ? 'Tắt khung' : '✏️ Điều chỉnh';
      toggleBtn.onclick = function () {
        setEditMode(!isEditMode);
        window.parent.postMessage({ type: 'gedeco-cms-mode-changed', active: isEditMode }, '*');
      };
    }

    var saveBtn = document.getElementById('cms-btn-save');
    if (saveBtn) {
      saveBtn.textContent = dirtyCount > 0 ? '💾 Lưu thay đổi (' + dirtyCount + ')' : '💾 Lưu thay đổi';
      saveBtn.disabled = dirtyCount === 0 || saveInFlight;
      saveBtn.onclick = function () {
        saveChanges();
      };
    }
  }

  /* ── Save Changes to API ───────────────────────────────────── */
  var saveInFlight = false;
  function saveChanges() {
    if (saveInFlight) return;
    var changes = Object.values(pendingChanges);
    if (!changes.length) return;
    saveInFlight = true;

    updateToolbar('Đang lưu...');
    fetch('/api/site-content/inline-save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageKey: pageKey(), changes: changes }),
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.ok) {
          // Only acknowledge the submitted snapshot, preserving edits made
          // while the request was in flight.
          changes.forEach(function (change) {
            if (JSON.stringify(pendingChanges[change.id]) === JSON.stringify(change)) delete pendingChanges[change.id];
          });
          annotated.forEach(function (item) {
            if (pendingChanges[item.row.id]) return;
            if (item.el) item.el.classList.remove('cms-dirty');
            if (item.btn) item.btn.classList.remove('cms-dirty');
          });
          updateToolbar('✅ Đã lưu thành công!');
          setTimeout(function () { updateToolbar(''); }, 2500);
          if (Object.keys(pendingChanges).length) {
            window.parent.postMessage({ type: 'gedeco-cms-dirty', count: Object.keys(pendingChanges).length }, '*');
          } else window.parent.postMessage({ type: 'gedeco-cms-saved', count: res.savedCount }, '*');
        } else {
          updateToolbar('❌ ' + (res.error || 'Lỗi lưu'));
          window.parent.postMessage({ type: 'gedeco-cms-save-error', error: res.error || 'Lỗi lưu' }, location.origin);
        }
      })
      .catch(function () {
        updateToolbar('❌ Không thể lưu');
        window.parent.postMessage({ type: 'gedeco-cms-save-error', error: 'Không thể lưu. Vui lòng thử lại.' }, location.origin);
      }).finally(function () { saveInFlight = false; updateToolbar(); });
  }

  /* ── Parent Message Listener ───────────────────────────────── */
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || e.origin !== location.origin) return;
    if (!e.data) return;

    if (e.data.type === 'gedeco-cms-toggle-mode') {
      setEditMode(Boolean(e.data.active));
    }

    if (e.data.type === 'gedeco-cms-trigger-save') {
      saveChanges();
    }

    if (e.data.type === 'gedeco-cms-media-picked' && e.data.id) {
      var rowId = e.data.id;
      var newUrl = e.data.url;
      if (!byId[rowId] || typeof newUrl !== 'string') return;

      // 1. Regular <img> replacement
      var imgTarget = annotated.find(function (item) { return item.row.id === rowId && item.isImg; });
      if (imgTarget) {
        applyImageUrl(imgTarget.el, newUrl, e.data.altText);
        imgTarget.el.classList.add('cms-dirty');
      }

      // 2. Banner / background replacement
      var bannerTarget = annotated.find(function (item) { return item.row.id === rowId && item.isBanner; });
      if (bannerTarget) {
        if (bannerTarget.btn) bannerTarget.btn.classList.add('cms-dirty');
        if (bannerTarget.el) {
          bannerTarget.el.style.backgroundImage = "url('" + newUrl + "')";
        }
      }

      // Stage pending change
      pendingChanges[rowId] = {
        id: rowId,
        imageUrl: newUrl,
        altText: e.data.altText,
        imageCaption: e.data.caption,
      };

      updateToolbar();
      window.parent.postMessage({
        type: 'gedeco-cms-dirty',
        count: Object.keys(pendingChanges).length,
      }, '*');
    }

    if (e.data.type === 'gedeco-cms-refresh') {
      fetchAndAnnotate();
    }
  });

  /* ── Boot ──────────────────────────────────────────────────── */
  var discoveryRows = [];
  var discoveryBusy = false;
  var discoveryTimer;
  var discoveryObserver;
  function scheduleDiscovery() {
    clearTimeout(discoveryTimer);
    discoveryTimer = setTimeout(function () {
      if (discoveryBusy) { scheduleDiscovery(); return; }
      discoveryBusy = true;
      discoverAutoText(discoveryRows).then(function (rows) {
        discoveryRows = rows;
        annotate(rows, true);
        observeDiscovery();
      }).catch(function (error) {
        updateToolbar('❌ ' + error.message);
      }).finally(function () { discoveryBusy = false; });
    }, 250);
  }
  function observeDiscovery() {
    if (!discoveryObserver) discoveryObserver = new MutationObserver(function (records) {
      var relevant = records.some(function (record) {
        var target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (!target || isDynamicRegion(target) || target.closest('.cms-float-bar,.cms-hero-banner-bar,.cms-img-btn')) return false;
        if (record.type === 'attributes') {
          if (record.attributeName === 'style' || record.attributeName === 'class') {
            return !target.hasAttribute('data-cms-background-id') && getComputedStyle(target).backgroundImage !== 'none';
          }
          return !target.hasAttribute('data-cms-id');
        }
        if (target.closest('[contenteditable]')) return false;
        return record.type === 'characterData' || record.type === 'childList' && record.addedNodes.length > 0;
      });
      if (relevant) Promise.resolve().then(scheduleDiscovery);
    });
    discoveryObserver.observe(document.body, { childList: true, characterData: true, attributes: true, attributeFilter: ['src', 'srcset', 'style', 'class'], subtree: true });
  }
  function fetchAndAnnotate() {
    var pk = pageKey();
    fetch('/api/site-content/fields?page=' + pk, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var rows = data.rows || [];
        return discoverAutoText(rows).then(function (freshRows) {
          discoveryRows = freshRows;
          annotate(freshRows);
          createToolbar();
          observeDiscovery();
          window.parent.postMessage({ type: 'gedeco-cms-ready', pageKey: pk, count: freshRows.length }, '*');
        });
      })
      .catch(function (error) {
        updateToolbar('❌ ' + (error.message || 'Không thể nhận diện nội dung.'));
        observeDiscovery();
        window.parent.postMessage({ type: 'gedeco-cms-ready', pageKey: pk, count: 0 }, '*');
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fetchAndAnnotate);
  } else {
    fetchAndAnnotate();
  }
})();
