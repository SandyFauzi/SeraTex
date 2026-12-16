// Panel "Document outline": daftar judul bagian yang bisa diklik.

import { element } from "../ui.js";

const HEADING_LEVELS = {
    part: 0,
    chapter: 0,
    section: 1,
    subsection: 2,
    subsubsection: 3,
    paragraph: 4,
};

const HEADING_PATTERN = /\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/;

export function parseOutline(text) {
    const headings = [];
    const lines = text.split("\n");

    lines.forEach((line, index) => {
        const code = line.replace(/(^|[^\\])%.*$/, "$1");
        const match = code.match(HEADING_PATTERN);

        if (match) {
            headings.push({
                level: HEADING_LEVELS[match[1]],
                title: match[2].trim() || "(untitled)",
                line: index,
            });
        }
    });

    return headings;
}

export class OutlinePanel {
    constructor(container, onJump) {
        this.container = container;
        this.onJump = onJump;
        this.headings = [];
    }

    update(text) {
        this.headings = parseOutline(text);
        this.container.innerHTML = "";

        if (this.headings.length === 0) {
            this.container.appendChild(element("div", {
                className: "outline-empty",
                text: "No \\section in this file yet.",
            }));
            return;
        }

        const minimumLevel = Math.min(...this.headings.map((heading) => heading.level));

        for (const heading of this.headings) {
            const depth = heading.level - minimumLevel;
            const item = element("button", {
                className: `outline-item level-${depth}`,
                type: "button",
                text: heading.title,
                title: `Line ${heading.line + 1}`,
                style: `padding-left: ${8 + depth * 14}px`,
            });
            item.dataset.line = heading.line;
            item.addEventListener("click", () => this.onJump(heading.line));
            this.container.appendChild(item);
        }
    }

    highlight(cursorLine) {
        let currentLine = -1;

        for (const heading of this.headings) {
            if (heading.line <= cursorLine) {
                currentLine = heading.line;
            }
        }

        for (const item of this.container.querySelectorAll(".outline-item")) {
            item.classList.toggle("is-current", Number(item.dataset.line) === currentLine);
        }
    }
}
