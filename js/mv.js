/*
 * mv.js —— 精简版矩阵 / 向量工具库
 * 列主序（column-major）Float32Array(16)，与 gl.uniformMatrix4fv 的默认期望一致，
 * 命名与语义对齐教材配套的 MV.js，方便对照讲义。
 */
(function (global) {
  'use strict';

  const MV = {};

  /* ---------------- 向量 ---------------- */

  MV.vec3 = function (x, y, z) { return new Float32Array([x || 0, y || 0, z || 0]); };

  MV.add = function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; };

  MV.sub = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; };

  MV.scaleVec = function (a, s) { return [a[0] * s, a[1] * s, a[2] * s]; };

  MV.dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };

  MV.cross = function (a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  };

  MV.length = function (a) { return Math.hypot(a[0], a[1], a[2]); };

  MV.normalize = function (a) {
    const len = MV.length(a) || 1;
    return [a[0] / len, a[1] / len, a[2] / len];
  };

  /* ---------------- 4x4 矩阵 ---------------- */

  MV.identity = function () {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  };

  // 矩阵乘法 a * b（列主序：元素 (r,c) 存于 m[c*4+r]）
  MV.mult = function (a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] =
          a[r] * b[c * 4] +
          a[4 + r] * b[c * 4 + 1] +
          a[8 + r] * b[c * 4 + 2] +
          a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  };

  MV.translation = function (t) {
    const m = MV.identity();
    m[12] = t[0];
    m[13] = t[1];
    m[14] = t[2];
    return m;
  };

  MV.scaling = function (s) {
    const m = MV.identity();
    m[0] = s[0];
    m[5] = s[1];
    m[10] = s[2];
    return m;
  };

  MV.rotationX = function (angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const m = MV.identity();
    m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
    return m;
  };

  MV.rotationY = function (angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const m = MV.identity();
    m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
    return m;
  };

  MV.rotationZ = function (angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const m = MV.identity();
    m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
    return m;
  };

  /* ---------------- 投影 / 视口 ---------------- */

  MV.perspective = function (fovyDeg, aspect, near, far) {
    const f = 1 / Math.tan((fovyDeg * Math.PI) / 360);
    const nf = 1 / (near - far);
    const m = new Float32Array(16);
    m[0] = f / aspect;
    m[5] = f;
    m[10] = (far + near) * nf;
    m[11] = -1;
    m[14] = 2 * far * near * nf;
    return m;
  };

  MV.ortho = function (left, right, bottom, top, near, far) {
    const m = new Float32Array(16);
    m[0] = 2 / (right - left);
    m[5] = 2 / (top - bottom);
    m[10] = -2 / (far - near);
    m[12] = -(right + left) / (right - left);
    m[13] = -(top + bottom) / (top - bottom);
    m[14] = -(far + near) / (far - near);
    m[15] = 1;
    return m;
  };

  MV.lookAt = function (eye, at, up) {
    const zAxis = MV.normalize(MV.sub(eye, at));       // 相机向后
    const xAxis = MV.normalize(MV.cross(up, zAxis));   // 相机向右
    const yAxis = MV.cross(zAxis, xAxis);              // 相机向上

    const m = new Float32Array(16);
    m[0] = xAxis[0]; m[4] = xAxis[1]; m[8] = xAxis[2];
    m[1] = yAxis[0]; m[5] = yAxis[1]; m[9] = yAxis[2];
    m[2] = zAxis[0]; m[6] = zAxis[1]; m[10] = zAxis[2];
    m[12] = -MV.dot(xAxis, eye);
    m[13] = -MV.dot(yAxis, eye);
    m[14] = -MV.dot(zAxis, eye);
    m[15] = 1;
    return m;
  };

  /* ---------------- 法线矩阵 ---------------- */

  // 取 model 左上 3x3 的逆转置，返回列主序 mat3（9 个 float）
  MV.normalMatrix = function (model) {
    const a00 = model[0], a01 = model[4], a02 = model[8];
    const a10 = model[1], a11 = model[5], a12 = model[9];
    const a20 = model[2], a21 = model[6], a22 = model[10];

    const c00 = a11 * a22 - a12 * a21;
    const c01 = a12 * a20 - a10 * a22;
    const c02 = a10 * a21 - a11 * a20;
    const det = a00 * c00 + a01 * c01 + a02 * c02;

    const out = new Float32Array(9);
    if (!det || !isFinite(det)) {
      out[0] = out[4] = out[8] = 1;
      return out;
    }
    const d = 1 / det;

    // inv（行优先）的 9 个元素
    const i00 = c00 * d;
    const i01 = (a02 * a21 - a01 * a22) * d;
    const i02 = (a01 * a12 - a02 * a11) * d;
    const i10 = c01 * d;
    const i11 = (a00 * a22 - a02 * a20) * d;
    const i12 = (a02 * a10 - a00 * a12) * d;
    const i20 = c02 * d;
    const i21 = (a01 * a20 - a00 * a21) * d;
    const i22 = (a00 * a11 - a01 * a10) * d;

    const inv = [i00, i01, i02, i10, i11, i12, i20, i21, i22];

    // 输出 = transpose(inv)：out[c*3+r] = inv[c][r]
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        out[c * 3 + r] = inv[c * 3 + r]; // inv 按行优先存储，索引 = 行*3+列
      }
    }
    return out;
  };

  global.MV = MV;
})(window);