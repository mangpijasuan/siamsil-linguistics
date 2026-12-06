import { callOwnerApi, genericError } from "@/lib/studio/api";
import { readBoundedJson } from "@/lib/studio/body";
import { currentSession } from "@/lib/studio/guard";
import { sameOriginRequest } from "@/lib/studio/origin";
import { respond } from "@/lib/studio/route";
import { parseSenseEdit } from "@/lib/studio/writes";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const MAX_BODY = 65536;

// One edit of one sense. An edit never approves anything: the API puts the sense back in review. Order: origin and the
// custom header, then the session, then the body (read with a byte limit), then the shape, and only then the API.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOriginRequest(request)) return respond(genericError(403));
  if (new URL(request.url).search) return respond(genericError(422));
  const session = await currentSession();
  if (!session) return respond(genericError(401));
  const edit = parseSenseEdit(await readBoundedJson(request, MAX_BODY));
  if (!edit) return respond(genericError(422));
  const { id } = await context.params;
  return respond(await callOwnerApi(session, { kind: "sense_edit", id, body: edit }));
}
