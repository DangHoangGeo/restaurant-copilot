"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createCustomerThemeProperties } from "@/lib/utils/colors";
import { getLocalizedText } from "@/lib/customerUtils";
import { localeDetails } from "@/config/i18n.config";
import { useCart } from "@/components/features/customer/CartContext";
import { useMenuData } from "@/hooks/useMenuData";
import { branchIsoWeekday } from "@/lib/utils/branch-clock";
import type {
  Category,
  FoodItem,
  MenuItemSize,
  Topping,
} from "@/shared/types/menu";
import type { CustomerMenuArtwork } from "@/shared/types/customer";
import type {
  ViewType,
  ViewProps,
} from "@/components/features/customer/screens/types";
import { ItemDetailModal } from "./ItemDetailModal";
import { MenuDishRow, localizedName } from "./MenuDishRow";
import styles from "./guest-menu.module.css";

interface SmartMenuProps {
  locale: string;
  brandColor: string;
  currency?: string;
  canAddItems: boolean;
  setView: (view: ViewType, props?: ViewProps) => void;
  tableId?: string;
  sessionId?: string;
  tableNumber?: string;
  restaurantName?: string;
  branchName?: string;
  restaurantId?: string;
  logoUrl?: string | null;
  allowOrderNotes?: boolean;
  timezone?: string | null;
  /** The restaurant's own language, used for the dish's original name. */
  houseLocale?: string | null;
  artwork?: CustomerMenuArtwork | null;
  tagline?: string | null;
}

interface MenuSectionData {
  id: string;
  domId: string;
  title: string;
  items: FoodItem[];
}

const RETURN_KEY = "coorder_menu_return";

