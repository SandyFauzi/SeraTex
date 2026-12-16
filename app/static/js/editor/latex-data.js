// Data bantuan LaTeX untuk pelengkapan otomatis, toolbar, dan palet simbol.
//
// Format cuplikan (snippet):
//   ${1:text}  tempat isian nomor 1 dengan teks awal (Tab untuk pindah)
//   ${0}       posisi akhir kursor
//   \t         satu tingkat indentasi

// ---------------------------------------------------------------------------
// Perintah teks dan struktur dokumen
// Kolom: nama, cuplikan, keterangan, paket (opsional)
// ---------------------------------------------------------------------------

const TEXT_COMMAND_ROWS = [
    ["documentclass", "\\documentclass[${1:11pt,a4paper}]{${2:article}}", "Document type: article, report, book, beamer"],
    ["usepackage", "\\usepackage{${1:package}}", "Load an extra package"],
    ["title", "\\title{${1:Title}}", "Document title (printed by \\maketitle)"],
    ["author", "\\author{${1:Name}}", "Author name"],
    ["date", "\\date{${1:\\today}}", "Document date"],
    ["maketitle", "\\maketitle", "Print the title, author, and date"],
    ["tableofcontents", "\\tableofcontents", "Automatic table of contents"],
    ["listoffigures", "\\listoffigures", "Automatic list of figures"],
    ["listoftables", "\\listoftables", "Automatic list of tables"],
    ["part", "\\part{${1:title}}", "Major part of the document"],
    ["chapter", "\\chapter{${1:title}}", "Chapter (report/book only)"],
    ["section", "\\section{${1:title}}", "Numbered section heading"],
    ["section*", "\\section*{${1:title}}", "Unnumbered section heading"],
    ["subsection", "\\subsection{${1:title}}", "Subsection heading"],
    ["subsection*", "\\subsection*{${1:title}}", "Unnumbered subsection heading"],
    ["subsubsection", "\\subsubsection{${1:title}}", "Subsubsection heading"],
    ["paragraph", "\\paragraph{${1:title}}", "Paragraph heading (runs into the text)"],
    ["appendix", "\\appendix", "Start the appendices (numbered A, B, C)"],
    ["label", "\\label{${1:key}}", "Name a target for \\ref"],
    ["ref", "\\ref{${1:key}}", "Number of the referenced label"],
    ["eqref", "\\eqref{${1:eq:}}", "Equation number in parentheses", "amsmath"],
    ["autoref", "\\autoref{${1:key}}", "Reference with automatic name (Figure 1)", "hyperref"],
    ["cref", "\\cref{${1:key}}", "Smart reference (fig. 1, eq. 2)", "cleveref"],
    ["pageref", "\\pageref{${1:key}}", "Page number of a label"],
    ["cite", "\\cite{${1:key}}", "Citation"],
    ["parencite", "\\parencite{${1:key}}", "Parenthetical citation (Name, Year)", "biblatex"],
    ["textcite", "\\textcite{${1:key}}", "Narrative citation: Name (Year)", "biblatex"],
    ["citep", "\\citep{${1:key}}", "Parenthetical citation", "natbib"],
    ["citet", "\\citet{${1:key}}", "Narrative citation", "natbib"],
    ["footnote", "\\footnote{${1:note}}", "Footnote"],
    ["emph", "\\emph{${1:text}}", "Emphasis (usually italic)"],
    ["textbf", "\\textbf{${1:text}}", "Bold text"],
    ["textit", "\\textit{${1:text}}", "Italic text"],
    ["underline", "\\underline{${1:text}}", "Underlined text"],
    ["texttt", "\\texttt{${1:text}}", "Typewriter text (code)"],
    ["textsc", "\\textsc{${1:text}}", "Small capitals"],
    ["textsuperscript", "\\textsuperscript{${1:text}}", "Superscript text outside math"],
    ["textsubscript", "\\textsubscript{${1:text}}", "Subscript text outside math"],
    ["textcolor", "\\textcolor{${1:red}}{${2:text}}", "Colored text", "xcolor"],
    ["tiny", "{\\tiny ${1:text}}", "Very small font size"],
    ["small", "{\\small ${1:text}}", "Small font size"],
    ["large", "{\\large ${1:text}}", "Large font size"],
    ["Large", "{\\Large ${1:text}}", "Larger font size"],
    ["huge", "{\\huge ${1:text}}", "Very large font size"],
    ["centering", "\\centering", "Center the content (inside figure/table)"],
    ["item", "\\item ${1}", "List item"],
    ["includegraphics", "\\includegraphics[width=${1:0.8}\\linewidth]{${2:image}}", "Insert an image", "graphicx"],
    ["caption", "\\caption{${1:caption}}", "Figure/table caption"],
    ["input", "\\input{${1:file}}", "Insert the contents of another .tex file"],
    ["include", "\\include{${1:file}}", "Insert a chapter from another file (new page)"],
    ["addbibresource", "\\addbibresource{${1:references.bib}}", "Bibliography file", "biblatex"],
    ["printbibliography", "\\printbibliography[title={${1:References}}]", "Print the bibliography", "biblatex"],
    ["bibliography", "\\bibliography{${1:references}}", "BibTeX bibliography"],
    ["bibliographystyle", "\\bibliographystyle{${1:plain}}", "BibTeX bibliography style"],
    ["hline", "\\hline", "Horizontal table rule"],
    ["toprule", "\\toprule", "Top table rule", "booktabs"],
    ["midrule", "\\midrule", "Middle table rule", "booktabs"],
    ["bottomrule", "\\bottomrule", "Bottom table rule", "booktabs"],
    ["multicolumn", "\\multicolumn{${1:2}}{${2:c}}{${3:text}}", "Cell spanning several columns"],
    ["multirow", "\\multirow{${1:2}}{*}{${2:text}}", "Cell spanning several rows", "multirow"],
    ["newpage", "\\newpage", "Start a new page"],
    ["clearpage", "\\clearpage", "Start a new page and place all pending figures"],
    ["noindent", "\\noindent", "Paragraph without indentation"],
    ["vspace", "\\vspace{${1:1em}}", "Vertical space"],
    ["hspace", "\\hspace{${1:1em}}", "Horizontal space"],
    ["hfill", "\\hfill", "Fill the remaining horizontal space"],
    ["vfill", "\\vfill", "Fill the remaining vertical space"],
    ["newline", "\\newline", "New line"],
    ["today", "\\today", "Today's date"],
    ["href", "\\href{${1:https://}}{${2:text}}", "Link with text", "hyperref"],
    ["url", "\\url{${1:https://}}", "Web address", "url"],
    ["newcommand", "\\newcommand{\\${1:name}}[${2:1}]{${3:content #1}}", "Define your own command"],
    ["renewcommand", "\\renewcommand{\\${1:name}}{${2:content}}", "Redefine an existing command"],
    ["setlength", "\\setlength{\\${1:parindent}}{${2:0pt}}", "Set a length (indentation, spacing)"],
    ["pagestyle", "\\pagestyle{${1:plain}}", "Header/footer style"],
    ["qty", "\\qty{${1:9.81}}{${2:\\meter\\per\\second\\squared}}", "Value with a unit", "siunitx"],
    ["unit", "\\unit{${1:\\kilo\\gram}}", "Unit only", "siunitx"],
    ["num", "\\num{${1:6.02e23}}", "Formatted number", "siunitx"],
    ["ce", "\\ce{${1:H2O}}", "Chemical formula", "mhchem"],
    ["lipsum", "\\lipsum[${1:1}]", "Sample text (lorem ipsum)", "lipsum"],
];

