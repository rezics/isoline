import { createRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "./style.css";
import "./atlas.css";
import "./responsive.css";
import "./share.css";
import { load } from "./data";
import { applyLanguage, preferred, translate } from "./i18n";
import { App } from "./App";
const params = new URLSearchParams(location.search);
const root = createRoot(document.getElementById("root")!);
const text = await translate(preferred()).catch(() => translate("en"));
applyLanguage(text);
root.render(
	<div className="notice" role="status">
		{text.t.loading}
	</div>,
);
load(params.get("release"))
	.then((data) => root.render(<App data={data} text={text} />))
	.catch((error) => {
		console.error(error);
		root.render(
			<div className="notice" role="alert">
				<h1>{text.t.unavailable}</h1>
				<a href="/">{text.t.latest}</a>
			</div>,
		);
	});
