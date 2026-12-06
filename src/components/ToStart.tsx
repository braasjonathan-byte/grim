import { Navigate, useLocation } from "react-router-dom";

/** Inloggning och lösenordsåterställning sker på startsidan; behåll ?query och #hash (återställningstoken). */
export default function ToStart() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: "/", search, hash }} replace />;
}
