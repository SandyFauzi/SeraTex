// PDF viewer based on pdf.js, with zoom, page navigation, and SyncTeX.

import * as pdfjsLib from "/static/vendor/pdfjs/pdf.min.mjs";

import { PdfTextSelection } from "./pdf-text-selection.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/static/vendor/pdfjs/pdf.worker.min.mjs";

// In pdf.js, 1 unit = 1 point (1/72 inch); screens use 96 pixels per inch.
const POINTS_TO_CSS = 96 / 72;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const PAGE_GAP = 14;
const VIEWPORT_PADDING = 32;

export class PdfViewer {
    /**
     * options: { viewport, emptyState, onReverseSync, onPageChange, onZoomChange }
     */
    constructor(options) {
        this.viewport = options.viewport;
        this.emptyState = options.emptyState;
        this.onReverseSync = options.onReverseSync;
        this.onPageChange = options.onPageChange;
        this.onZoomChange = options.onZoomChange;

        this.pagesHost = this.viewport.querySelector(".pdf-pages");
        this.textSelection = new PdfTextSelection(this.viewport);
        this.pdf = null;
        this.pages = [];
        this.visible = new Set();
        this.zoom = Number(localStorage.getItem("seratex-pdf-zoom")) || 1;
        this.fitWidth = localStorage.getItem("seratex-pdf-fit") !== "0";
        this.inverted = localStorage.getItem("seratex-pdf-invert") === "1";
        this.currentPage = 0;
        this.reportedTotal = 0;
        this.loadToken = 0;

        this.observer = new IntersectionObserver((entries) => this.onIntersection(entries), {
            root: this.viewport,
            rootMargin: "800px 0px",
        });

        this.viewport.addEventListener("scroll", () => this.updateCurrentPage(), { passive: true });
        this.viewport.addEventListener("wheel", (event) => this.onWheel(event), { passive: false });

        this.resizeObserver = new ResizeObserver(() => {
            if (this.fitWidth && this.pages.length > 0) {
                this.applyFitWidth();
            }
        });
        this.resizeObserver.observe(this.viewport);

        this.pagesHost.classList.toggle("is-inverted", this.inverted);
    }

    get cssScale() {
        return this.zoom * POINTS_TO_CSS;
    }

    // -----------------------------------------------------------------------
    // Loading a document
    // -----------------------------------------------------------------------

    async load(url) {
        const token = ++this.loadToken;
        const anchor = this.captureAnchor();

        const loadingTask = pdfjsLib.getDocument({ url, isEvalSupported: false });
        const pdf = await loadingTask.promise;

        if (token !== this.loadToken) {
            pdf.destroy();
            return;
        }

        const pages = [];

        for (let number = 1; number <= pdf.numPages; number += 1) {
            const page = await pdf.getPage(number);
            const baseViewport = page.getViewport({ scale: 1 });
            pages.push({
                number,
                page,
                widthPt: baseViewport.width,
                heightPt: baseViewport.height,
                wrapper: null,
                canvas: null,
                renderedScale: 0,
                renderTask: null,
                hasText: false,
            });
        }

        if (token !== this.loadToken) {
            pdf.destroy();
            return;
        }

        if (this.fitWidth) {
            this.zoom = this.computeFitZoom(pages);
        }

        // New pages are prepared off screen and then swapped in at once, so
        // the preview does not flicker during automatic compiles.
        const newHost = document.createElement("div");
        newHost.className = this.pagesHost.className;

        for (const pageInfo of pages) {
            newHost.appendChild(this.createPageElement(pageInfo));
        }

        const anchorIndex = Math.min(anchor.pageIndex, pages.length - 1);
        const preRender = [anchorIndex, anchorIndex + 1].filter((index) => index >= 0 && index < pages.length);
        await Promise.all(preRender.map((index) => this.renderPage(pages[index])));

        // Pages are not swapped while someone is dragging to select text.
        await this.textSelection.whenPointerReleased();

        if (token !== this.loadToken) {
            pdf.destroy();
            return;
        }

        this.observer.disconnect();
        this.cancelRenders(this.pages);
        this.pagesHost.replaceWith(newHost);
        this.pagesHost = newHost;

        const oldPdf = this.pdf;
        this.pdf = pdf;
        this.pages = pages;
        this.visible.clear();
        this.emptyState.hidden = true;

        this.restoreAnchor(anchor);

        for (const pageInfo of pages) {
            this.observer.observe(pageInfo.wrapper);
        }

        this.updateCurrentPage();
        this.notifyZoom();

        if (oldPdf) {
            oldPdf.destroy();
        }
    }

