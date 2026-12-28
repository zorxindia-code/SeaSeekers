import type { MetadataRoute } from "next";
import { publishedCategories } from "@/lib/server/categories";
import { getPosts, getSite, siteUrl } from "@/lib/server/site";
import { tourSlug, toursOf } from "@/lib/tours";
import { POLICIES_UPDATED, POLICY_PATHS } from "@/lib/policies";
import { servicePages, servicesHref, servicesOf } from "@/lib/services";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [site, posts, categories] = await Promise.all([getSite(), getPosts(), publishedCategories()]);
  const shown = (key: "home.seo" | "services.seo" | "blog.seo") => !site.content[key].noindex;
  return [
    ...(shown("home.seo") ? [{ url: siteUrl("/") }] : []),
    ...(shown("services.seo") ? Array.from({ length: servicePages(site) }, (_, i) => ({ url: siteUrl(servicesHref(i + 1)) })) : []),
    ...servicesOf(site).map((s) => ({ url: siteUrl(`/yachts/${s.slug}`) })),
    ...categories.map((c) => ({ url: siteUrl(`/services/${c.slug}`) })),
    ...toursOf(site).map((t) => ({ url: siteUrl(`/tours/${tourSlug(t.name)}`) })),
    ...(posts.length && shown("blog.seo") ? [{ url: siteUrl("/blog"), lastModified: posts[0].publishedAt }] : []),
    ...POLICY_PATHS.map((p) => ({ url: siteUrl(`/${p}`), lastModified: POLICIES_UPDATED })),
    ...posts.map((p) => ({ url: siteUrl(`/blog/${p.slug}`), lastModified: p.publishedAt })),
  ];
}