// ---------------------------------------------------------------------------
// Perintah matematika (dipakai di dalam $...$ atau lingkungan persamaan)
// ---------------------------------------------------------------------------

const MATH_COMMAND_ROWS = [
    ["frac", "\\frac{${1:a}}{${2:b}}", "Fraction a/b"],
    ["dfrac", "\\dfrac{${1:a}}{${2:b}}", "Full-size fraction", "amsmath"],
    ["sqrt", "\\sqrt{${1:x}}", "Square root"],
    ["sqrt[n]", "\\sqrt[${1:n}]{${2:x}}", "nth root"],
    ["sum", "\\sum_{${1:i=1}}^{${2:n}}", "Summation (sigma)"],
    ["prod", "\\prod_{${1:i=1}}^{${2:n}}", "Product (pi)"],
    ["int", "\\int_{${1:a}}^{${2:b}} ${3:f(x)} \\,d${4:x}", "Definite integral"],
    ["iint", "\\iint", "Double integral", "amsmath"],
    ["iiint", "\\iiint", "Triple integral", "amsmath"],
    ["oint", "\\oint", "Closed line integral"],
    ["lim", "\\lim_{${1:x \\to 0}}", "Limit"],
    ["infty", "\\infty", "Infinity"],
    ["partial", "\\partial", "Partial derivative"],
    ["nabla", "\\nabla", "Nabla operator"],
    ["cdot", "\\cdot", "Multiplication dot"],
    ["times", "\\times", "Times sign / cross product"],
    ["div", "\\div", "Division sign"],
    ["pm", "\\pm", "Plus-minus"],
    ["mp", "\\mp", "Minus-plus"],
    ["leq", "\\leq", "Less than or equal to"],
    ["geq", "\\geq", "Greater than or equal to"],
    ["neq", "\\neq", "Not equal to"],
    ["approx", "\\approx", "Approximately equal to"],
    ["equiv", "\\equiv", "Identical to / defined as"],
    ["propto", "\\propto", "Proportional to"],
    ["sim", "\\sim", "Similar to / order of magnitude"],
    ["ll", "\\ll", "Much less than"],
    ["gg", "\\gg", "Much greater than"],
    ["to", "\\to", "Right arrow (tends to)"],
    ["rightarrow", "\\rightarrow", "Right arrow"],
    ["Rightarrow", "\\Rightarrow", "Implies"],
    ["Leftrightarrow", "\\Leftrightarrow", "If and only if"],
    ["mapsto", "\\mapsto", "Maps to"],
    ["in", "\\in", "Element of a set"],
    ["notin", "\\notin", "Not an element"],
    ["subset", "\\subset", "Subset"],
    ["cup", "\\cup", "Set union"],
    ["cap", "\\cap", "Set intersection"],
    ["forall", "\\forall", "For all"],
    ["exists", "\\exists", "There exists"],
    ["hbar", "\\hbar", "Reduced Planck constant"],
    ["ell", "\\ell", "Script letter l"],
    ["degree", "^{\\circ}", "Degree symbol"],
    ["vec", "\\vec{${1:v}}", "Vector (arrow above)"],
    ["hat", "\\hat{${1:x}}", "Hat (unit vector / operator)"],
    ["bar", "\\bar{${1:x}}", "Bar (mean)"],
    ["dot", "\\dot{${1:x}}", "First time derivative"],
    ["ddot", "\\ddot{${1:x}}", "Second time derivative"],
    ["tilde", "\\tilde{${1:x}}", "Tilde above"],
    ["overline", "\\overline{${1:AB}}", "Long overline"],
    ["underbrace", "\\underbrace{${1:x}}_{${2:caption}}", "Brace below with a label"],
    ["overbrace", "\\overbrace{${1:x}}^{${2:caption}}", "Brace above with a label"],
    ["left(", "\\left( ${1} \\right)", "Parentheses that scale with their content"],
    ["left[", "\\left[ ${1} \\right]", "Square brackets that scale with their content"],
    ["left|", "\\left| ${1} \\right|", "Absolute value bars that scale with their content"],
    ["langle", "\\langle ${1} \\rangle", "Angle brackets"],
    ["mathrm", "\\mathrm{${1:text}}", "Upright letters in math (units, indices)"],
    ["mathbf", "\\mathbf{${1:v}}", "Bold letters in math (vectors)"],
    ["boldsymbol", "\\boldsymbol{${1:\\alpha}}", "Bold Greek symbol", "amsmath"],
    ["mathcal", "\\mathcal{${1:L}}", "Calligraphic letters"],
    ["mathbb", "\\mathbb{${1:R}}", "Blackboard bold (number sets)", "amssymb"],
    ["text", "\\text{${1:text}}", "Normal text inside math", "amsmath"],
    ["operatorname", "\\operatorname{${1:name}}", "Upright function name", "amsmath"],
    ["sin", "\\sin", "Sine"],
    ["cos", "\\cos", "Cosine"],
    ["tan", "\\tan", "Tangent"],
    ["exp", "\\exp", "Exponential"],
    ["ln", "\\ln", "Natural logarithm"],
    ["log", "\\log", "Logarithm"],
    ["det", "\\det", "Determinant"],
    ["max", "\\max", "Maximum"],
    ["min", "\\min", "Minimum"],
    ["binom", "\\binom{${1:n}}{${2:k}}", "Binomial coefficient", "amsmath"],
    ["quad", "\\quad", "Wide space in math"],
    ["qquad", "\\qquad", "Very wide space"],
    ["dv", "\\dv{${1:f}}{${2:x}}", "Derivative df/dx", "physics"],
    ["pdv", "\\pdv{${1:f}}{${2:x}}", "Partial derivative", "physics"],
    ["abs", "\\abs{${1:x}}", "Absolute value", "physics"],
    ["norm", "\\norm{${1:v}}", "Vector norm", "physics"],
    ["bra", "\\bra{${1:\\psi}}", "Quantum bra", "physics"],
    ["ket", "\\ket{${1:\\psi}}", "Quantum ket", "physics"],
    ["braket", "\\braket{${1:\\phi}}{${2:\\psi}}", "Bra-ket inner product", "physics"],
    ["expval", "\\expval{${1:A}}", "Expectation value", "physics"],
    ["grad", "\\grad{${1:\\phi}}", "Gradient", "physics"],
    ["curl", "\\curl{${1:\\vb{A}}}", "Curl", "physics"],
    ["vb", "\\vb{${1:r}}", "Bold vector", "physics"],
];

