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

  function canonicalFontFamily(value) {
    var fonts = ['Arial', 'Times New Roman', 'Roboto', 'Helvetica', 'Montserrat', 'Open Sans', 'Noto Sans', 'Be Vietnam Pro', 'Tahoma', 'Verdana'];
    var lower = String(value || '').toLowerCase();
    return fonts.find(function (font) { return lower.includes(font.toLowerCase()); }) || 'Arial';
  }

  function toHexColor(value) {
    var match = String(value || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (!match) return /^#[0-9a-f]{6}$/i.test(value) ? value : '#243f55';
    return '#' + [match[1], match[2], match[3]].map(function (part) { return Number(part).toString(16).padStart(2, '0'); }).join('');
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
  var textStylePanelEl = null;
  var savedTextSelection = null;
  var activeTextItem = null;
  var toolbarInteraction = false;
  var heroBannerBar = null;
  var TEXT_STYLE_DEFAULTS = { fontFamily: 'Arial', fontSize: '16px', color: '#243f55', fontWeight: '400', fontStyle: 'normal', textDecoration: 'none', textAlign: 'left', lineHeight: 'normal' };
  var TEXT_STYLE_FONTS = ['Arial', 'Times New Roman', 'Roboto', 'Helvetica', 'Montserrat', 'Open Sans', 'Noto Sans', 'Be Vietnam Pro', 'Tahoma', 'Verdana'];
  var TEXT_STYLE_SIZES = ['12px', '14px', '15px', '16px', '18px', '20px', '24px', '28px', '32px', '36px', '40px', '42px', '48px', '56px', '64px'];
  var TEXT_STYLE_LINES = ['normal', '0.8', '0.9', '1', '1.1', '1.15', '1.2', '1.25', '1.3', '1.4', '1.5', '1.6', '1.75', '2', '2.25', '2.5', '3'];

  function readTextStyle(item) {
    var result = Object.assign({}, TEXT_STYLE_DEFAULTS);
    try {
      var parsed = item && item.row && item.row.textStyle ? JSON.parse(item.row.textStyle) : {};
      Object.keys(TEXT_STYLE_DEFAULTS).forEach(function (key) {
        if (typeof parsed[key] === 'string') result[key] = parsed[key];
      });
    } catch (_) {}
    if (item && item.el) {
      var computed = window.getComputedStyle(item.el);
      if (!item.row.textStyle) {
        result.fontFamily = canonicalFontFamily(computed.fontFamily) || result.fontFamily;
        result.fontSize = TEXT_STYLE_SIZES.includes(computed.fontSize) ? computed.fontSize : result.fontSize;
        result.color = toHexColor(computed.color) || result.color;
        result.fontWeight = computed.fontWeight === '700' || computed.fontWeight === 'bold' ? '700' : '400';
        result.fontStyle = computed.fontStyle === 'italic' ? 'italic' : 'normal';
        result.textDecoration = computed.textDecorationLine.includes('underline') ? 'underline' : 'none';
        result.textAlign = ['left', 'center', 'right'].includes(computed.textAlign) ? computed.textAlign : 'left';
        result.lineHeight = TEXT_STYLE_LINES.includes(computed.lineHeight) ? computed.lineHeight : 'normal';
      }
    }
    return result;
  }

  function applyTextStyle(item, style) {
    if (!item || !item.el || item.isImg || isLocked(item.row)) return;
    item.el.style.setProperty('font-family', style.fontFamily, 'important');
    item.el.style.setProperty('font-size', style.fontSize, 'important');
    item.el.style.setProperty('color', style.color, 'important');
    item.el.style.setProperty('font-weight', style.fontWeight, 'important');
    item.el.style.setProperty('font-style', style.fontStyle, 'important');
    item.el.style.setProperty('text-decoration', style.textDecoration, 'important');
    item.el.style.setProperty('text-decoration-color', style.textDecoration === 'underline' ? style.color : 'currentColor', 'important');
    item.el.style.setProperty('text-align', style.textAlign, 'important');
    item.el.style.setProperty('line-height', style.lineHeight, 'important');
  }

  function getEditableValue(el) {
    if (!el) return '';
    var clone = el.cloneNode(true);
    clone.querySelectorAll('.required-mark,[aria-hidden="true"]').forEach(function (node) { node.remove(); });
    var raw = decodeMarkup((clone.innerHTML || '').trim());
    if (!/<(?:span|strong|em|u|br)\b/i.test(raw)) return (clone.innerText || clone.textContent || '').trim();
    var template = document.createElement('template');
    template.innerHTML = raw;
    var allowedTags = ['SPAN', 'STRONG', 'EM', 'U'];
    var allowedStyles = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-color', 'text-align', 'line-height'];
    template.content.querySelectorAll('*').forEach(function (node) {
      if (!(node instanceof HTMLElement)) return;
      if (allowedTags.indexOf(node.tagName) === -1) {
        node.replaceWith(document.createTextNode(node.textContent || ''));
        return;
      }
      Array.from(node.attributes).forEach(function (attribute) { if (attribute.name !== 'style') node.removeAttribute(attribute.name); });
      Array.from(node.style).forEach(function (property) { if (allowedStyles.indexOf(property) === -1) node.style.removeProperty(property); });
    });
    Array.from(template.content.querySelectorAll('span,strong,em,u')).reverse().forEach(function (node) {
      if (!node.textContent && !node.querySelector('br')) { node.remove(); return; }
      if (node.tagName === 'SPAN' && !node.getAttribute('style')) node.replaceWith.apply(node, Array.from(node.childNodes));
    });
    return (template.innerHTML || '').trim() || (clone.innerText || clone.textContent || '').trim();
  }

  function decodeMarkup(value) {
    var decoded = value;
    for (var attempt = 0; attempt < 3 && /&lt;\/?(?:span|strong|em|u|br)\b/i.test(decoded); attempt++) {
      var holder = document.createElement('textarea');
      holder.innerHTML = decoded;
      decoded = holder.value;
    }
    return decoded;
  }

  function setEditableValue(el, value) {
    if (!el) return;
    value = decodeMarkup(value);
    if (!/<(?:span|strong|em|u|br)\b/i.test(value)) {
      el.textContent = value;
      return;
    }
    var template = document.createElement('template');
    template.innerHTML = value;
    template.content.querySelectorAll('*').forEach(function (node) {
      if (!(node instanceof HTMLElement)) return;
      if (['SPAN', 'STRONG', 'EM', 'U'].indexOf(node.tagName) === -1) {
        node.replaceWith(document.createTextNode(node.textContent || ''));
        return;
      }
      Array.from(node.attributes).forEach(function (attribute) {
        if (attribute.name !== 'style') node.removeAttribute(attribute.name);
      });
    });
    Array.from(template.content.querySelectorAll('span,strong,em,u')).reverse().forEach(function (node) {
      if (!node.textContent && !node.querySelector('br')) { node.remove(); return; }
      if (node.tagName === 'SPAN' && !node.getAttribute('style')) node.replaceWith.apply(node, Array.from(node.childNodes));
    });
    el.replaceChildren(template.content.cloneNode(true));
  }

  function rememberTextSelection(item) {
    var selection = window.getSelection();
    if (!item || !selection || !selection.rangeCount) return;
    if (selection.isCollapsed) {
      // A caret placed inside the editor is an explicit human move and must
      // release the previous formatting selection. A collapsed selection in
      // the sticky toolbar is only a side effect of clicking a control, so
      // keep the saved range for the next formatting action.
      if (toolbarInteraction || (textStylePanelEl && textStylePanelEl.contains(document.activeElement))) return;
      if (selection.anchorNode && item.el.contains(selection.anchorNode)) savedTextSelection = null;
      return;
    }
    var range = selection.getRangeAt(0);
    if (item.el.contains(range.commonAncestorContainer)) saveTextSelectionRange(item, range);
  }

  function boundaryOffset(root, container, offset) {
    var probe = document.createRange();
    probe.selectNodeContents(root);
    try { probe.setEnd(container, offset); } catch (_) { return 0; }
    return probe.toString().length;
  }

  function saveTextSelectionRange(item, range) {
    if (!item || !item.el || !range || range.collapsed || !item.el.contains(range.commonAncestorContainer)) return;
    savedTextSelection = {
      item: item,
      start: boundaryOffset(item.el, range.startContainer, range.startOffset),
      end: boundaryOffset(item.el, range.endContainer, range.endOffset),
    };
  }

  function rangeFromTextOffsets(root, start, end) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var nodes = [];
    var current;
    while ((current = walker.nextNode())) nodes.push(current);
    if (!nodes.length) return null;
    var total = 0;
    var startNode = nodes[nodes.length - 1], endNode = nodes[nodes.length - 1];
    var startOffset = startNode.textContent.length, endOffset = endNode.textContent.length;
    for (var index = 0; index < nodes.length; index += 1) {
      var node = nodes[index];
      var length = node.textContent.length;
      if (start >= total && start <= total + length) { startNode = node; startOffset = Math.max(0, Math.min(length, start - total)); }
      if (end >= total && end <= total + length) { endNode = node; endOffset = Math.max(0, Math.min(length, end - total)); break; }
      total += length;
    }
    var range = document.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    return range;
  }

  function getTextSelectionRange(item) {
    if (!item || !item.el) return null;
    var selection = window.getSelection();
    var range = savedTextSelection && savedTextSelection.item === item && typeof savedTextSelection.start === 'number'
      ? rangeFromTextOffsets(item.el, savedTextSelection.start, savedTextSelection.end)
      : null;
    if (!range && selection && selection.rangeCount && item.el.contains(selection.getRangeAt(0).commonAncestorContainer)) range = selection.getRangeAt(0).cloneRange();
    if (!range || range.collapsed || !item.el.contains(range.commonAncestorContainer)) return null;
    return range;
  }

  function restoreTextSelection(item) {
    var range = getTextSelectionRange(item);
    if (!range) return false;
    var selection = window.getSelection();
    if (!selection) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }

  function getSelectedStyleValue(item, key, range) {
    if (!item || !range) return '';
    var propertyMap = { fontFamily: 'fontFamily', fontSize: 'fontSize', color: 'color', fontWeight: 'fontWeight', fontStyle: 'fontStyle', textDecoration: 'textDecorationLine', textAlign: 'textAlign', lineHeight: 'lineHeight' };
    var property = propertyMap[key];
    if (!property) return '';
    var node = range.startContainer;
    var element = node.nodeType === Node.ELEMENT_NODE ? (node.childNodes[range.startOffset] || node) : node.parentElement;
    if (element && element.nodeType !== Node.ELEMENT_NODE) element = element.parentElement;
    if (!element || !item.el.contains(element)) element = item.el;
    var values = [];
    var walker = document.createTreeWalker(item.el, NodeFilter.SHOW_TEXT);
    var current;
    while ((current = walker.nextNode())) {
      if (!current.textContent || !range.intersectsNode(current)) continue;
      var parent = current.parentElement || item.el;
      var computed = window.getComputedStyle(parent);
      if (key === 'fontFamily') values.push(canonicalFontFamily(computed.fontFamily));
      else if (key === 'fontSize') values.push(computed.fontSize);
      else if (key === 'color') values.push(toHexColor(computed.color));
      else if (key === 'fontWeight') values.push(computed.fontWeight === '700' || computed.fontWeight === 'bold' ? '700' : '400');
      else if (key === 'fontStyle') values.push(computed.fontStyle === 'italic' ? 'italic' : 'normal');
      else if (key === 'textAlign') values.push(['left', 'center', 'right'].includes(computed.textAlign) ? computed.textAlign : 'left');
      else if (key === 'lineHeight') values.push(TEXT_STYLE_LINES.includes(computed.lineHeight) ? computed.lineHeight : 'normal');
      else values.push((computed[property] || '').indexOf('underline') !== -1 ? 'underline' : 'none');
    }
    if (!values.length) {
      var computed = window.getComputedStyle(element);
      if (key === 'fontFamily') return canonicalFontFamily(computed.fontFamily);
      if (key === 'fontSize') return computed.fontSize;
      if (key === 'color') return toHexColor(computed.color);
      if (key === 'fontWeight') return computed.fontWeight === '700' || computed.fontWeight === 'bold' ? '700' : '400';
      if (key === 'fontStyle') return computed.fontStyle === 'italic' ? 'italic' : 'normal';
      if (key === 'textAlign') return ['left', 'center', 'right'].includes(computed.textAlign) ? computed.textAlign : 'left';
      if (key === 'lineHeight') return TEXT_STYLE_LINES.includes(computed.lineHeight) ? computed.lineHeight : 'normal';
      return (computed[property] || '').indexOf('underline') !== -1 ? 'underline' : 'none';
    }
    return values.every(function (value) { return value === values[0]; }) ? values[0] : '';
  }

  function applySelectionStyle(item, key, value) {
    if (!item) return false;
    var selection = window.getSelection();
    var range = getTextSelectionRange(item);
    if (!range) return false;
    item.el.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    var propertyMap = { fontFamily: 'font-family', fontSize: 'font-size', color: 'color', fontWeight: 'font-weight', fontStyle: 'font-style', textDecoration: 'text-decoration', textAlign: 'text-align', lineHeight: 'line-height' };
    var property = propertyMap[key];
    if (!property) return false;
    var wrapper = document.createElement('span');
    wrapper.style.setProperty(property, value, 'important');
    var selectionHasUnderline = key === 'color' && getSelectedStyleValue(item, 'textDecoration', range) === 'underline';
    if (selectionHasUnderline) {
      // Keep the underline visually attached to the selected text color. The
      // explicit underline on the new wrapper also prevents a parent <u> from
      // leaving the old decoration color visible after a partial recolor.
      wrapper.style.setProperty('text-decoration', 'underline', 'important');
      wrapper.style.setProperty('text-decoration-color', value, 'important');
    }
    try {
      var fragment = range.extractContents();
      fragment.querySelectorAll && fragment.querySelectorAll('span').forEach(function (span) {
        span.style.removeProperty(property);
        if (key === 'textDecoration') span.style.removeProperty('text-decoration-color');
      });
      if (key === 'textDecoration' && value === 'none') {
        fragment.querySelectorAll && fragment.querySelectorAll('u').forEach(function (underline) {
          underline.replaceWith.apply(underline, Array.from(underline.childNodes));
        });
      }
      wrapper.appendChild(fragment);
      range.insertNode(wrapper);
      if (selectionHasUnderline) {
        var decorationAncestor = wrapper.parentElement;
        while (decorationAncestor && decorationAncestor !== item.el) {
          var decorationStyle = window.getComputedStyle(decorationAncestor);
          if (decorationAncestor.tagName === 'U' || (decorationStyle.textDecorationLine || '').indexOf('underline') !== -1) {
            if (decorationAncestor.textContent === wrapper.textContent) decorationAncestor.style.setProperty('text-decoration-color', value, 'important');
            break;
          }
          decorationAncestor = decorationAncestor.parentElement;
        }
      }
      // Prevent repeated toggles from leaving an older ancestor span with the
      // same property active over the newly formatted selection. This is the
      // equivalent of the article/product editor's normalization step.
      var ancestor = wrapper.parentElement;
      while (ancestor && ancestor !== item.el) {
        if (ancestor.tagName === 'SPAN' && ancestor.style && ancestor.style.getPropertyValue(property) && ancestor.textContent === wrapper.textContent) {
          ancestor.style.removeProperty(property);
        }
        ancestor = ancestor.parentElement;
      }
      var nextRange = document.createRange();
      nextRange.selectNodeContents(wrapper);
      selection.removeAllRanges();
      selection.addRange(nextRange);
      saveTextSelectionRange(item, nextRange);
    } catch (_) {
      var commandMap = { fontFamily: 'fontName', fontWeight: 'bold', fontStyle: 'italic', textDecoration: 'underline', color: 'foreColor' };
      if (commandMap[key]) {
        var offCommandMap = { fontWeight: 'bold', fontStyle: 'italic', textDecoration: 'underline' };
        if ((value === '400' || value === 'normal' || value === 'none') && offCommandMap[key]) document.execCommand(offCommandMap[key], false, false);
        else document.execCommand(commandMap[key], false, value);
      }
      else return false;
    }
    var currentVal = getEditableValue(item.el);
    item.el.classList.add('cms-dirty');
    pendingChanges[item.row.id] = Object.assign(pendingChanges[item.row.id] || { id: item.row.id }, { value: currentVal });
    updateToolbar();
    updateTextStylePanel(readTextStyle(item));
    window.parent.postMessage({ type: 'gedeco-cms-dirty', count: Object.keys(pendingChanges).length }, '*');
    return true;
  }

  function toggleSelectionFormat(item, key) {
    if (!item) return false;
    rememberTextSelection(item);
    var range = getTextSelectionRange(item);
    if (!range) return false;
    var onValue = key === 'fontWeight' ? '700' : key === 'fontStyle' ? 'italic' : 'underline';
    var offValue = key === 'fontWeight' ? '400' : key === 'fontStyle' ? 'normal' : 'none';
    var selectedValue = getSelectedStyleValue(item, key, range);
    var nextValue = selectedValue === onValue ? offValue : onValue;
    var applied = applySelectionStyle(item, key, nextValue);
    if (applied) updateTextStylePanel(Object.assign(readTextStyle(item), { [key]: nextValue }), true);
    return applied;
  }

  function markTextStyleDirty(item, style) {
    item.row.textStyle = JSON.stringify(style);
    item.el.classList.add('cms-dirty');
    pendingChanges[item.row.id] = Object.assign(pendingChanges[item.row.id] || { id: item.row.id }, { textStyle: item.row.textStyle });
    updateToolbar();
    window.parent.postMessage({ type: 'gedeco-cms-dirty', count: Object.keys(pendingChanges).length }, '*');
  }

  function selectTextItem(item) {
    if (!item || item.isImg || isLocked(item.row)) return;
    activeTextItem = item;
    savedTextSelection = null;
    var style = readTextStyle(item);
    createTextStylePanel();
    updateTextStylePanel(style);
  }

  function updateTextStylePanel(style, useProvidedSelectionState) {
    if (!textStylePanelEl) return;
    var panelStyle = Object.assign({}, style);
    var selectedRange = activeTextItem ? getTextSelectionRange(activeTextItem) : null;
    if (selectedRange && !useProvidedSelectionState) {
      ['fontFamily', 'fontSize', 'color', 'fontWeight', 'fontStyle', 'textDecoration', 'textAlign', 'lineHeight'].forEach(function (key) {
        var selectedValue = getSelectedStyleValue(activeTextItem, key, selectedRange);
        if (selectedValue) panelStyle[key] = selectedValue;
      });
    }
    var family = textStylePanelEl.querySelector('[data-style="fontFamily"]');
    var size = textStylePanelEl.querySelector('[data-style="fontSize"]');
    var color = textStylePanelEl.querySelector('[data-style="color"]');
    var line = textStylePanelEl.querySelector('[data-style="lineHeight"]');
    if (family) family.value = panelStyle.fontFamily;
    if (size) size.value = String(panelStyle.fontSize || '').replace(/px$/, '');
    if (color) color.value = /^#[0-9a-f]{6}$/i.test(panelStyle.color) ? panelStyle.color : TEXT_STYLE_DEFAULTS.color;
    if (line) line.value = panelStyle.lineHeight === 'normal' ? 'Mặc định' : panelStyle.lineHeight;
    textStylePanelEl.querySelectorAll('[data-property]').forEach(function (button) {
      button.classList.toggle('is-active', panelStyle[button.getAttribute('data-property')] === button.getAttribute('data-value'));
    });
    textStylePanelEl.querySelectorAll('[data-align]').forEach(function (button) { button.classList.toggle('is-active', panelStyle.textAlign === button.getAttribute('data-align')); });
  }

  function createTextStylePanel() {
    if (textStylePanelEl) return;
    textStylePanelEl = document.createElement('aside');
    textStylePanelEl.className = 'cms-text-style-panel';
    textStylePanelEl.setAttribute('aria-label', 'Thuộc tính văn bản');
    textStylePanelEl.innerHTML = '<div class="cms-text-style-title" title="Thuộc tính text">Aa</div>' +
      '<label title="Phông chữ"><span aria-hidden="true">Aa</span><select aria-label="Phông chữ" data-style="fontFamily">' + TEXT_STYLE_FONTS.map(function (font) { return '<option value="' + font + '">' + font + '</option>'; }).join('') + '</select></label>' +
      '<label title="Cỡ chữ"><span aria-hidden="true">A↕</span><input aria-label="Cỡ chữ" data-style="fontSize" type="number" min="8" max="120" step="1" value="16" /></label>' +
      '<label class="cms-text-color" title="Màu chữ"><span aria-hidden="true">●</span><input aria-label="Màu chữ" data-style="color" type="color" value="#243f55" /></label>' +
      '<div class="cms-text-style-buttons" aria-label="Kiểu chữ"><button type="button" data-property="fontWeight" data-value="700" aria-label="In đậm"><strong>B</strong></button><button type="button" data-property="fontStyle" data-value="italic" aria-label="In nghiêng"><em>I</em></button><button type="button" data-property="textDecoration" data-value="underline" aria-label="Gạch chân"><u>U</u></button></div>' +
      '<div class="cms-text-align-buttons" aria-label="Căn chỉnh"><button type="button" data-align="left" aria-label="Căn trái"><span class="cms-align-icon cms-align-icon-left"><i></i><i></i><i></i></span></button><button type="button" data-align="center" aria-label="Căn giữa"><span class="cms-align-icon cms-align-icon-center"><i></i><i></i><i></i></span></button><button type="button" data-align="right" aria-label="Căn phải"><span class="cms-align-icon cms-align-icon-right"><i></i><i></i><i></i></span></button></div>' +
      '<label title="Khoảng cách dòng"><span aria-hidden="true">↕</span><input aria-label="Khoảng cách dòng" data-style="lineHeight" type="text" inputmode="decimal" value="Mặc định" /></label>' +
      '<div class="cms-text-style-hint">Chọn text</div>';
    document.body.appendChild(textStylePanelEl);
    ['pointerdown', 'mousedown', 'focus'].forEach(function (eventName) {
      textStylePanelEl.addEventListener(eventName, function () {
        if (!activeTextItem) return;
        rememberTextSelection(activeTextItem);
        toolbarInteraction = true;
        window.setTimeout(function () { toolbarInteraction = false; }, 500);
      });
    });
    function applyStyleControl(target) {
      if (!activeTextItem) return;
      var key = target && target.getAttribute ? target.getAttribute('data-style') : '';
      if (!key) return;
      var value = target.value;
      if (key === 'fontSize' && value && /^\d+$/.test(value)) value += 'px';
      if (key === 'lineHeight' && value === 'Mặc định') value = 'normal';
      if (applySelectionStyle(activeTextItem, key, value)) return;
    }
    textStylePanelEl.addEventListener('change', function (event) {
      if (!event.target || event.target.getAttribute('data-style') !== 'color') applyStyleControl(event.target);
    });
    textStylePanelEl.addEventListener('input', function (event) {
      if (event.target && event.target.getAttribute('data-style') === 'color') {
        applyStyleControl(event.target);
        restoreTextSelection(activeTextItem);
        window.setTimeout(function () { restoreTextSelection(activeTextItem); }, 0);
      }
    });
    textStylePanelEl.addEventListener('change', function (event) {
      if (event.target && event.target.getAttribute('data-style') === 'color') {
        restoreTextSelection(activeTextItem);
        window.setTimeout(function () { restoreTextSelection(activeTextItem); }, 0);
      }
    });
    var colorControl = textStylePanelEl.querySelector('[data-style="color"]');
    if (colorControl) {
      ['pointerdown', 'mousedown', 'focus'].forEach(function (eventName) {
        colorControl.addEventListener(eventName, function () {
          if (activeTextItem) rememberTextSelection(activeTextItem);
        });
      });
      colorControl.addEventListener('blur', function () {
        if (activeTextItem) window.setTimeout(function () { restoreTextSelection(activeTextItem); }, 0);
      });
    }
    window.addEventListener('focus', function () {
      if (activeTextItem) window.setTimeout(function () { restoreTextSelection(activeTextItem); }, 0);
    });
    textStylePanelEl.querySelectorAll('[data-property],[data-align]').forEach(function (button) {
      button.addEventListener('mousedown', function (event) {
        if (activeTextItem) rememberTextSelection(activeTextItem);
        event.preventDefault();
      });
      button.addEventListener('click', function (event) {
        if (!activeTextItem) return;
        event.preventDefault();
        rememberTextSelection(activeTextItem);
        var currentButton = event.currentTarget;
        var key = currentButton.hasAttribute('data-align') ? 'textAlign' : currentButton.getAttribute('data-property');
        var value;
        if (key === 'textAlign') value = currentButton.getAttribute('data-align');
        if (key !== 'textAlign' && !toggleSelectionFormat(activeTextItem, key)) return;
        if (key === 'textAlign' && !applySelectionStyle(activeTextItem, key, value)) return;
        if (key === 'textAlign') updateTextStylePanel(readTextStyle(activeTextItem));
      });
    });

    document.addEventListener('keydown', function (event) {
      if (!activeTextItem || !activeTextItem.el) return;
      if (textStylePanelEl && textStylePanelEl.contains(event.target)) return;
      var hasSelection = !!getTextSelectionRange(activeTextItem);
      var editorHasFocus = activeTextItem.el.contains(document.activeElement);
      if (!hasSelection && !editorHasFocus) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      var key = event.key.toLowerCase();
      var property = key === 'b' ? 'fontWeight' : key === 'i' ? 'fontStyle' : key === 'u' ? 'textDecoration' : null;
      if (!property) return;
      event.preventDefault();
      toggleSelectionFormat(activeTextItem, property);
    });
  }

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
      '.cms-text-style-panel{',
      '  position: fixed !important;',
      '  left: 0 !important;',
      '  top: 88px !important;',
      '  z-index: 1000000 !important;',
      '  box-sizing: border-box !important;',
      '  width: 54px !important;',
      '  display: grid !important;',
      '  gap: 5px !important;',
      '  padding: 4px !important;',
      '  border: 1px solid #c7dce8 !important;',
      '  border-radius: 12px !important;',
      '  background: rgba(255,255,255,.98) !important;',
      '  box-shadow: 0 10px 28px rgba(15,23,42,.24) !important;',
      '  color: #23415d !important;',
      '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;',
      '  font-size: 12px !important;',
      '}',
      '.cms-edit-active{overflow-x:hidden !important;}',
      '.cms-edit-active > header.site-header,.cms-edit-active > main#main-content,.cms-edit-active > footer.footer{margin-left:64px !important;width:calc(100% - 64px) !important;}',
      '.cms-text-style-panel label{display:grid !important;grid-template-columns:1fr !important;justify-items:stretch !important;align-items:center !important;gap:2px !important;font-weight:700 !important;}',
      '.cms-text-style-panel label > span{display:block !important;text-align:center !important;color:#23415d !important;font-size:11px !important;line-height:1 !important;height:12px !important;}',
      '.cms-text-style-panel select{width:100% !important;height:27px !important;padding:0 2px !important;border:1px solid #9dbfe9 !important;border-radius:5px !important;background:#fff !important;color:#23415d !important;font:9px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif !important;min-width:0 !important;}',
      '.cms-text-style-panel input[type="number"],.cms-text-style-panel input[data-style="lineHeight"]{width:100% !important;height:27px !important;box-sizing:border-box !important;padding:0 2px !important;border:1px solid #9dbfe9 !important;border-radius:5px !important;background:#fff !important;color:#23415d !important;font:10px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif !important;text-align:center !important;}',
      '.cms-text-style-panel select option{color:#23415d !important;font-size:11px !important;}',
      '.cms-text-style-panel input[type="color"]{width:100% !important;height:27px !important;padding:2px !important;border:1px solid #9dbfe9 !important;border-radius:5px !important;background:#fff !important;cursor:pointer !important;}',
      '.cms-text-style-panel label > span{text-align:center !important;}',
      '.cms-text-style-title{padding-bottom:3px !important;border-bottom:1px solid #e2e8f0 !important;color:#0f7040 !important;font-size:12px !important;font-weight:800 !important;text-align:center !important;}',
      '.cms-text-style-buttons,.cms-text-align-buttons{display:grid !important;grid-template-columns:1fr !important;gap:4px !important;}',
      '.cms-text-style-panel button{height:28px !important;width:100% !important;border:1px solid #c7dce8 !important;border-radius:5px !important;background:#fff !important;color:#496577 !important;font-size:16px !important;line-height:1 !important;cursor:pointer !important;}',
      '.cms-text-style-panel button.is-active{border-color:#0f7040 !important;background:#0f7040 !important;color:#fff !important;}',
      '.cms-align-icon{display:flex !important;flex-direction:column !important;gap:3px !important;width:18px !important;height:14px !important;margin:0 auto !important;}',
      '.cms-align-icon i{display:block !important;height:2px !important;border-radius:2px !important;background:currentColor !important;}',
      '.cms-align-icon-left{align-items:flex-start !important;}',
      '.cms-align-icon-left i:nth-child(1){width:18px !important;}.cms-align-icon-left i:nth-child(2){width:12px !important;}.cms-align-icon-left i:nth-child(3){width:15px !important;}',
      '.cms-align-icon-center{align-items:center !important;}',
      '.cms-align-icon-center i:nth-child(1){width:14px !important;}.cms-align-icon-center i:nth-child(2){width:18px !important;}.cms-align-icon-center i:nth-child(3){width:14px !important;}',
      '.cms-align-icon-right{align-items:flex-end !important;}',
      '.cms-align-icon-right i:nth-child(1){width:15px !important;}.cms-align-icon-right i:nth-child(2){width:12px !important;}.cms-align-icon-right i:nth-child(3){width:18px !important;}',
      '.cms-text-style-hint{display:none !important;}',
      '@media(max-width:700px){.cms-text-style-panel{left:0 !important;top:64px !important;width:54px !important;padding:4px !important;}}',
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
    activeTextItem = null;
    if (textStylePanelEl && textStylePanelEl.parentNode) textStylePanelEl.parentNode.removeChild(textStylePanelEl);
    textStylePanelEl = null;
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
    if (!el || el.getAttribute('data-cms-id') || el.closest('.cms-text-style-panel')) return;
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
    var item = { el: el, row: row, origValue: getEditableValue(el), isImg: false, events: events };
    annotated.push(item);
    if (!locked && row.textStyle) {
      applyTextStyle(item, readTextStyle(item));
    }
    if (!locked) {
      el.addEventListener('focus', function () { selectTextItem(item); }, { signal: events.signal });
      el.addEventListener('mousedown', function () { selectTextItem(item); }, { signal: events.signal });
    }

    // On input: capture value in DB format
    el.addEventListener('input', function () {
      var currentVal = getEditableValue(el);
      el.classList.add('cms-dirty');
      pendingChanges[row.id] = Object.assign(pendingChanges[row.id] || { id: row.id }, { value: currentVal });
      updateToolbar();
      window.parent.postMessage({
        type: 'gedeco-cms-dirty',
        count: Object.keys(pendingChanges).length,
      }, '*');
    }, { signal: events.signal });
    el.addEventListener('mouseup', function () { rememberTextSelection(item); }, { signal: events.signal });
    el.addEventListener('keyup', function () { rememberTextSelection(item); }, { signal: events.signal });
    document.addEventListener('selectionchange', function () { if (activeTextItem === item) rememberTextSelection(item); }, { signal: events.signal });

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
          } else if (row.contentType !== 'IMAGE') {
            var originalText = exact.textContent || '';
            setEditableValue(exact, exact.hasAttribute('data-cms-auto-text')
              ? (originalText.match(/^\s*/)[0] || '') + row.value + (originalText.match(/\s*$/)[0] || '')
              : row.value);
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

  function reapplyRichValues(rows) {
    (rows || []).forEach(function (row) {
      if (row.contentType === 'IMAGE' || pendingChanges[row.id] || !row.value) return;
      var target = row.autoSelector ? resolveAutoTarget(row.autoSelector) : null;
      if (!target && !row.autoSelector) {
        var key = row.sectionKey + '.' + row.fieldKey;
        target = Array.from(document.querySelectorAll('[data-cms-key]')).find(function (el) {
          return el.getAttribute('data-cms-key') === key;
        }) || null;
      }
      if (target && !isDynamicRegion(target)) setEditableValue(target, row.value);
    });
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
          reapplyRichValues(freshRows);
          createToolbar();
          observeDiscovery();
          // React can finish hydrating/re-rendering the preview after the
          // overlay's first pass. That render uses the plain SSR fallback and
          // can overwrite inline spans from row.value. Re-apply once after
          // hydration, but never interrupt an active human edit.
          window.setTimeout(function () {
            var focusedEditor = document.querySelector('[contenteditable]:focus');
            if (!Object.keys(pendingChanges).length && !focusedEditor) {
              annotate(discoveryRows, false);
              reapplyRichValues(discoveryRows);
            }
          }, 900);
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
