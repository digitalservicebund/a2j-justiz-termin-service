import { toAnsweredSlot, type ResponseOverview } from "../../core/domain/availability.ts";

// Sample values for the kitchen-sink previews of the judge's mails. Obviously fake, like all test
// data.

export const previewLinks = {
  terminUrl: "https://example.com/verhandlungstermin-finder/overview/kitchen-sink",
  newTerminUrl: "https://example.com/verhandlungstermin-finder/overview/new",
  organizerEmail: "termine@example.com",
};

export const previewCourt = "Court X";

// 10:00 to 12:00 and 14:00 to 16:00 Berlin time.
const first = { start: new Date("2099-11-30T09:00:00Z"), end: new Date("2099-11-30T11:00:00Z") };
const second = { start: new Date("2099-12-01T13:00:00Z"), end: new Date("2099-12-01T15:00:00Z") };

// Person A could attend both windows. Person B answered last: available in the first window too
// (bothAvailable), or in neither, which leaves no window.
export function previewOverview(bothAvailable: boolean): ResponseOverview {
  return {
    appointmentId: "kitchen-sink",
    aktenzeichen: "574 C 65412/26",
    courtCode: null,
    judgeEmail: "judge.a@example.com",
    calendarSequence: 3,
    slots: [
      toAnsweredSlot({ id: "s1", ...first }, [
        { participantId: "p1", name: "Person A", available: true, windows: [first] },
        {
          participantId: "p2",
          name: "Person B",
          available: bothAvailable,
          windows: bothAvailable ? [first] : [],
        },
      ]),
      toAnsweredSlot({ id: "s2", ...second }, [
        { participantId: "p1", name: "Person A", available: true, windows: [second] },
        { participantId: "p2", name: "Person B", available: false, windows: [] },
      ]),
    ],
  };
}
