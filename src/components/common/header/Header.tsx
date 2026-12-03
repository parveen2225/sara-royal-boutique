"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Container } from "react-bootstrap";
import { getWhatsAppUrl } from "@/utils/whatsapp";
import CommonButton from "@/components/common/ui/commonButton/CommonButton";
import { useTheme } from "@/components/theme/ThemeProvider";
import { useCart } from "@/lib/useShop";
import ShoppingBagIcon from "@/components/shop/ShoppingBagIcon";
import { isAccountLinkHiddenOn, isCustomerAuthConfigured } from "@/lib/customerAuth/publicConfig";
import { useAuthLauncher } from "@/components/account/AuthLauncher";
import { headerToneFor } from "@/lib/headerTone";
import {
  BoutiqueWhatsAppIcon,
  BoutiqueInstagramIcon,
  BoutiqueArrowRightIcon,
  LightThemeIcon,
  DarkThemeIcon,
} from "@/assets/icons/svgIcon";
import "./Header.scss";
import Image from "next/image";
import logo from "../../../../public/images/flat_logo.png";
import logoIcon from "../../../../public/images/logo_icon.png";

const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Collections", href: "/collections" },
  { label: "Stitching", href: "/stitching" },
  { label: "Design Studio", href: "/design-studio" },
  { label: "Gallery", href: "/gallery" },
  { label: "Services", href: "/services" },
  { label: "Classes", href: "/classes" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
];

// Pages whose code is heavy (carousels, animation, Firebase login) are not pre-loaded in the background while a visitor is still on
// the page they opened: the header shows these links on every page, and fetching all of them cost every visit ~300 KB of JavaScript
// to download and run. They load when the link is clicked, as before; the other links are still prefetched.
const NO_PREFETCH = new Set(["/stitching", "/classes", "/design-studio", "/my-account"]);

const INSTAGRAM_URL = "https://www.instagram.com/sararoyalboutique";

