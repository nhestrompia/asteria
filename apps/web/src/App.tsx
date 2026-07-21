import { Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./components/AppShell";
import { DossierPage } from "./pages/DossierPage";
import { IndexPage } from "./pages/IndexPage";

export function App() {
  return <AppShell><Routes><Route path="/" element={<IndexPage />} /><Route path="/investigations/:id" element={<DossierPage />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></AppShell>;
}
