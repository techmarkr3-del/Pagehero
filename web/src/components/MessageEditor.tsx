import { useEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { DRAFT_TOKEN, PERSON_TAGS } from '../lib/format';

export const CHIP = 'whitespace-nowrap rounded bg-brand-100 px-1.5 py-0.5 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200';

const labelOf = (token: string) => PERSON_TAGS.find((t) => token === `{${t.tag}}`)?.label ?? token.slice(2, -1);

function chip(token: string) {
  const el = document.createElement('span');
  el.contentEditable = 'false';
  el.dataset.token = token;
  el.className = CHIP;
  el.textContent = labelOf(token);
  return el;
}

function fill(root: HTMLElement, text: string) {
  root.replaceChildren();
  let at = 0;
  for (const m of text.matchAll(DRAFT_TOKEN)) {
    root.append(text.slice(at, m.index), chip(m[0]));
    at = m.index + m[0].length;
  }
  root.append(text.slice(at));
}

/** Back to plain text. Browsers put new lines in as <br> or <div>. */
function read(root: Node): string {
  let out = '';
  root.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent;
    else if (n instanceof HTMLElement) {
      if (n.dataset.token) out += n.dataset.token;
      else if (n.tagName === 'BR') out += '\n';
      else out += (out && !out.endsWith('\n') ? '\n' : '') + read(n);
    }
  });
  return out.replace(/\u00a0/g, ' ');
}

/** A text box where the name tags sit in the sentence as small labels, so nobody has to read {{1}}. */
export function MessageEditor({ value, onChange, label, placeholder, maxLength }: { value: string; onChange: (v: string) => void; label: string; placeholder: string; maxLength: number }) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  // Where the cursor was last. Until someone has been in the text, a tag goes at the end.
  const caret = useRef<Range | null>(null);

  // Only text that came from elsewhere is drawn again: redrawing while someone types would move their cursor.
  useEffect(() => {
    if (!box.current || shown.current === value) return;
    fill(box.current, value);
    shown.current = value;
    caret.current = null;
  }, [value]);

  useEffect(() => {
    const keep = () => {
      const s = document.getSelection();
      if (s?.rangeCount && box.current?.contains(s.anchorNode) && box.current.contains(s.focusNode)) caret.current = s.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', keep);
    return () => document.removeEventListener('selectionchange', keep);
  }, []);

  const changed = () => {
    // A comma typed after a tag closes up to it: "Hi Alex," and not "Hi Alex ,".
    box.current!.querySelectorAll('[data-token]').forEach((c) => {
      const next = c.nextSibling;
      if (next instanceof Text && /^[ \u00a0][,.!?;:]/.test(next.data)) next.deleteData(0, 1);
    });
    let v = read(box.current!);
    // An emptied box keeps a stray line break, which would hide the hint.
    if (v === '\n') { box.current!.replaceChildren(); v = ''; }
    shown.current = v;
    onChange(v);
  };

  const add = (token: string) => {
    const root = box.current!;
    if (value.length + token.length + 2 > maxLength) return;
    let r = caret.current;
    if (!r || !root.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(root); r.collapse(false); }
    r.deleteContents();
    const side = (from: boolean) => {
      const x = document.createRange();
      x.selectNodeContents(root);
      if (from) x.setStart(r!.endContainer, r!.endOffset); else x.setEnd(r!.startContainer, r!.startOffset);
      return read(x.cloneContents());
    };
    const before = side(false), after = side(true);
    // Room for a word on each side. At the end there is always a space, so the cursor has somewhere to go.
    const space = document.createTextNode(!after || /^[\p{L}\p{N}{]/u.test(after) ? ' ' : '');
    const bits = document.createDocumentFragment();
    bits.append(before && !/\s$/.test(before) ? ' ' : '', chip(token), space);
    r.insertNode(bits);
    root.focus();
    const s = document.getSelection();
    s?.collapse(space, space.length);
    changed();
  };

  return (
    <div className="rounded-xl border border-stone-300 bg-surface transition-colors focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20 dark:border-stone-700 dark:bg-transparent">
      <div className="relative">
        {!value && <p aria-hidden className="muted pointer-events-none absolute inset-x-3 top-2.5 text-sm leading-7">{placeholder}</p>}
        <div ref={box} role="textbox" aria-multiline="true" aria-label={label} contentEditable suppressContentEditableWarning
          className="max-h-64 min-h-28 overflow-y-auto whitespace-pre-wrap break-words px-3 py-2.5 text-sm leading-7 outline-none"
          onInput={changed}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); document.execCommand('insertLineBreak'); } }}
          onDrop={(e) => e.preventDefault()}
          onPaste={(e) => {
            // Text only, without the colours and fonts of the page it was copied from.
            e.preventDefault();
            const p = document.createElement('p');
            p.textContent = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').slice(0, Math.max(0, maxLength - value.length));
            document.execCommand('insertHTML', false, p.innerHTML.replace(/\n/g, '<br>'));
          }} />
      </div>
      <div className="flex flex-wrap items-center border-t border-stone-200 p-1.5 sm:gap-1 dark:border-stone-700">
        {PERSON_TAGS.map((t) => (
          <button key={t.tag} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(`{${t.tag}}`)}
            className="flex items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-brand-600 sm:px-2 dark:text-stone-300 dark:hover:bg-stone-800"><Plus className="h-3 w-3" />{t.label}</button>
        ))}
      </div>
    </div>
  );
}
