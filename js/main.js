/*
 * main.js —— 启动入口
 * 组装 Renderer / Scene / UI，跑主循环；并支持 ?shot=xxx 参数，
 * 用于生成 README 里的"三分量对比"截图（课堂演示时也可直接切状态）。
 */
(function () {
  'use strict';

  const canvas = document.getElementById('glcanvas');

  let renderer;
  try {
    renderer = new Renderer(canvas);
  } catch (err) {
    document.body.innerHTML =
      '<div style="padding:40px;font:15px/1.8 \'Microsoft YaHei\',sans-serif;color:#f2b8b8">' +
      escapeHtml(err.message) +
      '</div>';
    console.error(err);
    return;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  const scene = Scene.build();
  renderer.initScene(scene);

  const state = Scene.defaultState();

  /* ---------- 截图预设：?shot=ambient|diffuse|specular|all|shadowoff|pick ---------- */

  function applyShotPreset() {
    const shot = new URLSearchParams(window.location.search).get('shot');
    if (!shot) return;

    // 截图模式：隐藏 HUD / 提示条，避免干扰文档配图
    document.body.classList.add('shot-mode');

    const only = (which) => {
      state.toggles.ambient = which === 'ambient';
      state.toggles.diffuse = which === 'diffuse';
      state.toggles.specular = which === 'specular';
    };

    switch (shot) {
      case 'ambient':
        only('ambient');
        break;
      case 'diffuse':
        only('diffuse');
        break;
      case 'specular':
        only('specular');
        break;
      case 'all':
        state.toggles.ambient = true;
        state.toggles.diffuse = true;
        state.toggles.specular = true;
        break;
      case 'shadowoff':
        state.shadow.enabled = false;
        break;
      case 'pick':
        state.selected = 5;
        break;
      default:
        break;
    }
  }

  applyShotPreset();

  /* ---------- 通用 URL 参数，便于截图 / 演示时定位到某个状态 ----------
   * 例：?sun=0.2,0.6,-0.75&phi=0.8&theta=2.2&r=15&sel=4&point=1.2
   */
  function applyUrlTweaks() {
    const q = new URLSearchParams(window.location.search);
    const num = (v) => parseFloat(v);
    const vec = (v) => v.split(',').map(num);

    if (q.has('sun') && q.get('sun').split(',').length === 3) {
      state.lights.sunDir = vec(q.get('sun'));
    }
    if (q.has('dir')) state.lights.dirIntensity = num(q.get('dir'));
    if (q.has('point')) state.lights.pointIntensity = num(q.get('point'));
    if (q.has('phi')) state.camera.phi = num(q.get('phi'));
    if (q.has('theta')) state.camera.theta = num(q.get('theta'));
    if (q.has('r')) state.camera.r = num(q.get('r'));
    if (q.has('sel')) state.selected = parseInt(q.get('sel'), 10) || 0;
    if (q.has('area')) state.shadow.area = num(q.get('area'));
    if (q.has('bias')) state.shadow.bias = num(q.get('bias'));
    if (q.get('shadow') === '0') state.shadow.enabled = false;
    if (q.get('blinn') === '1') state.useBlinn = true;
  }

  applyUrlTweaks();

  const ui = new UI(renderer, scene, state);

  /* ---------- HUD ---------- */

  const hudFps = document.getElementById('hudFps');
  const hudRes = document.getElementById('hudRes');

  let frames = 0;
  let lastFpsTime = performance.now();

  function updateHud(now) {
    frames++;
    if (now - lastFpsTime >= 500) {
      const fps = (frames * 1000) / (now - lastFpsTime);
      frames = 0;
      lastFpsTime = now;
      if (hudFps) hudFps.textContent = fps.toFixed(0) + ' FPS';
      if (hudRes) hudRes.textContent = canvas.width + ' × ' + canvas.height;
    }
  }

  /* ---------- 主循环 ---------- */

  function frame(now) {
    renderer.draw(scene, state);
    updateHud(now);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  // 便于在控制台调试：window.AP3.state.lights.dirIntensity = 2 等
  window.AP3 = { renderer, scene, state, ui };
  void ui;
})();