// Huruf Yunani: dipakai untuk pelengkapan otomatis dan palet simbol.
const GREEK_ROWS = [
    ["alpha", "α"], ["beta", "β"], ["gamma", "γ"], ["delta", "δ"], ["epsilon", "ϵ"],
    ["varepsilon", "ε"], ["zeta", "ζ"], ["eta", "η"], ["theta", "θ"], ["vartheta", "ϑ"],
    ["iota", "ι"], ["kappa", "κ"], ["lambda", "λ"], ["mu", "μ"], ["nu", "ν"],
    ["xi", "ξ"], ["pi", "π"], ["rho", "ρ"], ["sigma", "σ"], ["tau", "τ"],
    ["upsilon", "υ"], ["phi", "ϕ"], ["varphi", "φ"], ["chi", "χ"], ["psi", "ψ"],
    ["omega", "ω"], ["Gamma", "Γ"], ["Delta", "Δ"], ["Theta", "Θ"], ["Lambda", "Λ"],
    ["Xi", "Ξ"], ["Pi", "Π"], ["Sigma", "Σ"], ["Upsilon", "Υ"], ["Phi", "Φ"],
    ["Psi", "Ψ"], ["Omega", "Ω"],
];

function toCommand(row, isMath) {
    const [name, snippet, description, packageName] = row;

    return {
        name,
        snippet,
        description,
        packageName: packageName || "",
        math: isMath,
    };
}

