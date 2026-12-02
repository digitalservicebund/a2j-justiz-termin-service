import { type ReactNode, useContext, useMemo } from "react";
import { UNSAFE_DataRouterDataContext as DataRouterDataContext, useMatches } from "react-router";

// Lets a page component read fixture data with useLoaderData() and useActionData(), as if its own
// loader and action had answered. Both hooks read the data of the route they render in from this
// context, which is the kitchen-sink route here. The data of all other routes, such as the root
// loader's, stays as it is.
//
// React Router exports this context as UNSAFE_: it is not a public API and may change in an update.
// If the kitchen sink breaks after an upgrade, look here first.
export function FixtureData({
  loaderData,
  actionData,
  children,
}: Readonly<{ loaderData: unknown; actionData?: unknown; children: ReactNode }>) {
  const data = useContext(DataRouterDataContext);
  const routeId = useMatches().at(-1)?.id;
  const value = useMemo(
    () =>
      data && routeId
        ? {
            ...data,
            loaderData: { ...data.loaderData, [routeId]: loaderData },
            actionData: actionData === undefined ? null : { [routeId]: actionData },
          }
        : null,
    [data, routeId, loaderData, actionData],
  );
  if (!value) throw new Error("FixtureData must render inside a data router route");
  return <DataRouterDataContext.Provider value={value}>{children}</DataRouterDataContext.Provider>;
}
