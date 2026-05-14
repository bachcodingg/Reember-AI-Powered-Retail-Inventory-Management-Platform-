import { NextResponse } from "next/server";
import { getJobsUrl } from "@/lib/backend";
import { requestBackendJson } from "@/lib/media-server"

// Returns: { status, result } where status is queued|analyzing|processing|completed|failed
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const jobId = searchParams.get("job_id");

  if (!jobId) {
    return NextResponse.json({ error: "job_id is required." }, { status: 400 });
  }

  const result = await requestBackendJson(`${getJobsUrl()}/${jobId}`, {
    method: "GET",
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.payload?.error || "Failed to fetch job status." },
      { status: result.status }
    );
  }

  return NextResponse.json(result.payload, { status: 200 });
}