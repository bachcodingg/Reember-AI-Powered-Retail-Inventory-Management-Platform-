"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import Image from "next/image";
import icons from "@/constants/icons";
import { useMenuItems } from "@/hooks/useMenuItems";
import { useRouter } from "next/navigation";
import { useVideoUpload, STAGE_LABELS, fetchInventorySessions } from "@/hooks/useVideoUpload";

const initialRecentVideos = [];

function ProcessingOverlay({ stage, progress, onCancel }) {
  const isError = stage === "error";
  return (
    <div className="fixed inset-0 z-50 bg-black/20 flex items-center justify-center px-6">
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl p-8 flex flex-col items-center gap-4">
        {isError ? (
          <div className="w-14 h-14 rounded-full bg-red-100 flex items-center justify-center text-2xl">✕</div>
        ) : (
          <div className="w-14 h-14 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
        )}
        <div className="text-center">
          <h3 className="text-lg font-pbold text-secondbrown">{isError ? "Error" : "Processing"}</h3>
          <p className="text-sm text-gray-500 mt-2">{STAGE_LABELS[stage] ?? "Working..."}</p>
        </div>

        {stage === "uploading" && (
          <div className="w-full">
            <div className="flex justify-between text-xs text-gray-400 mb-1">
              <span>Uploading</span><span>{progress}%</span>
            </div>
            <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
              <div className="bg-primary h-2 rounded-full transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        <button type="button" onClick={onCancel} className="text-xs text-gray-400 hover:text-gray-600 transition mt-1">
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function VideoCapturing() {
  const router = useRouter();
  const fileInputRef = useRef(null);

  const [selected, setSelected] = useState(null);
  const [recentVideos, setRecentVideos] = useState(initialRecentVideos);
  const [isLoading, setIsLoading] = useState(true);

  const { uploadAndProcess, stage, isProcessing, uploadProgress, error, cancel } = useVideoUpload();

  // Load previous sessions on mount
  useEffect(() => {
    const loadSessions = async () => {
      try {
        const sessions = await fetchInventorySessions();
        const formattedSessions = sessions.map((session) => ({
          id: session.id,
          name: session.name,
          thumbnail: null,
          type: "upload",
          status: session.status,
          created_at: session.created_at,
        }));
        setRecentVideos(formattedSessions);
      } catch (err) {
        console.error("Failed to load sessions:", err);
      } finally {
        setIsLoading(false);
      }
    };

    loadSessions();
  }, []);

  const selectedVideo = useMemo(
    () => recentVideos.find((v) => v.id === selected),
    [recentVideos, selected]
  );

  const handleVideoClick = (video) => {
    // Navigate to recognition results for this session
    if (video.status === 'finalized') {
      router.push(`/recognition-results?session_id=${encodeURIComponent(video.id)}`);
    } else if (video.status === 'draft') {
      // Can't view draft session results yet
      router.push(`/recognition-results?session_id=${encodeURIComponent(video.id)}`);
      setSelected(video.id);
    }
  };

  // TODO: add it to the frontend 
  const handleClearHistory = async () => {
    if (!window.confirm("Are you sure you want to delete all detection history? This cannot be undone.")) {
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch("/api/sessions/clear-all", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });

      //       const res = await fetch(getAuthMeUrl(), {
      //   headers: { Authorization: `Bearer ${token}` },
      //   cache: "no-store"
      // });

      if (!res.ok) {
        alert("Failed to clear history");
        return;
      }

      setRecentVideos([]);
      setSelected(null);
    } catch (err) {
      console.error("[clearHistory] Error:", err);
      alert("Error clearing history");
    } finally {
      setIsLoading(false);
    }
  };

  useMenuItems([
    // { label: "Edit", icon: icons.editIcon, onPress: () => { } },
    // { label: "Flag/Note", icon: icons.flagIcon, onPress: () => { } },
    // { label: "Duplicate", icon: icons.duplicateIcon, onPress: () => { } },
    // { label: "Share", icon: icons.shareIcon, onPress: () => { } },
    { label: "Clear History", icon: icons.deleteIcon, onPress: handleClearHistory, danger: true },
  ]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    setRecentVideos((prev) => [
      { id: String(prev.length + 1).padStart(3, "0"), name: file.name, thumbnail: null, type: "upload" },
      ...prev,
    ]);

    const result = await uploadAndProcess(file);
    if (result?.video_id) {
      router.push(`/recognition-results?video_id=${encodeURIComponent(result.video_id)}`);
    }
  };

  return (
    <>
      {isProcessing && (
        <ProcessingOverlay stage={stage} progress={uploadProgress} onCancel={cancel} />
      )}

      {error && !isProcessing && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-red-500 text-white text-sm font-pmedium px-4 py-2 rounded-xl shadow-lg">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-8 max-w-2xl mx-auto">
        <div>
          <h1 className="text-2xl text-primary font-pblack">Recent History</h1>
          <p className="text-sm text-gray-500 mt-2">Review previous video jobs or start a new stock update process.</p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
          <div className="max-h-[320px] overflow-y-auto">
            {isLoading ? (
              <div className="flex items-center justify-center py-8 text-gray-500">
                <span>Loading history...</span>
              </div>
            ) : recentVideos.length === 0 ? (
              <div className="flex items-center justify-center py-8 text-gray-500">
                <span>No previous sessions found</span>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-300">
                  <tr>
                    {["ID", "Preview", "Name", "Status"].map((h) => (
                      <th key={h} className="text-left px-5 py-3 font-psemibold text-secondbrown text-xs tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-300">
                  {recentVideos.map((video) => (
                    <tr
                      key={video.id}
                      onClick={() => handleVideoClick(video)}
                      className={`cursor-pointer transition text-secondbrown ${selected === video.id ? "bg-primary/5" : "hover:bg-gray-50"}`}
                    >
                      <td className="px-5 py-3 font-isecondary text-xs w-16">#{video.id.slice(0, 8)}</td>
                      <td className="px-5 py-3 w-20">
                        <div className="w-14 h-10 rounded-lg bg-gray-100 overflow-hidden flex items-center justify-center">
                          {video.thumbnail
                            ? <Image src={video.thumbnail} alt={video.name} width={56} height={40} className="object-cover w-full h-full" />
                            : <span className="text-gray-400 text-lg">▶</span>}
                        </div>
                      </td>
                      <td className="px-5 py-3 font-pmedium">{video.name}</td>
                      <td className="px-5 py-3 text-xs">
                        <span className={`px-2 py-1 rounded-full ${video.status === 'finalized' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                          {video.status || 'draft'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {selectedVideo && (
          <div className="rounded-2xl border border-primary/15 bg-primary/5 px-4 py-3">
            <p className="text-sm text-secondbrown">
              Selected job: <span className="font-psemibold">{selectedVideo.name}</span>
            </p>
          </div>
        )}

        <div className="h-px bg-gray-300 w-full" />

        <div className="flex flex-col gap-5">
          <button
            type="button"
            onClick={() => router.push("/camera-capture")}
            disabled={isProcessing}
            className="w-full rounded-xl min-h-[62px] flex justify-center items-center gap-2 bg-primary cursor-pointer transition-opacity duration-200 hover:opacity-90 disabled:opacity-50"
          >
            <Image src={icons.cameraWhite} alt="camera" width={22} height={22} />
            <span className="text-white font-pmedium text-sm">Record Video / Take Photo</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            className="w-full rounded-xl min-h-[62px] flex justify-center items-center gap-2 bg-secondary cursor-pointer transition-opacity duration-200 hover:opacity-90 disabled:opacity-50"
          >
            <Image src={icons.image} alt="gallery" width={22} height={22} />
            <span className="text-white font-pmedium text-sm">Upload from Gallery</span>
          </button>

          <input ref={fileInputRef} type="file" accept="video/*,image/*" className="hidden" onChange={handleFileChange} />
        </div>
      </div>
    </>
  );
}