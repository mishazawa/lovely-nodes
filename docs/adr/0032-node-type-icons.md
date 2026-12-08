# 0032: Node type icons, pictures supplied by the host

Status: accepted 2026-12-08.

## Context

Every node box looked the same. In Houdini each node type has an icon drawn inside its node and beside its entry in the Tab menu, which is how a network is read at a glance. The box was already kept free of text for one (`network-view.md`), but a node type could not name a picture. lovely-nodes has its own visual identity and ships no icon set (issue #277), and the editor draws on a canvas, so whatever a picture is must be drawable there.

## Decision

- **`NodeType` gets an optional `icon`: a string id** (`"flip-horizontal"`), display data like `label` and `description` (ADR 0017): never saved in graphs, ignored by `validate` and compile. An adapter names the ids; nothing in core gives them meaning.
- **The host turns the id into a picture** with the option `nodeIcon(id) → CanvasImageSource | null` (type `NodeIcon`) of `mountNetworkView` and `mountEditor`. A `CanvasImageSource` covers an `<img>`, a canvas, an `ImageBitmap` or an SVG image, so the host draws or loads its icons however it likes. The function is asked on each draw; a host caches its pictures itself. An `<img>` that has not loaded yet is skipped and the view draws again on its `load`; a broken one is never drawn. Without the option no icon is drawn.
- **Where it is drawn**: a square of `ICON_SIZE` (20 network units) inside the box, just right of the left flag strips and centred on the box's height (`iconRect`), scaled with the view like the box. Below `MIN_TEXT_SCALE` it is left out like text. Dots have none. `SceneNode.icon` carries the type's id, so the scene stays pure and testable without pictures.
- **The Tab menu** shows the picture (16 px) beside the label. With `nodeIcon` every row has an icon slot, empty for a type without an icon or a node tool, so the labels line up; without it rows have no slot.

## Consequences

- The library still ships no pictures; the playground draws a few of its own to show the feature.
- Hit-testing, ports and layout are unchanged: the icon is only drawn.
- A host whose pictures change at run time (a theme switch) returns the new ones from `nodeIcon`; the view redraws on its next frame.
