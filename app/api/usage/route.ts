import { getUsage, parseFilters } from "../../../lib/usage";

export function GET(request: Request) {
  let filters;
  try {
    filters = parseFilters(new URL(request.url).searchParams);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid filters." },
      { status: 400 },
    );
  }
  return Response.json(getUsage(filters));
}
