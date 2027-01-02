# Mathdown

在 Zotero 的批注、笔记和条目标题中使用 Markdown、LaTeX 和 Typst。原名 Zotero Markdown Annotations。

Markdown, LaTeX and Typst for Zotero annotations, notes and item titles. Formerly Zotero Markdown Annotations.

> 改名不影响使用。插件 ID、更新地址、设置和标签都没有变化，已安装的旧版会照常更新。安装包和仓库仍使用原来的文件名。
>
> The add-on ID, update address, settings and tags are unchanged, so installed versions update as usual. The package and repository keep their old names.

## v1.3.3-beta.1 · Zotero 11.x only

本版仅支持 Zotero 11。批注默认使用普通文本，可逐条启用 Markdown。

### 界面语言 / Interface language

界面跟随 Zotero 的语言设置，中文环境显示中文，其他语言显示英文。

The interface follows Zotero's language: Chinese for Chinese locales, English for all others. Annotations use plain text by default. Click M↓ or press Ctrl+M (also on macOS) to enable Markdown. Double-click an annotation to open a centered window or click the split icon in its popup to edit beside the PDF.

### PDF 弹窗编辑

- 弹窗高度随内容增减，最高 380px，更长的内容在框内滚动，也可以拖右下角放大。弹窗在批注上方时向上增高，不遮住原文。
- 打开已有批注时显示完整排版，点进正文后才在光标处显示源码。空批注打开即可输入。
- 在 PDF 中选中一条批注后，按 <kbd>Enter</kbd> 直接进入评论输入，不论弹窗是否已打开。侧栏打开时进入对应卡片。
- 列表中按 <kbd>Enter</kbd> 续下一项，空项按 <kbd>Enter</kbd> 退一级或结束列表，<kbd>Shift</kbd>+<kbd>Enter</kbd> 只换行，<kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd> 调整缩进。即时渲染和源码模式均会跳过代码块中的列表标记。
- <kbd>Ctrl/Cmd</kbd>+<kbd>B</kbd>、<kbd>I</kbd> 切换加粗、斜体。选中文字后按 `$`、`*` 或反引号，可在两侧加上该符号。

点击批注或展开阅读器侧栏卡片，点标题栏的 **M↓** 启用 Markdown。开启时记录 `#md`，关闭时记录 `#md-off`。写评论时也可以按 <kbd>Ctrl</kbd>+<kbd>M</kbd> 切换（macOS 同样用 Control 键，因为 ⌘M 是最小化窗口），光标留在原来的位置。评论带粗体、斜体等 Zotero 自带格式时，光标放到末尾。开关标签随 Zotero 同步，批注正文保持原样。

从 v1.1.0 升级时，已有 `#md` 的批注会继续渲染。以前依赖默认渲染、没有标签的批注会显示为普通文本，需要时点一次 M↓ 即可恢复排版。

启用 MD 后，PDF 小窗、右侧分栏和独立窗口默认进入 CodeMirror 6 即时渲染编辑模式。单区即时渲染模式下，点击公式或将光标移入标记内部可查看源码，光标移出后恢复排版。点「源码」可显示全部标记，再点一次「源码」切回即时渲染。两种模式共享选区和撤销历史。阅读器左侧选中批注后，单击评论正文或公式、按 <kbd>Enter</kbd> 或点「编辑」，即可在卡片内用同样的即时渲染编辑。按 <kbd>Esc</kbd>、点别处或点「预览」会保存并恢复排版。未选中的卡片用紧凑排版显示开头几行。同一条批注已在右侧分栏打开时，点击正文会聚焦分栏，避免两处同时修改。

- 即时渲染覆盖常见标题、粗体、斜体、删除线、链接文字、行内代码、LaTeX 公式、行内 Typst 和 Typst 代码块。表格等其他语法在编辑时保留源码，可在左栏查看完整预览。含缺失包的 Typst 内容可能触发下文说明的自动下载。
- 滚动当前 PDF 正文会自动关闭小弹窗。滚动编辑区、公式或另一分栏不会触发关闭。需要翻页对照时，可点 **分栏图标** 在右侧编辑。批注评论只保存源码。

### 草稿和保存

Markdown 小窗、分栏和独立窗口共用同一保存策略。输入时正文只在 CodeMirror 内存中更新，停笔约 2 秒或持续输入约 10 秒后提交。切回 PDF、切换批注、退出编辑、打开独立窗口或按 **Ctrl+S**（macOS 用 **⌘S**）会立即提交当前修改。保存前，文库仍显示上次提交的内容，程序崩溃可能导致内存中的修改丢失。

PDF 便签可以拖到其他页面。Zotero 原本会把便签挡在原页边缘。拖动时虚线框标出落点，停在阅读区上下边缘会自动滚动，松手后页码随之更新，可以撤销，按 Esc 取消。

批注被删除后，它的分栏或独立窗口会自动关闭。如果其中还有未保存的文字，窗口会保留并提示复制。

### 文库列表和右侧预览

在文库的 PDF 下展开批注，开启 Markdown 或带 `#md-note` 的 Note 优先显示第一个 Markdown 标题，找不到标题时取首个非空正文行。代码围栏和独立公式块不参与标题提取。标题后用淡色显示原 PDF 页码，例如 **量子光学与光场** · p. 198。仅调整列表显示，不改变批注正文、标签和同步内容。普通便签和高亮沿用原生显示。

选中一条或多条批注后，右侧原生卡片会显示 Markdown、LaTeX 和 Typst 预览。关闭 Markdown 的批注保留原文。页码、引文、标签和从批注创建笔记的操作仍由 Zotero 管理。右侧预览只读，不会把渲染内容写入文库。

### 区域高亮

Zotero 的高亮按选中的文字生成，遇到公式或复杂排版时形状常常不规整。选中阅读器工具栏的高亮工具，打开旁边的颜色菜单，勾选「区域高亮，不选文字」，然后直接拖动：

