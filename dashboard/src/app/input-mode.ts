/**
 * Marks <html data-input="pointer"> while the reader uses a mouse, pen or
 * touch, and clears it when they press Tab or an arrow key. global.css hides
 * the focus ring in pointer mode. Unmarked is the default, so the ring shows
 * for keyboard users from the first Tab.
 */
export function trackInputMode(doc: Document = document): () => void {
  const root = doc.documentElement;
  const onPointer = () => root.setAttribute("data-input", "pointer");
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Tab" || e.key.startsWith("Arrow")) root.removeAttribute("data-input");
  };
  doc.addEventListener("pointerdown", onPointer, true);
  doc.addEventListener("keydown", onKey, true);
  return () => {
    doc.removeEventListener("pointerdown", onPointer, true);
    doc.removeEventListener("keydown", onKey, true);
  };
}
