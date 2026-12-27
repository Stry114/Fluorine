# Fluorine

用手写笔画生成属于你自己的字体。

- **网页版（推荐）**：iPad + Apple Pencil 或鼠标/触控笔，完全在浏览器本地运行，可安装为 PWA 离线使用。  
  👉 **在线使用：<https://stry114.github.io/Fluorine/>**
- **macOS 原生版**：把 MacBook 触摸板当作手写板，导出 TTF 并自动安装到系统。

![Fluorine Web 界面](web/docs/screenshot.png)

---

## 网页版

在线地址：<https://stry114.github.io/Fluorine/> ｜ 详细开发说明：[web/README.md](web/README.md)

### 快速开始

```sh
./scripts/serve-web.sh        # 本地打开 http://localhost:8080/
./scripts/debug-web.sh        # 本地调试：Chrome DevTools + 保存后自动刷新
```

或直接访问 GitHub Pages 在线地址（HTTPS，可“添加到主屏幕”离线使用）。

### 使用流程

1. **启动引导**：欢迎页简要说明如何把笔迹做成可安装的字体，仅在非 iPad 设备上显示手写设备建议。第一步「选择开始方式」——恢复上次进度（有缓存时才显示）/ 新建字体并从头录入 / 打开 TTF；第二步「选择录入顺序」——医学常用字表 / 药理学名词表 / 自定义文稿。未选择前，后台整块 `inert`，点按、焦点、读屏和快捷键都无法操作；首屏 HTML 就显示遮罩与载入提示，脚本或本地数据加载慢时也不会露出可操作的后台。选择「继续上次录入」会直接进入工作台。「从头开始」会重置工作区设置、字体信息、字形、文稿和缓存的底稿，原始字体文件不受影响。已有进度或底稿时会先要求确认。首次书写时，浮窗会提示当前要写的字。写完点 ✓ 或按 Enter 确认，首字确认后，底部会提示如何缩放预览字号、调整笔画粗细和自动对齐。
2. **预览即书写区**：当前要写的字在全文预览中由一块虚线框标记，直接用 Pencil 在框内书写；预览就是最终排版（所见即所得）。
3. **确认 / 微调**：写完后用输入框上方浮现的图标工具条——确认（稍大）、撤销一笔、重写单字，以及上移 / 下移 / 左移 / 右移 / 放大 / 缩小六个微调按钮。
4. **保存 TTF**：点顶部保存图标或文件区的「保存」打开导出页，选择缺字补全方案并查看中英文预览后下载。

### 功能特性

