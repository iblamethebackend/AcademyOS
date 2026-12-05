/**
 * First letter of each of the first `max` words in a name, for avatars and monograms.
 * Words are split on `separator` (whitespace by default); empty words are ignored.
 */
export function nameInitials(name:string,{max=2,upper=true,separator=/\s+/}:{max?:number;upper?:boolean;separator?:RegExp}={}) {
  const letters=name.trim().split(separator).filter(Boolean).slice(0,max).map(word=>word[0]).join('');
  return upper?letters.toUpperCase():letters;
}
