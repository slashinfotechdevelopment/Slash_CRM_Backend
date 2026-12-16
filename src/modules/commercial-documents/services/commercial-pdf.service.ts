import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import puppeteer from 'puppeteer-core';
import { isAbsolute } from 'node:path';
import { type CommercialType, configuration } from '../utils/document-template-config.util';
import { documentProjection } from '../utils/document-projection.util';
import { pdfMarkup } from '../utils/commercial-pdf-markup.util';

@Injectable()
export class CommercialPdfService {
  private rendering = 0;

  async render(type: CommercialType, snapshot: unknown, rawLayout: unknown, draft: boolean, logo: string | null) {
    const layout = configuration(rawLayout, type);
    const executablePath = process.env.SLASH_PDF_CHROME ||
      (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '');
    if (!isAbsolute(executablePath) || this.rendering >= 2)
      throw new ServiceUnavailableException('Document renderer is unavailable. Try again shortly.');
    this.rendering++;
    const lifetime = new AbortController();
    const deadline = setTimeout(() => lifetime.abort(), 55000);
    const expired = new Promise<never>((_, reject) => {
      lifetime.signal.addEventListener('abort', () => reject(new Error('PDF render deadline reached.')), { once: true });
    });
    let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
    const print = async () => {
      browser = await puppeteer.launch({ executablePath, headless: true, timeout: 18000, protocolTimeout: 15000,
        signal: lifetime.signal, pipe: true, waitForInitialPage: false,
        args: ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run'] });
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setRequestInterception(true);
      page.on('request', request => {
        if (!request.isInterceptResolutionHandled())
          void (request.url() === logo && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) ? request.continue() : request.abort()).catch(() => undefined);
      });
      await page.setContent(pdfMarkup(documentProjection(snapshot, type), layout, draft, logo), { timeout: 12000 });
      const footerTemplate = '<div style="width:100%;padding:0 12mm;text-align:right;font:8pt Arial;color:#444;' +
        (layout.footer === 'rule' ? 'border-top:1px solid #ddd;' : '') +
        '">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>';
      const bytes = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true, timeout: 20000,
        displayHeaderFooter: layout.pageNumbers, footerTemplate, headerTemplate: '<span></span>' }));
      if (bytes.length > 12 * 1024 * 1024 || bytes.subarray(0, 5).toString() !== '%PDF-')
        throw new Error('PDF output contract');
      return bytes;
    };
    try {
      return await Promise.race([print(), expired]);
    } catch {
      throw new ServiceUnavailableException('Document rendering failed. Retry the same revision.');
    } finally {
      try {
        if (browser && !lifetime.signal.aborted) await Promise.race([browser.close(), expired]);
      } catch {
        lifetime.abort();
      } finally {
        clearTimeout(deadline);
        lifetime.abort();
        this.rendering--;
      }
    }
  }
}
