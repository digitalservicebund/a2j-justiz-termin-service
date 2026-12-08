import { SitzungstagPage } from "./sitzungstag-page";
import { sitzungstagAction, sitzungstagLoader } from "./sitzungstag-page.server";

// A Sitzungstag from the settings. NEW_ITEM stands for a new one.
type Args = { request: Request; params: { sitzungstagId?: string } };

export const loader = (args: Args) => sitzungstagLoader(args, "settings");
export const action = (args: Args) => sitzungstagAction(args, "settings");

export default SitzungstagPage;