export const COMMANDS = [
    ...TEXT_COMMAND_ROWS.map((row) => toCommand(row, false)),
    ...MATH_COMMAND_ROWS.map((row) => toCommand(row, true)),
    ...GREEK_ROWS.map(([name, glyph]) => ({
        name,
        snippet: `\\${name}`,
        description: `Greek letter ${glyph}`,
        packageName: "",
        math: true,
        glyph,
    })),
];

// ---------------------------------------------------------------------------
// Lingkungan \begin{...} ... \end{...}
// ---------------------------------------------------------------------------

const ENVIRONMENT_ROWS = [
    ["equation", "\t${1}\n\t\\label{eq:${2:label}}", "Numbered equation"],
    ["equation*", "\t${1}", "Unnumbered equation", "amsmath"],
    ["align", "\t${1:a} &= ${2:b} \\\\\n\t${3:c} &= ${4:d}", "Several equations aligned at the = sign", "amsmath"],
    ["align*", "\t${1:a} &= ${2:b}", "Aligned equations without numbers", "amsmath"],
    ["gather", "\t${1}", "Several centered equations", "amsmath"],
    ["cases", "\t${1:x} & \\text{if } ${2:x > 0} \\\\\n\t${3:-x} & \\text{otherwise}", "Piecewise function (inside math)", "amsmath"],
    ["pmatrix", "\t${1:a} & ${2:b} \\\\\n\t${3:c} & ${4:d}", "Matrix with ( ) brackets", "amsmath"],
    ["bmatrix", "\t${1:a} & ${2:b} \\\\\n\t${3:c} & ${4:d}", "Matrix with [ ] brackets", "amsmath"],
    ["vmatrix", "\t${1:a} & ${2:b} \\\\\n\t${3:c} & ${4:d}", "Determinant | |", "amsmath"],
    ["itemize", "\t\\item ${1}", "Bulleted list"],
    ["enumerate", "\t\\item ${1}", "Numbered list"],
    ["description", "\t\\item[${1:term}] ${2:explanation}", "List of terms and explanations"],
    [
        "figure",
        "\t\\centering\n\t\\includegraphics[width=0.8\\linewidth]{${1:image}}\n\t\\caption{${2:Figure caption}}\n\t\\label{fig:${3:label}}",
        "Figure with a caption",
        "graphicx",
        "[htbp]",
    ],
    [
        "table",
        "\t\\centering\n\t\\caption{${1:Table caption}}\n\t\\label{tab:${2:label}}\n\t\\begin{tabular}{${3:ccc}}\n\t\t\\hline\n\t\t${4:A} & B & C \\\\\n\t\t\\hline\n\t\t1 & 2 & 3 \\\\\n\t\t\\hline\n\t\\end{tabular}",
        "Table with a caption",
        "",
        "[htbp]",
    ],
    ["tabular", "\t\\hline\n\t${2:A} & B \\\\\n\t\\hline", "Table body (columns: l, c, r)", "", "{${1:cc}}"],
    ["center", "\t${1}", "Centered content"],
    ["minipage", "\t${2}", "Small box (for side-by-side figures)", "", "{${1:0.48}\\linewidth}"],
    ["abstract", "\t${1}", "Abstract"],
    ["quote", "\t${1}", "Long quotation"],
    ["verbatim", "${1}", "Text printed exactly as typed"],
    ["lstlisting", "${2}", "Source code", "listings", "[language=${1:Python}]"],
    ["tikzpicture", "\t${1:\\draw (0,0) -- (1,1);}", "TikZ vector drawing", "tikz"],
    ["axis", "\t\\addplot[domain=${1:0:5}, samples=100] {${2:x^2}};", "pgfplots function graph", "pgfplots", "[xlabel={$${3:x}$}, ylabel={$${4:y}$}]"],
    ["circuitikz", "\t\\draw (0,0) to[R, l=$R$] (2,0);", "Electrical circuit diagram", "circuitikz"],
    ["subfigure", "\t\\centering\n\t\\includegraphics[width=\\linewidth]{${2:image}}\n\t\\caption{${3:caption}}", "Subfigure", "subcaption", "{${1:0.48}\\linewidth}"],
    ["frame", "\t\\frametitle{${1:Title}}\n\t${2}", "One presentation slide", "beamer"],
    ["thebibliography", "\t\\bibitem{${2:key}} ${3:Author, Title, Year.}", "Manual bibliography", "", "{${1:9}}"],
    ["proof", "\t${1}", "Proof", "amsthm"],
];

