import { SitzungstagPage } from "~/routes/settings/sitzungstag-page";
import { sitzungstagAction, sitzungstagLoader } from "~/routes/settings/sitzungstag-page.server";

// A Sitzungstag from the setup (Einrichtung). NEW_ITEM stands for a new one.
type Args = { request: Request; params: { sitzungstagId?: string } };

export const loader = (args: Args) => sitzungstagLoader(args, "setup");
export const action = (args: Args) => sitzungstagAction(args, "setup");

export default SitzungstagPage;
