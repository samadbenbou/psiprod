import { createContext, useContext } from "react";

/** Photos of the colleagues by e-mail address, from their profile on the Team page. Filled by SuiteGate. */
export const PhotosCtx = createContext<Record<string, string>>({});

export const usePhotoOf = (email: string) => useContext(PhotosCtx)[email.trim().toLowerCase()] ?? "";
