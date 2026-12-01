const prefix = '@cms-origin:';
const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();

function sourceOf(element) {
  if (element.tagName === 'IMG') return element.getAttribute('src') || '';
  return normalize(Array.from(element.childNodes).map(node =>
    node.nodeType === 3 || node.nodeType === 1 && node.hasAttribute('data-cms-auto-text') ? node.textContent : ''
  ).join(' '));
}

function candidates(document, descriptor) {
  const root = descriptor.scope ? document.querySelector(descriptor.scope) : document.body;
  if (!root) return [];
  return Array.from(root.querySelectorAll(descriptor.tag)).filter(element =>
    sourceOf(element) === descriptor.source &&
    descriptor.classes.every(name => element.classList.contains(name)) &&
    (!descriptor.href || element.getAttribute('href') === descriptor.href)
  );
}

// Original source content identifies a field independently of unrelated siblings.
// Explicit unique IDs remain ordinary CSS selectors for backwards compatibility.
export function createContentSelector(document, element) {
  const shell = element.closest('header,footer');
  const sharedShell = shell && !shell.closest('main,article,[data-cms-dynamic]');
  if (element.id) {
    const selector = '[id=' + JSON.stringify(element.id) + ']';
    if (document.querySelectorAll(selector).length === 1) return selector;
  }
  let scope = sharedShell ? shell.tagName.toLowerCase() : '';
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (sharedShell) break;
    if (!parent.id) continue;
    const selector = '[id=' + JSON.stringify(parent.id) + ']';
    if (document.querySelectorAll(selector).length === 1) { scope = selector; break; }
  }
  const descriptor = {
    scope,
    tag: element.tagName.toLowerCase(),
    classes: Array.from(element.classList).filter(name => !name.startsWith('cms-') && !['active', 'is-active', 'is-hovered', 'is-paused'].includes(name)).sort(),
    source: sourceOf(element),
    href: element.getAttribute('href') || '',
    occurrence: 0,
  };
  descriptor.occurrence = Math.max(0, candidates(document, descriptor).indexOf(element));
  return prefix + encodeURIComponent(JSON.stringify(descriptor));
}

export function resolveContentSelector(document, selector, cache) {
  const existing = cache?.get(selector);
  if (existing?.isConnected) return existing;
  let element = null;
  try {
    if (selector.startsWith(prefix)) {
      const descriptor = JSON.parse(decodeURIComponent(selector.slice(prefix.length)));
      if (!/^[a-z][a-z0-9-]*$/.test(descriptor.tag) || !Array.isArray(descriptor.classes) || !Number.isInteger(descriptor.occurrence) || descriptor.occurrence < 0) return null;
      element = candidates(document, descriptor)[descriptor.occurrence] || null;
    } else element = document.querySelector(selector);
  } catch { return null; }
  if (element) cache?.set(selector, element);
  else cache?.delete(selector);
  return element;
}
