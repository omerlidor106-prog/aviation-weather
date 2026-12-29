# Connecting the live tracking source

The tracking networks do not let a web page read them directly, so the site needs a small relay:
`relay/api/aircraft.js`. It is written for Vercel (a `GET(request)` function in `api/`); reports from other
projects say the networks refuse Cloudflare, so do not host it there. **Not yet deployed.**
The code was run on 29 Dec 2026 against the real networks from a cloud machine: adsb.fi answered by
registration and by transponder address with positions 1-2 seconds old; adsb.lol answered an area request, then
429 (too many requests). Whether they accept Vercel's addresses is still to be checked.

1. Omer opens a free personal account at Vercel (the plan and both networks are for non-commercial use).
2. New project from this repository, root directory `relay`, no build step, no secrets needed.
3. Open `<address>/api/aircraft?reg=4X-ABC`: "site not allowed" means the relay is up (it answers only the site).
4. Put `https://<address>/api/aircraft` in `TRACK.relay` in `js/config.js`, bump `CACHE` in `sw.js`, save.
5. Track an aircraft that is flying now, and compare with https://globe.adsb.fi.

Limits: adsb.fi allows one request a second; adsb.lol is asked only when adsb.fi has nothing, at most every
three minutes. A paid source (such as the Flightradar24 API) would go in the same file, with its key
kept in the server's settings and never in this repository.

## Satellite, for a "now" view (checked, not wired in)
`https://view.eumetsat.int/geoserver/wms` can be read by a browser (CORS open, fees none): `mtg_fd:li_afa` (lightning),
`mtg_fd:rgb_geocolour` (cloud picture), `msg_fes:cth` (cloud top height). Not checked: how old the newest image is.
