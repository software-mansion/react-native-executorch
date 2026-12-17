#!/usr/bin/env node
/**
 * Checks native lib release artifacts before they are uploaded.
 *
 *   node scripts/check-release-artifacts.js <dir>
 *
 * Every `*.tar.gz` in <dir> must hold no macOS metadata: no AppleDouble `._*`
 * entries and no extended attributes stored as pax headers. A Mac's tar hides
 * both, GNU tar extracts them, so a Linux install differs from a macOS one and
 * Expo's fingerprint with it (#1513). Each archive's `.sha256`, when present,
 * must match it.
 *
 * With --complete, <dir> must also hold every archive download-libs.js can
 * fetch, each with its `.sha256`: a missing one fails every install that needs it.
 *
 * Releases are immutable once published, so run this on the exact directory
 * that is uploaded, including assets copied from an earlier release.
 * package-release-artifacts.sh runs it on its output, publish-libs-release.sh
 * on the draft release before publishing it, and CI on the release
 * `nativeLibsVersion` pins.
 */
const { Buffer } = require('buffer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const XATTR_KEY = /^(LIBARCHIVE\.xattr\.|SCHILY\.xattr\.|SCHILY\.acl\.)/;

function isAppleDouble(name) {
  return path.posix.basename(name.replace(/\/+$/, '')).startsWith('._');
}

function readString(block, start, length) {
  const end = block.indexOf(0, start);
  return block.toString('utf8', start, end === -1 || end > start + length ? start + length : end);
}

function parsePax(data) {
  const records = {};
  let offset = 0;
  while (offset < data.length) {
    const space = data.indexOf(0x20, offset);
    if (space === -1) break;
    const length = parseInt(data.toString('utf8', offset, space), 10);
    if (!(length > 0)) break;
    const record = data.toString('utf8', space + 1, offset + length - 1);
    const equals = record.indexOf('=');
    if (equals !== -1) records[record.slice(0, equals)] = record.slice(equals + 1);
    offset += length;
  }
  return records;
}

/**
 * Lists the problems in one gzipped tar: AppleDouble entries, extended
 * attribute pax keys, and an entry cut off at the end of the stream. Reads it
 * as a stream, so large archives stay out of memory.
 * @param file Path of the `.tar.gz`.
 * @returns What it holds.
 */
function inspectArchive(file) {
  return new Promise((resolve, reject) => {
    const appleDouble = [];
    const xattrs = [];
    let entries = 0;
    let pending = Buffer.alloc(0);
    let skip = 0; // bytes of the current entry's data still to drop
    let collect = null; // { type, size, chunks } for pax/long-name data we read
    let paxPath = null;
    let longName = null;
    let ended = false;

    const onHeader = (block) => {
      if (block.every((b) => b === 0)) {
        ended = true;
        return;
      }
      const type = String.fromCharCode(block[156] || 0x30);
      const size = parseInt(readString(block, 124, 12).trim() || '0', 8);
      const padded = Math.ceil(size / 512) * 512;
      if (type === 'x' || type === 'g' || type === 'L' || type === 'K') {
        collect = { type, size, padded, chunks: [], read: 0 };
        return;
      }
      const prefix = readString(block, 345, 155);
      const name = longName || paxPath || (prefix ? `${prefix}/` : '') + readString(block, 0, 100);
      longName = null;
      paxPath = null;
      entries += 1;
      if (isAppleDouble(name)) appleDouble.push(name);
      skip = padded;
    };

    const onCollected = (data, type) => {
      if (type === 'L') {
        longName = data.toString('utf8').replace(/\0+$/, '');
        return;
      }
      if (type === 'K') return;
      const records = parsePax(data);
      const keys = Object.keys(records).filter((key) => XATTR_KEY.test(key));
      if (keys.length) xattrs.push(keys[0]);
      if (type === 'x' && records.path) paxPath = records.path;
    };

    const gunzip = zlib.createGunzip();
    gunzip.on('data', (chunk) => {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      let offset = 0;
      while (!ended) {
        if (skip > 0) {
          const take = Math.min(skip, pending.length - offset);
          skip -= take;
          offset += take;
          if (skip > 0) break;
          continue;
        }
        if (collect) {
          const take = Math.min(collect.padded - collect.read, pending.length - offset);
          collect.chunks.push(pending.subarray(offset, offset + take));
          collect.read += take;
          offset += take;
          if (collect.read < collect.padded) break;
          const data = Buffer.concat(collect.chunks).subarray(0, collect.size);
          const { type } = collect;
          collect = null;
          onCollected(data, type);
          continue;
        }
        if (pending.length - offset < 512) break;
        onHeader(pending.subarray(offset, offset + 512));
        offset += 512;
      }
      pending = Buffer.from(pending.subarray(offset));
    });
    gunzip.on('end', () => {
      // A gzip stream can end cleanly inside a tar entry; tar then fails to extract it.
      const truncated = !ended && (skip > 0 || collect !== null || pending.length > 0);
      resolve({ entries, appleDouble, xattrs, truncated });
    });
    gunzip.on('error', reject);
    fs.createReadStream(file).on('error', reject).pipe(gunzip);
  });
}

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(file)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Checks every archive in a directory.
 * @param dir Directory holding the `.tar.gz` files and their `.sha256`.
 * @returns One message per problem; empty when all are clean.
 */
async function checkArtifacts(dir) {
  const archives = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.tar.gz'))
    .sort();
  if (archives.length === 0) return [`${dir}: no .tar.gz archives`];
  const problems = [];
  for (const name of archives) {
    const file = path.join(dir, name);
    const { entries, appleDouble, xattrs, truncated } = await inspectArchive(file);
    const found = [];
    if (appleDouble.length)
      found.push(`${appleDouble.length} AppleDouble entries (${appleDouble[0]})`);
    if (xattrs.length) found.push(`${xattrs.length} xattr headers (${xattrs[0]})`);
    const hint = found.length
      ? '. Repack with COPYFILE_DISABLE=1 and bsdtar --no-mac-metadata --no-xattrs (scripts/package-release-artifacts.sh does).'
      : '';
    if (truncated) found.push('ends inside an entry (truncated)');
    if (entries === 0) found.push('no entries');
    const shaFile = `${file}.sha256`;
    if (fs.existsSync(shaFile)) {
      // download-libs.js compares the whole trimmed file, so `hash  name` fails there.
      const want = fs.readFileSync(shaFile, 'utf8').trim();
      const got = await sha256(file);
      if (want !== got) found.push(`.sha256 holds "${want}", archive is ${got}`);
    }
    if (found.length) problems.push(`${name}: ${found.join(', ')}${hint}`);
  }
  return problems;
}

/**
 * Lists the assets download-libs.js can fetch that <dir> lacks.
 * @param dir Directory holding the release assets.
 * @returns One message per missing file; empty when none is missing.
 */
function missingAssets(dir) {
  const { ALL_BACKENDS, ALL_LIBS, getArtifacts } = require('./download-libs');
  const targets = ['ios', 'android-arm64-v8a', 'android-x86_64'];
  // An install flag, not a property of the release: with it set,
  // getArtifacts lists the headers alone.
  const headersOnly = process.env.RNET_HEADERS_ONLY;
  delete process.env.RNET_HEADERS_ONLY;
  let artifacts;
  try {
    artifacts = getArtifacts(targets, { backends: ALL_BACKENDS, libs: ALL_LIBS });
  } finally {
    if (headersOnly !== undefined) process.env.RNET_HEADERS_ONLY = headersOnly;
  }
  const names = artifacts.flatMap((artifact) => [
    path.basename(artifact.cacheFile),
    path.basename(artifact.cacheChecksumFile),
  ]);
  return [...new Set(names)]
    .filter((name) => !fs.existsSync(path.join(dir, name)))
    .map((name) => `${name}: missing`);
}

async function main() {
  const args = process.argv.slice(2);
  const complete = args.includes('--complete');
  const dir = args.find((arg) => !arg.startsWith('--'));
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    console.error('Usage: node scripts/check-release-artifacts.js [--complete] <dir>');
    process.exit(2);
  }
  const problems = [...(complete ? missingAssets(dir) : []), ...(await checkArtifacts(dir))];
  const prefix = process.env.GITHUB_ACTIONS ? '::error::' : '';
  for (const problem of problems) console.error(`${prefix}${problem}`);
  if (problems.length) process.exit(1);
  console.log(`${dir}: every archive is clean`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { checkArtifacts, inspectArchive, missingAssets };
