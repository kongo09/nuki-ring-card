// A style for elements inside Home Assistant's form. The form nests its
// fields in shadow roots, which a style of the editor does not reach, and it
// builds them as sections are opened. So the style is added to each element
// as it appears.

const MARK = "data-nuki-ring-card";

/**
 * Gives every `tag` element below `root` the style `css`, through all shadow
 * roots, now and whenever the content changes. Returns how to stop that.
 */
export function styleWithin(root: ParentNode & Node, tag: string, css: string): () => void {
  let stopped = false;
  const watched = new WeakSet<Node>();
  const awaited = new Set<string>();
  const again = (): void => {
    if (!stopped) visit(root);
  };
  const observer = new MutationObserver(again);
  const visit = (node: ParentNode & Node): void => {
    if (!watched.has(node)) {
      watched.add(node);
      observer.observe(node, { childList: true, subtree: true });
    }
    for (const element of node.querySelectorAll("*")) {
      const name = element.localName;
      const shadow = element.shadowRoot;
      if (!shadow) {
        // Home Assistant loads some of its fields only when a form needs them.
        // Such an element gets its shadow root later, and nothing reports that.
        if (name.includes("-") && !customElements.get(name) && !awaited.has(name)) {
          awaited.add(name);
          void customElements.whenDefined(name).then(again);
        }
        continue;
      }
      if (name === tag && !shadow.querySelector(`style[${MARK}]`)) {
        const style = document.createElement("style");
        style.setAttribute(MARK, "");
        style.textContent = css;
        shadow.append(style);
      }
      visit(shadow);
    }
  };
  visit(root);
  return () => {
    stopped = true;
    observer.disconnect();
  };
}
