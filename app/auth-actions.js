"use server";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { authConfigured, signIn, signOut } from "../auth";
export async function login(previous, formData) {
  if (!authConfigured())
    return {
      message: "Run npm run admin:create on the server to set up admin access.",
    };
  try {
    await signIn("credentials", {
      username: formData.get("username"),
      password: formData.get("password"),
      redirectTo: "/admin",
    });
  } catch (error) {
    if (error instanceof AuthError)
      return {
        message:
          "Sign-in failed. Check your username and password. After repeated attempts, wait 15 minutes before trying again.",
      };
    throw error;
  }
}
export async function logout() {
  if (!authConfigured()) redirect("/");
  await signOut({ redirectTo: "/" });
}
