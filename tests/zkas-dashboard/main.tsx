import ReactDOM from "react-dom/client";
import {
  createMemoryRouter,
  Outlet,
  RouterProvider,
  useLocation,
  useNavigate,
} from "react-router-dom";
import "@/entrypoints/main.css";
import "preline/preline";
import useResetPreline from "@/hooks/useResetPreline";
import { SettingsProvider } from "@/contexts/SettingsContext";
import WalletDashboard from "@/components/screens/WalletDashboard";
import AssetSearch from "@/components/screens/AssetSearch";
import ZKasAsset from "@/components/screens/zkas/ZKasAsset";
import { BridgeRoute, SwapRoute } from "./router-guards";

// Every route the dashboard leaves for renders its own path, and Back.
function Landed() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <span data-testid="landed">{pathname}</span>
      <button type="button" onClick={() => navigate(-1)}>
        Go back
      </button>
    </div>
  );
}

// As PopupLayout: Preline autoInit on mount and on every route change.
function PrelineShell() {
  const { pathname } = useLocation();
  useResetPreline([pathname]);
  return <Outlet />;
}

const params = new URLSearchParams(location.search);
const router = createMemoryRouter(
  [
    {
      element: <PrelineShell />,
      children: [
        { path: "/dashboard", element: <WalletDashboard /> },
        { path: "/asset-search", element: <AssetSearch /> },
        { path: "/zkas-asset", element: <ZKasAsset /> },
        // The popup router's own guards, over stub screens.
        { path: "/swap", element: <SwapRoute /> },
        { path: "/bridge", element: <BridgeRoute /> },
        { path: "*", element: <Landed /> },
      ],
    },
  ],
  { initialEntries: [params.get("route") ?? "/dashboard"] },
);

ReactDOM.createRoot(document.getElementById("root")!).render(
  // As PopupLayout.
  <div
    id="popup"
    className="w-[375px] overflow-hidden bg-icy-blue-950 font-sans text-white"
    style={{ height: 600 }}
  >
    <SettingsProvider>
      <RouterProvider router={router} />
    </SettingsProvider>
  </div>,
);