- **从文字上开始**：从一句话的开头拖到结尾，得到一整块颜色，行与行之间没有白缝。首行从起点开始，末行到终点为止，起止位置贴合最近的词边。
- **从空白处开始**：拖出一个矩形，适合公式、图表和扫描版 PDF。从分式等多层公式上开始时也画矩形。

画完立即显示手柄，可以直接调整，不用换成指针工具，也可以接着画下一段。按 Enter 写评论，按 Delete 删除，按 Ctrl/Cmd+Z 撤销，拖动中按 Esc 取消。以后要再调整，点一下高亮即可：

- 虚线框四边的方形手柄调整整体范围。拖动上下边时，首行、末行的缺口会跟着移动。松手后对齐附近的行和文字边缘。
- 开头和结尾的圆形手柄只在框内切出首行、末行的缺口，不会改变或超出虚线框。拖动时跟随鼠标，松手后滑到附近的行间和词边。开头的圆形手柄拖到最左、结尾的拖到最右，即可去掉缺口。
- 只有一行文字时没有圆形手柄，用左右两边的方形手柄调整开头和结尾。
- 手柄松手后默认对齐文字。按住 Ctrl（macOS 为 ⌘）松手则不对齐，停在哪里就是哪里。

其他说明：

- 只保存颜色和位置，不抓取原文。内容写在评论中，或双击侧栏的原文栏自行输入。
- 一次只能标记一页中的一栏，跨页或跨栏请分别标记。
- 按住 Alt 拖动仍按文字选择。部分 Linux 桌面会用 Alt 拖动窗口，此时可先取消勾选。
- 保存的是普通的 Zotero 高亮，可以同步，停用插件后仍能查看，只是没有这些手柄。
- 默认关闭，设置保存在本机，只用于 PDF。没有原文的批注无法按原文搜索，导出时也不含摘录。
- 下划线工具共用此设置，从文字上拖动时逐行画线。

调整高亮范围时，空的原文保持为空，手写了公式的原文也不会被重新抓取的文字覆盖。

To highlight without selecting text, pick the highlight tool, open its color menu, check **Highlight a region, without selecting text**, and drag. Starting on text marks one solid block from there to the pointer; starting on empty space draws a rectangle. Its handles appear at once: resize it, press Enter to write a comment, or go on with the next passage. Later, click the region to select it again. The square handles resize it. The round handles cut the first and last line inside that box and never move its sides. All handles follow the pointer and settle on the nearest line and word when released; hold Ctrl (Cmd on macOS) while releasing to leave them exactly where they are. Hold Alt to select text as usual.

### 高亮原文中的公式

PDF 只保存字符，摘录里的公式常会丢掉上下标和分式。在阅读器侧栏展开批注后双击高亮原文，用 Zotero 自带的编辑把公式改写成 `$…$`、`$$…$$` 或 `` `typst: …` ``，点到别处即可看到渲染结果。侧栏、右侧分栏、独立窗口和文库右侧预览都会显示，无需打开评论。

- 不需要为批注开启 Markdown，只要高亮或下划线的原文中写有公式就会显示。其他摘录保持原样。
- 插件只负责显示，不会改写原文。再次双击看到的仍是所写的源码。
- 修改后的原文由 Zotero 保存和同步，导出批注、从批注创建笔记时使用的也是修改后的文本。

To render formulas in highlighted text, double-click the text in the reader sidebar, and write them as `$…$`. This works without turning on Markdown for the annotation. The add-on never changes the text itself.

### 条目标题中的公式

标题中写成 `$…$`、`$$…$$` 或 `\(…\)` 的 LaTeX 公式会直接显示为公式，可与 Zotero 支持的 `<i>`、`<b>`、`<sub>`、`<sup>` 混用。条目列表、阅读器标签页和右侧面板顶部的标题都会渲染。

- 只改变显示，不改动条目数据。点击右侧面板顶部的标题会露出源码，可以直接编辑。
- 「信息」栏的标题字段始终显示源码。引用对话框、参考文献和导出仍使用原标题，Word 中不会出现渲染后的公式。
- `$5 to $10` 这样的金额和无法识别的公式保持原样。

LaTeX formulas in item titles are shown rendered in the item list, reader tabs and the item pane header. The stored title, citations and exports are unchanged.

### 拖到 Zotero 笔记

把开启 Markdown 的批注拖到 Zotero 笔记中，或用「添加到笔记」「从批注创建笔记」，评论中的 Markdown 和公式会转换为笔记自带的格式，直接显示渲染结果。

- `$…$` 和 `$$…$$` 成为 Zotero 笔记的公式，点击即可编辑。标题、列表、粗体、表格等也会保留格式。
- 笔记只支持 LaTeX。`` `typst: …` `` 和只含一条公式的 Typst 代码块会自动改写为 LaTeX。无法改写的内容，例如用 wicked 包画的 Wick 收缩，会以图片存入笔记。图片不能在笔记中编辑，并在笔记中独占一行，因此适合写成代码块。需要改动时请修改批注后重新拖入。
- 编译失败、群组文库不允许保存文件，或直接复制到其他程序时，无法改写的 Typst 保留源码。
- 高亮原文中写有公式时也会转换，与是否开启 Markdown 无关。Zotero 不允许引文中夹有公式，这样的引文会成为普通文字，仍可从后面的引用跳到该页。
- 转换只发生在加入笔记时。笔记和批注此后互不影响，停用插件后笔记中的公式仍会显示。已经在笔记中的源码不会改变。

图片存为白底黑字的 PNG，导出和在其他设备上查看都不受影响。安装本插件时，深色模式的笔记中会自动反色显示，存储的图片不变。

Annotations with Markdown turned on turn into formatted text and native formulas when added to a Zotero note. Typst formulas are rewritten as LaTeX where possible and stored as pictures otherwise.

### PDF 分栏和独立窗口

