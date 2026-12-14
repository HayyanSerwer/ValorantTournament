export function isAdminSession(session) {
  return session?.user?.isAdmin === true && typeof session.user.id === "string";
}
