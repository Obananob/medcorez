import { createRoot } from "react-dom/client";
import { inject } from "@vercel/analytics";
import App from "./App.tsx";
import "./index.css";
import { setupGlobalErrorHandlers } from "@/utils/errorLogger";
import { setupNetworkMonitoring } from "@/lib/queryClient";

// Setup global error handlers for remote monitoring
setupGlobalErrorHandlers();
setupNetworkMonitoring();

inject();

createRoot(document.getElementById("root")!).render(<App />);
