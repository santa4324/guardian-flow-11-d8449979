import { Link } from "@tanstack/react-router";

export function StackShieldFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-white/10 bg-black/40 px-6 py-6 text-sm text-zinc-400">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 sm:flex-row">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
        <div className="text-xs text-zinc-500">© {year} StackShield</div>
      </div>
    </footer>
  );
}
