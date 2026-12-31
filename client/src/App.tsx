import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import AdminDashboard from "@/pages/AdminDashboard";
import AdminUsers from "@/pages/AdminUsers";
import AdminAccessRequests from "@/pages/AdminAccessRequests";
import AdminCatalog from "@/pages/AdminCatalog";
import AdminNewsList from "@/pages/AdminNewsList";
import AdminCalendar from "@/pages/AdminCalendar";
import AdminNewsEditor from "@/pages/AdminNewsEditor";
import AdminLogin from "@/pages/AdminLogin";
import AdminProfile from "@/pages/AdminProfile";
import AdminAccountAction from "@/pages/AdminAccountAction";
import AdminReviewQueue from "@/pages/AdminReviewQueue";
import AdminReviewEditor from "@/pages/AdminReviewEditor";
import PublicArticle from "@/pages/PublicArticle";
import PublicTaxonomy from "@/pages/PublicTaxonomy";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";

function NewAdminNewsRoute() {
  return <AdminNewsEditor />;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/noticias/:slug">{params => <PublicArticle slug={params.slug} />}</Route>
      <Route path="/categorias/:slug">{params => <PublicTaxonomy kind="category" slug={params.slug} />}</Route>
      <Route path="/tags/:slug">{params => <PublicTaxonomy kind="tag" slug={params.slug} />}</Route>
      <Route path="/admin/login" component={AdminLogin} />
      <Route path="/admin/profile" component={AdminProfile} />
      <Route path="/admin/account/recover">{() => <AdminAccountAction mode="recover" />}</Route>
      <Route path="/admin/account/reset">{() => <AdminAccountAction mode="reset" />}</Route>
      <Route path="/admin/account/confirm-email">{() => <AdminAccountAction mode="confirm-email" />}</Route>
      <Route path="/admin/news/new" component={NewAdminNewsRoute} />
      <Route path="/admin/news/:id/edit">
        {params => {
          const articleId = Number(params.id);
          return Number.isSafeInteger(articleId) && articleId > 0 ? (
            <AdminNewsEditor articleId={articleId} />
          ) : (
            <NotFound />
          );
        }}
      </Route>
      <Route path="/admin/news" component={AdminNewsList} />
      <Route path="/admin/calendario" component={AdminCalendar} />
      <Route path="/admin/review" component={AdminReviewQueue} />
      <Route path="/admin/review/:id">
        {params => {
          const articleId = Number(params.id);
          return Number.isSafeInteger(articleId) && articleId > 0 ? (
            <AdminReviewEditor articleId={articleId} />
          ) : (
            <NotFound />
          );
        }}
      </Route>
      <Route path="/admin/catalog" component={AdminCatalog} />
      <Route path="/admin/access-requests" component={AdminAccessRequests} />
      <Route path="/admin" component={AdminDashboard} />
      <Route path="/admin/users" component={AdminUsers} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
