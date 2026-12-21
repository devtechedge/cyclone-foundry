# Security

Cyclone Foundry is a static, client-side web experience. This file states the honest threat model; it does not claim protections that do not exist.

## Surface

- The app is a single-page static bundle (Vite + Three.js). There is no backend, no database, no auth, no payment flow, and no server-side logic.
- All assets (geometry, textures, shaders, audio) are bundled or generated locally at runtime. The page makes no external network requests.
- User input is limited to pointer/keyboard control values. Data is rendered through React's escaping and never serialized into HTML.

## Mitigations in place

- Content Security Policy: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'` (see `vercel.json`).
- `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (camera/microphone/geolocation disabled), HSTS, and nosniff on hashed assets.
- No secrets exist in this repository; there are no API keys to leak.

## Residual risks

- The WebGL renderer executes shader code. Shaders are authored in-repo and do not process external strings; still, GPU driver bugs are outside our control.
- The app stores a single theme preference in `localStorage`. No other persistent state is stored.
- Dependency supply chain is a general npm ecosystem risk. Dependencies are few and pinned through a lockfile; Dependabot keeps them watched.

## Reporting

For a suspected vulnerability, open a private advisory via GitHub or email devtechedge@gmail.com. Include a minimal reproduction and affected versions.
