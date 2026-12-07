"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { getUserById, MAX_FAV_TEAMS, setFavoriteTeams } from "@/lib/users";
import { getTeam } from "@/lib/team-data";
import { allow } from "@/lib/rate-limit";

// Jamoani sevimlilarga qo'shadi yoki olib tashlaydi. Nom va logotip foydalanuvchidan emas, bazadan olinadi.
export async function toggleFavoriteTeamAction(teamId: number, _formData: FormData) {
  const userId = await verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value);
  if (!userId) redirect("/kirish");
  if (!Number.isInteger(teamId) || teamId <= 0) return;
  if (!(await allow("fav", userId, 30, 600))) return;

  const user = await getUserById(userId);
  if (!user) redirect("/kirish");
  const current = user.favTeams ?? [];

  if (current.some((t) => t.id === teamId)) {
    await setFavoriteTeams(userId, current.filter((t) => t.id !== teamId));
  } else {
    if (current.length >= MAX_FAV_TEAMS) return;
    const team = await getTeam(teamId);
    if (!team) return;
    await setFavoriteTeams(userId, [...current, { id: team.id, name: team.name, crest: team.crest }]);
  }
  revalidatePath("/", "layout");
}
