// The names and texts of the forms where an administrator picks a court. Kept apart from the code
// list, so pages can use them without loading it into the browser.

export const COURT_FIELD = "courtCode";

export const courtMessages = {
  required: "Wählen Sie ein Gericht aus.",
  invalid: "Wählen Sie ein Gericht aus der Liste aus.",
  // For a user who has to have a court and has none yet. Only administrators assign courts.
  none: "Ihnen ist noch kein Gericht zugeordnet. Bitte wenden Sie sich an die Administration.",
};
