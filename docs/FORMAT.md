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
Not seen in any sheet: `zones` contents (all `[]`).

## Topic
Mapped: `id`, `title`, `attributedTitle` (spans `{text, fo:*...}` -> `titleSpans`), `structureClass`, `branch:"folded"` -> `folded`,
`markers[{markerId}]`, `labels[]`, `notes{plain{content},realHTML{content}}`, `href`, `image{src,align,width,height}`,
`numbering` (`numberFormat`,`prefix`,`suffix`,`depth` – **key names guessed, no sample**), `task` (`progress,priority,start,due` – **guessed**),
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

## Grid structure (`org.xmind.ui.grid`)
The central topic is a title above the grid (`customWidth` = title width). Its attached topics are the cells, row by row, in `extended-style` `grid-number-of-columns` columns. Cells: 201x77 px (thumbnail measure), `grid-cell-content-align` `center|top-left`, `grid-cell-fill-pattern`. Floating topics (labels, bars) are positioned relative to the root centre and sit on the cells. Sub-topics of a cell hang to its right. Not implemented: `grid.brainstorming.root`, `grid-cell-*` styles other than alignment and border width.

## Task info of XMind 8 (Projekt Werbung.xmind)
A converted XMind 8 file keeps tasks as extension `org.xmind.ui.taskInfo` with a list of `{name, content}`: `start-date` (`2015-04-16`), `duration` (`2d`, `2h`), `assigned-to`; progress and priority are markers (`task-start|oct|quarter|3quar|done`, `priority-1..3`). Not shown by Map Weaver yet.

## XMind 8 themes
`svg:fill: "$none$"` means no fill (ProjectTemplatex.xmind). A table (`spreadsheet`) can be a branch of a map; written without the `columns` extension (XMind 8), its column names are the labels of its cells, which XMind does not draw on the cells.

## Structures XMind knows that we do not lay out
`logic-chart.right|left` (alias?), `timeline.horizontal.up|down|rtl`, `timeline.sided.horizontal.rtl`, `timeline.vertical.btt`, `timeline.through.vertical.btt`, `timeline.through.symmetric.vertical(.btt)`, `tree.right|left.btt`, `tree.branch-aligned.left|right(.btt)`, `map.unbalanced.symmetric`, `map.floating(.clockwise|.anticlockwise)`, `treetable.righttitle|bottomtitle`, `grid.brainstorming.root`.

## Theme (sheet.theme)
Role keys (object with `id` + `properties`): `centralTopic, mainTopic, subTopic, calloutTopic, summaryTopic, floatingTopic,
level3, importantTopic, minorTopic, expiredTopic, boundary, summary, relationship, map, zone` -> `Theme.roles`.
Strings `skeletonThemeId`, `colorThemeId` mapped. Property values are always strings with units (`"30pt"`, `"3pt"`, `"inherited"`, `"#191959"`).
Property names seen: `fo:font-family|size|weight|style|color|text-transform|text-decoration|text-align`, `svg:fill`, `svg:opacity`,
`fill-pattern`, `line-width|color|pattern|class`, `border-line-color|width|pattern`, `shape-class`, `arrow-begin-class|end-class`,
`alignment-by-level`, `multi-line-colors`, `color-list`, `line-tapered`.

## Differences 26.02+ vs older (as far as the fixtures show)
All three fixtures carry the same creator (re-saved by XMind 27), so no real pre-26.02 JSON was available. Observed within them:
Zeitmanagement lacks `cache.json`, `activeSheetId`, `revisionId` on some sheets; Mediation still has an old `modifier` string
("Vana 22.11...") – metadata is accumulated, not rewritten. Older ZEN JSON (`content.json` without placeholder `content.xml`) uses the
same shape; it is handled by the same codec but untested.

## Legacy XMind 8 XML (read only)
Mapped: sheet `title`, topic `title`, `structure-class`, `branch="folded"`, `xlink:href`, `marker-refs`, `labels`, `notes/plain`,
`img` (`src,width,height,align`), `children/topics[@type]`, `position`, `boundaries` (+ title), `summaries` (`topic-id`),
`relationships` (`end1,end2,title`), `style-id` -> `styles.xml` `<style id><*-properties attr=.../>` -> `Style.properties` (attribute names verbatim).
Dropped: rich HTML notes (plain kept), relationship control points (polar in XML), themes, extensions, `modified-by`/`timestamp`,
unresolved style ids. Tested only with a self-made XML (no real XMind 8 sample on hand).

## Unknown – needs sample files from XMind 27
Zones contents, tasks (real key names for start/due/priority/progress; only `org.xmind.ui.task {status}` is known), callout topics (only the `children.callout` key is assumed), equations,
file attachments / link previews / embeds, numbering key names, other structures' extension payloads, `legend`, watermark / dot-grid
settings, image `width/height` keys, `lineEndPoints` semantics, how XMind treats `titleUnedited` after edits, whether it
accepts a sheet with no `theme` (we write none for `createEmptyWorkbook`) and a `creator.name` other than "Vana".
