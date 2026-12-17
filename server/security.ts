import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import type { Request, Response, NextFunction } from 'express';

const FORBIDDEN_SEGMENTS = new Set(['.git', 'node_modules', '.env', '.env.local', '.env.production']);

export function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{3,64}$/.test(id);
}

/**
 * Resolves a relative file path strictly inside baseDir, preventing path traversal,
 * null bytes, and access to sensitive hidden/system directories.
 */
export function resolveSafeWorkspacePath(baseDir: string, relativePath: string): string {
  if (typeof relativePath !== 'string') {
    throw new Error('Invalid file path.');
  }
  const trimmed = relativePath.trim();
  if (!trimmed || trimmed.includes('\0')) {
    throw new Error('Invalid file path.');
  }

  const normalizedRel = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalizedRel.split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new Error('File path cannot be empty.');
  }

  for (const seg of segments) {
    if (seg === '.' || seg === '..' || FORBIDDEN_SEGMENTS.has(seg) || seg.startsWith('.env')) {
      throw new Error(`Forbidden path segment: ${seg}`);
    }
  }

  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);

  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Path traversal denied: path escapes workspace root.');
  }

  return resolvedTarget;
}

export function resolveSafeDirectoryPath(baseDir: string, relativeDir: string): string {
  if (!relativeDir || relativeDir.trim() === '' || relativeDir.trim() === '/' || relativeDir.trim() === '.') {
    return path.resolve(baseDir);
  }
  return resolveSafeWorkspacePath(baseDir, relativeDir);
}

/**
 * Verifies existing paths (or existing parent directories for new files) do not escape baseDir via symlinks.
 */
export function assertRealPathInsideBase(baseDir: string, targetPath: string): void {
  const realBase = fs.realpathSync(path.resolve(baseDir));
  let checkPath = path.resolve(targetPath);
  while (!fs.existsSync(checkPath)) {
    const parent = path.dirname(checkPath);
    if (parent === checkPath) break;
    checkPath = parent;
  }
  if (fs.existsSync(checkPath)) {
    const realTarget = fs.realpathSync(checkPath);
    if (realTarget !== realBase && !realTarget.startsWith(realBase + path.sep)) {
      throw new Error('Symlink escape denied: path resolves outside workspace.');
    }
  }
}

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

export function isBlockedIpAddress(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (isPrivateIpv4(v4)) return true;
  }
  if (normalized.startsWith('fe80:') || normalized.startsWith('fc00:') || normalized.startsWith('fd')) {
    return true;
  }
  if (net.isIPv4(normalized) && isPrivateIpv4(normalized)) {
    return true;
  }
  return false;
}

/**
 * Validates external URLs against SSRF targets (localhost, link-local metadata, RFC1918, and DNS resolution).
 */
export function validateExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not permitted.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isBlockedIpAddress(host)
  ) {
    throw new Error('Access to loopback, private, or link-local addresses is blocked.');
  }

  return parsed;
}

export async function validateExternalUrlWithDns(rawUrl: string): Promise<URL> {
  const parsed = validateExternalUrl(rawUrl);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');

  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) {
      throw new Error('Target IP address is blocked.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) {
      throw new Error('Host resolution returned no addresses.');
    }
    for (const rec of records) {
      if (isBlockedIpAddress(rec.address)) {
        throw new Error('Target hostname resolves to a blocked internal IP address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('blocked')) {
      throw err;
    }
    throw new Error(`DNS lookup failed for ${host}.`);
  }

  return parsed;
}

export function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown server error');
  return raw
    .replace(/(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z\-_]{16,}|gsk_[0-9A-Za-z\-_]{16,})/g, '[REDACTED]')
    .slice(0, 600);
}

/**
 * Compares two secrets/tokens in constant time over fixed-length SHA-256 digests
 * so neither token length nor byte prefixes leak via timing side-channels.
 */
export function safeCompareTokens(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided, 'utf-8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf-8').digest();
  return crypto.timingSafeEqual(a, b);
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();

    if (buckets.size > 500) {
      for (const [key, bucket] of buckets.entries()) {
        if (now > bucket.resetAt) {
          buckets.delete(key);
        }
      }
    }

    const existing = buckets.get(ip);

    if (!existing || now > existing.resetAt) {
      buckets.set(ip, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Rate limit exceeded. Try again in ${retryAfterSec}s.`,
      });
    }

    existing.count += 1;
    return next();
  };
}
