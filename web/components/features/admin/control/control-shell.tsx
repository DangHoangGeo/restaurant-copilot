"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import type { ComponentType, ReactNode } from "react";
import {
  Store,
  Ellipsis,
  PanelsTopLeft,
  Wallet,
  Globe2,
  Home,
  LogOut,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  UtensilsCrossed,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { localeDetails } from "@/config/i18n.config";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import styles from "./owner.module.css";
import { cn } from "@/lib/utils";

interface ControlShellProps {
  children: ReactNode;
  locale: string;
  organizationName: string;
  userEmail: string;
  accessControls: {
    restaurants: boolean;
    people: boolean;
    finance: boolean;
    settings: boolean;
  };
}

interface ControlNavItem {
  href: string;
  icon: ComponentType<{ className?: string }>;
  labelKey: string;
  requiredAccess?: keyof ControlShellProps["accessControls"];
}

const CONTROL_NAV_ITEMS: ControlNavItem[] = [
  {
    href: "/control/overview",
    icon: Home,
    labelKey: "nav.home",
  },
  {
    href: "/control/restaurants",
    icon: Store,
    labelKey: "nav.restaurants",
    requiredAccess: "restaurants",
  },
  {
    href: "/control/menu",
    icon: UtensilsCrossed,
    labelKey: "nav.menu",
    requiredAccess: "restaurants",
  },
  {
    href: "/control/people",
    icon: ShieldCheck,
    labelKey: "nav.people",
    requiredAccess: "people",
  },
  {
    href: "/control/finance",
    icon: Wallet,
    labelKey: "nav.finance",
    requiredAccess: "finance",
  },
  {
    href: "/control/settings",
    icon: Settings,
    labelKey: "nav.settings",
    requiredAccess: "settings",
  },
  {
    href: "/control/homepage",
    icon: PanelsTopLeft,
    labelKey: "workspace.homepage",
    requiredAccess: "settings",
  },
];

export function ControlShell({
  children,
  locale,
  organizationName,
  userEmail,
  accessControls,
}: ControlShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const t = useTranslations("owner.control");
  const tDashboard = useTranslations("owner.dashboard");

  const navItems = CONTROL_NAV_ITEMS.filter(
    ({ requiredAccess }) => !requiredAccess || accessControls[requiredAccess],
  );
  const mobileNavItems = navItems.filter(
    (item) =>
      item.requiredAccess !== "people" && item.requiredAccess !== "settings",
  );
  const moreItems = [
    ...navItems.filter((item) => !mobileNavItems.includes(item)),
    { href: "/control/profile", icon: User, labelKey: "profile" },
  ];

  const isNavItemActive = (href: string) =>
    href === "/control/overview"
      ? pathname === `/${locale}${href}` || pathname === `/${locale}/control`
      : pathname.startsWith(`/${locale}${href}`);

  const handleLogout = async () => {
    try {
      await fetch("/api/v1/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
    } finally {
      router.push(`/${locale}/login`);
    }
  };

  const switchLocale = (nextLocale: string) => {
    const segments = pathname.split("/").filter(Boolean);
    const pathWithoutLocale =
      segments.length > 0 &&
      localeDetails.some((localeDetail) => localeDetail.code === segments[0])
        ? `/${segments.slice(1).join("/")}`
        : pathname;
    const search = typeof window !== "undefined" ? window.location.search : "";

    router.push(`/${nextLocale}${pathWithoutLocale}${search}`);
    router.refresh();
  };

  const currentLocaleLabel =
    localeDetails.find((localeDetail) => localeDetail.code === locale)?.name ??
    locale.toUpperCase();
  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";

  const renderAccountMenu = (className?: string) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className={cn(
            "h-11 w-11 shrink-0 rounded-md border-[#f1dcc4]/12 bg-[#fff7e9]/8 text-[#dbc7ad] hover:bg-[#fff7e9]/12 hover:text-[#fff7e9]",
            className,
          )}
        >
          <User className="h-5 w-5" />
          <span className={className ? "truncate" : "sr-only"}>
            {tDashboard("user_menu.my_account_label")}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64 [&_[role=menuitem]]:min-h-11 rounded-lg border-[#f1dcc4]/12 bg-[#120d08]/95 text-[#efe0ca] shadow-2xl shadow-black/35 backdrop-blur-xl"
      >
        <DropdownMenuLabel>
          <span className="block truncate text-sm">{organizationName}</span>
          <span className="block truncate text-xs font-normal text-[#b89078]">
            {userEmail}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-[#f1dcc4]/10" />
        <DropdownMenuLabel className="text-xs font-semibold uppercase tracking-[0.16em] text-[#b89078]">
          {t("preferences.label")}
        </DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => setTheme(nextTheme)}
          className="cursor-pointer focus:bg-[#fff7e9]/10 focus:text-[#fff7e9]"
        >
          {resolvedTheme === "dark" ? (
            <Sun className="mr-2 h-4 w-4" />
          ) : (
            <Moon className="mr-2 h-4 w-4" />
          )}
          {nextTheme === "dark"
            ? t("preferences.darkMode")
            : t("preferences.lightMode")}
        </DropdownMenuItem>
        {localeDetails.map((localeDetail) => (
          <DropdownMenuItem
            key={localeDetail.code}
            onClick={() => switchLocale(localeDetail.code)}
            className="cursor-pointer focus:bg-[#fff7e9]/10 focus:text-[#fff7e9]"
            disabled={localeDetail.code === locale}
          >
            <Globe2 className="mr-2 h-4 w-4" />
            {localeDetail.code === locale
              ? t("preferences.languageSelected", {
                  language: currentLocaleLabel,
                })
              : localeDetail.name}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="bg-[#f1dcc4]/10" />
        <DropdownMenuItem
          asChild
          className="cursor-pointer focus:bg-[#fff7e9]/10 focus:text-[#fff7e9]"
        >
          <Link href={`/${locale}/control/profile`}>
            <User className="mr-2 h-4 w-4" />
            {tDashboard("user_menu.profile_link")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-[#f1dcc4]/10" />
        <DropdownMenuItem
          onClick={handleLogout}
          className="cursor-pointer text-red-300 focus:bg-red-500/10 focus:text-red-200"
        >
          <LogOut className="mr-2 h-4 w-4" />
          {tDashboard("user_menu.logout_button")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const inMore = moreItems.some((item) => isNavItemActive(item.href));
  const navLabel = t("preferences.navigationLabel");
  return (
    <div lang={locale} className={cn("admin-route-surface", styles.shell)}>
      <header className={styles.header}>
        <Link href={`/${locale}/control/overview`}>
          <Image
            src="/brand/coorder-mark.svg"
            alt="CoOrder"
            width={36}
            height={36}
            priority
          />
        </Link>
        <strong>{organizationName}</strong>
        {renderAccountMenu()}
      </header>
      <aside className={styles.rail}>
        <Link href={`/${locale}/control/overview`}>
          <Image
            src="/brand/coorder-wordmark.svg"
            alt="CoOrder"
            width={148}
            height={36}
            priority
          />
        </Link>
        <strong>{organizationName}</strong>
        <nav aria-label={navLabel}>
          {navItems.map(({ href, icon: Icon, labelKey }) => (
            <Link
              key={href}
              href={`/${locale}${href}`}
              aria-current={isNavItemActive(href) ? "page" : undefined}
            >
              <Icon className="size-5" />
              {t(labelKey)}
            </Link>
          ))}
        </nav>
        {renderAccountMenu("mt-auto w-full")}
      </aside>
      <main className={styles.main}>{children}</main>
      <nav className={cn("fixed", styles.dock)} aria-label={navLabel}>
        {mobileNavItems.map(({ href, icon: Icon, labelKey }) => (
          <Link
            key={href}
            href={`/${locale}${href}`}
            aria-current={isNavItemActive(href) ? "page" : undefined}
          >
            <Icon className="size-5" />
            {t(labelKey === "nav.finance" ? "workspace.money" : labelKey)}
          </Link>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger
            className={styles.more}
            aria-current={inMore ? "page" : undefined}
          >
            <Ellipsis size={22} />
            {t("nav.more")}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            side="top"
            sideOffset={8}
            collisionPadding={12}
            className="w-56 rounded-xl border-white/15 bg-[#26231f] text-[#fff7e9]"
          >
            {moreItems.map(({ href, icon: Icon, labelKey }) => (
              <DropdownMenuItem
                asChild
                key={href}
                className="min-h-11 focus:bg-white/10 focus:text-[#fff7e9]"
              >
                <Link
                  href={`/${locale}${href}`}
                  aria-current={isNavItemActive(href) ? "page" : undefined}
                >
                  <Icon className="mr-2 size-5" />
                  {labelKey === "profile"
                    ? tDashboard("user_menu.profile_link")
                    : t(labelKey)}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
    </div>
  );
}
