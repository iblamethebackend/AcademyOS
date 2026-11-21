export const signupsPaused = process.env.NEXT_PUBLIC_SIGNUPS_PAUSED === undefined
  ? process.env.NODE_ENV === "production"
  : process.env.NEXT_PUBLIC_SIGNUPS_PAUSED === "true";

export const signupPauseMessage = "Signups are temporarily paused.";
