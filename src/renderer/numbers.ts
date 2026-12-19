/** Explains why a number can't be saved yet, including the common mix-up of typing it into the name field. */
export function numberHint(number: string, label: string) {
  const digits = number.replace(/\D/g, '');
  if (digits.length > 15) return 'That is too long for a phone number.';
  if (digits.length >= 7) return 'Saved as +' + digits + '.';
  if (/^[\d\s()+-]{7,}$/.test(label.trim())) return 'The number is in the Name field. Put the full number, with country code, in Phone number.';
  if (digits.length) return 'Type the whole number with its country code, for example 91 98765 43210.';
  return 'Digits only are kept, so spaces, dashes and + are fine.';
}
