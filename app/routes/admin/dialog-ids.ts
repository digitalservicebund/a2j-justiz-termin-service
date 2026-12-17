// The ids of the delete dialogs of the administration. The address opens one with #id, which the
// kitchen sink uses to show it.
export const personDialogId = (userId: string) => `person-loeschen-${userId}`;
export const domainDialogId = (domain: string) => `domain-loeschen-${domain}`;
