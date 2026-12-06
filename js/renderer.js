/*
 * renderer.js —— 渲染核心
 * 管线：① 阴影深度 pass（FBO） → ② 主 pass（Phong + 纹理 + 环境贴图） → ③ 按需拾取 pass
 */
(function (global) {
  'use strict';

  class Renderer {
    constructor(canvas) {
      const gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        premultipliedAlpha: false,
        powerPreference: 'high-performance'
      });
      if (!gl) {
        throw new Error('当前浏览器不支持 WebGL 2.0，请使用较新的 Chrome / Edge / Firefox。');
      }

      this.gl = gl;
      this.canvas = canvas;
      this.dpr = 1;

      this.progMain = new GLUtils.ShaderProgram(gl, GLSL.mainVS, GLSL.mainFS);
      this.progDepth = new GLUtils.ShaderProgram(gl, GLSL.depthVS, GLSL.depthFS);
      this.progPick = new GLUtils.ShaderProgram(gl, GLSL.pickVS, GLSL.pickFS);

      this.shadowMap = { fbo: null, tex: null, size: 0 };
      this.pickTarget = { fbo: null, tex: null, depth: null, w: 0, h: 0 };

      this.vaoCache = new Map();
      this.textures = {};
      this.envMap = null;
      this.viewProj = MV.identity();

      // 关闭背面剔除：几何体有双面需求（平面/墙体），且两遍渲染保持一致
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);

      this.createShadowMap(2048);
      this.createPickTarget(1, 1);
    }

    /* =============== 场景资源初始化 =============== */

    initScene(scene) {
      const gl = this.gl;

      Object.keys(scene.meshes).forEach((key) => {
        if (!this.vaoCache.has(key)) {
          this.vaoCache.set(key, this.createVAO(scene.meshes[key]));
        }
      });

      this.textures.floor = this.createTexture2D(Tex.makeFloorTexture());
      this.textures.brick = this.createTexture2D(Tex.makeBrickTexture());
      this.textures.wood = this.createTexture2D(Tex.makeWoodTexture());
      this.envMap = this.createCubemap(Tex.makeSkyFaces(256));

      this.setShadowMapSize(this.shadowMap.size);
      void gl;
    }

    createVAO(mesh) {
      const gl = this.gl;

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const positionBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.position, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      const normalBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.normal, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

      const uvBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.uv, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

      const indexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);

      gl.bindVertexArray(null);

      return { vao: vao, count: mesh.index.length };
    }

    createTexture2D(source, repeat = true) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

      const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return tex;
    }

    createCubemap(faces) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);

      for (let i = 0; i < 6; i++) {
        gl.texImage2D(
          gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, faces[i]
        );
      }

      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      return tex;
    }

    /* =============== 帧缓冲 =============== */

    createShadowMap(size) {
      const gl = this.gl;

      if (this.shadowMap.tex) gl.deleteTexture(this.shadowMap.tex);
      if (this.shadowMap.fbo) gl.deleteFramebuffer(this.shadowMap.fbo);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0,
        gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        console.warn('[shadow] 深度帧缓冲不完整，status =', status);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);

      this.shadowMap = { fbo: fbo, tex: tex, size: size };
    }

    setShadowMapSize(size) {
      size = Math.max(256, Math.min(4096, size | 0));
      if (this.shadowMap.size === size) return;
      this.createShadowMap(size);
    }

    createPickTarget(w, h) {
      const gl = this.gl;
      if (this.pickTarget.w === w && this.pickTarget.h === h) return;

      if (this.pickTarget.tex) gl.deleteTexture(this.pickTarget.tex);
      if (this.pickTarget.depth) gl.deleteRenderbuffer(this.pickTarget.depth);
      if (this.pickTarget.fbo) gl.deleteFramebuffer(this.pickTarget.fbo);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);

      this.pickTarget = { fbo: fbo, tex: tex, depth: depth, w: w, h: h };
    }

    /* =============== 每帧绘制 =============== */

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.dpr = dpr;
    }

    cameraEye(camera) {
      const sp = Math.sin(camera.phi);
      const cp = Math.cos(camera.phi);
      return [
        camera.target[0] + camera.r * sp * Math.sin(camera.theta),
        camera.target[1] + camera.r * cp,
        camera.target[2] + camera.r * sp * Math.cos(camera.theta)
      ];
    }

    draw(scene, state) {
      const gl = this.gl;
      this.resize();

      /* ---------- 相机 ---------- */
      const eye = this.cameraEye(state.camera);
      const view = MV.lookAt(eye, state.camera.target, [0, 1, 0]);
      const proj = MV.perspective(45, this.canvas.width / this.canvas.height, 0.1, 200);
      this.viewProj = MV.mult(proj, view);

      /* ---------- 方向光正交相机 ---------- */
      const L = MV.normalize(state.lights.sunDir);
      const center = [0, 1.4, 0];
      const lightEye = [center[0] + L[0] * 30, center[1] + L[1] * 30, center[2] + L[2] * 30];
      const lightView = MV.lookAt(lightEye, center, [0, 1, 0]);
      const a = state.shadow.area;
      const lightVP = MV.mult(MV.ortho(-a, a, -a, a, 1, 70), lightView);

      /* ---------- 第一遍：阴影深度 ---------- */
      if (state.shadow.enabled) {
        const sm = this.shadowMap;
        gl.bindFramebuffer(gl.FRAMEBUFFER, sm.fbo);
        gl.viewport(0, 0, sm.size, sm.size);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);

        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(2.0, 4.0);

        const dp = this.progDepth.use();
        dp.set('uViewProj', lightVP);

        for (let i = 0; i < scene.objects.length; i++) {
          const o = scene.objects[i];
          if (!o.cast) continue;
          const v = this.vaoCache.get(o.mesh);
          dp.set('uModel', o.model);
          gl.bindVertexArray(v.vao);
          gl.drawElements(gl.TRIANGLES, v.count, gl.UNSIGNED_SHORT, 0);
        }

        gl.bindVertexArray(null);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }

      /* ---------- 第二遍：主渲染 ---------- */
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0.055, 0.062, 0.075, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const p = this.progMain.use();

      p.set('uViewProj', this.viewProj);
      p.set('uLightVP', lightVP);   // 关键：主着色器也要 light 的投影矩阵，用来算阴影坐标
      p.set('uCameraPos', new Float32Array(eye));
      p.set('uLightMask', new Float32Array([
        state.toggles.ambient ? 1 : 0,
        state.toggles.diffuse ? 1 : 0,
        state.toggles.specular ? 1 : 0
      ]));

      p.set('uDirLightDir', new Float32Array(L));
      p.set('uDirLightColor', new Float32Array([1.0, 0.97, 0.90]));
      p.set('uDirLightIntensity', state.lights.dirIntensity);

      p.set('uPointLightPos', new Float32Array(state.lights.pointPos));
      p.set('uPointLightColor', new Float32Array([1.0, 0.72, 0.42]));
      p.set('uPointLightIntensity', state.lights.pointIntensity);

      p.set('uShadowBias', state.shadow.bias);
      p.setInt('uUseBlinn', state.useBlinn ? 1 : 0);

      // 阴影贴图 → unit 1
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowMap.tex);
      p.setInt('uShadowMap', 1);

      // 立方体环境贴图 → unit 2
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.envMap);
      p.setInt('uEnvMap', 2);

      gl.activeTexture(gl.TEXTURE0);

      for (let i = 0; i < scene.objects.length; i++) {
        const o = scene.objects[i];
        const m = o.material;

        p.set('uModel', o.model);
        p.set('uNormalMatrix', MV.normalMatrix(o.model));
        p.set('uDiffuseColor', new Float32Array(m.color));
        p.set('uAmbientIntensity', m.ka);
        p.set('uSpecularIntensity', m.ks);
        p.set('uShininess', m.shininess);
        p.set('uUvRepeat', new Float32Array(m.uvRepeat));
        p.set('uReflectivity', m.reflect);
        p.setInt('uUseEnvMap', m.env ? 1 : 0);
        p.setInt('uSelected', state.selected === o.id ? 1 : 0);
        p.setInt('uUseShadow', (state.shadow.enabled && o.receive) ? 1 : 0);

        const hasTexture = !!(m.texture && this.textures[m.texture]);
        p.setInt('uUseTexture', hasTexture ? 1 : 0);
        if (hasTexture) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, this.textures[m.texture]);
          p.setInt('uTexture', 0);
        }

        const v = this.vaoCache.get(o.mesh);
        gl.bindVertexArray(v.vao);
        gl.drawElements(gl.TRIANGLES, v.count, gl.UNSIGNED_SHORT, 0);
      }

      gl.bindVertexArray(null);
    }

    /* =============== 颜色编码拾取 =============== */

    pick(scene, state, cssX, cssY) {
      const gl = this.gl;
      const w = this.canvas.width;
      const h = this.canvas.height;
      if (w < 2 || h < 2) return 0;

      this.createPickTarget(w, h);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickTarget.fbo);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);

      const p = this.progPick.use();
      p.set('uViewProj', this.viewProj);

      for (let i = 0; i < scene.objects.length; i++) {
        const o = scene.objects[i];
        const v = this.vaoCache.get(o.mesh);
        p.set('uModel', o.model);
        p.setInt('uId', o.id);
        gl.bindVertexArray(v.vao);
        gl.drawElements(gl.TRIANGLES, v.count, gl.UNSIGNED_SHORT, 0);
      }
      gl.bindVertexArray(null);

      // 画布坐标（CSS px，左上原点）→ 帧缓冲像素（左下原点）
      const px = Math.min(w - 1, Math.max(0, Math.round(cssX * this.dpr)));
      const py = Math.min(h - 1, Math.max(0, Math.round(h - (cssY * this.dpr))));

      const buf = new Uint8Array(4);
      gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return buf[0]; // 红色通道即物体 id
    }
  }

  global.Renderer = Renderer;
})(window);
