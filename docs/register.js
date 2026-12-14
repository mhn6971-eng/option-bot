if ('serviceWorker' in navigator && window.isSecureContext) {
  const url = new URL('./sw.js', document.currentScript.src);
  let waitingWorker = null;
  let reloading = false;

  const notifyReady = worker => {
    if (!worker || !navigator.serviceWorker.controller) return;
    waitingWorker = worker;
    window.__optionBotUpdateReady = true;
    window.dispatchEvent(new CustomEvent('option-bot:update-ready', { detail: { source: 'sw' } }));
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) location.reload();
  });

  window.__optionBotSw = {
    async check() {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update();
        if (reg && reg.waiting) {
          notifyReady(reg.waiting);
          return true;
        }
      } catch {
        // ignore offline check failures
      }
      return false;
    },
    async apply() {
      reloading = true;
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const target = waitingWorker || (reg && reg.waiting);
        if (target) {
          target.postMessage('ACTIVATE_CONFIRMED');
          return;
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter(k => k.startsWith('option-bot-static-')).map(k => caches.delete(k)));
        }
      } catch {
        // fallback reload
      }
      location.reload();
    },
  };

  navigator.serviceWorker
    .register(url, { scope: new URL('.', url).pathname, updateViaCache: 'none' })
    .then(reg => {
      if (reg.waiting) notifyReady(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'installed') notifyReady(installing);
        });
      });
      const poll = () => {
        if (!document.hidden) void reg.update().catch(() => {});
      };
      window.setInterval(poll, 60000);
      window.addEventListener('online', poll);
      window.addEventListener('focus', poll);
      window.addEventListener('pageshow', poll);
      document.addEventListener('visibilitychange', poll);
    })
    .catch(() => {});
}
