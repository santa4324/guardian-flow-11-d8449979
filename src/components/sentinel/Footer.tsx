import { Link } from "@tanstack/react-router";
import { openCookieSettings } from "./CookieBanner";

export function StackShieldFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-white/10 bg-black/40 px-6 py-6 text-sm text-zinc-400">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 sm:flex-row">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link to="/scan-instant" className="font-medium text-primary hover:underline">
            Free scan
          </Link>
          <span className="text-zinc-700">·</span>
          <Link to="/about" className="hover:text-zinc-200">
            About
          </Link>
          <span className="text-zinc-700">·</span>
          <Link to="/guides" className="hover:text-zinc-200">
            Guides
          </Link>
          <span className="text-zinc-700">·</span>
          <Link to="/terms" className="hover:text-zinc-200">
            Terms
          </Link>
          <span className="text-zinc-700">·</span>
          <Link to="/privacy" className="hover:text-zinc-200">
            Privacy
          </Link>
          <span className="text-zinc-700">·</span>
          <Link to="/cookies" className="hover:text-zinc-200">
            Cookies
          </Link>
          <button
            type="button"
            onClick={openCookieSettings}
            className="hover:text-zinc-200"
          >
            Cookie settings
          </button>
          <span className="text-zinc-700">·</span>
          <Link to="/contact" className="hover:text-zinc-200">
            Contact
          </Link>
          <span className="text-zinc-700">·</span>
          <Link to="/pricing" className="hover:text-zinc-200">
            Pricing
          </Link>
          <span className="text-zinc-700">·</span>
          <Link to="/refund" className="hover:text-zinc-200">
            Refund
          </Link>
          <span className="text-zinc-700">·</span>
          <Link to="/accessibility" className="hover:text-zinc-200">
            Accessibility
          </Link>
          <span className="text-zinc-700">·</span>
          <Link to="/receipt-gallery" className="hover:text-zinc-200">
            Receipt Gallery
          </Link>
        </div>
        <div className="text-xs text-zinc-400">© {year} StackShield</div>
      </div>
      <div className="mx-auto mt-4 flex max-w-7xl flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-white/5 pt-4 text-xs text-zinc-400 sm:justify-start">
        <span className="text-zinc-500">Free scanners:</span>
        <Link to="/lovable-security-scan" className="hover:text-zinc-200">
          Lovable
        </Link>
        <Link to="/bolt-security-scan" className="hover:text-zinc-200">
          Bolt
        </Link>
        <Link to="/v0-security-scan" className="hover:text-zinc-200">
          v0
        </Link>
        <Link to="/cursor-security-scan" className="hover:text-zinc-200">
          Cursor
        </Link>
        <Link to="/supabase-rls-checker" className="hover:text-zinc-200">
          Supabase RLS checker
        </Link>
      </div>
    </footer>
  );
}
