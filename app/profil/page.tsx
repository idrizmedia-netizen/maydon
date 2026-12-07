import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { adminGoogleEmail } from "@/lib/auth";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { getUserById } from "@/lib/users";
import { getUserComments } from "@/lib/comments";
import { getStoredMeta } from "@/lib/articles";
import ProfileForm from "@/components/ProfileForm";
import PasswordForm from "@/components/PasswordForm";
import MyComments from "@/components/MyComments";
import { userLogoutAction } from "./actions";
import { toggleFavoriteTeamAction } from "@/app/jamoa/actions";
import { teamHref } from "@/lib/team-data";
import { MAX_FAV_TEAMS } from "@/lib/users";
import TeamCrest from "@/components/TeamCrest";

export const metadata: Metadata = { title: "Profil" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const userId = await verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value);
  if (!userId) redirect("/kirish");
  const user = await getUserById(userId);
  if (!user) redirect("/kirish");
  const rawComments = await getUserComments(userId);
  const myComments = await Promise.all(
    rawComments.map(async (c) => {
      const article = await getStoredMeta(c.slug).catch(() => null);
      return { ...c, title: article?.title ?? "O'chirilgan maqola" };
    })
  );

  const isAdminEmail = user.email.trim().toLowerCase() === adminGoogleEmail();

  return (
    <div className="mx-auto mt-4 max-w-lg space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight">Mening profilim</h1>
        <form action={userLogoutAction}>
          <button type="submit" className="text-sm font-semibold text-[#C93B3B] underline underline-offset-4">
            Chiqish
          </button>
        </form>
      </div>

      {isAdminEmail && (
        <section className="rounded border border-line bg-surface p-5">
          <h2 className="mb-2 font-bold">Admin panel</h2>
          <p className="mb-4 text-sm text-muted">Maqolalar va o'yinlarni boshqarish. Kirish Google orqali tasdiqlanadi.</p>
          <Link
            href="/admin"
            className="inline-block rounded bg-[#0F172A] px-4 py-2 text-sm font-bold text-white hover:opacity-90"
          >
            Admin panelga o'tish
          </Link>
        </section>
      )}

      <section className="rounded border border-line bg-surface p-5">
        <h2 className="mb-4 font-bold">Profil ma'lumotlari</h2>
        <p className="mb-4 text-sm text-muted">Email: {user.email}</p>
        <ProfileForm nickname={user.nickname} avatar={user.avatar} />
      </section>

      <section className="rounded border border-line bg-surface p-5">
        <h2 className="mb-1 font-bold">Sevimli jamoalar</h2>
        <p className="mb-4 text-sm text-muted">
          Ko'pi bilan {MAX_FAV_TEAMS} ta. Jamoa sahifasidagi «☆ Sevimli qilish» tugmasi bilan qo'shiladi; ularning o'yinlari bosh sahifada birinchi chiqadi.
        </p>
        {(user.favTeams ?? []).length === 0 ? (
          <p className="text-sm text-muted">
            Hozircha yo'q. <Link href="/oyinlar/ligalar" className="font-semibold text-accent underline underline-offset-4">Ligalarni ko'ring</Link> va jamoani tanlang.
          </p>
        ) : (
          <ul className="space-y-2">
            {(user.favTeams ?? []).map((t) => (
              <li key={t.id} className="flex items-center gap-3">
                <TeamCrest src={t.crest} name={t.name} size="md" />
                <Link href={teamHref(t.crest, t.name) ?? `/jamoa/${t.id}`} className="flex-1 truncate font-semibold hover:underline">
                  {t.name}
                </Link>
                <form action={toggleFavoriteTeamAction.bind(null, t.id)}>
                  <button type="submit" className="text-sm font-semibold text-[#C93B3B] underline underline-offset-4">
                    Olib tashlash
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded border border-line bg-surface p-5">
        <h2 className="mb-4 font-bold">Parolni almashtirish</h2>
        <PasswordForm />
      </section>

      <section className="rounded border border-line bg-surface p-5">
        <h2 className="mb-4 font-bold">Mening fikrlarim</h2>
        <MyComments comments={myComments} />
      </section>
    </div>
  );
}
