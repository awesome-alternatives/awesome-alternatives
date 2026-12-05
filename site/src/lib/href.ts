const WEB = /^https?:\/\//i;

export function webHref(url: string | null | undefined): string | null {
  return url && WEB.test(url) ? url : null;
}

export function toolWebsite(tool: { website?: string; repo: { homepage: string | null } }): string | null {
  return webHref(tool.website) ?? webHref(tool.repo.homepage);
}
