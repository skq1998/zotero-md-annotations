# Zotero Markdown Annotations

## v1.2-completion · Zotero 11.x only

本分支是 Zotero 11 专用测试版。批注默认使用 Zotero 原生文本编辑和显示。带有原生标签 `#md` 的批注自动使用 Markdown 模式。

### PDF 弹窗编辑

点击批注或展开阅读器侧栏卡片，在页码下方点 **MD** 启用这一条批注的 Markdown 预览。按钮高亮时再点一次，恢复原生文本。开关只在当前批注上添加或移除 Zotero 原生标签 `#md`，保留其他标签和正文。也可以直接在批注上手动增删该标签。没有选中 MD 的批注不启动 Markdown、LaTeX 或 Typst 渲染。

标签随 Zotero 数据同步。另一台电脑安装 beta.7 并完成同步后即可识别，无需重新点击 MD。WebDAV 附件设置不变。共享文库的成员也能看到标签。beta.6 的本地选择不会自动写入文库，升级后需对原来开启 MD 的批注重新点一次 MD。已有 `#md` 标签的批注会直接启用。

启用 MD 后，单击弹窗中的正文或公式即可在原处进入 CodeMirror 6 编辑。单区即时渲染模式下，点击公式或将光标移入标记内部可查看源码，光标移出后恢复排版。点「仅源码」可显示全部标记，点「即时渲染」切回。两种模式共享选区和撤销历史。侧栏仍使用原有按钮。

- 即时渲染覆盖常见标题、粗体、斜体、删除线、链接文字、行内代码、LaTeX 公式、行内 Typst 和 Typst 代码块。表格等其他语法在编辑时保留源码，关闭并重新打开批注可查看完整预览。含缺失包的 Typst 内容可能触发下文说明的自动下载。
- 滚动当前 PDF 正文会自动关闭小弹窗。滚动编辑区、公式或另一分栏不会触发关闭。需要翻页对照时，可点 **四角放大图标** 转到独立窗口。批注评论只保存源码。

### 草稿和保存（beta.12）

Markdown 小窗和独立窗口共用同一保存策略。输入时正文只在 CodeMirror 内存中更新，停笔约 2 秒或持续输入约 10 秒后提交。切回 PDF、切换批注、退出编辑、打开独立窗口或按 **Ctrl+S**（macOS 用 **⌘S**）会立即提交当前修改。保存前，文库仍显示上次提交的内容，程序崩溃可能导致内存中的修改丢失。

### 文库列表和右侧预览（beta.13）

在文库的 PDF 下展开批注，带 `#md` 或 `#md-note` 的 Note 优先显示第一个 Markdown 标题，找不到标题时取首个非空正文行。代码围栏和独立公式块不参与标题提取。标题后用淡色显示原 PDF 页码，例如 **量子光学与光场** · p. 198。仅调整列表显示，不改变批注正文、标签和同步内容。普通便签和高亮沿用原生显示。

选中一条或多条批注后，右侧原生卡片会按各自的 `#md` 标签显示 Markdown、LaTeX 和 Typst 预览。未启用 MD 的批注保留原文。页码、引文、标签和从批注创建笔记的操作仍由 Zotero 管理。右侧预览只读，不会把渲染内容写入文库。

### PDF 批注独立窗口（beta.15）

单击 PDF 批注打开小弹窗。双击可编辑的批注，或点击小弹窗中的 **四角放大图标**，即可在独立窗口编辑该批注的评论。高亮和下划线的摘录保持不变。同一条批注再次双击会聚焦已有窗口。可以切换 PDF 标签页，把窗口拖到另一块屏幕，或用系统分屏。

- 点击独立窗口右上方的 **MD** 切换普通文本和 Markdown。按钮高亮表示已开启，旁边的「仅源码」只切换显示方式。切换 MD 会一起保存当前草稿和标签，保留光标与撤销历史。关闭 MD 会移除 `#md`，保留 `#md-note` 和其他标签。
- 无需提前打开 MD。没有 `#md` 时，独立窗口可直接输入并保存普通文本，保留原标签，不启用公式渲染或补全。
- 点击 **Page** 页码，定位并短暂高亮批注所在位置。点击 **返回阅读位置**，回到上次定位前的 PDF 和页内位置。只记录最近一次跳转，建议保留原 PDF 标签页。
- 只有启用 MD 的 Note 便签在打开独立窗口时会自动添加 `#md-note`，可用它筛选长笔记。此标签不控制双击或 Markdown 模式。
- 带 `#md` 的批注支持即时渲染、仅源码和自动补全。通过阅读器保存原批注，不创建额外条目。若原 PDF 被关闭或正文在别处改动，注意窗口底部的保存提示，必要时先复制未保存的内容。
- 可点击独立窗口底部的 **保存** 立即提交。底部的“已保存”表示本机 Zotero 已确认正文，云同步进度由 Zotero 管理。
- 正常关闭时记住普通窗口的位置、宽度和高度。布局保存在本机，不随文库同步。

