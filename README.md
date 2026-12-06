# AP3 · 光照与纹理场景

基于**原生 WebGL 2.0 + JavaScript**（无构建步骤、无第三方库）实现的实时光照演示场景。
包含手写 Phong 片元着色器、位图纹理、立方体环境贴图、阴影贴图两遍渲染与颜色编码拾取。

---

## 一、运行方式

| 方式 | 步骤 |
| --- | --- |
| 在线 | 打开 **https://mrgracea.github.io/ap3-lighting-scene/**（推荐，无需任何配置） |
| 本地 | 直接双击 `index.html` 用 Chrome / Edge 打开即可 |

> 项目不使用 `fetch` 加载 `.glsl`，纹理也全部由 Canvas 2D 程序化生成，因此 **`file://` 双击可直接运行**，不需要本地服务器、不受跨域限制。
> 要求浏览器支持 WebGL 2.0（Chrome / Edge / Firefox 近年版本均可）。

---

## 二、场景概览

![场景总览](docs/shot-00-overview.jpg)

场景共 **7 个物体、2 个光源**，地面接收阴影：

| # | 物体 | 几何体 | 材质特点 |
| --- | --- | --- | --- |
| 1 | 地面 | 平面 26×26 | 石砖位图纹理（4×4 重复），只接收阴影、不投射 |
| 2 | 后墙 | 立方体 24×6×0.6 | 红砖位图纹理（5×2 重复） |
| 3 | 左墙 | 立方体 0.6×6×24 | 红砖位图纹理（5×2 重复） |
| 4 | 木箱 | 立方体 1.9³（绕 Y 轴转 0.45 rad） | 木纹位图纹理（1×1） |
| 5 | 镜面球 | 球 r=2.6 | **立方体环境贴图反射率 0.82**，ks=1.2，shininess=160 |
| 6 | 红球 | 球 r=1.7 | 纯颜色材质，用于观察 Phong 三分量 |
| 7 | 石柱 | 圆柱 1.2×3.8 | 粗糙漫反射（ks 低、shininess 小） |

光源：

- **方向光**（模拟太阳）：方向 `(0.5, 0.58, 0.5)`，强度 0.95，颜色偏暖白 `(1.0, 0.97, 0.90)`
- **点光源**（模拟灯泡）：位置 `(3.0, 3.4, 2.2)`，强度 1.8，颜色橙色 `(1.0, 0.72, 0.42)`，带距离衰减

---

## 三、必做功能实现

### 1. 手写 Phong 光照 + 三分量独立开关

片元着色器（`js/shaders.js` 的 `mainFS`）按教科书公式逐项累加：

$$
I = k_a \cdot c_{base} + \sum_{i}\Big[f_{att,i}\big(k_d \cdot c_{base}\cdot \max(N\cdot L_i,0) + k_s \cdot c_{light}\cdot \max(R\cdot V,0)^{n}\big)\Big]
$$

- 环境光、漫反射、镜面强度、高光指数全部以 **uniform** 暴露：`uKa` / `uLightMask.y`（漫反射开关）/ `uKs` / `uShininess`
- 三分量可**分别关闭**，面板勾选框或快捷键 `1` `2` `3`，`A` 一键全开
- 材质颜色 `uDiffuseColor`、纹理 `uTexture`、环境反射率 `uReflectivity` 均可实时调整

四种组合（同一机位，仅切换三分量开关）：

| 仅环境光 | 仅漫反射 |
| --- | --- |
| ![仅环境光](docs/shot-01-ambient.jpg) | ![仅漫反射](docs/shot-02-diffuse.jpg) |

| 仅镜面项 | 三者全开 |
| --- | --- |
| ![仅镜面](docs/shot-03-specular.jpg) | ![全开](docs/shot-04-all.jpg) |

- **仅环境光**：所有表面退化为常色，没有任何明暗变化，可清楚看到“环境项只与材质有关，与光源方向无关”
- **仅漫反射**：出现明确的明暗过渡与投影，但表面没有亮斑
- **仅镜面项**：画面几乎全黑，只剩红球与镜面球上两处高光——白色来自方向光、橙色来自点光源，直观验证“高光是光源颜色的镜面反射”
- **全开**：完整 Phong。镜面球在“仅环境光”中仍偏亮，是因为它额外叠加了立方体环境反射（见第 4 点），属于扩展效果，不受三分量开关控制

### 2. 位图纹理

三个物体使用 `gl.texImage2D` 上传的位图纹理（由 Canvas 2D 程序化绘制：石砖、红砖、木纹），每个顶点携带 `aUV` 属性，片元着色器采样后与材质基色相乘。

![UV 数据流](docs/fig-uv.jpg)

数据流三步：

1. **顶点属性**：几何体生成时给每个顶点写入 0~1 的 `aUV`（立方体六个面各自展开）
2. **插值**：`varying vec2 vUV` 在光栅化阶段线性插值，得到每个片元的连续纹理坐标
3. **采样**：`texture(uTexture, vUV * uUvRepeat)` 取纹素，`base = uDiffuseColor * texel`，再进入 Phong 计算

