import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import type { EmojiClickData } from 'emoji-picker-react';
import { Spinner } from './ui';

/** The full emoji set (every category, skin tones, search) loads only when someone opens a picker. */
const Picker = lazy(() => import('emoji-picker-react'));

/** Messenger's quick reactions. */
export const QUICK_REACTIONS = ['❤️', '😆', '😮', '😢', '😠', '👍'];

const isDark = () => document.documentElement.classList.contains('dark');

export function EmojiPicker({ onPick, height = 400, width = 340 }: { onPick: (emoji: string) => void; height?: number; width?: number | string }) {
  return (
    <Suspense fallback={<div style={{ height, width }} className="grid place-items-center"><Spinner /></div>}>
      <Picker onEmojiClick={(e: EmojiClickData) => onPick(e.emoji)} emojiStyle={'native' as any} colorScheme={isDark() ? 'dark' as any : 'light' as any}
        height={height} width={width} lazyLoadEmojis previewConfig={{ showPreview: false }} searchPlaceholder="Search emoji" autoFocusSearch={false} />
    </Suspense>
  );
}

/** Closes a floating panel on Escape or a press outside it. */
export function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    // Next tick, so the press that opened the panel does not close it again.
    const t = setTimeout(() => document.addEventListener('pointerdown', down), 0);
    window.addEventListener('keydown', key);
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key); };
  }, [open]);
  return ref;
}

/** Messenger's reaction bar: six quick reactions and a plus for every other emoji. Picking the current reaction removes it. */
export function ReactionBar({ current, onPick, onMore, align }: { current?: string | null; onPick: (emoji: string | null) => void; onMore: () => void; align: 'left' | 'right' }) {
  return (
    <div role="menu" aria-label="React" className={`absolute bottom-full z-30 mb-1.5 flex items-center gap-0.5 rounded-full border border-stone-200 bg-white p-1 shadow-lg dark:border-stone-700 dark:bg-stone-800 ${align === 'right' ? 'right-0' : 'left-0'}`}>
      {QUICK_REACTIONS.map((e) => (
        <button key={e} role="menuitem" onClick={() => onPick(current === e ? null : e)} title={current === e ? 'Remove reaction' : `React ${e}`} aria-label={current === e ? 'Remove reaction' : `React ${e}`}
          className={`grid h-9 w-9 place-items-center rounded-full text-[22px] leading-none transition-transform hover:scale-125 ${current === e ? 'bg-stone-200 dark:bg-stone-700' : ''}`}>{e}</button>
      ))}
      <button role="menuitem" onClick={onMore} title="More emoji" aria-label="More emoji" className="grid h-9 w-9 place-items-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-700 dark:text-stone-200 dark:hover:bg-stone-600"><Plus className="h-4 w-4" /></button>
    </div>
  );
}

/** The reactions under a bubble. Pressing your own reaction removes it. */
export function ReactionBadges({ customer, page, customerName, align, onRemoveMine }: { customer?: string | null; page?: string | null; customerName: string; align: 'left' | 'right'; onRemoveMine?: () => void }) {
  if (!customer && !page) return null;
  const same = customer && page && customer === page;
  const title = [customer && `${customerName} reacted ${customer}`, page && `Your Page reacted ${page}`].filter(Boolean).join('\n');
  return (
    <div className={`relative z-10 -mt-2.5 flex ${align === 'right' ? 'justify-end pr-2' : 'pl-2'}`}>
      <button type="button" onClick={page ? onRemoveMine : undefined} disabled={!page || !onRemoveMine} title={page && onRemoveMine ? `${title}\nPress to remove yours` : title}
        className="flex h-6 items-center gap-0.5 rounded-full border border-stone-200 bg-white px-1.5 text-sm leading-none shadow-sm enabled:hover:bg-stone-50 disabled:cursor-default dark:border-stone-700 dark:bg-stone-800">
        {same ? <>{customer}<span className="ml-0.5 text-[11px] text-stone-500">2</span></> : <>{customer && <span>{customer}</span>}{page && <span>{page}</span>}</>}
      </button>
    </div>
  );
}

/** A message that is only one to three emoji shows big and without a bubble, as in Messenger. */
export function isEmojiOnly(text?: string | null) {
  if (!text) return false;
  const t = text.trim();
  if (!t || t.length > 24) return false;
  if (!/^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\uFE0F|\u200D|\s)+$/u.test(t)) return false;
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new (Intl as any).Segmenter(undefined, { granularity: 'grapheme' }).segment(t.replace(/\s/g, ''))].length : 1;
  return seg >= 1 && seg <= 3 && /\p{Extended_Pictographic}/u.test(t);
}

/** "Replying to …" strip above the composer. */
export function ReplyingTo({ who, body, onCancel }: { who: string; body: ReactNode; onCancel: () => void }) {
  return (
    <div className="mb-2 flex items-start gap-2 rounded-xl border-l-4 border-brand-500 bg-stone-100 px-3 py-2 text-sm dark:bg-stone-800">
      <div className="min-w-0 flex-1"><p className="text-xs font-semibold">Replying to {who}</p><p className="muted truncate">{body}</p></div>
      <button onClick={onCancel} title="Cancel reply" aria-label="Cancel reply" className="rounded-full p-1 text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-700"><X className="h-4 w-4" /></button>
    </div>
  );
}
