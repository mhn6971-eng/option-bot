if ('serviceWorker' in navigator && window.isSecureContext) {
  const url = new URL('./sw.js', document.currentScript.src);
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) location.reload();
  });
  navigator.serviceWorker
    .register(url, { scope: new URL('.', url).pathname, updateViaCache: 'none' })
    .then(reg => {
      const ask = worker => {
        if (
          worker &&
          navigator.serviceWorker.controller &&
          confirm(
            'نسخهٔ تازهٔ ربات آپشن آماده است. با به‌روزرسانی، اجرای خودکار متوقف می‌شود. اکنون بازخوانی شود؟',
          )
        ) {
          refreshing = true;
          worker.postMessage('ACTIVATE_CONFIRMED');
        }
      };
      if (reg.waiting) ask(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'installed') ask(installing);
        });
      });
    })
    .catch(() => {});
}
