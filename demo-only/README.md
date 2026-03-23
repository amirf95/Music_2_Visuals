# Demo-Only Shader App

Standalone extraction of the shader demo with live sound-reactive features.

## What it includes

- Fullscreen shader canvas powered by `ShaderDemo`
- Live microphone input (Web Audio API)
- Audio file input (`audio/*`)
- 12-feature audio extraction mapped to the shader uniforms
- Feature enable/disable panel
- Background image upload + reactivity control
- Visual mode switch (Grid, Bars, Loops, Waves)

## Run

Serve the repo root with any static server, then open:

- `http://localhost:8000/demo-only/index.html`

Example commands:

```bash
python -m http.server 8000
```

or

```bash
npx serve .
```

## Notes

- Microphone mode requires browser permission and HTTPS (or localhost).
- This app does not use the Python backend or websocket flow.
- `index.html` loads the local `demo-only/shader_demo.js` copy.
