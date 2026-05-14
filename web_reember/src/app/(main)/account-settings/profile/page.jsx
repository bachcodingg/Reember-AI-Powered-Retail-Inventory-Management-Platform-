"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import icons from "@/constants/icons";
import CustomButton from "@/components/CustomButton";
import { useTopBarMenu } from "@/context/TopBarMenuContext";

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

function FieldRow({ label, value, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50"
    >
      <div className="text-sm font-semibold text-secondbrown">{label}</div>
      <div className="flex items-center gap-2">
        <div className="text-sm text-gray-700">{value}</div>
        <div className="text-gray-300 text-xl leading-none">›</div>
      </div>
    </button>
  );
}

export default function UserProfilePage() {
  const { setMenuItems } = useTopBarMenu();
  const [toast, setToast] = useState("");

  const [profile, setProfile] = useState({
    username: "Cindy",
    sex: "female",
    birthday: "2001-2-20",
    interest: "Singing",
    occupation: "Designer",
    school: "LUT",
    hometown: "Lahti , Finland",
  });

  useEffect(() => {
    setMenuItems([]);
    return () => setMenuItems([]);
  }, [setMenuItems]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
  }, []);

  const goBack = () => window.history.back();
  const editField = (key) => {
    const next = window.prompt(`Edit ${key}`, profile[key] ?? "");
    if (next === null) return;
    setProfile((p) => ({ ...p, [key]: next }));
  };

  const onSave = () => {
    setToast("Saved (UI only for now)");
  };

  return (
    <div className="w-full max-w-md pb-10">
      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-gray-900 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}

      <div className="mb-4 flex items-center justify-between">
        <button
          className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 ring-1 ring-black/5"
          onClick={goBack}
          aria-label="Back"
        >
          <span className="text-gray-800 text-lg">←</span>
        </button>
        <div className="text-lg font-bold text-secondbrown">User Profile</div>
        <div className="w-10" />
      </div>

      <div className="flex justify-center">
        <div className="relative">
          <div className="h-40 w-40 overflow-hidden rounded-full bg-gray-100 ring-1 ring-black/5">
            <Image
              src={icons.profileFrame}
              alt="Profile"
              className="h-full w-full object-cover"
            />
          </div>

          <button
            type="button"
            onClick={() => setToast("Change photo (UI only)")}
            className="absolute bottom-2 right-2 h-10 w-10 rounded-full bg-white ring-1 ring-black/10 shadow-sm flex items-center justify-center"
            aria-label="Change photo"
          >
            <Image src={icons.camera} alt="" width={18} height={18} />
          </button>
        </div>
      </div>

      <div className="mt-6">
        <Card>
          <FieldRow label="User name" value={profile.username} onClick={() => editField("username")} />
          <div className="h-px bg-gray-100" />
          <FieldRow label="Sex" value={profile.sex} onClick={() => editField("sex")} />
          <div className="h-px bg-gray-100" />
          <FieldRow label="Birthday" value={profile.birthday} onClick={() => editField("birthday")} />
          <div className="h-px bg-gray-100" />
          <FieldRow label="Interest" value={profile.interest} onClick={() => editField("interest")} />
          <div className="h-px bg-gray-100" />
          <FieldRow label="Occupation" value={profile.occupation} onClick={() => editField("occupation")} />
          <div className="h-px bg-gray-100" />
          <FieldRow label="School" value={profile.school} onClick={() => editField("school")} />
          <div className="h-px bg-gray-100" />
          <FieldRow label="Hometown" value={profile.hometown} onClick={() => editField("hometown")} />
        </Card>
      </div>

      <div className="mt-6">
        <CustomButton title="Save" onClick={onSave} />
      </div>
    </div>
  );
}
