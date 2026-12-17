// Simple line icons (24x24). They take the colour of the text (currentColor).

const STROKE_ICONS = {
    plus: "M12 5v14M5 12h14",
    people: "M15 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 3 17.5V19M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1.5a3.5 3.5 0 0 0-2.6-3.4M15.5 5.2a3 3 0 0 1 0 5.6",
    upload: "M12 16V4M7 9l5-5 5 5M5 20h14",
    download: "M12 4v12M7 11l5 5 5-5M5 20h14",
    folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    folderOpen: "M3 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1M3 7v10a2 2 0 0 0 2 2h12l3-8H7l-3 8",
    file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5",
    filePlus: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9 14h6",
    folderPlus: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v6M9 13h6",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
    pencil: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
    sliders: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1",
    moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
    undo: "M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
    redo: "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3",
    listBullet: "M9 6h11M9 12h11M9 18h11",
    listNumber: "M10 6h10M10 12h10M10 18h10",
    sigma: "M18 5H6l6 7-6 7h12",
    sqrt: "M3 13h3l3 6 5-14h7",
    image: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5",
    table: "M4 5h16v14H4zM4 10h16M4 15h16M10 5v14",
    link: "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1",
    quote: "M6 8h4v4c0 3-1.5 4.5-4 5M14 8h4v4c0 3-1.5 4.5-4 5",
    hash: "M5 9h14M4 15h14M10 4L8 20M16 4l-2 16",
    footnote: "M4 8h10M4 13h14M4 18h9M18 3v5",
    percent: "M5 19L19 5",
    search: "M20 20l-4.5-4.5",
    arrowRight: "M5 12h14M13 6l6 6-6 6",
    arrowLeft: "M19 12H5M11 6l-6 6 6 6",
    zoomIn: "M20 20l-4.5-4.5M11 8v6M8 11h6",
    zoomOut: "M20 20l-4.5-4.5M8 11h6",
    fitWidth: "M3 5v14M21 5v14M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3",
    terminal: "M4 5h16v14H4zM8 10l3 2-3 2M13 15h4",
    close: "M6 6l12 12M18 6L6 18",
    chevronRight: "M9 6l6 6-6 6",
    chevronDown: "M6 9l6 6 6-6",
    grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    power: "M12 3v8M7 6.5a7 7 0 1 0 10 0",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
    star: "M12 4l2.4 5 5.6.8-4 3.9 1 5.5-5-2.7-5 2.7 1-5.5-4-3.9 5.6-.8z",
    check: "M5 12l5 5 9-10",
    alert: "M12 4l9 16H3zM12 10v4M12 17v.5",
    sidebar: "M4 5h16v14H4zM9 5v14",
    outline: "M4 6h16M8 12h12M12 18h8",
    contrast: "M12 4a8 8 0 0 1 0 16z",
    refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6",
    keyboard: "M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8",
    zip: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M11 6h1M11 9h1M11 12h1M10 15h3v3h-3z",
};

// Parts of icons that are circles or solid shapes.
const EXTRA_SHAPES = {
    sliders: '<circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    listBullet: '<circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/>',
    listNumber: '<text x="3" y="8.5" font-size="7" fill="currentColor" stroke="none" font-family="sans-serif">1</text>'
        + '<text x="3" y="14.5" font-size="7" fill="currentColor" stroke="none" font-family="sans-serif">2</text>'
        + '<text x="3" y="20.5" font-size="7" fill="currentColor" stroke="none" font-family="sans-serif">3</text>',
    image: '<circle cx="15" cy="9" r="1.6"/>',
    percent: '<circle cx="7" cy="7" r="2.2"/><circle cx="17" cy="17" r="2.2"/>',
    search: '<circle cx="11" cy="11" r="6"/>',
    zoomIn: '<circle cx="11" cy="11" r="6"/>',
    zoomOut: '<circle cx="11" cy="11" r="6"/>',
    contrast: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 1-1 1.7"/><circle cx="12" cy="16.8" r=".6" fill="currentColor"/>',
    error: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16v.5"/>',
    more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
    omega: '<text x="12" y="17.5" font-size="15" text-anchor="middle" fill="currentColor" stroke="none" font-family="serif">&#937;</text>',
};

export function icon(name, className = "") {
    const path = STROKE_ICONS[name];
    const extra = EXTRA_SHAPES[name] || "";
    const pathElement = path ? `<path d="${path}"/>` : "";
    const classes = ["icon", className].filter(Boolean).join(" ");

    return `<svg class="${classes}" viewBox="0 0 24 24" fill="none" stroke="currentColor" `
        + `stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
        + `${pathElement}${extra}</svg>`;
}

// The SeraTex logo: white light enters a prism and splits into a spectrum.
export const LOGO = `
<svg class="logo" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M2 18.5L12.5 15.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M16 5.5L27 25.5H5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M19.5 15.5L30 12" stroke="#ff6b6b" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M19.8 16.5L30 16" stroke="#ffd166" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M20 17.5L30 20" stroke="#4cc9f0" stroke-width="1.6" stroke-linecap="round"/>
</svg>`;
