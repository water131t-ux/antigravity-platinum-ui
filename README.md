# Antigravity Platinum UI Skill

一套开箱即用、可跨设备一键复现的 **Google Antigravity 2.0 高级白银 + 蓝银遥测** 桌面美化与交互优化 Skill。

在保持原生浅色画布（`#F9F9F9`）与侧栏底色不变的前提下，将 **Agy Powertools** 与 **Obsidian Prism** 无冲突融合，并附带零延迟模型切换、GPU 丝滑推理滑条和全套拉丝白银样式。

## 核心特性

| 模块 | 效果说明 |
| :--- | :--- |
| **原生画布 + 零彩虹白银光效** | 保留原生 `#F9F9F9` 底色与侧栏，去除所有彩虹/杀马特 RGB 扫光与加载环，统一为拉丝铂银高光、轻透底部白银雾与清晰 ASCII 背景字符波纹（深浅双色自适应） |
| **珠白浮雕气泡与运行中常亮卡片** | 已发送用户消息气泡、侧栏当前激活会话以及**所有正在运行中的会话**均持续保持珠白浮雕渐变 + 顶部微银高光 + `1.5px` 钛银呼吸边（多任务并行一目了然，且激活项保持微强化区分） |
| **会话结尾遥测摘要 + 悬停详情卡** | 每轮回答底部自动展示单行精简指标（模型名、总输入、输出、缓存命中率、吐字速率）；鼠标悬停即弹出陶瓷白浮雕详情卡（步数徽章、当前上下文占比、思考/正文输出拆分、新增+读缓存命中率、流式与端到端速度耗时） |
| **不透明高反差正文块** | 引用块（`blockquote`）、代码块、表格和提示卡全部实体化防透字，底层字符波纹不再干扰阅读 |
| **蓝银遥测与上下文适配** | 保留左侧 `Powertools` + `进行中` 分组、右侧 3D 粒子球任务进度与 `当前额度`；底栏去除冗余配额环，将 `tok/s` 速率、上下文环及上下文弹窗统一为通透宝石蓝 + 铂银色阶 |
| **四宠同台像素挂件 + 常驻纯白积雪** | 输入框顶部常驻纯白波浪积雪与轻量纯白飘雪（取代原生淡蓝临时彩蛋）；**Claude 蟹 + Gemini 猫 + GPT 银龙 + DeepSeek 蓝鲸** 四只像素挂件全部戴上贴合头顶的原生 `PX=3` 像素圣诞帽与耳尖/肩头积雪（叠罗汉自动防穿模），右侧像素小挂件（`.ag-v2-habitat-prop`）完整保留稳坐雪上 |
| **交互与性能补丁** | 修复模型选择框 420ms 点击延迟（点击即开，点击 `10Ne` 键帽仍直开周期表）；推理等级滑条改为 GPU `clip-path` 零重排渲染并升级为亮白银星云渐变；修复快速点击背景字符波纹卡顿（移除全屏 Canvas `filter`、LUT 加速波速注入、限制波源并发、消除 GPU 模式下 CPU 噪声毛刺并解锁 `medium` 模式 60 FPS）；修复 Antigravity 2.37+ 左上角「插件」横向包装容器导致 `Powertools` 与 `进行中` 横向错位裁切的问题；**会话秒切性能深度优化**（屏幕外 Markdown/KaTeX 块级 `content-visibility: auto`、`agy-sb` 侧栏呼吸边纯 GPU 合成层化、关闭 Prism 冗余 `telemetryModule` 消除 2.5s 后台全量轮询、彻底清零 `findNativeSpinners` / `resolveOverviewHost` / `isNativeScroll` / `turnMeta` / `ui-runtime` 切页同步强制回流、运行时无损升级 Tailwind v4 `:has(:focus-visible)` 为 `:focus-within` 并移除 `.agy-composer-footer:has()` 以彻底根除任意 DOM 插入触发的整树 25k 节点样式失效风暴、`native-i18n` `TreeWalker` `FILTER_REJECT` 跳过 KaTeX/正文子树、O(1) `pageSource`/`collectActiveChildren`/`findTkCards` 范围查询，以及 650ms 切页窗口延后波纹与边框 Canvas 计算） |
| **舒适中文排版** | 自动下载安装 **HarmonyOS Sans SC** 四字重（Light / Regular / Medium / Bold）到当前用户字体目录（免管理员权限），搭配 Consolas 等宽代码字体 |

## 快速安装

### 方式 1：让 Antigravity Agent 自动安装

将该仓库克隆到全局 Skill 目录后，直接对 Antigravity 说「帮我运行 `antigravity-platinum-ui` 完成界面配置」：

```powershell
git clone https://github.com/water131t-ux/antigravity-platinum-ui.git "$env:USERPROFILE\.gemini\config\skills\antigravity-platinum-ui"
```

### 方式 2：PowerShell 一键脚本

```powershell
git clone https://github.com/water131t-ux/antigravity-platinum-ui.git
cd antigravity-platinum-ui
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

常用参数：
- `-SkipUpstream`：本机已装好 `agy-powertools` 与 `obsidian-prism` 时，仅覆盖主题、预设与补丁。
- `-SkipFonts`：跳过下载安装 HarmonyOS Sans SC 字体。
- `-DryRun`：仅预览执行步骤，不写入文件。

安装完成后重启一次 Antigravity（若为首次安装插件），然后运行实时校验：

```powershell
node .\scripts\verify-live.mjs
```

## 目录结构

```text
antigravity-platinum-ui/
├── SKILL.md                        # Antigravity Skill 规范与操作指引
├── README.md                       # 项目介绍与快速使用
├── LICENSE                         # GPL-3.0 开源协议
├── THIRD_PARTY_NOTICES.md          # 上游项目署名与协议说明
├── resources/
│   ├── custom.css                  # 白银质感 + 蓝银遥测完整自定义样式
│   ├── powertools-preset.json      # 脱敏的 Agy Powertools 外观与遥测预设（非破坏性合并）
│   └── prism-config.json           # 与 Powertools 零冲突的 Obsidian Prism 预设
├── scripts/
│   ├── install.ps1                 # Windows 一键总控安装脚本
│   ├── install-fonts.ps1           # HarmonyOS Sans SC 四字重用户态安装脚本
│   ├── apply-presets.mjs           # 配置安全合并、CSS 部署与代理启动器 CDP 参数补齐
│   ├── apply-powertools-patches.mjs # 幂等补丁脚本（会话结尾单行统计 + 悬停详情卡片 + 热重启 sidecar）
│   ├── apply-prism-patches.mjs     # 幂等补丁脚本（0ms 模型菜单 + GPU 丝滑白银滑条 + 重启守护进程）
│   └── verify-live.mjs             # CDP 实时 DOM / 样式 / 结尾遥测 / 运行中高亮 / 四宠挂载验收脚本
└── references/
    └── architecture.md             # 双插件共存边界、CSS 优先级与二次定制手册
```

## 开源致谢与协议

本项目自身代码及对 `obsidian-prism` 的局部补丁以 **GPL-3.0** 协议发布，不包含任何上游插件二进制或私有凭据，安装时直接从官方上游仓库拉取：

- [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) — MIT License
- [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism) — GPL-3.0 License
- **HarmonyOS Sans SC** — Huawei HarmonyOS Sans Font License（下载源：`ajacocks/harmonyos-sans-font`）

详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
