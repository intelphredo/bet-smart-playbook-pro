import { Link, useLocation } from "react-router-dom";
import { sectionFor } from "@/config/navigation";
import { cn } from "@/lib/utils";

/** Switches between the pages that share a main button. */
export function SectionTabs() {
  const { pathname } = useLocation();
  const section = sectionFor(pathname);
  if (!section) return null;
  const [name, pages] = section;
  return (
    <nav aria-label={name} className="border-b">
      <ul className="container flex gap-6 px-4">
        {pages.map(({ path, label }) => (
          <li key={path}>
            <Link
              to={path}
              replace
              aria-current={path === pathname ? "page" : undefined}
              className={cn("flex min-h-[44px] items-center border-b-2 text-sm font-medium", path === pathname ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