function sectionDomId(categoryId: string) {
  return `menu-section-${categoryId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function isVisibleToday(item: FoodItem, day: number) {
  return item.available && item.weekday_visibility.includes(day);
}

function firstGrapheme(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  try {
    const segmenter = new Intl.Segmenter(undefined, {
      granularity: "grapheme",
    });
    const first = segmenter.segment(trimmed)[Symbol.iterator]().next();
    return first.done ? "" : first.value.segment;
  } catch {
    return Array.from(trimmed)[0] ?? "";
  }
}

function searchTextOf(item: FoodItem): string {
  return [
    item.name_en,
    item.name_ja,
    item.name_vi,
    item.description_en,
    item.description_ja,
    item.description_vi,
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export function SmartMenu({
  locale,
  brandColor,
  canAddItems,
  setView,
  tableId,
  sessionId,
  tableNumber,
  restaurantName = "",
  branchName,
  restaurantId,
  logoUrl,
  allowOrderNotes = true,
  currency,
  timezone,
  houseLocale,
  artwork,
  tagline,
}: SmartMenuProps) {
  const t = useTranslations("customer.menu.guest");
  const tMenu = useTranslations("customer.menu");
  const tSession = useTranslations("customer.session");
  const router = useRouter();
  const pathname = usePathname();
  const { addToCart, getQuantityByItemId } = useCart();

  const {
    categories,
    isLoading,
    isError,
    getItemDetails,
    refetch,
  } = useMenuData({ restaurantId, locale, sessionId, tableId });

  // Weekday visibility follows the branch clock, the same rule as checkout.
  const [weekday, setWeekday] = useState(() => branchIsoWeekday(timezone));
  useEffect(() => {
    const update = () => setWeekday(branchIsoWeekday(timezone));
    update();
    const id = window.setInterval(update, 60_000);
    return () => window.clearInterval(id);
  }, [timezone]);

  // Shared customer components and dialogs portal outside this tree.
  const themeProperties = useMemo(
    () => createCustomerThemeProperties(brandColor),
    [brandColor],
  );
  useEffect(() => {
    const root = document.documentElement;
    const previous = new Map<string, string>();
    Object.entries(themeProperties).forEach(([key, value]) => {
      previous.set(key, root.style.getPropertyValue(key));
      root.style.setProperty(key, value);
    });
    return () => {
      previous.forEach((value, key) => {
        if (value) root.style.setProperty(key, value);
        else root.style.removeProperty(key);
      });
    };
  }, [themeProperties]);

  const sections = useMemo<MenuSectionData[]>(() => {
    return (categories as Category[])
      .map((category) => ({
        id: category.id,
        domId: sectionDomId(category.id),
        title: getLocalizedText(
          {
            name_en: category.name_en || "",
            name_ja: category.name_ja || "",
            name_vi: category.name_vi || "",
          },
          locale,
        ),
        items: category.menu_items
          .filter((item) => isVisibleToday(item, weekday))
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
      }))
      .filter((section) => section.items.length > 0);
  }, [categories, locale, weekday]);

  const dishCount = sections.reduce((sum, s) => sum + s.items.length, 0);

  // ── Search ──
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const trimmedQuery = query.trim().toLocaleLowerCase();
  const results = useMemo(() => {
    if (!trimmedQuery) return [];
    return sections
      .flatMap((section) => section.items)
      .filter((item) => searchTextOf(item).includes(trimmedQuery));
  }, [sections, trimmedQuery]);
  const showSearch = dishCount >= 8;
  const showTabs = sections.length > 1;

  // ── Section tracking ──
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showTabs || trimmedQuery) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const offset = 150;
      let current = sections[0]?.id ?? null;
      for (const section of sections) {
        const el = document.getElementById(section.domId);
        if (el && el.getBoundingClientRect().top - offset <= 0) {
          current = section.id;
        }
      }
      // A short last section never reaches the offset; at the end of the
      // page it is the one being read.
      const atEnd =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2;
      if (atEnd && window.scrollY > 0 && sections.length > 0) {
        current = sections[sections.length - 1].id;
      }
      setActiveSection(current);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [sections, showTabs, trimmedQuery]);

  useEffect(() => {
    if (!activeSection || !tabsRef.current) return;
    const tab = tabsRef.current.querySelector<HTMLElement>(
      `[data-section="${activeSection}"]`,
    );
    if (tab) {
      tabsRef.current.scrollTo({
        left: Math.max(0, tab.offsetLeft - 16),
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
    }
  }, [activeSection]);

  const jumpTo = (section: MenuSectionData) => {
    setActiveSection(section.id);
    document.getElementById(section.domId)?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  };

  // ── Language: keep the guest's place across the switch ──
  const languageSelectRef = useRef<HTMLSelectElement>(null);
  const switchLocale = (next: string) => {
    if (next === locale) return;
    try {
      window.sessionStorage.setItem(
        RETURN_KEY,
        JSON.stringify({ y: window.scrollY, focus: "language" }),
      );
    } catch {
      // Without storage the switch still works; only the place is lost.
    }
    const segments = (pathname ?? "").split("/").filter(Boolean);
    const rest =
      segments.length && localeDetails.some((l) => l.code === segments[0])
        ? "/" + segments.slice(1).join("/")
        : pathname ?? "";
    router.push(`/${next}${rest}${window.location.search}`);
  };

  useEffect(() => {
    if (isLoading || sections.length === 0) return;
    let saved: { y?: number; focus?: string } | null = null;
    try {
      const raw = window.sessionStorage.getItem(RETURN_KEY);
      if (raw) {
        window.sessionStorage.removeItem(RETURN_KEY);
        saved = JSON.parse(raw);
      }
    } catch {
      saved = null;
    }
    if (!saved) return;
    const y = typeof saved.y === "number" ? saved.y : 0;
    requestAnimationFrame(() => {
      window.scrollTo({ top: y });
      if (saved?.focus === "language") {
        languageSelectRef.current?.focus({ preventScroll: true });
      }
    });
  }, [isLoading, sections.length]);

  // ── Dish sheet ──
  const [dish, setDish] = useState<{
    item: FoodItem;
    returnFocusId: string;
    loading: boolean;
  } | null>(null);
  const detailRequest = useRef(0);
  const [announcement, setAnnouncement] = useState("");

  const openDish = useCallback(
    (item: FoodItem, triggerId: string) => {
      const requestId = ++detailRequest.current;
      setDish({ item, returnFocusId: triggerId, loading: true });
      // Recheck options and availability while the guest reads the sheet.
      getItemDetails(item.id)
        .then((full) => {
          if (detailRequest.current !== requestId) return;
          setDish((current) =>
            current && current.item.id === item.id
              ? {
                  ...current,
                  loading: false,
                  item: {
                    ...current.item,
                    ...full,
                    menu_item_sizes:
                      full.menu_item_sizes ?? current.item.menu_item_sizes ?? [],
                    toppings: full.toppings ?? current.item.toppings ?? [],
                  } as FoodItem,
                }
              : current,
          );
        })
        .catch(() => {
          if (detailRequest.current !== requestId) return;
          setDish((current) => (current ? { ...current, loading: false } : null));
        });
    },
    [getItemDetails],
  );

  const closeDish = useCallback(() => {
    detailRequest.current += 1;
    setDish(null);
  }, []);

  const handleAdd = useCallback(
    (
      item: FoodItem,
      quantity: number,
      size?: MenuItemSize,
      toppings?: Topping[],
      notes?: string,
    ) => {
      addToCart(item, quantity, size, toppings, notes);
      setAnnouncement(
        tMenu("add_to_cart_success", { itemName: localizedName(item, locale) }),
      );
    },
    [addToCart, locale, tMenu],
  );

  // ── Header pieces ──
  const [artworkFailed, setArtworkFailed] = useState(false);
  const showArtwork = Boolean(artwork?.url) && !artworkFailed;
  const seal = firstGrapheme(restaurantName).toLocaleUpperCase(locale);
  const scopeParts = [
    branchName && branchName !== restaurantName ? branchName : null,
  ].filter(Boolean) as string[];
  const kicker = [restaurantName, branchName && branchName !== restaurantName ? branchName : null]
    .filter(Boolean)
    .join(" / ");
  const currentLanguage =
    localeDetails.find((l) => l.code === locale) ?? localeDetails[0];

  const renderRows = (items: FoodItem[], eager: boolean) => (
    <ul className={styles.dishList}>
      {items.map((item, index) => (
        <MenuDishRow
          key={item.id}
          item={item}
          locale={locale}
          houseLocale={houseLocale}
          currency={currency}
          qtyInCart={getQuantityByItemId(item.id)}
          onOpen={openDish}
          priorityImage={eager && index < 3}
        />
      ))}
    </ul>
  );

  let content: React.ReactNode;
  if (isLoading) {
    content = (
      <div className={styles.section} role="status" aria-busy="true">
        <span className={styles.visuallyHidden}>{tSession("loading")}</span>
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className={styles.skeletonRow} aria-hidden="true">
            <span />
            <span />
          </div>
        ))}
      </div>
    );
  } else if (isError) {
    content = (
      <div className={styles.empty} role="alert">
        <h2>{t("load_error_title")}</h2>
        <p>{t("load_error_message")}</p>
        <button type="button" className={styles.textButton} onClick={() => refetch()}>
          {t("retry")}
        </button>
      </div>
    );
  } else if (sections.length === 0) {
    content = (
      <div className={styles.empty}>
        <h2>{t("empty_title")}</h2>
        <p>{t("empty_message")}</p>
      </div>
    );
  } else if (trimmedQuery) {
    content = results.length ? (
      <section className={styles.section} aria-live="polite">
        {renderRows(results, false)}
      </section>
    ) : (
      <div className={styles.empty} role="status">
        <h2>{t("no_results_title")}</h2>
        <p>{t("no_results_message")}</p>
        <button type="button" className={styles.textButton} onClick={() => setQuery("")}>
          {t("clear_search")}
        </button>
      </div>
    );
  } else {
    content = sections.map((section, index) => (
      <section
        key={section.id}
        id={section.domId}
        className={styles.section}
        aria-labelledby={`${section.domId}-title`}
      >
        <div className={styles.sectionHead}>
          <h2 id={`${section.domId}-title`} className={styles.sectionTitle}>
            {section.title}
          </h2>
          <span className={styles.sectionRule} aria-hidden="true" />
          <span className={styles.sectionMark} aria-hidden="true" />
        </div>
        {renderRows(section.items, index === 0)}
      </section>
    ));
  }

  return (
    <div
      className={styles.paper}
      lang={locale}
      style={themeProperties as React.CSSProperties}
    >
      <header className={styles.masthead}>
        <div className={styles.mastInner}>
          {logoUrl ? (
            <Image
              src={logoUrl}
              alt=""
              width={40}
              height={40}
              className={styles.sealLogo}
            />
          ) : seal ? (
            <span className={styles.seal} aria-hidden="true">
              {seal}
            </span>
          ) : null}
          <div className={styles.titleBlock}>
            <h1 className={styles.title}>{restaurantName}</h1>
            <span className={styles.scopeLine}>
              {[...scopeParts].join(" · ")}
              {scopeParts.length ? " · " : ""}
              {sessionId && tableNumber ? (
                <span className={styles.tableMark}>
                  {t("table", { table: tableNumber })}
                </span>
              ) : sessionId ? null : (
                <span>{t("menu_only")}</span>
              )}
            </span>
          </div>
          <div className={styles.mastActions}>
            {sessionId ? (
              <button
                type="button"
                className={styles.iconButton}
                onClick={() =>
                  setView("history", { tableId, sessionId, tableNumber })
                }
                aria-label={t("history_label")}
                title={t("history_label")}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 4h11l3 3v13H5z" />
                  <path d="M8.5 9.5h7M8.5 13h7M8.5 16.5h4" />
                </svg>
              </button>
            ) : null}
            <label className={styles.langPicker}>
              <span className={styles.langName} aria-hidden="true">
                {currentLanguage.name}
              </span>
              <span className={styles.langCode} aria-hidden="true">
                {currentLanguage.code.toUpperCase()}
              </span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 9l6 6 6-6" />
              </svg>
              <select
                ref={languageSelectRef}
                value={locale}
                onChange={(event) => switchLocale(event.target.value)}
                aria-label={t("language_label")}
              >
                {localeDetails.map((language) => (
                  <option key={language.code} value={language.code} lang={language.code}>
                    {language.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </header>

      <div className={showArtwork ? styles.layoutWithArt : styles.layout}>
        {showArtwork || tagline ? (
          <div className={styles.scene}>
            {showArtwork && artwork ? (
              <>
                <figure className={styles.sceneFigure}>
                  <Image
                    src={artwork.url}
                    alt={artwork.alt}
                    fill
                    priority
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className={styles.sceneImage}
                    onError={() => setArtworkFailed(true)}
                  />
                </figure>
                <div className={styles.deckle} aria-hidden="true" />
              </>
            ) : null}
            <div className={styles.lettering}>
              {kicker ? <p className={styles.kicker}>{kicker}</p> : null}
              {tagline ? <p className={styles.tagline}>{tagline}</p> : null}
            </div>
          </div>
        ) : null}

        <main className={styles.menuColumn}>
          {!sessionId ? (
            <p className={styles.browseNotice}>{t("browse_notice")}</p>
          ) : null}

          {showTabs || showSearch ? (
            <nav className={styles.sectionNav} aria-label={t("sections_label")}>
              <div className={styles.sectionNavInner}>
                {showTabs ? (
                  <div className={styles.tabs} ref={tabsRef}>
                    {sections.map((section) => (
                      <button
                        key={section.id}
                        type="button"
                        className={styles.tab}
                        data-section={section.id}
                        aria-current={
                          !trimmedQuery && activeSection === section.id
                            ? "true"
                            : undefined
                        }
                        onClick={() => {
                          setQuery("");
                          setSearchOpen(false);
                          requestAnimationFrame(() => jumpTo(section));
                        }}
                      >
                        {section.title}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className={styles.tabs} />
                )}
                {showSearch ? (
                  <button
                    type="button"
                    className={styles.searchToggle}
                    aria-expanded={searchOpen}
                    aria-controls="menu-search-row"
                    aria-label={searchOpen ? t("search_close") : t("search_open")}
                    onClick={() => {
                      setSearchOpen((open) => {
                        if (open) setQuery("");
                        else requestAnimationFrame(() => searchRef.current?.focus());
                        return !open;
                      });
                    }}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                      {searchOpen ? (
                        <path d="M6 6l12 12M18 6L6 18" />
                      ) : (
                        <>
                          <circle cx="11" cy="11" r="6.5" />
                          <path d="M16 16l4 4" />
                        </>
                      )}
                    </svg>
                  </button>
                ) : null}
              </div>
              {searchOpen ? (
                <div className={styles.searchRow} id="menu-search-row">
                  <input
                    ref={searchRef}
                    type="search"
                    className={styles.searchInput}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={tMenu("search_placeholder")}
                    aria-label={t("search_label")}
                    enterKeyHint="search"
                  />
                </div>
              ) : null}
            </nav>
          ) : null}

          {content}

          {!isLoading && !isError && sections.length > 0 ? (
            <p className={styles.footnote}>{t("footnote")}</p>
          ) : null}
        </main>
      </div>

      <p className={styles.visuallyHidden} role="status" aria-live="polite">
        {announcement}
      </p>

      <ItemDetailModal
        isOpen={Boolean(dish)}
        onClose={closeDish}
        item={dish?.item ?? null}
        locale={locale}
        houseLocale={houseLocale}
        currency={currency}
        onAddToCart={handleAdd}
        canAddItems={canAddItems && Boolean(sessionId)}
        showOrderNotes={allowOrderNotes}
        returnFocusId={dish?.returnFocusId}
        optionsLoading={dish?.loading}
      />
    </div>
  );
}
