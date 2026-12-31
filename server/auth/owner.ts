const ASSIGNABLE_ROLE_KEYS = new Set(["admin", "editor", "reporter"]);

export function normalizeOwnerAddress(value: string | null | undefined) {
  return value?.normalize("NFKC").trim().toLowerCase() ?? "";
}

export function isConfiguredOwnerAddress(
  candidate: string | null | undefined,
  configuredOwner: string | null | undefined
) {
  const expected = normalizeOwnerAddress(configuredOwner);
  return expected.length > 0 && normalizeOwnerAddress(candidate) === expected;
}

/** Only known roles can be granted; the protected principal is always admin. */
export function isAllowedRoleForAddress(
  candidate: string | null | undefined,
  roleKey: string,
  configuredOwner: string | null | undefined
) {
  if (!normalizeOwnerAddress(configuredOwner) || !ASSIGNABLE_ROLE_KEYS.has(roleKey)) {
    return false;
  }
  if (!normalizeOwnerAddress(candidate)) return false;
  return isConfiguredOwnerAddress(candidate, configuredOwner)
    ? roleKey === "admin"
    : true;
}
