/* Portfolio v6: motion and small interactions.
   Everything here is an enhancement: with this file missing the page still reads the same. */
(function (main) {
  'use strict';

  /* All of it measures the page or reads its colours, so none of it may run before the stylesheet is in.
     Every browser holds a plain script at the end of the page back for the stylesheet. Safari does not do
     that for a deferred one: when this file arrived first, the flow field found no colours to draw with
     and covered the top of the page in black. The pages now load this file plain, and this check keeps
     it safe however it is loaded. */
  var d = document, w = window, started = false;
  var sheet = d.querySelector('link[rel="stylesheet"][href*="styles.css"]');
  function start() {
    if (started || !w.getComputedStyle(d.documentElement).getPropertyValue('--paper').trim()) return;
    started = true;
    main();
  }
  if (sheet && !sheet.sheet) sheet.addEventListener('load', start);
  else start();
  w.addEventListener('load', start);
})(function () {
  'use strict';

  var d = document, w = window, root = d.documentElement;
  var reduce = w.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var canHover = w.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var hasIO = 'IntersectionObserver' in w;

  function all(sel, el) { return Array.prototype.slice.call((el || d).querySelectorAll(sel)); }
  function onChange(mq, fn) { if (mq.addEventListener) mq.addEventListener('change', fn); else if (mq.addListener) mq.addListener(fn); }

  /* ---- live demos: the real app loads into its frame only when asked for,
          because each app focuses its first input on load and would scroll the page to it ---- */
  all('.demo-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var frame = btn.parentElement, iframe = d.createElement('iframe');
      iframe.src = btn.dataset.src;
      iframe.title = btn.dataset.title || '在线演示';
      frame.innerHTML = '';
      frame.appendChild(iframe);
      var stage = frame.closest('.stage, .showcase');
      if (stage) stage.classList.add('live');
    });
  });

  /* ---- the flowing field: a small WebGL canvas, drawn at low resolution and stretched.
          Without WebGL the CSS gradient under it stays as it is. ---- */
  var VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var FRAG = [
    'precision highp float;',
    'uniform vec2 uRes;uniform float uTime;uniform vec2 uPtr;',
    'uniform vec3 uLo;uniform vec3 uHi;',
    /* 2D simplex noise: Ian McEwan and Stefan Gustavson, Ashima Arts (MIT licence) */
    'vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}',
    'vec2 mod289(vec2 x){return x-floor(x*(1./289.))*289.;}',
    'vec3 permute(vec3 x){return mod289(((x*34.)+1.)*x);}',
    'float snoise(vec2 v){',
    '  const vec4 C=vec4(.211324865405187,.366025403784439,-.577350269189626,.024390243902439);',
    '  vec2 i=floor(v+dot(v,C.yy));vec2 x0=v-i+dot(i,C.xx);',
    '  vec2 i1=(x0.x>x0.y)?vec2(1.,0.):vec2(0.,1.);',
    '  vec4 x12=x0.xyxy+C.xxzz;x12.xy-=i1;i=mod289(i);',
    '  vec3 p=permute(permute(i.y+vec3(0.,i1.y,1.))+i.x+vec3(0.,i1.x,1.));',
    '  vec3 m=max(.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.);',
    '  m=m*m;m=m*m;',
    '  vec3 x=2.*fract(p*C.www)-1.;vec3 h=abs(x)-.5;vec3 ox=floor(x+.5);vec3 a0=x-ox;',
    '  m*=1.79284291400159-.85373472095314*(a0*a0+h*h);',
    '  vec3 g;g.x=a0.x*x0.x+h.x*x0.y;g.yz=a0.yz*x12.xz+h.yz*x12.yw;',
    '  return 130.*dot(m,g);',
    '}',
    /* one colour only: light and shade moving over cloth. The noise is stretched along a diagonal,
       which turns its blobs into long folds; the crests of the folds catch a little more light. */
    'void main(){',
    '  vec2 uv=gl_FragCoord.xy/uRes;',
    '  vec2 p=vec2(uv.x*uRes.x/uRes.y,uv.y);',
    '  float t=uTime*.045;',
    '  vec2 warp=vec2(snoise(p*.45+vec2(t,t*.6)),snoise(p*.45+vec2(-t*.7,t)+9.1));',
    '  vec2 q=p+warp*.5+(uPtr-.5)*.1;',
    '  vec2 f=vec2(q.x*.55+q.y*.85,q.y*.34-q.x*.12);',
    '  float h=snoise(f*1.1+vec2(t*.55,0.))+.45*snoise(f*2.2+vec2(-t*.45,3.7));',
    '  float shade=smoothstep(-1.1,1.1,h);',
    '  float crest=pow(1.-abs(sin(h*2.4)),6.);',
    '  gl_FragColor=vec4(mix(uLo,uHi,shade*.76+crest*.24),1.);',
    '}'
  ].join('\n');

  function rgb(v) {
    v = (v || '').trim().replace('#', '');
    if (v.length === 3) v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
    var n = parseInt(v, 16);
    return isNaN(n) ? null : [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }

  function aura(el) {
    var canvas = el.querySelector('canvas'), gl = null;
    if (!canvas) { canvas = d.createElement('canvas'); el.appendChild(canvas); }
    /* alpha stays on, so a buffer that has not been drawn to is see-through and not black */
    try { gl = canvas.getContext('webgl', { antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }); } catch (e) {}
    if (!gl) return;
    /* the noise needs full float precision; a device without it keeps the gradient */
    var precise = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!precise || !precise.precision) return;

    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    }
    var vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var U = {};
    ['uRes', 'uTime', 'uPtr', 'uLo', 'uHi'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });

    var time = 20 + Math.random() * 40, last = 0, raf = 0, seen = true, dead = false;
    var ptr = [.5, .5], aim = [.5, .5], lo = null, hi = null;

    /* both colours or neither: with one missing the shader would mix towards black */
    function palette() {
      var cs = w.getComputedStyle(el), a = rgb(cs.getPropertyValue('--satin-lo')), b = rgb(cs.getPropertyValue('--satin-hi'));
      if (!a || !b) return false;
      lo = a; hi = b;
      gl.uniform3f(U.uLo, a[0], a[1], a[2]);
      gl.uniform3f(U.uHi, b[0], b[1], b[2]);
      return true;
    }
    /* The name and the first lines of the page sit on this field, so it is shown only after a frame
       has come out in the colours it was given. Anything else, whatever the cause, keeps the gradient. */
    function sound() {
      var bw = gl.drawingBufferWidth, px = new Uint8Array(bw * 4), min = [], max = [], i, k;
      for (k = 0; k < 3; k++) { min[k] = Math.min(lo[k], hi[k]) * 255 - 10; max[k] = Math.max(lo[k], hi[k]) * 255 + 10; }
      gl.readPixels(0, gl.drawingBufferHeight >> 1, bw, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // one row across the middle
      for (i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 250) return false;
        for (k = 0; k < 3; k++) if (px[i + k] < min[k] || px[i + k] > max[k]) return false;
      }
      return true;
    }
    function size() {
      var r = el.getBoundingClientRect(), k = Math.min(1, 560 / Math.max(r.width, 1));
      var cw = Math.max(2, Math.round(r.width * k)), ch = Math.max(2, Math.round(r.height * k));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      gl.viewport(0, 0, cw, ch);
      gl.uniform2f(U.uRes, cw, ch);
    }
    function draw() {
      ptr[0] += (aim[0] - ptr[0]) * .035; ptr[1] += (aim[1] - ptr[1]) * .035;
      gl.uniform1f(U.uTime, time);
      gl.uniform2f(U.uPtr, ptr[0], ptr[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function tick(now) {
      raf = 0;
      if (dead || !seen || d.hidden) return;
      time += Math.min(.05, Math.max(0, (now - last) / 1000));
      last = now;
      draw();
      raf = w.requestAnimationFrame(tick);
    }
    function play() {
      if (dead || reduce || raf || !seen || d.hidden) return;
      last = w.performance.now();
      raf = w.requestAnimationFrame(tick);
    }

    if (!palette()) return;
    size(); draw();
    if (!sound()) return;
    el.classList.add('on');
    play();

    /* back in view: carry on, or with motion off put the one still frame back in case the browser dropped it */
    function wake() { play(); if (!raf && !dead && !d.hidden) draw(); }

    if (hasIO) new IntersectionObserver(function (en) { seen = en[en.length - 1].isIntersecting; play(); }).observe(el);
    d.addEventListener('visibilitychange', wake);
    w.addEventListener('pageshow', wake);
    if ('ResizeObserver' in w) new ResizeObserver(function () { if (dead) return; size(); if (!raf) draw(); }).observe(el);
    else w.addEventListener('resize', function () { if (dead) return; size(); if (!raf) draw(); });
    onChange(w.matchMedia('(prefers-color-scheme: dark)'), function () { if (dead) return; palette(); if (!raf) draw(); });
    if (canHover && !reduce) w.addEventListener('pointermove', function (e) {
      aim[0] = e.clientX / w.innerWidth; aim[1] = 1 - e.clientY / w.innerHeight;
    }, { passive: true });
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); dead = true; el.classList.remove('on'); });
  }
  all('.aura').forEach(aura);

  /* ---- nav: a highlight that slides to the link under the pointer, and rests on the section being read ---- */
  var list = d.querySelector('.nav ul'), ringArc = d.querySelector('.nav .ring .p');
  var spies = [], setCurrent = null;
  if (list) (function () {
    var links = all('a', list), ind = d.createElement('li'), current = null, shown = false;
    ind.className = 'ind';
    ind.setAttribute('aria-hidden', 'true');
    list.appendChild(ind);
    function place(a) {
      if (!a) { ind.style.opacity = 0; shown = false; return; }
      if (!shown) ind.style.transition = 'opacity .3s';
      ind.style.width = a.offsetWidth + 'px';
      ind.style.transform = 'translateX(' + a.offsetLeft + 'px)';
      if (!shown) { void ind.offsetWidth; ind.style.transition = ''; }
      ind.style.opacity = 1;
      shown = true;
    }
    links.forEach(function (a) {
      a.addEventListener('pointerenter', function () { place(a); });
      a.addEventListener('focus', function () { place(a); });
      a.addEventListener('blur', function () { place(current); });
      var h = a.getAttribute('href') || '';
      var t = h.charAt(0) === '#' && h.length > 1 ? d.getElementById(h.slice(1)) : null;
      if (t) spies.push({ a: a, t: t });
    });
    list.addEventListener('pointerleave', function () { place(current); });
    setCurrent = function (a) {
      if (a === current) return;
      if (current) current.classList.remove('on');
      current = a;
      if (a) a.classList.add('on');
      if (!list.matches(':hover')) place(a);
    };
    w.addEventListener('resize', function () { if (!list.matches(':hover')) place(current); });
  })();

  /* contents list on a detail page */
  var toc = all('.toc a').map(function (a) {
    var h = a.getAttribute('href') || '';
    return { a: a, t: h.charAt(0) === '#' ? d.getElementById(h.slice(1)) : null };
  }).filter(function (x) { return x.t; });
  var tocOn = null;

  var queued = false;
  function update() {
    queued = false;
    var max = root.scrollHeight - w.innerHeight;
    if (ringArc) ringArc.style.strokeDashoffset = max > 0 ? (100 - Math.min(1, Math.max(0, w.scrollY / max)) * 100).toFixed(2) : 100;
    var line = w.innerHeight * .36, hit = null, i;
    if (setCurrent) {
      for (i = 0; i < spies.length; i++) if (spies[i].t.getBoundingClientRect().top <= line) hit = spies[i].a;
      setCurrent(hit);
    }
    if (toc.length) {
      hit = null;
      for (i = 0; i < toc.length; i++) if (toc[i].t.getBoundingClientRect().top <= line) hit = toc[i].a;
      if (hit !== tocOn) {
        if (tocOn) tocOn.classList.remove('on');
        if (hit) hit.classList.add('on');
        tocOn = hit;
      }
    }
  }
  function queue() { if (!queued) { queued = true; w.requestAnimationFrame(update); } }
  w.addEventListener('scroll', queue, { passive: true });
  w.addEventListener('resize', queue);
  update();

  /* ---- content rises into place as it is scrolled to.
          Only what starts below the first screen is ever hidden, so nothing flashes on load. ---- */
  var RISE = '.sec-title, .sec-sub, .feature > header, .feature > .one-liner, .feature > .pos, .feature > .stage, ' +
    '.feature > .showcase, .feature > .try-note, .feature > .metrics, .feature > .flow, .feature .rows .cell, .feature > .links, ' +
    '.card.research, .skill, .ways .cell, footer, .detail > .stage, .detail > .showcase, .detail .shots figure';
  var waiting = [], riseIO = null;
  function settle(el) {
    var i = waiting.indexOf(el);
    if (i >= 0) waiting.splice(i, 1);
    el.classList.remove('rv', 'in');
    el.style.removeProperty('--i');
  }
  if (!reduce && hasIO) (function () {
    var fold = w.innerHeight * .94;
    riseIO = new IntersectionObserver(function (entries) {
      var n = 0;
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target, i = n++;
        riseIO.unobserve(el);
        el.style.setProperty('--i', i);
        el.classList.add('in');
        w.setTimeout(function () { settle(el); }, 1100 + i * 65);
      });
    }, { rootMargin: '0px 0px -7% 0px', threshold: .05 });
    all(RISE).forEach(function (el) {
      if (el.getBoundingClientRect().top > fold) { el.classList.add('rv'); waiting.push(el); riseIO.observe(el); }
    });
  })();

  /* ---- figures roll into place the first time they are seen; the plain text comes back when they land ---- */
  var rolling = [];
  function land(job) {
    var i = rolling.indexOf(job);
    if (i < 0) return;
    rolling.splice(i, 1);
    w.clearTimeout(job.timer);
    job.el.innerHTML = job.html;
    job.el.removeAttribute('aria-label');
  }
  function roll(el) {
    var texts = [], walker = d.createTreeWalker(el, w.NodeFilter.SHOW_TEXT, null), node, strips = [], k = 0;
    while ((node = walker.nextNode())) if (/\d/.test(node.nodeValue)) texts.push(node);
    if (!texts.length) return;
    var job = { el: el, html: el.innerHTML, timer: 0 };
    el.setAttribute('aria-label', el.textContent);
    texts.forEach(function (text) {
      var frag = d.createDocumentFragment();
      text.nodeValue.split(/(\d)/).forEach(function (part) {
        if (!part) return;
        if (!/^\d$/.test(part)) { frag.appendChild(d.createTextNode(part)); return; }
        var col = d.createElement('span'), strip = d.createElement('span'), to = +part, len = 3 + (k % 3), j, c;
        col.className = 'od'; strip.className = 'od-r';
        col.setAttribute('aria-hidden', 'true');
        for (j = len; j >= 0; j--) { c = d.createElement('span'); c.textContent = ((to - j) % 10 + 10) % 10; strip.appendChild(c); }
        strip.style.transitionDelay = (k * 45) + 'ms';
        col.appendChild(strip); frag.appendChild(col);
        strips.push(strip); k++;
      });
      text.parentNode.replaceChild(frag, text);
    });
    void el.offsetWidth;
    strips.forEach(function (s) { s.style.transform = 'translateY(calc(-100% + 1.16em))'; });
    rolling.push(job);
    job.timer = w.setTimeout(function () { land(job); }, 1100 + k * 45);
  }
  if (!reduce && hasIO) (function () {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        w.setTimeout(function () { roll(en.target); }, 220);
      });
    }, { threshold: .6 });
    all('.metric b').forEach(function (b) { io.observe(b); });
  })();
  /* Paper gets the page as it is written: nothing mid-roll, nothing still waiting to rise.
     A waiting element prints in the right place either way, but it is painted on its own layer,
     which moves its text to a different point in the PDF's text order. */
  function forPaper() {
    rolling.slice().forEach(land);
    waiting.slice().forEach(function (el) { if (riseIO) riseIO.unobserve(el); settle(el); });
  }
  w.addEventListener('beforeprint', forPaper);
  onChange(w.matchMedia('print'), function (e) { if (e.matches) forPaper(); });

  /* ---- a light that follows the pointer along the edge of a tile ---- */
  if (canHover) all('.hero .strengths li, .ways .cell, .card.research').forEach(function (el) {
    el.classList.add('lit');
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      el.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  /* ---- screenshots on a detail page open full size ---- */
  var shots = all('.shots img');
  if (shots.length && typeof w.HTMLDialogElement === 'function') (function () {
    var box = d.createElement('dialog'), big = d.createElement('img');
    box.className = 'lightbox';
    box.appendChild(big);
    d.body.appendChild(box);
    box.addEventListener('click', function () { box.close(); });
    shots.forEach(function (img) {
      function open() { big.src = img.currentSrc || img.src; big.alt = img.alt; box.showModal(); }
      img.classList.add('zoom');
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.addEventListener('click', open);
      img.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  })();
});
