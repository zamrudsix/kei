/* Popup promo: tampil 1x di tengah layar setiap aplikasi dibuka.
   Menekan X / Tutup pada popup pembuka akan membuka halaman Shopee.
   File ini berdiri sendiri (tidak bergantung renderer.js) supaya popup selalu muncul. */
(function () {
  var box = document.getElementById('promo');
  if (!box) return;
  var DEMO = 'https://drive.google.com/file/d/1NSRZxJSZieBHgCWI--T_EsExJngRDxti/view?usp=drive_link';
  var firstShow = true;   // popup pembuka -> saat ditutup mengarah ke Shopee
  var open = function () { box.hidden = false; box.style.display = ''; };
  var hide = function () { box.hidden = true; };
  var closeBtn = function () {
    hide();
    if (firstShow) { firstShow = false; if (window.composer) window.composer.openPopup('shopee'); }
  };
  var on = function (id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
  on('promoX', closeBtn); on('promoGo', closeBtn);
  on('promoDemo', function (e) { e.preventDefault(); if (window.composer) window.composer.openExternal(DEMO); });
  box.addEventListener('pointerdown', function (e) { if (e.target === box) { firstShow = false; hide(); } });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) { firstShow = false; hide(); e.stopPropagation(); } }, true);
  var nav = document.getElementById('navPromo');
  if (nav) nav.addEventListener('click', function () { firstShow = false; open(); });   // buka manual dari menu Promo: tanpa redirect
  var img = box.querySelector('img');
  if (img) img.addEventListener('error', function () { img.style.display = 'none'; });
  open();
})();
