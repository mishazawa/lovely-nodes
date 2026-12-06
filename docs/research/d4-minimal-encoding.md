# Minimal ffmpeg encoding of the 8 D4 states

Research for [#59](https://github.com/mishazawa/lovely-nodes/issues/59), part of the stage 2 map [#56](https://github.com/mishazawa/lovely-nodes/issues/56). It builds on section 3 of `docs/research/filter-complex-stage1.md` (branch `research/filter-complex-stage1`, issue #9), which established the 8 states on an rgb24 `testsrc`. This note adds the matrices, the minimal encodings, timings and pitfalls.

## Answer

- Every chain of `transpose`/`hflip`/`vflip` reduces to one of 8 states. Seven of them need **one filter or none**. Only the 180° rotation needs two, and its cheapest form is **`hflip,vflip`**.
- `vflip` costs nothing: it only flips the frame's line pointers. So `hflip,vflip` costs the same as a single `hflip` and runs about **3× faster than `transpose` twice** (1.04 vs 3.0 ms/frame at 1080p, single thread).
- The four states that swap width and height each map to **one `transpose`** with the matching `dir`.
- `passthrough` must not be emitted by the pass, and a node that sets it must not be fused. It makes the result depend on the input's aspect, so it is not a fixed D4 element.
- Bit-exactness (fused md5 = unfused md5) holds for every pixel format that `transpose` accepts natively. For formats with unequal horizontal and vertical chroma subsampling (yuv422p, yuv440p, yuv411p, nv16, yuyv422) and for paletted formats, `transpose` forces a conversion to yuv444p or rgb24. That changes the output pixel format, so the md5 differs. Once both sides are converted to one common format (`-pix_fmt rgb24`), the hashes match again.

## Sources

- **[filters]** ffmpeg-filters manual, sections `transpose`, `hflip`, `vflip`, `bench`: <https://ffmpeg.org/ffmpeg-filters.html>. Also `ffmpeg -h filter=transpose` and `ffmpeg -h filter=bench`.
- **[run]** Local experiments with ffmpeg 9.1 (Homebrew `ffmpeg-full`, libavfilter 12.8.100) on an Apple M1 Pro (8 cores). The scripts are reproduced under "Commands used".
- **[prior]** `docs/research/filter-complex-stage1.md` on `origin/research/filter-complex-stage1`, section 3.

## Convention for the matrices

- Pixel coordinates are measured from the frame centre: **x to the right, y downwards** (screen convention, like ffmpeg's row order).
- A filter with matrix `M` moves the input pixel at `p` to output position `M·p`.
- A chain `f1,f2,…,fn` (applied left to right, as written in `-vf`) has matrix **`M = Mn · … · M2 · M1`**.
- A state swaps width and height exactly when its matrix is off-diagonal (`M[0][0] = 0`).

Every matrix below was checked by experiment, not just derived. The script enumerated **all 259 chains of length 0–3** over the six filters, multiplied the matrices and grouped the md5s. Each matrix produced exactly one md5, and the 8 matrices produced 8 different md5s [run].

| Filter | `dir` name | Matrix `[[a,b],[c,d]]` | Signed permutation (x', y') = |
|---|---|---|---|
| `hflip` | n/a | `[[-1,0],[0,1]]` | (−x, y) |
| `vflip` | n/a | `[[1,0],[0,-1]]` | (x, −y) |
| `transpose=0` | `cclock_flip` | `[[0,1],[1,0]]` | (y, x), main-diagonal transpose |
| `transpose=1` | `clock` | `[[0,-1],[1,0]]` | (−y, x), 90° clockwise on screen |
| `transpose=2` | `cclock` | `[[0,1],[-1,0]]` | (y, −x), 90° counter-clockwise on screen |
| `transpose=3` | `clock_flip` | `[[0,-1],[-1,0]]` | (−y, −x), anti-diagonal transpose |

Check: `transpose=0,hflip` → `H·T0 = [[-1,0],[0,1]]·[[0,1],[1,0]] = [[0,-1],[1,0]]` = `transpose=1`, matching [prior] ("`transpose=1` ≡ `transpose=0,hflip`").

## The 8 states and their minimal encoding

The md5s come from `testsrc2=size=320x240:rate=25:duration=1` (yuv420p, 25 frames), produced with `-vf <chain> -f md5 -`. "Chains agreeing" counts how many of the 259 enumerated chains (length ≤ 3) landed on that state, and every one of them gave the listed md5.

| State | Matrix | Minimal chain | Filters | Chains agreeing | MD5 (testsrc2 320x240 yuv420p) | Long chains with the same md5 (examples) |
|---|---|---|---|---|---|---|
| identity | `[[1,0],[0,1]]` | *(none; drop the nodes)* | 0 | 31 | `56fda917dd4a3530080bb10732291469` | `hflip,hflip`, `transpose=1,transpose=2`, `transpose=0,transpose=0` |
| hflip | `[[-1,0],[0,1]]` | `hflip` | 1 | 33 | `03f16ee46c5f560fe07245159f218613` | `transpose=0,transpose=1`, `transpose=1,hflip,transpose=1` |
| vflip | `[[1,0],[0,-1]]` | `vflip` | 1 | 33 | `682420db8f0b5f9abeb63685d0c24835` | `transpose=1,transpose=0`, `transpose=1,hflip,transpose=2` |
| rot180 | `[[-1,0],[0,-1]]` | `hflip,vflip` | 2 | 30 | `5d49db992c1e29ad097a76e8110e7401` | `vflip,hflip`, `transpose=1,transpose=1`, `transpose=0,transpose=3` |
| transpose (main diagonal) | `[[0,1],[1,0]]` | `transpose=cclock_flip` (0) | 1 | 33 | `7943d5c9caad78361d070ed069807141` | `hflip,transpose=2`, `vflip,transpose=1`, `transpose=1,hflip` |
| rot90 cw | `[[0,-1],[1,0]]` | `transpose=clock` (1) | 1 | 33 | `1cc2168cfd245de098b7daa477352db8` | `hflip,transpose=3`, `vflip,transpose=0`, `transpose=0,hflip` |
| rot90 ccw | `[[0,1],[-1,0]]` | `transpose=cclock` (2) | 1 | 33 | `22b68d669eb379cfcc02b0d4b5232e79` | `hflip,transpose=0`, `vflip,transpose=3`, `transpose=0,vflip` |
| anti-transpose | `[[0,-1],[-1,0]]` | `transpose=clock_flip` (3) | 1 | 33 | `571c6eb26cef760c36ed9518a40ce988` | `hflip,transpose=1`, `vflip,transpose=2`, `transpose=1,vflip` |

The two identities in ARCHITECTURE.md (`transpose=1,hflip,transpose=1` ≡ `hflip`, `transpose=1,hflip,transpose=2` ≡ `vflip`) are among the 259 chains, so they hold on this source too.

The same check (all 43 chains of length ≤ 2) was **consistent, 8 distinct md5s**, on these sources:
- `testsrc2` 320x240 as yuv420p (above), rgb24, nv12, yuv420p10le;
- `testsrc` 321x241 rgb24 and 321x241 yuv420p (**odd sizes**);
- `testsrc` 320x240 gray.

## Speed at 1920x1080

Setup: `testsrc2=size=1920x1080:rate=30:duration=5` (150 frames), chain wrapped in `bench=start,…,bench=stop`, output `-c:v rawvideo -f rawvideo /dev/null`. The rawvideo encoder copies every output frame, so any cost a filter defers to its consumer (for example, a negative-linesize `vflip`) is included in the wall-clock time. The figures are medians of 5 runs. "bench" is the filter's own running average (ms per frame) for the chain alone, and "wall" is the whole process time, testsrc2 generation included [run].

yuv420p:

| State | Chain | ms/frame, 1 thread | wall s, 1 thread | ms/frame, auto threads | wall s, auto |
|---|---|---|---|---|---|
| identity | `null` | 0.000 | 0.16 | 0.000 | 0.16 |
| hflip | `hflip` | 1.045 | 0.21 | 0.268 | 0.17 |
| vflip | `vflip` | 0.000 | 0.16 | 0.001 | 0.16 |
| rot180 | **`hflip,vflip`** | **1.044** | **0.21** | **0.275** | 0.17 |
| rot180 | `vflip,hflip` | 1.070 | 0.22 | 0.266 | 0.17 |
| rot180 | `transpose=1,transpose=1` | 3.092 | 0.52 | 0.839 | 0.18 |
| rot180 | `transpose=2,transpose=2` | 2.980 | 0.50 | 0.844 | 0.18 |
| rot180 | `transpose=0,transpose=3` | 2.993 | 0.51 | 0.840 | 0.18 |
| rot90 cw | **`transpose=1`** | **1.687** | 0.31 | 0.368 | 0.17 |
| rot90 cw | `transpose=0,hflip` | 2.703 | 0.46 | 0.672 | 0.18 |
| rot90 cw | `vflip,transpose=0` | 1.685 | 0.31 | 0.370 | 0.17 |
| transpose | **`transpose=0`** | **1.683** | 0.31 | 0.367 | 0.17 |
| transpose | `transpose=1,hflip` | 2.709 | 0.46 | 0.678 | 0.18 |
| transpose | `vflip,transpose=1` | 1.688 | 0.31 | 0.367 | 0.17 |
| (skipped) | `transpose=1:passthrough=landscape` | 0.000 | 0.16 | 0.000 | 0.16 |

rgb24 gives the same picture: `hflip` 1.01, `hflip,vflip` 1.03, `transpose` ×2 ≈ 2.6, a single `transpose` 1.53 ms/frame (1 thread). The full table is in the script output and can be reproduced with `python3 bench.py rgb24`.

Takeaways:
- **`vflip` is free** (≈0 ms, with no wall-clock cost even when the output is copied). A trailing or leading `vflip` never changes the cost of a chain.
- **180°: `hflip,vflip` ≈ 1.0 ms vs `transpose`×2 ≈ 3.0 ms per 1080p frame** on one thread (≈3×; with slice threads the ratio stays ≈3×, 0.27 vs 0.84 ms). Both orders of `hflip`/`vflip` are equivalent and cost the same.
- A single `transpose` (≈1.7 ms) costs about 1.6× an `hflip`. Every off-diagonal state needs exactly one, so for those states the minimal chain is also the cheapest.
- Even with threads, the absolute numbers are small next to decode and encode costs. Picking the cheapest chain is still free for the pass, though, because it is a fixed table lookup.

## `passthrough` (and the deprecated `dir` 4–7)

- `passthrough=landscape` skips the transpose when `w >= h`, and `portrait` skips it when `h >= w` [filters]. A **square** input (240x240) is skipped by **both** [run].
- `dir=4..7` behave as `dir=0..3` with `passthrough=portrait`. On 320x240 they gave the identity md5, and on 240x320 the same md5 as `dir=0..3` [run].
- Consequences for the pass:
  - A node with `passthrough != none` (or `dir >= 4`) maps to identity *or* to a transpose depending on runtime geometry, so it has no single matrix. **Treat it as a fusion barrier** unless the input size is known statically. If it is known, resolve it first: skipped → identity, otherwise → the plain `dir`.
  - **The pass should never emit `passthrough`.** It saves nothing when the geometry is known (the pass would just drop the node), and it is wrong when the geometry is unknown.
- Emit the symbolic `dir` names (`clock`, `cclock`, `clock_flip`, `cclock_flip`). The manual deprecates the numeric values [filters], and both forms give identical md5s [prior].

## Pitfalls

1. **Pixel formats with unequal chroma subsampling, and paletted formats.** `transpose` does not accept yuv422p, yuv440p, yuv411p, nv16, yuyv422 or pal8. ffmpeg auto-inserts a scaler before it (`-v verbose`: `auto-inserting filter 'auto_scale_0' … fmt:yuv422p -> … fmt:yuv444p`; pal8 → rgb24) [run]. `hflip`/`vflip` keep the format. So for a yuv422p source:
   - `transpose=1,transpose=2` (yuv444p output) ≠ `null` (yuv422p output), and `hflip,vflip` ≠ `transpose=1,transpose=1`. The 43-chain check reports MISMATCH, with each state splitting into a "touched by transpose" group and an untouched group.
   - With `-pix_fmt rgb24` appended to every run, all 8 states agree again (CONSISTENT, 8 states). The pixels are geometrically identical; only the format negotiation differs.
   - So the fused chain is never *worse*: it avoids a needless 4:2:2→4:4:4 conversion when transposes cancel out. Golden md5 tests for the pass should use a format that `transpose` handles natively (yuv420p, nv12, rgb24, gray, 10-bit yuv420p all pass), or normalise the output format on both sides.
2. **SAR.** `transpose` inverts the sample aspect ratio, and the flips keep it. With `setsar=4/3` on the input, `transpose=1` gives SAR 3/4, and `transpose=1,transpose=1`, `transpose=0,transpose=1` and `hflip,vflip` all give 4/3 back. So the output SAR depends only on the state, and fusion preserves it. Note that `-f md5` hashes pixel data only, so a SAR bug would not show up in md5 tests; `-f framemd5` prints `#sar` and `#dimensions` in its header and catches it.
3. **Odd sizes.** No issue: 321x241 in yuv420p and rgb24 stayed consistent across all 43 chains. (`testsrc2` silently rounds 321x241 down to 320x240 for yuv420p, so use `testsrc=size=321x241,format=yuv420p` to test odd sizes.)
4. **Container rotation (display matrix).** ffmpeg's default `-autorotate` inserts the rotation in front of the user's filtergraph. With `-display_rotation 90` (counter-clockwise), `rot.mp4` decoded by default = `plain` + `transpose=2`, and `rot.mp4` + `-vf hflip` = `plain` + `transpose=2,hflip` [run]. This happens outside our graph, so the pass is unaffected, but an input node's displayed orientation is already post-rotation.
5. **`-f md5` vs pixel format.** As noted in [prior], hashes are only comparable when both sides end in the same pixel format.

## Recommendation for the fusion pass

1. Map each fusible node to its matrix from the filter table above. Fusible means: `hflip`, `vflip`, or `transpose` with `passthrough=none` and `dir` 0–3.
2. Multiply along a maximal linear run whose intermediate outputs have no other consumers: `M = Mn · … · M1`.
3. Look up the result in this table and emit it:

   | `M` | Emit |
   |---|---|
   | `[[1,0],[0,1]]` | nothing (rewire input to output) |
   | `[[-1,0],[0,1]]` | `hflip` |
   | `[[1,0],[0,-1]]` | `vflip` |
   | `[[-1,0],[0,-1]]` | `hflip,vflip` |
   | `[[0,1],[1,0]]` | `transpose=cclock_flip` |
   | `[[0,-1],[1,0]]` | `transpose=clock` |
   | `[[0,1],[-1,0]]` | `transpose=cclock` |
   | `[[0,-1],[-1,0]]` | `transpose=clock_flip` |

4. Never emit `transpose` twice, and never emit `passthrough`.
5. Tests: md5 of the fused graph equals md5 of the unfused graph on a yuv420p **and** an rgb24 non-square source, plus one odd-size source. Do not use yuv422p for bit-exact goldens (pitfall 1). Optionally compare `framemd5` headers to pin SAR and dimensions.

## Commands used

All 259 chains of length ≤ 3, with matrix grouping (`d4.py`):

```python
import itertools, subprocess, sys

# x right, y DOWN, centred; filter moves input pixel p to M @ p
F = {
    "hflip":       ((-1, 0), (0, 1)),
    "vflip":       ((1, 0), (0, -1)),
    "transpose=0": ((0, 1), (1, 0)),
    "transpose=1": ((0, -1), (1, 0)),
    "transpose=2": ((0, 1), (-1, 0)),
    "transpose=3": ((0, -1), (-1, 0)),
}
I = ((1, 0), (0, 1))
def mul(a, b):
    return tuple(tuple(sum(a[i][k] * b[k][j] for k in range(2)) for j in range(2)) for i in range(2))

src, maxlen, extra = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
res = {}
for n in range(maxlen + 1):
    for chain in itertools.product(F, repeat=n):
        M = I
        for f in chain:
            M = mul(F[f], M)          # f1,f2 => M2 @ M1
        vf = ",".join(chain) or "null"
        out = subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", src,
                              "-vf", vf, *extra, "-f", "md5", "-"],
                             capture_output=True, text=True)
        res.setdefault(M, {}).setdefault(out.stdout.strip(), []).append(vf)
# consistent  <=>  every matrix has exactly one md5 and all md5s are distinct
```

```sh
python3 d4.py "testsrc2=size=320x240:rate=25:duration=1" 3                       # CONSISTENT, 8 states, 259 chains
python3 d4.py "testsrc=size=321x241:rate=25:duration=1,format=yuv420p" 2         # CONSISTENT
python3 d4.py "testsrc2=size=320x240:rate=25:duration=1,format=yuv422p" 2        # MISMATCH (format negotiation)
python3 d4.py "testsrc2=size=320x240:rate=25:duration=1,format=yuv422p" 2 -pix_fmt rgb24   # CONSISTENT
# also: format=rgb24, nv12, yuv420p10le, gray (consistent); pal8 (mismatch, consistent with -pix_fmt rgb24)

# which formats transpose converts
ffmpeg -v verbose -f lavfi -i "testsrc2=size=320x240:duration=0.04,format=yuv422p" -vf transpose=1 -f null - 2>&1 | grep auto_scale

# SAR
ffmpeg -v error -f lavfi -i "testsrc2=size=320x240:duration=0.04,setsar=4/3" -vf transpose=1 -f framemd5 - | grep '^#'

# passthrough / dir 4-7
ffmpeg -v error -f lavfi -i "testsrc2=size=240x240:duration=1" -vf transpose=1:passthrough=portrait -f md5 -

# autorotate
ffmpeg -f lavfi -i "testsrc2=size=320x240:rate=25:duration=1" -c:v ffv1 plain.mkv
ffmpeg -display_rotation 90 -i plain.mkv -c copy rot.mp4
ffmpeg -v error -i rot.mp4 -vf hflip -f md5 -        # = plain.mkv with transpose=2,hflip
```

Timing (`bench.py`; 5 runs each, median), per chain and per `-filter_threads` in {1, auto}:

```sh
ffmpeg -hide_banner -v info -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=5[,format=rgb24]" \
  -filter_threads 1 -vf "bench=start,<chain>,bench=stop" \
  -c:v rawvideo -f rawvideo -y /dev/null
# read the last "avg:" printed by bench=stop; wall time measured around the process
```
