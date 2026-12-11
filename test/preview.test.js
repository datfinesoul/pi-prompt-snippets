import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const realPi = { skip: !process.env.PI_CODING_AGENT_ENTRY && 'Set PI_CODING_AGENT_ENTRY to preview installed Pi' };
const script = new URL('../scripts/preview.mjs', import.meta.url).pathname;
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const labels = ['LIST', 'HELP', 'SELECTED', 'PREVIEW', 'REORDER', 'MOVE', 'SKILL', 'SKILL-HELP', 'PREVIEW-HELP', 'HELP-BACK-LIST', 'HELP-BACK-PREVIEW', 'REMOVED-PIN-KEYS'];

test('preview renders the real picker at wide, narrow, and short terminal sizes', realPi, () => {
  for (const [width, rows] of [[88, 24], [40, 24], [20, 12]]) {
    const result = run('--width', String(width), '--rows', String(rows));
    assert.equal(result.status, 0, result.stderr);
    for (const label of labels) assert.ok(result.stdout.includes(`${label}\n`));
    assert.doesNotMatch(result.stdout, /[\u001b\u0007]/);
    for (const sample of result.stdout.trimEnd().split(/\n\n(?=[A-Z][A-Z-]*\n)/)) {
      const lines = sample.split('\n');
      const footer = lines.at(-2);
      assert.doesNotMatch(footer, /\.\.\.|…/, 'Footer must not truncate an action');
      assert.match(footer, /Esc/, 'Footer always retains a way back');
    }
    assert.equal(result.stdout, run('--width', String(width), '--rows', String(rows)).stdout);
  }
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  for (const text of ['Code review -', 'Release notes -', 'Technical decision summary -', 'Prompt snippets — help']) {
    assert.ok(result.stdout.includes(text), text);
  }
  assert.doesNotMatch(result.stdout, /AGENTS\.md|PINNED|[Pp]in\b/);
  const help = result.stdout.split('HELP\n')[1].split('\nSELECTED\n')[0];
  assert.match(help, /Space Toggle the highlighted snippet/);
  assert.match(help, /r Reorder snippets \(from the list\)/);
  const skillHelp = result.stdout.split('SKILL-HELP\n')[1].split('\nPREVIEW-HELP\n')[0];
  assert.match(skillHelp, /Enter Insert the skill command into the editor/);
  assert.doesNotMatch(skillHelp, /Space Toggle/);
  const preview = result.stdout.split('PREVIEW\n')[1].split('\nREORDER\n')[0];
  assert.match(preview, /bundled ·/);
  assert.match(preview, /Enter apply · ← back · \? help · Esc back/);
  const sample = (label) => result.stdout.split(`${label}\n`)[1].split(/\n\n(?=[A-Z][A-Z-]*\n)/)[0].trimEnd();
  assert.equal(sample('HELP-BACK-LIST'), sample('LIST'));
  assert.equal(sample('HELP-BACK-PREVIEW'), sample('PREVIEW'));
  assert.equal(sample('REMOVED-PIN-KEYS'), sample('LIST'));
  assert.doesNotMatch(result.stdout, /\[project\]|\[global\]/);
  assert.match(result.stdout, /Space toggle · Enter apply · → preview · \? help · Esc cancel/);
  assert.match(result.stdout, /● 1 Ask questions/);
  assert.match(result.stdout, /↕ 2 Ask questions/);
});

test('preview refuses missing Pi instead of generating substitute UI', () => {
  for (const entry of ['', 'relative/index.js', '/nonexistent/pi-snippets-preview/dist/index.js']) {
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, PI_CODING_AGENT_ENTRY: entry } });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Cannot generate previews:/);
    assert.equal(result.stdout, '');
  }
});

test('preview leaves the configured agent directory unchanged', realPi, async () => {
  const root = await mkdtemp(join(tmpdir(), 'snippet-preview-safety-'));
  try {
    await writeFile(join(root, 'AGENTS.md'), 'Do not change these instructions.\n');
    await writeFile(join(root, 'prompt-snippets.json'), '{"showOnDemandSkills":false}\n');
    const result = spawnSync(process.execPath, [script], {
      encoding: 'utf8', env: { ...process.env, PI_CODING_AGENT_DIR: root },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(await readFile(join(root, 'AGENTS.md'), 'utf8'), 'Do not change these instructions.\n');
    assert.equal(await readFile(join(root, 'prompt-snippets.json'), 'utf8'), '{"showOnDemandSkills":false}\n');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('preview loads edited working-tree source without reload', realPi, async () => {
  const root = await mkdtemp(join(tmpdir(), 'snippet-preview-copy-'));
  try {
    for (const name of ['package.json', 'scripts', 'src', 'extensions']) {
      await cp(new URL(`../${name}`, import.meta.url), join(root, name), { recursive: true });
    }
    const path = join(root, 'extensions/prompt-snippets/index.ts');
    const before = await readFile(path, 'utf8');
    await writeFile(path, before.replace('INSTRUCTIONS — for this request', 'FRESH WORKING TREE'));
    const result = spawnSync(process.execPath, [join(root, 'scripts/preview.mjs')], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /FRESH WORKING TREE/);
    assert.doesNotMatch(result.stdout, /INSTRUCTIONS — for this request/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('preview rejects invalid arguments', () => {
  for (const args of [['--width'], ['--width', '19'], ['--width', '241'], ['--width', '40.5'], ['--rows', '11'], ['--rows', '81'], ['--other', '40']]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Usage:/);
    assert.equal(result.stdout, '');
  }
});
