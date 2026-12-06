/*
 * geometry.js —— 程序化几何体
 * 所有几何体统一输出 { position, normal, uv, index } 四组数组，
 * 单位化建模（立方体 / 球 / 圆柱边长 1，半径 1），具体尺寸靠 model 矩阵缩放。
 */
(function (global) {
  'use strict';

  const G = {};

  function pack(positions, normals, uvs, indices) {
    return {
      position: new Float32Array(positions),
      normal: new Float32Array(normals),
      uv: new Float32Array(uvs),
      index: new Uint16Array(indices)
    };
  }

  /* ---------------- 平面（XZ 平面，y = 0，法线 +Y） ---------------- */

  G.plane = function (size, subdiv) {
    size = size || 1;
    subdiv = subdiv || 8;

    const positions = [], normals = [], uvs = [], indices = [];

    for (let i = 0; i <= subdiv; i++) {
      for (let j = 0; j <= subdiv; j++) {
        const u = i / subdiv;
        const v = j / subdiv;
        positions.push((u - 0.5) * size, 0, (v - 0.5) * size);
        normals.push(0, 1, 0);
        uvs.push(u, v);
      }
    }

    const stride = subdiv + 1;
    for (let i = 0; i < subdiv; i++) {
      for (let j = 0; j < subdiv; j++) {
        const a = i * stride + j;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    return pack(positions, normals, uvs, indices);
  };

  /* ---------------- 立方体（边长 1，中心在原点） ---------------- */

  G.box = function () {
    const positions = [], normals = [], uvs = [], indices = [];

    const faces = [
      { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },    // +Z
      { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },  // -Z
      { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },   // +X
      { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },   // -X
      { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },   // +Y
      { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] }    // -Y
    ];

    const corners = [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5]
    ];

    faces.forEach(function (f) {
      const base = positions.length / 3;
      corners.forEach(function (corner) {
        const cu = corner[0];
        const cv = corner[1];
        positions.push(
          f.n[0] * 0.5 + f.u[0] * cu + f.v[0] * cv,
          f.n[1] * 0.5 + f.u[1] * cu + f.v[1] * cv,
          f.n[2] * 0.5 + f.u[2] * cu + f.v[2] * cv
        );
        normals.push(f.n[0], f.n[1], f.n[2]);
        uvs.push(cu + 0.5, cv + 0.5);
      });
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });

    return pack(positions, normals, uvs, indices);
  };

  /* ---------------- 球（半径 1，中心在原点） ---------------- */

  G.sphere = function (radius, segments, rings) {
    radius = radius || 1;
    segments = segments || 48;
    rings = rings || 24;

    const positions = [], normals = [], uvs = [], indices = [];

    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * Math.PI;       // 0（北极）→ PI（南极）
      const sinPhi = Math.sin(phi);
      const cosPhi = Math.cos(phi);

      for (let s = 0; s <= segments; s++) {
        const theta = (s / segments) * Math.PI * 2;
        const x = sinPhi * Math.cos(theta);
        const y = cosPhi;
        const z = sinPhi * Math.sin(theta);

        positions.push(x * radius, y * radius, z * radius);
        normals.push(x, y, z);
        uvs.push(s / segments, 1 - r / rings);
      }
    }

    const stride = segments + 1;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segments; s++) {
        const a = r * stride + s;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    return pack(positions, normals, uvs, indices);
  };

  /* ---------------- 圆柱（半径 radius，高 height，中心在原点，轴向 Y） ---------------- */

  G.cylinder = function (radius, height, segments) {
    radius = radius || 0.5;
    height = height || 1;
    segments = segments || 48;

    const positions = [], normals = [], uvs = [], indices = [];
    const half = height / 2;

    // 侧面
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const theta = t * Math.PI * 2;
      const cx = Math.cos(theta);
      const sz = Math.sin(theta);

      positions.push(cx * radius, -half, sz * radius);
      normals.push(cx, 0, sz);
      uvs.push(t, 0);

      positions.push(cx * radius, half, sz * radius);
      normals.push(cx, 0, sz);
      uvs.push(t, 1);
    }
    for (let s = 0; s < segments; s++) {
      const a = s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, c, b, d);
    }

    // 顶盖
    const topCenter = positions.length / 3;
    positions.push(0, half, 0);
    normals.push(0, 1, 0);
    uvs.push(0.5, 0.5);
    for (let s = 0; s <= segments; s++) {
      const theta = (s / segments) * Math.PI * 2;
      const cx = Math.cos(theta);
      const sz = Math.sin(theta);
      positions.push(cx * radius, half, sz * radius);
      normals.push(0, 1, 0);
      uvs.push(cx * 0.5 + 0.5, sz * 0.5 + 0.5);
    }
    for (let s = 0; s < segments; s++) {
      indices.push(topCenter, topCenter + 1 + s, topCenter + 2 + s);
    }

    // 底盖
    const botCenter = positions.length / 3;
    positions.push(0, -half, 0);
    normals.push(0, -1, 0);
    uvs.push(0.5, 0.5);
    for (let s = 0; s <= segments; s++) {
      const theta = (s / segments) * Math.PI * 2;
      const cx = Math.cos(theta);
      const sz = Math.sin(theta);
      positions.push(cx * radius, -half, sz * radius);
      normals.push(0, -1, 0);
      uvs.push(cx * 0.5 + 0.5, sz * 0.5 + 0.5);
    }
    for (let s = 0; s < segments; s++) {
      indices.push(botCenter, botCenter + 2 + s, botCenter + 1 + s);
    }

    return pack(positions, normals, uvs, indices);
  };

  global.G = G;
})(window);
