"use client";

import { createContext, useContext, type ReactNode } from "react";

const Visibility = createContext(false);

export function ByokVisibility({ show, children }: { show: boolean; children: ReactNode }) {
  return <Visibility value={show}>{children}</Visibility>;
}

export function useShowByok() {
  return useContext(Visibility);
}