单击批注打开小窗，双击可编辑批注打开居中的独立窗口。点击小窗标题栏的分栏图标可在右侧编辑。阅读与笔记各自滚动。每个 PDF 标签页有自己的分栏。

拖动分隔线调整宽度，或聚焦分隔线后按左右方向键微调。双击分隔线恢复默认 40%。宽度比例保存在本机，不随文库同步。窄窗口会限制可用宽度。

点击分栏右上角的 ↗ 可将当前笔记移到独立窗口，点击 × 收起分栏。将 PDF 标签页移动到其他窗口时分栏会收起，可再次点击分栏图标打开。

- 点击分栏或独立窗口右上方的 **M↓** 或按 <kbd>Ctrl</kbd>+<kbd>M</kbd> 切换普通文本和 Markdown。图标高亮表示已开启，旁边的「源码」只切换显示方式。切换时会一起保存当前草稿和标签，保留光标与撤销历史，以及 `#md-note` 和其他标签。
- 关闭 Markdown 时，独立窗口可直接输入并保存普通文本，不启用公式渲染。
- 独立窗口左上角显示批注页码，顶部细线使用批注颜色，工具栏下方显示高亮原文。点击 **←** 记住当前 PDF 的页内位置并后退到批注，点击 **→** 前进到刚才的阅读位置。可以反复往返，每次后退都重新记录出发位置。跳转后焦点回到独立编辑窗口。每个窗口只在内存中保留最近一次出发位置。
- 在分栏或独立窗口中修改过的 Markdown 便签会自动添加 `#md-note`，可用它筛选长笔记。只打开不修改不会添加。此标签不控制双击或 Markdown 模式。
- 开启 Markdown 的批注支持即时渲染和仅源码。通过阅读器保存原批注，不创建额外条目。若原 PDF 被关闭或正文在别处改动，注意窗口底部的保存提示，必要时先复制未保存的内容。
- 有未保存的修改时，底部会出现 **保存** 按钮，点击可立即提交。底部的“已保存”表示本机 Zotero 已确认正文，云同步进度由 Zotero 管理。
- 关闭独立窗口时会先尝试保存。如果保存一直没有响应，再点一次关闭可跳过等待。可选择「继续编辑」，或先复制草稿，再点「放弃未保存的更改并关闭」。这不会撤回已提交给 Zotero 的修改。
- 正常关闭时记住窗口宽度和高度。新窗口在当前阅读器上居中。布局保存在本机，不随文库同步。

### 行号和光标

PDF 小窗不显示行号。独立窗口右上方的行号图标可以显示或隐藏行号，默认开启，当前行的行号会高亮。新开的独立窗口沿用本机上次选择，已打开的其他窗口保持原样。空行计数，自动折行不重复编号。多行公式渲染成一块时显示首行号，用上下键进入或点击展开后显示各行。行号不会写入批注。移动光标进入标题和行内公式时，已有预览会随选区一起更新。

开启诊断后，cursorFrame 和 cursorPaint 记录选区变化后到下一帧及绘制事件的时间，不包含按键进入编辑器前的延迟，不记录行列、具体按键或选区内容。

### 连续空行

修复 Zotero XHTML 编辑器中连续空行被当成同一光标位置的问题。诊断开启时，lineBreak 记录编辑器处理的换行，blankClick 和 blankCaretMismatch 分别表示空行单击时光标匹配或不匹配。均不记录行号或正文。

### 本机性能诊断

1. 双击 PDF 批注打开独立窗口，在右上角「⋯」菜单中点「开启诊断」。默认关闭，只记录这个窗口。
2. 正常编辑一两分钟。建议试试中文输入、公式、停笔自动保存，再切到「源码」输入一段。切回 PDF 时暂停长帧统计。
3. 点「导出 JSON」自动停止并选择保存位置。也可以先点「停止诊断」再导出。取消保存后可以重试。重新诊断或关闭窗口会清空上次记录，请先导出。

记录只在内存中保留最近 20,000 条事件，覆盖数量见 dropped。插件不会上传数据，也不写入批注、PDF 或同步目录。导出文件含插件与 Zotero 版本、操作系统类型、相对时间、编辑模式和统计，不含正文、输入内容、文献标题、文件路径或条目标识。输入时间可能反映打字节奏，请按需分享。

- events 的 at 和 ms 分别表示相对开始时间和耗时（毫秒）。summary 按模式和事件列出次数、中位数、P95 和最大值。live、source、plain 对应即时预览、仅源码和普通文本。
- inputFrame / imeFrame 从 input 事件到下一帧回调。inputPaint / imePaint 到其后首个窗口绘制事件，近似反映显示延迟，不包含输入事件前的等待。compositionStart / compositionEnd 标记输入法组词边界。
- longFrame 为超过 50 ms 的前台帧间隔。geometry 仅标记 CodeMirror 报告布局变化的时刻，不测量浏览器重排耗时。preview 是同步预览更新耗时。latex / typst 从组件请求到内容插入，包含队列等待，未重新渲染的复用组件不计入。
- saveSubmit 表示同步提交时间，saveConfirmed 包含等待本机保存确认的轮询间隔，不代表云同步或纯数据库写入时间。saveError / saveTimeout / formulaError 只记录事件，不导出错误原文。

### 局部预览更新

编辑文字时，插件会保留未受影响的 Markdown 样式和公式。移动光标时只检查原选区和新选区所在的语法块。修改代码围栏等可能影响后文的标记时，更新范围会相应扩大。每个编辑器最多在内存中保留 16 个已移出视图的公式节点，方便再次显示。自动保存时机不变。

### 基础编辑与预览

中文输入法组词期间暂停自动提交和即时预览刷新，确认输入后再恢复。普通连续输入合并预览更新，完成公式或移动光标会优先刷新。仅源码模式跳过 Markdown 解析。草稿和渲染结果均不写入额外的本地缓存文件。

### 公式输入法 / Input method in math

