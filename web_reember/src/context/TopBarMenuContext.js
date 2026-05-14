"use client";
import { createContext, useContext, useState } from "react";

const TopBarMenuContext = createContext(null);

export function TopBarMenuProvider({ children }) {
  const [menuItems, setMenuItems] = useState([]);
  return (
    <TopBarMenuContext.Provider value={{ menuItems, setMenuItems }}>
      {children}
    </TopBarMenuContext.Provider>
  );
}

export function useTopBarMenu() {
  return useContext(TopBarMenuContext);
}