export const ENVIRONMENTS = ENVIRONMENT_ROWS.map((row) => {
    const [name, body, description, packageName, argument] = row;

    return {
        name,
        body,
        description,
        packageName: packageName || "",
        argument: argument || "",
    };
});

export function environmentSnippet(environment) {
    const argument = environment.argument || "";
    return `\\begin{${environment.name}}${argument}\n${environment.body}\n\\end{${environment.name}}`;
}

export const MATH_ENVIRONMENTS = new Set([
    "equation", "equation*", "align", "align*", "gather", "gather*",
    "multline", "multline*", "flalign", "flalign*", "eqnarray", "eqnarray*",
    "math", "displaymath", "alignat", "alignat*",
]);

// ---------------------------------------------------------------------------
// Paket yang sering dipakai
// ---------------------------------------------------------------------------

export const PACKAGES = [
    ["amsmath", "Advanced equations: align, cases, \\text"],
    ["amssymb", "Extra math symbols (\\mathbb)"],
    ["amsthm", "Theorems and proofs"],
    ["mathtools", "Fixes and additions for amsmath"],
    ["physics", "Physics notation: \\dv, \\pdv, \\ket, \\abs"],
    ["siunitx", "Numbers and SI units: \\qty, \\unit"],
    ["graphicx", "Insert an image"],
    ["float", "Force figure placement with [H]"],
    ["subcaption", "Subfigures and subtables"],
    ["caption", "Caption styling"],
    ["booktabs", "Clean table rules (\\toprule)"],
    ["multirow", "Table cells spanning rows"],
    ["tabularx", "Tables as wide as the page"],
    ["longtable", "Tables spanning several pages"],
    ["geometry", "Margins and paper size"],
    ["fancyhdr", "Page headers and footers"],
    ["hyperref", "Clickable links in the PDF"],
    ["cleveref", "Smart references with \\cref"],
    ["xcolor", "Text and background colors"],
    ["tikz", "Draw vector diagrams"],
    ["pgfplots", "Plots of functions and data"],
    ["circuitikz", "Electrical circuit diagram"],
    ["listings", "Display source code"],
    ["biblatex", "Modern bibliography (with biber)"],
    ["natbib", "Author-year citations (BibTeX)"],
    ["csquotes", "Quotation marks that follow the language"],
    ["babel", "Document language (indonesian, english)"],
    ["fontenc", "Font encoding (T1)"],
    ["lmodern", "Latin Modern fonts"],
    ["microtype", "Finer letter spacing"],
    ["enumitem", "List styling"],
    ["setspace", "Line spacing (\\onehalfspacing)"],
    ["titlesec", "Section heading styling"],
    ["parskip", "Space between paragraphs instead of indentation"],
    ["wrapfig", "Figures with text wrapped around them"],
    ["mhchem", "Chemical formulas and reactions with \\ce"],
    ["fontspec", "Use system fonts (XeLaTeX/LuaLaTeX)"],
    ["unicode-math", "Unicode math symbols (XeLaTeX/LuaLaTeX)"],
    ["tcolorbox", "Colored boxes"],
    ["algorithm2e", "Algorithms / pseudocode"],
    ["lipsum", "Sample text"],
    ["pdfpages", "Insert PDF pages"],
    ["cancel", "Strike out parts of a formula"],
    ["bm", "Bold math symbols"],
].map(([name, description]) => ({ name, description }));

