/*
  A short fingerprint of a piece of text: enough to tell "the same as last
  time". The Sticker Club page and the server both use it, so that a save
  can say "the drawing you already have" instead of sending it again.
  Not a secure hash, and not used as one.
*/
export function cardMark(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}
