// The cleakerMark on a cleaked site: a small mark that says "this site is cleaked", in a closed shadow root. It carries
// no identity: no name, no key, no QR. Registered only for origins the person cleaked (never a static content script).
//
// It also relays cleaker-ext/1 messages from the page to the extension (for sites outside externally_connectable).
// The extension reads the origin from the browser (sender.origin), never from what is relayed.
(() => {
  const PROTOCOL = 'cleaker-ext/1';
  const w = window as unknown as { __cleakerMark?: boolean };
  if (w.__cleakerMark) return;
  w.__cleakerMark = true;

  const host = document.createElement('cleaker-mark');
  host.setAttribute('aria-label', 'cleaked');
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = ':host{all:initial;position:fixed;right:14px;bottom:14px;z-index:2147483647}' +
    '.m{width:28px;height:28px;border-radius:8px;background:#0b0b0c;color:#f5f5f5;display:flex;align-items:center;' +
    'justify-content:center;font:600 15px/1 ui-sans-serif,system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.35);opacity:.85;user-select:none}';
  const mark = document.createElement('div');
  mark.className = 'm';
  mark.title = 'cleaked';
  mark.textContent = '\u2299'; // ⊙
  root.append(style, mark);
  (document.body || document.documentElement).appendChild(host);

  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window || !e.data || e.data.protocol !== PROTOCOL || e.data.direction !== 'to-extension') return;
    const id = typeof e.data.id === 'string' ? e.data.id.slice(0, 64) : '';
    chrome.runtime.sendMessage({ bridge: PROTOCOL, message: e.data.message }, (response: unknown) => {
      void chrome.runtime.lastError;
      if (response === undefined) return;
      window.postMessage({ protocol: PROTOCOL, direction: 'from-extension', id, response }, window.location.origin);
    });
  });
})();
