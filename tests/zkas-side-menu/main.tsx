import ReactDOM from "react-dom/client";
import { useState } from "react";
import {
  createMemoryRouter,
  RouterProvider,
  useLocation,
} from "react-router-dom";
import "@/entrypoints/main.css";
import "preline/preline";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { SideMenu } from "@/components/side-menu/SideMenu";

// The switcher, open; Close and every route it leaves for are recorded.
function Switcher() {
  const [open, setOpen] = useState(true);
  return open ? (
    <SideMenu isOpen onClose={() => setOpen(false)} />
  ) : (
    <p data-testid="closed">closed</p>
  );
}
function Landed() {
  const { pathname } = useLocation();
  return <span data-testid="landed">{pathname}</span>;
}

const router = createMemoryRouter(
  [
    { path: "/switcher", element: <Switcher /> },
    { path: "*", element: <Landed /> },
  ],
  { initialEntries: ["/switcher"] },
);

ReactDOM.createRoot(document.getElementById("root")!).render(
  // As PopupLayout.
  <div
    id="popup"
    className="relative w-[375px] overflow-hidden bg-icy-blue-950 font-sans text-white"
    style={{ height: 600 }}
  >
    <SettingsProvider>
      <RouterProvider router={router} />
    </SettingsProvider>
  </div>,
);
