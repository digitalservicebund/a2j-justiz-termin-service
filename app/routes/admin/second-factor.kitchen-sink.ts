import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";

import { admin } from "./admin.kitchen-sink";
import type * as codeRoute from "./second-factor";
import SecondFactor from "./second-factor";
import { codeMessages } from "./second-factor-fields";
import type * as setupRoute from "./second-factor-setup";
import SecondFactorSetup from "./second-factor-setup";
// The QR code of a made-up secret, like the one the setup page renders on the server.
import qrCode from "./second-factor.kitchen-sink-qr.svg";

// Figma has no pages for the second factor (ADR 19): they are laid out like the forms of the
// administration.
const noDesign = { kind: "needs-design" as const };

export const secondFactorEntry = kitchenSinkEntry<typeof codeRoute>({
  id: "zweiter-faktor",
  title: "Administration: Zweiter Faktor (Code eingeben)",
  path: "/admin/zwei-faktor",
  Component: SecondFactor,
  states: {
    leer: { title: "Leer", status: noDesign, loaderData: { user: admin } },
    falsch: {
      title: "Code falsch",
      status: noDesign,
      loaderData: { user: admin },
      actionData: { error: codeMessages.wrong },
    },
    gesperrt: {
      title: "Zu viele falsche Codes",
      status: noDesign,
      loaderData: { user: admin },
      actionData: { error: codeMessages.locked },
    },
  },
});

const setupPage = { user: admin, qrCode, secret: "KITC HENS INKF AKES ECRE TABC DEFG HIJK" };

export const secondFactorSetupEntry = kitchenSinkEntry<typeof setupRoute>({
  id: "zweiter-faktor-einrichten",
  title: "Administration: Zweiter Faktor einrichten",
  path: "/admin/zwei-faktor/einrichten",
  Component: SecondFactorSetup,
  states: {
    leer: { title: "Leer", status: noDesign, loaderData: setupPage },
    ungueltig: {
      title: "Kein gültiger Code",
      status: noDesign,
      loaderData: setupPage,
      actionData: { error: codeMessages.invalid },
    },
  },
});
