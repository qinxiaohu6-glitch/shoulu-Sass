import type { Tool } from '../types/catalog.ts'

// Editorial notes checked against the linked publishers on 2026-12-16.
// Bind each note to the publisher too. Reusing a slug must not transfer claims.
const sets = [
  ['removevideobg', 'removevideobg.com', 'Do you need a transparent video, a clean still or a way to remove text from footage?', [
    ['removevideobg-net','removevideobg.net','Transparent video','Free to start','Initial cutout','Choose this for a video layer. Export a transparent WebM if your editor supports alpha, or use a solid background for a simpler handoff.'],
    ['shopcutout','shopcutout.com','Product photos','Free tools','Photo cutouts','For a catalog shoot, use a still instead of processing an entire clip. Export a transparent PNG for layouts or white backgrounds for a storefront.'],
    ['removetext-video','removetext.video','Text removal','Credits','Check the selected clip','If a caption is the distraction, mark the text region and keep the scene around it. A subject cutout would discard the background you want to keep.'],
    ['aiphotofix','ai-photo-fix.com','Photo repair','Credits','30 signup credits','Choose this when a still also needs enhancement. Check the credit cost of each edit before running a sequence of background and repair operations.'],
  ]],
  ['audio-cleaner','audiocleaner.io','Decide whether the problem is noise, inconsistent volume, a backing track or playback speed.',[
    ['vidnoiseremover','vidnoiseremover.com','Video dialogue','Free tools','Noise removal without signup','Start here for wind or street noise in a video. Check a spoken passage and a pause to hear whether the voice stays natural after processing.'],
    ['louderkit','louderkit.com','Quiet recordings','Free tools','Audio boost','When a recording is clear but quiet, compare the boosted preview against the original. Normalizing the volume solves a different problem from removing hiss.'],
    ['audio-studio-ai','audiostudioai.com','Multilingual video','Credits','25 signup credits','If the next step is a translated voice track, plan around the length of the recording and the number of languages. Each language consumes its own credits.'],
    ['pitch-tempo','pitch-tempo.online','Music practice','Free tools','Key and BPM lookup','A musician learning a phrase can find its key and adjust playback speed. Use the preview to check the change before exporting the practice track.'],
  ]],
  ['nano-banana-3','nanobanana-3ai.com','Compare reference-based image workflows, product photography and model selection before buying credits.',[
    ['imgdesk','imgdesk.org','Visual references','See site','Not confirmed','Start from an example portrait or product image when you know the style but have trouble describing it. Replace the example with your own reference before refining the brief.'],
    ['inkroom-ai','inkroom.ai','Product workflows','Credits','Subject to eligibility','Choose the web editor for a single product image, or evaluate API and MCP access for repeated catalog work. Compare the credit estimate before selecting a model.'],
    ['sugarcube','sugarcube.art','Image and motion','Mixed','Four browser tools','Consider this for an asset that needs a still and a motion treatment. Compare available image and video models separately. Free browser tools do not imply free model runs.'],
    ['myenhancer','myenhancer.com','Photo enhancement','Credits','Daily standard credits','If you already have the shot, enhance a single photo and inspect the before-and-after view. Check eligibility for the standard task before trying another edit.'],
  ]],
  ['ai-meme-video','aimemevideo.org','Compare the template, length, export quality and credit cost of turning photos into short clips.',[
    ['hypemigo','hypemigo.com','Meme templates','Credits','Check current balance','For a watermark-free MP4, compare 480p and 720p before rendering. The publisher lists the same 20-credit cost for both resolutions.'],
    ['fancy-cafe-ai','aifancycafe.video','Café scene','Paid video','Photo previews only','Choose a preset café scene if the joke depends on the setting. Preview the photos first, as generating the 15-second video requires purchased credits.'],
    ['reelboop','reelboop.com','Template selection','Credits','Check current balance','Test the template against your source photo before choosing a credit pack. A solo portrait and a two-person scene need different starting compositions.'],
    ['picvideo','picvideo.net','Photo animation','Free to start','Account required','For a clip built around one memory, try photo animation with sound. Check how the subject moves before committing to a particular template.'],
  ]],
] as const

export const toolTopics = new Set<string>(sets.map(row => row[0]))
export function comparisonSets(tools: Pick<Tool, 'slug' | 'name_en' | 'url'>[]) {
  const bySlug = new Map(tools.map(t => [t.slug, t]))
  function resolve(slug: string, host: string) {
    const t = bySlug.get(slug)
    if (!t) return
    try {
      if (new URL(t.url).hostname.replace(/^www\./, '') === host) return { slug, name: t.name_en }
    } catch { return }
  }
  return sets.flatMap(([slug, host, intro, selections]) => {
    const subject = resolve(slug, host)
    if (!subject) return []
    const rows = selections.flatMap(([id, domain, benefit, model, allowance, analysis]) => {
      const item = resolve(id, domain)
      return item ? [{ ...item, benefit, model, allowance, analysis }] : []
    })
    return rows.length >= 3 ? [{ subject, intro, rows }] : []
  })
}
