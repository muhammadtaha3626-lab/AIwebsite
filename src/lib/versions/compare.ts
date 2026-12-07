/**
 * Lightweight metadata + JSON path comparison for version history UI.
 * Does not mutate either snapshot.
 */

export type VersionCompareResult = {
  leftVersionId: string;
  rightVersionId: string;
  sameContentHash: boolean;
  sameIntegrity: boolean;
  changedPaths: string[];
  leftProvider: string | null;
  rightProvider: string | null;
};

function flatten(
  value: unknown,
  prefix: string,
  out: Map<string, string>,
): void {
  if (value === null || value === undefined) {
    out.set(prefix, String(value));
    return;
  }
  if (typeof value !== "object") {
    out.set(prefix, JSON.stringify(value));
    return;
  }
  if (Array.isArray(value)) {
    out.set(prefix, `array:${value.length}`);
    value.forEach((item, i) => flatten(item, `${prefix}[${i}]`, out));
    return;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    flatten(v, prefix ? `${prefix}.${k}` : k, out);
  }
}

export function compareWebsiteJson(input: {
  leftVersionId: string;
  rightVersionId: string;
  leftJson: unknown;
  rightJson: unknown;
  leftHash: string;
  rightHash: string;
  leftIntegrity: string;
  rightIntegrity: string;
  leftProvider: string | null;
  rightProvider: string | null;
}): VersionCompareResult {
  const left = new Map<string, string>();
  const right = new Map<string, string>();
  flatten(input.leftJson, "", left);
  flatten(input.rightJson, "", right);

  const changedPaths: string[] = [];
  const keys = new Set([...left.keys(), ...right.keys()]);
  for (const key of keys) {
    if (!key) continue;
    if (left.get(key) !== right.get(key)) {
      changedPaths.push(key);
      if (changedPaths.length >= 50) break;
    }
  }

  return {
    leftVersionId: input.leftVersionId,
    rightVersionId: input.rightVersionId,
    sameContentHash: input.leftHash === input.rightHash,
    sameIntegrity: input.leftIntegrity === input.rightIntegrity,
    changedPaths,
    leftProvider: input.leftProvider,
    rightProvider: input.rightProvider,
  };
}
