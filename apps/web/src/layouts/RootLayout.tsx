import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth, UserButton, useUser } from "@clerk/react";
import { LayoutDashboard } from "lucide-react";
import PublicEnergyBackground from "../components/background/PublicEnergyBackground";
import pmLogo from "../assets/prime-mentor-logo.webp";
import { useUserSync } from "../hooks/useUserSync";
import {
  MENTORING_LANDING_PATH,
  EMAIL_SESSION_LANDING_PATH,
  PAST_LIFE_AKASHIC_LANDING_PATH,
  PRIME_BODY_HEALING_LANDING_PATH,
  QA_LANDING_PATH,
  REGENERATION_LANDING_PATH,
  STAR_INITIATION_LANDING_PATH,
} from "../lib/sessionLandingPaths";
import { isReportsMarketingPath } from "../lib/reportMarketingPaths";
import { TTT_COURSE_ROUTE } from "../lib/courses.config";
import { api } from "../lib/api";
import { unwrapShopProducts } from "../lib/shop";

interface NavItem {
  label: string;
  href?: string;
  external?: boolean;
  section?: string;
}

interface NavGroup {
  label: string;
  href: string;
  items?: NavItem[];
}

const SACRED_APPAREL_NAV: NavItem = { label: "Sacred Apparel", href: "/shop/apparel" };

const SHOP_NAV_FALLBACK: NavItem[] = [
  { label: "Remote Source Bed Kit", href: "/shop/remote-source-bed-kit" },
  { label: "Digital Safeguard Kit", href: "/shop/digital-safeguard-kit" },
  { label: "Healing Code Cards: Source Deck — Body Set", href: "/shop/healing-code-cards-source-deck-body-set" },
  { label: "Healing Code Cards: Body Deck", href: "/shop/healing-code-cards-body-deck" },
  { label: "Healing Code Cards: Mind Deck", href: "/shop/healing-code-cards-mind-deck" },
  { label: "Healing Code Cards: Energy Deck", href: "/shop/healing-code-cards-energy-deck" },
  SACRED_APPAREL_NAV,
];

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Services",
    href: "/#services",
    items: [
      { section: "Premium", label: "Star Initiation", href: STAR_INITIATION_LANDING_PATH },
      { section: "Premium", label: "Q&A", href: QA_LANDING_PATH },
      { section: "Premium", label: "Mentoring", href: MENTORING_LANDING_PATH },
      { section: "Premium", label: "Prime Body Healing Level 2", href: `${PRIME_BODY_HEALING_LANDING_PATH}#level-2` },
      { section: "Express", label: "Ask Brad / Adronis", href: "/?serviceType=express&service=ask#services" },
      { section: "Express", label: "Prime Body Healing Express", href: "/?serviceType=express&service=healing#services" },
      { section: "Express", label: "Past Life Akashic Reading", href: "/?serviceType=express&service=past-life#services" },
    ],
  },
  {
    // Audit fix: every Reports dropdown item used to skip the public /reports
    // sales page and jump straight to a /dashboard/reports/* sign-in wall.
    // Introductory and Compatibility have dedicated public landing pages;
    // the rest link to their section on the public /reports catalogue page.
    label: "Reports",
    href: "/reports",
    items: [
      { label: "3 Questions Report", href: "/reports#choose-reports" },
      { label: "Compatibility Report", href: "/reports/compatibility" },
      { label: "12 Month Annual Report", href: "/reports#choose-reports" },
      { label: "Introductory Report", href: "/reports/introductory" },
      { label: "Deep Dive Report", href: "/reports#choose-reports" },
      { label: "Initiate Report", href: "/reports#choose-reports" },
    ],
  },
  {
    label: "Shop",
    href: "/shop",
    items: SHOP_NAV_FALLBACK,
  },
  {
    label: "Subscriptions",
    href: "/subscriptions/seeker",
    items: [
      { label: "Premium Membership", href: "/subscriptions/seeker" },
    ],
  },
  {
    label: "Events",
    href: "/webinars/adronis-higher-self-intensive/on-demand",
    items: [
      { label: "Adronis: The Higher Self Intensive (On Demand)", href: "/webinars/adronis-higher-self-intensive/on-demand" },
      { label: "Adronis: Star Initiation (Live Nov 21)", href: "/webinars/adronis-star-initiation" },
      { label: "Mentoring Circle: Prime Alchemy (On Demand)", href: "/webinars/prime-alchemy-teachings/on-demand" },
    ],
  },
  {
    // Audit fix: these hrefs previously didn't load (traumatranscendence.com,
    // rayd8.com) or pointed to a "Launching Soon" placeholder (aetherx.app).
    // Matched to the working URLs already used in the homepage Links section.
    label: "Links",
    href: "/#links",
    items: [
      { label: "Trauma Transcendence Technique Course", href: TTT_COURSE_ROUTE },
      { label: "Trauma Transcendence Technique Book", href: "https://a.co/d/0962vuVE", external: true },
      { label: "RAYD8", href: "https://www.rayd8app.com", external: true },
      { label: "AetherX", href: "https://www.aetherx.co", external: true },
    ],
  },
  {
    label: "About",
    href: "/about",
    items: [
      { label: "About Brad Johnson", href: "/about" },
      { label: "Media Kit", href: "/media" },
    ],
  },
  { label: "Contact", href: "/#contact" },
];

