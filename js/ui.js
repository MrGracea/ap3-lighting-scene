/*
 * ui.js —— 控制面板与交互
 * 负责：物体下拉框、材质参数（跟随当前选中物体）、三分量开关、
 *      光源 / 阴影参数、相机拖拽与滚轮缩放、点击拾取、键盘快捷键。
 */
(function (global) {
  'use strict';

  function toHex(color) {
    const c = (v) => {
      const n = Math.round(Math.max(0, Math.min(1, v)) * 255);
      return n.toString(16).padStart(2, '0');
    };
    return '#' + c(color[0]) + c(color[1]) + c(color[2]);
  }

  function fromHex(hex) {
    return [
      parseInt(hex.slice(1, 3), 16) / 255,
      parseInt(hex.slice(3, 5), 16) / 255,
      parseInt(hex.slice(5, 7), 16) / 255
    ];
  }

  class UI {
    constructor(renderer, scene, state) {
      this.renderer = renderer;
      this.scene = scene;
      this.state = state;
      this.$ = (id) => document.getElementById(id);

      this.ctl = {};
      this.initObjectSelect();
      this.initMaterialControls();
      this.initToggleControls();
      this.initLightControls();
      this.initShadowControls();
      this.initMiscControls();
      this.initCameraControls();

      this.syncAllFromState();
      this.select(state.selected);
    }

    /* ---------------- 工具 ---------------- */

    selectedObject() {
      for (let i = 0; i < this.scene.objects.length; i++) {
        if (this.scene.objects[i].id === this.state.selected) return this.scene.objects[i];
      }
      return null;
    }

    // 绑定 range + output
    bindRange(id, outId, digits, onChange) {
      const input = this.$(id);
      const out = outId ? this.$(outId) : null;
      const refresh = () => {
        if (out) out.textContent = (digits === 0 ? String(Math.round(+input.value)) : (+input.value).toFixed(digits));
      };
      input.addEventListener('input', () => {
        refresh();
        onChange(parseFloat(input.value));
      });
      this.ctl[id] = input;
      this.ctl[id + 'Refresh'] = refresh;
      return input;
    }

    /* ---------------- 物体下拉框 ---------------- */

    initObjectSelect() {
      const select = this.$('objSelect');
      select.innerHTML = '';

      const none = document.createElement('option');
      none.value = '0';
      none.textContent = '— 未选中 —';
      select.appendChild(none);

      this.scene.objects.forEach((o) => {
        const opt = document.createElement('option');
        opt.value = String(o.id);
        opt.textContent = `${o.id}. ${o.name}`;
        select.appendChild(opt);
      });

      select.addEventListener('change', () => this.select(parseInt(select.value, 10)));
      this.ctl.objSelect = select;
    }

    select(id) {
      this.state.selected = id || 0;
      this.ctl.objSelect.value = String(this.state.selected);

      const obj = this.selectedObject();
      const toast = this.$('toast');
      if (obj) {
        toast.textContent = `已选中：${obj.name}（id = ${obj.id}）`;
        toast.classList.add('active');
      } else {
        toast.textContent = '未选中物体：单击画面中的物体进行拾取';
        toast.classList.remove('active');
      }

      this.refreshMaterialPanel();
    }

    /* ---------------- 材质 ---------------- */

    initMaterialControls() {
      this.ctl.matColor = this.$('matColor');
      this.ctl.matColor.addEventListener('input', () => {
        const obj = this.selectedObject();
        if (obj) obj.material.color = fromHex(this.ctl.matColor.value);
      });

      this.bindRange('matKa', 'matKaOut', 2, (v) => {
        const obj = this.selectedObject();
        if (obj) obj.material.ka = v;
      });

      this.bindRange('matKs', 'matKsOut', 2, (v) => {
        const obj = this.selectedObject();
        if (obj) obj.material.ks = v;
      });

      this.bindRange('matShin', 'matShinOut', 0, (v) => {
        const obj = this.selectedObject();
        if (obj) obj.material.shininess = v;
      });

      this.ctl.matTex = this.$('matTex');
      this.ctl.matTex.addEventListener('change', () => {
        const obj = this.selectedObject();
        if (!obj) return;
        if (this.ctl.matTex.checked) {
          // 恢复该物体原本的贴图（若本来没有贴图，则用石砖）
          obj.material.texture = obj._defaultTexture || 'floor';
        } else {
          obj.material.texture = null;
        }
      });

      this.bindRange('matRefl', 'matReflOut', 2, (v) => {
        const obj = this.selectedObject();
        if (obj) {
          obj.material.reflect = v;
          obj.material.env = v > 0.001;
        }
      });
    }

    refreshMaterialPanel() {
      const obj = this.selectedObject();
      const card = this.ctl.matColor.closest('.card');

      if (!obj) {
        card.classList.add('dimmed');
        return;
      }
      card.classList.remove('dimmed');

      const m = obj.material;
      if (obj._defaultTexture === undefined) obj._defaultTexture = m.texture;

      this.ctl.matColor.value = toHex(m.color);

      this.ctl.matKa.value = String(m.ka);
      this.ctl.matKaRefresh();

      this.ctl.matKs.value = String(m.ks);
      this.ctl.matKsRefresh();

      this.ctl.matShin.value = String(m.shininess);
      this.ctl.matShinRefresh();

      this.ctl.matTex.checked = !!m.texture;

      this.ctl.matRefl.value = String(m.reflect);
      this.ctl.matReflRefresh();
    }

    /* ---------------- 三分量开关 ---------------- */

    initToggleControls() {
      this.ctl.chkAmbient = this.$('chkAmbient');
      this.ctl.chkDiffuse = this.$('chkDiffuse');
      this.ctl.chkSpecular = this.$('chkSpecular');

      this.ctl.chkAmbient.addEventListener('change', () => {
        this.state.toggles.ambient = this.ctl.chkAmbient.checked;
      });
      this.ctl.chkDiffuse.addEventListener('change', () => {
        this.state.toggles.diffuse = this.ctl.chkDiffuse.checked;
      });
      this.ctl.chkSpecular.addEventListener('change', () => {
        this.state.toggles.specular = this.ctl.chkSpecular.checked;
      });
    }

    setToggles(ambient, diffuse, specular) {
      this.state.toggles.ambient = ambient;
      this.state.toggles.diffuse = diffuse;
      this.state.toggles.specular = specular;
      this.ctl.chkAmbient.checked = ambient;
      this.ctl.chkDiffuse.checked = diffuse;
      this.ctl.chkSpecular.checked = specular;
    }

    /* ---------------- 光源 ---------------- */

    initLightControls() {
      this.bindRange('dirInt', 'dirIntOut', 2, (v) => { this.state.lights.dirIntensity = v; });
      this.bindRange('pointInt', 'pointIntOut', 2, (v) => { this.state.lights.pointIntensity = v; });
      this.bindRange('pointX', 'pointXOut', 1, (v) => { this.state.lights.pointPos[0] = v; });
      this.bindRange('pointZ', 'pointZOut', 1, (v) => { this.state.lights.pointPos[2] = v; });
    }

    /* ---------------- 阴影 ---------------- */

    initShadowControls() {
      this.ctl.shadowOn = this.$('shadowOn');
      this.ctl.shadowOn.addEventListener('change', () => {
        this.state.shadow.enabled = this.ctl.shadowOn.checked;
      });

      this.ctl.shadowSize = this.$('shadowSize');
      this.ctl.shadowSize.addEventListener('change', () => {
        const size = parseInt(this.ctl.shadowSize.value, 10);
        this.state.shadow.size = size;
        this.renderer.setShadowMapSize(size);
      });

      this.bindRange('shadowArea', 'shadowAreaOut', 1, (v) => { this.state.shadow.area = v; });
      this.bindRange('shadowBias', 'shadowBiasOut', 4, (v) => { this.state.shadow.bias = v; });
    }

    /* ---------------- 其他 ---------------- */

    initMiscControls() {
      this.ctl.blinnOn = this.$('blinnOn');
      this.ctl.blinnOn.addEventListener('change', () => {
        this.state.useBlinn = this.ctl.blinnOn.checked;
      });

      this.ctl.btnReset = this.$('btnReset');
      this.ctl.btnReset.addEventListener('click', () => this.resetCamera());

      const gl = this.renderer.gl;
      const info = this.$('glInfo');
      if (info) {
        info.textContent = `${gl.getParameter(gl.VERSION)} · 阴影 ${this.state.shadow.size}²`;
      }
    }

    resetCamera() {
      const cam = this.state.camera;
      cam.theta = 0.12;
      cam.phi = 1.08;
      cam.r = 17.5;
    }

    /* ---------------- 相机 + 拾取 ---------------- */

    initCameraControls() {
      const canvas = this.renderer.canvas;
      const el = (id) => this.$(id);

      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      let moved = 0;

      canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        dragging = true;
        moved = 0;
        lastX = e.clientX;
        lastY = e.clientY;
        if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
      });

      canvas.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        moved += Math.abs(dx) + Math.abs(dy);

        const cam = this.state.camera;
        cam.theta -= dx * 0.006;
        cam.phi = Math.min(1.52, Math.max(0.10, cam.phi - dy * 0.005));
      });

      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;

        // 位移很小 → 视为"单击"，执行拾取
        if (moved < 6) {
          const rect = canvas.getBoundingClientRect();
          const id = this.renderer.pick(this.scene, this.state, e.clientX - rect.left, e.clientY - rect.top);
          this.select(id);
        }
      };

      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', () => { dragging = false; });

      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const cam = this.state.camera;
        const sign = e.deltaY > 0 ? 1 : -1;
        cam.r = Math.min(42, Math.max(5, cam.r * (1 + sign * 0.08)));
      }, { passive: false });

      // 键盘快捷键
      window.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        if (k === '1') this.setToggles(true, false, false);
        else if (k === '2') this.setToggles(false, true, false);
        else if (k === '3') this.setToggles(false, false, true);
        else if (k === 'a') this.setToggles(true, true, true);
        else if (k === 'r') this.resetCamera();
        else if (k === 's') {
          this.ctl.shadowOn.checked = !this.ctl.shadowOn.checked;
          this.state.shadow.enabled = this.ctl.shadowOn.checked;
        } else if (k === 'b') {
          this.ctl.blinnOn.checked = !this.ctl.blinnOn.checked;
          this.state.useBlinn = this.ctl.blinnOn.checked;
        }
      });

      void el;
    }

    /* ---------------- 状态 → DOM ---------------- */

    syncAllFromState() {
      const s = this.state;

      this.ctl.chkAmbient.checked = s.toggles.ambient;
      this.ctl.chkDiffuse.checked = s.toggles.diffuse;
      this.ctl.chkSpecular.checked = s.toggles.specular;

      this.ctl.dirInt.value = String(s.lights.dirIntensity);
      this.ctl.dirIntRefresh();

      this.ctl.pointInt.value = String(s.lights.pointIntensity);
      this.ctl.pointIntRefresh();

      this.ctl.pointX.value = String(s.lights.pointPos[0]);
      this.ctl.pointXRefresh();

      this.ctl.pointZ.value = String(s.lights.pointPos[2]);
      this.ctl.pointZRefresh();

      this.ctl.shadowOn.checked = s.shadow.enabled;
      this.ctl.shadowSize.value = String(s.shadow.size);

      this.ctl.shadowArea.value = String(s.shadow.area);
      this.ctl.shadowAreaRefresh();

      this.ctl.shadowBias.value = String(s.shadow.bias);
      this.ctl.shadowBiasRefresh();

      this.ctl.blinnOn.checked = s.useBlinn;
    }
  }

  global.UI = UI;
})(window);