- **文档导入**：TXT / Markdown / DOCX（浏览器内解包）/ PDF（vendored pdf.js，含中文 CMap/ToUnicode；扫描件会提示无文字）。
- **医学常用字表**：未上传文段时使用「数字 + 字母 + 1000 个高频汉字 + 行内常用标点」共 1083 字；汉字词频来自三本人卫版医学教材（药理学、病理生理学、局部解剖学），每本教材先除以该书汉字总数（相对频率）再相加，前 1000 字覆盖加权词频约 96.3%，另有数字、字母和常用标点。可用 `scripts/generate-web-charset.py` 重新统计（默认三本教材，需 PyMuPDF；`--notes-dir` 可改为按 Obsidian 笔记词频统计）。
- **药理学名词表**：内置从《药理学》教材中英文名词对照索引提取的 1156 条药名（每行一个），可在启动引导或「文件 → 打开文稿」弹窗中切换（`scripts/generate-web-presets.py` 生成）。
- **界面**：Office 风格单行顶部功能栏直接摊开「编辑 / 移动 / 工具 / 文件」四区（宽度不足时不折行，从右往左逐区收成标签；「编辑」为默认标签与其余未拆分区同页显示，点右侧标签切换，点「编辑」返回）——编辑区有确认、撤销一笔、重写、重录全文、下一个；移动区的小按钮排成两行并带自动对齐；工具区左侧把字号与笔画粗细各排成两行小控件（字号：A− / A+ 与下拉；粗细：细 / 粗与下拉），右侧并排放防抖、仅用笔、诊断三个大按钮，下方各自带说明文字；防抖为带小箭头的大按钮（点击展开启用开关与幅度滑块，开启时显示底色），其余滑块收进点击后展开的小浮窗；顶部栏控件平时透明，悬停或按下时着色，弹层与弹窗带轻量过渡动效；顶部在标签页左侧有仅图标的保存按钮和字体安装教程按钮；文件区有打开文稿、打开 TTF、元数据、保存与安装教程（保存等同导出 TTF；备份 / 恢复 / 分享 / 移除底稿在右上角 ⋯ 菜单）。安装教程会打开 Windows 与 macOS 的简要安装步骤；文件 → 元数据打开弹窗，可编辑字体名称、中文名称、版本、设计者与版权，字重、Units per em、Ascender / Descender 等技术参数只读。主区域是放大的录入区；右侧栏的「字体信息」卡显示当前字体元数据及字符总数、自录字形、底稿补字、待录入数量，另有当前字符、字形预览、待录入队列。文段编辑框已移入「打开文稿」二级弹窗：可选预设、重选 TXT / MD / DOCX / PDF 文件，或直接编辑当前工作区的文段。
- **位置忠实**：笔迹直接以字体坐标采集（格左缘为 x=0、基线为 y=0、格边长 1000 单位），**不做自动重心/位置/大小校正**；点哪一次出现就在哪编辑，确认后按阅读顺序前进，不跳回首次出现。默认字宽 advance = 墨迹最右缘，下一字紧接其后，导出保持同一排列；手动或自动对齐后可在 `adjust.trailing` 里附加统一字距。
- **Apple Pencil**：压感实时调制笔画粗细并进入导出轮廓（`pressureFactor = 0.4 + 0.6p`）；支持倾斜、合并事件、悬停诊断，默认忽略手指（掌托抑制）。
- **最小字宽**：每个字形 advance 至少 1/5 标准字宽（200/1000），误触录下的小点、小标点仍可在预览中点选重录。
- **重写 / 选区删除**：在录入区的文字上横向滑动选择连续选区（高亮并显示已选字数），再点顶部或浮动工具条的「重写」会删除选区内全部已录字形，并从第一个字按选区顺序重新录入。在预览中点选一个已录入或底稿的字、使它成为当前编辑字时，同一按钮会删除该字的记录；自录与底稿字形都可删除（底稿字形删除后按缺字回退为系统默认字形，重新导入底稿可恢复）。只有未提交草稿时则清除当前草稿。滑动需超过 12px 且到达另一字符才进入选区；高亮框内，以及已写下至少一笔且尚未提交期间，不响应滑动选区。弹窗文段输入框里的文本选区仍作为后备。
- **自动对齐**：顶部「移动 → 对齐当前字 / 全文自动对齐」复用 `scripts/align-font.py` 的规则：保持字形大小，把汉字墨迹居中到 `ceil(墨迹宽) + 2×40` 的格子并统一到所有汉字的中心中位数（两侧各 40 单位），非汉字不处理。
- **Apple Pencil**：在输入框外落笔/点浮动工具条会先让输入框失焦，工具条禁用文本选择与长按菜单，避免 iPadOS Scribble 抢走 Pencil 点击。
- **防抖平滑**：顶部「工具」里有开关、幅度可调（默认 50%）的采集低通，预览与导出共用同一份稳定笔迹。
- **视觉**：非活跃行深灰；编辑行未录部分浅灰、已录字黑色、当前字浅色主题色；圆角实线空心提示框；基线浅横线；预览字号与笔画粗细可在顶部工具区用按钮调整，颜色值按钮可点开下拉浮窗里的滑块（默认字号 60px、笔画 80）；浮动快捷工具条保留在目标字上方。
- **导出页**：缺字补全可选 留空 / 默认字体（仅预览）/ 手写体（选择 TTF 补全并嵌入），提供英中文样例预览。
- **本地持久化**：IndexedDB（大配额）+ 确认时压缩中心线 + gzip 存储、按顺序串行落盘；兼容旧 localStorage 数据自动迁移；底稿字体（≤12MB）也持久化；支持 JSON 备份/恢复。
- **避免误判缺字**：底稿独有的字带点状下划线，右侧「字体信息」卡区分自录字形与底稿补字；导出时若有字符没有字形会明确列出。
- **中文兼容**：导出 TTF 带 zh-CN（2052）名称记录「氟手写」、CJK 的 OS/2 Unicode/CodePage 范围与 `meta` 的 `dlng=zh-Hans`，Word 会把它列在「中文」字体中并可选中文本套用（仅含已录入字形）。
- **PWA**：网络优先 Service Worker，可离线打开；资源带版本号防 Safari 缓存。
- **字体预览**：段落预览用浏览器 `FontFace` 加载即时生成的 TTF；字形预览面板实时显示外框、advance、留白与微调参数。

