// Decoracion de Navidad: nieve muy tenue, luces bajo la barra superior y gorro en el logo.
// Sale hasta el final de la temporada; se quita en Ajustes > General (config.xmas).
const Xmas = {
  END: new Date(2027, 2, 1),   // hasta el 28 de febrero de 2027 incluido
  FLAKES: 60,
  FRAME: 1000 / 30,

  inSeason() { return new Date() < this.END; },

  set(pref) {
    this.pref = pref;
    const on = pref !== false && this.inSeason();
    document.documentElement.classList.toggle('xmas', on);
    if (on && !this.canvas) this.build();
    this.run();
  },

  build() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'xmas-snow';
    this.canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(this.canvas);
    // Una bombilla cada 46 px, colgadas del borde de la barra
    const lights = document.createElement('div');
    lights.className = 'xmas-lights';
    lights.setAttribute('aria-hidden', 'true');
    lights.innerHTML = '<i></i>'.repeat(60);
    $('#topbar').append(lights);
    const hat = document.createElement('span');
    hat.className = 'xmas-hat';
    hat.setAttribute('aria-hidden', 'true');
    hat.innerHTML = `<svg viewBox="0 0 24 18"><path class="hat-red" d="M3 14C4 6 9 2 15 3c3 .5 5 3 6 7l-3-1c.5 2 .5 3.5 .5 5z"/><rect class="hat-white" x="1" y="12.5" width="20" height="4.5" rx="2.25"/><circle class="hat-white" cx="21" cy="10.5" r="2.5"/></svg>`;
    $('.brand').append(hat);

    this.still = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.still.addEventListener('change', () => this.run());
    window.addEventListener('resize', () => { this.size(); this.draw(); });
    // Solo se anima con la ventana delante: jugando no gasta nada
    for (const ev of ['focus', 'blur']) window.addEventListener(ev, () => this.run());
    document.addEventListener('visibilitychange', () => this.set(this.pref));
    this.flakes = Array.from({ length: this.FLAKES }, () => ({
      x: Math.random(), y: Math.random(), r: .8 + Math.random() * 1.8, v: 12 + Math.random() * 22,
      sway: 6 + Math.random() * 12, t: Math.random() * 6.28, a: .25 + Math.random() * .45,
    }));
    this.size();
  },

  size() {
    this.canvas.width = innerWidth;
    this.canvas.height = innerHeight;
  },

  run() {
    if (!this.canvas) return;
    cancelAnimationFrame(this.raf);
    const on = document.documentElement.classList.contains('xmas');
    const moving = on && !document.hidden && document.hasFocus() && !this.still.matches;
    document.documentElement.classList.toggle('xmas-still', !moving);
    if (on) this.draw();
    if (!moving) return;
    this.last = performance.now();
    const loop = now => {
      this.raf = requestAnimationFrame(loop);
      if (now - this.last < this.FRAME - 2) return;
      const dt = Math.min(.1, Math.max(0, now - this.last) / 1000);
      this.last = now;
      const h = this.canvas.height || 1;
      for (const f of this.flakes) {
        f.t += dt * .8;
        f.y += f.v * dt / h;
        if (f.y > 1.01) { f.y = -.01; f.x = Math.random(); }
      }
      this.draw();
    };
    this.raf = requestAnimationFrame(loop);
  },

  draw() {
    const { width: w, height: h } = this.canvas;
    const g = this.canvas.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.fillStyle = getComputedStyle(this.canvas).color;
    for (const f of this.flakes) {
      g.globalAlpha = f.a;
      g.beginPath();
      g.arc(f.x * w + Math.sin(f.t) * f.sway, f.y * h, f.r, 0, 6.283);
      g.fill();
    }
  },
};
