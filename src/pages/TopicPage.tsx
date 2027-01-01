import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import SiteHeader from "../components/SiteHeader";
import TopicSidebar, { MobileTopicSidebar } from "../components/TopicSidebar";
import { useLanguage } from "../context/LanguageContext";
import {
  getAllPageMetas,
  getPageBySlug,
  getPageTitle,
} from "../data/contentLoader";
import type { HandbookPageContent } from "../data/types";
import {
  useLeftSidebarState,
  useRightSidebarState,
} from "../hooks/useSidebarState";
import {
  getMarkdownHeadings,
  renderMarkdown,
  type MarkdownHeading,
} from "../utils/markdown";

type LoadedTopicState = {
  slug: string | null;
  language: string | null;
  page: HandbookPageContent | null;
};

const allPages = getAllPageMetas();

function useActiveHeadingId(navigationHeadings: MarkdownHeading[]) {
  const [activeHeadingId, setActiveHeadingId] = useState(
    navigationHeadings[0]?.id ?? "",
  );

  useEffect(() => {
    const headingElements = navigationHeadings
      .map((heading) => document.getElementById(heading.id))
      .filter((element): element is HTMLElement => Boolean(element));

    if (headingElements.length === 0) {
      return;
    }

    const updateActiveHeading = () => {
      const currentHeading =
        [...headingElements]
          .reverse()
          .find((element) => element.getBoundingClientRect().top <= 120) ??
        headingElements[0];

      setActiveHeadingId(currentHeading.id);
    };

    const animationFrame = window.requestAnimationFrame(updateActiveHeading);
    window.addEventListener("scroll", updateActiveHeading, { passive: true });
    window.addEventListener("resize", updateActiveHeading);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("scroll", updateActiveHeading);
      window.removeEventListener("resize", updateActiveHeading);
    };
  }, [navigationHeadings]);

  return activeHeadingId;
}

