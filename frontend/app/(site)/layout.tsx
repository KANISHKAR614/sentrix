import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main id="content" className="mx-auto min-h-[calc(100svh-4rem)] w-full max-w-7xl flex-1 px-6 py-10 lg:px-8 lg:py-12">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
