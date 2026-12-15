export function resolveImportName(
  existingNames: string[],
  baseName: string,
  createVersion: boolean,
): { ok: true; name: string } | { ok: false; reason: string } {
  const existing = new Set(existingNames);
  if (!existing.has(baseName)) return { ok: true, name: baseName };
  if (!createVersion) {
    return {
      ok: false,
      reason: `"${baseName}" is already on the canvas. Choose "Create a new version" to import again without changing the existing frames.`,
    };
  }
  let n = 2;
  let name = `${baseName} v${n}`;
  while (existing.has(name)) {
    n += 1;
    name = `${baseName} v${n}`;
  }
  return { ok: true, name };
}
