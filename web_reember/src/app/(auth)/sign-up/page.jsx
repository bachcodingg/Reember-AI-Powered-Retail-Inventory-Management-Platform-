"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import FormField from "@/components/FormField";
import CustomButton from "@/components/CustomButton";
import Image from "next/image";
import Link from "next/link";
import images from "@/constants/images";
import icons from "@/constants/icons";

export default function SignUp() {
  const router = useRouter();
  const [form, setForm] = useState({
    username: "",
    dob: "",
    email: "",
    password: "",
    agreedToTerms: false,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const isFormValid = form.username && form.dob && form.email && form.password && form.agreedToTerms;


  // const submit = () => {
  //   if (!isFormValid) return;
  //   setError("");
  //   setIsSubmitting(true);
  //   try {
  //     signUp(form);
  //     router.push("/dashboard");
  //   } catch (e) {
  //     setError(e.message);
  //   } finally {
  //     setIsSubmitting(false);
  //   }
  // };

  const submit = async () => {
    if (!isFormValid) return;
    setError("");
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.email,
          password: form.password,
          name: form.username,
        }),
      });

      const data = await res.json();

      if (!res.ok && data.code !== "UserNotConfirmedException")
        throw new Error(data.error || "Registration failed");

      if (data.next_step === "confirm_sign_up") {
        router.push(`/verify-account?email=${encodeURIComponent(form.email)}`);
        return;
      }

      router.push(`/verify-account?email=${encodeURIComponent(form.email)}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-strat justify-center p-4">
      <div className="w-full max-w-md flex flex-col items-center space-y-4">

        <div className="w-full">
          <button type="button"
            onClick={() => router.back()}
            className="flex items-center gap-2 text-secondbrown font-pmedium text-sm hover:opacity-70 transition bg-bggrey/80 cursor-pointer px-3 py-1 rounded-full">

            <span className="text-lg">←</span>
          </button>
        </div>

        <h1 className="text-2xl text-secondbrown font-bold text-center mt-5">
          Create an account
        </h1>
        <p className="text-sm sm:text-base text-secondbrown font-isecondary text-center px-3">
          Enter your account details below or{" "}
          <Link href="/sign-in" className="text-primary font-pmedium">
            log in
          </Link>
        </p>

        <div className="w-full flex flex-col gap-4 bg-white/30 backdrop-blur-lg rounded-3xl p-6 shadow-lg">
          <FormField id="username" title="Username"
            value={form.username}
            onChange={(v) => setForm({ ...form, username: v })}
            icon={icons.user} />


          <div className="relative flex items-center gap-2 bg-[#FAF0EF] border border-white/60 rounded-xl px-4 py-3">

            <Image src={icons.calendar} alt="calendar"
              width={18}
              height={18}
              className="pointer-events-none" />

            <input type="date"
              max={new Date().toISOString().split("T")[0]}
              value={form.dob}
              onChange={(e) => setForm({ ...form, dob: e.target.value })}
              className="appearance-none bg-transparent flex-1 text-sm
               focus:outline-none cursor-pointer" />
          </div>

          <FormField id="email" title="Email"
            value={form.email}
            onChange={(v) => setForm({ ...form, email: v })}
            icon={icons.mail}
            type="email" />

          <FormField id="password" title="Password"
            value={form.password}
            onChange={(v) => setForm({ ...form, password: v })}
            icon={icons.lock}
            type="password" />

          {error && (
            <p className="text-red-500 text-sm font-isecondary text-center">{error}</p>
          )}

          <label className="flex items-start gap-3 cursor-pointer">
            <div onClick={() => setForm({ ...form, agreedToTerms: !form.agreedToTerms })}
              className={`mt-0.5 w-5 h-5 rounded-md border-2 shrink-0 flex items-center justify-center transition ${form.agreedToTerms
                ? "bg-primary border-primary"
                : "border-secondbrown/40 bg-white/50"
                }`}>

              {form.agreedToTerms && (
                <span className="text-white text-xs font-bold">✓</span>
              )}
            </div>
            <span className="text-sm sm:text-base font-isecondary text-secondbrown leading-snug">
              I have read and accepted the{" "}
              <Link href="/terms" className="text-primary underline">
                terms and conditions
              </Link>
            </span>
          </label>

          <CustomButton title="SIGN UP"
            onClick={submit}
            isLoading={isSubmitting}
            disabled={!isFormValid} />
        </div>

        <div className="flex flex-row justify-center items-center gap-2 mt-5">
          <span className="text-secondbrown text-m font-pregular">
            Already have an account?
          </span>
          <Link href="/sign-in" className="text-m font-pregular text-primary">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}