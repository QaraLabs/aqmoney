import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { LockScreen } from "#/lock/lock-screen.tsx";

export default function Lock() {
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) =>
      setActive(next === "active"),
    );
    return () => subscription.remove();
  }, []);
  return <LockScreen active={active} />;
}
