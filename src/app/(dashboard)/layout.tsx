import { ActiveShop } from "@/features/shops/active-shop";
import { ToastProvider } from "@/components/ui/toast";
import { ByokVisibility } from "@/features/settings/byok-visibility";
import { DashboardQueries } from "@/components/dashboard-queries";
import { requireUser } from "@/server/session";
import { ListNavigation } from "@/features/discovery/list-navigation";
import { Navigation } from "@/components/navigation";

export default async function Dashboard({
  children,
}: {
  children: React.ReactNode;
}) {
  const owner = await requireUser();
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only">
        Skip to content
      </a>
      <Navigation />
      <main
        id="main"
        className="mx-auto max-w-6xl px-5 pt-7 pb-36 sm:px-10 md:py-12"
      >
        <DashboardQueries key={owner.id} owner={owner.id}>
          <ToastProvider>
            <ByokVisibility show={process.env.SHOW_BYOK === "true"}>
              <ActiveShop owner={owner.id}>
                <ListNavigation>{children}</ListNavigation>
              </ActiveShop>
            </ByokVisibility>
          </ToastProvider>
        </DashboardQueries>
      </main>
    </>
  );
}
