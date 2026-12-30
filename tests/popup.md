# Zotero 11 PDF 批注弹窗回归测试

1. 在 PDF 中新建批注，将以下内容粘贴为评论并保存。关闭阅读器侧栏，点击批注。
2. 确认四行公式完整显示，弹窗左右边缘在阅读区域内，底部没有横向滚动条。
3. 缩窄阅读区域至约 320 像素，确认公式等比缩小。重新加宽后确认公式恢复。
4. 点击四角展开图标（放大编辑），确认弹窗在当前阅读区居中、宽度不超过 680 像素，光标进入源码框。缩窄或降低阅读区高度，确认弹窗随之收缩，仍可滚动查看最后一行。恢复原来的阅读区大小。
5. 选中源码文字。确认不显示加粗、斜体、上下标浮条，且能够复制。确认下方显示公式预览。点「仅源码」并切回「实时预览」，确认光标不变。点击收起图标返回，确认弹窗恢复之前的大小和位置。
6. 拖动弹窗右下角改变大小，确认不会自动复原。切换至另一条短批注，确认弹窗恢复普通宽度。

```latex
$$
\begin{aligned}
c_{a,n}(t)=\Bigg\{&c_{a,n}(0)\left[\cos\left(\frac{\Omega_nt}{2}\right)-\frac{i\Delta}{\Omega_n}\sin\left(\frac{\Omega_nt}{2}\right)\right]\\
&-\frac{2ig\sqrt{n+1}}{\Omega_n}c_{b,n+1}(0)\sin\left(\frac{\Omega_nt}{2}\right)\Bigg\}e^{i\Delta t/2},\\
c_{b,n+1}(t)=\Bigg\{&c_{b,n+1}(0)\left[\cos\left(\frac{\Omega_nt}{2}\right)+\frac{i\Delta}{\Omega_n}\sin\left(\frac{\Omega_nt}{2}\right)\right]\\
&-\frac{2ig\sqrt{n+1}}{\Omega_n}c_{a,n}(0)\sin\left(\frac{\Omega_nt}{2}\right)\Bigg\}e^{-i\Delta t/2},
\end{aligned}
$$
```

## 输入和保存

1. 放大后在一对美元符号之间输入 `//`、`1`、Tab、`@a`、Tab。确认下方出现分母为 α 的分式，光标在最后一个右花括号后。
2. 收起并重新打开批注，确认只有公式源码保存到评论。切到「仅源码」后编辑，再切回实时预览，确认显示最新内容。
3. 将 `extensions.zotero.mdAnnotations.latexSuite` 设为 false，确认快捷词不再展开，实时预览仍工作。
