"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import Link from "next/link";
import icons from "@/constants/icons";
import { useTopBarMenu } from "@/context/TopBarMenuContext";
import { useAuth } from "@/context/AuthContext";
import { ROLES } from "@/constants/roles";

function Card({ children, className = "" }) {
  return (
    <div
      className={[
        "rounded-2xl bg-white shadow-sm ring-1 ring-black/5 overflow-hidden",
        className,
      ].join(" ")}
    >
      {children}
    </div>
  );
}

function Row({ icon, label, href, danger = false, onClick }) {
  const content = (
    <div className="flex items-center justify-between px-4 py-3 cursor-pointer">
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-xl bg-gray-100 ring-1 ring-black/5 flex items-center justify-center">
          <Image src={icon} alt="" width={18} height={18} />
        </div>
        <div className={danger ? "text-red-500 font-semibold" : "text-gray-700 font-semibold"}>
          {label}
        </div>
      </div>
      <div className="text-gray-300 text-xl leading-none">›</div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block hover:bg-gray-50">
        {content}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className="w-full text-left hover:bg-gray-50">
      {content}
    </button>
  );
}

export default function AccountSettingsPage() {
  const router = useRouter();
  const { setMenuItems } = useTopBarMenu();
  const { role } = useAuth();
  const [toast, setToast] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setMenuItems([]);
    return () => setMenuItems([]);
  }, [setMenuItems]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const onLogout = async () => {
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error("Logout failed");

      router.push("/sign-in");
    } catch (e) {
      console.log("Logout failed:", e.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const onDelete = () => {
    setToast("Delete account (UI only for now)");
  };

  const canManageRoles = role === ROLES.ADMIN;

  return (
    <div className="w-full max-w-md pb-10">
      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-gray-900 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}

      <div className="mb-3 text-lg font-bold text-gray-800">Account</div>
      <Card>
        <Row
          icon={icons.userProfileSettingIcon}
          label="User Profile"
          href="/account-settings/profile"
        />
        {canManageRoles && <div className="h-px bg-gray-100" />}
        {canManageRoles && (
          <Row
            icon={icons.securitySettingIcon}
            label="Role Assignment"
            href="/account-settings/roles"
          />
        )}
        <div className="h-px bg-gray-100" />
        <Row
          icon={icons.somethingElseSettingIcon}
          label="Something else"
          onClick={() => setToast("Something else (UI only)")}
        />
        <div className="h-px bg-gray-100" />
        <Row
          icon={icons.securitySettingIcon}
          label="Security"
          onClick={() => setToast("Security (UI only)")}
        />
      </Card>

      <div className="mb-3 mt-6 text-lg font-bold text-gray-800">Help</div>
      <Card>
        <Row
          icon={icons.customerSupportIcon}
          label="Customer Support"
          onClick={() => setToast("Customer Support (UI only)")}
        />
        <div className="h-px bg-gray-100" />
        <Row
          icon={icons.replayTutorialIcon}
          label="Replay App tutorial"
          onClick={() => setToast("Replay tutorial (UI only)")}
        />
        <div className="h-px bg-gray-100" />
        <Row
          icon={icons.legalIcon}
          label="Legal"
          onClick={() => setToast("Legal (UI only)")}
        />
      </Card>

      <div className="mt-6" />
      <Card>
        <Row icon={icons.logoutSettingIcon} label="Logout" onClick={onLogout} />
        <div className="h-px bg-gray-100" />
        <Row
          icon={icons.deleteAccountIcon}
          label="Delete Account"
          danger
          onClick={onDelete}
        />
      </Card>
    </div>
  );
}