### 公式补全（1.2 开发版）

插件自带 LaTeX 和 Typst 规则。小窗与独立窗口在 MD 模式下默认启用，普通文本中不触发。旧版导入的配置不再读取。

| 输入 | 用途 |
| --- | --- |
| `mk`、`dm` | 在 Markdown 正文进入行内公式或独立公式，Tab 跳回正文 |
| `par` 后按 Tab、`par2`、`parn` | 一阶偏导、二阶偏导、可联动修改阶数的偏导 |
| `ddt`、`ddx`、`dv` | 对 t、x 求导和可填写的普通导数 |
| `dint`、`oint`、`iint`、`iiint` | 定积分、闭合积分、二重和三重积分 |
| `@a`、`@b`、`@W` | α、β、Ω |
| `//` 或 `ff` | 分式。按 Tab 从分子跳到分母，再按一次跳出公式模板 |
| `sq`、`sr`、`cb` | 根号、平方、立方 |
| `sum`、`int` | 带上下限的求和、积分 |
| `bra`、`ket`、`brk` | LaTeX 左矢、右矢、内积 |

在行首、中文或空格后输入 `mk` 或 `dm`，光标进入公式。英文单词、代码及已有公式中不触发。试输入 `mk` → `parn` → `2` → Tab → `f` → Tab → `x` → Tab → Tab。正文中会得到二阶偏导数，最后一次 Tab 回到公式外。

Tab 优先跳到下一个占位符。没有后续占位符时，可以从紧邻的右括号、`\right)`、`\rangle` 等结束符以及公式末尾跳出。输入分式、求和、积分或根号时，配对的圆括号和方括号会自动加上 `\left`、`\right`，也可以最后才补右括号。已有尺寸标记的括号不重复处理。

LaTeX 规则用于 `$…$` 和 `$$…$$`。Typst 规则用于行内 `typst:` 和 Typst 代码块中的数学区。输入触发词最后一个字符时展开。

打开 **设置 → Markdown 批注** 可关闭补全，或直接编辑两组规则。每行写触发词、空格和替换内容。用 `$0` 标记起点，按 Tab 依次跳到 `$1`、`$2`。例如：

```text
ff \frac{$0}{$1}$2
ket \lvert $0\rangle$1
parn \frac{\partial^{${0:n}} ${1:y}}{\partial ${2:x}^{$0}}$3
```

同编号占位符共享内容。上例的 `${0:n}` 默认选中 n，输入的新阶数同步写入分母的 `$0`。Tab 离开后停止联动。点击「保存规则」后立即生效。要重置某组规则，先点「填入默认规则」，再保存。设置仅存于本机，不通过 Zotero 或 WebDAV 同步。不会执行用户脚本。

#### LaTeX 自动输入

| 在公式里输入 | 结果 |
| --- | --- |
| `x12`、`@a2` | `x_{12}`、`\alpha_{2}` |
| `xhat3`、`xddot`、`xvec` | `\hat{x}_{3}`、`\ddot{x}`、`\vec{x}` |
| `3rt` | 三次根号，光标进入根号内 |
| `x12/y` | `\frac{x_{12}}{y}` |
| `a+b/c` | `a+\frac{b}{c}` |
| `(a+b(c+d))/2` | `\frac{a+b(c+d)}{2}` |

按单个 `/` 时，编辑器向前匹配括号，在顶层运算符或空白前停止。也可以选中同一行公式中的一段内容，再按 `/`。光标进入分母，Tab 跳出。公式开头仍可用 `//` 创建空分式。指数花括号内不自动转分式。自动下标和后缀也适用于常见希腊字母和嵌套修饰符，后缀包括 `hat`、`bar`、`vec`、`dot`、`ddot`、`tilde`、`bf`、`bb`、`bm`、`cal`。

#### 自定义正则

