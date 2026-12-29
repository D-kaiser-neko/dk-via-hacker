# DK-Via-Hacker (dvh)

通用（不针对任何站点）hacker-client 式 Via 模块客户端。**dvh 纯调度，业务全模块，默认热注入，视图独立，UI 全仿 hacker client。**

实现依据：《DK-Via-Hacker 实现指引手册 v2》。当前交付 **M1：还原资源拦截**（反应式 intercept + 原子替换 + 独立菜单 + 热注入 + 右下通知），并提前交付无宿主 `dvh.html` 基础版与渲染器三档降级链。

## 里程碑状态

| 里程碑 | 内容 | 状态 |
|---|---|---|
| **M1** | bootstrap 传输加固 + _lib 通知/视口/渲染器 + intercept 反应式（原子替换）+ 独立菜单 + 热注入 + 右下通知 | ✅ 本次交付 |
| M2 | visual 完整 ClickGUI 主题 token 化 + manage/update 独立模块 | ⏳ 待做（菜单/更新机制内核已具备） |
| M3 | grab 全功能+提取 + probe | ⏳ 待做（_lib 链接/样式/复制导出/网络/钩子已就位） |
| M4 | trans + _test + dvh.html 完整版 | ⏳ 部分（dvh.html 基础版已交付） |

## 目录

```
dk-via-hacker/
├── bootstrap.user.js        ← 唯一装进 Via 的脚本（内核 v2.0.0）
├── dvh.html                 ← 无宿主独立主页（设 Via 自定义主页；CI 内嵌索引副本）
├── index.json / index.js    ← 层2 稳定契约（CI 生成；index.js=JSONP 兜底）
├── main/update/version.json ← 镜像线路 / 总闸 / stable 钉 tag / 可选哈希
├── _lib/                    ← 工具/链接/样式/存储/通知/视口/复制导出/网络/钩子/渲染器
├── modules/图片拦截替换/     ← intercept（id ASCII，目录中文，index 记 path）
├── scripts/                 ← build-index.mjs(CI) / selftest.mjs / acceptance.mjs
├── tests/                   ← 冒烟页 + CSP 页 + SVG 资产
└── .github/workflows/       ← push 自动重建 index
```

## 部署（上传云端后）

1. **改仓库坐标**：把 `bootstrap.user.js` 顶部 `CFG.owner`（及 `@downloadURL/@updateURL` 里的 `OWNER`）改为你的 GitHub 用户名。
   也可不改文件：Via 里给 GM 键 `dvh:cfg:kernel` 写 `{"owner":"你的用户名","repo":"dk-via-hacker","ref":"main"}`。
2. push 到 GitHub。CI（`.github/workflows/build-index.yml`）自动重建 `index.json/index.js/main/update/version.json` 并内嵌 `dvh.html` 索引副本。
   手动构建：`node scripts/build-index.mjs --owner 你的用户名`。
3. **Via 安装内核**（URL 安装，走代理）：
   ```
   https://gh-proxy.com/https://raw.githubusercontent.com/<owner>/dk-via-hacker/main/bootstrap.user.js
   ```
   之后内核经镜像线路自更新模块；bootstrap 本体极少更新，走 Via `@downloadURL`。
4. **无宿主主页**：开启 GitHub Pages（或任意静态托管），把 `https://<owner>.github.io/dk-via-hacker/dvh.html` 设为 Via 自定义主页。
   ⚠️ 不要用 `raw.githubusercontent.com` 托管 dvh.html（会以纯文本下载）。

## 快速上手（M1 换图）

1. 任意网页，点左下 **dvh** 启动钮 → 独立 ClickGUI 面板。
2. 左列点 **图片拦截替换** → 规则框输入（每行一条，`#` 注释）：
   ```
   https://a.com/x.png to https://b.com/y.png
   *cdn.old.com/* to https://new.com/img.png
   /\.(jpg|png)$/ to https://new.com/fallback.webp
   ```
3. **保存并应用**。命中即原子替换（先预载新图、就绪后一次性赋值，无空白中间态）；失败保留原图并右下通知。
4. 每次注入/启用/停用都会右下弹通知；**还原本页** 可回退全部改动。

默认规则为空、EXTRA_CSS 为空、scope `*://*/*` —— 完全通用，无站点选择器。

### hot vs resident

