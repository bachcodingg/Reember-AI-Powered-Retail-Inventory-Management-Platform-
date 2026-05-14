export const ROLES = {
  ADMIN: "admin",
  MANAGER: "manager",
  STAFF: "staff",
};

export function normalizeRole(value) {
  const role = String(value || "").trim().toLowerCase();

  if (role === ROLES.ADMIN) return ROLES.ADMIN;
  if (role === ROLES.MANAGER) return ROLES.MANAGER;
  return ROLES.STAFF;
}

export function mapTierToRole(tier) {
  const value = String(tier || "").trim().toLowerCase();

  if (["admin", "owner", "tier_3", "tier3", "3"].includes(value)) {
    return ROLES.ADMIN;
  }

  if (["manager", "tier_2", "tier2", "2"].includes(value)) {
    return ROLES.MANAGER;
  }

  return ROLES.STAFF;
}

const routeAccessRules = [
  {
    match: (path) => path === "/permissions",
    roles: [ROLES.ADMIN],
  },
  {
    match: (path) => path.startsWith("/catalog"),
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF], // ← added STAFF for testing only
  },
  {
    match: (path) => path.startsWith("/video-capturing"),
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
  },
  {
    match: (path) => path.startsWith("/dashboard"),
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
  },
  {
    match: (path) => path.startsWith("/account-settings"),
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
  },
  {
    match: (path) => path.startsWith("/recognition-results"),
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
  },
  {
    match: (path) => path.startsWith("/edit-results"),
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
  },
  {
    match: (path) => path.startsWith("/verify-account"),
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
  },
  {
    match: (path) => path.startsWith("/unauthorized"),
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
  },
];

export function canAccessPath(role, path) {
  const normalizedRole = normalizeRole(role);
  const matchedRule = routeAccessRules.find((rule) => rule.match(path));

  if (!matchedRule) return true;
  return matchedRule.roles.includes(normalizedRole);
}