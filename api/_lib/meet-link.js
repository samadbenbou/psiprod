// @ts-check
/** Addresses of PSIPROD Meet: https://psiprod.com/meet/abc-defg-hij */
import crypto from 'node:crypto';

const SITE = 'https://psiprod.com';
const LETTERS = 'abcdefghijkmnopqrstuvwxyz';
const word = (/** @type {number} */ n) => Array.from({ length: n }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');

/** 25^10 possibilities: a code cannot be guessed. */
export const newCode = () => `${word(3)}-${word(4)}-${word(3)}`;
export const isCode = (/** @type {unknown} */ v) => typeof v === 'string' && /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(v);
export const meetUrl = (/** @type {string} */ code) => `${SITE}/meet/${code}`;
