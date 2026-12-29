// Matching static files bypass the Worker except under /data/.
const immutable = /^\/(data\/(?:parts|releases)\/[0-9a-f]{64}\.json)$/;
const appPage = /^(?:\/(?:lang|[a-z]{2,3}(?:-[a-z]{2,8})*))?(?:\/(?:explore|sources|methodology|about))?\/?$/i;

function missing() {
	return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export default {
	async fetch(request, env, ctx) {
		const { pathname } = new URL(request.url);
		const head = request.method === "HEAD";
		if (!head && request.method !== "GET") {
			return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
		}
		if (pathname === "/data/latest.json") {
			const asset = await env.ASSETS.fetch(request);
			if (asset.status === 404) return missing();
			const response = new Response(asset.body, asset);
			response.headers.set("Cache-Control", "no-store");
			return response;
		}
		const match = immutable.exec(pathname);
		if (match) {
			const key = match[1];
			// Only immutable, content-addressed data may be shared between deployments.
   const cacheKey = new Request(new URL(pathname,request.url));
   if(!head){
    const cached=await caches.default.match(cacheKey);
    if(cached)return cached;
   }
   const object = head ? await env.RELEASES.head(key) : await env.RELEASES.get(key);
			if (!object) return missing();
			const response = new Response(head ? null : object.body, {
				headers: {
					"Content-Type": "application/json; charset=utf-8",
					"Content-Length": String(object.size),
					"Cache-Control": "public, max-age=31536000, immutable",
					"X-Content-Type-Options": "nosniff",
					ETag: object.httpEtag,
    },
   });
   if(!head)ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
   return response;
		}
		if (pathname === "/data" || pathname.startsWith("/data/")) return missing();
		if (appPage.test(pathname)) {
			return env.ASSETS.fetch(new Request(new URL("/", request.url), request));
		}
		return env.ASSETS.fetch(request);
	},
};
