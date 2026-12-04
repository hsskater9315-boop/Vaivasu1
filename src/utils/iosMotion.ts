import type { Transition } from 'motion/react';

/** Apple iOS standard presentation & push deceleration curve */
export const IOS_EASE = [0.32, 0.72, 0, 1] as const;

/** Snappy iOS spring for switches, segmented controls, reaction chips, and popovers */
export const IOS_SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 36,
  mass: 0.8,
};

/** Fluid iOS spring for sheets, dialogs, and cards */
export const IOS_SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 390,
  damping: 34,
  mass: 0.88,
};

/** Tactile iMessage-style spring for message bubbles, reply bars, and stickers */
export const IOS_SPRING_BUBBLE: Transition = {
  type: 'spring',
  stiffness: 430,
  damping: 32,
  mass: 0.78,
};

/** Edge-swipe drawer spring for mobile sidebar */
export const IOS_SPRING_DRAWER: Transition = {
  type: 'spring',
  stiffness: 410,
  damping: 38,
  mass: 0.9,
};

/** Responsive keypad & PIN dot spring */
export const IOS_SPRING_PIN: Transition = {
  type: 'spring',
  stiffness: 560,
  damping: 30,
  mass: 0.72,
};

/** Backdrop scrim transition synced with iOS sheet curves */
export const IOS_BACKDROP_TRANSITION: Transition = {
  duration: 0.22,
  ease: IOS_EASE,
};

/** Subtle iOS press feedback for buttons */
export const IOS_TAP_BUTTON = {
  scale: 0.96,
  transition: { duration: 0.08, ease: IOS_EASE },
} as const;

/** Gentle press feedback for list rows and cards */
export const IOS_TAP_ROW = {
  scale: 0.985,
  transition: { duration: 0.08, ease: IOS_EASE },
} as const;