export const DOCUMENT_CLASSES = [
    ["article", "Article or short report"],
    ["report", "Long report with chapters"],
    ["book", "Book"],
    ["beamer", "Slide presentation"],
    ["IEEEtran", "IEEE journal/conference format"],
    ["revtex4-2", "APS journal format (physics)"],
    ["elsarticle", "Elsevier journal format"],
    ["scrartcl", "KOMA-Script article"],
].map(([name, description]) => ({ name, description }));

// ---------------------------------------------------------------------------
// Palet simbol
// Kolom: glyph yang tampil, perintah LaTeX, keterangan
// ---------------------------------------------------------------------------

export const SYMBOL_GROUPS = [
    {
        name: "Greek",
        symbols: GREEK_ROWS.map(([name, glyph]) => [glyph, `\\${name}`, `Greek letter ${name}`]),
    },
    {
        name: "Operators",
        symbols: [
            ["±", "\\pm", "plus-minus"], ["∓", "\\mp", "minus-plus"], ["×", "\\times", "times"],
            ["÷", "\\div", "divide"], ["·", "\\cdot", "dot"], ["∘", "\\circ", "composition"],
            ["⊕", "\\oplus", "circled plus"], ["⊗", "\\otimes", "tensor product"], ["∑", "\\sum", "sum"],
            ["∏", "\\prod", "product"], ["∫", "\\int", "integral"], ["∬", "\\iint", "double integral"],
            ["∭", "\\iiint", "triple integral"], ["∮", "\\oint", "closed integral"], ["∂", "\\partial", "partial"],
            ["∇", "\\nabla", "nabla"], ["√", "\\sqrt{}", "square root"], ["∞", "\\infty", "infinity"],
            ["∪", "\\cup", "union"], ["∩", "\\cap", "intersection"], ["∖", "\\setminus", "set difference"],
            ["∧", "\\wedge", "and / wedge"], ["∨", "\\vee", "or"], ["†", "\\dagger", "dagger"],
        ],
    },
    {
        name: "Relations",
        symbols: [
            ["≠", "\\neq", "not equal"], ["≈", "\\approx", "approximately"], ["≡", "\\equiv", "identical"],
            ["∼", "\\sim", "similar"], ["≃", "\\simeq", "approximately equal"], ["≅", "\\cong", "congruent"],
            ["∝", "\\propto", "proportional"], ["≤", "\\leq", "less than or equal"], ["≥", "\\geq", "greater than or equal"],
            ["≪", "\\ll", "much less than"], ["≫", "\\gg", "much greater than"], ["∈", "\\in", "element of"],
            ["∉", "\\notin", "not an element of"], ["⊂", "\\subset", "subset"], ["⊃", "\\supset", "superset"],
            ["⊆", "\\subseteq", "subset or equal"], ["⊥", "\\perp", "perpendicular"], ["∥", "\\parallel", "parallel"],
            ["≜", "\\triangleq", "defined as"], ["≐", "\\doteq", "approaches"],
        ],
    },
    {
        name: "Arrows",
        symbols: [
            ["→", "\\rightarrow", "right arrow"], ["←", "\\leftarrow", "left arrow"], ["↔", "\\leftrightarrow", "two-way arrow"],
            ["⇒", "\\Rightarrow", "implies"], ["⇐", "\\Leftarrow", "implied by"], ["⇔", "\\Leftrightarrow", "if and only if"],
            ["↦", "\\mapsto", "maps to"], ["↑", "\\uparrow", "up arrow"], ["↓", "\\downarrow", "down arrow"],
            ["⟶", "\\longrightarrow", "long right arrow"], ["⟹", "\\Longrightarrow", "long implies"],
            ["⇌", "\\rightleftharpoons", "equilibrium"], ["↗", "\\nearrow", "northeast arrow"], ["↘", "\\searrow", "southeast arrow"],
        ],
    },
    {
        name: "Other",
        symbols: [
            ["ℏ", "\\hbar", "h-bar"], ["ℓ", "\\ell", "ell"], ["∀", "\\forall", "for all"],
            ["∃", "\\exists", "there exists"], ["¬", "\\neg", "negation"], ["∅", "\\emptyset", "empty set"],
            ["°", "^{\\circ}", "degree"], ["′", "'", "prime"], ["…", "\\ldots", "dots"],
            ["⋯", "\\cdots", "centered dots"], ["⋮", "\\vdots", "vertical dots"], ["⋱", "\\ddots", "diagonal dots"],
            ["ℝ", "\\mathbb{R}", "real numbers"], ["ℂ", "\\mathbb{C}", "complex numbers"], ["ℕ", "\\mathbb{N}", "natural numbers"],
            ["ℤ", "\\mathbb{Z}", "integers"], ["ℚ", "\\mathbb{Q}", "rational numbers"], ["⟨", "\\langle", "left angle bracket"],
            ["⟩", "\\rangle", "right angle bracket"], ["‖", "\\|", "norm"], ["Å", "\\AA", "angstrom (text)"],
        ],
    },
    {
        name: "Accents",
        symbols: [
            ["â", "\\hat{a}", "hat"], ["ā", "\\bar{a}", "bar"], ["a⃗", "\\vec{a}", "vector"],
            ["ȧ", "\\dot{a}", "dot"], ["ä", "\\ddot{a}", "double dot"], ["ã", "\\tilde{a}", "tilde"],
            ["a′", "a'", "prime"], ["x²", "^{2}", "superscript"], ["x₁", "_{1}", "subscript"],
        ],
    },
];
