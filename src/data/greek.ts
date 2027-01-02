/** Greek letters into English ones, the way Greece spells its own signs and passports (ELOT 743): "Εξάρχεια" → "Exarcheia". */
// prettier-ignore
const ONE: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o',
  π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
};
const same = (from: string, to: string) =>
  from[0] === from[0].toLowerCase() ? to : from.length > 1 && from === from.toUpperCase() ? to.toUpperCase() : to[0].toUpperCase() + to.slice(1);

/**
 * Anything that isn't Greek is left as it was.
 * shortcut: phones in English sometimes spell a neighbourhood another way ("Pangrati" for "Pagkrati"), and those stay two
 * areas. List the pairs when they turn up.
 */
export const latin = (s: string) =>
  !/[\u0370-\u03ff]/.test(s)
    ? s
    : s
        .normalize('NFD') // an accent on the first vowel, or dots on the second, means the two are said apart
        .replace(/([αεη])υ(?!\u0308)(?=\u0301?([θκξπσςτφχψ]|[^\p{L}\u0301]|$))/giu, (two: string, v: string) => same(two, `${ONE[v.toLowerCase()]}f`))
        .replace(/([αεη])υ(?!\u0308)/giu, (two: string, v: string) => same(two, `${ONE[v.toLowerCase()]}v`))
        .replace(/ου(?!\u0308)/giu, (v) => same(v, 'ou'))
        .replace(/(?<!\p{L}\p{M}*)μπ/giu, (v) => same(v, 'b'))
        .replace(/γ(?=[γξχ])/giu, (v) => same(v, 'n'))
        .replace(/[α-ω]/giu, (c) => same(c, ONE[c.toLowerCase()] ?? c))
        .replace(/[\u0301\u0308]/g, '')
        .normalize('NFC');
