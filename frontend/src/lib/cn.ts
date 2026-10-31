import { clsx, type ClassValue } from 'clsx';

/** Conditional class names without string concatenation noise. */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