采样密度由 `uUvRepeat` 控制（地面 4×4、砖墙 5×2、木箱 1×1）。
纹理 wrap 必须设为 `gl.REPEAT`：曾经误设为 `CLAMP_TO_EDGE`，UV 超出 0~1 的部分被边缘像素拉伸成大片纯色，砖纹只在墙面底部一条带出现——这是本项目调试过程中花时间最多的一个坑。

### 3. 立方体环境贴图（高反射物体）

镜面球使用 6 张 Canvas 生成的天空渐变面（`+X -X +Y -Y +Z -Z`）组成 cube map：

- 反射方向 `R = reflect(-V, N)` 直接作为 `texture(uEnvMap, R)` 的采样坐标
- 片元颜色按 `uReflectivity` 与环境色混合，`uReflectivity = 0.82`
- 面板「环境贴图反射率」滑块可实时调，拖到 0 即退化为纯 Phong 的哑光球

### 4. 阴影贴图两遍渲染

![阴影两遍原理](docs/fig-shadow.jpg)

**Pass 1（深度图）**：把虚拟相机放到光源位置（`lightEye = center + L * 30`），用正交投影 `ortho(-area, area, -area, area, 1, 70)` 渲染整个场景，只写深度：

- 创建 `DEPTH_COMPONENT24` 纹理并附着到 FBO，`drawBuffers([NONE])`，不产生颜色输出
- 渲染时开启 `polygonOffset(2.0, 4.0)` 抑制自阴影痤疮

**Pass 2（正常渲染 + 深度比较）**：主场景照常渲染，顶点着色器额外输出 `vLightSpacePos = uLightVP * worldPos`。片元中：

1. 透视除法并映射到 `[0,1]`：`proj = proj * 0.5 + 0.5`
2. 取出该点在光源视角下的记录深度 `d = texture(uShadowMap, proj.xy).r`
3. 若 `proj.z - bias > d`，说明该片元被更近的东西挡住 → 处于阴影
4. 取 3×3 邻域做 **PCF** 平均，得到半影软边

`bias` 采用斜率相关形式 `max(0.0035 * (1 - N·L), 0.0012) + uShadowBias`，掠射角处自动加大，兼顾痤疮与漏光。阴影相机范围、分辨率（512/1024/2048）、bias 均可在面板实时调整。

| 开启阴影 | 关闭阴影 |
| --- | --- |
| ![开启阴影](docs/shot-04-all.jpg) | ![关闭阴影](docs/shot-05-shadowoff.jpg) |

### 5. 鼠标点击拾取（颜色编码）

- 单独的拾取 FBO（`RGBA8` 颜色 + 深度），每个物体以 `id` 编码成红色通道值 `id/255` 渲染一遍
- 鼠标点击时用 `gl.readPixels` 读回该像素，把红色通道还原成 `id`，再反查物体
- 命中后：① 在下拉框与面板切到该物体的材质参数；② 主渲染中给该物体加一圈蓝色 **rim 高亮**（`uSelected`）
- 拖拽（超过 4px）视为旋转视角，不会误触发拾取；滚轮缩放

![拾取高亮](docs/shot-06-pick.jpg)

---

## 四、扩展项：E3 Blinn–Phong 对比

面板「着色模型」勾选框（或 URL `?blinn=1`）可在 Phong 与 Blinn–Phong 之间切换：

- **Phong**：`pow(max(dot(reflect(-L, N), V), 0), n)`
- **Blinn–Phong**：`pow(max(dot(N, normalize(L + V)), 0), n)`

同一机位、同一参数下的对比（高光形状差异在红球上最明显）：

| Phong | Blinn–Phong |
| --- | --- |
| ![Phong](docs/shot-07-phong-near.jpg) | ![Blinn](docs/shot-08-blinn-near.jpg) |

Blinn 用半程向量代替反射向量，同样的高光指数下高光斑更大更柔和，且省去一次 `reflect` 计算；在掠射角处 Blinn 的高光不会像 Phong 那样突然消失。二者在 `n` 较大时视觉接近，本项目将 `n` 调到 56~160 区间对比观察。

---

## 五、交互说明

| 操作 | 效果 |
| --- | --- |
| 左键拖拽 | 旋转视角（球面相机 theta / phi） |
| 滚轮 | 缩放（r） |
| 左键单击 | 拾取物体并高亮，面板切到该物体 |
| `1` / `2` / `3` | 分别切换 环境 / 漫反射 / 镜面 分量 |
| `A` | 三分量全部打开 |
| `R` | 重置相机 |
| `S` | 阴影开关 |
| `B` | Phong / Blinn 切换 |

面板分组：物体与拾取、材质参数（颜色 / ka / ks / shininess / 纹理 / 反射率）、Phong 三分量开关、光源（方向光强度、点光强度与 XZ 位置）、阴影贴图（开关 / 分辨率 / 相机范围 / bias）、其他（着色模型、重置）。

---

## 六、代码结构

