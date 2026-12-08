# Geometry nodes

Every node 123dini registers besides lovely-nodes' subnets and dots. Generated from the operation declarations by `src/adapter/registry.test.ts`; do not edit by hand.

| Node | Name | Tab | What it does |
|---|---|---|---|
| [Attribute Wrangle](#attribute-wrangle) | `attribwrangle` | `aw` | Runs a snippet of VEX-compatible code over every point, vertex or primitive of the first input, or once over its detail. |
| [File Cache](#file-cache) | `filecache` | `fc` | Freezes the geometry coming into it. |
| [Test Geometry](#test-geometry) | `testgeometry` | `tg` | Outputs one of a fixed set of small geometries: a quad, a cube, a line of points or a grid. |

## Attribute Wrangle

`sop::attribwrangle::v1` · new nodes are named `attribwrangle1`, `attribwrangle2`, … · Tab finds it by `aw`, `attribwrangle`, `wrangle`, `snippet`

Runs a snippet of VEX-compatible code over every point, vertex or primitive of the first input, or once over its detail. Reads and writes attributes with `@name`.

**Inputs:**

- 0: Geometry to process with the wrangle, geometry, required
- 1: Second input, read with @opinput1_name, geometry, optional
- 2: Third input, read with @opinput2_name, geometry, optional
- 3: Fourth input, read with @opinput3_name, geometry, optional

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Run Over | `class` | menu | `points` | Which elements the snippet runs once for: every point, vertex or primitive of the first input, or the detail once. `@name` reads and writes that class. One of `detail` (Detail (only once)), `primitives` (Primitives), `points` (Points), `vertices` (Vertices). |
| Snippet | `snippet` | string | `@P.y += 0.1;` | The snippet to run, in the VEX-compatible snippet language. `@P` is the current element's position, `@ptnum` its number; `ch("name")` reads a parm of this node. |

## File Cache

`sop::filecache::v1` · new nodes are named `filecache1`, `filecache2`, … · Tab finds it by `fc`, `filecache`, `cache`, `stash`, `freeze`

Freezes the geometry coming into it. With Load from Cache on, it outputs the stored geometry and nothing above it is cooked, so a change upstream does not reach the nodes below. Off, it passes its input through.

**Inputs:**

- 0: Geometry to cache, geometry, optional

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Load from Cache | `loadfromcache` | toggle | `false` | On: output the geometry stored under Cache Name, and do not cook the nodes above this one. Off: pass the input through unchanged. |
| Cache Name | `cachename` | string | (empty) | The name the geometry is stored under. File Cache nodes with the same name share it. The cache is kept in memory and is lost when the page reloads. |

## Test Geometry

`sop::testgeometry::v1` · new nodes are named `testgeometry1`, `testgeometry2`, … · Tab finds it by `tg`, `testgeometry`, `fixture`, `sample`

Outputs one of a fixed set of small geometries: a quad, a cube, a line of points or a grid. The same shapes the tests use, handy for trying out other nodes.

**Inputs:** none.

**Outputs:**

- 0: Geometry, geometry

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Shape | `shape` | menu | `grid` | Which geometry to output: a unit quad (4 points), a unit cube (8 points, 6 quads), a line of 5 points with no primitives, or a 3 × 3 grid of points with 4 quads. One of `quad` (Quad), `cube` (Cube), `line` (Line of Points), `grid` (Grid). |
