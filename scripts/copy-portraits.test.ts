import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readVotesData } from '../src/utils/votesData.js';
import { copyPortraits } from './copy-portraits.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'votes');

/** The fixture data, with two members given a portrait file. */
function withPortraits(dataDir: string) {
  const data = readVotesData(FIXTURES);
  const [a, b] = [...data.legislators.keys()];
  fs.mkdirSync(path.join(dataDir, 'legislators', 'portraits'), { recursive: true });
  for (const id of [a, b]) {
    fs.writeFileSync(path.join(dataDir, 'legislators', 'portraits', `${id}.jpg`), `jpeg ${id}`);
    data.legislators.set(id, { ...data.legislators.get(id)!, portrait: { file: `portraits/${id}.jpg` } });
  }
  return { data, ids: [a, b] };
}

describe('copyPortraits', () => {
  it('copies each named portrait and clears ones no longer named', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'portraits-'));
    try {
      const dataDir = path.join(root, 'data');
      const publicDir = path.join(root, 'public');
      const { data, ids } = withPortraits(dataDir);
      fs.mkdirSync(path.join(publicDir, 'images', 'legislators'), { recursive: true });
      fs.writeFileSync(path.join(publicDir, 'images', 'legislators', 'X000000.jpg'), 'stale');
      assert.equal(copyPortraits({ data, dataDir, publicDir }), 2);
      const held = fs.readdirSync(path.join(publicDir, 'images', 'legislators')).sort();
      assert.deepEqual(held, ids.map(id => `${id}.jpg`).sort());
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('throws when a named portrait is missing', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'portraits-'));
    try {
      const dataDir = path.join(root, 'data');
      const { data, ids } = withPortraits(dataDir);
      fs.rmSync(path.join(dataDir, 'legislators', 'portraits', `${ids[0]}.jpg`));
      assert.throws(() => copyPortraits({ data, dataDir, publicDir: path.join(root, 'public') }), /named but missing/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