- `hot`（默认）：document-end 自动热注入（intercept `autoInject:true`）或手动 ⚡注入；反应式 sweep+MO，不装侵入钩子。
- `resident`（opt-in）：面板拨杆切换后**刷新页面**，doc-start 缓存优先 eval + v0.4 全钩子矩阵（setAttribute/NS、属性 setter、CSSOM setters/setProperty/insertRule/replaceSync/replace、fetch/XHR），抢加载期、零闪现。停用=透传，不卸原型。

### 其它开关

- **同 URL 强制刷新**：允许 A→A 规则，`?_=ts` cache-bust 或 `fetch{cache:'reload'}→blob`（需 CORS）；`refresh(matcher)` 单点刷新。
- **本域覆盖**：按 hostname 覆盖全局规则（GM `cfg:intercept.domains`）。
- **原→新映射**：`bus("intercept:map")` + GM 键 `map:intercept`，供 M3 grab 合并「已替换」角标。

## 内核能力（§5/§6/§12/§15）

- GM 捕获 window+作用域 eval；GM_setValue→localStorage→memory 降级。
- 传输加固：GM_xhr 看门狗超时强制降级 fetch；镜像 gh-proxy×4 + jsDelivr(fastly/gcore/cdn/testingcf)×4 + raw 末端；`mirror:good` 记忆；script 标签免 CORS 执行兜底（index 用 index.js JSONP）。
- 启动时序：doc-start 缓存 index → resident+enabled 同步 eval → 左下启动钮 → document-end hot+enabled+autoInject → 后台 4s checkUpdate。
- 更新：version.json 总闸(kill)/stable 钉 tag(pin)/可选哈希；模块按 version 差量；原子换缓存+last-good；init 抛错隔离回滚+通知。
- 视图：srcdoc iframe（完整自有 html，同源 `parent.dvh` 直调）→ shadow → inline；握手 `dvh:view:ready` 1500ms；关闭 `pointer-events:none`；外层 _lib/视口 锚定自愈；视图无状态可重建。
- 通知：_lib/通知 唯一入口 `dvh.notify(text,{ok,hold,detail})`；内核接线 `module:loaded/enable/disable/error` 自动弹。

## 验证

```bash
node scripts/selftest.mjs      # 逻辑自测：34 项（规则三匹配/scheme 跳过/srcset/css/钩子幂等）
node scripts/acceptance.mjs    # 无头浏览器验收：42 项（需 playwright + chromium）
```

acceptance 覆盖（§17）：A→B 最终渲染变 B（原子替换）；晚注入 MO 追平；失败保留原图+坏规则标记；行内背景改写；菜单独立不受宿主恶意 CSS 影响；lazy UI 仅调用加载；注入/启用/停用右下通知；停用 restore；更新检查；resident 早期抢加载+钩子矩阵幂等；无宿主全列表+置灰+注入拒绝；CSP 下 script 标签兜底 + shadow/inline 降级。

本地调试：仓库目录起静态服务（如 `python3 -m http.server`），GM 键 `dvh:cfg:kernel` 写 `{"base":"http://127.0.0.1:8000/"}` 直连基址绕过镜像。

## §19 功能保全核对（M1 范围）

- 拦截 v0.4：三匹配/mapUrl/cache/hits ✅；mapCss/cssBase→_lib样式 ✅；mapSrcset→_lib链接 ✅；fixEl/fixTree/scanRules(nesting)/scanSheets/adopted/sweepComputed/MO/timers→反应式 ✅；ATTRS/hookProp/CSSOM/fetch·XHR→opt-in resident 矩阵 ✅；injectExtra ✅；Vape notify→_lib通知 ✅；防重→_lib钩子 ✅。
- 抓取 v5.1 的 §0/§1/§7/§12 对应 _lib（工具/视口/复制导出/通知）已就位；grab/probe 本体属 M3。
- 合并硬约束 §13：UI 根排除 ✅、映射供 grab ✅、通知统一 ✅、位置/层级 ✅、钩子幂等 ✅、GM 分节 ✅、GM 降级 ✅、srcset/css 去重 ✅、canvas 守卫默认 off ✅。

## 安全（§16）

自有仓库 + stable 钉 tag（version.json `pin.ref`）+ 可选 sha256（CI 已产出哈希）+ 总闸（`kill`）+ dev 闸 + 崩溃隔离回滚。