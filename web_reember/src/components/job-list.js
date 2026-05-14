"use client";

import { useState, useEffect, useCallback } from "react";

const STATUS_CONFIG = {
  queued:     { label: "Queued",     color: "#6b7280", bg: "#f3f4f6", icon: "⏳" },
  analyzing:  { label: "Analyzing",  color: "#d97706", bg: "#fef3c7", icon: "🔄" },
  processing: { label: "Processing", color: "#d97706", bg: "#fef3c7", icon: "🔄" },
  completed:  { label: "Completed",  color: "#059669", bg: "#d1fae5", icon: "✅" },
  failed:     { label: "Failed",     color: "#dc2626", bg: "#fee2e2", icon: "❌" },
};

function StatusBadge({ status }) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.queued;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: "0.35rem",
      padding: "0.25rem 0.7rem", borderRadius: "20px", fontSize: "0.82rem",
      fontWeight: 600, color: config.color, background: config.bg,
    }}>
      {config.icon} {config.label}
    </span>
  );
}

function formatDate(isoString) {
  if (!isoString) return "—";
  const d = new Date(isoString);
  return d.toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function JobCard({ job }) {
  const [expanded, setExpanded] = useState(false);
  const [items, setItems] = useState(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [acceptResult, setAcceptResult] = useState("");

  const isCompleted = job.status === "completed";
  const isFailed = job.status === "failed";
  const isActive = job.status === "queued" || job.status === "analyzing" || job.status === "processing";

  // Fetch detected items when expanded
  async function loadItems() {
    if (!job.result?.video_id && !job.video_id) return;
    setLoadingItems(true);
    try {
      const videoId = job.result?.video_id || job.video_id || "";
      const res = await fetch(`/api/video-items?video_id=${encodeURIComponent(videoId)}`);
      const data = await res.json().catch(() => ({}));
      setItems(data?.items || []);
    } catch (_e) {
      setItems([]);
    } finally {
      setLoadingItems(false);
    }
  }

  function handleExpand() {
    const next = !expanded;
    setExpanded(next);
    if (next && items === null && isCompleted) {
      loadItems();
    }
  }

  async function handleAcceptAll() {
    const videoId = job.result?.video_id || job.video_id || "";
    if (!videoId) return;
    setAccepting(true);
    setAcceptResult("");
    try {
      const res = await fetch("/api/video-items/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ video_id: videoId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAcceptResult("All items accepted and activated.");
        loadItems(); // refresh
      } else {
        setAcceptResult(data?.error || "Failed to accept items.");
      }
    } catch (_e) {
      setAcceptResult("Network error.");
    } finally {
      setAccepting(false);
    }
  }

  return (
    <div style={{
      border: "1px solid #e5e7eb", borderRadius: "12px",
      padding: "1rem", background: "#fff", marginBottom: "0.75rem",
    }}>
      {/* Header row */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
        <div>
          <span style={{ fontWeight: 600, fontSize: "0.95rem" }}>
            Job #{job.id?.slice(0, 8) || "—"}
          </span>
          {job.job_type ? (
            <span style={{ marginLeft: "0.5rem", color: "#6b7280", fontSize: "0.85rem" }}>
              ({job.job_type})
            </span>
          ) : null}
        </div>
        <StatusBadge status={job.status} />
      </div>

      {/* Timestamp */}
      <div style={{ color: "#9ca3af", fontSize: "0.82rem", marginTop: "0.3rem" }}>
        Created: {formatDate(job.created_at)}
      </div>

      {/* Active: show spinner animation */}
      {isActive ? (
        <div style={{ marginTop: "0.6rem", padding: "0.6rem", background: "#fffbeb", borderRadius: "8px", fontSize: "0.85rem", color: "#92400e" }}>
          Processing your video... This page refreshes automatically.
        </div>
      ) : null}

      {/* Failed: show error */}
      {isFailed ? (
        <div style={{ marginTop: "0.6rem", padding: "0.6rem", background: "#fef2f2", borderRadius: "8px", fontSize: "0.85rem", color: "#991b1b" }}>
          {job.result?.error || job.result?.reason || "Processing failed. Try uploading the video again."}
        </div>
      ) : null}

      {/* Completed: expand to see items */}
      {isCompleted ? (
        <div style={{ marginTop: "0.6rem" }}>
          <button
            className="secondary"
            style={{ fontSize: "0.85rem", padding: "0.4rem 0.8rem" }}
            onClick={handleExpand}
          >
            {expanded ? "Hide Details ▲" : "View Detected Items ▼"}
          </button>

          {expanded ? (
            <div style={{ marginTop: "0.7rem" }}>
              {loadingItems ? (
                <p className="muted" style={{ fontSize: "0.85rem" }}>Loading items...</p>
              ) : items && items.length > 0 ? (
                <>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
                    <thead>
                      <tr style={{ background: "#f9fafb", textAlign: "left" }}>
                        <th style={{ padding: "0.5rem", borderBottom: "1px solid #e5e7eb" }}>Item</th>
                        <th style={{ padding: "0.5rem", borderBottom: "1px solid #e5e7eb" }}>Category</th>
                        <th style={{ padding: "0.5rem", borderBottom: "1px solid #e5e7eb" }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, i) => (
                        <tr key={item.id || i}>
                          <td style={{ padding: "0.5rem", borderBottom: "1px solid #f3f4f6", fontWeight: 500 }}>
                            {item.item_name || item.name || "Unknown Item"}
                          </td>
                          <td style={{ padding: "0.5rem", borderBottom: "1px solid #f3f4f6", color: "#6b7280" }}>
                            {item.category || "—"}
                          </td>
                          <td style={{ padding: "0.5rem", borderBottom: "1px solid #f3f4f6" }}>
                            {item.active || item.is_active ? (
                              <span style={{ color: "#059669", fontWeight: 600 }}>Active</span>
                            ) : (
                              <span style={{ color: "#d97706", fontWeight: 600 }}>Pending</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div style={{ marginTop: "0.7rem", display: "flex", gap: "0.5rem", alignItems: "center" }}>
                    <button
                      style={{ fontSize: "0.85rem", padding: "0.4rem 0.8rem" }}
                      onClick={handleAcceptAll}
                      disabled={accepting}
                    >
                      {accepting ? "Accepting..." : "Accept All Items"}
                    </button>
                    {acceptResult ? (
                      <span style={{ fontSize: "0.82rem", color: acceptResult.includes("fail") || acceptResult.includes("error") ? "#dc2626" : "#059669" }}>
                        {acceptResult}
                      </span>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="muted" style={{ fontSize: "0.85rem" }}>No items detected for this job.</p>
              )}

              {/* Raw result data */}
              {job.result ? (
                <details style={{ marginTop: "0.7rem" }}>
                  <summary style={{ cursor: "pointer", fontSize: "0.82rem", color: "#6b7280" }}>
                    Raw job result
                  </summary>
                  <pre className="small-pre" style={{ marginTop: "0.4rem", fontSize: "0.78rem" }}>
                    {JSON.stringify(job.result, null, 2)}
                  </pre>
                </details>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default function JobList() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [polling, setPolling] = useState(true);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch("/api/jobs");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to load jobs.");
        return;
      }
      setJobs(data?.jobs || []);
      setError("");

      // Stop polling if no jobs are in-progress
      const hasActive = (data?.jobs || []).some(
        (j) => j.status === "queued" || j.status === "analyzing" || j.status === "processing"
      );
      if (!hasActive) setPolling(false);
    } catch (_e) {
      setError("Network error loading jobs.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // Poll every 5 seconds while active jobs exist
  useEffect(() => {
    if (!polling) return;
    const interval = setInterval(fetchJobs, 5000);
    return () => clearInterval(interval);
  }, [polling, fetchJobs]);

  if (loading) {
    return <p className="muted">Loading jobs...</p>;
  }

  if (error) {
    return (
      <div>
        <div className="error">{error}</div>
        <div className="spacer-sm" />
        <button className="secondary" onClick={fetchJobs} style={{ fontSize: "0.85rem" }}>
          Retry
        </button>
      </div>
    );
  }

  if (jobs.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "2rem 1rem" }}>
        <p style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>📭</p>
        <p className="muted">No processing jobs yet.</p>
        <p className="muted" style={{ fontSize: "0.85rem" }}>
          Upload a video from the Dashboard to start processing.
        </p>
      </div>
    );
  }

  // Sort newest first
  const sorted = [...jobs].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );

  const activeCount = sorted.filter(
    (j) => j.status === "queued" || j.status === "analyzing" || j.status === "processing"
  ).length;

  return (
    <div>
      {/* Summary bar */}
      <div style={{
        display: "flex", gap: "1rem", marginBottom: "1rem", flexWrap: "wrap",
        fontSize: "0.85rem", color: "#6b7280",
      }}>
        <span>Total: <strong style={{ color: "#1f2937" }}>{sorted.length}</strong></span>
        <span>Active: <strong style={{ color: "#d97706" }}>{activeCount}</strong></span>
        <span>Completed: <strong style={{ color: "#059669" }}>{sorted.filter(j => j.status === "completed").length}</strong></span>
        <span>Failed: <strong style={{ color: "#dc2626" }}>{sorted.filter(j => j.status === "failed").length}</strong></span>
      </div>

      {activeCount > 0 ? (
        <div style={{
          padding: "0.5rem 0.8rem", background: "#fffbeb", borderRadius: "8px",
          fontSize: "0.82rem", color: "#92400e", marginBottom: "0.75rem",
        }}>
          🔄 Auto-refreshing every 5 seconds while jobs are processing...
        </div>
      ) : null}

      {sorted.map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
    </div>
  );
}
