import { useEffect, useLayoutEffect, useState, type MouseEvent } from "react";
import type { Text } from "./i18n";

const paths = {
	atlas: "",
	explore: "explore",
	sources: "sources",
	method: "methodology",
	about: "about",
};
type Page = keyof typeof paths;

function readRoute() {
	const slug = location.pathname.split("/").filter(Boolean).at(-1);
	const page = (Object.keys(paths) as Page[]).find((key) => paths[key] === slug) ?? "atlas";
	return { page, source: page === "sources" ? location.hash.slice(1) : "" };
}

export function useRoute(text: Text) {
	const [route, setRoute] = useState(() => ({ ...readRoute(), visit: 0 }));
	useEffect(() => {
		// Back and Forward restore the saved view through the same parser as a fresh visit.
		const restore = () => setRoute((prev) => ({ ...readRoute(), visit: prev.visit + 1 }));
		window.addEventListener("popstate", restore);
		return () => window.removeEventListener("popstate", restore);
	}, []);
	useLayoutEffect(() => {
		document.title = "ISOLINE · " + (route.page === "atlas" ? text.t.tagline : text.t[route.page]);
		window.scrollTo(0, history.state?.scrollY ?? 0);
		document.querySelector("main")?.focus({ preventScroll: true });
	}, [route, text]);

	function push(path: string) {
		history.pushState(null, "", path);
		setRoute({ ...readRoute(), visit: route.visit });
	}
	return { ...route, push };
}
export type Route = ReturnType<typeof useRoute>;

// Carry the current view between pages. Only explicit version links pin a release.
export function useNavigation(
	route: Route,
	locale: string,
	view: URL,
	firstMap: string,
	lastDay: string,
) {
	const query = new URLSearchParams(view.search);
	const current = new URLSearchParams(location.search);
	const searchState = useState(() => current.get("q") ?? "");
	if (!current.has("release")) query.delete("release");
	query.delete("lang");
	if (query.get("map") === firstMap) query.delete("map");
	if (query.get("mode") === "terrain" && !["human", "professions"].includes(query.get("map") ?? ""))
		query.delete("mode");
	if (query.get("step") === "month") query.delete("step");
	if (query.get("date") === lastDay) query.delete("date");
	if (!query.has("date") && query.get("basis") === "snapshot") query.delete("basis");

	function href(page: Page, source = "", lang = locale) {
		const prefix = lang === "en" ? "/" : "/" + lang + "/";
		const params = new URLSearchParams(query);
		if (page === "explore" && searchState[0]) params.set("q", searchState[0]);
		return prefix + paths[page] + (params.size ? "?" + params : "") + (source ? "#" + source : "");
	}
	const here = href(route.page, route.source);
	useEffect(() => {
		if (route.page === "explore") history.replaceState(history.state, "", here);
	}, [route.page, here]);

	function navigate(path: string) {
		history.replaceState({ scrollY: window.scrollY }, "", here);
		if (new URL(path, location.origin).href === location.href) {
			window.scrollTo(0, 0);
			return;
		}
		route.push(path);
	}
	function link(page: Page, source = "") {
		const path = href(page, source);
		return {
			href: path,
			onClick: (event: MouseEvent<HTMLAnchorElement>) => {
				if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
					return;
				event.preventDefault();
				navigate(path);
			},
		};
	}
	return { link, href, navigate, searchState };
}

export type Navigation = ReturnType<typeof useNavigation>;
