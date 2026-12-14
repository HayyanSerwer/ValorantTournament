import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authenticateAdmin, activeAdmin } from "./lib/admin-accounts.mjs";
export function authConfigured() {
  return Boolean(process.env.AUTH_SECRET);
}
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        username: { label: "Username" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        return authenticateAdmin(credentials.username, credentials.password);
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.adminId = user.id;
        token.adminVersion = user.version;
      }
      return token;
    },
    async session({ session, token }) {
      const account =
        token.adminId && token.adminVersion
          ? await activeAdmin(token.adminId, token.adminVersion)
          : null;
      session.user = account
        ? { id: account.id, name: account.username, isAdmin: true }
        : { isAdmin: false };
      return session;
    },
  },
});
export async function getSession() {
  return authConfigured() ? auth() : null;
}
