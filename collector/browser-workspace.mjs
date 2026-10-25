import { randomUUID } from 'node:crypto';

// The workspace displays the collector's real public Maps page, not a second
// Maps session. Only this dedicated profile's Maps/consent pages are exposed.
export function mapsPageKind(address) {
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:') return 'unavailable';
    if (url.hostname === 'consent.google.com') return 'consent';
    if (url.hostname !== 'www.google.com') return 'unavailable';
    if (url.pathname.startsWith('/sorry/')) return 'verification';
    if (url.pathname === '/maps' || url.pathname.startsWith('/maps/')) return 'maps';
  } catch { /* No public Maps page yet. */ }
  return 'unavailable';
}

export function createBrowserWorkspace({ getPage, isCollecting = () => false }) {
  const identities = new WeakMap();
  let inputBusy = false, frameBusy = false;
  const target = () => {
    const page = getPage();
    if (!page || page.isClosed()) return null;
    const url = page.url(), kind = mapsPageKind(url);
    if (kind === 'unavailable') return null;
    let identity = identities.get(page);
    if (!identity || identity.url !== url) { identity = { url, id: randomUUID() }; identities.set(page, identity); }
    return { page, url, kind, id: identity.id };
  };
  const consentVisible = async page => Boolean(await page.locator('form[action*="consent"], form[action*="/save"]').count());
  async function describe(view) {
    const kind = view.kind === 'maps' && await consentVisible(view.page) ? 'consent' : view.kind;
    return { kind, controllable: !isCollecting() || kind === 'consent' || kind === 'verification' };
  }
  return {
    async frame() {
      const view = target();
      if (!view) return { ready: false, detail: 'Start a Maps search to open the research browser here.' };
      if (frameBusy) return { ready: false, detail: 'Updating the Maps view.' };
      frameBusy = true;
      try {
        const { kind, controllable } = await describe(view);
        const image = await view.page.screenshot({ type: 'jpeg', quality: 65, timeout: 4000, animations: 'disabled' });
        // Never pair pixels from one navigation with input for another page.
        if (view.page.isClosed() || view.page.url() !== view.url) return { ready: false, detail: 'Maps is navigating. Updating the view.' };
        const size = view.page.viewportSize() || { width: 1280, height: 900 };
        return { ready: true, frameId: view.id, kind, controllable, url: view.url, width: size.width, height: size.height, image: 'data:image/jpeg;base64,' + image.toString('base64'), observedAt: new Date().toISOString() };
      } finally { frameBusy = false; }
    },
    async input(input) {
      if (inputBusy) throw Error('A Maps interaction is still finishing. Try again.');
      const view = target();
      if (!view || input.frameId !== view.id) throw Error('The Maps page changed. Wait for the updated view before clicking again.');
      const { controllable } = await describe(view);
      if (!controllable) throw Error('Growth OS is reading listings. Stop the search before editing Maps.');
      if (view.page.isClosed() || view.page.url() !== view.url) throw Error('The Maps page changed. Wait for the updated view before clicking again.');
      inputBusy = true;
      try {
        const size = view.page.viewportSize() || { width: 1280, height: 900 };
        if (input.action === 'click') {
          if (![input.x, input.y].every(Number.isFinite) || input.x < 0 || input.y < 0 || input.x >= size.width || input.y >= size.height) throw Error('Choose a point inside the current Maps view.');
          await view.page.mouse.click(input.x, input.y);
        } else if (input.action === 'scroll') {
          if (![input.x, input.y, input.deltaY].every(Number.isFinite) || input.x < 0 || input.y < 0 || input.x >= size.width || input.y >= size.height || Math.abs(input.deltaY) > 1800) throw Error('Invalid Maps scroll.');
          await view.page.mouse.move(input.x, input.y);
          await view.page.mouse.wheel(0, input.deltaY);
        } else if (input.action === 'key') {
          if (!['Tab', 'Shift+Tab', 'Enter', 'Space', 'Escape', 'Backspace', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'ControlOrMeta+A'].includes(input.key)) throw Error('Unsupported Maps key.');
          await view.page.keyboard.press(input.key);
        } else if (input.action === 'text') {
          if (typeof input.text !== 'string' || !input.text.trim() || input.text.length > 500) throw Error('Enter up to 500 characters for the focused Maps field.');
          await view.page.keyboard.insertText(input.text);
        } else throw Error('Unknown Maps interaction.');
        return { ok: true };
      } finally { inputBusy = false; }
    },
  };
}
