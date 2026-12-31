import { Button } from "@/components/ui/button";
import { AlertCircle, Home } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";

const NOT_FOUND_PATH = "/404";

export default function NotFound() {
  const [, setLocation] = useLocation();

  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.appendChild(robots);

    if (window.location.pathname.replace(/\/$/, "") !== NOT_FOUND_PATH) {
      window.location.replace(NOT_FOUND_PATH);
    }
    return () => robots.remove();
  }, []);

  return (
    <main className="not-found-shell">
      <section className="not-found-card" aria-labelledby="not-found-title">
        <AlertCircle className="not-found-icon" aria-hidden="true" />
        <p className="eyebrow">A FREQUÊNCIA SUMIU</p>
        <h1 id="not-found-title">404</h1>
        <h2>Essa página não entrou no ar.</h2>
        <p>O endereço pode ter mudado ou a notícia não existe. Volte ao começo e continue acompanhando a cidade.</p>
        <Button className="terra-button" onClick={() => setLocation("/")}>
          <Home size={17} aria-hidden="true" /> Voltar ao portal
        </Button>
      </section>
    </main>
  );
}
