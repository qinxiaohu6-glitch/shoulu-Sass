/** Tags take precedence. For sparse submissions count common subject words rather than promotion terms. */
const generic = new Set(['your','from','with','make','created','create','online','best','free','web','app','tool','tools','fast','easy','can','for','the','and','into','using','that','this','built','more','new','all','are','you','use','any','one','without','help','helps','features','software','platform','product','generator','generate','based','powered','real','time','get','simple','turn','turns','just','how','first','other','its','quickly'])

export function subjectWords(text: string) {
  const terms = text.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? []
  return [...new Set(terms.map(term => term.length > 4 ? term.replace(/s$/, '') : term)
    .filter(term => !generic.has(term)))].slice(0, 18)
}

export function sharedSubjects(words: string[], tags: string[], otherWords: string[], otherTags: string[]) {
  return otherWords.filter(word => words.includes(word)).length +
    3 * otherTags.filter(tag => tags.includes(tag.toLowerCase())).length
}
