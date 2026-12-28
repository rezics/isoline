import { createRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "./style.css";
import { load } from "./data";
import { App } from "./App";

const params = new URLSearchParams(location.search);
const root = createRoot(document.getElementById("root")!);
root.render(<div className="notice">正在加载能力地图…</div>);
load(params.get("release"))
	.then((data) => root.render(<App data={data} />))
	.catch((error) => {
		console.error(error);
		root.render(
			<div className="notice">
				<h1>此版本暂时不可用</h1>
				<p>
					请检查数据文件，或<a href="/">打开当前版本</a>。
				</p>
			</div>,
		);
	});
