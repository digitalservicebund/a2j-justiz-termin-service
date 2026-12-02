import type { AuthUser } from "~/core/domain/user";

// Sample values shared by the kitchen-sink entries. Obviously fake, like all test data.

export const judge: AuthUser = {
  id: "kitchen-sink-judge",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

export const guestEmail = "guest.c@example.com";

// The Figma file of the app's screens.
const FIGMA_FILE = "https://www.figma.com/design/OZbe9RGqWm4Z1nR2cl58Vj/A2J-%7C-JTS";

// A node of that file, from the node id that Figma shows in the URL ("2305-190340").
export const figma = (nodeId: string) => `${FIGMA_FILE}?node-id=${nodeId}`;
