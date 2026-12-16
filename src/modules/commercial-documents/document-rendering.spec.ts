import puppeteer, { type Browser } from 'puppeteer-core';
import { resolve } from 'node:path';
import { CommercialPdfService } from './services/commercial-pdf.service';
import { builtIn, configuration } from './utils/document-template-config.util';
import { documentProjection } from './utils/document-projection.util';
import { pdfMarkup } from './utils/commercial-pdf-markup.util';

describe('Commercial document rendering contract', () => {
  it('shares two rendering slots across drafts and issued PDFs, aborts stuck Chromium sessions and reopens capacity', async () => {
    jest.useFakeTimers();
    const prior = process.env.SLASH_PDF_CHROME;
    process.env.SLASH_PDF_CHROME = resolve('isolated-chrome');
    const signals: AbortSignal[] = [];
    const launch = jest.spyOn(puppeteer, 'launch').mockImplementation(async options => {
      if (!options?.signal) throw new Error('Missing process shutdown signal');
      signals.push(options.signal);
      return { newPage: () => new Promise(() => undefined), close: jest.fn() } as unknown as Browser;
    });
    const pdf = new CommercialPdfService(), layout = builtIn('CORPORATE');
    const request = (draft: boolean) => pdf.render('QUOTATION', {}, layout, draft, null);
    try {
      const waiting = Promise.all([expect(request(false)).rejects.toThrow('Document rendering failed'),
        expect(request(true)).rejects.toThrow('Document rendering failed')]);
      await expect(request(true)).rejects.toThrow('Document renderer is unavailable');
      expect(launch).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(55000);
      await waiting;
      expect(signals.every(signal => signal.aborted)).toBe(true);
      launch.mockRejectedValueOnce(new Error('Isolated launch failure'));
      await expect(request(false)).rejects.toThrow('Document rendering failed');
      expect(launch).toHaveBeenCalledTimes(3);
    } finally {
      launch.mockRestore();
      jest.useRealTimers();
      if (prior === undefined) delete process.env.SLASH_PDF_CHROME;
      else process.env.SLASH_PDF_CHROME = prior;
    }
  });

  it('keeps binding terms, exclusions, payment and commercial columns visible', () => {
    const layout = builtIn('CORPORATE');
    expect(() => configuration({ ...layout, sections: layout.sections.filter(key => key !== 'terms') }, 'QUOTATION')).toThrow();
    expect(() => configuration({ ...layout, columns: layout.columns.filter(key => key !== 'gst') }, 'QUOTATION')).toThrow();
    const omitNotes = configuration({ ...layout, sections: layout.sections.filter(key => key !== 'notes') }, 'QUOTATION');
    const projected = documentProjection({ terms: { terms: 'Payment due', exclusions: 'Hosting fees', notes: 'Optional note' },
      totals: { selected: { grandTotal: '12500.00' }, payment: { advance: '2500.00', final: '10000.00' } }, currency: 'INR' }, 'QUOTATION');
    const html = pdfMarkup(projected, omitNotes, false, null);
    expect(html).toContain('Hosting fees');
    expect(html).toContain('INR 12,500.00');
    expect(html).toContain('INR 2,500.00');
    expect(html).not.toContain('Optional note');
  });

  it('projects only customer-facing fields and escapes all renderable text', () => {
    const projected = documentProjection({ number: 'QT/2026/01', subject: '<script>bad()</script>', internalNotes: 'private-only',
      organization: { displayName: 'Office <script>', accountNumber: 'private-only' },
      items: [{ item: { key: 'base', description: '<img src="https://example.invalid/file">', rate: '100', hide: 'private-only' },
        catalog: { estimatedCost: 'private-only' } }] }, 'QUOTATION');
    expect(JSON.stringify(projected)).not.toContain('private-only');
    const markup = pdfMarkup(projected, configuration(builtIn('CLASSIC'), 'QUOTATION'), true, 'https://example.invalid/logo');
    expect(markup).toContain('DRAFT');
    expect(markup).not.toContain('QT/2026/01');
    expect(markup).not.toMatch(/<script|<img|\bsrc="https:/);
    expect(markup).toContain('&lt;script&gt;bad()&lt;/script&gt;');
    expect(() => configuration({ ...builtIn('MODERN'), primary: '#443355;position:fixed' }, 'PROPOSAL')).toThrow();
  });
});
