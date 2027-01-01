import { useEffect } from "react";
import { Link } from "react-router";
import { useLanguage } from "../context/LanguageContext";
import LanguageSwitcher from "./LanguageSwitcher";
import SidebarToggleButton from "./SidebarToggleButton";
import { SiteLogo } from "./SiteLogo";

type SiteHeaderProps = {
  isTopicsOpen?: boolean;
  onOpenTopics?: () => void;
  isSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  isTocOpen?: boolean;
  onToggleToc?: () => void;
};

function SiteHeader({
  isTopicsOpen = false,
  onOpenTopics,
  isSidebarOpen = true,
  onToggleSidebar,
  isTocOpen = true,
  onToggleToc,
}: SiteHeaderProps) {
  const { t } = useLanguage();

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const syncSystemTheme = () => {
      document.documentElement.classList.toggle("dark", mediaQuery.matches);
    };

    syncSystemTheme();
    mediaQuery.addEventListener("change", syncSystemTheme);

    return () => {
      mediaQuery.removeEventListener("change", syncSystemTheme);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200/80 bg-white/90 backdrop-blur dark:border-neutral-800 dark:bg-black/90">
      <div className="mx-auto flex h-14 w-full max-w-[1500px] items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          to="/"
          className="group flex min-w-0 items-center gap-2.5 text-xl font-semibold tracking-tight text-neutral-950 dark:text-neutral-100"
        >
          <SiteLogo size={32} />
          <span className="transition-opacity group-hover:opacity-90">
            {t("site.title")}
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <LanguageSwitcher />

          {onToggleSidebar || onToggleToc ? (
            <div className="hidden items-center gap-1 lg:flex">
              {onToggleSidebar ? (
                <SidebarToggleButton
                  side="left"
                  isOpen={isSidebarOpen}
                  controls="topic-sidebar"
                  onClick={onToggleSidebar}
                  className="size-8 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-neutral-100"
                  iconClassName="size-[18px]"
                />
              ) : null}
              {onToggleToc ? (
                <SidebarToggleButton
                  side="right"
                  isOpen={isTocOpen}
                  controls="page-table-of-contents"
                  onClick={onToggleToc}
                  className="hidden size-8 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-neutral-100 xl:grid"
                  iconClassName="size-[18px]"
                />
              ) : null}
            </div>
          ) : null}

          {onOpenTopics ? (
            <button
              type="button"
              aria-controls="mobile-topic-sidebar"
              aria-expanded={isTopicsOpen}
              onClick={onOpenTopics}
              className="grid size-10 shrink-0 place-items-center rounded-full text-neutral-800 transition hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-900 lg:hidden"
            >
              <span className="sr-only">
                {isTopicsOpen
                  ? t("header.close_topics")
                  : t("header.open_topics")}
              </span>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7">
                {isTopicsOpen ? (
                  <path
                    d="M6 6l12 12M18 6 6 18"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="2.1"
                  />
                ) : (
                  <path
                    d="M5 7h14M5 12h14M5 17h14"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="1.9"
                  />
                )}
              </svg>
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export default SiteHeader;
