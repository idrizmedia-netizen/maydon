// Brauzerda sahifa matnini lotindan kirillga o'giradi va qaytaradi (components/ScriptToggle.tsx ishlatadi).
// Ko'rinadigan matn tugunlari va placeholder/title/aria-label/alt atributlari o'giriladi; kod, kiritish maydonlari
// va data-no-translit belgilangan joylar tegilmaydi. Asl matn eslab qolinadi, shuning uchun lotinga qaytish aniq.
// MutationObserver yangi chiqqan (sahifa almashganda, izoh qo'shilganda) matnlarni ham darhol o'giradi.

import { latinToCyrillic } from "./translit";

const SKIP = "script,style,noscript,code,pre,textarea,input,select,[data-no-translit],[contenteditable='true']";
// Atributlar (placeholder kabi) kiritish maydonlarida ham o'giriladi; faqat kod va belgilangan joylar tegilmaydi.
const SKIP_ATTR = "script,style,code,pre,[data-no-translit],[contenteditable='true']";
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const ATTR_SELECTOR = ATTRS.map((a) => `[${a}]`).join(",");

type Rec = { orig: string; conv: string };
const textRec = new WeakMap<Node, Rec>();
const attrRec = new WeakMap<Element, Record<string, Rec>>();

let bodyObserver: MutationObserver | null = null;
let headObserver: MutationObserver | null = null;
let origTitle = "";
let convTitle = "";

function skipped(node: Node): boolean {
  const el = node instanceof Element ? node : node.parentElement;
  return !el || Boolean(el.closest(SKIP));
}

function convertText(node: Text) {
  const cur = node.nodeValue ?? "";
  const rec = textRec.get(node);
  if (rec && rec.conv === cur) return; // allaqachon o'girilgan (o'zimiz yozgan qiymat)
  if (skipped(node)) return;
  const conv = latinToCyrillic(cur);
  if (conv === cur) {
    textRec.delete(node);
    return;
  }
  textRec.set(node, { orig: cur, conv });
  node.nodeValue = conv;
}

function convertAttrs(el: Element) {
  if (el.closest(SKIP_ATTR)) return;
  let recs = attrRec.get(el);
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v === null) continue;
    if (recs?.[a]?.conv === v) continue;
    const conv = latinToCyrillic(v);
    if (conv === v) {
      if (recs) delete recs[a];
      continue;
    }
    recs = recs ?? {};
    recs[a] = { orig: v, conv };
    attrRec.set(el, recs);
    el.setAttribute(a, conv);
  }
}

function convertTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    convertText(root as Text);
    return;
  }
  if (!(root instanceof Element)) return;
  convertAttrs(root);
  root.querySelectorAll(ATTR_SELECTOR).forEach(convertAttrs);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  nodes.forEach(convertText);
}

function syncTitle() {
  const t = document.title;
  if (t === convTitle) return;
  origTitle = t;
  convTitle = latinToCyrillic(t);
  if (convTitle !== t) document.title = convTitle;
  else convTitle = "";
}

export function enableCyrillic() {
  if (bodyObserver) return;
  convertTree(document.body);
  syncTitle();

  bodyObserver = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "characterData") convertText(r.target as Text);
      else if (r.type === "childList") r.addedNodes.forEach((n) => convertTree(n));
      else if (r.type === "attributes") convertAttrs(r.target as Element);
    }
  });
  bodyObserver.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  });

  headObserver = new MutationObserver(syncTitle);
  headObserver.observe(document.head, { subtree: true, childList: true, characterData: true });
}

export function disableCyrillic() {
  bodyObserver?.disconnect();
  headObserver?.disconnect();
  bodyObserver = null;
  headObserver = null;

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const rec = textRec.get(n);
    if (rec && n.nodeValue === rec.conv) n.nodeValue = rec.orig;
    textRec.delete(n);
  }
  document.body.querySelectorAll(ATTR_SELECTOR).forEach((el) => {
    const recs = attrRec.get(el);
    if (!recs) return;
    for (const [a, rec] of Object.entries(recs)) if (el.getAttribute(a) === rec.conv) el.setAttribute(a, rec.orig);
    attrRec.delete(el);
  });
  if (convTitle && document.title === convTitle) document.title = origTitle;
  origTitle = "";
  convTitle = "";
}
