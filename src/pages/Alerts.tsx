import { PhoneAlertsCard } from "@/components/Alerts/PhoneAlertsCard";
import AppBreadcrumb from "@/components/layout/AppBreadcrumb";
import NavBar from "@/components/NavBar";
import PageFooter from "@/components/PageFooter";

export default function Alerts() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <NavBar />
      <main id="main-content" className="container max-w-2xl flex-1 px-4 py-6">
        <AppBreadcrumb className="mb-4" />
        <h1 className="mb-4 text-2xl font-bold">Alerts</h1>
        <PhoneAlertsCard />
      </main>
      <PageFooter />
    </div>
  );
}
