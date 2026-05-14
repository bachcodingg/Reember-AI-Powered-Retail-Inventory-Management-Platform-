"use client";

import { useState } from "react";
import Image from "next/image";
import icons from "@/constants/icons";

export default function FormField({
  title,
  value,
  placeholder,
  onChange,
  icon,
  type = "text",
}) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password" || title.toLowerCase().includes("password");

  return (
    <div className="space-y-2">
      <div className="relative flex items-center bg-[#FAF0EF] rounded-xl px-3 py-3 sm:py-3.5">

        {icon && (
          <div className="mr-3 shrink-0">
            <Image src={icon} alt={`${title} icon`} width={20} height={20} />
          </div>
        )}

        <input
          type={isPassword ? (showPassword ? "text" : "password") : type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={title}
          className="flex-1 placeholder:text-isecondary bg-transparent outline-none text-gray-700 placeholder:text-sm placeholder:text-gray-400"
        />

        {isPassword && (
          <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-5">

            <Image src={showPassword ? icons.eyeHide : icons.eye} alt="Toggle password visibility" width={20} height={20} />

          </button>
        )}
      </div>
    </div>
  );
}