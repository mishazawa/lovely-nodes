# Changelog

What changes for someone who uses 123dini, newest first. Add a line under Unreleased in the change that makes it: what they can do now, or what works differently.

## Unreleased

- Snippets can define functions (overloads, by-reference parameters, nested functions) and structs (member defaults, constructors, methods with `this` and `obj->method()`).
- Snippets have arrays (`float a[] = {1, 2};`, `array(…)`, `a[i]`, `a[-1]`, slices `a[1:4:2]`, growth on write, `len`, `set()` between arrays and vectors or matrices), `foreach` over arrays and strings, byte indexing and slicing of strings (`s[0]`, `s[2:]`), and dicts (`dict d; d["k"] = 1; int i = d["k"];`).
- The app opens with a Test Geometry node wired into an Attribute Wrangle: edit the snippet (`@P.y += 0.1;`) or the Run Over menu and see the result in a spreadsheet of points, vertices, primitives or detail, with snippet errors (line:column) and `printf` output in a problems panel.
