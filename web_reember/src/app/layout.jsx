import "./globals.css";
import localFont from "next/font/local";
import { AuthProvider } from "@/context/AuthContext";

const unbounded = localFont({
  src: [
    {
      path: "../assets/fonts/Unbounded-ExtraLight.ttf",
      weight: "200",
      style: "normal",
    },
    {
      path: "../assets/fonts/Unbounded-Light.ttf",
      weight: "300",
      style: "normal",
    },
    {
      path: "../assets/fonts/Unbounded-Regular.ttf",
      weight: "400",
      style: "normal",
    },
    {
      path: "../assets/fonts/Unbounded-Medium.ttf",
      weight: "500",
      style: "normal",
    },
    {
      path: "../assets/fonts/Unbounded-SemiBold.ttf",
      weight: "600",
      style: "normal",
    },
    {
      path: "../assets/fonts/Unbounded-Bold.ttf",
      weight: "700",
      style: "normal",
    },
    {
      path: "../assets/fonts/Unbounded-ExtraBold.ttf",
      weight: "800",
      style: "normal",
    },
    {
      path: "../assets/fonts/Unbounded-Black.ttf",
      weight: "900",
      style: "normal",
    },
  ],
  variable: "--font-unbounded",
  display: "swap",
});

const inter = localFont({
  src: "../assets/fonts/Inter-Regular.ttf",
  variable: "--font-inter",
  display: "swap",
});

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${unbounded.variable} ${inter.variable}`}>
      <body className="bg-primary text-white">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}