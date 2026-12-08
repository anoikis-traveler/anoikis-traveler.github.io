/* Home background using the same New Eden positions and gates as the live map. */
(() => {
  const canvas = document.getElementById('sky');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const portrait = document.querySelector('.face video');
  const data = window.ANOIKIS_GALAXY;
  const nodes = [];
  const gates = [];
  if (data) {
    // Wormhole-space clusters are laid out separately from the known-space galaxy.
    const indices = new Int32Array(data.id.length).fill(-1);
    for (let i = 0; i < data.id.length; i++) {
      if (data.regions[data.r[i]][3]) continue;
      indices[i] = nodes.length;
      nodes.push({x:data.x[i], z:data.y[i], y:data.h[i], warm:data.sec[i] >= 0.1});
    }
    for (let i = 0; i < data.g.length; i += 2) {
      const a = indices[data.g[i]], b = indices[data.g[i + 1]];
      if (a >= 0 && b >= 0) gates.push([a,b]);
    }
  }

  let maxRadius = 1;
  for (const point of nodes) maxRadius = Math.max(maxRadius, Math.hypot(point.x, point.z));
  const xy = new Float32Array(nodes.length * 2);
  const sizes = new Float32Array(nodes.length);
  const stars = Array.from({length:145}, (_, i) => ({
    x:(i * .61803398875) % 1, y:(i * .75487766625) % 1,
    size:i % 15 === 0 ? 1.65 : .85
  }));
  const pitch = .88;
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  const distance = maxRadius * 3.6;
  let width = 0, height = 0, angle = -.7, last = 0, request = 0;

  function draw() {
    ctx.clearRect(0,0,width,height);
    ctx.fillStyle = 'rgba(177,208,255,.29)';
    for (const star of stars) ctx.fillRect(star.x * width, star.y * height, star.size, star.size);
    const narrow = width < 820;
    const cx = width * (narrow ? .54 : .65);
    const cy = height * (narrow ? .40 : .48);
    const scale = Math.min(width * (narrow ? .63 : .58), height * .71) / maxRadius;
    const cos = Math.cos(angle), sin = Math.sin(angle);

    for (let i = 0; i < nodes.length; i++) {
      const {x,y,z} = nodes[i];
      const side = x * cos - z * sin;
      const back = x * sin + z * cos;
      const perspective = distance / (distance + back * cosPitch - y * sinPitch);
      xy[2*i] = cx + side * scale * perspective;
      xy[2*i+1] = cy + (back * sinPitch + y * cosPitch) * scale * perspective;
      sizes[i] = perspective;
    }

    ctx.strokeStyle = 'rgba(91,162,234,.18)';
    ctx.lineWidth = .65;
    ctx.beginPath();
    for (const [a,b] of gates) {
      ctx.moveTo(xy[2*a],xy[2*a+1]);
      ctx.lineTo(xy[2*b],xy[2*b+1]);
    }
    ctx.stroke();

    for (const warm of [false,true]) {
      ctx.fillStyle = warm ? 'rgba(255,199,127,.77)' : 'rgba(158,211,255,.72)';
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].warm !== warm) continue;
        const size = sizes[i] * (warm ? 1.65 : 1.25);
        ctx.fillRect(xy[2*i],xy[2*i+1],size,size);
      }
    }
  }

  function tick(now) {
    request = 0;
    if (!last || now - last >= 32) {
      if (last) angle += Math.min(now - last, 80) * .000022;
      last = now;
      draw();
    }
    if (!motion.matches && !document.hidden) request = requestAnimationFrame(tick);
  }

  function setMotion() {
    if (request) cancelAnimationFrame(request);
    request = 0;
    last = 0;
    if (!motion.matches && !document.hidden) {
      if (nodes.length) request = requestAnimationFrame(tick);
      portrait?.play()?.catch(() => {});
    } else {
      portrait?.pause();
      draw();
    }
  }

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    draw();
  }

  window.addEventListener('resize', resize, {passive:true});
  document.addEventListener('visibilitychange', setMotion);
  motion.addEventListener('change', setMotion);
  resize();
  setMotion();
})();