const Header: React.FC = () => {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { count: cartCount } = useCart();
  // Customer account link: only once Firebase is configured, and never on Collections / About (they stay unchanged).
  const showAccount = isCustomerAuthConfigured() && !isAccountLinkHiddenOn(pathname);
  const { openAuth } = useAuthLauncher();
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const [prevPathname, setPrevPathname] = useState(pathname);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close menu on route change (adjust state during render, not in an effect)
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    if (menuOpen) setMenuOpen(false);
  }

  // Close menu on outside click (clicks on backdrop or outside panel)
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        menuPanelRef.current &&
        !menuPanelRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [menuOpen]);

  // Escape closes the mobile menu and hands focus back to the button that opened it
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      document.querySelector<HTMLElement>(".boutique_hamburger")?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <>
      {/* ── Main header bar ─────────────────────────────────────────── */}
      <header className={`boutique_header ${scrolled ? "scrolled" : ""}`} data-header-tone={headerToneFor(pathname)}>
        {/* Top hiring banner */}
        {/* <div className="header_top_banner">
          <Link href="/#hiring" className="banner_link">
            <span className="blink_text">✦ WE ARE HIRING! ✦</span>
            <span className="banner_sub">Female Staff Required - Apply Now</span>
          </Link>
        </div> */}

        {/* Main row: logo | desktop nav | actions */}
        <Container className="boutique_header_inner">
          <Link href="/" className="boutique_header_brand">
            <Image
              src={logo}
              alt="Sara Royal Boutique Logo"
              className="d-none d-xl-block"
              priority
            />
            <Image
              src={logoIcon}
              alt="Sara Royal Boutique"
              className="d-block d-xl-none"
              priority
            />
          </Link>

          <nav className="boutique_header_desktop" aria-label="Main navigation">
            {NAV_LINKS.map(({ label, href }) => (
              <Link
                key={href}
                href={href}
                prefetch={NO_PREFETCH.has(href) ? false : undefined}
                className={`header_nav_link ${pathname === href ? "active" : ""}`}
                aria-current={pathname === href ? "page" : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>

          <div className="boutique_header_actions">
            <Link
              href="/cart"
              className={`header_cart_btn ${pathname === "/cart" ? "is_active" : ""}`}
              aria-label={cartCount > 0 ? `Shopping bag, ${cartCount} ${cartCount === 1 ? "item" : "items"}` : "Shopping bag, empty"}
              aria-current={pathname === "/cart" ? "page" : undefined}
            >
              <ShoppingBagIcon size={20} />
              {cartCount > 0 && <span className="header_cart_badge" aria-hidden="true">{cartCount > 99 ? "99+" : cartCount}</span>}
            </Link>
            {showAccount && (
              <Link
                href="/my-account"
                prefetch={false}
                className={`header_cart_btn header_account_btn ${/^\/(my-account|login|signup|verify-email|forgot-password)/.test(pathname ?? "") ? "is_active" : ""}`}
                aria-label="My account"
                onClick={(e) => {
                  // Plain click: open the login modal in place (it continues to My Account once logged in, or goes straight
                  // there for a remembered session). Modified clicks / no-JS keep the normal /my-account link.
                  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  if (/^\/my-account/.test(pathname ?? "")) return;
                  e.preventDefault();
                  openAuth("login", { next: "/my-account" });
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
                </svg>
              </Link>
            )}
            <CommonButton
              role="link"
              to={getWhatsAppUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="header_whatsapp_btn"
              ariaLabel="Order on WhatsApp"
              svgIcon={
                <BoutiqueWhatsAppIcon
                  width={17}
                  height={17}
                  style={{ flexShrink: 0 }}
                />
              }
            >
              <span className="btn_label">Order Now</span>
            </CommonButton>

            <CommonButton
              className="theme_toggle_btn"
              onClick={toggleTheme}
              ariaLabel={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            >
              <span aria-hidden="true">
                {theme === "light" ? <LightThemeIcon /> : <DarkThemeIcon />}
              </span>
            </CommonButton>

            <CommonButton
              className={`boutique_hamburger ${menuOpen ? "is-open" : ""}`}
              onClick={() => setMenuOpen((prev) => !prev)}
              ariaLabel={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              ariaExpanded={menuOpen}
              ariaControls="boutique-mobile-menu"
            >
              <span className="h_bar" />
              <span className="h_bar" />
              <span className="h_bar" />
            </CommonButton>
          </div>
        </Container>
      </header>

      {/* ── Mobile menu (fixed, left-side panel) ────────────────────── */}
      {/* Backdrop — rendered when menu is open */}
      <div
        className={`mobile_menu_backdrop ${menuOpen ? "is-visible" : ""}`}
        onClick={() => setMenuOpen(false)}
        aria-hidden="true"
      />

      {/* Slide-in panel from the left */}
      <div
        ref={menuPanelRef}
        id="boutique-mobile-menu"
        className={`boutique_mobile_menu ${menuOpen ? "is-open" : ""}`}
        aria-hidden={!menuOpen}
        inert={!menuOpen}
        role="dialog"
        aria-label="Mobile navigation"
      >
        {/* Panel header */}
        <div className="mobile_menu_header">
          <Link
            href="/"
            className="mobile_menu_brand"
            onClick={() => setMenuOpen(false)}
          >
            <span className="brand_icon" aria-hidden="true">
              ✦
            </span>
            <span className="brand_text">Sara Royal</span>
          </Link>
          <button
            className="mobile_menu_close"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
          >
            ✕
          </button>
        </div>

        {/* Nav links */}
        <nav className="mobile_menu_nav" aria-label="Mobile navigation links">
          {NAV_LINKS.map(({ label, href }, i) => (
            <Link
              key={href}
              href={href}
              prefetch={NO_PREFETCH.has(href) ? false : undefined}
              className={`mobile_nav_link ${pathname === href ? "active" : ""}`}
              aria-current={pathname === href ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
              style={{
                animationDelay: menuOpen ? `${i * 45}ms` : "0ms",
              }}
            >
              <span className="link_label">{label}</span>
              <BoutiqueArrowRightIcon
                width={15}
                height={15}
                className="link_arrow"
                aria-hidden="true"
              />
            </Link>
          ))}
          {showAccount && (
            <Link
              href="/my-account#my-orders"
              prefetch={false}
              className="mobile_nav_link mobile_nav_account"
              onClick={(e) => {
                setMenuOpen(false);
                if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                if (/^\/my-account/.test(pathname ?? "")) return;
                e.preventDefault();
                openAuth("login", { next: "/my-account" });
              }}
            >
              <span className="link_label">My Account &amp; Orders</span>
              <BoutiqueArrowRightIcon width={15} height={15} className="link_arrow" aria-hidden="true" />
            </Link>
          )}
        </nav>

        {/* Footer section */}
        <div className="mobile_menu_footer">
          <CommonButton
            role="link"
            to={getWhatsAppUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="mobile_menu_cta"
            onClick={() => setMenuOpen(false)}
            svgIcon={
              <BoutiqueWhatsAppIcon
                width={17}
                height={17}
                style={{ flexShrink: 0 }}
              />
            }
          >
            Order on WhatsApp
          </CommonButton>

          <div className="mobile_menu_social">
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mobile_social_link"
              onClick={() => setMenuOpen(false)}
            >
              <BoutiqueInstagramIcon
                width={16}
                height={16}
                style={{ flexShrink: 0 }}
              />
              <span>Instagram</span>
            </a>
            <span className="mobile_social_sep" aria-hidden="true">
              ✦
            </span>
            <a
              href={getWhatsAppUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="mobile_social_link"
              onClick={() => setMenuOpen(false)}
            >
              <BoutiqueWhatsAppIcon
                width={16}
                height={16}
                style={{ flexShrink: 0 }}
              />
              <span>WhatsApp</span>
            </a>
          </div>

          <p className="mobile_menu_tagline">Elegance in Every Stitch</p>
        </div>
      </div>
    </>
  );
};

export default Header;