在 Markdown 批注里，点击已渲染的公式，或用方向键把光标移入公式，就能直接输入英文字母。移回正文或离开编辑器时恢复原输入法。**默认开启**，可以在 **设置 → Mathdown → 进入公式时自动切换到英文输入** 关闭。这个开关独立于公式补全。

例如，使用中文输入法编辑 `波函数 $\psi$ 的演化`，光标进入两个 `$` 之间时切换到英文，移到右侧的「的」字前恢复中文。手动更换输入源后，退出公式时会保留新的选择。

- 适用于弹窗、左侧批注栏、右侧分栏和独立窗口的即时预览与源码模式。支持 LaTeX 行内与独立公式、行内 Typst 和 Typst 代码块的数学区。
- 普通文本批注、只读预览、一般代码、LaTeX 的 `\text{…}`、Typst 的字符串及注释保持原输入法。中文组词时等待候选词确认。
- 设置只保存在本机。输入法切换不写入批注，不向系统命令传递批注内容。系统没有可用接口时仍可手动切换。

| 系统 | 使用的输入源 |
| --- | --- |
| Linux | Fcitx 5 或 Fcitx 4 暂时关闭输入法，使用当前组的默认键盘。IBus 使用 `xkb:us::eng`。Zotero 需要能运行对应的 `fcitx5-remote`、`fcitx-remote` 或 `ibus`，沙盒安装的 Zotero 可能无法访问这些工具。 |
| macOS | 由系统选择最近用过的、支持 ASCII 的输入源，例如 ABC。 |
| Windows | 优先使用已安装的英文键盘。只有中文输入法时，尝试通过系统 IMM 接口切换到半角英文。部分输入法不支持这一操作，可在系统中添加英文键盘。 |

Mathdown temporarily switches to Latin input in LaTeX and Typst math and restores the previous input method when you leave. This is on by default and independent of snippet expansion. Turn it off under **Settings → Mathdown → Switch to Latin input in math**. Linux needs a working Fcitx 5, Fcitx 4 or IBus command in Zotero's PATH. On Windows, add an English keyboard if your IME does not support switching modes. On macOS, enable an ASCII-capable input source such as ABC.

### 公式补全 / Math completion

**默认关闭**。先将一条批注切换到 Markdown。在 **设置 → Mathdown** 开启公式补全，或在右侧分栏、独立窗口点标题栏的 **√x**。此开关对批注弹窗、左侧批注栏、右侧分栏和独立窗口的 Markdown 编辑器一起生效。普通文本、只读预览和输入法组词期间不展开快捷词。

| 在分栏或独立窗口中 | 操作 |
| --- | --- |
| 切换补全并接着写 | 点 **√x** 或按 <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>，保留选区、草稿和撤销记录 |
| 查找快捷词 | 点 **更多 → 查快捷词** 或按 <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>H</kbd>，搜索触发词、公式代码或「根号」「偏导」等名称 |
| 继续编辑 | 在速查窗口按 <kbd>Esc</kbd> 回到刚才的选区 |

Math completion is off by default. In a Markdown annotation, click **√x** in the split or detached editor. Type `mk`, then `ff`, and use Tab to fill the numerator and denominator. Choose **More → Look up snippets** to search the active rules. Esc returns to your selection.

| 输入 | 用途 |
| --- | --- |
| `mk`、`dm` | 在 Markdown 正文进入行内公式或独立公式，Tab 跳回正文 |
| `par` 后按 Tab、`par2`、`parn` | 一阶偏导、二阶偏导、可联动修改阶数的偏导 |
| `ddt`、`ddx`、`dv` | 对 t、x 求导和可填写的普通导数 |
| `dint`、`oint`、`iint`、`iiint` | 定积分、闭合积分、二重和三重积分 |
| `@a`、`@b`、`@W` | α、β、Ω |
| `x12`、`@a2` | 自动生成下标 `x_{12}`、`\alpha_{2}` |
| `(a+b)/` 或选中 `a+b` 按 `/` | 把已有表达式放入分子，光标进入分母。前面的求和、积分、极限连同上下限留在分式外 |
| `xhat`、`xbar`、`xvec` | 给前一个变量加帽、横线或箭头，保留已有下标 |
| `//` 或 `ff` | 空分式，`a//` 得到 a 后面接一个空分式。按 Tab 从分子跳到分母，再按一次跳出公式模板 |
| `sq`、`sr`、`cb` | 根号、平方、立方 |
| `sum`、`int` | 带上下限的求和、积分 |
| `bra`、`ket`、`brk` | 左矢、右矢、内积。跳出后可以直接接字母，空格会自动补上 |
| `hbar`、`adag`、`otimes` | ℏ、a†、⊗。`oplus`、`times`、`approx`、`propto`、`cdot`、`infty` 也可直接打名字 |

在行首、中文或空格后输入 `mk` 或 `dm`，光标进入公式。英文单词、代码及已有公式中不触发。试输入 `mk` → `parn` → `2` → Tab → `f` → Tab → `x` → Tab → Tab。正文中会得到二阶偏导数，最后一次 Tab 回到公式外。

如果想保留刚输入的快捷词，展开后立即按 <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Z</kbd>，即可恢复完整的触发词。重做后光标会回到公式内，模板的联动字段和 Tab 顺序也会恢复。粘贴一段公式时不会触发自动补全。

开启「公式入口」后，用中文输入法也能直接写公式。连打两个 `¥` 变成 `$|$`（`|` 是光标），连打四个变成 `$$|$$`。写完后在末尾再打一个 `¥` 跳出公式。半角 ¥ 和全角 ￥ 都可用。单个 `¥`、代码里的 `¥` 不变，按 Ctrl/Cmd+Z 可以恢复成原来的 `¥¥`。

Tab 优先跳到下一个占位符。没有后续占位符时，可以从紧邻的右括号、`\right)`、`\rangle` 等结束符以及公式末尾跳出。输入分式、求和、积分或根号时，配对的圆括号和方括号会自动加上 `\left`、`\right`，也可以最后才补右括号。已有尺寸标记的括号不重复处理。