### 已知边界

- 网页不能直接把字体安装进 iPadOS；需用字体管理 App 或描述文件安装。
- 导出的字体仅包含你录入（及底稿/补全字体保留）的字形，不是完整字库。
- 默认字体补全仅用于预览（浏览器无法导出系统字体轮廓）；嵌入补全请选择手写体 TTF。
- 底稿/补全字体只在当前页面会话内；已录笔迹会持久保存。
- 加粗版目前未打包：可用 `.ttc` 集合把 Regular + Bold 放一起，但需扩展导入器解析多 face 才能下次打开时识别（详见 [web/README.md](web/README.md)）。
- Pencil Pro 挤压/双击/滚桶未暴露；twist 不可用；Apple Pencil（USB-C）无压感。
- 清理浏览器站点数据会丢本地笔迹，重要进度请「备份 JSON」。

---

## macOS 原生版

一个把 MacBook 触摸板当作手写板的原生 macOS 小工具：

- 单指在触摸板上书写，屏幕实时显示笔迹；`Esc` 立即退出书写模式并恢复鼠标与触摸板输入。
- 自动保存每个字符的原始笔迹，可继续重写。
- 打开 TXT / Markdown / DOCX 文段，按字符首次出现顺序录入未录入字符；在真实段落排版中实时预览。
- 在段落中选择任意文字，按选区顺序重新录入。
- 打开录入一半的 TTF/OTF 作为底稿，保留已有字形并合并导出。
- 将已采集字符导出为 `Fluorine-Hand.ttf`，并用 CoreText 验证和更新用户字体。
- 每写完一个字符立即校正大小、基线、光学重心、字宽和左右间距。

> 网页版采用「原样书写 + 手动微调」路线，与原生版的逐字自动校正是两条不同的路径。

### 构建与验证

需要 macOS 13+ 与 Swift 5.9+。

```sh
./scripts/verify.sh
./scripts/build-app.sh
open dist/Fluorine.app
```

首次使用需在系统设置中为 `Fluorine.app` 开启「辅助功能」权限（按 `Return` 开始录入时会自动打开授权提示）。构建脚本写入稳定的 designated requirement（只绑定 `com.fluorine.handwriting`），后续重新构建不会让授权失效；如残留旧授权可执行 `tccutil reset Accessibility com.fluorine.handwriting`。

### 键盘操作

主窗口：`⌘O` 打开文段、`⌘I` 打开底稿、`Return` 开始录入/重录选区、鼠标拖动或 `Shift+方向键` 选择文字、`⌘E` 导出并安装、`⌘Q` 退出。

书写模式：单指写一笔并抬起、`Return` 保存并跳到下一个字符、`Delete` 撤销最近一笔、`[`/`]` 调节笔画粗细（20–100）、`Esc` 退出。检测到多指会取消当前笔画，直到全部抬起。

### 数据位置

- 笔迹：`~/Library/Application Support/Fluorine/strokes.json`
- 导出字体：`~/Library/Application Support/Fluorine/Exports/Fluorine-Hand.ttf`
- 可选字符表：`~/Library/Application Support/Fluorine/characters.txt`
- 开发时可用 `FLUORINE_DATA_DIR` 覆盖数据根目录；`characters.txt` 仅用于合并半成品字体时保留额外目标字符。

### 自动校正规则（原生版）

每个字符按 `Return` 确认后立即校正，原始笔迹保留，校正结果缓存，预览与导出共用：

