import Link from "next/link";
import InstallButton from "./InstallButton";
import LogoMark from "./LogoMark";
import Nav from "./Nav";
import ScriptToggle from "./ScriptToggle";
import ThemeToggle from "./ThemeToggle";
import UserMenu from "./UserMenu";
import { siteConfig } from "@/lib/config";

export default function Header() {
  return (
    <header className="sticky top-0 z-40 bg-surface/90 shadow-sm backdrop-blur-md supports-[backdrop-filter]:bg-surface/80">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label={`${siteConfig.name}: bosh sahifa`}>
          <LogoMark size={32} />
          <span data-no-translit className="w-min font-display text-base font-bold uppercase leading-none tracking-wider sm:w-auto sm:text-2xl">{siteConfig.name}</span>
        </Link>

        <div className="flex items-center gap-1">
          <UserMenu part="admin" />
          <InstallButton />
          <Link
            href="/qidiruv"
            aria-label="Qidiruv"
            title="Qidiruv"
            className="flex h-10 w-10 items-center justify-center rounded hover:bg-line"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
          </Link>
          <ScriptToggle />
          <ThemeToggle />
          <UserMenu part="user" />
        </div>
      </div>
      <Nav />
      <div className="h-px w-full bg-line" />
    </header>
  );
}
