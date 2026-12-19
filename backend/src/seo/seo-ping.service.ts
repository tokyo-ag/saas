import { Injectable, Logger } from '@nestjs/common';

const SITE_URL = process.env.SITE_URL ?? 'https://comiu.link';
const SITEMAP_URL = `${SITE_URL}/sitemap.xml`;

@Injectable()
export class SeoPingService {
  private readonly logger = new Logger(SeoPingService.name);

  async pingSitemap(): Promise<void> {
    // Google /ping (404) and Bing /ping (410) are both deprecated endpoints.
    // Sitemap is referenced in robots.txt and submitted via GSC manually.
    this.logger.log(`Sitemap updated: ${SITEMAP_URL} (robots.txt reference active)`);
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
