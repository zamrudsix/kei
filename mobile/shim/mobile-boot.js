// Dijalankan SETELAH renderer.js: tampilan HP langsung ke Video Grid + layar tetap menyala selama render.
(function () {
  document.documentElement.classList.add('mobile');
  const pr = window.PonoRender;
  if (pr && pr.run) {
    const run = pr.run;
    pr.run = async function () {
      let lock = null;
      try { lock = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch { /* tidak didukung */ }
      try { return await run.apply(this, arguments); } finally { try { lock && lock.release(); } catch { /* sudah dilepas */ } }
    };
  }
  const go = () => { const b = document.getElementById('navVideo'); if (b) b.click(); };
  go();
})();
