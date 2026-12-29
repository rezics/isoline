import { create, defineResources } from "native-i18n";
import languages from "../data/translation/languages.json";
import english from "./messages/en.json";

export type Messages = typeof english;
export type Dictionary = Record<string, string>;
const bundles = import.meta.glob<Messages>("./messages/*.json", { import: "default" });
const core = new Set(["en", "zh-Hans", "zh-Hant", "ja", "ko", "de", "fr", "es", "ar"]);
export const options = languages
	.filter((l) => bundles["./messages/" + l.locale + ".json"])
	.sort(
		(a, b) =>
			Number(!core.has(a.locale)) - Number(!core.has(b.locale)) ||
			a.native.localeCompare(b.native, "en"),
	);
export const localName = (name: string) =>
	options.find((l) => l.locale === name)?.native ?? "English";
export const machine = (locale: string) => !core.has(locale);
const loaders = Object.fromEntries(
	options.map((info) => [
		info.locale,
		{
			ui: async () => {
				const messages = await bundles["./messages/" + info.locale + ".json"]!();
				return { strings: { ...english, ...messages } };
			},
		},
	]),
);
const resources = defineResources({
	fallbackLocale: "en",
	loaders: { ...loaders, en: { ui: () => ({ strings: english }) } },
});
const i18n = create(resources, { timeZone: "UTC" });
export function preferred() {
	const lang =
		new URLSearchParams(location.search).get("lang") ?? location.pathname.split("/")[1] ?? "en";
	return options.some((v) => v.locale === lang) ? lang : "en";
}
export type Text = {
	t: Messages;
	locale: string;
	label: (s: string) => string;
	number: (v: number) => string;
	pct: (v: number, precision?: 1 | 2) => string;
};
export async function translate(locale: string): Promise<Text> {
	const [messages, extra] = await Promise.all([
		i18n.getTranslation("ui", [locale]),
		locale === "en"
			? {}
			: fetch("/languages/" + locale + ".json")
					.then((r) => (r.ok ? r.json() : {}))
					.catch(() => ({})),
	]);
	const t = messages.t.strings as Messages;
	const labels: Dictionary = {
		"Human comparisons": locale === "en" ? "AI vs humans" : t.human,
		...extra,
		"Custom map": t.custom,
		"Evidence index": t.index,
		"Original score": t.raw,
	};
	const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
	const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
	const precise = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 });
	return {
		t,
		locale,
		number: (n) => number.format(n),
		pct: (n, precision = 1) => (precision === 2 ? precise : percent).format(n),
		label: (s) => (Object.hasOwn(labels, s) ? labels[s]! : s),
	};
}
export function applyLanguage(text: Text) {
	const lang = options.find((l) => l.locale === text.locale);
	document.documentElement.lang = text.locale;
	document.documentElement.dir = lang?.dir === "rtl" ? "rtl" : "ltr";
	document.title = "ISOLINE · " + text.t.tagline;
	document.querySelector("meta[name=description]")?.setAttribute("content", text.t.tagline);
}
