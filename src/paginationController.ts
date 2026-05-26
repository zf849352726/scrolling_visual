"use strict";

export type PageChangeHandler = (pageIndex: number) => void;

export class PaginationController {
    private timerId: ReturnType<typeof setInterval> | null = null;
    private currentPage = 0;
    private pageCount = 0;
    private paused = false;
    private enabled = false;
    private loop = true;
    private intervalMs = 3000;
    private onPageChange: PageChangeHandler | null = null;

    public setPageChangeHandler(handler: PageChangeHandler): void {
        this.onPageChange = handler;
    }

    public configure(enabled: boolean, intervalMs: number, loop: boolean): void {
        this.enabled = enabled;
        this.intervalMs = Math.max(500, intervalMs || 3000);
        this.loop = loop;
    }

    public setPageCount(pageCount: number, resetToFirst: boolean): void {
        this.pageCount = Math.max(0, pageCount);
        if (resetToFirst) {
            this.currentPage = 0;
        } else if (this.currentPage >= this.pageCount && this.pageCount > 0) {
            this.currentPage = this.pageCount - 1;
        }
    }

    public getCurrentPage(): number {
        return this.currentPage;
    }

    public start(): void {
        this.stopTimer();
        if (!this.enabled || this.pageCount <= 1) {
            return;
        }
        this.timerId = setInterval(() => this.tick(), this.intervalMs);
    }

    public stop(): void {
        this.stopTimer();
    }

    public setPaused(paused: boolean): void {
        this.paused = paused;
    }

    public goToPage(pageIndex: number, notify = true): void {
        if (this.pageCount === 0) {
            this.currentPage = 0;
            return;
        }
        this.currentPage = Math.max(0, Math.min(pageIndex, this.pageCount - 1));
        if (notify && this.onPageChange) {
            this.onPageChange(this.currentPage);
        }
    }

    public advancePage(notify = true): void {
        if (this.pageCount <= 1) {
            return;
        }
        const next = this.currentPage + 1;
        if (next >= this.pageCount) {
            this.currentPage = this.loop ? 0 : this.pageCount - 1;
        } else {
            this.currentPage = next;
        }
        if (notify && this.onPageChange) {
            this.onPageChange(this.currentPage);
        }
    }

    private tick(): void {
        if (this.paused || this.pageCount <= 1) {
            return;
        }
        this.advancePage(true);
    }

    private stopTimer(): void {
        if (this.timerId !== null) {
            clearInterval(this.timerId);
            this.timerId = null;
        }
    }
}