- 大写字母和数字统一到 640 单位大写高度，底边落在 `y=100` 基线；小写按上伸部 / x-height / 下伸部分组。
- 中日韩字符按总笔画长度与外接范围在约 774–933 单位间调整目标尺寸；`advance` 由墨迹宽度 + 左右 28 单位间距动态计算（200–1000），墨迹中心放在 `(advance/2, 500)`。
- 标点有各自尺寸与垂直位置；全角中文标点独立小尺寸与字宽。
- 每个字水平位置按面积重心校正；左右 side bearing 来自最终轮廓边界。
- 默认笔画粗细 `28/1000 em`，可滑块或 `[`/`]` 调整并立即重新校正全部字形。
- 字距：英文约 24–28 单位 side bearing，空格 240；中日韩 28 单位 side bearing。

### 为什么可以直接用 `Esc`

书写模式只过滤鼠标移动、点击、拖拽和滚动事件，不拦截任何键盘事件。进入前先注册并验证全局裸 `Esc`，注册失败或系统处于 Secure Input 时不会开启输入过滤。应用失焦、锁屏、休眠或切换用户时自动退出；系统因超时禁用事件 tap 时不重新启用而是直接退出；不修改系统触摸板偏好，进程退出或崩溃后过滤自动失效。

### 重复导出与覆盖

字体族 `Fluorine Hand`、PostScript 名 `Fluorine-Hand`、固定路径 `Exports/Fluorine-Hand.ttf`。每次导出先注销此前由应用安装的同路径字体，再重新注册到当前用户 persistent 字体作用域，因此重复导出更新原字体。

### 原生版当前边界

- 触摸采集使用公开 AppKit `NSTouch` 间接触摸接口。
- 事件 tap 位于 session 层，无法保证阻止 Mission Control / 切桌面等 WindowServer 手势。
- 当前字体使用全局可调笔画宽度，不模拟逐笔压感；导出适合作个人手写字体基础，不是完整中日韩字库。
- 本地开发版使用 ad-hoc designated requirement；残留旧授权需清理后授权一次。

---

## 目录结构

```
web/                    静态网页版（GitHub Pages 直接发布此目录）
  index.html  styles.css  manifest.webmanifest  sw.js
  src/                  核心与界面：models / geometry / notebook / normalizer /
                        font-builder / docx / imported-font / charset / store / app
  vendor/               opentype.js、pdf.js（许可见各 LICENSE 文件）
  tests/                核心测试、浏览器冒烟、fixtures
  docs/                 README 截图
Sources/                macOS 原生版（Swift）
  Fluorine/             AppKit 界面与输入
  FluorineCore/         几何、校正、字体构建、文档提取等核心
  FluorineVerify/       验证工具
scripts/                构建 / 测试 / 本地服务 / 网页字表生成
tools/WebParity/        Swift ↔ Web 对照工具
.github/workflows/      GitHub Pages 自动部署
```

## 开发与测试

```sh
./scripts/debug-web.sh            # 本地调试：无缓存、自动打开 DevTools，修改 web/ 后刷新页面
./scripts/verify-web.sh           # 核心测试（Swift 归一化/TTF 逐字节对照 + 新增回归）
./scripts/verify-web-browser.sh   # 无头浏览器冒烟（FontFace / DOCX / PDF / 字体导入）
./scripts/verify.sh               # 原生版验证
./scripts/generate-web-charset.py # 重新统计医学常用字表（默认三本人卫版教材；--notes-dir 可改统计 Obsidian 笔记，需 PyMuPDF）
./scripts/align-font.py           # 对齐导出 TTF 的汉字：默认保留原大小、居中，字格按字宽收缩为「字宽 + 左右各 40」；--min-scale 0.90 可缩小超大字形；--postscript-name 可统一字体 ID（需 fonttools）
```

浏览器冒烟在受限环境可设 `FLUORINE_CHROME_NO_SANDBOX=1`。

## 部署到 GitHub Pages

`main` 分支推送后由 [`.github/workflows/pages.yml`](.github/workflows/pages.yml) 自动发布 `web/` 目录到 GitHub Pages。首次需要在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**（或在仓库创建后用 API 启用 `build_type=workflow`）。站点地址形如 `https://<user>.github.io/Fluorine/`。