在设置中单独加一行 `re:([a-z])check \check{[[0]]}`，保存后输入 `xcheck` 会得到 `\check{x}`。捕获组从 `[[0]]` 开始，光标位置仍用 `$0`。正则按设置顺序优先匹配，其次是内置自动输入，最后是普通触发词。

正则自动匹配输入末尾，最多读取光标前 192 个字符。支持字符类、捕获组、单个字符或字符类上的一次 `+` 或 `*` 量词。分组重复、分支、前后查找和反向引用不支持。规则只在对应语言的公式区域触发。

### 调度与缓存

- 优先处理批注弹窗和文库右侧可见的选中批注。其他侧栏只处理进入可视区域的批注，滚动停止 120 毫秒后恢复后台调度。收到 Zotero 同步开始通知时暂停侧栏后台调度，结束后恢复。已启动的任务可以完成。
- 每个主窗口按需创建 1–2 个 Markdown / KaTeX Worker 和 1 个 Typst WASM Worker，空闲 60 秒后释放。相同源码合并计算，丢弃已失效的预览。界面按帧分批更新。
- 两个预览缓存仅在内存中保存，每个最多 128 项，按源码与结果的字符串长度另设上限。插件不把预览写回批注、PDF 或附件。源码仍由 Zotero 按原有设置同步。下载的 Typst 包缓存在本机配置目录，其他设备需单独下载。插件不更改 WebDAV 设置。

The offline CodeMirror bundle and dependency licenses are included. After editing `editor/`, run `npm ci`, `npm run build` and `node tests/editor.mjs`. Build with `python build.py` and install the generated beta XPI manually in Zotero 11. The beta shares the stable extension ID. Use a separate profile or reinstall the stable XPI to roll back.

## ⚠️ Maintenance Notice / 维护须知

> **Note**: This project was collaboratively developed by the repository owner and **Google DeepMind's Gemini** (via Antigravity). This project **may not be actively maintained** in the future. It is open-sourced under the **GPL-3.0 License** so that other open-source enthusiasts can freely modify, fork, and use it.
> 
> **注意**：本项目由仓库所有者与 **Google DeepMind 的 Gemini** (通过 Antigravity 架构) 结对编程开发完成。本项目**未来可能不会主动维护**。基于 **GPL-3.0 协议** 开源，欢迎其他热爱开源的朋友自由分叉（Fork）、修改和使用。

## Features / 功能特性

- **Markdown Rendering**: Natively renders markdown (headers, lists, bold, italics, etc.) inside Zotero PDF annotation comments.
- **KaTeX Math Support**: Renders LaTeX math equations `$$ ... $$` natively within Zotero, bypassing strict CSP limitations with an in-memory font loader.
- **Seamless Resize Sync**: Smart `ResizeObserver` breaks Zotero's rigid CSS locks, allowing smooth resizing of the preview box that expands the native Zotero popup.

- **原生 Markdown 渲染**：在 Zotero PDF 批注中直接渲染 Markdown（标题、列表、加粗、斜体等）。
- **KaTeX 数学公式支持**：支持 `$$ ... $$` 的 LaTeX 渲染，独创内存字体加载机制，完美绕过 Zotero 严格的 CSP 安全限制。
- **自适应缩放同步**：内置智能的 `ResizeObserver` 雷达，打破 Zotero 官方底层的 CSS 尺寸死锁，让预览框可以像原生源码框一样自由缩放并撑开外框。

## Typst 公式与包 / Typst and packages

在同一条批注中，原有的 `$...$`、`$$...$$` 仍交给 KaTeX。行内 Typst 使用带反引号的 `` `typst: alpha^2 + beta^2` ``，无需再写美元符号。多行代码块使用完整的 Typst 语法，每块独立编译。

Keep using KaTeX for dollar-delimited math. Use a code span with the prefix `typst:` for inline Typst math, or a fenced block for an independent Typst document.

````markdown
行内公式 `typst: sqrt(x^2 + y^2)`

```typst
$ mat(1, 2; 3, 4) $
```

```typst
#import "@preview/physica:0.9.5": *
$ pdv(f,x,y,[1,2]) $
```

```typst
#import "@preview/mitex:0.2.8": *
#mitex(`\frac{1}{2}`)
```
````

