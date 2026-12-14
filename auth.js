import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isAdminEmail, isVerifiedGoogleProfile } from "./lib/admin-policy";

export function authConfigured() {
  return Boolean(
    process.env.AUTH_SECRET &&
    process.env.AUTH_GOOGLE_ID &&
    process.env.AUTH_GOOGLE_SECRET,
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    signIn({ account, profile }) {
      return isVerifiedGoogleProfile(account, profile);
    },
    jwt({ token, account, profile }) {
      if (account) {
        token.verifiedGoogle = isVerifiedGoogleProfile(account, profile);
        token.email = token.verifiedGoogle
          ? profile.email.toLowerCase()
          : undefined;
      }
      return token;
    },
    session({ session, token }) {
      session.user.isAdmin =
        token.verifiedGoogle === true && isAdminEmail(token.email);
      return session;
    },
  },
});

export async function getSession() {
  return authConfigured() ? auth() : null;
}