```
AP3-LightingScene/
├── index.html          页面骨架：canvas + 右侧控制面板 + HUD
├── css/style.css       深色主题样式
├── js/
│   ├── mv.js           矩阵/向量库（列主序：mult、translate、rotate、perspective、ortho、lookAt、normalMatrix…）
│   ├── gl-utils.js     着色器编译链接、uniform 按类型分派设置、VAO 封装
│   ├── textures.js     Canvas 2D 程序化生成石砖 / 红砖 / 木纹 / 6 面天空 cube map
│   ├── shaders.js      GLSL 源码内联（主着色器、深度着色器、拾取着色器）
│   ├── geometry.js     平面 / 立方体 / 球 / 圆柱的顶点、法线、UV、索引
│   ├── scene.js        7 个物体的变换与材质、光源与相机默认状态
│   ├── renderer.js     资源创建、阴影 FBO、拾取 FBO、两遍渲染主流程
│   ├── ui.js           面板控件绑定、鼠标交互、快捷键
│   └── main.js         启动、URL 参数、HUD、主循环
└── docs/               README 配图与原理图（figs.html 为原理图源文件）
```

渲染主流程（`renderer.js` 的 `draw()`）：

```
1. 阴影 pass：绑定 shadowFBO → 用 lightVP 渲染所有 cast 物体 → 解绑
2. 主 pass  ：绑定默认帧缓冲 → 清屏 → 逐物体设置材质 uniform
              → texture unit0=位图纹理, unit1=shadowMap, unit2=envMap
              → 绘制 → 叠加选中 rim
```

---

## 七、评分点对照

| 要求 | 实现位置 | 状态 |
| --- | --- | --- |
| 场景 ≥5 物体、≥2 光源、地面接收阴影 | `scene.js`（7 物体 / 方向光 + 点光） | ✅ |
| 手写 Phong 片元着色器 | `shaders.js` `mainFS` | ✅ |
| 环境光/漫反射/镜面/高光指数 uniform 暴露 + 面板实时调 | 面板「材质参数」+「Phong 三分量开关」 | ✅ |
| 三分量独立开关 + 四种组合对比截图 | 快捷键 1/2/3/A + 本文第三节 4 张图 | ✅ |
| ≥1 物体位图纹理 + UV 展开示意与解释 | 地面/砖墙/木箱 + `fig-uv.png` | ✅ |
| 高反射物体用 cube map | 镜面球（反射率 0.82） | ✅ |
| 阴影贴图两遍渲染 + 阴影相机参数可调 | `renderer.js` + 面板「阴影贴图」 | ✅ |
| 鼠标点击拾取（颜色编码）+ 高亮 + 面板联动 | `renderer.js` `pick()` + `ui.js` | ✅ |
| 扩展 E3：Blinn–Phong 与 Phong 对比 | `uUseBlinn` 开关 + 对比图 | ✅（部分扩展） |

---

## 八、原创与引用声明

- `mv.js`、`gl-utils.js`、`textures.js`、`geometry.js` 及全部 GLSL 代码均为本人独立编写，**未直接复制**教材 `Common/` 目录下的 `MV.js`、`initShaders.js` 等文件；接口命名（如 `mult`、`lookAt`、`perspective` 与列主序矩阵约定）参考了课程教材 *Interactive Computer Graphics: A Top-Down Approach with WebGL* 第 7、8 章的讲解与示例风格。
- Phong 光照模型公式、阴影贴图两遍渲染流程、立方体环境贴图反射向量的求法，均按教材第 5、7、8 章的原理自行实现。
- 所有纹理与几何体均由代码程序化生成，无外部图片素材，因此不存在素材版权问题。

---

## 九、调试记录（踩坑留档）

1. **GLSL 维度不匹配**：镜面项返回 `float` 却与 `vec3` 相加，编译期报错。改为在函数内构造 `vec3` 返回。
2. **阴影完全失效**：主 pass 漏传 `uLightVP`，`vLightSpacePos` 为未初始化值。补齐 uniform 后恢复；同时把 `uUseShadow` 从全局开关改为逐物体 `(阴影开关 && 物体 receive)`。
3. **画面过曝**：早期叠加了 Reinhard 色调映射与 gamma 校正，导致高光糊成白块。移除后直接 `clamp(color, 0, 1)` 输出，光照线性可控。
4. **纹理 wrap 用错**：`createTexture2D(source, repeat)` 的 `repeat` 参数调用时未传，默认 `undefined` → 走到 `CLAMP_TO_EDGE`。UV 超过 1 的部分被边缘像素拉伸，表现为“地面/墙面大片纯色、只有局部一条带能看到砖纹”。改为默认 `REPEAT` 后完全正常。**排查提示**：先用 `fract(vUV)` 确认 UV 在变、再用 `texture()` 直接输出纹素，即可把问题定位到 wrap 而不是 UV/法线/mipmap。
5. **阴影痤疮**：仅用固定 bias 时地面出现条纹。改为斜率相关 bias + `polygonOffset` 双重处理。
6. **headless 截图**：Chrome `--headless` 每次需独立 `--user-data-dir`，否则复用缓存目录会取到旧页面。

---

*最后更新：2026-12-06*