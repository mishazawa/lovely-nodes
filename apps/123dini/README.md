# 123dini

123dini is a browser application for procedural polygon modeling in the style of Houdini's SOPs: you build a network of nodes, each node is an operation on geometry (Box, PolyExtrude, Subdivide, Copy to Points, For-Each loops, an Attribute Wrangle with a VEX-like snippet language, …), and the viewport and the attribute spreadsheet show the result. It runs entirely in the browser, in TypeScript, on top of [lovely-nodes](https://www.npmjs.com/package/@lovely-nodes/core). Scope is modeling only: no simulations, no volumes, no sculpting.

**Try it:** https://123dini.mishazawa.workers.dev (Examples ▾ in the menu bar opens ready scenes; F1 shows a node's help).

![123dini with the House example: the viewport, the spreadsheet and the network view](docs/screenshot.png)

## Run it

123dini lives in the [lovely-nodes](../../README.md) repository, in `apps/123dini`, and runs on the libraries as they are there. From the repository root:

```bash
npm install
npm run dev:123dini      # Vite dev server, http://localhost:5173
npm test                 # all tests of the repository: Node, and *.dom.test.ts in headless Chromium
npm run typecheck        # type-check the libraries, the app and its headless layers
npm run build -w 123dini # production build into apps/123dini/dist/
```

The browser tests need Chromium once per machine: `npx playwright install chromium`.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): layers, the data model and dependency rules.
- [CONTEXT.md](CONTEXT.md): the vocabulary.
- [docs/nodes/sop.md](docs/nodes/sop.md): every geometry node, its inputs and parms.
- [docs/adr/](docs/adr/): the decisions, one file each.
- [CHANGELOG.md](CHANGELOG.md): what changed for someone who uses it.

## License

[MIT](LICENSE)
