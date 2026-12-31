type MetadataInput = {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
  image?: string | null;
};

function setMeta(selector: string, attribute: "name" | "property", key: string, content: string | null) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!content) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = content;
}

export function setPublicMetadata(input: MetadataInput) {
  if (typeof document === "undefined") return;
  document.title = input.title;
  setMeta('meta[name="description"]', "name", "description", input.description);
  setMeta('meta[property="og:site_name"]', "property", "og:site_name", "VOZ ATIVA — Jornalismo local");
  setMeta('meta[property="og:type"]', "property", "og:type", input.type ?? "website");
  setMeta('meta[property="og:title"]', "property", "og:title", input.title);
  setMeta('meta[property="og:description"]', "property", "og:description", input.description);

  const configuredOrigin = document.head
    .querySelector<HTMLMetaElement>('meta[name="app-public-origin"]')
    ?.content;
  let canonical: string | null = null;
  try {
    if (configuredOrigin) canonical = new URL(input.path, configuredOrigin).toString();
  } catch {
    canonical = null;
  }
  let canonicalLink = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) {
    if (!canonicalLink) {
      canonicalLink = document.createElement("link");
      canonicalLink.rel = "canonical";
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonical;
  } else {
    canonicalLink?.remove();
  }
  setMeta('meta[property="og:url"]', "property", "og:url", canonical);

  const imageUrl = input.image && configuredOrigin
    ? new URL(input.image, configuredOrigin).toString()
    : null;
  setMeta('meta[property="og:image"]', "property", "og:image", imageUrl);
  setMeta('meta[name="twitter:card"]', "name", "twitter:card", imageUrl ? "summary_large_image" : "summary");
  setMeta('meta[name="twitter:title"]', "name", "twitter:title", input.title);
  setMeta('meta[name="twitter:description"]', "name", "twitter:description", input.description);
  setMeta('meta[name="twitter:image"]', "name", "twitter:image", imageUrl);
}
