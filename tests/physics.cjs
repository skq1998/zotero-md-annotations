const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = process.argv[2] || path.join(__dirname, '..');
const scope = vm.createContext({});
for (const file of ['katex.min.js', 'physics.js']) vm.runInContext(fs.readFileSync(path.join(root, 'lib', file), 'utf8'), scope);
const {katex, physicsToTex, readMacros} = scope;
const draw = tex => katex.renderToString(tex, {throwOnError: true, strict: false, output: 'html'});
const plain = tex => physicsToTex(tex).replace(/\s+/g, '');

for (const [source, expected] of Object.entries({
    // Differentials and derivatives
    '\\dd x': '\\mathrm{d} x',
    '\\int f\\dd{x}': '\\int f\\mathinner{\\mathrm{d}x}',
    '\\dd[3]{x}': '\\mathinner{\\mathrm{d}^{3}x}',
    '\\dd(\\cos\\theta)': '\\mathinner{\\mathrm{d}\\left(\\cos\\theta\\right)}',
    '\\dv{x}': '\\frac{\\mathrm{d}}{\\mathrm{d}x}',
    '\\dv{f}{x}': '\\frac{\\mathrm{d}f}{\\mathrm{d}x}',
    '\\dv[2]{f}{x}': '\\frac{\\mathrm{d}^{2}f}{\\mathrm{d}x^{2}}',
    '\\dv[n]{x}(x^2)': '\\frac{\\mathrm{d}^{n}}{\\mathrm{d}x^{n}}\\left(x^2\\right)',
    '\\dv{f}{x}(0)': '\\frac{\\mathrm{d}f}{\\mathrm{d}x}(0)',
    '\\dv*{f}{x}': '{\\left.\\mathrm{d}f\\middle/\\mathrm{d}x\\right.}',
    '\\dv\\psi t': '\\frac{\\mathrm{d}}{\\mathrm{d}\\psi}t',
    '\\pdv{f}{x}{y}': '\\frac{\\partial^{2}f}{\\partial x\\partial y}',
    '\\pdv[2]{\\psi}{x^i}': '\\frac{\\partial^{2}\\psi}{\\partial{x^i}^{2}}',
    '\\pdv{t}\\ket{\\psi}': '\\frac{\\partial}{\\partial t}\\ket{\\psi}',
    '\\fdv{F}{g}': '\\frac{\\delta F}{\\delta g}',
    // Brackets
    '\\qty(f(x)+1)': '\\left(f(x)+1\\right)',
    '\\qty[\\frac{a}{b}]^2': '\\left[\\frac{a}{b}\\right]^2',
    '\\qty{x}': '\\left\\{x\\right\\}',
    '\\qty|x|': '\\left\\lvert x\\right\\rvert',
    '\\qty\\big(x)': '\\bigl(x\\bigr)',
    '\\qty(\\{)\\})': '\\left(\\{\\right)\\})',
    '\\qty({)})': '\\left({)}\\right)',
    '\\abs{\\dv{f}{x}}': '\\left\\lvert\\frac{\\mathrm{d}f}{\\mathrm{d}x}\\right\\rvert',
    '\\abs*{x}': '\\lvert x\\rvert',
    '\\norm{x}': '\\left\\lVert x\\right\\rVert',
    '\\order{x^2}': '\\mathcal{O}\\left(x^2\\right)',
    '\\eval{x^2}_0^1': '\\left.x^2\\vphantom{\\int}\\right\\rvert_0^1',
    '\\eval(x|_0': '\\left(x\\vphantom{\\int}\\right\\rvert_0',
    '\\comm{\\hat a}{\\hat a^\\dagger}': '\\left[\\hat a,\\hat a^\\dagger\\right]',
    '\\comm*{A}{B}': '[A,B]',
    '\\acomm{A}{B}': '\\left\\{A,B\\right\\}',
    // Dirac notation
    '\\braket{a}{b}': '\\left\\langle a\\middle\\vert b\\right\\rangle',
    '\\ip{a}': '\\left\\langle a\\middle\\vert a\\right\\rangle',
    '\\ketbra{a}{b}': '\\left\\lvert a\\middle\\rangle\\middle\\langle b\\right\\rvert',
    '\\dyad{a}': '\\left\\lvert a\\middle\\rangle\\middle\\langle a\\right\\rvert',
    '\\ev{A}': '\\left\\langle A\\right\\rangle',
    '\\ev**{A}{\\psi}': '\\left\\langle\\psi\\middle\\vert A\\middle\\vert\\psi\\right\\rangle',
    '\\mel{n}{\\abs{x}}{m}': '\\left\\langle n\\middle\\vert\\left\\lvert x\\right\\rvert\\middle\\vert m\\right\\rangle',
    // Vectors and operators
    '\\vb{E}\\cross\\vb*{\\omega}': '\\mathbf{E}\\times\\boldsymbol{\\omega}',
    '\\va{a}\\vdot\\vu{n}': '\\vec{\\mathbf{a}}\\cdot\\hat{\\mathbf{n}}',
    '\\grad{\\psi}x': '\\boldsymbol{\\nabla}{\\psi}x',
    '\\divg\\vb{E}': '\\boldsymbol{\\nabla}\\cdot\\mathbf{E}',
    '\\curl(f)': '\\boldsymbol{\\nabla}\\times\\left(f\\right)',
    '\\laplacian\\phi': '\\nabla^{2}\\phi',
    '\\Tr(\\rho)': '\\operatorname{Tr}(\\rho)',
    // Matrices and words
    '\\mqty(a&b\\\\c&d)': '\\left(\\begin{matrix}a&b\\\\c&d\\end{matrix}\\right)',
    '\\mqty*(a\\\\b)': '\\left\\lgroup\\begin{matrix}a\\\\b\\end{matrix}\\right\\rgroup',
    '\\pmqty{a&b}': '\\begin{pmatrix}a&b\\end{pmatrix}',
    '\\mdet{a&b\\\\c&d}': '\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}',
    '\\smqty[a\\\\b]': '\\left[\\begin{smallmatrix}a\\\\b\\end{smallmatrix}\\right]',
    'a\\qq{if}b\\qand c': 'a\\quad\\text{if}\\quad b\\quad\\text{and}\\quad c'
})) {
    assert.equal(plain(source), expected.replace(/\s+/g, ''), source);
    assert.equal(draw(physicsToTex(source)), draw(expected), source);
}

