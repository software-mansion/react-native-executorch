/**
 * scripts/check-release-artifacts.js, which gates native lib archives before
 * upload (releases are immutable) and in CI. The archives are built here so
 * the test does not depend on which tar the machine has.
 */
import { createHash } from 'crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { gzipSync } from 'zlib';

const { checkArtifacts, missingAssets } = require('../../scripts/check-release-artifacts.js');

type Entry = { name: string; data?: string; pax?: Record<string, string> };

function header(name: string, size: number, type: string): Buffer {
  const block = Buffer.alloc(512);
  block.write(name, 0, 100);
  block.write('0000644\0', 100);
  block.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
  block.write('        ', 148);
  block.write(type, 156);
  block.write('ustar\0' + '00', 257);
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return block;
}

function padded(data: Buffer): Buffer {
  return Buffer.concat([data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
}

function paxRecord(key: string, value: string): string {
  const body = ` ${key}=${value}\n`;
  for (let digits = 1; ; digits++) {
    const total = digits + body.length;
    if (String(total).length === digits) return `${total}${body}`;
  }
}

function tar(entries: Entry[]): Buffer {
  const blocks: Buffer[] = [];
  for (const { name, data = '', pax } of entries) {
    if (pax) {
      const records = Buffer.from(
        Object.entries(pax)
          .map(([key, value]) => paxRecord(key, value))
          .join('')
      );
      blocks.push(header('PaxHeader', records.length, 'x'), padded(records));
    }
    const content = Buffer.from(data);
    blocks.push(header(name, content.length, '0'), padded(content));
  }
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}

function archive(entries: Entry[]): Buffer {
  return gzipSync(tar(entries));
}

let dir: string;

function write(name: string, entries: Entry[], sha?: string) {
  const bytes = archive(entries);
  writeFileSync(join(dir, name), bytes);
  if (sha !== undefined) {
    writeFileSync(
      join(dir, `${name}.sha256`),
      `${sha || createHash('sha256').update(bytes).digest('hex')}\n`
    );
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rnet-release-artifacts-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('checkArtifacts', () => {
  it('accepts clean archives with matching checksums', async () => {
    write('core-ios.tar.gz', [{ name: './lib/x.a', data: 'x' }], '');
    write('headers.tar.gz', [{ name: './include/a.h', data: '#pragma once' }]);
    expect(await checkArtifacts(dir)).toEqual([]);
  });

  it('flags AppleDouble entries, also when the name comes from a pax header', async () => {
    write('mlx-ios.tar.gz', [
      { name: './._libMLXBackend.a', data: 'meta' },
      { name: './short', pax: { path: './libs/executorch/._mlx.metallib' } },
    ]);
    const [problem] = await checkArtifacts(dir);
    expect(problem).toMatch(/^mlx-ios\.tar\.gz: 2 AppleDouble entries/);
  });

  it('flags extended attributes stored as pax headers', async () => {
    write('xnnpack-ios.tar.gz', [
      {
        name: './XnnpackBackend.xcframework/Info.plist',
        pax: { 'LIBARCHIVE.xattr.com.apple.provenance': 'x' },
      },
      { name: './clean.txt', pax: { mtime: '1700000000' } },
    ]);
    const [problem] = await checkArtifacts(dir);
    expect(problem).toMatch(/1 xattr headers \(LIBARCHIVE\.xattr\.com\.apple\.provenance\)/);
  });

  it('flags a checksum that does not match its archive', async () => {
    write('qnn-android-arm64-v8a.tar.gz', [{ name: './a.so', data: 'a' }], '0'.repeat(64));
    const [problem] = await checkArtifacts(dir);
    expect(problem).toMatch(/\.sha256 holds "0{64}", archive is [0-9a-f]{64}/);
  });

  it('flags a checksum file with a filename, which the installer rejects', async () => {
    write('core-ios.tar.gz', [{ name: './a.a', data: 'a' }]);
    const bytes = archive([{ name: './a.a', data: 'a' }]);
    const hash = createHash('sha256').update(bytes).digest('hex');
    writeFileSync(join(dir, 'core-ios.tar.gz.sha256'), `${hash}  core-ios.tar.gz\n`);
    const [problem] = await checkArtifacts(dir);
    expect(problem).toMatch(
      /^core-ios\.tar\.gz: \.sha256 holds "[0-9a-f]{64} {2}core-ios\.tar\.gz"/
    );
  });

  it('flags a valid gzip stream that ends inside a tar entry', async () => {
    const whole = tar([{ name: './lib.so', data: 'x'.repeat(600) }]);
    writeFileSync(join(dir, 'vulkan-ios.tar.gz'), gzipSync(whole.subarray(0, 512 + 300)));
    const [problem] = await checkArtifacts(dir);
    expect(problem).toMatch(/^vulkan-ios\.tar\.gz: ends inside an entry \(truncated\)$/);
  });

  it('fails on a directory without archives', async () => {
    expect(await checkArtifacts(dir)).toEqual([`${dir}: no .tar.gz archives`]);
  });

  it('lists every asset download-libs.js fetches that is missing', () => {
    write('headers.tar.gz', [{ name: './include/a.h', data: 'a' }]);
    const missing = missingAssets(dir);
    expect(missing).not.toContain('headers.tar.gz: missing');
    expect(missing).toContain('headers.tar.gz.sha256: missing');
    expect(missing).toContain('qnn-android-arm64-v8a.tar.gz: missing');
    expect(missing).not.toContain('qnn-android-x86_64.tar.gz: missing');
    expect(missing).toHaveLength(27);
  });

  it('lists every asset even when RNET_HEADERS_ONLY is set', () => {
    process.env.RNET_HEADERS_ONLY = '1';
    try {
      expect(missingAssets(dir)).toHaveLength(28);
      expect(process.env.RNET_HEADERS_ONLY).toBe('1');
    } finally {
      delete process.env.RNET_HEADERS_ONLY;
    }
  });
});
