import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { readBuildManifest } from './buildManifest.js';

/** A project root, holding a manifest when one is given. */
function root(manifest?: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-manifest-'));
  fs.mkdirSync(path.join(dir, 'src', 'data'), { recursive: true });
  if (manifest !== undefined) {
    fs.writeFileSync(path.join(dir, 'src', 'data', '.build-manifest.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
  }
  return dir;
}

const saved = process.env.FORCE_FULL_REBUILD;
afterEach(() => {
  if (saved === undefined) delete process.env.FORCE_FULL_REBUILD;
  else process.env.FORCE_FULL_REBUILD = saved;
});

describe('readBuildManifest', () => {
  it('reads the changed ids of each collection as sets', () => {
    delete process.env.FORCE_FULL_REBUILD;
    const manifest = readBuildManifest(root({ changedIds: { 'bills-loader': ['119-HR-1', '119-S-5'] } }));
    assert.deepEqual([...manifest!.changedIds['bills-loader']], ['119-HR-1', '119-S-5']);
  });

  it('builds everything when there is no manifest, or one it cannot read', () => {
    delete process.env.FORCE_FULL_REBUILD;
    assert.equal(readBuildManifest(root()), null);
    assert.equal(readBuildManifest(root('{ not json')), null);
  });

  it('ignores a leftover manifest on a forced full build', () => {
    process.env.FORCE_FULL_REBUILD = 'true';
    assert.equal(readBuildManifest(root({ changedIds: { 'bills-loader': ['119-HR-1'] } })), null);
  });
});
