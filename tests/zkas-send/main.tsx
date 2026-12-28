import React from "react";
// Real styles, so the layout matches the popup.
import "@/entrypoints/main.css";
import ReactDOM from "react-dom/client";
import { createHashRouter, Link, RouterProvider } from "react-router-dom";
import ZKasSend from "@/components/send/zkas-send/ZKasSend";

window.__zkasSend = { sends: [] };

// A hash router, as the popup's: the spec reads location.hash at every step.
const router = createHashRouter([
  { path: "/dashboard", element: <p>Dashboard</p> },
  {
    path: "/zkas-asset",
    element: (
      <Link to="/zkas/send" className="text-white">
        Open ZKAS send
      </Link>
    ),
  },
  { path: "/zkas/send", element: <ZKasSend /> },
  { path: "*", element: <p data-testid="elsewhere">Elsewhere</p> },
]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <div id="popup" className="h-[600px] w-[375px]">
    <RouterProvider router={router} />
  </div>,
);
