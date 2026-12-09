const repoUrl = "https://github.com/BSStudio/backstage";

// Tag builds are versioned X.Y.Z, other images 0.0.0+<commit>, local builds dev.
function parseVersion(version: string): { tag?: string; commit?: string } {
  if (/^\d+\.\d+\.\d+$/.test(version)) return { tag: `v${version}` };
  return { commit: version.split("+")[1] };
}

export function releaseLink(version: string): { label: string; url: string } {
  const { tag, commit } = parseVersion(version);
  if (tag) return { label: tag, url: `${repoUrl}/releases/tag/${tag}` };
  if (commit) return { label: commit, url: `${repoUrl}/commit/${commit}` };
  return { label: version, url: repoUrl };
}

/** The Git ref a version was built from. */
export function releaseRef(version: string): string {
  const { tag, commit } = parseVersion(version);
  return tag ?? commit ?? "main";
}
