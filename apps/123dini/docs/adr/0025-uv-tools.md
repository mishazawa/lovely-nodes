# 0025. UV tools: what textures mean here, where uv lives, the UV view

Status: accepted, 2026-12-08. Settled with the developer one question at a time; the questions the developer left to us were settled as Houdini does and as the code style asks.

## Context

`uv` already flows through the app: File reads OBJ `vt` as vertex `uv`, Subdivide interpolates it, Export OBJ and glTF write it (`cornerColumn` prefers the vertex attribute, then the point one). Nothing makes uv, and the viewport does not show it. The scope is modeling, so the question was how far "textures" go.

## Decision

- **Textures are a procedural checker, for now.** The viewport's Checker display option tiles a checker over faces by their `uv` (vertex, else point), so stretching and seams show. No image files, materials or textures in export. A later slice may load one picture as a viewport-only preview texture, kept in IndexedDB beside the stash; materials (a texture per primitive, glTF with images) are look development and out of scope.
- **UV nodes write vertex `uv`** (`vector`, w = 0), as Houdini's UV Project, UV Flatten and UV Layout do, and remove a point `uv` if the input has one: the vertex one would win in the viewport and the exporters anyway, and two copies where one silently loses is a trap. Elements outside the node's group keep the uv they had (a point `uv` is first copied to their vertices). **UV Transform** edits whichever `uv` exists (vertex, else point) and keeps its class; with none it warns and passes the input through.
- **Generators** (Box, Grid, Sphere, Tube, Torus, Circle) will get an Add UV toggle, **off by default** as in Houdini: saved scenes and the benchmark are unchanged. (A later slice.)
- **The UV view is a mode of the viewport** (U, or the toolbar), not a pane yet. It draws the geometry with each vertex at `(u, v, 0)` (`uvGeometry`: one point per vertex, primitives as they are), seen from above in orthographic with the 0..1 square, with a camera of its own (pan and dolly; no tumble), so the 3D camera is kept. Primitive numbers and primitive picks are those of the geometry; point picks map to the points the vertices refer to. The mode's state and drawing are kept apart from the 3D view's so it can later become a pane of its own beside the 3D view.
- **UV Project** (`uvproject`): Projection Planar (Houdini's Orthographic), Cylindrical, Spherical (Houdini's Polar) or Box; a frame placed by Translate, Rotate and Scale (the projection's size), a primitive group, and Fix Seams (cylindrical and spherical: a polygon that crosses u = 0/1 gets whole). Box projects each polygon along the frame axis its normal is closest to.
- **UV Transform** (`uvtransform`): Translate, Rotate, Scale, Pivot (three components each, as Houdini's, since `uv` is a vector) and the transform and rotate orders, applied to the uv of a group's elements (points: the vertices on them).

## Open

- **UV Flatten's algorithm** (LSCM, ABF++/ARAP or Tutte) is left open by the developer; listed under Open decisions in `docs/ARCHITECTURE.md`. Seams will be an edge group (ADR 0015).

## Consequences

- One display option and one view mode more in the viewport; the mesh buffers carry a uv per triangle corner (empty when there is no uv).
- Operations that change topology must keep vertex `uv` across seams; PolyExtrude, PolyBevel, Divide, Clip, Fuse and Mirror are checked in a later slice (#124).
- Later slices, filed as issues: generator Add UV (#123), uv through topology-changing nodes (#124), UV Layout (#125), seams and UV Flatten (#126), a preview texture (#127).
