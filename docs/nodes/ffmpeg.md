# ffmpeg nodes

Every node the ffmpeg adapter registers. Each one compiles to an ffmpeg filter (named in its description) or to an `-i` / output file.

In the Tab menu, type a node's label, its short name, an alias, or the initials of its label: `fh` finds Flip Horizontal, `cv` Concatenate Video, `dt` Draw Text. New nodes are named after the short name (`hflip1`), which is also what ffmpeg's log shows (`hflip@hflip1`).

Expressions: parms shown as text that take numbers (`iw/2`, `W-w-10`) are ffmpeg expressions, passed through as typed.

This page is generated from `packages/adapter-ffmpeg/src/node-types.ts`. Edit the node types, then run `npx vitest run -u packages/adapter-ffmpeg/src/node-reference.test.ts` to rewrite it.

| Node | Name | Tab | What it does |
|---|---|---|---|
| [Test Pattern](#test-pattern) | `testsrc` | `tp` | Generates a moving test picture (ffmpeg's `testsrc2`): colour bars, a gradient and a running clock. |
| [File In](#file-in) | `input` | `fi` | Reads a video or audio file (`-i <file>`). |
| [Rotate 90°](#rotate-90) | `transpose` | `r9` | Turns the picture a quarter turn (ffmpeg's `transpose`), optionally mirrored. |
| [Flip Horizontal](#flip-horizontal) | `hflip` | `fh` | Mirrors the picture left to right (ffmpeg's `hflip`). |
| [Flip Vertical](#flip-vertical) | `vflip` | `fv` | Turns the picture upside down by mirroring it top to bottom (ffmpeg's `vflip`). |
| [File Out](#file-out) | `output` | `fo` | Writes what is wired into it to a file: input 0 is the video, input 1 the audio (one `-map` each). |
| [Resize](#resize) | `scale` |  | Changes the picture size (ffmpeg's `scale`). |
| [Crop](#crop) | `crop` |  | Keeps a rectangle of the picture and drops the rest (ffmpeg's `crop`). |
| [Trim](#trim) | `trim` |  | Keeps a stretch of the video: `duration` seconds starting at `start` (ffmpeg's `trim`, then `setpts` so the kept part starts at time 0). |
| [Frame Rate](#frame-rate) | `fps` | `fr` | Converts the video to a constant frame rate by dropping or repeating frames (ffmpeg's `fps`). |
| [Overlay](#overlay) | `overlay` |  | Draws the Overlay input on top of the Main input (ffmpeg's `overlay`): a logo, a picture in picture, a watermark. |
| [Draw Text](#draw-text) | `drawtext` | `dt` | Writes a line of text over the picture (ffmpeg's `drawtext`) with the system's default font. |
| [Sine Tone](#sine-tone) | `sine` | `st` | Generates a pure tone (ffmpeg's `sine`). |
| [Volume](#volume) | `volume` |  | Makes the audio louder or quieter (ffmpeg's `volume`). |
| [Audio Mix](#audio-mix) | `amix` | `am` | Plays every audio stream wired into it at the same time, mixed into one (ffmpeg's `amix`). |
| [Concatenate Video](#concatenate-video) | `concat` | `cv` | Plays the video streams wired into it one after another, in wire order (ffmpeg's `concat`). |
| [Concatenate Audio](#concatenate-audio) | `aconcat` | `ca` | Plays the audio streams wired into it one after another, in wire order (ffmpeg's `concat` with `a=1`). |
| [Block Begin](#block-begin) | `block_begin` | `bb` | Starts a block of nodes to repeat. |
| [Block End](#block-end) | `block_end` | `be` | Ends a block started by a Block Begin and sets how many times the nodes between them run. |

## Test Pattern

`ffmpeg::testsrc::v1` · new nodes are named `testsrc1`, `testsrc2`, … · Tab finds it by `tp`, `testsrc`, `testsrc2`, `generator`, `color bars`, `source`

Generates a moving test picture (ffmpeg's `testsrc2`): colour bars, a gradient and a running clock. Use it to try a graph without a media file. It is made inside the filter graph, so it needs no `-i`.

**Inputs:** none.

**Outputs:**

- 0: video

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Size | `size` | string | `320x240` | Picture size as `WIDTHxHEIGHT`, e.g. `1280x720`, or a name such as `hd720`. |
| Rate | `rate` | float | `25` | Frames per second. |
| Duration | `duration` | float | `1` | Length in seconds. |

## File In

`ffmpeg::input::v1` · new nodes are named `input1`, `input2`, … · Tab finds it by `fi`, `input`, `read`, `load`, `import`, `media`

Reads a video or audio file (`-i <file>`). Output 0 is its video stream, output 1 its audio stream; wire whichever you need. One `-i` per node, however many outputs are wired.

**Inputs:** none.

**Outputs:**

- 0: Video, video
- 1: Audio, audio

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| File | `file` | string | `input.mp4` | Path to the file, as ffmpeg sees it (relative to where ffmpeg runs). |

## Rotate 90°

`ffmpeg::transpose::v1` · new nodes are named `transpose1`, `transpose2`, … · Tab finds it by `r9`, `transpose`, `rotate`, `turn`

Turns the picture a quarter turn (ffmpeg's `transpose`), optionally mirrored. Width and height swap.

**Inputs:**

- 0: video, required

**Outputs:**

- 0: video

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Direction | `dir` | menu | `clock` | Which way to turn, and whether to also flip vertically. One of `clock` (Clockwise), `cclock` (Counter-clockwise), `clock_flip` (Clockwise + flip), `cclock_flip` (Counter-clockwise + flip). |

## Flip Horizontal

`ffmpeg::hflip::v1` · new nodes are named `hflip1`, `hflip2`, … · Tab finds it by `fh`, `hflip`, `mirror`

Mirrors the picture left to right (ffmpeg's `hflip`). Size and timing are unchanged.

**Inputs:**

- 0: video, required

**Outputs:**

- 0: video

**Parms:** none.

## Flip Vertical

`ffmpeg::vflip::v1` · new nodes are named `vflip1`, `vflip2`, … · Tab finds it by `fv`, `vflip`, `upside down`, `mirror`

Turns the picture upside down by mirroring it top to bottom (ffmpeg's `vflip`). Size and timing are unchanged.

**Inputs:**

- 0: video, required

**Outputs:**

- 0: video

**Parms:** none.

## File Out

`ffmpeg::output::v1` · new nodes are named `output1`, `output2`, … · Tab finds it by `fo`, `output`, `write`, `save`, `export`, `render`

Writes what is wired into it to a file: input 0 is the video, input 1 the audio (one `-map` each). Wire at least one. The container and codecs follow from the file extension.

**Inputs:**

- 0: Video, video, optional
- 1: Audio, audio, optional

**Outputs:** none.

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| File | `file` | string | `output.mp4` | Path of the file to write; its extension picks the format (`.mp4`, `.mov`, `.wav`, …). |

## Resize

`ffmpeg::scale::v1` · new nodes are named `scale1`, `scale2`, … · Tab finds it by `scale`, `resolution`, `size`

Changes the picture size (ffmpeg's `scale`). Width and height are expressions over the input size: `iw/2` is half the input width, `1280` a fixed size, `-2` keeps the aspect ratio with an even result.

**Inputs:**

- 0: video, required

**Outputs:**

- 0: video

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Width | `w` | string | `iw/2` | New width in pixels, or an expression: `iw` and `ih` are the input size, `-1` / `-2` follow the height keeping the aspect ratio (`-2` rounds to even). |
| Height | `h` | string | `-2` | New height in pixels, or an expression, as for Width. |

## Crop

`ffmpeg::crop::v1` · new nodes are named `crop1`, `crop2`, … · Tab finds it by `crop`, `cut out`, `region`

Keeps a rectangle of the picture and drops the rest (ffmpeg's `crop`). All four values are expressions: `iw`/`ih` are the input size, `ow`/`oh` the cropped size. The defaults keep the centre half.

**Inputs:**

- 0: video, required

**Outputs:**

- 0: video

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Width | `w` | string | `iw/2` | Width of the kept rectangle: pixels or an expression over `iw`, `ih`. |
| Height | `h` | string | `ih/2` | Height of the kept rectangle: pixels or an expression over `iw`, `ih`. |
| X | `x` | string | `(iw-ow)/2` | Left edge of the rectangle, from the left of the picture; `(iw-ow)/2` centres it. |
| Y | `y` | string | `(ih-oh)/2` | Top edge of the rectangle, from the top of the picture; `(ih-oh)/2` centres it. |

## Trim

`ffmpeg::trim::v1` · new nodes are named `trim1`, `trim2`, … · Tab finds it by `trim`, `cut`, `clip`, `range`

Keeps a stretch of the video: `duration` seconds starting at `start` (ffmpeg's `trim`, then `setpts` so the kept part starts at time 0).

**Inputs:**

- 0: video, required

**Outputs:**

- 0: video

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Start | `start` | float | `0` | Where the kept part begins, in seconds from the start of the input. |
| Duration | `duration` | float | `0.5` | How long the kept part is, in seconds. |

## Frame Rate

`ffmpeg::fps::v1` · new nodes are named `fps1`, `fps2`, … · Tab finds it by `fr`, `fps`, `retime`

Converts the video to a constant frame rate by dropping or repeating frames (ffmpeg's `fps`). Speed is unchanged.

**Inputs:**

- 0: video, required

**Outputs:**

- 0: video

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Frame rate | `fps` | float | `10` | Frames per second of the output, e.g. `24`, `25`, `30`. |

## Overlay

`ffmpeg::overlay::v1` · new nodes are named `overlay1`, `overlay2`, … · Tab finds it by `overlay`, `composite`, `picture in picture`, `pip`, `watermark`, `layer`

Draws the Overlay input on top of the Main input (ffmpeg's `overlay`): a logo, a picture in picture, a watermark. The result has the Main input's size.

**Inputs:**

- 0: Main, video, required
- 1: Overlay, video, required

**Outputs:**

- 0: video

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| X | `x` | string | `10` | Left edge of the overlay in pixels, or an expression: `W`/`H` main size, `w`/`h` overlay size; `W-w-10` is 10 px from the right. |
| Y | `y` | string | `10` | Top edge of the overlay in pixels, or an expression as for X; `H-h-10` is 10 px from the bottom. |

## Draw Text

`ffmpeg::drawtext::v1` · new nodes are named `drawtext1`, `drawtext2`, … · Tab finds it by `dt`, `drawtext`, `text`, `title`, `caption`, `label`, `font`

Writes a line of text over the picture (ffmpeg's `drawtext`) with the system's default font. The text is taken literally: no `%{…}` expansion.

**Inputs:**

- 0: video, required

**Outputs:**

- 0: video

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Text | `text` | string | `lovely-nodes` | What to write, shown exactly as typed. |
| X | `x` | string | `10` | Left edge of the text in pixels, or an expression: `w`/`h` picture size, `tw`/`th` text size; `(w-tw)/2` centres it. |
| Y | `y` | string | `10` | Top edge of the text in pixels, or an expression as for X; `h-th-10` is 10 px from the bottom. |
| Font size | `fontsize` | int | `24` | Text height in pixels. |
| Font color | `fontcolor` | string | `white` | A colour name (`white`, `red`), `#RRGGBB`, optionally with `@0.5` for transparency. |

## Sine Tone

`ffmpeg::sine::v1` · new nodes are named `sine1`, `sine2`, … · Tab finds it by `st`, `sine`, `tone`, `beep`, `oscillator`, `source`

Generates a pure tone (ffmpeg's `sine`). Use it to try audio without a media file. It is made inside the filter graph, so it needs no `-i`.

**Inputs:** none.

**Outputs:**

- 0: audio

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Frequency | `frequency` | float | `440` | Pitch in hertz; 440 is the A above middle C. |
| Duration | `duration` | float | `1` | Length in seconds. |
| Sample rate | `sample_rate` | int | `44100` | Samples per second, e.g. `44100` or `48000`. |

## Volume

`ffmpeg::volume::v1` · new nodes are named `volume1`, `volume2`, … · Tab finds it by `volume`, `gain`, `loudness`, `level`

Makes the audio louder or quieter (ffmpeg's `volume`).

**Inputs:**

- 0: audio, required

**Outputs:**

- 0: audio

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Volume | `volume` | string | `0.5` | A factor (`0.5` half, `2` double) or decibels (`6dB`, `-3dB`). |

## Audio Mix

`ffmpeg::amix::v1` · new nodes are named `amix1`, `amix2`, … · Tab finds it by `am`, `amix`, `mix`, `merge audio`, `sum`

Plays every audio stream wired into it at the same time, mixed into one (ffmpeg's `amix`).

**Inputs:**

- 0 on: multi-input, at least 1 of audio, in wire order

**Outputs:**

- 0: audio

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Duration | `duration` | menu | `longest` | Which input decides how long the mix is. One of `longest` (Longest input), `shortest` (Shortest input), `first` (First input). |
| Normalize | `normalize` | toggle | `true` | Turn each input down so the sum does not clip. Off keeps every input at its own level. |

## Concatenate Video

`ffmpeg::concat::v1` · new nodes are named `concat1`, `concat2`, … · Tab finds it by `cv`, `concat`, `join`, `append`, `sequence`, `splice`

Plays the video streams wired into it one after another, in wire order (ffmpeg's `concat`). Every piece must have the same size and pixel aspect; the compile reports a mismatch.

**Inputs:**

- 0 on: multi-input, at least 1 of video, in wire order

**Outputs:**

- 0: video

**Parms:** none.

## Concatenate Audio

`ffmpeg::aconcat::v1` · new nodes are named `aconcat1`, `aconcat2`, … · Tab finds it by `ca`, `aconcat`, `join audio`, `append audio`, `sequence`

Plays the audio streams wired into it one after another, in wire order (ffmpeg's `concat` with `a=1`).

**Inputs:**

- 0 on: multi-input, at least 1 of audio, in wire order

**Outputs:**

- 0: audio

**Parms:** none.

## Block Begin

`ffmpeg::block_begin::v1` · new nodes are named `block_begin1`, `block_begin2`, … · Tab finds it by `bb`, `block_begin`, `loop`, `repeat`, `for each`, `iterate`, `feedback`

Starts a block of nodes to repeat. Wire the stream into it, the nodes to repeat after it, and their result into the Block End its Block End parm names. The compile writes those nodes out once per iteration, each pass reading the one before; the Block Begin itself makes no filter.

**Inputs:**

- 0: Input, video or audio, required — The video or audio stream the first iteration reads.

**Outputs:**

- 0: Iteration, * — What each iteration reads: the input on the first pass, the previous pass's result after that. Its type is the input's.

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Block End | `block` | node | (empty) | Path to the Block End that closes this block, e.g. `../block_end1`. Must name a Block End in the same network. |

## Block End

`ffmpeg::block_end::v1` · new nodes are named `block_end1`, `block_end2`, … · Tab finds it by `be`, `block_end`, `loop end`, `repeat`, `iterations`

Ends a block started by a Block Begin and sets how many times the nodes between them run. Its output is the last iteration's result; with 0 iterations it passes the Block Begin's input through. Makes no filter of its own.

**Inputs:**

- 0: Result, video or audio, required — The result of one iteration: the last node of the repeated part.

**Outputs:**

- 0: Result, * — The last iteration's result. Its type is the input's.

**Parms:**

| Parm | Name | Kind | Default | What it does |
|---|---|---|---|---|
| Iterations | `iterations` | int | `1` | How many times the block runs, each pass on the previous one's result. 0 passes the input through; at most 1000. |
