import { Injectable, Logger } from '@nestjs/common';

const SITE_URL = process.env.SITE_URL ?? 'https://comiu.link';
const SITEMAP_URL = `${SITE_URL}/sitemap.xml`;

@Injectable()
export class SeoPingService {
  private readonly logger = new Logger(SeoPingService.name);

  async pingSitemap(): Promise<void> {
    const targets = [
      `https://www.google.com/ping?sitemap=${encodeURIComponent(SITEMAP_URL)}`,
      `https://www.bing.com/ping?sitemap=${encodeURIComponent(SITEMAP_URL)}`,
    ];
    await Promise.allSettled(
      targets.map(async (url) => {
        try {
          const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(8000) });
          this.logger.log(`Sitemap ping ${res.ok ? 'OK' : 'FAIL'} [${res.status}]: ${url}`);
        } catch (err: unknown) {
          this.logger.warn(`Sitemap ping error: ${url} — ${(err as Error).message}`);
        }
      }),
    );
  }

  async notifyIndexing(pageUrl: string): Promise<void> {
    const key = process.env.GOOGLE_INDEXING_API_KEY;
    if (!key) return;
    try {
      const res = await fetch(
        `https://indexing.googleapis.com/v3/urlNotifications:publish?key=${key}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: pageUrl, type: 'URL_UPDATED' }),
          signal: AbortSignal.timeout(10000),
        },
      );
      this.logger.log(`Indexing API ${res.ok ? 'OK' : 'FAIL'} [${res.status}]: ${pageUrl}`);
    } catch (err: unknown) {
      this.logger.warn(`Indexing API error: ${pageUrl} — ${(err as Error).message}`);
    }
  }
}
