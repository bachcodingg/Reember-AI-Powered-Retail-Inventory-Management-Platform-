import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import BarcodeMatcher from "../../components/barcode-matcher";
import { getAuthMeUrl } from "../../lib/backend";

async function fetchCurrentUser(token) {
  const response = await fetch(getAuthMeUrl(), {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store"
  });
  if (!response.ok) return null;
  const payload = await response.json().catch(() => null);
  return payload?.user || null;
}

export default async function BarcodeMatchPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  if (!token) redirect("/sign-in");

  const user = await fetchCurrentUser(token);
  if (!user) redirect("/sign-in");

  return (
    <main style={{ maxWidth: "820px", margin: "0 auto", padding: "2.5rem 1rem" }}>
      <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "14px", padding: "1.2rem", boxShadow: "0 12px 35px rgba(0,0,0,0.06)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h1 style={{ margin: 0, fontSize: "1.7rem" }}>Match Barcodes</h1>
          <Link href="/dashboard" style={{ color: "#1d4ed8", fontWeight: 600, fontSize: "0.9rem", textDecoration: "none" }}>
            ← Dashboard
          </Link>
        </div>
        <p style={{ color: "#6b7280" }}>
          Scan a barcode with your camera, upload an image, or type a code to find all matching items in your inventory.
        </p>
        <div style={{ height: "1rem" }} />
        <BarcodeMatcher />
      </div>
    </main>
  );
}