- 使用 [@jsfi/typst-wasm 0.1.0](https://www.npmjs.com/package/@jsfi/typst-wasm/v/0.1.0)（Typst 0.15.1），按需启动 Worker，在本地生成 SVG。无需安装 Typst。绑定脚本改为经典 Worker 格式，保留同步初始化。第三方许可见 `lib/typst/`。
- 离线内置 [physica 0.9.5](https://typst.app/universe/package/physica/) 和 [MiTeX 0.2.8](https://typst.app/universe/package/mitex/)。这两个版本首次使用也无需联网。
- 面向公式，仅预览第一页。内置 New Computer Modern Math 和 Libertinus Serif 常规字体，中文说明建议写在代码块外。编译出错或超过 10 秒时保留源码，悬停查看错误。批注中的原始 HTML 按文本处理。

### Typst Universe 自动下载与离线缓存

下面的例子会绘制一个圆。首次预览需要联网，插件会下载 CeTZ 0.4.2 和它用到的 oxifmt 1.0.0。之后即使重启 Zotero，也可以离线使用这两个版本。

````markdown
```typst
#import "@preview/cetz:0.4.2"
#cetz.canvas({
  import cetz.draw: *
  circle((0, 0), radius: 0.3)
})
```
````

- **加载顺序**为内置包、本地缓存、Typst Universe。使用完整的 `@preview/包名:主版本.次版本.修订号`。编译器遇到缺失的依赖时会继续下载并重试，直到编译成功或出现错误。不会预取未执行的分支，也不会自动升级。离线前请先在线预览需要使用的公式。
- **隐私**。自动下载默认开启。预览已启用 MD 的 Typst 批注时可能触发请求，包括共享文库中的批注。包下载只向 `https://packages.typst.org/preview/` 请求对应名称和版本的压缩包，不上传 PDF 或批注正文。包名可由 Typst 代码生成，处理不受信任的批注时建议先关闭自动下载。
- **仅离线模式**。在 Zotero 设置 → 高级 → 配置编辑器中，将布尔首选项 `extensions.zotero.mdAnnotations.autoDownload` 设为 `false`（如不存在可新建）。已缓存和内置的包仍可使用。恢复为 `true` 后重新打开批注可重试。
- **缓存位置**为 Zotero 配置文件夹下的 `zotero-md-annotations/packages/preview/`。每个版本保存为独立的 `.tar.gz` 文件，仅在内存中解压。缓存不会自动同步或清理。退出 Zotero 后可删除相应压缩包以释放空间。
- **限制**。仅支持明确指定版本的 `@preview` 包。单包下载上限 8 MiB，解压上限 32 MiB、4096 个文件，每个代码块最多补齐 24 个包。每次下载超时 20 秒，每轮编译超时 10 秒。依赖本机字体、外部文件或不兼容编译器版本的包仍可能无法渲染。失败时悬停源码查看原因。

Missing versioned `@preview` packages and their active dependencies are fetched from Typst Universe by default, when MD is enabled, including when previewing shared annotations. Archives persist under `zotero-md-annotations/packages/preview/` in your Zotero profile. Set the boolean preference `extensions.zotero.mdAnnotations.autoDownload` to `false` to use only cached and bundled packages. Package names and versions are visible to the registry.

## Installation / 安装使用

1. 运行 `python build.py` 构建本分支的测试版 XPI。建议使用独立配置测试。它会覆盖同一配置中的稳定版，回退时可手动重装 [v0.3.3](https://raw.githubusercontent.com/skq1998/zotero-md-annotations/release-assets/zotero-md-annotations-release_v0.3.3.xpi)。
2. Open Zotero, go to `Tools -> Add-ons`.
   打开 Zotero，进入 `工具 -> 附加组件`。
3. Click the gear icon and select `Install Add-on From File...`, then choose the downloaded `.xpi`.
   点击右上角齿轮图标，选择 `从文件安装附加组件...`，选择下载的 `.xpi` 文件即可。
4. Select MD for an annotation and click the text or a formula to edit in place. The expand icon changes the editor size.
   在 PDF 批注中先点 MD，再单击正文或公式编辑。

## Automatic updates / 自动更新

从 v0.3.3 起，Zotero 会根据自己的插件更新设置，定期读取本仓库的 [updates.json](https://raw.githubusercontent.com/skq1998/zotero-md-annotations/release-assets/updates.json)，检查兼容版本并校验安装包的 SHA-256。请在工具 → 插件 → 齿轮菜单中保持自动更新开启，也可选择「检查更新」。旧版的更新地址指向原作者仓库，无法自动切换到此通道。

更新需要能访问 raw.githubusercontent.com。插件自身不增加轮询或后台定时器。关闭 Typst 包下载不会关闭插件更新。

Starting with v0.3.3, the Zotero plugin manager handles updates from this fork. Install v0.3.3 or later manually once to switch from the old feed. Keep automatic plugin updates enabled in Zotero.

## Changelog / 更新日志

### v0.3.3
- 使用 Zotero 原生更新机制，发布稳定版时自动生成带有版本范围和 SHA-256 校验值的更新清单。

### v0.3.2
- 移除每 400 毫秒的全窗口扫描。阅读器加载时检查已有批注，之后按变化更新，避开 PDF 页面和文字层。
- 分帧处理批注列表，每批最多 12 条，目标耗时 6 毫秒。单条复杂公式仍可能超出这个时间。
- 仅在出现 KaTeX 公式时加载数学字体。重复的 Markdown 和 Typst 预览使用有容量限制的窗口内缓存，关闭窗口后释放。Typst 包仍保存在本地。

### v0.3.1
- 批注弹窗根据 KaTeX 块公式和 Typst 图片的实际宽度自动展开。阅读器空间不足时等比缩放，支持手动拖动右下角调整大小。
- 在带有「MD 预览」按钮的批注编辑器中隐藏选中文字时出现的富文本格式工具栏，保留文本选择和复制粘贴。

### v0.3.0
- 支持从 Typst Universe 按需下载指定版本及其依赖，缓存到 Zotero 配置文件夹，支持关闭联网。
- 新增包清单校验、损坏缓存重新下载和依赖回归测试。

### v0.2.0
- 支持 Zotero 11 的窗口生命周期与只读批注预览，保留原有最低版本要求。
- 新增离线 Typst 行内公式、代码块和包导入，保留 KaTeX 语法。

### v0.1.3 (2026-09-06)
- **修复 PDF 内批注弹窗（Popup）缩放与切换问题**：
  - 修复外部白色卡片容器不跟随内容缩放的 Bug：精确定位绝对定位的弹出层外壳容器，完全还原 0.1.2 的平滑拖拽缩放机制，使外部白色卡片（包括头部与底部）与内容同步扩展包裹。
  - 修复连续点击不同批注时的渲染与尺寸问题：引入微任务级即时重绘，解决上一个批注内容画面残留（闪烁）以及尺寸被前一个批注拉伸撑满全屏的问题。
- **修复主界面右侧边栏批注无法渲染的问题**：
  - 彻底解决 Zotero 7 主窗口 XHTML (`application/xhtml+xml`) 环境下由于 `<hr>`（分割线 `---`）、`<br>` 引起的 `NS_ERROR_DOM_SYNTAX_ERR` 严格 XML 解析报错。
  - 引入 `setSafeHTML` 安全节点导入机制与 `xhtmlOut` 规范，实现右侧条目面板与 PDF 阅读器内部完全一致的 Markdown 和 KaTeX 公式渲染体验。
  - 增强 `annotation-id` 整型识别与数据读取容错。
- **完善边栏卡片与样式体验**：
  - 保留 PDF 左侧边栏卡片的折叠展开机制与垂直缩放调节。
  - 新增 Markdown 表格的优雅边框、斑马纹与居中排版。
  - 优化公式水平滚动，杜绝超长公式溢出或截断。

### v0.1.2 (2026-09-05)
- 优化缩放手柄与动态双向尺寸同步（`ResizeObserver`），消除窗口跳变。
- 批注卡片打开时自动渲染已有内容（非空批注默认进入 MD 预览模式）。
- 限制批注最大高度，防止长文本无限纵向拉伸并提供滚动条。

## Build from Source / 从源码构建

Requirements: Python 3
环境要求: Python 3

```bash
git clone https://github.com/skq1998/zotero-md-annotations.git
cd zotero-md-annotations
python build.py
```

## Publishing / 发布

同步修改 `manifest.json` 中的版本，然后推送匹配的稳定版标签（格式为 `vX.Y.Z`）。GitHub Actions 构建并测试 XPI，检查标签、版本、插件 ID 和更新地址。GitHub Release 成功后，工作流将同一个安装包和更新清单一起提交到 `release-assets`。普通分支推送不会更新用户安装的插件。已发布版本不能覆盖或降级。

如需在本地验证清单生成，可将空临时目录或 `release-assets` 分支的本地工作树作为最后一个参数，运行 `python publish_update.py <xpi> <vX.Y.Z> <目录>`。该脚本仅写入本地文件，不执行推送。

## License / 开源协议
[GPL-3.0 License](./LICENSE)
