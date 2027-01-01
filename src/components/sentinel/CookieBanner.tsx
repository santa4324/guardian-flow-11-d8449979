import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";

const KEY = "sentinel:cookie-consent";
const OPEN_EVENT = "sentinel:open-cookie-settings";

/** Reopen the cookie banner so a visitor can change their choice. */
export function openCookieSettings() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_EVENT));
}

export function CookieBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!localStorage.getItem(KEY)) setShow(true);
    const onOpen = () => setShow(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);
  if (!show) return null;
  const set = (v: "accepted" | "declined") => {
    localStorage.setItem(KEY, v);
    setShow(false);
  };
  return (
    <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-3xl rounded-lg border border-white/10 bg-zinc-950/95 p-4 text-sm text-zinc-200 shadow-2xl backdrop-blur">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-zinc-300">
          We use essential cookies to keep you signed in and (optionally) analytics cookies to
          understand usage. See our{" "}
          <Link to="/cookies" className="underline hover:text-white">
            cookie policy
          </Link>
          .
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => set("declined")}
            className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
          >
            Decline
          </button>
          <button
            onClick={() => set("accepted")}
            className="rounded-md bg-white px-3 py-1.5 text-xs font-medium text-zinc-900 hover:bg-zinc-100"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
