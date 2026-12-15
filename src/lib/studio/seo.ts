// The checks shown as green and amber badges in the studio

export const titleIssue = (title: string) =>
  !title ? "Title missing" : title.length < 30 ? "Title too short" : title.length > 60 ? "Title too long" : null;

export const descriptionIssue = (d: string) =>
  !d ? "Description missing" : d.length < 70 ? "Description too short" : d.length > 160 ? "Description too long" : null;

/**
 * A meta description put together by the code: `more` is added while it fits into what Google shows (160 characters), and
 * a longer one ends at its last whole sentence, or word.
 */
export function fitDescription(text: string, ...more: string[]) {
  let out = text.trim();
  for (const m of more.map((s) => s.trim())) if (m && out.length + 1 + m.length <= 160) out = `${out} ${m}`.trim();
  if (out.length <= 160) return out;
  const sentence = out.slice(0, 161).match(/^[\s\S]*[.!?](?=\s)/)?.[0] ?? "";
  return sentence.length >= 70 ? sentence : `${out.slice(0, 159).replace(/\s+\S*$/, "")}…`;
}

/** "Diving" → "Diving in Dubai"; a name that says Dubai already stays as it is */
export const inDubai = (name: string) => (/dubai/i.test(name) ? name : `${name} in Dubai`);

export const seoIssues = (seo: { title: string; description: string }) =>
  [titleIssue(seo.title), descriptionIssue(seo.description)].filter((x) => x !== null);

const weak = /^(image|photo|picture|img|dsc)?[\s_-]*\d*$|\.(jpe?g|png|webp|avif)$|^(image|photo|picture) of$/i;
export const altIssue = (alt: string) =>
  !alt.trim() ? "Missing" : weak.test(alt.trim()) || alt.trim().length < 5 ? "Too vague" : alt.length > 125 ? "Too long" : null;
