# Portfolio website

This is a buildless static site. `index.html`, `style.css`, and `script.js` serve
one continuous page. Section links work without JavaScript. With JavaScript,
the header follows scrolling and navigation clears the fragment on arrival.

Experience, awards and projects are static HTML in `index.html`. After editing
`data/experience.json`, merge the visible entries into the corresponding lists
in `index.html` before publishing. The browser never fetches the JSON.
The resume is `Bora_Ayhan-Resume.pdf`; `/resume/` and `/resume/software/` open
that same document. `/portfolio/` opens `assets/portfolio.pdf`.

## Hero videos

`COVER_VIDEOS` in `script.js` accepts `[filename, speed, position, mobilePosition]`.
Both positions are optional. Each cycle shuffles clips without a position into
the remaining slots. Positions start at zero, and negative positions count
backward from the end:

```js
['intro.mov', 1.3, null, 0] // First on mobile, shuffled on desktop
['flight.mp4', 1]          // Shuffled on both
['outro.mov', 0.5, -1]     // Last on both
```

Use `null` to explicitly leave a clip unpinned. Positions must be unique integers
within the playlist length. Preloading preserves each cycle's selected order.

Original clips are local build inputs ignored by Git. To rebuild the videos,
put the six originals listed in `tools/optimize_media.py` directly in
`assets/cover_video/`. Playback uses H.264 MP4 files in
`assets/cover_video/optimized/`: desktop fits within 1280 × 720 and mobile uses
a centered 432 × 768 crop. Both use 24 fps, no audio, and fast-start metadata.
`MOBILE_COVER_VIDEOS` in `script.js` maps original filenames to optional
replacements in `assets/cover_video/mobile_cover_video/`. Mobile playback falls
back to the centered crop if a replacement fails. The media generator uses
`MOBILE_CROPS` in `tools/optimize_media.py` to produce fixed and panning crops.
Run `python tools/optimize_media.py --tracked-only` to rebuild just the three
portrait edits and mobile poster. Pan times use seconds in the original footage.
The opening shot pans horizontally from the pilot to the climbing drone.
The robot and LiDAR also track horizontally. The FRC
edit skips the first 2.25 seconds and ends on the hoop. The `DESKTOP_ONLY` set
in `script.js` excludes the flight controls, hallway and CAD shots from portrait playback.

The hero uses a solid background until the first clip starts. Only the first
visible clip loads at startup. The next is prepared near the end of playback.
A responsive poster is used for reduced motion, data saving, and when playback
cannot start.

After changing a source video, regenerate the variants with FFmpeg installed:

```sh
python tools/optimize_media.py
```

Small headshot, logo, favicon, and project-image variants are generated with
`python tools/optimize_images.py` (requires Pillow). Full-size originals remain
available for previews and regeneration. Erbaum Book is served locally from
`assets/fonts/`.

## Blueprint background

The grid spans Experience, Projects, and Awards. Each aircraft view appears
once. The Projects background uses the same architecture image as the TALON
entry. The Smith 1 rocket wireframe sits between the isometric and side
views of TALON in Experience.

In `style.css`, the labeled diagram sits to the right of the project column.
At 70rem and below, a detail of the diagram appears beside the Projects
heading. At 768px and below, the decorative diagram disappears and the
aircraft and rocket appear as large, faint drawings behind the entries.

## Local checks and preview

```sh
python3 tools/check_site.py
node --check script.js
node --test tools/test_video_order.cjs
python3 -m http.server 8000
```

Open `http://localhost:8000`. Check desktop and mobile layouts, section
links, project image previews, and the transition between sections.
