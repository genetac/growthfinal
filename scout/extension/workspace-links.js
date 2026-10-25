// Shared web/Scout link policy. Navigation and downloads preserve the workspace.
if (typeof document !== 'undefined') {
  const prepare = anchor => {
    const href = anchor.getAttribute('href'); if (!href || href.startsWith('#')) return;
    let url; try { url = new URL(href, location.href); } catch { return; }
    const external = /^https?:$/.test(url.protocol) && url.origin !== location.origin;
    const deliverable = anchor.hasAttribute('download') || /\.(?:zip|pdf|csv|json|html)(?:$|[?#])/i.test(href) || /\/downloads?\/|\/report(?:\/|\?|$)|\/install(?:\/|\?|$)/i.test(href) || /\b(?:download|install|report)\b/i.test(anchor.textContent || '');
    if (external || deliverable) { anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; }
  };
  const scan = node => { if (node.nodeType !== 1) return; if (node.matches('a[href]')) prepare(node); node.querySelectorAll('a[href]').forEach(prepare); };
  document.querySelectorAll('a[href]').forEach(prepare);
  new MutationObserver(records => records.forEach(record => {
    if (record.type === 'attributes') prepare(record.target);
    else record.addedNodes.forEach(scan);
  })).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  document.addEventListener('click', event => { const anchor = event.target?.closest?.('a[href]'); if (anchor) prepare(anchor); }, true);
}
export {};