function clerkNavDisplayName(user: {
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
}) {
  const full = user.fullName?.trim();
  if (full) return full;
  const firstLast = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  if (firstLast) return firstLast;
  const username = user.username?.trim();
  if (username) return username;
  return "Member";
}

export default function RootLayout() {
  const { isSignedIn } = useAuth();
  const { user, isLoaded: userLoaded } = useUser();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileDropdown, setMobileDropdown] = useState<string | null>(null);
  const [shopItems, setShopItems] = useState<NavItem[]>(SHOP_NAV_FALLBACK);
  const isMarketingSurface =
    location.pathname === "/"
    || location.pathname === "/start-here"
    || location.pathname === "/about"
    || location.pathname === "/media"
    || isReportsMarketingPath(location.pathname)
    || location.pathname === "/shop"
    || location.pathname.startsWith("/shop/")
    || location.pathname === "/membership-signup"
    || location.pathname.startsWith("/subscriptions/")
    || location.pathname.startsWith("/webinars/")
    || location.pathname === REGENERATION_LANDING_PATH
    || location.pathname === "/regeneration-offer"
    || location.pathname === "/regeneration-offer/success"
    || location.pathname === QA_LANDING_PATH
    || location.pathname === MENTORING_LANDING_PATH
    || location.pathname === STAR_INITIATION_LANDING_PATH
    || location.pathname === PRIME_BODY_HEALING_LANDING_PATH
    || location.pathname === EMAIL_SESSION_LANDING_PATH
    || location.pathname === PAST_LIFE_AKASHIC_LANDING_PATH
    || location.pathname.startsWith("/order/")
    || location.pathname.startsWith("/intake/")
    || location.pathname.startsWith("/express/")

  useUserSync();

  useEffect(() => {
    let cancelled = false;
    api.get("/shop/products?featured=true")
      .then((payload) => {
        const products = unwrapShopProducts(payload);
        if (cancelled || products.length === 0) return;
        setShopItems([
          ...products.map((product) => ({
            label: product.name,
            href: `/shop/${product.slug}`,
          })),
          SACRED_APPAREL_NAV,
        ]);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const navGroups = NAV_GROUPS.map((group) => (
    group.label === "Shop" ? { ...group, items: shopItems } : group
  ));

  function toggleMobileDropdown(label: string) {
    setMobileDropdown((current) => (current === label ? null : label));
  }

  function closeMobileMenus() {
    setMobileMenuOpen(false);
    setMobileDropdown(null);
  }

  function toNavHref(href: string) {
    if (!href.startsWith("/#")) return href;
    return location.pathname === "/" ? href.replace("/", "") : href;
  }

  function isNavItemActive(item: NavGroup | NavItem) {
    const href = item.href ?? "/";
    if (href.startsWith("/#")) {
      return location.pathname === "/";
    }
    return location.pathname === href;
  }

  function renderDropdownItems(
    items: NavItem[],
    groupLabel: string,
    className: string,
    activeClassName: string,
    onClick?: () => void,
  ) {
    let previousSection = "";
    return items.map((item) => {
      const showSection = Boolean(item.section && item.section !== previousSection);
      if (item.section) previousSection = item.section;
      return (
        <div key={`${groupLabel}-${item.label}`}>
          {showSection ? (
            <p className={`px-4 pb-1 pt-3 text-[0.62rem] font-semibold uppercase tracking-[0.18em] ${isMarketingSurface ? "text-cyan-100/55" : "text-gray-400"}`}>
              {item.section}
            </p>
          ) : null}
          {renderNavLink(item, className, activeClassName, onClick)}
        </div>
      );
    });
  }

  function renderNavLink(
    item: NavGroup | NavItem,
    className: string,
    activeClassName: string,
    onClick?: () => void,
  ) {
    const href = toNavHref(item.href ?? "/");
    const classes = [className, isNavItemActive(item) ? activeClassName : ""].filter(Boolean).join(" ");
    if ("external" in item && item.external) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className={classes} onClick={onClick}>
          {item.label}
        </a>
      );
    }

    return (
      <a href={href} className={classes} onClick={onClick}>
        {item.label}
      </a>
    );
  }

  return (
    <div className={`relative flex min-h-screen flex-col ${isMarketingSurface ? "bg-[#04050f] text-white" : "bg-gray-50 text-gray-900"}`}>
      {isMarketingSurface ? <PublicEnergyBackground /> : null}

      <header
        className={`sticky top-0 z-50 shrink-0 border-b ${
          isMarketingSurface
            ? "border-white/10 bg-[#04050f]/90 backdrop-blur-2xl"
            : "border-gray-200 bg-white/95 backdrop-blur"
        }`}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid h-20 grid-cols-[auto_1fr_auto] items-center gap-4">
            <a
              href="/"
              onClick={closeMobileMenus}
              className="flex min-w-0 items-center gap-3"
            >
              <img src={pmLogo} alt="Prime Mentor" className="h-10 w-10 rounded-full object-contain" />
              <div>
                <p className={`text-sm font-semibold tracking-[0.08em] ${isMarketingSurface ? "text-white" : "text-gray-900"}`}>
                  The Prime Mentor
                </p>
                <p className={`text-[11px] uppercase tracking-[0.28em] ${isMarketingSurface ? "text-cyan-100/55" : "text-gray-500"}`}>
                  Brad Johnson
                </p>
              </div>
            </a>

            <div className="flex min-w-0 items-center justify-center">
              {/* BRAD-ANSWERS.md #7c: the full nav turning on at the lg (1024px)
                  breakpoint left no room for "Start Here" plus the logo, and
                  "Contact" collided with Sign In/Up. Pushed to xl (1280px) so
                  the compact menu button covers the crowded 1024–1279px range
                  instead, with no change to the visual style itself. */}
              <nav className="hidden xl:block" aria-label="Primary navigation">
                <ul className="flex items-center gap-1">
                  {navGroups.map((group) => (
                    <li key={group.label} className="relative group">
                      <div className="flex items-center">
                        {renderNavLink(
                          group,
                          `rounded-full px-3 py-2 text-[13px] transition ${
                            isMarketingSurface
                              ? "text-white/72 hover:bg-white/8 hover:text-white"
                              : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                          }`,
                          isMarketingSurface
                            ? "bg-white/10 text-white"
                            : "bg-gray-100 text-gray-900",
                        )}
                        {group.items?.length ? (
                          <span
                            className={`pointer-events-none -ml-2 pr-3 text-xs ${
                              isMarketingSurface ? "text-white/50" : "text-gray-400"
                            }`}
                            aria-hidden="true"
                          >
                            ▾
                          </span>
                        ) : null}
                      </div>
                      {group.items?.length ? (
                        <div
                          data-nav-dropdown={group.label}
                          className={`invisible absolute left-0 top-full z-50 pt-2 opacity-0 transition group-hover:visible group-hover:opacity-100 ${
                            group.label === "Shop" ? "min-w-[22rem] max-w-[26rem]" : "min-w-[15rem]"
                          }`}
                        >
                          <div
                            className={`rounded-2xl border py-2 shadow-2xl ${
                              isMarketingSurface
                                ? "border-white/10 bg-[#090d19]/94 backdrop-blur-2xl"
                                : "border-gray-200 bg-white"
                            }`}
                          >
                            {renderDropdownItems(
                              group.items,
                              group.label,
                              `block whitespace-normal px-4 py-2.5 text-[13px] leading-snug transition ${
                                isMarketingSurface
                                  ? "text-white/72 hover:bg-white/8 hover:text-white"
                                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                              }`,
                              isMarketingSurface
                                ? "bg-white/8 text-white"
                                : "bg-gray-50 text-gray-900",
                            )}
                          </div>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </nav>

              <div className="relative xl:hidden">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((open) => !open)}
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-full border transition ${
                    isMarketingSurface
                      ? "border-white/15 bg-white/8 text-white hover:bg-white/12"
                      : "border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
                  }`}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="mobile-primary-nav"
                  aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="h-5 w-5">
                    <path d="M4 7h16" />
                    <path d="M4 12h16" />
                    <path d="M4 17h16" />
                  </svg>
                </button>

                {mobileMenuOpen ? (
                  <div
                    id="mobile-primary-nav"
                    className={`absolute left-1/2 top-full z-50 mt-3 max-h-[min(70dvh,36rem)] w-[min(92vw,24rem)] -translate-x-1/2 overflow-y-auto rounded-2xl border p-3 shadow-2xl ${
                      isMarketingSurface
                        ? "border-white/10 bg-[#090d19]/96 backdrop-blur-2xl"
                        : "border-gray-200 bg-white"
                    }`}
                  >
                    <nav aria-label="Mobile navigation">
                      <div className="mb-3 border-b border-white/10 pb-3">
                        {isSignedIn ? (
                          <Link
                            to="/dashboard"
                            onClick={closeMobileMenus}
                            className={`block rounded-xl px-3 py-2 text-sm font-medium transition ${
                              isMarketingSurface
                                ? "text-white/85 hover:bg-white/8 hover:text-white"
                                : "text-gray-800 hover:bg-gray-50 hover:text-gray-900"
                            }`}
                          >
                            Dashboard
                          </Link>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <Link
                              to="/sign-in"
                              onClick={closeMobileMenus}
                              className={`rounded-xl px-3 py-2 text-center text-sm transition ${
                                isMarketingSurface
                                  ? "text-white/80 hover:bg-white/8 hover:text-white"
                                  : "text-gray-700 hover:bg-gray-50 hover:text-gray-900"
                              }`}
                            >
                              Sign In
                            </Link>
                            <Link
                              to="/sign-up"
                              onClick={closeMobileMenus}
                              className={`rounded-xl px-3 py-2 text-center text-sm transition ${
                                isMarketingSurface
                                  ? "border border-white/18 bg-white/10 text-white hover:bg-white/18"
                                  : "bg-gray-900 text-white hover:bg-gray-800"
                              }`}
                            >
                              Sign Up
                            </Link>
                          </div>
                        )}
                      </div>
                      <ul className="space-y-2">
                        {navGroups.map((group) => (
                          <li key={group.label} className="rounded-xl border border-transparent">
                            <div className="flex items-center justify-between gap-2">
                              {renderNavLink(
                                group,
                                `min-w-0 flex-1 rounded-xl px-3 py-2 text-left text-sm transition ${
                                  isMarketingSurface
                                    ? "text-white/80 hover:bg-white/8 hover:text-white"
                                    : "text-gray-700 hover:bg-gray-50 hover:text-gray-900"
                                }`,
                                isMarketingSurface
                                  ? "bg-white/10 text-white"
                                  : "bg-gray-100 text-gray-900",
                                closeMobileMenus,
                              )}
                              {group.items?.length ? (
                                <button
                                  type="button"
                                  onClick={() => toggleMobileDropdown(group.label)}
                                  className={`relative z-10 shrink-0 rounded-lg px-3 py-2 text-sm transition ${
                                    isMarketingSurface
                                      ? "text-white/70 hover:bg-white/8 hover:text-white"
                                      : "text-gray-500 hover:bg-gray-50 hover:text-gray-900"
                                  }`}
                                  aria-label={mobileDropdown === group.label ? `Collapse ${group.label}` : `Expand ${group.label}`}
                                  aria-expanded={mobileDropdown === group.label}
                                >
                                  {mobileDropdown === group.label ? "−" : "+"}
                                </button>
                              ) : null}
                            </div>
                            {group.items?.length && mobileDropdown === group.label ? (
                              <div
                                data-nav-dropdown={group.label}
                                className={`mt-2 rounded-xl border py-2 ${
                                  isMarketingSurface ? "border-white/10 bg-white/[0.03]" : "border-gray-200 bg-gray-50"
                                }`}
                              >
                                {renderDropdownItems(
                                  group.items,
                                  group.label,
                                  `block px-4 py-2 text-sm transition ${
                                    isMarketingSurface
                                      ? "text-white/72 hover:bg-white/8 hover:text-white"
                                      : "text-gray-600 hover:bg-white hover:text-gray-900"
                                  }`,
                                  isMarketingSurface
                                    ? "bg-white/8 text-white"
                                    : "bg-white text-gray-900",
                                  closeMobileMenus,
                                )}
                              </div>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </nav>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex min-w-0 items-center gap-3">
              {isSignedIn ? (
                <>
                  {userLoaded && user ? (
                    <Link
                      to="/dashboard"
                      title={clerkNavDisplayName(user)}
                      aria-label="Go to dashboard"
                      className={`max-w-[10rem] truncate text-sm sm:max-w-[14rem] cursor-pointer rounded-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 ${
                        isMarketingSurface
                          ? "text-white/85 hover:text-white focus-visible:ring-white/40 focus-visible:ring-offset-[#04050f]"
                          : "font-medium text-gray-900 hover:text-gray-700 focus-visible:ring-gray-400 focus-visible:ring-offset-white"
                      }`}
                    >
                      {clerkNavDisplayName(user)}
                    </Link>
                  ) : (
                    <span
                      className={`inline-block h-4 w-28 animate-pulse rounded ${
                        isMarketingSurface ? "bg-white/15" : "bg-gray-200"
                      }`}
                      aria-hidden
                    />
                  )}
                  <UserButton>
                    <UserButton.MenuItems>
                      <UserButton.Action
                        label="Dashboard"
                        labelIcon={<LayoutDashboard className="h-4 w-4" aria-hidden />}
                        onClick={() => navigate("/dashboard")}
                      />
                      <UserButton.Action label="manageAccount" />
                      <UserButton.Action label="signOut" />
                    </UserButton.MenuItems>
                  </UserButton>
                </>
              ) : (
                <>
                  <Link
                    to="/sign-in"
                    className={`hidden text-sm xl:inline ${isMarketingSurface ? "text-white/72 hover:text-white" : "text-gray-600 hover:text-gray-900"}`}
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/sign-up"
                    className={`hidden rounded-xl px-4 py-2 text-sm transition xl:inline-flex ${
                      isMarketingSurface
                        ? "border border-white/18 bg-white/10 text-white backdrop-blur-md hover:bg-white/18"
                        : "bg-gray-900 text-white hover:bg-gray-800"
                    }`}
                  >
                    Sign Up
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className={`relative z-10 flex flex-1 flex-col ${isMarketingSurface ? "bg-transparent" : ""}`}>
        <Outlet />
      </main>
    </div>
  );
}
