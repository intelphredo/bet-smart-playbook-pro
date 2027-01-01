import { Link, useLocation } from "react-router-dom";
import { activeTab, MAIN_TABS } from "@/config/navigation";
import { cn } from "@/lib/utils";

/** The five main buttons at the bottom of a phone screen. */
export function TabBar() {
  const active = activeTab(useLocation().pathname);
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="grid h-16 grid-cols-5">
        {MAIN_TABS.map(({ path, label, icon: Icon }) => (
          <li key={path}>
            <Link
              to={path}
              aria-current={active === label ? "page" : undefined}
              onClick={() => window.scrollTo(0, 0)}
              className={cn("flex h-full flex-col items-center justify-center gap-1 text-xs font-medium", active === label ? "text-primary" : "text-muted-foreground")}
            >
              <Icon className="h-5 w-5" aria-hidden />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