    clear() {
        this.loadToken += 1;
        this.observer.disconnect();
        this.cancelRenders(this.pages);
        this.pagesHost.innerHTML = "";
        this.pages = [];

        if (this.pdf) {
            this.pdf.destroy();
            this.pdf = null;
        }

        this.emptyState.hidden = false;
        this.currentPage = 0;
        this.reportedTotal = 0;

        if (this.onPageChange) {
            this.onPageChange(0, 0);
        }
    }

    createPageElement(pageInfo) {
        const wrapper = document.createElement("div");
        wrapper.className = "pdf-page";
        wrapper.dataset.page = pageInfo.number;

        const canvas = document.createElement("canvas");
        wrapper.appendChild(canvas);

        pageInfo.wrapper = wrapper;
        pageInfo.canvas = canvas;
        this.sizePage(pageInfo);

        wrapper.addEventListener("dblclick", (event) => this.onDoubleClick(event, pageInfo));
        return wrapper;
    }

    sizePage(pageInfo) {
        pageInfo.wrapper.style.width = `${Math.floor(pageInfo.widthPt * this.cssScale)}px`;
        pageInfo.wrapper.style.height = `${Math.floor(pageInfo.heightPt * this.cssScale)}px`;

        // The pdf.js text layer uses this to set the size of the letters.
        pageInfo.wrapper.style.setProperty("--scale-factor", String(this.cssScale));
    }

    // -----------------------------------------------------------------------
    // Drawing pages
    // -----------------------------------------------------------------------

    onIntersection(entries) {
        for (const entry of entries) {
            const number = Number(entry.target.dataset.page);

            if (entry.isIntersecting) {
                this.visible.add(number);
            } else {
                this.visible.delete(number);
            }
        }

        this.renderVisible();
    }

    renderVisible() {
        for (const number of this.visible) {
            const pageInfo = this.pages[number - 1];

            if (pageInfo && pageInfo.renderedScale !== this.cssScale) {
                this.renderPage(pageInfo);
            }
        }
    }

    async renderPage(pageInfo) {
        const scale = this.cssScale;
        const pixelRatio = window.devicePixelRatio || 1;

        if (pageInfo.renderTask) {
            pageInfo.renderTask.cancel();
            pageInfo.renderTask = null;
        }

        const viewport = pageInfo.page.getViewport({ scale: scale * pixelRatio });

        // Draw on a new canvas, so the old page stays visible until it is done.
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        const task = pageInfo.page.render({
            canvasContext: canvas.getContext("2d"),
            viewport,
        });
        pageInfo.renderTask = task;

        try {
            await task.promise;
        } catch (error) {
            if (error && error.name === "RenderingCancelledException") {
                return;
            }

            throw error;
        }

        pageInfo.renderTask = null;
        pageInfo.renderedScale = scale;
        pageInfo.canvas.replaceWith(canvas);
        pageInfo.canvas = canvas;

        if (!pageInfo.hasText) {
            pageInfo.hasText = true;
            await this.addText(pageInfo);
        }
    }

    async addText(pageInfo) {
        try {
            await this.textSelection.addTo(pageInfo.wrapper, pageInfo.page);
        } catch (error) {
            // The next compile may already have replaced the document. The page
            // image stays visible even if its text cannot be loaded.
            console.warn("The PDF text could not be loaded.", error);
        }
    }

    cancelRenders(pages) {
        for (const pageInfo of pages) {
            if (pageInfo.renderTask) {
                pageInfo.renderTask.cancel();
                pageInfo.renderTask = null;
            }
        }
    }

    // -----------------------------------------------------------------------
    // Scroll position
    // -----------------------------------------------------------------------

    captureAnchor() {
        if (this.pages.length === 0) {
            return { pageIndex: 0, ratio: 0, left: 0 };
        }

        const viewportTop = this.viewport.scrollTop;

        for (let index = 0; index < this.pages.length; index += 1) {
            const wrapper = this.pages[index].wrapper;
            const bottom = wrapper.offsetTop + wrapper.offsetHeight;

            if (bottom > viewportTop) {
                const ratio = (viewportTop - wrapper.offsetTop) / wrapper.offsetHeight;
                return { pageIndex: index, ratio, left: this.viewport.scrollLeft };
            }
        }

        return { pageIndex: this.pages.length - 1, ratio: 0, left: 0 };
    }

