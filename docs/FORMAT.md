# XMind file format – observed notes (format layer)

Sources: sample files made with XMind 27 "Vana" 27.01.05089 (dataStructureVersion 3) plus hand-made tests. No official spec exists.
Code: `src/format/{index,json,legacy}.ts`. Rule: anything not mapped goes to `extra` and is written back unchanged.

## ZIP layout (26.02+ / "Vana")
| Entry | Notes |
|---|---|
| `content.json` | Array of sheets. The only source of truth. |
| `metadata.json` | `dataStructureVersion:"3"`, `layoutEngineVersion:"5"`, `creator{name,version}`, `familyId`, optional `activeSheetId`, `modifier`, `Author`, `Create.Time`, `Share`. Kept as-is; `activeSheetId` is overwritten only when `Workbook.activeSheetId` is set. We do **not** invent `modifier`/`creator` updates (XMind's own rules unknown). |
| `manifest.json` | `{"file-entries":{<path>:{}}}` listing content.json, metadata.json, cache.json, resources/*, Thumbnails/*. It does **not** list itself, `content.xml` or directory entries. Rewritten on save with the same rule. |
| `content.xml` | Placeholder (identical 4309 bytes in all fixtures): an `xmap-content` with a Korean warning text "do not open/save with old versions". Kept byte-equal in `attachments`, written last. |
| `cache.json` | `{}` (absent in Zeitmanagement). Attachment. |
| `resources/<sha256>.png|svg` | Images, content-addressed. Referenced as `"xap:resources/<file>"`. Attachments, byte-equal. |
| `Thumbnails/thumbnail.png` | Attachment (not regenerated on save, so it goes stale after edits). |
| `resources/`, `Thumbnails/` directory entries | Present in the fixtures, dropped on save (not needed). |

Detection: `content.json` present -> JSON; else `content.xml` with `<xmap-content>` -> legacy XMind 8 (converted to the model,
saved as JSON, `content.xml`/`styles.xml`/`meta.xml`/`META-INF/*` dropped, `attachments/*` renamed to `resources/*`).

## Sheet (`content.json[]`)
Mapped: `id`, `title`, `rootTopic`, `relationships`, `theme`, `style`, `zones` (always written, `[]` default).
Extra (seen): `class:"sheet"`, `revisionId`, `topicOverlapping:"overlap"`, `arrangeableLayerOrder` (ids), `labelSortOrder`,
`extensions` (`org.xmind.ui.skeleton.structure.style` with `centralTopic`/`mainTopic` structure ids), `topicPositioning`,
`compactLayoutModeLevel`, `legend{visibility,position}`.
`zones[]` (read from the code of XMind 27, not from a saved file; `test/suite/zones.xmind`): `{ id, title, position{x,y} (top left), size{width,height},
items[] (ids of floating topics), style{properties}, folded, lockRatio, autoFitContent }`. A topic belongs to one zone. There is no zone in a zone in the
file: `items` name topics only, and XMind 27 hid the inner zones (and their topics) of a file that listed zone ids in `items` or lay the inner ones before the
outer one. The sheet's `arrangeableLayerOrder` is the drawing order of the free items, bottom first: the central topic, then the zones (an outer zone before the
zones inside its frame), then floating topics that are in no zone; the topics of a zone follow their zone and are not listed. The plugin writes that order when
it adds a zone. A zone inside another one is only where the frames lie: moving the outer zone moves the inner ones and their topics, and a folded zone hides
them. The plugin draws the frame and title bar from `position`/`size`/`title`/`style` (theme role `zone`). Editing: toolbar button "Zone" (round the selected
floating topics, else an empty zone in the middle of the view), right click on the canvas, drag the title bar or frame line to move the zone with its topics,
double click to rename, Delete removes the zone and keeps its topics. A grip at the bottom right corner of the selected zone changes its size (`lockRatio`
keeps the ratio; resizing by hand ends `autoFitContent`). The button on the title bar folds the zone: only the bar stays and the topics inside are hidden. A
floating topic that is dropped, or made by double click, inside a zone joins the smallest zone round it, and leaves a zone it is dragged out of. A zone with
`autoFitContent` is drawn round its topics at any time (XMind 27 does the same); the size in the file is used only when it has no visible topic, and is not
updated.

## Topic
Mapped: `id`, `title`, `attributedTitle` (spans `{text, fo:*...}` -> `titleSpans`), `structureClass`, `branch:"folded"` -> `folded`,
`markers[{markerId}]`, `labels[]`, `notes{plain{content},realHTML{content}}`, `href`, `image{src,align,width,height}`,
`numbering` (`numberFormat`,`prefix`,`suffix`,`depth` – **key names guessed, no sample**), `task` (extension `org.xmind.ui.task`, field names from XMind 27's own project template: `status` todo/done, `start` and `due` in ms since 1970 UTC, `duration` ms, `progress` 0–1, `priority` number, `creator`, `assignees` member ids, `dependencies` [{type FS|SS|FF|SF, id}], `lockDuration`; meaning checked with test/suite/tasks.xmind),
`customWidth`, `position{x,y}`, `style{id,properties}`, `boundaries[{id,range,title,style}]`, `summaries[{id,range,topicId,style}]`,
`children{attached,detached,callout,summary,<other>}`.
Extra (seen): `class:"topic"` (root only), `titleUnedited` (true on untouched default titles), `extensions`
(root: `org.xmind.ui.map.unbalanced` with `[{name:"right-number",content:"2"}]`).
Quirks: `title` is absent on untitled (image-only) topics, so an empty title is not written. `class` is only on the root
(written automatically for the root, elsewhere only if in `extra`). Empty arrays/`children` are omitted.
`titleUnedited` stays in `extra`: if the editor renames a topic whose flag is true it should delete `extra.titleUnedited`
(not done by the format layer).
Notes: `plain`/`realHTML` objects are mapped only when they contain nothing but `content`; `realHTML.content` is HTML with
`<xmind-autolink>` elements.
Detached (floating) topics sit in the root's `children.detached` with `position`. Ranges are `"(a,b)"` or `"master"` (boundary only).

## Relationship
Mapped: `id,end1Id,end2Id,title,controlPoints{0,1}{x,y},style`. Extra: `lineEndPoints{0,1}{x,y}`.
`shape-class` `relationshipShape.angled|zigzag` (Supply Chain Optimization.xmind): `lineEndPoints` are the exit points on the topics' edges (offsets from the topic centres) and `controlPoints[0]` is the bend: the line runs from the exit point to the bend's x (or y), across, then to the other exit point. Drawn this way; The bend is the control point that shares a coordinate with the first exit point (it is stored under key 0 or 1). All three lines of the sample match its thumbnail.

Without a theme XMind 27 draws relationships teal (`#00897b`), dashed, with a triangle at the end; a line without control points bows upward from the top edges (control points 0.75 of the distance straight off each end). `angled`/`zigzag` without `lineEndPoints` go up from the first topic's top, across and down onto the second one's top. Shapes XMind 27 draws: `curved`, `straight`, `angled`, `zigzag`; `flexible`, `quad`, `threePoint` are listed in the app but drawn broken (we draw them curved). Arrow heads drawn: `triangle`, `antiTriangle`, `spearhead`, `dot`, `square`, `diamond`, `attached` (a bar), `herringbone` (three open chevrons back), `hook` (one barb), `doublearrow` (two triangles); `normal`, `ring`, `squarering`, `eye` draw nothing. Line patterns: `solid`, `dash`, `dot`, `dash-dot`, `dash-dot-dot`, `handdrawn-*`.

## Topic shapes and branch lines (XMind 27 screenshots, Pruefungen-Test.xmind)
Without a theme XMind 27 draws sub-topics as text on an underline. All 58 `topicShape` ids of XMind 27 are drawn; `cloud`, `newcloud`, `leaf`, `callout`, `noBorder`, `doubleroundedangle`, `singlebreakanglewithline`, `matrixMain` and the `handDrawn*` ids look like a plain rectangle in XMind 27, `simpleCloud` is the cloud, `data` a parallelogram, `decision` a diamond, `onPageReference` a circle (XMind draws it small with the text below; we put the text inside). Brackets and quotes are drawn in the border colour over the topic's fill. An underline topic shows its fill block only when the fill is set on the topic itself.
Branch line classes `arrowedCurve`, `brace`, `timeline` and `none` are drawn by XMind 27 as one straight line to the middle of the child's underline.
A grid without `grid-number-of-columns` has 2 columns (XMind 27, tables.xmind: 4 and 7 cells). Every cell holds its topic as a box of its own size; a column is as wide as its widest cell, a row as high as its tallest. Every table and grid on a sheet (a table as a branch of a map) has its own entry in `LayoutResult.grids`; the branch line goes to its title. `grid.brainstorming.root` does not show its central topic.

## Colour themes (XMind 27, Pruefungen-Test.xmind sheets "Theme 1" to "Theme 6")
An XMind 27 colour theme (`colorThemeId` such as `Dawn-#ffffff-MULTI_LINE_COLORS`) sets colours only: `map` (`svg:fill`, `multi-line-colors`, `color-list`), the central topic's fill and line colour, and `inherited` for main and sub topics. With no `shape-class` or `line-class` XMind draws its default skeleton: main topics in the branch colour without a border, every sub-topic level as a tinted box on an underline in the branch colour, curves from the centre, rounded elbows below, a bold central topic. Text on a fill is dark above a relative luminance (WCAG) of .3, else white. The six themes of the sample are built in as presets.

## Summary and boundary (XMind 27 screenshots, Beziehungen-Test.xmind)
Summaries without a theme: teal bracket; the summary topic is a teal box with white text. Shapes drawn: `round`, `square`, `angle` (chevron), `curly` (brace), `straight`; `bracket`, `fold`, `sharp` are drawn broken by XMind (we draw them round).
Boundaries without a theme: teal dashed outline, teal fill at 20%, a teal title tab at the top left whose text wraps to the boundary width. Shapes: `roundedRect`, `rect`, `cross` (crop marks), `roundedPolygon` (larger radius), `scallops`, `waves`, `tension` (wavy edges); `focus`, `newboundary`, `polygon` look like `rect`.

## Grid structure (`org.xmind.ui.grid`)
The central topic is a title above the grid (`customWidth` = title width). Its attached topics are the cells, row by row, in `extended-style` `grid-number-of-columns` columns. Cells: 201x77 px (thumbnail measure), `grid-cell-content-align` `center|top-left`, `grid-cell-fill-pattern`. Floating topics (labels, bars) are positioned relative to the root centre and sit on the cells. Sub-topics of a cell hang to its right. Not implemented: `grid-cell-*` styles other than alignment and border width.

## Task info of XMind 8 (Projekt Werbung.xmind)
A converted XMind 8 file keeps tasks as extension `org.xmind.ui.taskInfo` with a list of `{name, content}`: `start-date` (`2015-04-16`), `duration` (`2d`, `2h`), `assigned-to`; progress and priority are markers (`task-start|oct|quarter|3quar|done`, `priority-1..3`). Not shown by Map Weaver yet.

## XMind 8 themes
`svg:fill: "$none$"` means no fill (ProjectTemplatex.xmind). A table (`spreadsheet`) can be a branch of a map; written without the `columns` extension (XMind 8), its column names are the labels of its cells, which XMind does not draw on the cells.

## Structures seen in XMind 27 (Strukturen-Test-2.xmind, screenshots)
Drawn like their namesake: `logic-chart.right|left` (logic), `map.floating(.clockwise|.anticlockwise)` and `map.unbalanced.symmetric` (clockwise map).
Own layouts: `tree.right|left.btt` and `timeline.vertical.btt` (head at the bottom, first branch nearest to it, deeper levels hang down), `tree.branch-aligned.right|left` (trunk along the head's edge, 47px from the branches, the sub-topic line runs down the middle of a branch; `right` has its branches on the left of the trunk), `treetable.righttitle` (title column at the right, 340px).
Unknown to XMind itself (it draws a plain map): `timeline.horizontal.up|down|rtl`, `timeline.sided.horizontal.rtl`, `timeline.through.vertical.btt`, `timeline.through.symmetric.vertical(.btt)` (not yet seen as screenshots: `timeline.through.*`, `treetable.bottomtitle`).
`grid.brainstorming.root` (XMind 27 screenshot): grey cells 430x400, the title 55px below the top edge, sub-topics as boxes of at least 164x45 with a black shadow, 30px apart, wrapping left to right. Unverified: whether XMind draws the root title, and the exact wrap rule for boxes with children.
Maps whose central topic uses `roundedElbow` lines (Projekt Werbung2.xmind): all main-topic lines leave one trunk through the centre of the central topic, drawn with the central topic's line width.

## Topic tools seen in the code of XMind 27 (`test/suite/extras.xmind`)
- Topic link: `href: "xmind:#<id of a topic or sheet>"`.
- Audio note: extension `org.xmind.ui.audionotes`, `content: null`, `resources: ["xap:resources/<file>"]`. Drawn as a microphone mark; a click plays it (and stops it).
- Math equation: extension `org.xmind.ui.mathJax` with `content: { content: "<LaTeX>" }`, plus the picture XMind drew from it as the topic's `image`. The plugin shows the picture and keeps the LaTeX; it does not render LaTeX itself.
- Sticker: how XMind stores it is not verified; the sample uses a floating topic with a picture and no text.
