# filter_complex semantics for stage 1 nodes

Research for [#9](https://github.com/mishazawa/lovely-nodes/issues/9) (child of map [#1](https://github.com/mishazawa/lovely-nodes/issues/1)). Facts only; the compile design belongs to [#10](https://github.com/mishazawa/lovely-nodes/issues/10).

Verified on **ffmpeg 9.1** (Homebrew `ffmpeg-full`, libavformat `Lavf63.16.100`), macOS arm64, 2026-12-05. Every hash below comes from that build.

## Sources

Primary sources, all for the same 9.1 build:
- **[filters]** ffmpeg-filters manual: <https://ffmpeg.org/ffmpeg-filters.html>. Sections: "Filtergraph syntax" (`#Filtergraph-syntax-1`), "Notes on filtergraph escaping", `transpose`, `hflip`, `vflip`, `split, asplit`, and the `testsrc`/`testsrc2` video sources. Read from the locally installed man page `ffmpeg-filters.1`, which is generated from the same texinfo as the website.
- **[ffmpeg]** ffmpeg CLI manual: <https://ffmpeg.org/ffmpeg.html>. Sections: "Complex filtergraphs", "Stream selection" examples, `-filter_complex`, `-frames`, `-bitexact`.
- **[formats]** ffmpeg-formats manual: <https://ffmpeg.org/ffmpeg-formats.html>. Sections: `framehash`, `framemd5`, `hash`, `md5`, and the `image2` muxer (`update`).
- **[help]** Built-in option tables: `ffmpeg -h filter=transpose|split|testsrc`, `ffmpeg -h muxer=md5|framemd5`.
- **[fate]** FFmpeg's own test suite: `tests/fate/filter-video.mak` and the git history of files in `tests/ref/fate/` (GitHub mirror `FFmpeg/FFmpeg`).
- **[run]** Local experiments. The scripts are reproduced in the "Commands used" section below.

## 1. Filtergraph syntax with labelled pads

From [filters] "Filtergraph syntax":
- A **filterchain** is a `,`-separated list of filters, each connected to the previous one. A **filtergraph** is a `;`-separated list of filterchains.
- A filter is written `[in_1]...[in_N]name@id=arguments[out_1]...[out_M]`. Labels before the name bind input pads in order; labels after bind output pads in order.
- Arguments are `:`-separated: `key=value` pairs, bare values in the options' declared order, or bare values first and then `key=value`. Example: `transpose=1:portrait` ≡ `transpose=dir=1:passthrough=portrait`.
- "When two link labels with the same name are found in the filtergraph, a link between the corresponding input and output pad is created."
- An unlabelled output pad links to the first unlabelled input pad of the next filter in the same chain. In a valid graph, every pad must end up connected.
- Whitespace between tokens is ignored, so a graph can be spread over several lines.
- BNF: `<LINKLABEL> ::= "[" <NAME> "]"`, where `<NAME>` is a sequence of alphanumerics and `_`.
- Escaping happens on three levels: (1) inside an option value (`:` and `\'`), (2) across the whole filter description (`[],;` and `\'`), (3) the shell. The manual advises keeping long values out of the shell, for example with `drawtext`'s `textfile`, or by loading an option value from a file with the `/` prefix (`drawtext=/text=/tmp/file`).

From [ffmpeg] `-filter_complex`:
- Each `-filter_complex` creates a separate complex filtergraph. `-lavfi` is an exact synonym.
- **Inputs:** `[file_index:stream_specifier]` (same syntax as `-map`, e.g. `[0:v]`, `[1:a:0]`) connects an input stream. If the specifier matches several streams, the first is used. An output label from another complex filtergraph can also be used as an input.
- "An unlabeled input will be connected to the first unused input stream of the matching type."
- **Outputs:** "Output link labels are referred to with -map. Unlabeled outputs are added to the first output file." The stream-selection section adds that a labelled output "must be mapped once and exactly once."
- Lavfi sources can sit inside the graph with no `-i` at all: `ffmpeg -filter_complex 'color=c=red' -t 5 out.mkv`.

Verified [run]:

| Command (source `S=testsrc=size=320x240:rate=25:duration=1`) | Result |
|---|---|
| `-f lavfi -i S -filter_complex "[0:v]transpose=1,hflip,transpose=1[out]" -map "[out]" -f md5 -` | OK, `MD5=2942528d…` (= plain `hflip`) |
| `-f lavfi -i S -filter_complex "hflip" -f md5 -` (no labels) | OK, the input is auto-bound and the output auto-added, same hash |
| `-filter_complex "S,hflip[out]" -map "[out]" -f md5 -` (source inside graph, no `-i`) | OK, same hash |
| `-f lavfi -i S -f lavfi -i testsrc2=size=160x120:… -filter_complex "[0:v][1:v]overlay=10:10[out]" -map "[out]"` | OK |
| `-filter_complex "[0:v]split[a][b]" -map "[a]"` (`[b]` never mapped) | **error**, exit 234: `Filter 'split' has output 1 (b) unconnected` |
| `-filter_complex "[0:v]hflip[a]" -map "[a]" … -map "[a]" …` (mapped twice, two outputs) | **error**: `Output with label 'a' does not exist in any defined filter graph, or was already used elsewhere.` |
| same, but `-map "[a]" -map "[a]"` into one output | **error**, same message |
| `-filter_complex "[0:v]hflip[m];[0:v]vflip[m];[m]null[out]"` (output label defined twice) | **error**: `Filter 'vflip:default' has output 0 (m) unconnected` |

## 2. When `split` is required for fan-out

[filters] `split, asplit`: "Split input into several identical outputs." It takes one parameter, the number of outputs, default 2 (`split=3[a][b][c]`). [help] confirms the option `outputs`, range 1..INT_MAX, default 2. Use `split` for video and `asplit` for audio.

The documented rule is that a label pairs **one** output pad with **one** input pad. [ffmpeg]'s stream-selection example fixes a doubly mapped `[outv]` by inserting `split=2[outv1][outv2]`.

Verified [run], including a trap:
- **An input-stream label such as `[0:v]` may be used several times without `split`.** Each use opens a separate binding to the same demuxed stream. `[0:v]hflip[a];[0:v]vflip[b];[a][b]hstack` gave the same md5 (`71ce7bc7…`) as the explicit `[0:v]split[s1][s2];[s1]hflip[a];[s2]vflip[b];…`.
- **An intermediate label used twice silently becomes a different graph, with no error.** In `[0:v]hflip[m];[m]vflip[a];[m]null[b];[a][b]hstack[out]`, the first `[m]` input pairs with the `[m]` output. The second `[m]` has no partner left, so ffmpeg treats it as an *input-stream* label. `-v verbose` logs `Binding input with label 'm' to input stream 0:0`. The result (`12d89596…`) equals the graph where `[b]` gets the **raw input**, not the hflip output. With no `-i` present, the same graph fails with `Invalid file index 0 in filtergraph description`. So a leftover non-numeric label is parsed as file index 0.
- Conclusion (fact): any fan-out of a **filter output** needs an explicit `split`/`asplit`. Otherwise ffmpeg either errors or silently rewires to an input file.

## 3. `transpose`, `hflip`, `vflip`

[filters] `transpose`, option `dir` (in the diagrams, `L.R / l.r` are the input corners):

| `dir` | Name | Meaning (manual) | Equivalent, verified [run] |
|---|---|---|---|
| 0 (default) | `cclock_flip` | rotate 90° counter-clockwise and vertically flip. This is the matrix transpose (main diagonal). | `transpose=2,vflip` = `vflip,transpose=1` = `transpose=1,hflip` |
| 1 | `clock` | rotate 90° clockwise | `transpose=0,hflip` |
| 2 | `cclock` | rotate 90° counter-clockwise | `transpose=0,vflip` |
| 3 | `clock_flip` | rotate 90° clockwise and vertically flip (anti-diagonal transpose) | `transpose=1,vflip` = `vflip,transpose=2` = `transpose=2,hflip` |

- Values 4–7 mean the same as 0–3 but only transpose portrait input. They are deprecated in favour of `passthrough`. The manual also says "Numerical values are deprecated, and should be dropped in favor of symbolic constants", so `transpose=clock` and `transpose=dir=clock` give the same hash as `transpose=1`. [help] still lists `dir` as an int from 0 to 7.
- `passthrough` = `none` (default) | `portrait` | `landscape`: skips transposition when the input geometry already matches. Verified: `transpose=dir=clock:passthrough=landscape` on 320x240 gives the same hash as the untouched source.
- `hflip`: "Flip the input video horizontally." `vflip`: "Flip the input video vertically." Neither takes options.

All 8 D4 states, md5 of `testsrc=size=320x240:rate=25:duration=1` (rgb24, 25 frames) through `-vf <chain> -f md5 -` [run]:

| State | Chains with identical md5 | MD5 |
|---|---|---|
| identity | `null`, `transpose=0,transpose=0`, `transpose=3,transpose=3`, `transpose=1,transpose=2` | `4a1f64f5ddf740cf9f10e4b918562e68` |
| hflip | `hflip`, **`transpose=1,hflip,transpose=1`** | `2942528d87a07cfc3055506f585f6a00` |
| vflip | `vflip`, **`transpose=1,hflip,transpose=2`** | `705a8990ffa07bacbcfd05dd7d487bd4` |
| rot180 | `hflip,vflip`, `transpose=1,transpose=1`, `transpose=2,transpose=2` | `2927430a206d2259c334b898d9e5bd23` |
| transpose | `transpose=0`, `transpose=2,vflip`, `vflip,transpose=1`, `transpose=1,hflip` | `53c232881b6354555ca5739b4611e5b2` |
| anti-transpose | `transpose=3`, `transpose=1,vflip`, `vflip,transpose=2`, `transpose=2,hflip` | `148bee0d5d8815ae6d2dd864d9e1e9ad` |
| rot90 cw | `transpose=1`, `transpose=0,hflip`, `transpose=clock`, `transpose=dir=clock` | `9c998fc9da23d068062d785c917b2a7d` |
| rot90 ccw | `transpose=2`, `transpose=0,vflip`, `transpose=cclock` | `2d4cad92e4ad505d1c8dbe74b9cd86d2` |

Both identities in ARCHITECTURE.md hold. They also hold on a `yuv420p` source (`testsrc2`): `hflip` ≡ `transpose=1,hflip,transpose=1` (`03f16ee4…`), `vflip` ≡ `transpose=1,hflip,transpose=2` (`682420db…`).

Other facts:
- The flips and transposes run in the source's native pixel format. On rgb24 `testsrc`, no auto-scaler was inserted: `-v verbose` shows no scaler, and each packet is 230400 bytes = 320·240·3.
- `scale` after `transpose` sees the rotated size: `testsrc=size=320x240,transpose=1,scale=w=iw/2:h=ih/2` gives 120x160.

## 4. Hashing frames: `md5` / `framemd5` (and `hash` / `framehash`)

From [formats]:
- `hash` muxer: one hash over all packets. `md5` is the same muxer with MD5 as its default. Output is a single line, `MD5=<hex>`.
- `framehash` muxer: "a cryptographic hash for each audio and video packet". `framemd5` is the same muxer with MD5 as its default. Each line has the form `<stream_index>, <packet_dts>, <packet_pts>, <packet_duration>, <packet_size>, <hash>`.
- "By default audio frames are converted to signed 16-bit raw audio and video frames to raw video before computing the hash." [help]: default video codec `rawvideo`, default audio codec `pcm_s16le`. So the hash covers **decoded pixels in the stream's pixel format**, not an encoded file.
- `-hash <alg>` picks the algorithm: MD5, murmur3, RIPEMD*, SHA160/224/256/384/512, SHA512/224, SHA512/256, CRC32, adler32. Plain `hash`/`framehash` default to SHA256. `framemd5` has `-format_version` 1..2 (default 2).
- Commands from the manual: `ffmpeg -i INPUT -f md5 -` and `ffmpeg -i INPUT -f framemd5 -` print to stdout.

Real `framemd5` output [run], `-frames:v 3`:
```
#format: frame checksums
#version: 2
#hash: MD5
#software: Lavf63.16.100
#tb 0: 1/25
#media_type 0: video
#codec_id 0: rawvideo
#dimensions 0: 320x240
#sar 0: 1/1
#stream#, dts,        pts, duration,     size, hash
0,          0,          0,        1,   230400, 3d3fbccf770a51f9d81725d4e0539f83
0,          1,          1,        1,   230400, b6ba059408947c7188675f21b1391857
0,          2,          2,        1,   230400, b62713397807e0ec055dfd7c11481e26
```
- **The header contains `#software: Lavf<version>`**, so the full `framemd5` text changes with every libavformat version even when the pixels do not. `-f md5 -` prints only `MD5=…`.
- **The hash depends on pixel format.** `-vf hflip` on rgb24 gives `2942528d…`. Adding `-pix_fmt yuv420p`, or a `format=yuv420p` before or after the flip, gives `d19f40ff…` in every case. Any format conversion goes through swscale (see section 6).
- `-f hash -hash md5 -` prints the same `MD5=4a1f64f5…` as `-f md5 -`.

## 5. Rendering one frame to an image

- [ffmpeg] `-frames[:stream_specifier] framecount`: "Stop writing to the stream after framecount frames." `-vframes` is an obsolete alias for `-frames:v`.
- [formats] image2 muxer example: `ffmpeg -i in.avi -f image2 -frames:v 1 img.jpeg` writes one image (the pattern need not contain `%d`). The `update` option: "If set to 1, the filename will always be interpreted as just a filename, not a pattern".

Verified [run]:
- `ffmpeg -f lavfi -i S -filter_complex "[0:v]transpose=1[out]" -map "[out]" -frames:v 1 frame.png` writes a 240x320 rgb24 PNG. With and without `-update 1`, and with `-fflags +bitexact -flags:v +bitexact`, all 4 runs gave byte-identical files (`36ba1026…`).
- Decoding that PNG with `ffmpeg -i frame.png -f framemd5 -` gives the same frame hash (`817d04f9…`) as `-vf transpose=1 -frames:v 1 -f framemd5 -`. PNG is lossless for rgb24, so the preview image and the md5 test measure the same pixels.
- Picking frame N: `-ss 0.4` on the lavfi input and `trim=start_frame=10:end_frame=11,setpts=PTS-STARTPTS` both give the same frame-10 hash (`33562abf…`).

## 6. Deterministic input and md5 stability

[filters] video sources:
- `testsrc` draws "a color pattern, a scrolling gradient and a timestamp". Its native format is **rgb24** only. `testsrc2` is similar but supports many pixel formats; its native format is **yuv420p**.
- Options: `size`/`s` (default `320x240`), `rate`/`r` (default `25`), `duration`/`d` (default: forever; a duration that isn't a whole number of frames is rounded up), `sar`, and `decimals`/`n` (testsrc only).
- `testsrc=size=320x240:rate=25:duration=1` yields exactly 25 frames (`ffprobe -count_frames`).
- The pattern is asymmetric and changes every frame, so all 8 D4 states hash differently (section 3).

Within one build [run]:
- Repeated runs give identical hashes.
- `-threads 1 -filter_threads 1`, `-filter_complex_threads 1` and default threading all gave `53c23288…` for `transpose=1,hflip`.

Across ffmpeg versions: **not verified locally.** Both Homebrew kegs on this machine are 9.1, and pulling another build was out of scope. Evidence from [fate]:
- FATE checks testsrc with `framecrc -f lavfi -i testsrc=r=7:n=2:d=10` (`fate-filter-lavd-testsrc`), and testsrc2 through `-pix_fmt` variants. Some tests add `-flags bitexact`.
- The git history of `tests/ref/fate/filter-lavd-testsrc` and `filter-testsrc2-rgb24` shows no change to the pixel data since 2013/2015. The only later commit (2016-04-13, "avformat/framecrc: enable new output") changed the header format. So testsrc's raw pixels have stayed stable for about a decade.
- In contrast, `tests/ref/fate/filter-pixfmts-{hflip,vflip,transpose}` were re-generated many times in 2025–2026, by commits such as "swscale/range_convert: fix truncation bias in range conversion" and "swscale: compute the X'Y'Z' matrices from the BT.709 primaries". These tests convert through swscale to many pixel formats. **Hashes of anything involving swscale (`format`, `scale`, `-pix_fmt`, auto-inserted conversions) do change between versions.**
- The `framemd5` header includes `#software: Lavf…`, which changes with every version (section 4).

Implications for other tickets (facts, not design):
- A golden md5 is stable when it hashes the native-format output of `testsrc` through pure pixel-moving filters. It breaks when swscale is involved or the whole `framemd5` text is compared.
- Comparing fused against unfused output within the same ffmpeg run is version-independent.

## Commands used

All runs used `ffmpeg -nostdin -v error`, with scratch files in a temp dir outside the repo.

```bash
S="testsrc=size=320x240:rate=25:duration=1"
# D4 table (section 3)
for f in null hflip "transpose=1,hflip,transpose=1" vflip "transpose=1,hflip,transpose=2" \
  "hflip,vflip" "transpose=1,transpose=1" "transpose=2,transpose=2" \
  transpose=0 "transpose=2,vflip" "vflip,transpose=1" "transpose=1,hflip" \
  transpose=3 "transpose=1,vflip" "vflip,transpose=2" "transpose=2,hflip" \
  transpose=1 "transpose=0,hflip" transpose=clock transpose=dir=clock \
  transpose=2 "transpose=0,vflip" transpose=cclock \
  "transpose=0,transpose=0" "transpose=3,transpose=3" "transpose=1,transpose=2"; do
  printf '%-34s %s\n' "$f" "$(ffmpeg -nostdin -v error -f lavfi -i "$S" -vf "$f" -f md5 -)"
done
# same identities on yuv420p
ffmpeg -nostdin -v error -f lavfi -i testsrc2=size=320x240:rate=25:duration=1 -vf "transpose=1,hflip,transpose=1" -f md5 -

# labels / map / fan-out (section 1, 2)
ffmpeg -nostdin -v error -f lavfi -i "$S" -filter_complex "[0:v]transpose=1,hflip,transpose=1[out]" -map "[out]" -f md5 -
ffmpeg -nostdin -v error -f lavfi -i "$S" -filter_complex "hflip" -f md5 -
ffmpeg -nostdin -v error -filter_complex "$S,hflip[out]" -map "[out]" -f md5 -
ffmpeg -nostdin -v error -f lavfi -i "$S" -filter_complex "[0:v]split[a][b]" -map "[a]" -f md5 -
ffmpeg -nostdin -v error -f lavfi -i "$S" -filter_complex "[0:v]hflip[a]" -map "[a]" -map "[a]" -f md5 -
ffmpeg -nostdin -v error -f lavfi -i "$S" -filter_complex "[0:v]hflip[a];[0:v]vflip[b];[a][b]hstack[out]" -map "[out]" -f md5 -
ffmpeg -nostdin -v error -f lavfi -i "$S" -filter_complex "[0:v]split[s1][s2];[s1]hflip[a];[s2]vflip[b];[a][b]hstack[out]" -map "[out]" -f md5 -
ffmpeg -nostdin -v verbose -f lavfi -i "$S" -filter_complex "[0:v]hflip[m];[m]vflip[a];[m]null[b];[a][b]hstack[out]" -map "[out]" -frames:v 1 -f null -
ffmpeg -nostdin -v error -filter_complex "$S,hflip[m];[m]vflip[a];[m]null[b];[a][b]hstack[out]" -map "[out]" -f md5 -

# hashing (section 4)
ffmpeg -nostdin -v error -f lavfi -i "$S" -frames:v 3 -f framemd5 -
ffmpeg -nostdin -v error -f lavfi -i "$S" -vf hflip -pix_fmt yuv420p -f md5 -
ffmpeg -nostdin -v error -f lavfi -i "$S" -f hash -hash md5 -

# one frame (section 5)
ffmpeg -nostdin -v error -y -f lavfi -i "$S" -filter_complex "[0:v]transpose=1[out]" -map "[out]" -frames:v 1 frame.png
ffmpeg -nostdin -v error -i frame.png -f framemd5 -
ffmpeg -nostdin -v error -ss 0.4 -f lavfi -i "$S" -frames:v 1 -f framemd5 -

# determinism (section 6)
ffmpeg -nostdin -v error -threads 1 -filter_threads 1 -f lavfi -i "$S" -vf "transpose=1,hflip" -f md5 -
ffmpeg -nostdin -v error -filter_complex_threads 1 -f lavfi -i "$S" -filter_complex "transpose=1,hflip" -f md5 -
gh api "repos/FFmpeg/FFmpeg/commits?path=tests/ref/fate/filter-lavd-testsrc"
gh api "repos/FFmpeg/FFmpeg/commits?path=tests/ref/fate/filter-pixfmts-transpose"
```
