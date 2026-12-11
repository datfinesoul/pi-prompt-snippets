/**
 * Prompt Snippets: mix-and-match single-purpose prompt rules.
 *
 * Snippets are Markdown files merged from three layers, lowest precedence
 * first: bundled defaults, the global snippet directory, and the trusted
 * project's `.pi/prompt-snippets` directory. Selected snippets form one instructions
 * block after the next interactive request, then the selection is cleared.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getAgentDir, parseFrontmatter } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Key, matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { loadSnippets, readSettings, writeProjectOrder } from "../../src/snippets.ts";
import type { Snippet, SnippetLayer } from "../../src/snippets.ts";
import { applyInputSnippets, loadOnDemandSkills, skillEditorText } from "../../src/skills.ts";
import type { SkillItem } from "../../src/skills.ts";

type MenuItem = Snippet | SkillItem;
const isSkill = (item: MenuItem): item is SkillItem => "kind" in item && item.kind === "skill";

const extensionDirectory = dirname(fileURLToPath(import.meta.url));
const bundledSnippetsDirectory = join(extensionDirectory, "snippets");
const globalSnippetsDirectory = join(getAgentDir(), "prompt-snippets");
const settingsPath = join(getAgentDir(), "prompt-snippets.json");
const PROJECT_SNIPPETS_DIRECTORY = join(".pi", "prompt-snippets");
const PROJECT_SETTINGS_PATH = join(".pi", "prompt-snippets.json");
const WIDGET_ID = "prompt-snippets";

/**
 * State shared by every loaded copy of this extension. If the package is
 * accidentally loaded twice (for example, a package install plus a manual copy
 * in an extensions directory), only the most recently loaded copy transforms
 * input, so snippets are never applied twice.
 */
interface SharedState {
  owner: symbol;
  enabled: Set<string>;
}
const SHARED_STATE_KEY = Symbol.for("@datfinesoul/pi-prompt-snippets");
const globalRegistry = globalThis as typeof globalThis & { [SHARED_STATE_KEY]?: SharedState };

