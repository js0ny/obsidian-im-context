# IM Context for Obsidian

Switches to a Latin input method (IM) when the context calls for it, and back to your previous IM when it no longer does. Supports macOS, Windows and Linux through configurable shell commands.

This is a fork of [Vim IM Control](https://github.com/hideakitai/obsidian-vim-im-control) by [Hideaki Tai](https://github.com/hideakitai), released under the MIT licence. The plugin id is `im-context`, so it can be installed alongside the original.

## Behaviour

In the **focused** Markdown editor, a Latin IM is forced while either holds:

- Vim mode is enabled and the editor is in a non-Insert mode (Normal, Visual, …). Replace mode counts as Insert.
- The cursor is inside inline math `$...$` or display math `$$...$$`. The whole formula, `\text{}` included, gets the same treatment.

When neither holds, the IM that was active right before Latin was forced is restored. It is remembered once, at the moment forcing starts, so for example going Normal → Insert inside a formula keeps Latin, and only leaving the formula restores your IM.

- Math detection reads Obsidian's syntax tree, so an escaped `\$` and `$` inside inline code or code blocks do not count.
- Math switching works with Vim mode disabled. Each rule can be turned off in the settings.
- Losing editor focus (e.g. moving to the search box) releases the forced state.
- Vim command-line prompts count as part of their editor. The `:` (ex) prompt forces Latin like Normal mode. The `/` and `?` search prompts release it, so you can search for CJK text; math context does not apply while typing in a prompt. When the prompt closes, the normal rules apply again (usually Normal → Latin).
- IM commands run one at a time, and the plugin always converges on the most recent desired state. Nothing is switched during an IME composition; the context is re-checked when it ends.
- The command **IM Context: Re-evaluate input method** asks the plugin to re-read its context, for use by hotkeys or other plugins.

## Installation

Build from source (Node.js 22; with Nix, `nix develop` provides it):

```sh
npm ci
npm run build
```

Then copy `main.js` and `manifest.json` into `<vault>/.obsidian/plugins/im-context/`, reload Obsidian and enable **IM Context** under Community plugins. Alternatively, add `js0ny/obsidian-im-context` to [BRAT](https://github.com/TfTHacker/obsidian42-brat) once a release is published.

If you also have Vim IM Control enabled, disable it: both plugins would otherwise switch the IM.

## Configuration

Each platform has four settings:

| Setting         | Purpose                                                          |
| --------------- | ---------------------------------------------------------------- |
| Extra PATH      | Directory appended to `PATH` for these commands only             |
| Get current IM  | Prints an identifier of the active IM                            |
| Switch to Latin | Activates the Latin IM                                           |
| Restore IM      | Re-activates a saved IM; `{{im}}` is replaced with its identifier |

Restoring needs both *Get current IM* and *Restore IM*; leave either blank to only switch to Latin. Commands run through the system shell.

### macOS (default)

Uses [`im-select`](https://github.com/daipeihust/im-select).

```
Extra PATH:      /opt/homebrew/bin
Get current IM:  im-select
Switch to Latin: im-select com.apple.keylayout.ABC
Restore IM:      im-select {{im}}
```

### Windows (default)

Uses [`im-select`](https://github.com/daipeihust/im-select).

```
Extra PATH:      %USERPROFILE%\AppData\Local\bin
Get current IM:  im-select.exe
Switch to Latin: im-select.exe 1033
Restore IM:      im-select.exe {{im}}
```

### Linux

**fcitx5** (default)

```
Extra PATH:      /usr/bin
Get current IM:  fcitx5-remote -n
Switch to Latin: fcitx5-remote -c
Restore IM:      fcitx5-remote -s {{im}}
```

`fcitx5-remote -c` deactivates the IM, which falls back to the first IM in the current group. If that is not a keyboard layout in your setup, switch explicitly instead, e.g. `fcitx5-remote -s keyboard-us`.

To restore only the active/inactive state rather than the exact IM:

```
Get current IM:  fcitx5-remote | sed 's/^2$/-o/;s/^1$/-c/'
Switch to Latin: fcitx5-remote -c
Restore IM:      fcitx5-remote {{im}}
```

**fcitx**

```
Get current IM:  fcitx-remote | sed 's/^2$/-o/;s/^1$/-c/'
Switch to Latin: fcitx-remote -c
Restore IM:      fcitx-remote {{im}}
```

**ibus**

```
Get current IM:  ibus engine
Switch to Latin: ibus engine xkb:us::eng
Restore IM:      ibus engine {{im}}
```

### Value-style tools

All three settings are full shell commands; the plugin never builds a command from a value. A tool that reports a state rather than an IM name works the same way, as long as *Get current IM* prints something *Restore IM* accepts through `{{im}}`. For example, to toggle Rime's ASCII mode with a tool whose `get` prints `true` or `false`:

```
Get current IM:  limes get --backend fcitx5-rime --mode ascii
Switch to Latin: limes set --backend fcitx5-rime --mode ascii true
Restore IM:      limes set --backend fcitx5-rime --mode ascii {{im}}
```

## Debugging

Turn on **Debug** in the plugin settings. Then:

- The status bar shows the context read at every evaluation and the resulting decision, e.g. `IM ctx: vim=normal math=yes focus=yes → LATIN (saved=rime)`. `vim=off` means Vim mode is disabled; `prompt=ex` or `prompt=search` means a Vim command-line prompt has focus; `pending` means the IM commands for that decision are still running; `saved` is the IM that will be restored.
- The developer console (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>I</kbd>, or <kbd>Cmd</kbd>+<kbd>Opt</kbd>+<kbd>I</kbd> on macOS, then the **Console** tab) gets one `[im-context]` line per evaluation, with how the Vim mode was read (the flags on `EditorView.cm.state.vim`), and one line per command actually run: the exact command line, its exit status and trimmed stdout. These are `console.debug` messages, so enable the **Verbose** level if they are hidden.

### Dry run

To watch decisions without touching your IM, temporarily replace the three commands with ones that only report what would happen. On Linux:

```
Get current IM:  echo dry-run-im
Switch to Latin: notify-send "IM context" "switch to Latin"
Restore IM:      notify-send "IM context" "restore {{im}}"
```

Each switch then shows a desktop notification, and the console shows the command lines. Without `notify-send` (macOS, Windows), use `echo latin` and `echo restore {{im}}` and read the console. Put the real commands back afterwards.

## Limitations

- On Linux, Obsidian installed from Snap or Flatpak usually cannot run the host IM tools. Use the AppImage, deb or Nix package.
- The `vim-mode-changed` workspace event of Vim IM Control (for Vim editors outside Markdown views) is not supported; only focused Markdown editors are considered.

## Development

```sh
nix develop      # or any Node.js 22
npm ci
npm test         # unit tests for math detection and the IM state machine
npm run dev      # rebuild on change
```

The decision logic is free of Obsidian APIs: `src/math-context.ts` finds formula boundaries from syntax-tree tokens, `src/policy.ts` decides whether Latin is needed, and `src/im-switcher.ts` serialises the IM commands and remembers what to restore. `src/main.ts` only reads the editor state and wires these together.

## Related plugins

- [Vim IM Control](https://github.com/hideakitai/obsidian-vim-im-control) (upstream)
- [Obsidian Vimrc Support](https://github.com/esm7/obsidian-vimrc-support)
- [Latex Suite](https://github.com/artisticat1/obsidian-latex-suite), whose math-boundary detection informed this plugin's

## Licence

MIT. Copyright (c) 2023 Hideaki Tai, 2026 js0ny. See [LICENSE](LICENSE).
