import type { Account } from "../auth";
import { db } from "../database";
import { json } from "../http";

export type RouteRequest = {
  req: Request;
  url: URL;
  method: string;
  path: string;
};

export type AuthenticatedRoute = RouteRequest & {
  userId: string;
  account: Account;
};

export function resolveScope(request: AuthenticatedRoute) {
  const { url, userId } = request;
  const familyRequested = url.searchParams.get("scope") === "family";
  const requestedFamilyId = url.searchParams.get("familyId");
  const userFamily = getUserFamily(userId);
  const familyId = familyRequested ? (userFamily?.id ?? null) : null;
  if (
    familyRequested &&
    (familyId === null ||
      (requestedFamilyId !== null && requestedFamilyId !== familyId))
  ) {
    return familyScopeInvalid();
  }
  // Body parsing can yield to a concurrent leave or join request.
  const familyChanged = (expectedId = familyId) =>
    expectedId !== null && getUserFamily(userId)?.id !== expectedId;
  const scope = familyId
    ? {
        filterCol: "family_id",
        extraWhere: "",
        ownerId: familyId,
        familyId,
        userId,
      }
    : {
        filterCol: "user_id",
        extraWhere: " AND family_id IS NULL",
        ownerId: userId,
        familyId: null,
        userId,
      };
  return { ...request, scope, familyChanged, userFamily };
}

export type ScopedRoute = Exclude<ReturnType<typeof resolveScope>, Response>;
export type Scope = ScopedRoute["scope"];

export function getUserFamily(userId: string) {
  return db
    .query(
      "SELECT f.id, f.name, f.invite_code FROM family_members fm JOIN families f ON f.id = fm.family_id WHERE fm.user_id = ?",
    )
    .get(userId) as { id: string; name: string; invite_code: string } | null;
}

export function familyScopeInvalid() {
  return json(
    {
      code: "FAMILY_SCOPE_INVALID",
      error: "家庭范围已失效，你已退出该家庭或家庭已变更",
    },
    409,
  );
}

export function getConversionOwner(scope: {
  ownerId: string;
  familyId: string | null;
}): { type: "personal" | "family"; id: string } {
  return { type: scope.familyId ? "family" : "personal", id: scope.ownerId };
}
