/*
 * textures.js —— 用 Canvas 2D 程序化生成位图纹理与立方体环境贴图。
 * 好处：不依赖外部图片文件，file:// 直接打开也不会触发跨域纹理限制，
 * 但走的仍是标准的 gl.texImage2D(… , canvas) 位图上传路径。
 */
(function (global) {
  'use strict';

  const Tex = {};
  const SIZE = 512;

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h || w;
    return c;
  }

  // 叠加细颗粒噪声，去掉塑料感
  function addNoise(ctx, w, h, amount) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * amount;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
  }

  /* ---------------- 地面：石砖 ---------------- */

  Tex.makeFloorTexture = function (size) {
    size = size || SIZE;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    // 砖缝底色
    ctx.fillStyle = '#332f29';
    ctx.fillRect(0, 0, size, size);

    const tiles = 4;
    const t = size / tiles;

    for (let i = 0; i < tiles; i++) {
      for (let j = 0; j < tiles; j++) {
        const base = 168 + Math.random() * 40;
        ctx.fillStyle = `rgb(${base | 0}, ${(base * 0.97) | 0}, ${(base * 0.9) | 0})`;
        ctx.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);

        // 每块砖内部加一点明暗渐变，模拟磨光石材
        const g = ctx.createLinearGradient(i * t, j * t, i * t + t, j * t + t);
        g.addColorStop(0, 'rgba(255,255,255,0.10)');
        g.addColorStop(0.55, 'rgba(255,255,255,0.00)');
        g.addColorStop(1, 'rgba(0,0,0,0.10)');
        ctx.fillStyle = g;
        ctx.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
      }
    }

    // 随机裂纹
    ctx.strokeStyle = 'rgba(60,56,50,0.35)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 14; k++) {
      let x = Math.random() * size;
      let y = Math.random() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (Math.random() - 0.5) * 46;
        y += (Math.random() - 0.5) * 46;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    addNoise(ctx, size, size, 26);
    return c;
  };

  /* ---------------- 墙面：红砖 ---------------- */

  Tex.makeBrickTexture = function (size) {
    size = size || SIZE;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#cfc6b6'; // 灰浆
    ctx.fillRect(0, 0, size, size);

    const rows = 8;
    const bh = size / rows;
    const bw = size / 4;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw / 2);
      for (let x = -bw; x < size + bw; x += bw) {
        const shade = 120 + Math.random() * 40;
        ctx.fillStyle = `rgb(${(shade * 1.05) | 0}, ${(shade * 0.62) | 0}, ${(shade * 0.5) | 0})`;
        ctx.fillRect(x + offset + 2, r * bh + 2, bw - 4, bh - 4);

        // 砖面高光/阴影
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.fillRect(x + offset + 2, r * bh + 2, bw - 4, 2);
        ctx.fillStyle = 'rgba(0,0,0,0.10)';
        ctx.fillRect(x + offset + 2, r * bh + bh - 4, bw - 4, 2);
      }
    }

    addNoise(ctx, size, size, 30);
    return c;
  };

  /* ---------------- 木箱：木板 ---------------- */

  Tex.makeWoodTexture = function (size) {
    size = size || SIZE;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    const planks = 5;
    const ph = size / planks;

    for (let p = 0; p < planks; p++) {
      const base = 132 + Math.random() * 34;
      ctx.fillStyle = `rgb(${(base * 0.95) | 0}, ${(base * 0.68) | 0}, ${(base * 0.42) | 0})`;
      ctx.fillRect(0, p * ph, size, ph);

      // 木纹
      const lines = 16;
      for (let i = 0; i < lines; i++) {
        const y = p * ph + (i / lines) * ph + Math.random() * 2;
        const amp = 1.5 + Math.random() * 3;
        const alpha = 0.05 + Math.random() * 0.12;
        ctx.strokeStyle = `rgba(70, 42, 20, ${alpha})`;
        ctx.lineWidth = 0.8 + Math.random() * 1.2;
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const yy = y + Math.sin(x * 0.02 + p * 2.1 + i) * amp;
          if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }

      // 板缝
      ctx.fillStyle = 'rgba(38, 24, 12, 0.75)';
      ctx.fillRect(0, p * ph + ph - 2, size, 2);

      // 铁钉
      ctx.fillStyle = 'rgba(70, 70, 76, 0.85)';
      for (let k = 0; k < 4; k++) {
        const nx = 26 + k * (size - 52) / 3;
        ctx.beginPath();
        ctx.arc(nx, p * ph + 10, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(nx, p * ph + ph - 12, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    addNoise(ctx, size, size, 18);
    return c;
  };

  /* ---------------- 立方体环境贴图：天空 / 地面 ---------------- */

  function sideFace(size) {
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0.00, '#a8cbe6');   // 与 +Y 面边缘同色，消除接缝
    g.addColorStop(0.34, '#c6dcf0');
    g.addColorStop(0.49, '#e6f1f8');
    g.addColorStop(0.52, '#d8c8a8');
    g.addColorStop(0.70, '#8a7659');
    g.addColorStop(1.00, '#40372c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // 云带
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) {
      const y = size * (0.10 + Math.random() * 0.30);
      const w = size * (0.18 + Math.random() * 0.34);
      const x = Math.random() * (size - w);
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y, w / 2, size * 0.02, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return c;
  }

  function topFace(size) {
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    // 天顶（中心）稍深，向四周（地平线）平滑过渡到与侧面同色
    const g = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.02, size * 0.5, size * 0.5, size * 0.72);
    g.addColorStop(0.00, '#739ec4');
    g.addColorStop(0.60, '#93bcd8');
    g.addColorStop(1.00, '#a8cbe6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return c;
  }

  function bottomFace(size) {
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, '#4a4034');
    g.addColorStop(1, '#2c2620');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    addNoise(ctx, size, size, 20);
    return c;
  }

  // 返回顺序 = [+X, -X, +Y, -Y, +Z, -Z]
  Tex.makeSkyFaces = function (size) {
    size = size || 256;
    return [
      sideFace(size),
      sideFace(size),
      topFace(size),
      bottomFace(size),
      sideFace(size),
      sideFace(size)
    ];
  };

  global.Tex = Tex;
})(window);