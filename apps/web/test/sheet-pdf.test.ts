// The learner's sheets share one pdf.js worker (ADR 0018). The practice screen opens the same PDF
// twice, once for the Sheet view and once for the Score tab's reading of it (P5-18), and closes
// each copy on its own. A sheet opened while another closed used to fail ("the worker is being
// destroyed"), so the Sheet view showed an error and never found its bars. Real pdf.js reads a
// generated (CC0) one-page sheet here, its worker running on a message channel in this thread.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { plainPages, scorePdf } from '../../../packages/sheet/test/fixtures';
import { openPdf } from '../src/views/sheet/pdf';

const ports: MessagePort[] = [];

vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker', async () => {
  const { WorkerMessageHandler } = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  return {
    default: class {
      constructor() {
        const { port1, port2 } = new MessageChannel();
        ports.push(port1, port2);
        WorkerMessageHandler.initializeFromPort(port2);
        // Stands in for the Worker: pdf.js only posts to it and listens to it.
        return port1;
      }
    },
  };
});

vi.stubGlobal('document', { baseURI: 'http://127.0.0.1/' });
// pdf.js accepts a port given through GlobalWorkerOptions only if it is a Worker.
vi.stubGlobal('Worker', MessagePort);

afterAll(() => {
  for (const port of ports) port.close();
});

const bytes = scorePdf(plainPages(4, { systems: 1 }));

describe('openPdf', () => {
  it('opens a sheet while another one is closing, and closing it leaves the others open', async () => {
    const first = await openPdf(bytes);
    const second = await openPdf(bytes);
    // Not awaited, as the views do when they let go of a copy.
    const closing = first.doc.loadingTask.destroy();
    const third = await openPdf(bytes);
    expect(third.doc.numPages).toBe(1);
    await closing;
    // The copies still open keep working once the other one has gone.
    const page = await second.doc.getPage(1);
    expect(page.getViewport({ scale: 1 }).width).toBeGreaterThan(0);
    expect((await third.doc.getPage(1)).pageNumber).toBe(1);
    const fourth = await openPdf(bytes);
    expect(fourth.doc.numPages).toBe(1);
    await Promise.all([second, third, fourth].map((o) => o.doc.loadingTask.destroy()));
  });
});
