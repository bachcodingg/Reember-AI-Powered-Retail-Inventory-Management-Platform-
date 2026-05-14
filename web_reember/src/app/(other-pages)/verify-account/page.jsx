"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";

export default function VerifyAccount() {
    const router = useRouter();
    const [pin, setPin] = useState(["", "", "", "", "", ""]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState("");
    const inputs = useRef([]);

    const handleChange = (index, value) => {
        if (!/^\d*$/.test(value)) return;
        const newPin = [...pin];
        newPin[index] = value.slice(-1);
        setPin(newPin);
        setError("");

        if (value && index < 5) {
            inputs.current[index + 1]?.focus();
        }
    };

    const handleKeyDown = (index, e) => {
        if (e.key === "Backspace" && !pin[index] && index > 0) {
            inputs.current[index - 1]?.focus();
        }
    };

    const handleVerify = async () => {
        const code = pin.join("");
        if (code.length < 6) {
            setError("Please enter all 6 digits");
            return;
        }

        const email = new URLSearchParams(window.location.search).get("email");

        setIsSubmitting(true);
        setError("")

        try {
            const res = await fetch("/api/auth/confirm-signup", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    email,
                    code
                })
            });

            const data = await res.json();

            if (!res.ok) throw new Error(data.error || "Verification failed");

            router.push("/sign-in");

        } catch (err) {
            setError(err.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleRequestNew = async () => {
        const email = new URLSearchParams(window.location.search).get("email");

        try {
            await fetch("/api/auth/resend-signup-code", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ email })
            });

            setPin(["", "", "", "", "", ""]);
            inputs.current[0]?.focus();

        } catch {
            setError("Could not resend code");
        }
    };

    return (
        <div className="min-h-screen flex justify-center p-4 py-8 sm:py-12">
            <div className="w-full max-w-sm sm:max-w-md flex flex-col items-center gap-6">

                <div className="w-full">
                    <button onClick={() => router.back()}
                        className="flex items-center gap-2 text-secondbrown font-pmedium text-sm hover:opacity-70 transition bg-gray-100 cursor-pointer px-3 py-1 rounded-full w-fit">
                        <span className="text-lg">←</span>
                    </button>
                </div>

                <div className="flex flex-col gap-2 text-start">
                    <h1 className="text-2xl text-secondbrown font-bold">
                        Verify your account
                    </h1>
                    <p className="text-sm text-secondbrown font-isecondary">
                        Enter the 6-digit code sent to your email
                    </p>
                </div>

                <div className="flex gap-2 sm:gap-3">
                    {pin.map((digit, index) => (
                        <input
                            key={index}
                            ref={(el) => (inputs.current[index] = el)}
                            type="text"
                            inputMode="numeric"
                            maxLength={1}
                            value={digit}
                            onChange={(e) => handleChange(index, e.target.value)}
                            onKeyDown={(e) => handleKeyDown(index, e)}
                            className={`w-13 h-13 sm:w-16 sm:h-16 text-center text-xl font-pbold text-secondbrown bg-white/30 backdrop-blur-lg border-2 rounded-2xl focus:outline-none transition
                            ${digit ? "border-primary" : "border-gray-200"}
                            ${error ? "border-red-300" : ""}`} />
                    ))}
                </div>

                {error && (
                    <p className="text-red-500 text-sm font-isecondary">{error}</p>
                )}

                <div className="w-full flex flex-col gap-3">
                    <button type="button"
                        onClick={handleVerify}
                        disabled={isSubmitting || pin.join("").length < 6}
                        className="w-full rounded-xl min-h-[56px] sm:min-h-[62px] flex justify-center text-center items-center bg-primary text-white font-pmedium text-sm cursor-pointer transition-opacity duration-200 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed">

                        {isSubmitting ? (
                            <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                            "Verify"
                        )}
                    </button>

                    <button type="button" onClick={handleRequestNew}
                        className="w-full rounded-xl min-h-[56px] sm:min-h-[62px] flex justify-center items-center text-center bg-white border-2 border-gray-200 text-secondbrown font-pmedium text-sm cursor-pointer transition-opacity duration-200 hover:opacity-70" >
                        Request new code
                    </button>
                </div>

            </div>
        </div>
    );
};
