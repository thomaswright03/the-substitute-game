// The one thing the game asks of a server: roughly where the request came from, for one scene
// (the mentalist's act: src/whereabouts.js). The host (Vercel) works that out from the address
// and puts it on the request; this hands back the country and the region within it (a state of
// the United States) and nothing else. Not the city, not the address. Nothing is stored, and
// nothing is logged.
//
// It is deployed with the site: scripts/build-site.mjs copies this folder beside the game's
// files, and Vercel serves a file in a folder called `api` as a function.
/* global Response */
export default {
  /** @param {Request} request */
  fetch(request) {
    const country = request.headers.get('x-vercel-ip-country');
    const region = request.headers.get('x-vercel-ip-country-region');
    return Response.json(
      { country: country && /^[A-Z]{2}$/.test(country) ? country : null, region: region && /^[A-Za-z0-9]{1,3}$/.test(region) ? region : null },
      { headers: { 'cache-control': 'no-store', 'access-control-allow-origin': '*' } },
    );
  },
};
