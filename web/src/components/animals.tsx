import tiger from '../assets/avatars/tiger.webp';
import cat from '../assets/avatars/cat.webp';
import monkey from '../assets/avatars/monkey.webp';
import fox from '../assets/avatars/fox.webp';
import rabbit from '../assets/avatars/rabbit.webp';
import elephant from '../assets/avatars/elephant.webp';
import panda from '../assets/avatars/panda.webp';
import dog from '../assets/avatars/dog.webp';
import koala from '../assets/avatars/koala.webp';
import penguin from '../assets/avatars/penguin.webp';

// Literal class names, so Tailwind keeps them.
export const ROLE_COLOR: Record<string, { soft: string; solid: string }> = {
  gray: { soft: 'bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200', solid: 'bg-stone-200 dark:bg-stone-600' },
  black: { soft: 'bg-stone-900 text-white', solid: 'bg-stone-950' },
  white: { soft: 'bg-white text-stone-700 ring-1 ring-inset ring-stone-200', solid: 'bg-white ring-1 ring-inset ring-stone-300' },
  stone: { soft: 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300', solid: 'bg-stone-500' },
  blue: { soft: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300', solid: 'bg-blue-500' },
  emerald: { soft: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', solid: 'bg-emerald-500' },
  amber: { soft: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', solid: 'bg-amber-500' },
  rose: { soft: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', solid: 'bg-rose-500' },
  violet: { soft: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300', solid: 'bg-violet-500' },
  cyan: { soft: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300', solid: 'bg-cyan-500' },
  orange: { soft: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300', solid: 'bg-orange-500' },
  pink: { soft: 'bg-pink-100 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300', solid: 'bg-pink-400' },
};
/** The animal avatars roles and people can use. Older roles may still carry an icon instead. */
export const ANIMALS: Record<string, string> = { tiger, cat, monkey, fox, rabbit, elephant, panda, dog, koala, penguin };
export const ANIMAL_KEYS = Object.keys(ANIMALS);
export const COLOR_KEYS = Object.keys(ROLE_COLOR);

/** A person's avatar is either a photo (data URL) or "animal:<animal>:<color>". */
export function parseAnimal(src?: string | null): { animal: string; color: string } | null {
  const m = src?.match(/^animal:([a-z]+):([a-z]+)$/);
  return m && ANIMALS[m[1]] ? { animal: m[1], color: ROLE_COLOR[m[2]] ? m[2] : 'gray' } : null;
}

export function AnimalAvatar({ animal, color, size }: { animal: string; color: string; size: number }) {
  return (
    <span className={`relative inline-block shrink-0 overflow-hidden rounded-full align-middle ${(ROLE_COLOR[color] ?? ROLE_COLOR.gray).solid}`} style={{ width: size, height: size }}>
      <img src={ANIMALS[animal]} alt="" draggable={false} className="absolute inset-x-0 -bottom-[4%] h-[96%] w-full object-contain object-bottom" />
    </span>
  );
}
