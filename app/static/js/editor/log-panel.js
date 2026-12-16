// Panel log kompilasi: galat, peringatan, dan log mentah.

import { icon } from "../icons.js";
import { element, escapeHtml } from "../ui.js";

const LEVEL_LABELS = {
    error: "Error",
    warning: "Warning",
    typesetting: "Layout",
};

function countLabel(count, noun) {
    return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export class LogPanel {
    /**
     * options: { root, button, badgeError, badgeWarning, onJump, loadRawLog }
     */
    constructor(options) {
        this.root = options.root;
        this.button = options.button;
        this.badgeError = options.badgeError;
        this.badgeWarning = options.badgeWarning;
        this.onJump = options.onJump;
        this.loadRawLog = options.loadRawLog;

        this.result = null;
        this.activeTab = "issues";

        this.button.querySelector(".log-label").innerHTML = `${icon("terminal")}<span>Log</span>`;
        this.button.addEventListener("click", () => this.toggle());
    }

    isOpen() {
        return !this.root.hidden;
    }

    show() {
        this.root.hidden = false;
        this.button.classList.add("is-open");
        this.render();
    }

    hide() {
        this.root.hidden = true;
        this.button.classList.remove("is-open");
    }

    toggle() {
        if (this.isOpen()) {
            this.hide();
        } else {
            this.show();
        }
    }

    update(result) {
        this.result = result;
        const counts = result.counts || {};

        this.badgeError.hidden = !counts.error;
        this.badgeError.textContent = counts.error || 0;
        this.badgeError.title = countLabel(counts.error || 0, "error");
        this.badgeWarning.hidden = !counts.warning;
        this.badgeWarning.textContent = counts.warning || 0;
        this.badgeWarning.title = countLabel(counts.warning || 0, "warning");

        // Nama tombol untuk pembaca layar menyebut jumlahnya dengan kata.
        this.button.setAttribute(
            "aria-label",
            `Compilation log: ${countLabel(counts.error || 0, "error")}, ${countLabel(counts.warning || 0, "warning")}`,
        );

        if (counts.error) {
            this.button.classList.remove("is-pulsing");
            void this.button.offsetWidth;
            this.button.classList.add("is-pulsing");
        }

        if (this.isOpen()) {
            this.render();
        }
    }

    render() {
        this.root.innerHTML = "";

        const header = element("div", { className: "log-header" });
        const issuesTab = element("button", {
            className: `log-tab${this.activeTab === "issues" ? " is-active" : ""}`,
            text: "Errors & warnings",
            onClick: () => {
                this.activeTab = "issues";
                this.render();
            },
        });
        const rawTab = element("button", {
            className: `log-tab${this.activeTab === "raw" ? " is-active" : ""}`,
            text: "Raw log",
            onClick: () => {
                this.activeTab = "raw";
                this.render();
            },
        });

        header.append(issuesTab, rawTab);

        if (this.result) {
            const seconds = (this.result.duration_ms / 1000).toLocaleString("en-GB", { maximumFractionDigits: 1 });
            header.appendChild(element("span", { className: "log-summary", text: `Compiled in ${seconds} s` }));
        }

        header.appendChild(element("span", { style: "flex: 1" }));
        header.appendChild(element("button", {
            className: "btn btn-ghost btn-icon btn-sm",
            title: "Close log",
            html: icon("close"),
            onClick: () => this.hide(),
        }));

        const body = element("div", { className: "log-body" });
        this.root.append(header, body);

        if (this.activeTab === "raw") {
            this.renderRaw(body);
        } else {
            this.renderIssues(body);
        }
    }

    renderIssues(body) {
        if (!this.result) {
            body.appendChild(element("p", { className: "field-hint", text: "Nothing has been compiled yet." }));
            return;
        }

        const entries = this.result.entries || [];
        const errors = entries.filter((entry) => entry.level === "error");
        const warnings = entries.filter((entry) => entry.level === "warning");
        const typesetting = entries.filter((entry) => entry.level === "typesetting");

        if (errors.length === 0 && warnings.length === 0) {
            body.appendChild(element("div", {
                className: "log-success",
                html: `${icon("check")}<span>No errors or warnings.</span>`,
            }));
        }

        for (const entry of [...errors, ...warnings]) {
            body.appendChild(this.renderEntry(entry));
        }

        if (typesetting.length > 0) {
            body.appendChild(element("div", {
                className: "log-group-title",
                text: `Layout (${typesetting.length}) - usually safe to ignore`,
            }));

            for (const entry of typesetting) {
                body.appendChild(this.renderEntry(entry));
            }
        }
    }

    renderEntry(entry) {
        const clickable = Boolean(entry.file && entry.line);
        const card = element("div", {
            className: `log-entry level-${entry.level}${clickable ? " is-clickable" : ""}`,
        });

        let location = "";

        if (entry.file) {
            location = entry.line ? `${entry.file}, line ${entry.line}` : entry.file;
        }

        card.innerHTML = `
            <div class="log-entry-head">
                <span class="log-level">${LEVEL_LABELS[entry.level] || entry.level}</span>
                <span class="log-location">${escapeHtml(location)}</span>
            </div>
            <div class="log-message">${escapeHtml(entry.message)}</div>
            ${entry.hint ? `<div class="log-hint">${escapeHtml(entry.hint)}</div>` : ""}
            ${entry.context ? `<pre class="log-context">${escapeHtml(entry.context)}</pre>` : ""}`;

        if (clickable) {
            card.title = "Click to open this line";
            card.addEventListener("click", () => this.onJump(entry.file, entry.line));
        }

        return card;
    }

    async renderRaw(body) {
        const pre = element("pre", { className: "log-raw", text: "Loading log..." });
        body.appendChild(pre);

        try {
            const text = await this.loadRawLog();
            pre.textContent = text || (this.result && this.result.output) || "The log is empty.";
        } catch (error) {
            pre.textContent = (this.result && this.result.output) || error.message;
        }
    }
}
