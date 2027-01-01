# Map Weaver

Edit and embed XMind (`.xmind`) mind maps in [Obsidian](https://obsidian.md). Keyboard first, with a brainstorm mode.

Map Weaver reads and writes the XMind file format itself. You do not need XMind to open, change or save a map. Parts of a file that the plugin does not know are kept when you save.

> Map Weaver is an independent project. It is not made by or connected to XMind Ltd.

## Features

- **Open `.xmind` files** in a tab and edit them. Files from XMind 8 and from current XMind versions open. Saving always writes the current JSON format.
- **Embed maps** in notes: `![[map.xmind]]`, `![[map.xmind#Sheet]]`, or with a height: `![[map.xmind|400]]`. A click opens the editor.
- **Many structures:** map (balanced, clockwise, anticlockwise, floating), logic chart, org chart, tree chart (also upwards and aligned to the branch), brace, fishbone, timelines (horizontal, vertical, right to left, upwards, symmetric), tree table (title on any side), spreadsheet (XMind's matrix), grid and brainstorming grid. A branch can use a structure of its own.
- **Looks like XMind:** themes with branch colours, shapes, hand-drawn lines, borders, arrows, tapered lines, markers, labels, numbering, notes, links, images, tasks, boundaries, summaries, relationships and floating topics.
- **Sidebar** for the selected topic: font, text style, fill, border, shape, width, opacity, branch line and arrows, structure and numbering (of the topic and, if wanted, its siblings). Select a boundary, summary or relationship to change its style. Sections fold. A theme picker changes the look of the whole sheet.
- **Brainstorm mode:** type ideas fast against a timer.
- **Outline view:** the sheet as an indented list, like XMind's outliner. Edit titles in place; Enter adds the next topic. Planned tasks show their progress, dates and days.
- **Keyboard first:** `Tab` adds a child, `Enter` a sibling, `Mod+Enter` edits the note. All commands are listed in *Settings → Hotkeys* (search for "Map Weaver").
- **Save as you like:** autosave with a delay, or save with `Mod+S`. If the file changes outside the editor, you can keep yours, load theirs or save a copy.
- **Export** as PNG, SVG or Markdown.
- **Zoom** from the status bar (25 % to 300 %, or fit to window), with the mouse wheel or from the keyboard.
- **English and German** interface.
- Works on desktop and mobile. No Node or Electron APIs.

## Install

### Community plugins

1. Open *Settings → Community plugins* and turn off *Restricted mode* if it is on.
2. Select *Browse*, search for **Map Weaver** and select *Install*.
3. Select *Enable*.

Or open [Map Weaver in the plugin directory](https://obsidian.md/plugins?id=map-weaver).

### With BRAT

For test versions before a release:


1. Install the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin.
2. Run *BRAT: Add a beta plugin for testing* and enter `andreas13xxx/obsidian-xmind-editor`.

### By hand

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/andreas13xxx/obsidian-xmind-editor/releases/latest).
2. Put them in `<your vault>/.obsidian/plugins/map-weaver/`.
3. Reload Obsidian and enable *Map Weaver* in *Settings → Community plugins*.

Needs Obsidian 1.13 or newer.

## Use

- Run the command **New mind map**, or create a file that ends with `.xmind`.
- Click a topic and type to change it.
- Open the sidebar with the button at the bottom right to change the look.
- Pick a theme in the sidebar. Maps from XMind keep their own theme until you change it.

## Network use

The plugin works offline. One optional setting, **Load missing fonts online** (off by default), fetches open fonts such as Arvo or Montserrat from Google Fonts (`fonts.googleapis.com`) when a map uses them. No map content is sent.

## Limits

- The look matches XMind closely, but not pixel by pixel. Fonts that XMind ships (for example NeverMind, Arvo, Avenir and Montserrat) are not included, so text can wrap a little differently.
- The Gantt chart (toolbar button or the command *Gantt chart*) shows the planned tasks of a sheet. Drag a bar to move the task (a summary takes its sub-tasks along), drag a bar's ends to change its start or length, drag the dot at a bar's right end onto another bar to link them (finish to start), and double-click a row or bar for the task window. The window and the chart can be moved and resized; *Save as image* writes a PNG next to the map. Maps from XMind's Gantt templates use the grid structure and are drawn as maps.
- The task window (toolbar button *Task*, context menu, command *Edit task*) sets progress, priority, duration, start and due date, predecessors and successors (finish/start links), assignee and the lock for the duration, as XMind 27's does. Assignees are written as plain names. A task that waits for a moved or longer task is pushed later when it would start (or end) too early; gaps are never closed.
- Unknown parts of a file are kept, but not shown.

## Develop

```bash
npm ci
npm run dev        # build and watch
npm test           # unit tests (vitest)
npm run typecheck
npm run build      # production build: main.js
```

To try the plugin, copy `main.js`, `manifest.json` and `styles.css` into the folder `.obsidian/plugins/map-weaver/` of a test vault.

**Sample suite.** `test/suite/` holds our own sample maps; together they cover every structure, marker, shape, line form, relationship, summary, boundary, theme and content kind the plugin knows, plus an XMind 8 file and a file saved by XMind 27. The scripts in `scripts/suite/` write them (`npm run suite`); `npm test` opens, saves and draws every sheet and checks that the files match the scripts. Open a suite file in XMind to compare it with the plugin.

**Visual test.** `npm run visual` draws every sheet of the sample suite in Chrome and compares it with a picture saved in `test/visual/baseline/` (`--update` saves new ones, a text argument picks sheets by file name or title). The pictures stay local. It needs a local Chrome; see `scripts/visual.mjs`.

More notes are in [`docs/`](docs): the file format ([FORMAT.md](docs/FORMAT.md)) and the markers ([MARKERS.md](docs/MARKERS.md)).

### Release

1. `npm version 0.2.0` updates `package.json`, `manifest.json` and `versions.json`, and makes a commit and a tag. The tag has no `v`, as Obsidian requires.
2. `git push --follow-tags`.
3. The *Release* workflow checks the tag, runs the tests, builds, and publishes a GitHub release with `main.js`, `manifest.json` and `styles.css`.

Every push and pull request runs the *CI* workflow: typecheck, tests, build, release checks and a dependency audit. *CodeQL* scans the code every week. `npm run check:release` checks the manifest rules of Obsidian.

## License

[MIT](LICENSE)
