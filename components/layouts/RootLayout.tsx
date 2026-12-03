import { Outlet, useNavigation } from "react-router-dom";
import React from "react";
import Splash from "@/components/screens/Splash.tsx";
import { useKassealSettleWatch } from "@/hooks/useKassealSettleWatch";

export default function RootLayout() {
  const navigation = useNavigation();
  // Kasseal trades settle on every screen, not only while Swap is up.
  useKassealSettleWatch();

  return (
    <div id="root" className="bg-icy-blue-950 font-sans text-white">
      {navigation.state === "loading" ? <Splash /> : <Outlet />}
    </div>
  );
}
