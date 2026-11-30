/* Popup promo: tampil 1x di tengah layar setiap aplikasi dibuka.
   File ini berdiri sendiri (tidak bergantung renderer.js) supaya popup selalu muncul. */
(function () {
  var box = document.getElementById('promo');
  if (!box) return;
  var DEMO = 'https://drive.google.com/file/d/1NSRZxJSZieBHgCWI--T_EsExJngRDxti/view?usp=drive_link';
  var open = function () { box.hidden = false; box.style.display = ''; };
  var close = function () { box.hidden = true; };
  var on = function (id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
  on('promoX', close); on('promoGo', close);
  on('promoShopee', function () { if (window.composer) window.composer.openPopup('shopee'); });
  on('promoDemo', function (e) { e.preventDefault(); if (window.composer) window.composer.openExternal(DEMO); });
  box.addEventListener('pointerdown', function (e) { if (e.target === box) close(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) { close(); e.stopPropagation(); } }, true);
  var nav = document.getElementById('navPromo');
  if (nav) nav.addEventListener('click', open);   // buka manual dari menu Promo
  var img = box.querySelector('img');
  if (img) img.addEventListener('error', function () { img.style.display = 'none'; });
  open();   // otomatis sekali saat aplikasi dibuka
})();