/** Remove terminal control sequences from untrusted text before rendering it. */
function safeDisplay(value: string): string {
  return value
    .replace(/\x1B(?:[@-_]|\[[0-?]*[ -/]*[@-~])/g, "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
}

function snippetLayers(ctx: ExtensionContext): SnippetLayer[] {
  const layers: SnippetLayer[] = [
    { source: "bundled", directory: bundledSnippetsDirectory },
    { source: "global", directory: globalSnippetsDirectory },
  ];
  // Project snippets are injected into prompts, so honor Pi's project trust.
  if (ctx.isProjectTrusted()) {
    layers.push({ source: "project", directory: join(ctx.cwd, PROJECT_SNIPPETS_DIRECTORY) });
  }
  return layers;
}

/** Read the effective menu settings. Project values require project trust. */
function readMenuSettings(ctx: ExtensionContext, onWarning: (message: string) => void = () => {}) {
  const globalSettings = readSettings(settingsPath, { onWarning });
  if (!ctx.isProjectTrusted()) return globalSettings;
  return readSettings(join(ctx.cwd, PROJECT_SETTINGS_PATH), {
    defaults: globalSettings,
    project: true,
    onWarning,
  });
}

import { registerConfigurationGuidance } from "../../src/configuration-guidance.ts";

export default function promptSnippets(pi: ExtensionAPI) {
  registerConfigurationGuidance(pi, import.meta.url);
  const instance = Symbol("prompt-snippets-instance");
  const shared: SharedState = globalRegistry[SHARED_STATE_KEY] ?? { owner: instance, enabled: new Set() };
  shared.owner = instance;
  globalRegistry[SHARED_STATE_KEY] = shared;
  const isOwner = () => shared.owner === instance;

  const settings = readSettings(settingsPath);
  // Snippets last seen on disk (sorted). Refreshed whenever the menu opens or a message is sent.
  let snippets: Snippet[] = [];

  function refresh(ctx: ExtensionContext, menuSettings = readMenuSettings(ctx)) {
    snippets = loadSnippets(snippetLayers(ctx), menuSettings.order);
    // Drop toggles for snippets that no longer exist.
    for (const id of shared.enabled) {
      if (!snippets.some((s) => s.id === id)) shared.enabled.delete(id);
    }
  }

  function updateWidget(ctx: ExtensionContext) {
    if (!ctx.hasUI || ctx.mode !== "tui") return;
    const active = snippets.filter((s) => shared.enabled.has(s.id));
    if (active.length === 0) {
      ctx.ui.setWidget(WIDGET_ID, undefined);
      return;
    }

    const theme = ctx.ui.theme;
    ctx.ui.setWidget(WIDGET_ID, [
      theme.fg("accent", `Instructions: ${active.map((s) => safeDisplay(s.name)).join(" · ")}`),
    ]);
  }

  async function openMenu(ctx: ExtensionContext) {
    if (ctx.mode !== "tui") {
      ctx.ui.notify("Snippet menu requires interactive mode", "warning");
      return;
    }

    // Menu settings can honor project trust and refresh without re-registering shortcuts.
    const onWarning = (message: string) => ctx.ui.notify(safeDisplay(message), "warning");
    const menuSettings = readMenuSettings(ctx, onWarning);
    refresh(ctx, menuSettings);
    const { skills, warnings } = menuSettings.showOnDemandSkills
      ? loadOnDemandSkills(pi.getCommands(), parseFrontmatter)
      : { skills: [], warnings: [] };
    for (const warning of warnings) ctx.ui.notify(warning, "warning");

    if (snippets.length === 0 && skills.length === 0) {
      ctx.ui.notify(
        `${menuSettings.showOnDemandSkills ? "No snippets or on-demand skills found." : "No snippets found."} Add Markdown files to ${globalSnippetsDirectory} or ${PROJECT_SNIPPETS_DIRECTORY}/`,
        "warning",
      );
      updateWidget(ctx);
      return;
    }

    // Working copy; only committed on confirm.
    const working = new Set(shared.enabled);
    let editorText: string | undefined;

    const confirmed = await ctx.ui.custom<boolean>((tui, theme, _keybindings, done) => {
      const snippetItems = [...snippets];
      let items: MenuItem[] = [...snippetItems, ...skills];

      let helpReturn: "list" | "preview" = "list";
      let helpScroll = 0;
      let mode: "help" | "list" | "preview" | "reorder" | "move" = "list";
      let cursor = 0;
      let listScroll = 0;
      let previewScroll = 0;
      let grabbedId: string | null = null;
      let moveOrigin: number | null = null;

      const itemRow = (snippet: MenuItem, idx: number, width: number): string => {
        const pointer = idx === cursor ? theme.fg("accent", "> ") : "  ";
        const checkbox = isSkill(snippet) ? theme.fg("accent", "↳")
          : snippet.id === grabbedId ? theme.fg("accent", "↕")
          : working.has(snippet.id) ? theme.fg("success", "●") : theme.fg("dim", "○");
        const number = !isSkill(snippet) && idx < 9 ? String(idx + 1) : "·";
        const desc = snippet.description ? theme.fg("dim", ` - ${safeDisplay(snippet.description)}`) : "";
        return truncateToWidth(`${pointer}${checkbox} ${number} ${theme.bold(safeDisplay(snippet.name))}${desc}`, width);
      };

      /** List rows with the item index each row corresponds to (null for headers/blanks). */
      const buildListRows = (width: number): { text: string; itemIndex: number | null }[] => {
        const rows: { text: string; itemIndex: number | null }[] = [];
        if (snippetItems.length > 0) {
          rows.push({ text: theme.fg("dim", "INSTRUCTIONS — for this request"), itemIndex: null });
          snippetItems.forEach((s, i) => rows.push({ text: itemRow(s, i, width), itemIndex: i }));
        }
        if (skills.length > 0) {
          if (snippetItems.length > 0) rows.push({ text: "", itemIndex: null });
          rows.push({ text: theme.fg("dim", "SKILLS — on-demand only"), itemIndex: null });
          skills.forEach((s, i) => rows.push({
            text: itemRow(s, snippetItems.length + i, width), itemIndex: snippetItems.length + i,
          }));
        }
        return rows;
      };

      const buildPreviewRows = (snippet: MenuItem, width: number): string[] => {
        const rows: string[] = [];
        rows.push(truncateToWidth(theme.bold(safeDisplay(snippet.name)), width));
        const source = isSkill(snippet)
          ? `${snippet.command} · ${snippet.source} · ${snippet.path}`
          : `${snippet.source} · ${snippet.path}`;
        rows.push(...wrapTextWithAnsi(theme.fg("dim", safeDisplay(source)), width).map((line) => truncateToWidth(line, width)));
        rows.push(theme.fg("dim", "─".repeat(Math.min(width, 40))));
        for (const line of safeDisplay(snippet.body).split("\n")) {
          for (const wrapped of wrapTextWithAnsi(line, width)) {
            rows.push(truncateToWidth(wrapped, width));
          }
        }
        return rows;
      };

      /**
       * Slice `lines` to a scrollable viewport of at most `maxView` lines,
       * reserving indicator slots when clipped. When `focusRow` is given,
       * scrolls so it stays visible.
       */
      const viewport = (
        lines: string[],
        scroll: number,
        maxView: number,
        focusRow?: number,
      ): { out: string[]; scroll: number } => {
        const clipped = lines.length > maxView;
        const view = clipped ? Math.max(1, maxView - 2) : maxView;

        let s = Math.min(Math.max(0, scroll), Math.max(0, lines.length - view));
        if (focusRow !== undefined) {
          if (focusRow < s) s = focusRow;
          else if (focusRow >= s + view) s = focusRow - view + 1;
        }

        const visible = lines.slice(s, s + view);
        if (!clipped) return { out: visible, scroll: s };

        const above = s;
        const below = lines.length - (s + view);
        return {
          out: [
            above > 0 ? theme.fg("dim", `  ↑ ${above} more`) : "",
            ...visible,
            below > 0 ? theme.fg("dim", `  ↓ ${below} more`) : "",
          ],
          scroll: s,
        };
      };

      const confirm = () => {
        const item = items[cursor];
        if (isSkill(item)) {
          const text = skillEditorText(item.command, ctx.ui.getEditorText());
          if (text === null) {
            ctx.ui.notify("Draft starts with a slash command. Clear it before choosing a skill.", "warning");
            return;
          }
          editorText = text;
        } else if (working.size === 0) {
          // Like CBC, Enter uses the highlighted snippet when none are checked.
          working.add(item.id);
        }
        done(true);
      };

      /** Restore the grabbed snippet to its position before the move. */
      const revertMove = () => {
        if (moveOrigin !== null && cursor !== moveOrigin) {
          const [moved] = snippetItems.splice(cursor, 1);
          snippetItems.splice(moveOrigin, 0, moved);
          cursor = moveOrigin;
          items = [...snippetItems, ...skills];
        }
        grabbedId = null;
        moveOrigin = null;
        mode = "reorder";
      };

      /** Save the full snippet order to the trusted project settings file. */
      const saveOrder = () => {
        try {
          writeProjectOrder(join(ctx.cwd, PROJECT_SETTINGS_PATH), snippetItems.map((s) => s.id), getAgentDir());
          return true;
        } catch (error) {
          ctx.ui.notify(
            safeDisplay(`Cannot save snippet order: ${error instanceof Error ? error.message : String(error)}`),
            "error",
          );
          return false;
        }
      };

      return {
        render(width: number): string[] {
          // Reserve lines for: top border, title, blank, blank, hints, bottom border.
          const maxView = Math.max(1, tui.terminal.rows - 7);

          let content: string[];
          let title: string;
          let hints: string;
          if (mode === "help") {
            const item = items[cursor];
            title = "Prompt snippets — help";
            const lines = [
              "NAVIGATION — selection and preview",
              "↑↓ Move between items or scroll the preview",
              "→ / Tab Preview the highlighted item",
              "← / Tab / Esc Return from preview",
              ...(isSkill(item)
                ? ["", "SKILLS — on-demand only", "Enter Insert the skill command into the editor"]
                : [
                  "", "SELECTION — for the next request",
                  "Space Toggle the highlighted snippet",
                  "1–9 Toggle a numbered snippet",
                  "Enter Apply checked snippets, or the highlighted snippet",
                  ...(ctx.isProjectTrusted() ? ["", "ORDER — saved to project settings", "r Reorder snippets (from the list)"] : []),
                ]),
            ].flatMap((line) => wrapTextWithAnsi(line, width));
            const v = viewport(lines, helpScroll, maxView);
            content = v.out;
            helpScroll = v.scroll;
            hints = "↑↓ scroll · ? / Esc back";
          } else if (mode === "preview") {
            const snippet = items[cursor];
            const v = viewport(buildPreviewRows(snippet, width), previewScroll, maxView);
            content = v.out;
            previewScroll = v.scroll;
            title = `Preview: ${safeDisplay(snippet.name)}`;
            hints = isSkill(snippet)
              ? "Enter insert · ← back · ? help · Esc back"
              : "Enter apply · ← back · ? help · Esc back";
          } else {
            const rows = buildListRows(width);
            const cursorRow = rows.findIndex((r) => r.itemIndex === cursor);
            const v = viewport(rows.map((r) => r.text), listScroll, maxView, cursorRow);
            content = v.out;
            listScroll = v.scroll;
            if (mode === "reorder") {
              title = "Prompt snippets — reorder";
              hints = "↑↓ choose • Enter grab • Esc exit reorder";
            } else if (mode === "move") {
              title = `Move: ${safeDisplay(items[cursor].name)}`;
              hints = "↑↓ move snippet • Enter save • Esc cancel move";
            } else {
              title = "Prompt snippets";
              hints = isSkill(items[cursor])
                ? "Enter insert · → preview · ? help · Esc cancel"
                : "Space toggle · Enter apply · → preview · ? help · Esc cancel";
            }
          }

          // Keep the footer on one line without cutting a hint mid-label.
          const candidates = mode === "list" || mode === "preview"
            ? [hints, isSkill(items[cursor]) ? "Enter insert · ? help · Esc cancel" : "Enter apply · ? help · Esc cancel",
              "? help · Esc back", "? · Esc back"]
            : mode === "help" ? [hints, "↑↓ · ? / Esc back"]
            : [hints, "Enter confirm · Esc back", "Enter · Esc back"];
          const footer = candidates.find((text) => visibleWidth(text) + 1 <= width) ?? "Esc back";
          return [
            theme.fg("accent", "─".repeat(width)),
            truncateToWidth(` ${theme.fg("accent", theme.bold(title))}`, width),
            "",
            ...content.map((line) => truncateToWidth(line, width)),
            "",
            truncateToWidth(theme.fg("dim", ` ${footer}`), width),
            theme.fg("accent", "─".repeat(width)),
          ];
        },
        invalidate() {},
        handleInput(data: string) {
          if (mode === "help") {
            if (matchesKey(data, "?") || matchesKey(data, Key.escape)) mode = helpReturn;
            else if (matchesKey(data, Key.up)) helpScroll--;
            else if (matchesKey(data, Key.down)) helpScroll++;
            tui.requestRender();
            return;
          }
          if ((mode === "list" || mode === "preview") && matchesKey(data, "?")) {
            helpReturn = mode;
            helpScroll = 0;
            mode = "help";
            tui.requestRender();
            return;
          }
          if (mode === "list") {
            if (matchesKey(data, "r")) {
              if (!ctx.isProjectTrusted() || isSkill(items[cursor])) return;
              grabbedId = null;
              moveOrigin = null;
              mode = "reorder";
            } else if (matchesKey(data, Key.up)) {
              cursor = cursor === 0 ? items.length - 1 : cursor - 1;
            } else if (matchesKey(data, Key.down)) {
              cursor = cursor === items.length - 1 ? 0 : cursor + 1;
            } else if (matchesKey(data, Key.space)) {
              if (isSkill(items[cursor])) return;
              const id = items[cursor].id;
              if (working.has(id)) working.delete(id);
              else working.add(id);
            } else if (matchesKey(data, Key.tab) || matchesKey(data, Key.right)) {
              mode = "preview";
              previewScroll = 0;
            } else if (matchesKey(data, Key.enter)) {
              confirm();
              return;
            } else if (matchesKey(data, Key.escape)) {
              done(false);
              return;
            } else {
              const number = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].find((key) => matchesKey(data, key));
              const snippet = number ? snippetItems[Number(number) - 1] : undefined;
              if (!snippet) return;
              if (working.has(snippet.id)) working.delete(snippet.id);
              else working.add(snippet.id);
            }
            tui.requestRender();
          } else if (mode === "reorder") {
            if (matchesKey(data, Key.up)) {
              cursor = cursor === 0 ? snippetItems.length - 1 : cursor - 1;
            } else if (matchesKey(data, Key.down)) {
              cursor = cursor === snippetItems.length - 1 ? 0 : cursor + 1;
            } else if (matchesKey(data, Key.enter)) {
              if (cursor >= snippetItems.length) return;
              grabbedId = snippetItems[cursor].id;
              moveOrigin = cursor;
              mode = "move";
            } else if (matchesKey(data, Key.escape)) {
              mode = "list";
            } else {
              return;
            }
            tui.requestRender();
          } else if (mode === "move") {
            if (matchesKey(data, Key.up)) {
              if (cursor > 0) {
                [snippetItems[cursor - 1], snippetItems[cursor]] = [snippetItems[cursor], snippetItems[cursor - 1]];
                cursor--;
                items = [...snippetItems, ...skills];
              }
            } else if (matchesKey(data, Key.down)) {
              if (cursor < snippetItems.length - 1) {
                [snippetItems[cursor + 1], snippetItems[cursor]] = [snippetItems[cursor], snippetItems[cursor + 1]];
                cursor++;
                items = [...snippetItems, ...skills];
              }
            } else if (matchesKey(data, Key.enter)) {
              if (moveOrigin === null || cursor === moveOrigin) {
                revertMove();
              } else if (saveOrder()) {
                grabbedId = null;
                moveOrigin = null;
                mode = "reorder";
              } else {
                revertMove();
              }
              tui.requestRender();
              return;
            } else if (matchesKey(data, Key.escape)) {
              revertMove();
            } else {
              return;
            }
            tui.requestRender();
          } else {
            if (matchesKey(data, Key.up)) {
              previewScroll--;
            } else if (matchesKey(data, Key.down)) {
              previewScroll++;
            } else if (matchesKey(data, Key.tab) || matchesKey(data, Key.escape) || matchesKey(data, Key.left)) {
              mode = "list";
            } else if (matchesKey(data, Key.enter)) {
              confirm();
              return;
            } else {
              return;
            }
            tui.requestRender();
          }
        },
      };
    });

    if (confirmed) {
      shared.enabled.clear();
      for (const id of working) shared.enabled.add(id);
      if (editorText !== undefined) ctx.ui.setEditorText(editorText);
    }
    // Pick up a saved reorder even when the menu was cancelled afterward.
    refresh(ctx);
    updateWidget(ctx);
  }

  pi.on("session_start", (_event, ctx) => {
    if (!isOwner()) return;
    shared.enabled.clear();
    refresh(ctx);
    updateWidget(ctx);
  });

  pi.on("input", async (event, ctx) => {
    if (!isOwner() || event.source !== "interactive" || shared.enabled.size === 0) return { action: "continue" };

    refresh(ctx);
    const active = snippets.filter((s) => shared.enabled.has(s.id));
    shared.enabled.clear();
    updateWidget(ctx);

    if (active.length === 0) return { action: "continue" };
    return { action: "transform", text: applyInputSnippets(event.text, active) };
  });

  pi.on("session_shutdown", () => {
    if (isOwner()) delete globalRegistry[SHARED_STATE_KEY];
  });

  if (settings.shortcut) {
    pi.registerShortcut(settings.shortcut as Parameters<ExtensionAPI["registerShortcut"]>[0], {
      description: "Toggle prompt snippets",
      handler: async (ctx) => {
        await openMenu(ctx);
      },
    });
  }

  pi.registerCommand("snippets", {
    description: "Choose prompt snippets or insert an on-demand skill command",
    handler: async (_args, ctx) => {
      await openMenu(ctx);
    },
  });
}
