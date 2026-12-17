import fs from 'fs';
import { execFileSync } from 'child_process';
import type { BrowserInspectionResult, BrowserRuntimeStatus } from '../../src/types/openmanus.ts';
import { store } from '../db/store.ts';
import { sanitizeErrorMessage, validateExternalUrlWithDns } from '../security.ts';

let cachedPlaywrightAvailable: boolean | null = null;
let cachedReason = '';

export function detectPlaywrightRuntime(): { available: boolean; reason: string } {
  if (cachedPlaywrightAvailable !== null) {
    return { available: cachedPlaywrightAvailable, reason: cachedReason };
  }

  const chromiumPaths = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter(Boolean) as string[];

  const hasBinary = chromiumPaths.some((p) => fs.existsSync(p));
  let hasPlaywrightModule = false;
  try {
    const pwDir = `${process.cwd()}/node_modules/playwright`;
    hasPlaywrightModule = fs.existsSync(pwDir);
  } catch {
    hasPlaywrightModule = false;
  }

  if (hasBinary && hasPlaywrightModule) {
    cachedPlaywrightAvailable = true;
    cachedReason = 'Playwright and Chromium binary detected.';
  } else {
    try {
      execFileSync('which', ['chromium'], { stdio: 'ignore' });
      if (hasPlaywrightModule) {
        cachedPlaywrightAvailable = true;
        cachedReason = 'Playwright and Chromium detected on PATH.';
        return { available: true, reason: cachedReason };
      }
    } catch {
      // Not on PATH
    }

    cachedPlaywrightAvailable = false;
    cachedReason =
      'Interactive headless browser automation (Playwright/Chromium) is not installed in this deployment runtime. Safe server-side URL inspection remains available, and full interactive browser sessions can be enabled in a Docker/Render Playwright worker.';
  }

  return { available: cachedPlaywrightAvailable, reason: cachedReason };
}

export function getBrowserStatus(lastInspection?: BrowserInspectionResult): BrowserRuntimeStatus {
  const runtime = detectPlaywrightRuntime();
  const settings = store.getSettings();
  return {
    automationAvailable: runtime.available,
    engine: runtime.available ? 'Playwright Chromium' : 'Unavailable (Playwright/Chromium not installed)',
    reason: runtime.reason,
    urlInspectorAvailable: true,
    sensitiveConfirmationRequired: settings.requireBrowserActionConfirm,
    logs: store.listBrowserLogs(),
    lastInspection,
  };
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Safely fetches and inspects a public HTTP(S) page metadata & headings with DNS + redirect SSRF protection.
 * Does NOT execute page JS, bypass auth/CAPTCHA, or perform unconfirmed actions.
 */
export async function inspectPublicUrl(rawUrl: string): Promise<BrowserInspectionResult> {
  let currentUrl = await validateExternalUrlWithDns(rawUrl);

  try {
    let response: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent': 'OpenManus-Inspector/1.0',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
        },
        redirect: 'manual',
      });
      clearTimeout(timer);

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        if (!loc) break;
        const nextUrl = new URL(loc, currentUrl).toString();
        currentUrl = await validateExternalUrlWithDns(nextUrl);
        continue;
      }
      break;
    }

    if (!response) {
      throw new Error('No HTTP response received.');
    }

    const html = (await response.text()).slice(0, 300_000);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
    const headingMatches = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
      .map((m) => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, '')))
      .filter(Boolean)
      .slice(0, 12);
    const linksCount = (html.match(/<a\s+[^>]*href=/gi) || []).length;

    const strippedBody = decodeHtmlEntities(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
    ).slice(0, 1200);

    const result: BrowserInspectionResult = {
      url: currentUrl.toString(),
      statusCode: response.status,
      title: titleMatch ? decodeHtmlEntities(titleMatch[1]) : 'Untitled Page',
      description: descMatch ? decodeHtmlEntities(descMatch[1]) : 'No meta description found.',
      headings: headingMatches,
      linksCount,
      contentPreview: strippedBody,
      fetchedAt: new Date().toISOString(),
    };

    await store.addBrowserLog({
      action: 'inspect_url',
      target: result.url,
      status: 'ok',
      detail: `HTTP ${result.statusCode} · ${result.title} (${linksCount} links)`,
    });

    return result;
  } catch (err) {
    const msg = sanitizeErrorMessage(err);
    await store.addBrowserLog({
      action: 'inspect_url',
      target: currentUrl.toString(),
      status: 'error',
      detail: msg,
    });
    throw new Error(msg);
  }
}

export async function recordUnavailableBrowserAction(action: string, target?: string, confirmed?: boolean) {
  const runtime = detectPlaywrightRuntime();
  if (!runtime.available) {
    await store.addBrowserLog({
      action,
      target,
      status: 'unavailable',
      detail: 'Action blocked: Playwright/Chromium runtime is not installed in this environment.',
    });
    throw new Error(runtime.reason);
  }

  const sensitiveActions = new Set(['submit_form', 'purchase', 'payment', 'account_change']);
  if (sensitiveActions.has(action) && !confirmed) {
    await store.addBrowserLog({
      action,
      target,
      status: 'blocked',
      detail: 'Sensitive action blocked pending explicit user confirmation.',
    });
    throw new Error('Explicit user confirmation is required before executing sensitive browser actions.');
  }
}