    restoreAnchor(anchor) {
        const pageInfo = this.pages[Math.min(anchor.pageIndex, this.pages.length - 1)];

        if (!pageInfo) {
            return;
        }

        const wrapper = pageInfo.wrapper;
        this.viewport.scrollTop = wrapper.offsetTop + anchor.ratio * wrapper.offsetHeight;
        this.viewport.scrollLeft = anchor.left;
    }

    updateCurrentPage() {
        if (this.pages.length === 0) {
            return;
        }

        const middle = this.viewport.scrollTop + this.viewport.clientHeight / 3;
        let current = 1;

        for (const pageInfo of this.pages) {
            if (pageInfo.wrapper.offsetTop <= middle) {
                current = pageInfo.number;
            }
        }

        // The number of pages can change even if the page on screen does not.
        if (current !== this.currentPage || this.pages.length !== this.reportedTotal) {
            this.currentPage = current;
            this.reportedTotal = this.pages.length;

            if (this.onPageChange) {
                this.onPageChange(current, this.pages.length);
            }
        }
    }

    goToPage(number) {
        const pageInfo = this.pages[number - 1];

        if (pageInfo) {
            this.viewport.scrollTop = pageInfo.wrapper.offsetTop - PAGE_GAP;
        }
    }

    // -----------------------------------------------------------------------
    // Zoom
    // -----------------------------------------------------------------------

    computeFitZoom(pages = this.pages) {
        if (pages.length === 0) {
            return this.zoom;
        }

        const widest = Math.max(...pages.map((pageInfo) => pageInfo.widthPt));
        const available = this.viewport.clientWidth - VIEWPORT_PADDING;
        return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, available / (widest * POINTS_TO_CSS)));
    }

    applyFitWidth() {
        const zoom = this.computeFitZoom();

        if (Math.abs(zoom - this.zoom) > 0.005) {
            this.setZoom(zoom, true);
        }
    }

    setZoom(zoom, keepFit = false) {
        const anchor = this.captureAnchor();
        this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
        this.fitWidth = keepFit;

        localStorage.setItem("seratex-pdf-zoom", String(this.zoom));
        localStorage.setItem("seratex-pdf-fit", keepFit ? "1" : "0");

        for (const pageInfo of this.pages) {
            this.sizePage(pageInfo);
        }

        this.restoreAnchor(anchor);
        this.renderVisible();
        this.notifyZoom();
    }

    zoomIn() {
        this.setZoom(this.zoom * 1.15);
    }

    zoomOut() {
        this.setZoom(this.zoom / 1.15);
    }

    fitToWidth() {
        this.setZoom(this.computeFitZoom(), true);
    }

    notifyZoom() {
        if (this.onZoomChange) {
            this.onZoomChange(Math.round(this.zoom * 100), this.fitWidth);
        }
    }

    onWheel(event) {
        if (!event.ctrlKey) {
            return;
        }

        event.preventDefault();

        if (event.deltaY < 0) {
            this.zoomIn();
        } else {
            this.zoomOut();
        }
    }

    toggleInvert() {
        this.inverted = !this.inverted;
        localStorage.setItem("seratex-pdf-invert", this.inverted ? "1" : "0");
        this.pagesHost.classList.toggle("is-inverted", this.inverted);
        return this.inverted;
    }

    // -----------------------------------------------------------------------
    // SyncTeX
    // -----------------------------------------------------------------------

    onDoubleClick(event, pageInfo) {
        const box = pageInfo.wrapper.getBoundingClientRect();
        const xPoints = (event.clientX - box.left) / this.cssScale;
        const yPoints = (event.clientY - box.top) / this.cssScale;

        if (this.onReverseSync) {
            this.onReverseSync(pageInfo.number, xPoints, yPoints);
        }
    }

    /** Highlights the result of a forward SyncTeX search (coordinates in points). */
    highlight(position) {
        const pageInfo = this.pages[position.page - 1];

        if (!pageInfo) {
            return;
        }

        const scale = this.cssScale;
        const height = Math.max(position.height, 8);
        const top = (position.v - height) * scale;
        const left = position.h * scale;
        const width = Math.max(position.width, 30) * scale;

        const marker = document.createElement("div");
        marker.className = "pdf-sync-marker";
        marker.style.left = `${left - 3}px`;
        marker.style.top = `${top - 3}px`;
        marker.style.width = `${width + 6}px`;
        marker.style.height = `${height * scale + 6}px`;
        pageInfo.wrapper.appendChild(marker);
        window.setTimeout(() => marker.remove(), 1900);

        const targetTop = pageInfo.wrapper.offsetTop + top - this.viewport.clientHeight / 3;
        this.viewport.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
    }
}
