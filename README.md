# 摇一摇开屏 (`community.shake-splash`)

Orahako (酸橙盒) API v1 插件：启动时播放内置的 **5 秒开屏视频背景动画**（视频解码前以 Orahako 原版 Bad Apple 启动动画平滑兜底），同时叠加纯 CSS/SVG 实现的经典「摇一摇开屏」动画提示。

## 功能行为

- **5 秒开屏视频背景动画**：内置 H.264 静音 MP4 资源（`assets/splash-bg.mp4`），直接将 `ctx.assets.url("assets/splash-bg.mp4")` 传给 `<video>` 静音内联自动播放（要求 Orahako `>= 0.15.0-canary.23` 以使用宿主内置 `.mp4` MIME 映射），移动端全屏铺满、宽屏居中完整展示，右上角显示 5 秒环形倒计时。
- **3° 灵敏度摇一摇检测**：
  - Android 端优先通过 Orahako 内置 `ctx.motion`（`native.motion@1`，免权限）订阅 `gameRotationVector`（四元数 3D 夹角计算）与 `gyroscope`（带静置零漂死区），相对初始姿态偏移达到 **3°** 立即触发。
  - Web 端或无原生传感器环境自动回退到 `DeviceOrientationEvent`（欧拉角转四元数避免 0°/360° 跳变）与 `DeviceMotionEvent`。
- **全屏点击触发**：在 5 秒窗口内点击屏幕任意位置同样立即触发。
- **随机打开浏览器**：触发后在以下 4 个地址中均匀随机选取一个打开浏览器，随后淡出开屏界面：
  - `https://www.bilibili.com/video/BV1GJ411x7h7/`
  - `https://www.yuna.team/`
  - `https://www.ysu.edu.cn/`
  - `https://ys.mihoyo.com/`
- **无操作正常进入**：若 5 秒内未摇动也未点击，倒计时结束自动平滑淡出并进入应用主界面。

## 开发与打包

```bash
npm install
npm run typecheck
npm test
npm run pack
npm run inspect
```

打包产物 `community.shake-splash-1.1.0.zip` 可直接在 Orahako 的插件管理器中侧载安装测试。
