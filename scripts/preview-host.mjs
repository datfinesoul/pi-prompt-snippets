import { createRequire } from 'node:module';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Development-only host. All writes stay in a disposable workspace.
export async function renderPreviews(width, rows, entry = process.env.PI_CODING_AGENT_ENTRY) {
  if (!entry || !isAbsolute(entry)) {
    throw new Error('Set PI_CODING_AGENT_ENTRY to the absolute path of installed Pi dist/index.js. Previews require installed Pi.');
  }
  await access(entry);
  const require = createRequire(pathToFileURL(entry));
  const { createJiti } = await import(require.resolve('jiti'));
  const tuiPath = require.resolve('@earendil-works/pi-tui');
  const tui = await import(pathToFileURL(tuiPath).href);
  const root = await mkdtemp(join(tmpdir(), 'snippet-preview-'));
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  const agentDir = join(root, 'agent');
  const cwd = join(root, 'project');
  process.env.PI_CODING_AGENT_DIR = agentDir;
  let component;
  let finish;
  const handlers = {};
  try {
    await mkdir(join(agentDir, 'prompt-snippets'), { recursive: true });
    await mkdir(join(cwd, '.pi', 'prompt-snippets'), { recursive: true });
    await writeFile(join(agentDir, 'prompt-snippets', 'technical-decision.md'), '---\nname: Technical decision summary\ndescription: Concise, evidence-based decision summary\n---\nSummarize the decision and its evidence.');
    await writeFile(join(cwd, '.pi', 'prompt-snippets', 'code-review.md'), '---\nname: Code review\ndescription: Report critical bugs and major inconsistencies\n---\nReport critical bugs and major inconsistencies.');
    const skillPath = join(root, 'handoff.md');
    await writeFile(skillPath, '---\nname: handoff\ndescription: Save context for another session\ndisable-model-invocation: true\n---\nSave a self-contained handoff for another session.');
    const jiti = createJiti(import.meta.url, { alias: {
      '@earendil-works/pi-coding-agent': entry,
      '@earendil-works/pi-tui': tuiPath,
    } });
    const { default: extension } = await jiti.import(fileURLToPath(new URL('../extensions/prompt-snippets/index.ts', import.meta.url)));
    let command;
    extension({
      on(name, handler) { handlers[name] = handler; },
      registerShortcut() {},
      registerCommand(_name, value) { command = value; },
      getCommands() { return [{ name: 'skill:handoff', description: 'Save context for another session', source: 'skill',
        sourceInfo: { path: skillPath, scope: 'project', source: 'preview', origin: 'top-level' } }]; },
    });
    const keybindings = new tui.KeybindingsManager(tui.TUI_KEYBINDINGS);
    // As in pi-questions previews, omit theme colors but keep installed TUI layout.
    const theme = { fg: (_color, text) => text, bold: text => text };
    const ctx = {
      cwd, mode: 'tui', hasUI: true, isProjectTrusted: () => true,
      ui: {
        theme, notify() {}, setWidget() {}, getEditorText: () => '', setEditorText() {},
        custom(factory) {
          return new Promise(resolve => {
            finish = resolve;
            component = factory({ terminal: { rows, columns: width }, requestRender() {} }, theme, keybindings, resolve);
          });
        },
      },
    };
    const output = [];
    const capture = async (label, keys) => {
      component = undefined;
      const pending = command.handler('', ctx);
      try {
        if (!component) throw new Error('The snippet picker did not open.');
        for (const key of keys) component.handleInput(key);
        const lines = component.render(width);
        if (lines.length > rows || lines.some(line => tui.visibleWidth(line) > width)) {
          throw new Error(`${label} exceeds terminal dimensions.`);
        }
        const clean = lines.map(line => tui.stripTerminalSequences(line).trimEnd()).join('\n');
        // Normalize the temporary suffix, including paths wrapped across lines.
        const suffix = root.slice(-6);
        const pattern = new RegExp(suffix.split('').map(char => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\n?'), 'g');
        const stable = clean.replace(pattern, match => match.replace(/[^\n]/g, 'X'));
        output.push({ label, lines: stable.split('\n') });
      } finally {
        finish?.(false);
        component?.dispose?.();
        await pending;
      }
    };
    const up = '\x1b[A';
    const down = '\x1b[B';
    await capture('LIST', []);
    await capture('HELP', ['?']);
    await capture('SELECTED', ['1', '2']);
    await capture('PREVIEW', ['\t']);
    await capture('REORDER', ['r']);
    await capture('MOVE', ['r', '\r', down]);
    await capture('SKILL', [up]);
    await capture('SKILL-HELP', [up, '?']);
    await capture('PREVIEW-HELP', ['\t', '?']);
    await capture('HELP-BACK-LIST', ['?', '\x1b']);
    await capture('HELP-BACK-PREVIEW', ['\t', '?', '?']);
    await capture('REMOVED-PIN-KEYS', ['p', 'u']);
    return output;
  } finally {
    handlers.session_shutdown?.();
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
    await rm(root, { recursive: true, force: true });
  }
}
