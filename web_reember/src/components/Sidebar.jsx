"use client";

import Link from "next/link";
import Image from "next/image";
import images from "@/constants/images";
import icons from "@/constants/icons";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { ROLES } from "@/constants/roles";

export default function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { role, logout } = useAuth();

  const links = [
    {
      href: "/dashboard",
      label: "Dashboard",
      icon: { active: icons.dashboardActive, inactive: icons.dashboard },
      roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
    },
    {
      href: "/video-capturing",
      label: "Video Capturing",
      icon: { active: icons.cameraActive, inactive: icons.camera },
      roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
    },
    {
      href: "/catalog",
      label: "Catalog",
      icon: { active: icons.catalogActive, inactive: icons.catalog },
      roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF], // ← added STAFF for testing only
    },
    {
      href: "/permissions",
      label: "Permissions",
      icon: { active: icons.permissionsActive, inactive: icons.permissions },
      roles: [ROLES.ADMIN],
    },
    {
      href: "/account-settings",
      label: "Settings",
      icon: { active: icons.settingsActive, inactive: icons.settings },
      roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF],
    },
  ];

  const visibleLinks = links.filter((link) => link.roles.includes(role));

  const handleLogout = async () => {
    try {
      await logout();
      router.push("/sign-in");
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex fixed top-0 left-0 h-full w-64 bg-white border-r border-gray-100 flex-col">
        <div className="px-5 py-5 border-b border-gray-100">
          <div className="w-[180px] sm:w-[160px] relative">
            <Image
              src={images.logo}
              alt="Logo"
              width={200}
              height={104}
              className="object-contain"
            />
          </div>
        </div>

        <nav className="flex flex-col gap-2 p-4 flex-1">
          {visibleLinks.map((link) => {
            const isActive =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all active:scale-95 ${
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-[#B4918D] hover:bg-gray-50"
                }`}
              >
                <Image
                  src={isActive ? link.icon.active : link.icon.inactive}
                  alt={`${link.label} icon`}
                  width={22}
                  height={22}
                />
                <span className={isActive ? "font-psemibold text-primary" : "font-pregular"}>
                  {link.label}
                </span>
                {isActive && (
                  <span className="ml-auto w-1.5 h-1.5 rounded-full bg-primary" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="px-3 py-4 border-t border-gray-100">
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-pmedium text-red-400 hover:bg-red-50 transition w-full text-left"
          >
            <span>←</span>
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile bottom nav */}
      <nav
        className="fixed w-full bottom-0 left-0 right-0 bg-white border-t border-gray-100 flex md:hidden justify-around px-2 shadow-lg"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 8px)", paddingTop: "8px" }}
      >
        {visibleLinks.map((link) => {
          const isActive =
            pathname === link.href || pathname.startsWith(`${link.href}/`);
          return (
            <Link
              key={link.href}
              href={link.href}
              className="relative flex flex-col items-center justify-center min-w-[52px] px-2 py-1 active:scale-95 transition-transform"
            >
              {isActive && (
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 w-8 h-[3px] bg-primary rounded-b-full" />
              )}
              <span
                className={`flex items-center justify-center w-10 h-7 rounded-xl transition-all ${
                  isActive ? "bg-primary/10" : ""
                }`}
              >
                <Image
                  src={isActive ? link.icon.active : link.icon.inactive}
                  alt={`${link.label} icon`}
                  width={22}
                  height={22}
                />
              </span>
              <span
                className={`mt-0.5 text-[10px] transition-colors ${
                  isActive ? "text-primary font-psemibold" : "text-[#B4918D] font-pregular"
                }`}
              >
                {link.href === "/video-capturing" ? "Videos" : link.label}
              </span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}