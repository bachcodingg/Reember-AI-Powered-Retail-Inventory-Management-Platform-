"use client";

import { useState } from "react";
import FormField from "@/components/FormField";
import CustomButton from "@/components/CustomButton";
import Image from "next/image";
import Link from "next/link";
import images from "@/constants/images";
import icons from "@/constants/icons";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";

export default function SignIn() {
  const router = useRouter();
  const { refreshSession } = useAuth();

  const [form, setForm] = useState({
    email: "",
    password: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setError("");
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.email,
          password: form.password,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Login failed");

      await refreshSession();
      router.push("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-start justify-center p-4 py-8 sm:py-12 mt-20">
      <div className="w-full max-w-sm sm:max-w-md flex flex-col items-center space-y-4">
        <div className="w-[240px] h-[80px] sm:w-[180px] sm:h-[104px] relative">
          <Image
            src={images.logo}
            alt="Logo"
            width={240}
            height={104}
            className="object-contain"
          />
        </div>

        <h1 className="text-2xl sm:text-3xl text-secondbrown font-bold text-center">
          Welcome Back!
        </h1>
        <p className="text-secondbrown font-isecondary text-center">
          Sign in to continue
        </p>

        <div className="w-full flex flex-col gap-3 sm:gap-4 bg-white/30 backdrop-blur-lg rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-lg">
          <FormField
            id="email"
            title="Email"
            value={form.email}
            onChange={(v) => setForm({ ...form, email: v })}
            icon={icons.mail}
          />

          <FormField
            id="password"
            title="Password"
            value={form.password}
            onChange={(v) => setForm({ ...form, password: v })}
            icon={icons.lock}
            type="password"
          />

          {error && (
            <p className="text-red-500 text-sm font-isecondary text-center">
              {error}
            </p>
          )}

          <div className="text-right text-sm text-secondbrown mb-4 cursor-pointer font-pmedium">
            Forgot Password?
          </div>

          <CustomButton
            title="LOGIN"
            onClick={submit}
            isLoading={isSubmitting}
            disabled={!form.email || !form.password}
          />
        </div>

        <div className="flex flex-row justify-center items-center gap-2 mt-5">
          <span className="text-secondbrown text-m font-pregular">
            Don&apos;t have an account?
          </span>
          <Link href="/sign-up" className="text-m font-pregular text-primary">
            Sign Up
          </Link>
        </div>
      </div>
    </div>
  );
}