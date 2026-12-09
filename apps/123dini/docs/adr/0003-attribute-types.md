# 0003: Attribute types

Status: accepted, 2026-12-07. Supersedes the attribute types listed in ADR 0001.

## Context

ADR 0001 gave attributes four types: `float`, `int`, `vector`, `string`. The snippet language (ADR 0002) binds attributes of more types: `u@` vector2 (UVs), `p@` vector4 (`orient`, `rot`), `2@`/`3@`/`4@` matrices, array attributes (`i[]@`), dicts (`d@`). `orient` and `uv` are common in ordinary modeling too.

## Decision

- **Fixed-size types**: `float` (1), `vector2` (2), `vector` (3), `vector4` (4), `matrix2` (4), `matrix3` (9), `matrix` (16) floats per row, stored in one `Float32Array` of `size × rows` values, row-major and interleaved; `int` in an `Int32Array`; `string` as indices into a per-attribute table of unique strings, as before. The type name says the size and the meaning (`vector4` and `matrix2` have the same size and differ).
- **Array and dict attributes come later**, when the snippet language reaches them. Their shape is settled then; the expected one is a CSR layout like the topology: an offsets column plus a flat values column.

## Consequences

- The spreadsheet shows one column per component, for every fixed-size type.
- Every reader and writer of attributes goes through the type's size, never a hard-coded 3.
- Array attributes add a variable-length column kind, which this decision leaves open.
