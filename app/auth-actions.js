"use server";

import { redirect } from "next/navigation";
import { authConfigured, signIn, signOut } from "../auth";

export async function login() {
  if (!authConfigured()) redirect("/signin");
  await signIn("google", { redirectTo: "/admin" });
}

export async function logout() {
  if (!authConfigured()) redirect("/");
  await signOut({ redirectTo: "/" });
}
