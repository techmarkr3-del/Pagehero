# Page Hero explainer video

`page-hero-explainer.mp4`: 45.5 s, 1920×1080, 30 fps, with voiceover, music and sound effects.

| File | What it is |
| --- | --- |
| `scene.html` | The animation. Every frame is a function of time, set by `seek(t)`. Open `scene.html?play=1` for a silent preview |
| `music.py` | Generates the music and UI sounds from scratch, so there is nothing to license |
| `render.cjs` | Renders the frames, or single stills |
| `assets/pages` | Logos made for the three sample Pages |
| `build.sh` | Renders, mixes and encodes the video |
| `capture/capture.cjs` | Takes the product screenshots in `assets/ui` from the local app |

Rebuild with `./video/build.sh`. It needs ffmpeg, Python with numpy, and Playwright with Chromium.

The screens are the real app running locally on the demo workspace, with extra sample chats added to that local database. All names and numbers are sample data. Customers use the animal avatars as profile pictures. The avatars come from `web/src/assets/avatars`. Font: Manrope (SIL Open Font License 1.1).
