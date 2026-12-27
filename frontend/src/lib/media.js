import { useEffect, useState } from "react";

// Phones and narrow windows get stacked layouts. App.jsx's stylesheet uses the same limit.
export const PHONE = "(max-width: 760px)";

/** True while the screen is phone-sized; follows rotation and window resizing. */
export function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const q = window.matchMedia(PHONE);
    const update = () => setPhone(q.matches);
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  return phone;
}
