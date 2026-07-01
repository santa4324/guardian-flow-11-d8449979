import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

const KEY = "sentinel:ai-disclaimer-dismissed";

export function AiDisclaimerBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem(KEY) !== "1") setShow(true);
  }, []);
  if (!show) return null;
  return (
    <div className="mb-4 flex items-start gap-3 rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-200/80">
      <AlertTriangle className="mt-[2px] h-3.5 w-3.5 flex-shrink-0" />
      <p className="flex-1 leading-relaxed">
        StackShield detects issues and shows you the exact fix — but AI can make mistakes. Review every
        change before confirming.
      </p>
      <button
        onClick={() => {
          sessionStorage.setItem(KEY, "1");
          setShow(false);
        }}
        className="text-amber-200/60 hover:text-amber-200"
        aria-label="Dismiss"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
