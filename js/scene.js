/*
 * scene.js —— 场景定义：几何体缓存、物体列表、材质、默认状态。
 * 所有可调参数集中在 build() 的 objects 表里，便于现场演示时快速改数值。
 */
(function (global) {
  'use strict';

  const Scene = {};

  function TRS(t, r, s) {
    let m = MV.translation(t);
    m = MV.mult(m, MV.rotationY(r[1] || 0));
    m = MV.mult(m, MV.rotationX(r[0] || 0));
    m = MV.mult(m, MV.rotationZ(r[2] || 0));
    m = MV.mult(m, MV.scaling(s));
    return m;
  }

  function material(opt) {
    return Object.assign({
      color: [0.8, 0.8, 0.8],  // 漫反射颜色 kd
      ka: 0.3,                 // 环境光强度
      ks: 0.4,                 // 镜面强度
      shininess: 48,           // 高光指数
      texture: null,           // 'floor' | 'brick' | 'wood' | null
      uvRepeat: [1, 1],
      env: false,              // 是否使用立方体环境贴图
      reflect: 0               // 反射混合比例
    }, opt);
  }

  Scene.build = function () {
    const meshes = {
      plane: G.plane(1, 8),
      box: G.box(),
      sphere: G.sphere(1, 48, 24),
      cylinder: G.cylinder(0.5, 1, 48)
    };

    const objects = [
      {
        id: 1,
        name: '地面（石砖）',
        mesh: 'plane',
        model: TRS([0, 0, 0], [0, 0, 0], [26, 1, 26]),
        material: material({
          color: [0.88, 0.86, 0.82], ka: 0.34, ks: 0.10, shininess: 12,
          texture: 'floor', uvRepeat: [4, 4]
        }),
        cast: false,     // 地面不投射，避免大面积自阴影痤疮
        receive: true
      },
      {
        id: 2,
        name: '后墙（红砖纹理）',
        mesh: 'box',
        model: TRS([0, 3, -9.2], [0, 0, 0], [24, 6, 0.6]),
        material: material({
          color: [0.98, 0.93, 0.87], ka: 0.30, ks: 0.08, shininess: 10,
          texture: 'brick', uvRepeat: [5, 2]
        }),
        cast: true,
        receive: true
      },
      {
        id: 3,
        name: '左墙（红砖纹理）',
        mesh: 'box',
        model: TRS([-9.2, 3, 0], [0, 0, 0], [0.6, 6, 24]),
        material: material({
          color: [0.98, 0.93, 0.87], ka: 0.30, ks: 0.08, shininess: 10,
          texture: 'brick', uvRepeat: [5, 2]
        }),
        cast: true,
        receive: true
      },
      {
        id: 4,
        name: '木箱（木纹纹理）',
        mesh: 'box',
        model: TRS([2.8, 0.95, -3.4], [0, 0.45, 0], [1.9, 1.9, 1.9]),
        material: material({
          color: [1.0, 0.96, 0.9], ka: 0.26, ks: 0.18, shininess: 24,
          texture: 'wood', uvRepeat: [1, 1]
        }),
        cast: true,
        receive: true
      },
      {
        id: 5,
        name: '镜面球（环境贴图）',
        mesh: 'sphere',
        model: TRS([-2.8, 1.3, 1.0], [0, 0, 0], [2.6, 2.6, 2.6]),
        material: material({
          color: [0.62, 0.68, 0.74], ka: 0.18, ks: 1.20, shininess: 160,
          env: true, reflect: 0.82
        }),
        cast: true,
        receive: true
      },
      {
        id: 6,
        name: '红球（Phong 演示）',
        mesh: 'sphere',
        model: TRS([2.1, 0.85, 1.9], [0, 0, 0], [1.7, 1.7, 1.7]),
        material: material({
          color: [0.86, 0.20, 0.17], ka: 0.28, ks: 0.75, shininess: 56
        }),
        cast: true,
        receive: true
      },
      {
        id: 7,
        name: '石柱（圆柱）',
        mesh: 'cylinder',
        model: TRS([-5.4, 1.9, -6.2], [0, 0, 0], [1.2, 3.8, 1.2]),
        material: material({
          color: [0.62, 0.60, 0.56], ka: 0.30, ks: 0.14, shininess: 18
        }),
        cast: true,
        receive: true
      }
    ];

    return { meshes: meshes, objects: objects };
  };

  Scene.defaultState = function () {
    return {
      toggles: { ambient: true, diffuse: true, specular: true },
      shadow: { enabled: true, size: 2048, area: 14, bias: 0.0025 },
      useBlinn: false,
      selected: 0,
      camera: { theta: 0.12, phi: 1.08, r: 17.5, target: [0, 1.3, 0] },
      lights: {
        sunDir: [0.5, 0.58, 0.5],         // 由表面指向光源（约 35° 仰角，影子拉得开）
        dirIntensity: 0.95,
        pointPos: [3.0, 3.4, 2.2],
        pointIntensity: 1.8
      }
    };
  };

  global.Scene = Scene;
})(window);


