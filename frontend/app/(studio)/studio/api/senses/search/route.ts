import { callOwnerApi, genericError } from "@/lib/studio/api";
import { readBoundedJson } from "@/lib/studio/body";
import { currentSession } from "@/lib/studio/guard";
import { sameOriginRequest } from "@/lib/studio/origin";
import { listParams, respond } from "@/lib/studio/route";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const MAX_BODY = 4_096;

// The search text travels in the request body only, so it never reaches a URL, a referrer or a request log.
// Order matters: origin, then the session, and only then the body, which is read with a hard byte limit.
export async function POST(request: Request) {
  if (!sameOriginRequest(request)) return respond(genericError(403));
  const session = await currentSession();
  if (!session) return respond(genericError(401));
  const body = (await readBoundedJson(request, MAX_BODY)) as { q?: unknown } | undefined;
  const text = typeof body?.q === "string" ? body.q : "";
  const q = text.normalize("NFC").trim().replace(/\s+/g, " ");
  if (q.length < 2 || q.length > 100) return respond(genericError(422));
  const parsed = listParams(request.url);
  if (!parsed) return respond(genericError(422));
  return respond(await callOwnerApi(session, { kind: "search", q, ...parsed }));
}