function MobilePageNavigation({
  navigationHeadings,
  activeHeadingId,
  pageTitle,
}: {
  navigationHeadings: MarkdownHeading[];
  activeHeadingId: string;
  pageTitle: string;
}) {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);

  if (navigationHeadings.length === 0) {
    return null;
  }

  return (
    <div className="sticky top-14 z-20 border-b border-neutral-200 bg-white/95 backdrop-blur dark:border-neutral-800 dark:bg-black/95 lg:hidden">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="mobile-page-navigation"
        onClick={() => setIsOpen((current) => !current)}
        className="flex h-16 w-full items-center gap-4 px-5 text-left text-neutral-950 dark:text-neutral-100"
      >
        <span className="min-w-0 flex-1 truncate text-[22px] font-semibold">
          {pageTitle}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={`size-6 shrink-0 text-neutral-800 transition dark:text-neutral-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        >
          <path
            d="m6 9 6 6 6-6"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
        </svg>
      </button>

      {isOpen ? (
        <nav
          id="mobile-page-navigation"
          aria-label={t("topic.on_this_page")}
          className="absolute inset-x-0 top-full max-h-[calc(100dvh-7.5rem)] overflow-y-auto border-b border-t border-neutral-200 bg-white px-5 py-4 shadow-lg dark:border-neutral-800 dark:bg-black"
        >
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            {t("topic.on_this_page")}
          </p>
          <ul className="mobile-page-navigation-list space-y-1">
            {navigationHeadings.map((heading) => (
              <li key={heading.id}>
                <a
                  href={`#${heading.id}`}
                  onClick={() => setIsOpen(false)}
                  className={`block rounded-xl px-4 py-2.5 text-[17px] leading-6 transition hover:text-neutral-950 dark:hover:text-neutral-100 ${
                    activeHeadingId === heading.id
                      ? "bg-neutral-100 font-semibold text-neutral-950 dark:bg-neutral-900 dark:text-neutral-100"
                      : "font-normal text-neutral-600 dark:text-neutral-400"
                  } ${heading.level === 3 ? "pl-8" : ""}`}
                >
                  {heading.text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}

function PageTableOfContents({
  navigationHeadings,
  activeHeadingId,
  isOpen,
}: {
  navigationHeadings: MarkdownHeading[];
  activeHeadingId: string;
  isOpen: boolean;
}) {
  const { t } = useLanguage();

  if (navigationHeadings.length === 0) {
    return null;
  }

  return (
    <aside
      id="page-table-of-contents"
      aria-hidden={!isOpen}
      inert={!isOpen}
      className={`sticky top-28 hidden self-start overflow-hidden motion-safe:transition-[opacity,visibility] motion-safe:duration-300 xl:block ${
        isOpen
          ? "visible opacity-100"
          : "pointer-events-none invisible opacity-0"
      }`}
    >
      <div className="max-h-[calc(100vh-7rem)] w-56 overflow-y-auto overscroll-contain border-l border-neutral-200 pb-4 pl-4 pr-2 dark:border-neutral-800">
        <p className="text-xs font-semibold text-neutral-950 dark:text-neutral-100">
          {t("topic.on_this_page")}
        </p>
        <nav aria-label={t("topic.on_this_page")} className="mt-3">
          <ul className="space-y-2">
            {navigationHeadings.map((heading) => (
              <li
                key={heading.id}
                className={
                  heading.level === 1
                    ? "border-t border-neutral-200 pt-2 dark:border-neutral-800"
                    : ""
                }
              >
                <a
                  href={`#${heading.id}`}
                  className={`block text-sm leading-5 transition hover:text-neutral-950 dark:hover:text-neutral-100 ${
                    activeHeadingId === heading.id
                      ? "font-semibold text-neutral-950 dark:text-neutral-100"
                      : "font-normal text-neutral-500 dark:text-neutral-500"
                  } ${heading.level === 3 ? "pl-3" : ""}`}
                >
                  {heading.text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </aside>
  );
}

function formatLastEdited(dateString: string, language: string): string {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return dateString;
  }
  return new Intl.DateTimeFormat(language === "jp" ? "ja-JP" : "en-US", {
    year: "numeric",
    month: language === "jp" ? "long" : "short",
    day: "numeric",
  }).format(date);
}

function TopicPage() {
  const { slug } = useParams();
  const { language, t } = useLanguage();
  const currentPageMeta = allPages.find((pageMeta) => pageMeta.slug === slug);
  const [isMobileTopicSidebarOpen, setIsMobileTopicSidebarOpen] =
    useState(false);
  const [isLeftSidebarOpen, toggleLeftSidebar] = useLeftSidebarState();
  const [isRightSidebarOpen, toggleRightSidebar] = useRightSidebarState();
  const [loadedTopic, setLoadedTopic] = useState<LoadedTopicState>({
    slug: null,
    language: null,
    page: null,
  });
  const isLoading =
    Boolean(slug) &&
    (loadedTopic.slug !== slug || loadedTopic.language !== language);
  const page =
    loadedTopic.slug === slug && loadedTopic.language === language
      ? loadedTopic.page
      : null;
  const navigationHeadings = useMemo(
    () =>
      page
        ? getMarkdownHeadings(page.markdown).filter(
            (heading) => heading.level <= 3,
          )
        : [],
    [page],
  );
  const activeHeadingId = useActiveHeadingId(navigationHeadings);
  const hasTableOfContents = navigationHeadings.length > 0;
  const isTocVisible = isRightSidebarOpen && (isLoading || hasTableOfContents);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [slug]);

  useEffect(() => {
    let isCancelled = false;

    if (!slug) {
      return;
    }

    void getPageBySlug(slug, language).then((loadedPage) => {
      if (isCancelled) {
        return;
      }

      setLoadedTopic({ slug, language, page: loadedPage });
    });

    return () => {
      isCancelled = true;
    };
  }, [slug, language]);

  const pageTitle = currentPageMeta
    ? getPageTitle(currentPageMeta, language)
    : (page?.title ?? "");

  return (
    <>
      <SiteHeader
        isTopicsOpen={isMobileTopicSidebarOpen}
        onOpenTopics={() =>
          setIsMobileTopicSidebarOpen((currentIsOpen) => !currentIsOpen)
        }
        isSidebarOpen={isLeftSidebarOpen}
        onToggleSidebar={toggleLeftSidebar}
        isTocOpen={isRightSidebarOpen}
        onToggleToc={hasTableOfContents ? toggleRightSidebar : undefined}
      />
      <MobileTopicSidebar
        currentSlug={slug}
        isOpen={isMobileTopicSidebarOpen}
        onClose={() => setIsMobileTopicSidebarOpen(false)}
      />
      {page ? (
        <MobilePageNavigation
          key={`${slug}-${language}`}
          navigationHeadings={navigationHeadings}
          activeHeadingId={activeHeadingId}
          pageTitle={pageTitle}
        />
      ) : null}
      <div
        className={`mx-auto grid w-full max-w-[1440px] motion-safe:transition-[grid-template-columns] motion-safe:duration-300 motion-safe:ease-in-out ${
          isLeftSidebarOpen
            ? "lg:grid-cols-[18rem_minmax(0,1fr)]"
            : "lg:grid-cols-[0rem_minmax(0,1fr)]"
        }`}
      >
        <TopicSidebar currentSlug={slug} isOpen={isLeftSidebarOpen} />
        <main
          id="content"
          className={`grid min-w-0 px-5 py-10 motion-safe:transition-[grid-template-columns,gap] motion-safe:duration-300 motion-safe:ease-in-out sm:px-8 lg:px-12 lg:py-14 ${
            isTocVisible
              ? "xl:grid-cols-[minmax(0,1fr)_14rem] xl:gap-16"
              : "xl:grid-cols-[minmax(0,1fr)_0rem] xl:gap-0"
          }`}
        >
          {isLoading ? (
            <div
              role="status"
              aria-label={t("topic.loading")}
              className="flex min-h-[50vh] items-center justify-center xl:col-span-2"
            >
              <div className="size-8 animate-spin rounded-full border-2 border-neutral-200 border-t-neutral-950 dark:border-neutral-800 dark:border-t-neutral-100" />
            </div>
          ) : page ? (
            <>
              <article className="mx-auto w-full min-w-0 max-w-3xl space-y-7">
                {renderMarkdown(page.markdown, {
                  afterFirstH1: page.lastEdited ? (
                    <div className="flex items-center gap-1.5 pt-1 text-sm font-normal text-neutral-500 dark:text-neutral-400">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="size-3.5 shrink-0 text-neutral-400 dark:text-neutral-500"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                      <span>
                        {t("topic.last_updated")}{" "}
                        <time
                          dateTime={page.lastEdited}
                          className="font-medium text-neutral-700 dark:text-neutral-300"
                        >
                          {formatLastEdited(page.lastEdited, language)}
                        </time>
                      </span>
                    </div>
                  ) : null,
                })}
              </article>
              <PageTableOfContents
                key={`${slug}-${language}`}
                navigationHeadings={navigationHeadings}
                activeHeadingId={activeHeadingId}
                isOpen={isRightSidebarOpen}
              />
            </>
          ) : (
            <article className="mx-auto w-full max-w-3xl space-y-4">
              <p className="text-sm font-semibold text-neutral-500 dark:text-neutral-500">
                {t("topic.not_found")}
              </p>
              <h1 className="text-5xl font-semibold tracking-tight">
                {t("topic.not_found_desc")}
              </h1>
            </article>
          )}
        </main>
      </div>
    </>
  );
}

export default TopicPage;
