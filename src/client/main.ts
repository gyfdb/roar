import { initCounts } from "./counts";
import { initPage } from "./page";
import { initSearch } from "./search";
import { initSettings } from "./settings";

initSettings();
initCounts();
initPage();
initSearch();

if (location.pathname.startsWith("/debug/search")) {
	void import("./debug").then(({ initDebug }) => initDebug());
}
