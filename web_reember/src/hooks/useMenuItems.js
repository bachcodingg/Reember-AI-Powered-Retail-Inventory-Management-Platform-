"use client";
import { useEffect } from "react";
import { useTopBarMenu } from "@/context/TopBarMenuContext";

export function useMenuItems(items) {
  const { setMenuItems } = useTopBarMenu();
  useEffect(() => {
    setMenuItems(items);
    return () => setMenuItems([]);
  }, []);
}