// Everything else, and what KaTeX can do itself, stays exactly as it is.
for (const tex of ['', 'x^2', 'a \\div b', '\\braket{a|b}', '\\braket{a}', '\\bra{a}\\ket{b}', '\\Braket{a|b}', '\\Re z',
    '\\ddot x', '\\evil', '\\varphi', '\\graded', 'dv x', '\\\\dv', '\\dv', '\\dv{f', '\\qty(x', '\\abs', '\\mel{a}{b}',
    '\\left(\\abs\\right)', '\\newcommand{\\dv}[1]{D #1}\\dv{x}', '\\def\\abs#1{#1}\\abs{x}']) assert.equal(physicsToTex(tex), tex);
assert.equal(plain('\\newcommand{\\ave}[1]{\\ev{#1}}\\ave{x}'), '\\newcommand{\\ave}[1]{\\left\\langle#1\\right\\rangle}\\ave{x}');
// An unfinished command does not stop the others.
assert.equal(plain('\\dv{f}{x}+\\abs'), '\\frac{\\mathrm{d}f}{\\mathrm{d}x}+\\abs');

// No command hides one of KaTeX's.
const source = fs.readFileSync(path.join(root, 'lib/physics.js'), 'utf8');
const names = [...source.matchAll(/\badd\('([^']+)'/g)].flatMap(m => m[1].split(' ')).filter(n => n !== 'q' && n !== 'braket');
assert.ok(names.length > 60);
for (const name of names) assert.throws(() => draw(`\\${name}{a}{b}{c}`), /Undefined control sequence/, name);

// The user's own commands.
const own = String.raw`% notation
\newcommand{\Hil}{\mathcal{H}}
\newcommand\avg[1]{\left\langle #1\right\rangle} % mean
\newcommand*{\pow}[2][2]{#2^{#1}}
\renewcommand{\vec}[1]{\mathbf#1}
\def\pair#1#2{(#1,#2)}
\DeclareMathOperator{\Var}{Var}
\DeclareMathOperator*{\argmax}{arg\,max}
\let\oldphi\phi
\renewcommand{\phi}{\varphi}
\newcommand{\energy}{\ensuremath{\avg{\dv{H}{t}}}\xspace}
\newcommand{\eps}{e}
\renewcommand{\abs}[1]{|#1|}`;
const mine = tex => physicsToTex(tex, own).replace(/ /g, '');
assert.deepEqual([...readMacros(own).macros.keys()], ['Hil', 'avg', 'pow', 'vec', 'pair', 'Var', 'argmax', 'oldphi', 'phi', 'energy', 'eps', 'abs']);
for (const [source, expected] of Object.entries({
    '\\psi\\in\\Hil': '\\psi\\in\\mathcal{H}',
    '\\avg{x^2}': '\\left\\langle x^2\\right\\rangle',
    '\\pow{x}+\\pow[3]{y}': 'x^{2}+y^{3}',
    '\\pair\\psi x': '(\\psi,x)',
    '\\Var(x)': '\\operatorname{Var}(x)',
    '\\argmax_x': '\\operatorname*{arg\\,max}_x',
    '\\phi\\oldphi': '\\varphi\\phi',
    '\\energy': '{\\left\\langle\\frac{\\mathrm{d}H}{\\mathrm{d}t}\\right\\rangle}',
    '\\abs{x}': '|x|',
    // A command can be a whole argument.
    '\\hat\\Hil': '\\hat{\\mathcal{H}}',
    '\\frac\\Hil\\Hil': '\\frac{\\mathcal{H}}{\\mathcal{H}}',
    '\\frac{\\Hil}\\eps': '\\frac{\\mathcal{H}}{e}',
    '\\sqrt[3]\\Hil': '\\sqrt[3]{\\mathcal{H}}',
    'x^\\Hil_\\eps': 'x^{\\mathcal{H}}_{e}',
    '\\avg': '\\avg',
    '\\newcommand{\\Hil}{h}\\Hil': '\\newcommand{\\Hil}{h}\\Hil'
})) {
    assert.equal(mine(source), expected.replace(/ /g, ''), source);
    if (source !== '\\avg') draw(physicsToTex(source, own));
}
// Commands do not run into the letters around them.
assert.equal(physicsToTex('\\vec a', own), '\\mathbf a');
assert.equal(physicsToTex('\\alpha\\eps', own), '\\alpha e');
assert.equal(physicsToTex('\\Hil'), '\\Hil');
for (const [text, line, reason] of [
    ['\\newcommand{\\a}{x}\n\n\\usepackage{physics}', 3, /^无法识别/],
    ['hello', 1, /^无法识别/],
    ['\\newcommand{\\a1}{x}', 1, /^命令名/],
    ['\\newcommand{\\begin}{x}', 1, /不能改写/],
    ['% ok\n\\newcommand{\\a}{x', 2, /配对/],
    ['\\newcommand{\\a}', 1, /缺少/],
    ['\\newcommand{\\a}[1]{#2}', 1, /参数编号/]
]) {
    const result = readMacros(text);
    assert.equal(result.line, line, text);
    assert.match(result.reason, reason);
}
// Definitions that never end leave the formula as it is.
for (const text of ['\\newcommand{\\a}{\\a}', '\\newcommand{\\a}{\\b\\b}\\newcommand{\\b}{\\a\\a}', '\\newcommand{\\a}{x\\a}'])
    assert.equal(physicsToTex('\\a+1', text), '\\a+1');

// Formulas in titles come from outside. Nesting cannot make them grow without end.
const start = performance.now();
for (const tex of ['\\ip{'.repeat(800) + 'x' + '}'.repeat(800), '\\qty('.repeat(20000), '\\abs{'.repeat(20000) + '}'.repeat(20000)])
    assert.ok(physicsToTex(tex).length <= 400000);
assert.ok(performance.now() - start < 2000);

// Previews and notes use the same rewritten formula.
const worker = vm.createContext({importScripts: (...files) => files.forEach(load)});
worker.self = worker.window = worker;
const load = file => vm.runInContext(fs.readFileSync(path.join(root, 'lib', file), 'utf8'), worker);
let html;
worker.postMessage = data => { html = data.html; };
load('markdown-worker.js');
worker.onmessage({data: '$\\dv{f}{x}$\n\n$$\\qty(\\dd{x})$$'});
assert.doesNotMatch(html, /katex-error|#cc0000/);
['tex2typst.min.js', 'note-html.js'].forEach(load);
assert.equal(worker.noteHTML('$\\dv{f}{x}$').trim(), '<p><span class="math">$\\frac{\\mathrm{d}f}{\\mathrm{d}x}$</span></p>');
worker.onmessage({data: {text: '$\\Hil$', macros: own}});
assert.match(html, /mathcal/);
worker.onmessage({data: '$\\Hil$'});
assert.doesNotMatch(html, /mathcal/);
assert.equal(worker.noteHTML('$\\Hil$', '{}', own).trim(), '<p><span class="math">$\\mathcal{H}$</span></p>');
console.log('Physics and custom commands passed');