上下标里的名称保持原样，例如 `H__` 后打 `int` 得到 `H_{int}`，不会变成积分号。下标里确实需要积分号时，直接写 `\int`。

LaTeX 规则用于 `$…$` 和 `$$…$$`。Typst 规则用于行内 `typst:` 和 Typst 代码块中的数学区。两种语言都可输入希腊字母、偏导、积分和量子态。

默认规则参考了 Gilles Castel 的[课堂笔记做法](https://castel.dev/post/lecture-notes-1/)和他公开的[规则文件](https://github.com/gillescastel/latex-snippets)，例如 `RR` → `\mathbb{R}`、`inn` → `\in`、`pmat` → 矩阵、`case` → 分段函数、`invs` → `^{-1}`。

默认规则在 [skq-snippet](https://github.com/skq1998/skq-snippet) 里维护，供多个编辑器共用。插件打包时带上固定的一份，不会联网下载。要更新，在那边改好规则后运行 `python3 -B update_rules.py <skq-snippet 目录>`，再运行 `npm test`。

#### 自己写规则 / Write your own rules

在 **设置 → Mathdown** 展开「快捷词规则」。编辑框里只放你自己的规则，默认规则照常生效，可以在「查看默认规则」里查阅。写法与 [UltiSnips](https://github.com/SirVer/ultisnips) 相同，现成的规则可以直接粘贴：

```text
# 注释
context "math()"
snippet mat "matrix" wA
\begin{pmatrix} $1 \end{pmatrix}$0
endsnippet
```

| 写法 | 含义 |
| --- | --- |
| `A` | 打完就展开。不写则按 Tab 展开 |
| `i` / `w` / `b` | 前面可以紧挨字母 / 前面不能是字母或数字 / 只在行首。都不写则前面必须是空格或开头 |
| `r` | 触发词是正则，写在引号里。`` `!p snip.rv = match.group(1)` `` 代表第一个括号里的内容 |
| `context "math()"` | 下一条规则只在公式里生效。不写则正文里也生效 |
| `priority 10` | 后面的规则同时匹配时，数字大的优先。相同时较长的触发词优先 |
| `$1`、`$2`、`$0` | 按 Tab 依次到达的位置，`$0` 是最后一处 |
| `${1:n}` | 带默认值的位置。其他 `$1` 跟着它一起改 |
| `${VISUAL}` | 选中文字后直接输入触发词，原来选中的文字放到这里 |
| `clearsnippets sum` | 关掉默认规则 `sum`。后面不写触发词则关掉全部默认规则 |

替换内容可以有多行。在 `$…$` 里会自动合成一行，避免公式断开。替换内容里的 `\\`、`\{`、`\$` 分别表示 `\`、`{`、`$`，所以要输出 `\{` 请写 `\\{`。

简单的规则可以写成一行：触发词、空格、替换内容。它只在公式里生效，打完就展开。注意这种写法里 Tab 从 `$0` 开始，编号最大的是最后一处：

```text
ff \dfrac{$0}{$1}$2
parn \frac{\partial^{${0:n}} ${1:y}}{\partial ${2:x}^{$0}}$3
re:([a-z])check \check{[[0]]}
```

同名的规则会替换默认规则。规则里的代码不会运行：含 Python、shell、文本变换或过于复杂的正则的规则会被跳过，保存时列出行号。1.2.1 及更早版本保存的规则会自动转换，只留下你改过的部分。

点击「保存规则」后立即生效，保存前可以点「放弃修改」。「恢复默认」清空你自己的规则。每种语言最多 512 条规则，其中正则最多 64 条。设置仅存于本机，不通过 Zotero 或 WebDAV 同步。

The defaults include many shortcuts from Gilles Castel's [lecture notes setup](https://castel.dev/post/lecture-notes-1/) and his published [snippets](https://github.com/gillescastel/latex-snippets), such as `RR`, `inn`, `pmat`, `case` and `invs`.

The defaults are maintained in [skq-snippet](https://github.com/skq1998/skq-snippet), which several editors share. The add-on bundles a fixed copy and never downloads rules. To update it, run `python3 -B update_rules.py <skq-snippet folder>`, then `npm test`.

To add your own, open **Settings → Mathdown → Snippet rules**. Write only your own rules there. The defaults stay active underneath, and **Show default rules** lists them. The format is that of [UltiSnips](https://github.com/SirVer/ultisnips), so you can paste existing snippets:

```text
# A comment
context "math()"
snippet mat "matrix" wA
\begin{pmatrix} $1 \end{pmatrix}$0
endsnippet
```

| Syntax | Meaning |
| --- | --- |
| `A` | Expands as soon as it is typed. Without it, press Tab |
| `i` / `w` / `b` | May follow a letter directly / may not follow a letter or digit / only at the start of a line. With none of these, a space or the start must come before it |
| `r` | The trigger is a pattern in quotes. `` `!p snip.rv = match.group(1)` `` stands for the text in the first parentheses |
| `context "math()"` | The next rule works only in math. Without it, the rule also works in text |
| `priority 10` | Applies to the rules that follow. The higher number wins, then the longer trigger |
| `$1`, `$2`, `$0` | Places Tab visits in order. `$0` is the last one |
| `${1:n}` | A place with default text. Every other `$1` changes with it |
| `${VISUAL}` | Select text and type the trigger. The selected text goes here |
| `clearsnippets sum` | Turns off the default rule `sum`. Without a trigger, turns off all defaults |

An expansion may span several lines. Inside `$…$` they are joined into one, which keeps the formula intact. In an expansion, `\\`, `\{` and `\$` stand for `\`, `{` and `$`, so write `\\{` to get `\{`.

A simple rule fits on one line: trigger, space, expansion. It works in math and expands at once. In this short form Tab starts at `$0`, and the highest number comes last:

```text
ff \dfrac{$0}{$1}$2
re:([a-z])check \check{[[0]]}
```

A rule with the same trigger replaces the default. Code in a rule never runs. Rules that need Python, shell commands, text transformations or complex patterns are skipped, and their line numbers are shown when you save. Rules saved by version 1.2.1 or earlier are converted automatically, keeping only your changes. Each language allows up to 512 rules, 64 of them patterns. Rules stay on this device and are not synced.

### 调度与缓存

- 优先处理批注弹窗和文库右侧可见的选中批注。其他侧栏只处理进入可视区域的批注，滚动停止 120 毫秒后恢复后台调度。收到 Zotero 同步开始通知时暂停侧栏后台调度，结束后恢复。已启动的任务可以完成。
- 每个主窗口按需创建 1–2 个 Markdown / KaTeX Worker 和 1 个 Typst WASM Worker，空闲 60 秒后释放。相同源码合并计算，丢弃已失效的预览。界面按帧分批更新。
- 两个预览缓存仅在内存中保存，每个最多 128 项，按源码与结果的字符串长度另设上限。插件不把预览写回批注、PDF 或附件。源码仍由 Zotero 按原有设置同步。下载的 Typst 包缓存在本机配置目录，其他设备需单独下载。插件不更改 WebDAV 设置。

The offline CodeMirror bundle and dependency licenses are included. Run `npm ci` once, then `npm test` to rebuild the editor, package the XPI and run the offline tests with Node.js and Python 3. Use `python3 -B tests/check.py` to verify an existing build without repackaging it. The [latest stable release](https://github.com/skq1998/zotero-md-annotations/releases/latest) has a separate download.

在 Linux 上可运行 `python3 -B tests/zotero11.py /path/to/zotero` 实测已构建的 XPI。脚本启动独立的 Zotero 11 进程，使用临时配置、空资料库和生成的 PDF，检查输入法切换、分栏开关、联动占位符、中文组词、Tab 跳转、自动保存和预览后的数据库源码。测试会模拟输入法命令，避免改动桌面的实际输入源。可在命令末尾追加 `fcitx5-remote`（默认）、`fcitx-remote` 或 `ibus`。完成后自动清理临时目录。各平台的手动检查见 [批注回归测试](tests/popup.md)。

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

## physics 常用命令 / physics commands

`$…$`、`$$…$$` 和条目标题中的 LaTeX 公式可以直接使用 [physics](https://ctan.org/pkg/physics) 宏包的常用命令，写法与它和 [physics-patch](https://ctan.org/pkg/physics-patch) 相同，无需加载宏包。

| 类别 | 命令 |
| --- | --- |
| 微分、导数 | `\dd{x}`、`\dv{f}{x}`、`\dv[2]{f}{x}`、`\pdv{f}{x}{y}`、`\fdv{F}{g}`、`\var{F}` |
| 括号 | `\qty(…)`、`\qty[…]`、`\qty{…}`、`\abs{x}`、`\norm{x}`、`\eval{x}_0^1`、`\order{x^2}`、`\comm{A}{B}`、`\acomm{A}{B}`、`\pb{A}{B}` |
| 狄拉克符号 | `\braket{a}{b}`、`\ip{a}{b}`、`\ketbra{a}{b}`、`\dyad{a}`、`\ev{A}{\psi}`、`\mel{n}{A}{m}` |
| 矢量 | `\vb{a}`、`\va{a}`、`\vu{a}`、`\vdot`、`\cross`、`\grad`、`\divg`、`\curl`、`\laplacian` |
| 矩阵、算符 | `\mqty(a&b\\c&d)`、`\pmqty{…}`、`\bmqty{…}`、`\mdet{…}`、`\smqty(…)`、`\tr`、`\Tr`、`\rank`、`\Res`、`\pv` |
| 文字 | `\qq{if}`、`\qif`、`\qand`、`\qfor` 等 |

- 批注保留你输入的源码。加入 Zotero 笔记时，这些命令会改写为标准 LaTeX，因为笔记不认识它们。
- KaTeX 已有的命令不变：`\div` 仍是除号，散度用 `\divg`；`\braket{a|b}`、`\bra`、`\ket`、`\sin` 等照旧。
- 你自己定义的同名命令优先。
- 暂不支持 `\imat`、`\dmat`、`\xmat` 等自动生成矩阵的命令。Typst 公式请使用下面的 `physica` 包。

Common commands of the LaTeX package physics work in dollar-delimited math and item titles without loading a package. They are rewritten as standard LaTeX when an annotation is added to a Zotero note. Commands that KaTeX already has keep their meaning, so `\div` is still the division sign and `\divg` is the divergence.

## 自定义 LaTeX 命令 / Custom LaTeX commands

在「设置 → Mathdown → 自定义 LaTeX 命令」中写下自己的命令，所有批注和条目标题的 LaTeX 公式都可以使用。可以从 `.tex` 文件中复制定义，保存后已打开的批注会立即更新。

```latex
\newcommand{\Hil}{\mathcal{H}}
\newcommand{\avg}[1]{\left\langle #1 \right\rangle}
\renewcommand{\vec}[1]{\boldsymbol{#1}}
\DeclareMathOperator{\Var}{Var}
```

- 支持 `\newcommand`、`\renewcommand`、`\providecommand`（可带参数和一个默认值）、`\def`、`\let` 和 `\DeclareMathOperator`。用 `%` 写注释。其他内容会提示行号，不会保存。
- 公式内部自己写的 `\newcommand` 只在这条公式中有效，并优先于设置中的同名命令。
- 加入 Zotero 笔记时会展开为标准 LaTeX，停用插件后仍能显示。已有笔记不会随定义改变。
- 定义仅保存在本机。在没有这些定义的设备上，批注中的自定义命令会显示为错误，请把定义一并复制过去。

Define your own commands under Settings → Mathdown → Custom LaTeX commands and use them in LaTeX formulas in all annotations and item titles. You can paste definitions from a `.tex` file. They are stored on this device only and expanded to standard LaTeX when an annotation is added to a Zotero note.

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
- **隐私**。自动下载默认开启。预览含 Typst 的批注时可能触发请求，包括共享文库中的批注。包下载只向 `https://packages.typst.org/preview/` 请求对应名称和版本的压缩包，不上传 PDF 或批注正文。包名可由 Typst 代码生成，处理不受信任的批注时建议先关闭自动下载。
- **仅离线模式**。在 Zotero 设置 → 高级 → 配置编辑器中，将布尔首选项 `extensions.zotero.mdAnnotations.autoDownload` 设为 `false`（如不存在可新建）。已缓存和内置的包仍可使用。恢复为 `true` 后重新打开批注可重试。
- **缓存位置**为 Zotero 配置文件夹下的 `zotero-md-annotations/packages/preview/`。每个版本保存为独立的 `.tar.gz` 文件，仅在内存中解压。缓存不会自动同步或清理。退出 Zotero 后可删除相应压缩包以释放空间。
- **限制**。仅支持明确指定版本的 `@preview` 包。单包下载上限 8 MiB，解压上限 32 MiB、4096 个文件，每个代码块最多补齐 24 个包。每次下载超时 20 秒，每轮编译超时 10 秒。依赖本机字体、外部文件或不兼容编译器版本的包仍可能无法渲染。失败时悬停源码查看原因。

Missing versioned `@preview` packages and their active dependencies are fetched from Typst Universe by default, when MD is enabled, including when previewing shared annotations. Archives persist under `zotero-md-annotations/packages/preview/` in your Zotero profile. Set the boolean preference `extensions.zotero.mdAnnotations.autoDownload` to `false` to use only cached and bundled packages. Package names and versions are visible to the registry.

## Installation / 安装使用

1. 从 [GitHub Releases](https://github.com/skq1998/zotero-md-annotations/releases/latest) 下载 XPI 安装包。Zotero 8–10 用户请继续使用 [v0.3.3](https://github.com/skq1998/zotero-md-annotations/releases/tag/v0.3.3)。
2. Open Zotero, go to `Tools -> Add-ons`.
   打开 Zotero，进入 `工具 -> 附加组件`。
3. Click the gear icon and select `Install Add-on From File...`, then choose the downloaded `.xpi`.
   点击右上角齿轮图标，选择 `从文件安装附加组件...`，选择下载的 `.xpi` 文件即可。
4. Select an annotation and click the text or a formula to edit in place. The split icon opens the right pane.
   在 PDF 批注中单击正文或公式即可编辑。

## Automatic updates / 自动更新

从 v0.3.3 起，Zotero 会根据自己的插件更新设置，定期读取本仓库的 [updates.json](https://raw.githubusercontent.com/skq1998/zotero-md-annotations/release-assets/updates.json)，检查兼容版本并校验安装包的 SHA-256。请在工具 → 插件 → 齿轮菜单中保持自动更新开启，也可选择「检查更新」。旧版的更新地址指向原作者仓库，无法自动切换到此通道。

更新需要能访问 raw.githubusercontent.com。插件自身不增加轮询或后台定时器。关闭 Typst 包下载不会关闭插件更新。

Starting with v0.3.3, the Zotero plugin manager handles updates from this fork. Install v0.3.3 or later manually once to switch from the old feed. Keep automatic plugin updates enabled in Zotero.

## Changelog / 更新日志

### v1.3.3-beta.1

- 画完区域高亮后可直接调整手柄。选中批注按 Enter 即可写评论，输入法组词期间不会抢走焦点。
- Ctrl+M 切换 Markdown。普通文本切换时保留光标位置，包括文首和空行。macOS 同样使用 Control+M。
- 修复公式补全时右定界符与字母粘连、求和后分式范围错误和上下标误展开等问题。新增 hbar、dag、otimes 等快捷词。

### v1.3.2

- 区域高亮的方块调整外框，圆点只调整框内的首尾缺口。单行高亮隐藏圆点。
- 松手时默认吸附到文字。按住 Ctrl（macOS 用 ⌘）松手可保留自由定位。
- 修复首尾缺口相碰后保存零高度矩形、导致手柄消失的问题。

### v1.3.1

- 支持常用 physics 命令。在「设置 → Mathdown」中可定义全局 LaTeX 命令，保存后已打开的公式自动刷新。
- 使用 KaTeX 内置字体修正重音位置，修复批注栏公式中 `\text` 文字和编号发灰的问题。
- 高亮原文中的公式可独立于评论的 MD 开关渲染。过滤转义美元符号、普通代码和不完整的公式分隔符。
- 区域高亮的首尾手柄可连续上下拖动，松手后吸附到文字。拖动时复用所在栏的行布局，并遵循系统的减少动态效果设置。

### v1.3.0

- 从 skq-snippet 打包 LaTeX 和 Typst 规则，离线可用。支持 UltiSnips 格式的常用语法、嵌套占位符和选区替换。
- 自定义规则叠加在默认规则上。同名规则可改成按 Tab 展开，Tab 优先展开触发词，再跳到下一个字段。
- 自动转换旧配置。保存新版规则后，v1.2.1 无法读取新增的块语法，回退前建议复制自己的规则。
- 按触发键筛选候选规则，避免在普通正文中遍历所有公式快捷词。

### v1.2.1

- 在 Markdown 批注中，光标进入 LaTeX 或 Typst 公式时自动切换到英文输入，回到正文或离开编辑器时恢复原输入法。这个功能默认开启，可在「设置 → Mathdown」单独关闭。
- 支持 Linux 的 Fcitx 和 IBus、macOS 的 ASCII 输入源及 Windows 的英文键盘。只有中文输入法的 Windows 系统会尝试使用输入法自带的半角英文模式。
- 在 LaTeX 文本参数、Typst 字符串和注释中保留正文输入法。中文组词时等待候选词确认，避免打断输入。
- 修复金额和公式同一行时可能误触发补全、影响下一行公式识别的问题。

### v1.2.0

- 新增可选的 LaTeX 和 Typst 公式补全，默认关闭。在「设置 → Mathdown」或分栏、独立窗口的 **√x** 开启后，所有 Markdown 批注编辑器都可使用。
- 输入 `mk` 或 `¥¥` 进入行内公式，输入 `dm` 或 `¥¥¥¥` 进入独立公式，也支持全角 `￥`。提供自动下标、分式、后缀修饰、括号大小调整、微积分和量子态模板。
- 模板标出当前字段、联动位置和下一个输入位置。用 Tab 跳转，撤销可恢复完整触发词，重做会恢复光标与联动字段。中文输入法确认候选词后再更新联动内容。
- 可按触发词、公式代码或中英文名称查找快捷词。LaTeX 和 Typst 规则可分别编辑、校验和恢复默认值，支持受限正则表达式。自定义规则只保存在本机。

### v1.1.5

- PDF 便签可跨页拖动，支持落点预览、边缘自动滚动、Esc 取消和撤销。普通文本和 Markdown 便签均可使用，分栏和独立窗口会同步显示新页码。
- 删除批注或将其移入回收站时，对应的分栏或独立窗口会自动关闭。若仍有未保存的内容，编辑器会保留草稿并提示复制。
- 修复在 PDF 加载途中启用插件时，当前标签页的 Markdown 功能可能失效的问题。

### v1.1.4

- 阅读器左侧栏支持在批注卡片内即时编辑 Markdown。选中卡片后单击正文或公式、按 Enter 或点「编辑」即可开始。按 Esc、点「预览」或切换批注时保存并恢复预览。
- 收起的卡片使用更紧凑的排版，方便查看标题和行内公式。普通文本继续使用 Zotero 原生编辑框。
- 拖动区域高亮端点时，端点横向跟随鼠标，松手后再对齐文字边缘。拖动期间仅重绘当前页，每帧最多一次。

### v1.1.3

- 修复 PDF 批注开启 Markdown 后箭头横向偏移的问题。弹窗在页面边缘让出空间时，箭头仍指向原来的位置。
- 修复即时预览和源码模式中右下角手柄无法稳定调整弹窗大小的问题，支持反复拖动放大和缩小。
- 将手柄缩小至 12 × 12 像素，保留 16 × 16 像素的拖动区域。

### v1.1.2

- PDF 批注弹窗随内容增高，达到 380 px 后可滚动，也可手动调整大小。打开时显示完整预览，空白 Markdown 批注可直接输入。
- Markdown 列表中按 Enter 续写，空列表项按 Enter 退一级或结束列表。Shift+Enter 换行，Tab 和 Shift+Tab 调整缩进。
- Ctrl/Cmd+B 和 Ctrl/Cmd+I 切换粗体和斜体。选中文字后输入美元符号、星号或反引号即可包裹选区。
- 修复即时预览和源码模式下代码块、Typst 块和块级公式中的列表误判，避免回车或缩进时意外改写源码。

### v1.1.1

- 插件更名为 Mathdown，插件 ID 和更新地址不变。
- 批注默认恢复为普通文本。未添加标签的旧批注可点 M↓ 开启 Markdown。
- 双击 PDF 批注打开居中的独立编辑窗口。窗口记忆上次的宽高。
- 单击批注后，点击小窗标题栏的分栏按钮，可在 PDF 右侧编辑。
- 文库列表、阅读器标签页和右侧面板顶部支持显示条目标题中的 LaTeX 公式。点击右侧标题可编辑源码，引用和导出仍使用原标题。

### v1.1.0

普通批注默认开启 Markdown，无需批量添加标签。点击标题栏的 M↓ 可单独关闭，状态通过 `#md-off` 同步。使用 Zotero 原生富文本格式的评论默认保留原样。建议在所有设备上一起升级。

- 双击 PDF 批注，在右侧分栏编辑。拖动分隔线调节宽度，点击 ↗ 转到独立窗口。
- 小窗、分栏和独立窗口默认即时渲染，点「源码」切换。左侧批注栏保留「编辑 / 预览」。
- 高亮原文中的公式可自动刷新。区域高亮可从颜色菜单开启，适合公式、图表和扫描件。
- 将批注添加到 Zotero 原生笔记时，支持转换 Markdown 和公式。部分 Typst 内容会作为图片附件保存，占用附件同步空间。

### v1.0.0

- 仅支持 Zotero 11。如批注显示源码，请点击标题栏的 **M↓** 图标。
- 新增 CodeMirror 6 即时渲染、独立编辑窗口、行号、批注定位和中英文界面。
- 支持高亮原文中的公式，改进 Markdown 源码保留、编辑焦点和跨窗口移动。
- 合并连续编辑的保存请求，按需渲染并在内存中缓存预览。Typst 包保留本机缓存。

### v0.3.3
- 使用 Zotero 原生更新机制，发布稳定版时自动生成带有版本范围和 SHA-256 校验值的更新清单。

### v0.3.2
- 移除每 400 毫秒的全窗口扫描。阅读器加载时检查已有批注，之后按变化更新，避开 PDF 页面和文字层。
- 分帧处理批注列表，每批最多 12 条，目标耗时 6 毫秒。单条复杂公式仍可能超出这个时间。
- 仅在出现 KaTeX 公式时加载数学字体。重复的 Markdown 和 Typst 预览使用有容量限制的窗口内缓存，关闭窗口后释放。Typst 包仍保存在本地。

### v0.3.1
- 批注弹窗根据 KaTeX 块公式和 Typst 图片的实际宽度自动展开。阅读器空间不足时等比缩放，支持手动拖动右下角调整大小。
- 在开启 Markdown 的批注编辑器中隐藏选中文字时出现的富文本格式工具栏，保留文本选择和复制粘贴。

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
