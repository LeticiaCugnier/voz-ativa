import { trpc } from "@/lib/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import "./index.css";

const queryClient = new QueryClient();

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      async fetch(input, init) {
        const headers = new Headers(init?.headers);
        if ((init?.method ?? "GET").toUpperCase() === "POST") {
          const csrfResponse = await globalThis.fetch("/api/csrf", {
            method: "GET",
            credentials: "include",
            cache: "no-store",
          });
          if (!csrfResponse.ok) {
            throw new Error(
              "Não foi possível obter o token de proteção da solicitação."
            );
          }
          const payload = (await csrfResponse.json()) as { token?: unknown };
          if (typeof payload.token !== "string") {
            throw new Error("Token de proteção inválido.");
          }
          headers.set("X-CSRF-Token", payload.token);
        }
        return globalThis.fetch(input, {
          ...(init ?? {}),
          headers,
          credentials: "include",
        });
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
