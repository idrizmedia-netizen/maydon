import { cookies } from "next/headers";
import { SESSION_COOKIE, adminGoogleEmail, verifySession } from "@/lib/auth";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { getPublicUser } from "@/lib/users";

export async function GET() {
  const jar = await cookies();
  const isAdmin = await verifySession(jar.get(SESSION_COOKIE)?.value);
  const userId = await verifyUserSession(jar.get(USER_SESSION_COOKIE)?.value);
  const user = userId ? await getPublicUser(userId) : null;
  const showAdmin = isAdmin || (user?.email ?? "").trim().toLowerCase() === adminGoogleEmail();
  return Response.json(
    { showAdmin, user: user ? { nickname: user.nickname, avatar: user.avatar ?? null } : null },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
