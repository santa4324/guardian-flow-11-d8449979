import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Bot, ImagePlus, Loader2, Send, Shield, Sparkles } from "lucide-react";
import { prepareChatKnowledge, sendChatMessage } from "@/lib/chat.functions";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({ meta: [{ title: "StackShield Assistant" }] }),
  component: ChatPage,
});

type Message = { role: "user" | "assistant"; content: string };
type Selection = { x: number; y: number; width: number; height: number };
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function ChatPage() {
  const prepare = useServerFn(prepareChatKnowledge);
  const send = useServerFn(sendChatMessage);
  const [prepared, setPrepared] = useState(false);
  const [status, setStatus] = useState("Preparing StackShield knowledge…");
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState("");
  const [image, setImage] = useState<string | undefined>();
  const [selection, setSelection] = useState<Selection | undefined>();
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const selectionBoxRef = useRef<HTMLDivElement>(null);
  const [selectionNote, setSelectionNote] = useState("");

  useEffect(() => {
    prepare({})
      .then((result) => {
        setPrepared(result.ready);
        setStatus(
          result.ready
            ? `${result.documents} knowledge documents prepared`
            : "Add Markdown knowledge files to enable the assistant",
        );
      })
      .catch(() => setStatus("Could not prepare knowledge files"));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!prepared || !prompt.trim() || busy) return;
    const user: Message = { role: "user", content: prompt.trim() };
    setMessages((items) => [...items, user]);
    setPrompt("");
    setBusy(true);
    try {
      const result = await send({ data: { messages: [...messages, user], imageDataUrl: image } });
      if (!result.ok) throw new Error("The assistant could not answer.");
      setMessages((items) => [...items, { role: "assistant", content: result.content }]);
      setImage(undefined);
      setSelection(undefined);
    } catch (error: any) {
      setMessages((items) => [
        ...items,
        { role: "assistant", content: error?.message ?? "The assistant could not answer." },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function attachImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    // `accept` only guides the picker; validate before reading so a manually
    // crafted file-selection event cannot send arbitrary data to the provider.
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setSelectionNote("Attach a PNG, JPEG, WEBP, GIF, or AVIF image.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setSelectionNote("Images must be 4 MB or smaller.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImage(String(reader.result));
      setSelection(undefined);
    };
    reader.readAsDataURL(file);
  }

  async function captureScreen() {
    if (!navigator.mediaDevices?.getDisplayMedia) return;
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const video = document.createElement("video");
    video.srcObject = stream;
    await video.play();
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    stream.getTracks().forEach((track) => track.stop());
    setImage(canvas.toDataURL("image/png"));
    setSelection(undefined);
  }

  function pointerPosition(event: React.PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(bounds.width, event.clientX - bounds.left)),
      y: Math.max(0, Math.min(bounds.height, event.clientY - bounds.top)),
    };
  }

  function beginSelection(event: React.PointerEvent<HTMLDivElement>) {
    if (!image) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragStart(pointerPosition(event));
    setSelection(undefined);
  }

  function updateSelection(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragStart) return;
    const point = pointerPosition(event);
    setSelection({
      x: Math.min(dragStart.x, point.x),
      y: Math.min(dragStart.y, point.y),
      width: Math.abs(point.x - dragStart.x),
      height: Math.abs(point.y - dragStart.y),
    });
  }

  /**
   * Crop the current selection out of the attached screenshot.
   *
   * Shared by the pointer handler and the keyboard path (Enter) so both
   * produce identical output. Bounds come from the container, which is the
   * same element for both input methods.
   */
  function cropSelection() {
    const source = imageRef.current;
    const container = selectionBoxRef.current;
    if (!selection || !source?.naturalWidth || !source.naturalHeight || !container) return;
    const bounds = container.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const scaleX = source.naturalWidth / bounds.width;
    const scaleY = source.naturalHeight / bounds.height;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(selection.width * scaleX);
    canvas.height = Math.round(selection.height * scaleY);
    canvas
      .getContext("2d")
      ?.drawImage(
        source,
        Math.round(selection.x * scaleX),
        Math.round(selection.y * scaleY),
        canvas.width,
        canvas.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    setImage(canvas.toDataURL("image/png"));
    setSelection(undefined);
    setDragStart(undefined);
    setSelectionNote("Crop applied. The attached screenshot has been updated.");
  }

  function finishSelection() {
    if (!dragStart || !selection || selection.width < 8 || selection.height < 8) {
      setDragStart(undefined);
      return;
    }
    cropSelection();
  }

  /**
   * Arrow-key equivalent of dragging a crop box. Without this, selecting an
   * area of the screenshot required a pointer, so keyboard and switch users
   * could only ever send the whole image.
   */
  function handleSelectionKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!image) return;
    const container = selectionBoxRef.current;
    if (!container) return;
    const bounds = container.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;

    if (event.key === "Escape") {
      event.preventDefault();
      setSelection(undefined);
      setDragStart(undefined);
      setSelectionNote("Selection cleared. The whole screenshot will be sent.");
      return;
    }
    if (event.key === "Enter") {
      if (!selection) return;
      event.preventDefault();
      cropSelection();
      return;
    }

    const step = event.shiftKey ? 16 : 24;
    const start = selection ?? {
      x: Math.round(bounds.width * 0.1),
      y: Math.round(bounds.height * 0.1),
      width: Math.round(bounds.width * 0.8),
      height: Math.round(bounds.height * 0.8),
    };
    const next = { ...start };

    switch (event.key) {
      case "ArrowLeft":
        if (event.shiftKey) next.width = Math.max(24, start.width - step);
        else next.x = Math.max(0, start.x - step);
        break;
      case "ArrowRight":
        if (event.shiftKey) next.width = Math.min(bounds.width - next.x, start.width + step);
        else next.x = Math.min(bounds.width - start.width, start.x + step);
        break;
      case "ArrowUp":
        if (event.shiftKey) next.height = Math.max(24, start.height - step);
        else next.y = Math.max(0, start.y - step);
        break;
      case "ArrowDown":
        if (event.shiftKey) next.height = Math.min(bounds.height - next.y, start.height + step);
        else next.y = Math.min(bounds.height - start.height, start.y + step);
        break;
      default:
        return;
    }

    event.preventDefault();
    setSelection(next);
    setSelectionNote(
      `Selection is ${Math.round((next.width / bounds.width) * 100)} percent wide and ${Math.round(
        (next.height / bounds.height) * 100,
      )} percent tall, starting ${Math.round(
        (next.x / bounds.width) * 100,
      )} percent from the left and ${Math.round((next.y / bounds.height) * 100)} percent from the top. Press Enter to crop, Escape to clear.`,
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/10 px-6 py-4">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <Link
            to="/scan"
            className="inline-flex items-center gap-2 text-sm text-zinc-300 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to scan
          </Link>
          <div className="inline-flex items-center gap-2 text-sm">
            <Shield className="h-4 w-4 text-emerald-400" /> StackShield Assistant
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-6 py-8">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Security assistant</h1>
            <p className="mt-1 text-sm text-zinc-400">
              Ask about security, code quality, or your connected projects.
            </p>
          </div>
          <div role="status" className="text-right text-xs text-zinc-400">
            <Sparkles className="mb-1 inline h-3 w-3 text-emerald-400" /> {status}
          </div>
        </div>
        <div
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          aria-label="Conversation"
          className="flex-1 space-y-4 rounded-lg border border-white/10 bg-zinc-900/30 p-5"
        >
          {messages.length === 0 && (
            <div className="flex min-h-[280px] items-center justify-center text-center text-sm text-zinc-400">
              <div>
                <Bot className="mx-auto mb-3 h-8 w-8 text-emerald-400" />
                {prepared
                  ? "Your prepared StackShield assistant is ready."
                  : "The assistant is preparing its knowledge."}
              </div>
            </div>
          )}
          {messages.map((message, index) => (
            <div
              key={`${message.role}-${index}`}
              className={`max-w-3xl whitespace-pre-wrap rounded-lg px-4 py-3 text-sm ${message.role === "user" ? "ml-auto bg-emerald-500/15 text-emerald-50" : "bg-white/5 text-zinc-200"}`}
            >
              {message.content}
            </div>
          ))}
          {image && (
            <div className="space-y-2 text-xs text-emerald-300">
              <div>
                Screenshot attached. Drag over the area you want StackShield to inspect, or leave it
                whole.
              </div>
              <p id="screenshot-selection-help" className="text-zinc-300">
                Keyboard: focus the screenshot and use the arrow keys to move the selection. Hold
                Shift with an arrow key to resize it, press Enter to crop, or Escape to clear.
              </p>
              <div
                ref={selectionBoxRef}
                role="application"
                tabIndex={0}
                aria-label="Screenshot selection"
                aria-describedby="screenshot-selection-help"
                className="relative max-h-72 max-w-full touch-none overflow-hidden rounded-md border border-emerald-400/30 bg-black/30"
                onPointerDown={beginSelection}
                onPointerMove={updateSelection}
                onPointerUp={finishSelection}
                onKeyDown={handleSelectionKeyDown}
              >
                <img
                  ref={imageRef}
                  src={image}
                  alt="Attached code or project screenshot"
                  className="block max-h-72 max-w-full select-none object-contain"
                  draggable={false}
                />
                {selection && (
                  <div
                    className="pointer-events-none absolute border-2 border-emerald-300 bg-emerald-300/15"
                    style={{
                      left: selection.x,
                      top: selection.y,
                      width: selection.width,
                      height: selection.height,
                    }}
                  />
                )}
              </div>
              <p className="sr-only" aria-live="polite">
                {selectionNote}
              </p>
              {selection && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={cropSelection}
                    className="rounded-md border border-emerald-400/40 px-2 py-1 text-[11px] text-emerald-200 hover:bg-emerald-400/10"
                  >
                    Crop to selection
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelection(undefined);
                      setSelectionNote("Selection cleared. The whole screenshot will be sent.");
                    }}
                    className="rounded-md border border-white/15 px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/5"
                  >
                    Clear selection
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        <form
          onSubmit={submit}
          className="mt-4 flex items-end gap-2 rounded-lg border border-white/10 bg-zinc-900/60 p-3"
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
            onChange={attachImage}
            className="hidden"
          />
          <button
            type="button"
            title="Attach screenshot"
            aria-label="Attach a screenshot"
            onClick={() => fileRef.current?.click()}
            className="rounded-md p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Capture a screen with browser permission"
            aria-label="Capture your screen"
            onClick={() => captureScreen().catch(() => undefined)}
            className="rounded-md p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
          >
            <Shield className="h-4 w-4" aria-hidden="true" />
          </button>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={!prepared || busy}
            aria-label="Ask StackShield"
            placeholder={prepared ? "Ask StackShield…" : "Preparing knowledge…"}
            rows={2}
            className="min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-zinc-400"
          />
          <button
            type="submit"
            aria-label="Send message"
            aria-busy={busy}
            disabled={!prepared || busy || !prompt.trim()}
            className="rounded-md bg-emerald-500 p-2 text-emerald-950 disabled:opacity-40"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </form>
      </main>
    </div>
  );
}
