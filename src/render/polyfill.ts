// WebView Android lama: VideoDecoder/AudioDecoder/VideoEncoder/AudioEncoder belum berupa EventTarget
// (tidak punya addEventListener), padahal pustaka video memakainya untuk event 'dequeue'
// -> "this.decoder.addEventListener is not a function". Penambal ini menyediakan addEventListener /
// removeEventListener / dispatchEvent dan memicu 'dequeue' (juga lewat properti ondequeue) dengan memantau antrean.
const g: any = self as any;
for (const name of ['VideoDecoder', 'AudioDecoder', 'VideoEncoder', 'AudioEncoder']) {
  const C = g[name];
  if (!C || !C.prototype || typeof C.prototype.addEventListener === 'function') continue;
  const queueKey = name.endsWith('Decoder') ? 'decodeQueueSize' : 'encodeQueueSize';
  const store = new WeakMap<object, { map: Map<string, Set<any>>; timer: any; last: number; on?: any }>();
  const st = (o: any) => { let s = store.get(o); if (!s) { s = { map: new Map(), timer: null, last: -1 }, store.set(o, s); } return s; };
  const fire = (o: any, type: string) => {
    const s = st(o), ev: any = { type, target: o, currentTarget: o };
    const own = type === 'dequeue' ? s.on : null;
    for (const fn of Array.from(s.map.get(type) || [])) { try { typeof fn === 'function' ? fn.call(o, ev) : fn.handleEvent(ev); } catch (e) { console.warn('[polyfill]', e); } }
    if (typeof own === 'function') { try { own.call(o, ev); } catch (e) { console.warn('[polyfill]', e); } }
  };
  const poll = (o: any) => {
    const s = st(o);
    if (s.timer) return;
    s.last = o[queueKey];
    s.timer = setInterval(() => {
      if (o.state === 'closed') { clearInterval(s.timer); s.timer = null; fire(o, 'dequeue'); return; }
      const q = o[queueKey];
      if (q < s.last) fire(o, 'dequeue');
      s.last = q;
    }, 3);
  };
  // properti ondequeue (dipakai kode render untuk encoder) juga harus hidup di WebView lama
  if (!('ondequeue' in C.prototype)) {
    Object.defineProperty(C.prototype, 'ondequeue', {
      configurable: true,
      get() { return st(this).on || null; },
      set(fn: any) { st(this).on = fn; if (typeof fn === 'function') poll(this); },
    });
  }
  C.prototype.addEventListener = function (type: string, fn: any) {
    if (!fn) return;
    const s = st(this);
    if (!s.map.has(type)) s.map.set(type, new Set());
    s.map.get(type)!.add(fn);
    if (type === 'dequeue') poll(this);
  };
  C.prototype.removeEventListener = function (type: string, fn: any) {
    const s = st(this);
    s.map.get(type)?.delete(fn);
    if (type === 'dequeue' && !(s.map.get('dequeue')?.size) && s.timer) { clearInterval(s.timer); s.timer = null; }
  };
  C.prototype.dispatchEvent = function (ev: any) { fire(this, ev && ev.type); return true; };
}
export {};
