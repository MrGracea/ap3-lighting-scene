/*
 * shaders.js —— 全部 GLSL ES 3.00 源码（字符串常量）
 * 内联而非 fetch(.glsl)，这样用 file:// 直接双击 index.html 也能跑，
 * 同时任意静态服务器同样可用。
 */
(function (global) {
  'use strict';

  const GLSL = {};

  /* ================= 主渲染：顶点着色器 ================= */

  GLSL.mainVS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMatrix;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUV;
out vec4 vLightSpacePos;

void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  vNormal = normalize(uNormalMatrix * aNormal);
  vUV = aTexCoord;
  vLightSpacePos = uLightVP * world;   // 供阴影贴图查表用
  gl_Position = uViewProj * world;
}
`;

  /* ================= 主渲染：片元着色器（手写 Phong） ================= */

  GLSL.mainFS = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUV;
in vec4 vLightSpacePos;

out vec4 fragColor;

// ---- 材质 ----
uniform vec3  uDiffuseColor;       // 漫反射颜色 kd
uniform float uAmbientIntensity;   // 环境光强度 ka
uniform float uSpecularIntensity;  // 镜面强度 ks
uniform float uShininess;          // 高光指数 n
uniform vec2  uUvRepeat;           // UV 重复次数（用于贴图平铺）

uniform sampler2D uTexture;
uniform bool uUseTexture;

// ---- 环境 ----
uniform vec3 uCameraPos;
uniform vec3 uLightMask;           // x=环境光 y=漫反射 z=镜面（三分量独立开关）

// ---- 光源 ----
uniform vec3  uDirLightDir;        // 由表面指向光源的单位向量
uniform vec3  uDirLightColor;
uniform float uDirLightIntensity;

uniform vec3  uPointLightPos;
uniform vec3  uPointLightColor;
uniform float uPointLightIntensity;

// ---- 立方体环境贴图 ----
uniform samplerCube uEnvMap;
uniform bool  uUseEnvMap;
uniform float uReflectivity;

// ---- 阴影贴图 ----
uniform sampler2D uShadowMap;
uniform bool  uUseShadow;
uniform float uShadowBias;

// ---- 其它 ----
uniform bool uUseBlinn;            // E3：Blinn-Phong 变体
uniform bool uSelected;            // 拾取高亮

// 3x3 PCF 阴影查询，返回 0（全阴影）~ 1（完全受光）
float shadowFactor(vec3 N, vec3 L) {
  if (!uUseShadow) return 1.0;

  vec3 proj = vLightSpacePos.xyz / vLightSpacePos.w;
  proj = proj * 0.5 + 0.5;                       // NDC [-1,1] -> [0,1]
  if (proj.x < 0.0 || proj.x > 1.0 ||
      proj.y < 0.0 || proj.y > 1.0 ||
      proj.z > 1.0) return 1.0;                   // 阴影相机范围外不压暗

  float ndl = max(dot(N, L), 0.0);
  // 斜率相关的偏移：掠射角处加大，缓解阴影痤疮
  float bias = max(0.0035 * (1.0 - ndl), 0.0012) + uShadowBias;

  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float lit = 0.0;
  for (int x = -1; x <= 1; ++x) {
    for (int y = -1; y <= 1; ++y) {
      float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel).r;
      lit += (proj.z - bias > d) ? 0.0 : 1.0;
    }
  }
  return lit / 9.0;
}

// 单个光源的漫反射 + 镜面项
vec3 phongOne(vec3 N, vec3 V, vec3 L, vec3 lightColor, vec3 base) {
  float ndl = max(dot(N, L), 0.0);

  vec3 diffuseTerm = uLightMask.y * base * ndl;

  float spec;
  if (uUseBlinn) {
    vec3 H = normalize(L + V);                   // Blinn：半程向量 H
    spec = pow(max(dot(N, H), 0.0), uShininess);
  } else {
    vec3 R = reflect(-L, N);                     // Phong：反射向量 R
    spec = pow(max(dot(R, V), 0.0), uShininess);
  }
  vec3 specularTerm = vec3(uLightMask.z * uSpecularIntensity * spec);

  return (diffuseTerm + specularTerm) * lightColor;
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);

  // 基色：位图纹理采样 × 材质漫反射颜色
  vec3 texel = uUseTexture ? texture(uTexture, vUV * uUvRepeat).rgb : vec3(1.0);
  vec3 base = uDiffuseColor * texel;

  // 环境项：ka × 基色（无方向性，所以看起来"平"）
  vec3 color = uLightMask.x * uAmbientIntensity * base;

  // 方向光（唯一投射阴影的光源）
  vec3 Ld = normalize(uDirLightDir);
  float shadow = shadowFactor(N, Ld);
  color += shadow * phongOne(N, V, Ld, uDirLightColor * uDirLightIntensity, base);

  // 点光源（距离衰减）
  vec3 toPoint = uPointLightPos - vWorldPos;
  float dist = max(length(toPoint), 0.0001);
  vec3 Lp = toPoint / dist;
  float atten = 1.0 / (1.0 + 0.14 * dist + 0.07 * dist * dist);
  color += phongOne(N, V, Lp, uPointLightColor * uPointLightIntensity * atten, base);

  // 立方体环境贴图反射（教材 7.6 reflection mapping）
  if (uUseEnvMap) {
    vec3 Rf = reflect(-V, N);
    vec3 env = texture(uEnvMap, Rf).rgb * 0.88;
    color = mix(color, env, clamp(uReflectivity, 0.0, 1.0));
  }

  // 拾取高亮：菲涅尔边缘光 + 整体提亮
  if (uSelected) {
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5);
    color += vec3(0.22, 0.62, 1.0) * (0.16 + rim * 1.5);
  }

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

  /* ================= 第一遍：阴影深度（只写深度） ================= */

  GLSL.depthVS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;

uniform mat4 uModel;
uniform mat4 uViewProj;

void main() {
  gl_Position = uViewProj * uModel * vec4(aPosition, 1.0);
}
`;

  GLSL.depthFS = `#version 300 es
precision highp float;

out vec4 fragColor;

void main() {
  fragColor = vec4(1.0);
}
`;

  /* ================= 拾取：颜色编码 ================= */

  GLSL.pickVS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;

uniform mat4 uModel;
uniform mat4 uViewProj;

void main() {
  gl_Position = uViewProj * uModel * vec4(aPosition, 1.0);
}
`;

  GLSL.pickFS = `#version 300 es
precision highp float;

uniform int uId;
out vec4 fragColor;

void main() {
  // 把物体 id 编进红色通道（0 = 背景/未命中）
  fragColor = vec4(float(uId) / 255.0, 0.0, 0.0, 1.0);
}
`;

  global.GLSL = GLSL;
})(window);