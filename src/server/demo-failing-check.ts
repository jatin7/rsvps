// Deliberately breaks the clock lint rule, to show a failing check blocks
// merging (RSVP-14). This pull request is closed without merging.
export const today = () => new Date();
