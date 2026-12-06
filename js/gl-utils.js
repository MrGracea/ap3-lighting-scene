/*
 * gl-utils.js —— WebGL 2.0 薄封装
 * 负责：着色器编译 / 程序链接 / uniform 自动分派（按值类型选 uniform*fv）。
 * 风格上对应教材 Common/initShaders.js 的 createProgram，但适配 GLSL ES 3.00。
 */
(function (global) {
  'use strict';

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      const numbered = src.split('\n').map((line, i) => String(i + 1).padStart(3, ' ') + ' | ' + line).join('\n');
      throw new Error('着色器编译失败：\n' + log + '\n\n' + numbered);
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error('程序链接失败：' + gl.getProgramInfoLog(program));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return program;
  }

  function setUniform(gl, loc, value) {
    if (loc === null || loc === undefined) return; // 未使用的 uniform 被编译器裁掉，忽略即可
    if (typeof value === 'number') {
      gl.uniform1f(loc, value);
      return;
    }
    if (typeof value === 'boolean') {
      gl.uniform1i(loc, value ? 1 : 0);
      return;
    }
    if (value instanceof Float32Array || value instanceof Int32Array || Array.isArray(value)) {
      switch (value.length) {
        case 2: gl.uniform2fv(loc, value); break;
        case 3: gl.uniform3fv(loc, value); break;
        case 4: gl.uniform4fv(loc, value); break;
        case 9: gl.uniformMatrix3fv(loc, false, value); break;
        case 16: gl.uniformMatrix4fv(loc, false, value); break;
        default: throw new Error('setUniform: 不支持的向量长度 ' + value.length);
      }
      return;
    }
    throw new Error('setUniform: 不支持的值类型 ' + typeof value);
  }

  class ShaderProgram {
    constructor(gl, vsSrc, fsSrc) {
      this.gl = gl;
      this.program = createProgram(gl, vsSrc, fsSrc);
      this.cache = new Map();
    }

    loc(name) {
      if (!this.cache.has(name)) {
        this.cache.set(name, this.gl.getUniformLocation(this.program, name));
      }
      return this.cache.get(name);
    }

    use() {
      this.gl.useProgram(this.program);
      return this;
    }

    set(name, value) {
      setUniform(this.gl, this.loc(name), value);
      return this;
    }

    setInt(name, value) {
      const loc = this.loc(name);
      if (loc) this.gl.uniform1i(loc, value | 0);
      return this;
    }
  }

  global.GLUtils = { compileShader, createProgram, setUniform, ShaderProgram };
})(window);