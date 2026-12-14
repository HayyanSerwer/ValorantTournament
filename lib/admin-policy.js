export const ADMIN_EMAIL = "hayyan.serwer@gmail.com";

export function isAdminEmail(email) {
  return typeof email === "string" && email.toLowerCase() === ADMIN_EMAIL;
}

export function isAdminSession(session) {
  return session?.user?.isAdmin === true && isAdminEmail(session.user.email);
}

export function isVerifiedGoogleProfile(account, profile) {
  return (
    account?.provider === "google" &&
    profile?.email_verified === true &&
    typeof profile.email === "string"
  );
}
