import "@/entrypoints/main.css";
import "./stubs";
import ReactDOM from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import DotkTransfer from "@/components/dotk-transfer/DotkTransfer";

const router = createMemoryRouter(
  [
    { path: "/dotk/:name", element: <div>name page</div> },
    { path: "/dotk/:name/transfer", element: <DotkTransfer /> },
    { path: "/dashboard", element: <div>dashboard</div> },
  ],
  { initialEntries: ["/dotk/alice.k/transfer"] },
);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <div id="popup" className="h-[600px] w-[375px]">
    <RouterProvider router={router} />
  </div>,
);
